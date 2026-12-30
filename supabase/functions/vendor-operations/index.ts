import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2";
const H={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const res=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:H});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:H});if(req.method!=="POST")return res({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,auth=req.headers.get("Authorization")||"";
 const uc=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user}}=await uc.auth.getUser();if(!user)return res({error:"Sign in required"},401);
 const db=createClient(url,service);
 try{const b=await req.json();const {data:member,error:me}=await db.from("fm_vendor_members").select("vendor_id").eq("user_id",user.id).single();if(me||!member)return res({error:"Approved vendor access required."},403);
 const {data:store,error:se}=await db.from("fm_stores").select("id").eq("vendor_id",member.vendor_id).single();if(se||!store)return res({error:"Vendor store not found."},404);
 if(b.action==="list"){const {data,error}=await db.from("fm_orders").select("id,order_number,total_amount,order_status,payment_status,fulfillment_type,delivery_address,created_at,fm_order_items(product_name,quantity,line_total)").eq("store_id",store.id).order("created_at",{ascending:false}).limit(100);if(error)throw error;return res({orders:data});}
 const allowed=["accepted","preparing","ready","completed","rejected"];if(!allowed.includes(b.status))return res({error:"Invalid order status"},400);
 const {data:o,error:oe}=await db.from("fm_orders").select("id,payment_status,order_status").eq("id",b.order_id).eq("store_id",store.id).single();if(oe)throw oe;
 if(o.payment_status!=="paid")return res({error:"Only paid orders can be processed."},409);
 const valid:Record<string,string[]>={accepted:["paid"],preparing:["accepted"],ready:["preparing"],completed:["ready"],rejected:["paid","accepted"]};
 if(!valid[b.status]?.includes(o.order_status))return res({error:"This order status change is not allowed."},409);
 const {error}=await db.from("fm_orders").update({order_status:b.status}).eq("id",o.id);if(error)throw error;return res({success:true});
 }catch(e){console.error(e);return res({error:"Vendor order operation failed."},500);}
});
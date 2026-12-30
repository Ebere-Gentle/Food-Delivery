import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2";
const H={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const res=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:H});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:H});if(req.method!=="POST")return res({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,auth=req.headers.get("Authorization")||"";
 const uc=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user}}=await uc.auth.getUser();if(!user)return res({error:"Sign in required"},401);
 const db=createClient(url,service);
 try{const b=await req.json();const {data:o,error:oe}=await db.from("fm_orders").select("id,customer_id,payment_status,order_status,refund_status").eq("id",b.order_id).single();if(oe)throw oe;if(o.customer_id!==user.id)return res({error:"Order not found."},404);
 if(b.action==="cancel"){if(o.payment_status==="paid")return res({error:"This order is paid. Request a refund instead."},409);if(!["awaiting_payment","paid"].includes(o.order_status))return res({error:"This order can no longer be cancelled."},409);const {error}=await db.from("fm_orders").update({order_status:"cancelled",cancellation_reason:String(b.reason||"Customer requested cancellation").slice(0,500),cancelled_at:new Date().toISOString()}).eq("id",o.id);if(error)throw error;return res({success:true});}
 if(b.action==="refund"){if(o.payment_status!=="paid"||o.order_status==="completed"&&o.refund_status!=="not_requested")return res({error:"This order is not eligible for a new refund request."},409);if(o.refund_status!=="not_requested")return res({error:"A refund request already exists."},409);const {error}=await db.from("fm_orders").update({refund_status:"requested",refund_reason:String(b.reason||"Customer requested refund").slice(0,500)}).eq("id",o.id);if(error)throw error;return res({success:true});}
 return res({error:"Unknown action"},400);
 }catch(e){console.error(e);return res({error:"Could not update this order."},500);}
});
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2";
const C={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const out=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:C});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:C});if(req.method!=="POST")return out({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_ANON_KEY")!,secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,auth=req.headers.get("Authorization")||"";
 const c=createClient(url,key,{global:{headers:{Authorization:auth}}});const {data:{user}}=await c.auth.getUser();if(!user)return out({error:"Sign in required"},401);
 const db=createClient(url,secret);
 try{const b=await req.json();
 if(b.action==="apply"){const {error}=await db.from("fm_rider_applications").insert({applicant_user_id:user.id,full_name:b.full_name,phone:b.phone,vehicle_type:b.vehicle_type,vehicle_registration:b.vehicle_registration||null,service_area:b.service_area||"Owo"});if(error)throw error;return out({success:true});}
 const {data:rider,error:re}=await db.from("fm_riders").select("id").eq("user_id",user.id).eq("is_active",true).single();if(re||!rider)return out({error:"Approved rider access required."},403);
 const {data:job,error:je}=await db.from("fm_delivery_jobs").select("id,delivery_status").eq("id",b.job_id).eq("rider_id",rider.id).single();if(je)throw je;
 const transitions:Record<string,string[]>={picked_up:["assigned"],delivered:["picked_up"]};if(!transitions[b.status]?.includes(job.delivery_status))return out({error:"This delivery status transition is not allowed."},409);
 const patch:any={delivery_status:b.status,updated_at:new Date().toISOString()};if(b.status==="delivered")patch.delivered_at=new Date().toISOString();
 const {error}=await db.from("fm_delivery_jobs").update(patch).eq("id",job.id);if(error)throw error;
 if(b.status==="delivered"){const {error:e}=await db.from("fm_orders").update({order_status:"completed"}).eq("id",b.order_id);if(e)throw e;}
 return out({success:true});
 }catch(e){console.error(e);return out({error:"Could not update rider delivery."},500);}
});
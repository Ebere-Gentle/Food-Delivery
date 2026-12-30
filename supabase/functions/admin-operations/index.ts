import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2";
const C={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const out=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:C});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:C});
 if(req.method!=="POST")return out({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_ANON_KEY")!,secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const auth=req.headers.get("Authorization")||"";
 const client=createClient(url,key,{global:{headers:{Authorization:auth}}});
 const {data:{user}}=await client.auth.getUser();
 if(!user)return out({error:"Sign in required"},401);
 if(user.app_metadata?.role!=="admin")return out({error:"Administrator access required"},403);
 const db=createClient(url,secret);
 try{
  const b=await req.json(),action=String(b.action||"");
  if(action==="review_vendor"){
   const {data:app,error}=await db.from("fm_vendor_applications").select("*").eq("id",b.application_id).single();if(error)throw error;
   if(app.status!=="pending")return out({error:"This application has already been reviewed."},409);
   if(b.decision==="reject"){const {error:e}=await db.from("fm_vendor_applications").update({status:"rejected",reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq("id",app.id);if(e)throw e;return out({success:true});}
   if(b.decision!=="approve")return out({error:"Choose approve or reject."},400);
   const {data:vendor,error:ve}=await db.from("fm_vendors").insert({legal_name:app.business_name,contact_phone:app.contact_phone,contact_email:app.contact_email,is_active:true}).select("id").single();if(ve)throw ve;
   const slug=app.business_name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+"-"+crypto.randomUUID().slice(0,6);
   const {data:store,error:se}=await db.from("fm_stores").insert({vendor_id:vendor.id,name:app.business_name,slug,description:app.description,address:app.business_address,city:app.city,state:app.state,approval_status:"approved",is_open:false}).select("id").single();if(se)throw se;
   const {error:me}=await db.from("fm_vendor_members").insert({vendor_id:vendor.id,user_id:app.applicant_user_id,member_role:"owner"});if(me)throw me;
   const {error:ae}=await db.from("fm_vendor_applications").update({status:"approved",reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq("id",app.id);if(ae)throw ae;
   return out({success:true,vendor_id:vendor.id,store_id:store.id});
  }
  if(action==="review_rider"){
   const {data:app,error}=await db.from("fm_rider_applications").select("*").eq("id",b.application_id).single();if(error)throw error;
   if(app.status!=="pending")return out({error:"Rider application already reviewed."},409);
   if(b.decision==="approve"){
    const {error:e}=await db.from("fm_riders").insert({user_id:app.applicant_user_id,full_name:app.full_name,phone:app.phone,vehicle_type:app.vehicle_type,vehicle_registration:app.vehicle_registration,service_area:app.service_area});if(e)throw e;
   }else if(b.decision!=="reject")return out({error:"Invalid decision"},400);
   const {error:e}=await db.from("fm_rider_applications").update({status:b.decision==="approve"?"approved":"rejected",reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq("id",app.id);if(e)throw e;
   return out({success:true});
  }
  if(action==="assign_rider"){
   const {data:rider,error:re}=await db.from("fm_riders").select("id").eq("id",b.rider_id).eq("is_active",true).single();if(re)throw re;
   const {data:order,error:oe}=await db.from("fm_orders").select("id,delivery_method,payment_status,fulfillment_type").eq("id",b.order_id).single();if(oe)throw oe;
   if(order.fulfillment_type!=="delivery"||order.payment_status!=="paid")return out({error:"Only paid delivery orders can be assigned."},409);
   const {error:je}=await db.from("fm_delivery_jobs").upsert({order_id:order.id,delivery_method:order.delivery_method,rider_id:rider.id,rider_user_id:b.rider_user_id||null,delivery_status:"assigned",assigned_at:new Date().toISOString(),tracking_code:"FD-"+crypto.randomUUID().slice(0,10).toUpperCase()},{onConflict:"order_id"});if(je)throw je;
   const {error:oe2}=await db.from("fm_orders").update({order_status:"out_for_delivery"}).eq("id",order.id);if(oe2)throw oe2;
   return out({success:true});
  }
  if(action==="refund_decision"){
   const status=b.decision==="approve"?"processing":"rejected";
   const {error}=await db.from("fm_orders").update({refund_status:status,refund_reason:String(b.reason||"").slice(0,500)}).eq("id",b.order_id).eq("refund_status","requested");if(error)throw error;
   return out({success:true,refund_status:status,message:status==="processing"?"Refund approved for processing. Initiate it in Paystack dashboard and record confirmation.":"Refund request rejected."});
  }
  if(action==="cancel_order"){
   const {data:o,error}=await db.from("fm_orders").select("id,customer_id,payment_status,order_status").eq("id",b.order_id).single();if(error)throw error;
   if(o.payment_status==="paid")return out({error:"Paid orders must go through the refund workflow; do not cancel them directly."},409);
   if(!["awaiting_payment","paid"].includes(o.order_status))return out({error:"This order can no longer be cancelled."},409);
   const {error:e}=await db.from("fm_orders").update({order_status:"cancelled",cancellation_reason:String(b.reason||"").slice(0,500),cancelled_at:new Date().toISOString()}).eq("id",o.id);if(e)throw e;
   return out({success:true});
  }
  if(action==="zone_fee"){
   const fee=Number(b.fee);if(!Number.isFinite(fee)||fee<0)return out({error:"Invalid fee"},400);
   const {error}=await db.from("fm_delivery_zones").update({fee,is_active:b.is_active!==false}).eq("id",b.zone_id);if(error)throw error;return out({success:true});
  }
  if(action==="order_status"){
   const allowed=["accepted","preparing","ready","completed","rejected"];
   if(!allowed.includes(b.status))return out({error:"Invalid order status"},400);
   const {data:store}=await db.from("fm_stores").select("id").eq("id",b.store_id).single();
   if(!store)return out({error:"Store not found"},404);
   const {error}=await db.from("fm_orders").update({order_status:b.status}).eq("id",b.order_id).eq("store_id",b.store_id).eq("payment_status","paid");if(error)throw error;return out({success:true});
  }
  return out({error:"Unknown admin action"},400);
 }catch(e){console.error(e);return out({error:"The requested admin operation failed. Check the record and try again."},500);}
});
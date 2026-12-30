import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2";
const C={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const out=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:C});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:C});if(req.method!=="POST")return out({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,paystack=Deno.env.get("PAYSTACK_SECRET_KEY");
 if(!paystack)return out({error:"Paystack is not configured. Add PAYSTACK_SECRET_KEY to Supabase Edge Function secrets."},503);
 const auth=req.headers.get("Authorization")||"";const uc=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:{user}}=await uc.auth.getUser();if(!user)return out({error:"Sign in required."},401);
 const db=createClient(url,service);
 try{const b=await req.json(),action=b.action;
 if(action==="initialize"){
  const {data:o,error:oe}=await db.from("fm_orders").select("id,order_number,total_amount,payment_status,customer_id").eq("id",b.order_id).single();if(oe)throw oe;
  if(o.customer_id!==user.id)return out({error:"This order does not belong to you."},403);
  if(o.payment_status==="paid")return out({error:"This order is already paid."},409);
  const amount=Math.round(Number(o.total_amount)*100);if(!Number.isSafeInteger(amount)||amount<100)return out({error:"Invalid order amount."},400);
  const init=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{"Authorization":"Bearer "+paystack,"Content-Type":"application/json"},body:JSON.stringify({email:user.email,amount,currency:"NGN",reference:"FD-"+crypto.randomUUID(),metadata:{order_id:o.id,order_number:o.order_number,customer_id:user.id},callback_url:b.callback_url})});
  const data=await init.json();if(!init.ok||!data.status)throw new Error(data.message||"Paystack initialization failed");
  const {error:pe}=await db.from("fm_payments").insert({order_id:o.id,customer_id:user.id,provider:"paystack",amount:Number(o.total_amount),currency:"NGN",status:"processing",provider_reference:data.data.reference});if(pe)throw pe;
  await db.from("fm_orders").update({payment_status:"processing"}).eq("id",o.id);
  return out({success:true,authorization_url:data.data.authorization_url,reference:data.data.reference});
 }
 if(action==="verify"){
  const ref=String(b.reference||"");if(!ref)return out({error:"Payment reference is required."},400);
  const {data:p,error:pe}=await db.from("fm_payments").select("*").eq("provider_reference",ref).single();if(pe)throw pe;if(p.customer_id!==user.id)return out({error:"Payment does not belong to you."},403);
  const vr=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(ref),{headers:{"Authorization":"Bearer "+paystack}});const vd=await vr.json();
  if(!vr.ok||!vd.status||vd.data.status!=="success"||Number(vd.data.amount)!==Math.round(Number(p.amount)*100)||vd.data.currency!=="NGN")return out({error:"Paystack has not confirmed the exact expected payment."},409);
  const {error:ue}=await db.from("fm_payments").update({status:"successful",paid_at:new Date().toISOString(),gateway_response:vd.data}).eq("id",p.id);if(ue)throw ue;
  const {error:oe}=await db.from("fm_orders").update({payment_status:"paid",order_status:"paid"}).eq("id",p.order_id);if(oe)throw oe;
  return out({success:true,message:"Payment verified by Paystack."});
 }
 return out({error:"Unknown payment action."},400);
 }catch(e){console.error(e);return out({error:"Payment could not be processed. Contact support with your order reference."},500);}
});
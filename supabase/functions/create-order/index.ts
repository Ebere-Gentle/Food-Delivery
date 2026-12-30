import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))return reply({error:"Sign in before placing an order."},401);
 const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
 const {data:{user},error:authError}=await userClient.auth.getUser();
 if(authError||!user)return reply({error:"Your session is invalid. Please sign in again."},401);
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const body=await req.json(),items=Array.isArray(body.items)?body.items:[];
  if(!items.length||items.length>30)return reply({error:"Your cart must contain between 1 and 30 meal lines."},400);
  const quantities=new Map<string,number>();
  for(const item of items){const id=String(item.product_id||""),qty=Number(item.quantity);if(!/^[0-9a-f-]{36}$/i.test(id)||!Number.isInteger(qty)||qty<1||qty>20)return reply({error:"A meal or quantity in your cart is invalid."},400);quantities.set(id,(quantities.get(id)||0)+qty);}
  const ids=[...quantities.keys()];
  const {data:products,error:pe}=await admin.from("fm_products").select("id,name,price,store_id,is_available,store:fm_stores!fm_products_store_id_fkey(id,name,vendor_id,approval_status,is_open,delivery_by_vendor,foodmate_delivery_available)").in("id",ids);
  if(pe)throw pe;if(!products||products.length!==ids.length)return reply({error:"One or more meals are no longer available. Refresh your cart."},409);
  const storeIds=[...new Set(products.map((p:any)=>p.store_id))];if(storeIds.length!==1)return reply({error:"Please place separate orders for meals from different restaurants."},400);
  const store=products[0].store;if(!store||store.approval_status!=="approved"||!store.is_open)return reply({error:"This restaurant is not currently accepting orders."},409);
  for(const p of products)if(!p.is_available||p.store_id!==store.id)return reply({error:"A meal is no longer available. Refresh your cart."},409);
  const fulfillment=body.fulfillment_type==="pickup"?"pickup":"delivery",method=fulfillment==="pickup"?null:body.delivery_method;
  if(fulfillment==="delivery"&&!["vendor","foodmate"].includes(method))return reply({error:"Choose a delivery method."},400);
  if(method==="vendor"&&!store.delivery_by_vendor)return reply({error:"This restaurant does not offer its own delivery."},400);
  if(method==="foodmate"&&!store.foodmate_delivery_available)return reply({error:"FoodDelivery rider service is not enabled for this restaurant yet."},400);
  const address=fulfillment==="delivery"?body.delivery_address:null;
  if(fulfillment==="delivery"&&(!address?.recipient_name||!address?.phone||!address?.address_line||!address?.city))return reply({error:"Enter recipient, phone number and complete delivery address."},400);
  const lines=products.map((p:any)=>{const quantity=quantities.get(p.id)!,unit=Number(p.price);return{store_id:store.id,product_id:p.id,product_name:p.name,unit_price:unit,quantity,line_total:Number((unit*quantity).toFixed(2))};});
  const subtotal=Number(lines.reduce((s:number,l:any)=>s+l.line_total,0).toFixed(2));
  let deliveryFee=0;
  if(fulfillment==="delivery"){const zone=String(body.delivery_zone||"");const {data:z,error:ze}=await admin.from("fm_delivery_zones").select("fee").eq("zone_name",zone).eq("city",address.city).eq("is_active",true).single();if(ze||!z)return reply({error:"Choose a valid active delivery zone in Owo."},400);deliveryFee=Number(z.fee);address.delivery_zone=zone;}
  const orderNumber=`FD-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
  const {data:order,error:oe}=await admin.from("fm_orders").insert({order_number:orderNumber,customer_id:user.id,store_id:store.id,fulfillment_type:fulfillment,delivery_method:method,delivery_address:address,subtotal,delivery_fee:deliveryFee,total_amount:subtotal+deliveryFee,order_status:"awaiting_payment",payment_status:"pending",customer_note:String(body.customer_note||"").slice(0,1000)||null}).select("id,order_number,total_amount").single();
  if(oe)throw oe;
  const {error:ie}=await admin.from("fm_order_items").insert(lines.map((l:any)=>({...l,order_id:order.id})));
  if(ie){await admin.from("fm_orders").delete().eq("id",order.id);throw ie;}
  return reply({success:true,order:{id:order.id,order_number:order.order_number,total_amount:order.total_amount},message:"Order created. Payment is not yet enabled."});
 }catch(e){console.error("create-order",e);return reply({error:"We could not create your order. Please try again."},500);}
});
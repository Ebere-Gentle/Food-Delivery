/* Food-Delivery storefront interactions. Public Supabase key only. */
const SUPABASE_URL="https://ktpgbpbnasdfljuhqsba.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_VXe4xvy8SmCQmWPTE50kVQ_jXQLzCq";
const db=window.supabase?.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const cartKey="fd_cart_v1";
const getCart=()=>{try{return JSON.parse(localStorage.getItem(cartKey)||"[]")}catch{return []}};
const saveCart=c=>{localStorage.setItem(cartKey,JSON.stringify(c));updateCartCount()};
const money=(n,currency="NGN")=>new Intl.NumberFormat("en-NG",{style:"currency",currency,maximumFractionDigits:2}).format(Number(n||0));
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function updateCartCount(){
 const count=getCart().reduce((s,i)=>s+Number(i.quantity||0),0);
 document.querySelectorAll(".cart-count,[data-cart-count]").forEach(el=>el.textContent=count);
}
function addToCart(p){
 if(!p)return;
 const c=getCart(),x=c.find(i=>i.id===String(p.id));
 if(x)x.quantity+=1;else c.push({...p,id:String(p.id),quantity:1});
 saveCart(c);
 const notice=document.querySelector("[data-cart-notice]");
 if(notice){notice.textContent=p.name+" added to your basket.";notice.hidden=false;}
 else {const old=document.getElementById("fd-toast");if(old)old.remove();const t=document.createElement("div");t.id="fd-toast";t.textContent=p.name+" added to basket";Object.assign(t.style,{position:"fixed",bottom:"22px",left:"50%",transform:"translateX(-50%)",background:"#222",color:"#fff",padding:"13px 20px",borderRadius:"8px",zIndex:"9999",boxShadow:"0 4px 18px #0003"});document.body.appendChild(t);setTimeout(()=>t.remove(),2200);}
}
function bindHomeCards(){
 const cards=[...document.querySelectorAll(".food-menu-card")];
 cards.forEach((card,index)=>{
  const btn=card.querySelector(".food-menu-btn");
  const title=card.querySelector(".card-title")?.textContent?.trim()||"Food item";
  const priceEl=card.querySelector("data.price,.price");
  const raw=priceEl?.getAttribute("value")||priceEl?.textContent||"0";
  const price=Number(String(raw).replace(/[^0-9.]/g,""))||0;
  const img=card.querySelector("img")?.getAttribute("src")||"";
  const item={id:"homepage-demo-"+index,name:title,price,currency:"USD",image_url:img,store_id:null};
  if(btn){btn.type="button";btn.textContent="Add to Basket";btn.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();addToCart(item);});}
  card.style.cursor="pointer";
  card.addEventListener("click",e=>{if(e.target.closest("button,a"))return;addToCart(item);});
  card.setAttribute("tabindex","0");
  card.setAttribute("role","button");
  card.setAttribute("aria-label","Add "+title+" to basket");
  card.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();addToCart(item);}});
 });
}
async function loadMeals(target="#foodmate-meals"){
 const root=document.querySelector(target);if(!root||!db)return;
 root.innerHTML="<p>Loading available meals…</p>";
 const {data,error}=await db.from("fm_products").select("id,name,description,price,image_url,store_id,category_id,store:fm_stores!fm_products_store_id_fkey(name,city)").eq("is_available",true).order("created_at",{ascending:false});
 if(error){root.innerHTML="<p>Meals are temporarily unavailable. Please try again later.</p>";console.error("Menu load:",error);return;}
 if(!data?.length){root.innerHTML="<p>No restaurant meals have been published yet. Please check back soon.</p>";return;}
 root.innerHTML=data.map(p=>`<article class="food-card"><img src="${escapeHtml(p.image_url||'')}" alt="${escapeHtml(p.name)}" loading="lazy"><div class="food-card-content"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.store?.name||"Local kitchen")}</p><p>${escapeHtml(p.description||"")}</p><strong>${money(p.price)}</strong><button class="btn" type="button" data-add="${escapeHtml(p.id)}">Add to basket</button></div></article>`).join("");
 root.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",()=>addToCart(data.find(p=>p.id===b.dataset.add)&&({...data.find(p=>p.id===b.dataset.add),currency:"NGN"}))));
}
function initCart(){
 const root=document.querySelector("[data-cart]");if(!root)return;
 const c=getCart();
 if(!c.length){root.innerHTML="<p>Your basket is empty.</p><a class='btn' href='menu.html'>Browse the menu</a>";return;}
 const total=c.reduce((s,i)=>s+Number(i.price)*Number(i.quantity),0);
 const currency=c[0]?.currency||"NGN";
 root.innerHTML=c.map(i=>`<div class="cart-line"><span><strong>${escapeHtml(i.name)}</strong><small> ${money(i.price,i.currency||currency)} each</small></span><div><button type="button" data-minus="${escapeHtml(i.id)}" aria-label="Decrease quantity">−</button> ${i.quantity} <button type="button" data-plus="${escapeHtml(i.id)}" aria-label="Increase quantity">+</button> <button type="button" data-remove="${escapeHtml(i.id)}">Remove</button></div><strong>${money(i.price*i.quantity,i.currency||currency)}</strong></div>`).join("")+`<h3>Total: ${money(total,currency)}</h3><p>Checkout is not active yet. We will enable order placement after secure server-side checkout and payment verification are configured.</p><a class="btn" href="checkout.html">Continue to checkout</a>`;
 root.querySelectorAll("[data-minus]").forEach(b=>b.onclick=()=>changeQty(b.dataset.minus,-1));
 root.querySelectorAll("[data-plus]").forEach(b=>b.onclick=()=>changeQty(b.dataset.plus,1));
 root.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{saveCart(getCart().filter(i=>i.id!==b.dataset.remove));initCart();});
}
function changeQty(id,n){saveCart(getCart().map(i=>i.id===id?{...i,quantity:i.quantity+n}:i).filter(i=>i.quantity>0));initCart();}
function initAuthForm(){
 const form=document.querySelector("[data-auth-form]");if(!form||!db)return;
 form.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(form),email=fd.get("email"),password=fd.get("password"),mode=form.dataset.authForm;
 const result=mode==="signup"?await db.auth.signUp({email,password,options:{data:{display_name:fd.get("name")||""}}}):await db.auth.signInWithPassword({email,password});
 const out=form.querySelector("[data-form-message]");if(result.error){out.textContent=result.error.message;return;}out.textContent=mode==="signup"?"Account created. Check your email if confirmation is enabled.":"Signed in successfully.";if(mode!=="signup")location.href="account.html";
 });
}
async function initAccount(){
 const root=document.querySelector("[data-account]");if(!root||!db)return;
 const {data:{user}}=await db.auth.getUser();if(!user){root.innerHTML="<p>Please sign in to view your account.</p><a class='btn' href='login.html'>Sign in</a>";return;}
 root.innerHTML=`<h2>Welcome</h2><p>${escapeHtml(user.email)}</p><button class="btn" id="signout">Sign out</button>`;
 document.querySelector("#signout").onclick=async()=>{await db.auth.signOut();location.href="index.html";};
}
document.addEventListener("DOMContentLoaded",()=>{updateCartCount();bindHomeCards();loadMeals();initAuthForm();initCart();initAccount();});

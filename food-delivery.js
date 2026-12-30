/* Supabase integration for Food-Delivery. Public key only; never place service-role or payment secrets here. */
const SUPABASE_URL="https://ktpgbpbnasdfljuhqsba.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_VXe4xvy8SmCQmWPTE50kVQ_jXQLzCq";
const db=window.supabase?.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
const money=n=>new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:0}).format(Number(n||0));
const cartKey="fd_cart_v1";
const getCart=()=>JSON.parse(localStorage.getItem(cartKey)||"[]");
const saveCart=c=>localStorage.setItem(cartKey,JSON.stringify(c));
async function loadMeals(target="#foodmate-meals"){
 const root=document.querySelector(target); if(!root||!db)return;
 root.innerHTML="<p>Loading available meals…</p>";
 const {data,error}=await db.from("fm_products").select("id,name,description,price,image_url,store_id,category_id,fm_stores(name,city)").eq("is_available",true).order("created_at",{ascending:false});
 if(error){root.innerHTML="<p>Meals are temporarily unavailable. Please try again.</p>";console.error(error);return;}
 if(!data?.length){root.innerHTML="<p>Our kitchens are getting ready. Approved restaurants and menus will appear here.</p>";return;}
 root.innerHTML=data.map(p=>`<article class="food-card"><img src="${p.image_url||'assets/images/food-placeholder.jpg'}" alt="" loading="lazy"><div class="food-card-content"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.fm_stores?.name||"Local kitchen")}</p><strong>${money(p.price)}</strong><button class="btn" data-add="${p.id}">Add to basket</button></div></article>`).join("");
 root.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",()=>addToCart(data.find(p=>p.id===b.dataset.add))));
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function addToCart(p){if(!p)return;const c=getCart();const x=c.find(i=>i.id===p.id);if(x)x.quantity++;else c.push({id:p.id,name:p.name,price:Number(p.price),store_id:p.store_id,quantity:1});saveCart(c);alert(p.name+" added to basket");}
async function initAuthForm(){
 const form=document.querySelector("[data-auth-form]");if(!form||!db)return;
 form.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(form),email=fd.get("email"),password=fd.get("password"),mode=form.dataset.authForm;
 const result=mode==="signup"?await db.auth.signUp({email,password,options:{data:{display_name:fd.get("name")||""}}}):await db.auth.signInWithPassword({email,password});
 const out=form.querySelector("[data-form-message]");if(result.error){out.textContent=result.error.message;return;}out.textContent=mode==="signup"?"Account created. Check your email if confirmation is enabled.":"Signed in successfully.";if(mode!=="signup")location.href="account.html";
 });
}
async function initCart(){
 const root=document.querySelector("[data-cart]");if(!root)return;const c=getCart();
 if(!c.length){root.innerHTML="<p>Your basket is empty.</p><a class='btn' href='index.html#food-menu'>Browse the menu</a>";return;}
 root.innerHTML=c.map(i=>`<div class="cart-line"><span>${escapeHtml(i.name)}<small> ${money(i.price)} each</small></span><div><button data-minus="${i.id}">−</button> ${i.quantity} <button data-plus="${i.id}">+</button> <button data-remove="${i.id}">Remove</button></div><strong>${money(i.price*i.quantity)}</strong></div>`).join("")+`<h3>Total: ${money(c.reduce((s,i)=>s+i.price*i.quantity,0))}</h3><a class="btn" href="checkout.html">Continue to checkout</a>`;
 root.querySelectorAll("[data-minus]").forEach(b=>b.onclick=()=>changeQty(b.dataset.minus,-1));root.querySelectorAll("[data-plus]").forEach(b=>b.onclick=()=>changeQty(b.dataset.plus,1));root.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{saveCart(getCart().filter(i=>i.id!==b.dataset.remove));initCart();});
}
function changeQty(id,n){const c=getCart().map(i=>i.id===id?{...i,quantity:i.quantity+n}:i).filter(i=>i.quantity>0);saveCart(c);initCart();}
async function initAccount(){const root=document.querySelector("[data-account]");if(!root||!db)return;const {data:{user}}=await db.auth.getUser();if(!user){root.innerHTML="<p>Please sign in to view your account.</p><a class='btn' href='login.html'>Sign in</a>";return;}root.innerHTML=`<h2>Welcome</h2><p>${escapeHtml(user.email)}</p><button class="btn" id="signout">Sign out</button>`;document.querySelector("#signout").onclick=async()=>{await db.auth.signOut();location.href="index.html";};}
document.addEventListener("DOMContentLoaded",()=>{loadMeals();initAuthForm();initCart();initAccount();});

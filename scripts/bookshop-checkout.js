// Checkout page for the Sunny Bookshop (used by build-bookshop.js).
// Step 1: pay for the books. Step 2: send the delivery request on WhatsApp.
exports.CHECKOUT_CSS = `
.co{max-width:620px;margin:0 auto;padding:12px 0 72px}.co [hidden]{display:none!important}
.co h1{margin-bottom:18px}.co .box{background:#fff;border:1px solid var(--line);border-radius:18px;padding:24px;margin-bottom:22px}
.co h2{margin:0 0 12px;font-size:20px;color:var(--navy)}.co label{display:block;font-weight:600;font-size:15px;margin:14px 0 5px}
.co input,.co textarea{width:100%;font:inherit;padding:12px 14px;border:1px solid #B9C6D8;border-radius:10px;background:#fff;color:var(--ink)}
.co .hp{position:absolute;left:-9999px}.co .go{width:100%;justify-content:center;margin-top:20px;border:0;font:inherit;font-weight:700;background:#0A7467;color:#fff;cursor:pointer}
.co .go.wa{background:#137A3B}.co .go:disabled{opacity:.6;cursor:default}.co .err{color:#B42318;font-weight:600;margin:12px 0 0}.co .err:empty{display:none}
.co .tot{display:flex;justify-content:space-between;font-weight:800;font-size:20px;color:var(--navy);padding-top:14px}.co .small{font-size:15px;color:var(--muted);margin:8px 0 0}
.co .ref{font-weight:800;font-size:26px;letter-spacing:.04em;color:var(--navy);margin:4px 0}.co ul.lines{list-style:none;margin:0;padding:0}.co ul.lines li{display:flex;justify-content:space-between;gap:16px;padding:6px 0}
`;
exports.CHECKOUT_BODY = `<div class="crumbs"><a href="/for-sale/bookshop/">Back to the bookshop</a></div>
<div class="co">
<h1 id="coTitle" tabindex="-1">Checkout</h1>
<section class="box" id="coEmpty" hidden><p style="margin:0">Your order is empty. <a href="/for-sale/bookshop/">Choose your books</a>.</p></section>
<div id="coPay" hidden>
<section class="box"><h2>Your books</h2><ul class="bs-list" id="bsList" style="max-height:none"></ul><div class="tot"><span>Total for books</span><span id="coTotal"></span></div><p class="small">Delivery is not included. We confirm the charge after you send your delivery request, and you pay it separately.</p></section>
<form class="box" id="coForm" novalidate><h2>Your details</h2>
<label for="coName">Full name</label><input id="coName" name="name" autocomplete="name" maxlength="100">
<label for="coPhone">Phone number</label><input id="coPhone" name="phone" type="tel" autocomplete="tel" placeholder="e.g. 024 123 4567">
<label for="coEmail">Email (optional, for your payment receipt)</label><input id="coEmail" name="email" type="email" autocomplete="email">
<div class="hp" aria-hidden="true"><label for="coWeb">Website</label><input id="coWeb" name="website" tabindex="-1" autocomplete="off"></div>
<button class="btn go" id="coGo" type="submit">Pay</button><p class="small">You are paying Apt Communications by mobile money or card, through Paystack.</p><p class="err" id="coErr" role="alert"></p></form>
</div>
<div id="coDone" hidden>
<section class="box"><h2>Payment received</h2><p style="margin:0">Your order reference:</p><div class="ref" id="coRef"></div><ul class="lines" id="coLines"></ul><div class="tot"><span>Paid</span><span id="coPaid"></span></div><p class="small">Keep this reference. You can use it with your phone number to open this order again.</p></section>
<form class="box" id="coDel" novalidate><h2>Now request your delivery</h2><p style="margin:0">Tell us where to bring your books. We reply on WhatsApp with the delivery charge, which you pay separately.</p>
<label for="coArea">Area and town</label><input id="coArea" maxlength="120" placeholder="e.g. Madina, Accra">
<label for="coAddr">Address, landmark or GhanaPost GPS</label><textarea id="coAddr" rows="3" maxlength="400"></textarea>
<button class="btn go wa" type="submit">Send delivery request on WhatsApp</button><p class="err" id="coDelErr" role="alert"></p><p class="small" id="coSent" role="status" hidden></p></form>
</div>
<form class="box" id="find" novalidate><h2>Find an order</h2><p class="small" style="margin:0">Finish paying, or request delivery for books you have paid for.</p>
<label for="fRef">Order reference</label><input id="fRef" placeholder="BK-XXXXXX" autocapitalize="characters" autocomplete="off"><label for="fPhone">Phone number used</label><input id="fPhone" type="tel" autocomplete="tel">
<button class="btn btn-ghost" type="submit" style="margin-top:18px;border:0;font:inherit;font-weight:700;cursor:pointer">Find my order</button><p class="err" id="fErr" role="alert"></p></form>
</div>`;
exports.checkoutScript = shop => `<script>
(function(){var API='/api/bookshop',W=${JSON.stringify(String(shop.whatsapp))},HELP=${JSON.stringify(String(shop.phone_display))},PK=null,cart={},sum=0,fmt,cur=null,done=false,ps=null;
var $=function(i){return document.getElementById(i)};
function cedi(n){return 'GH₵'+Number(n).toLocaleString('en-US',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2})}
function post(b,keep){return fetch(API,{method:'POST',keepalive:!!keep,headers:{'content-type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return {}}).then(function(j){if(!r.ok)throw new Error(j.error||'Something went wrong. Please try again.');return j})})}
var ready=fetch(API+'?action=status').then(function(r){return r.json()}).then(function(d){PK=d.paystackKey;if(!PK)throw 0}).catch(function(){PK=null});
window.bsCheckout=function(c,s,f){cart=c;sum=s;fmt=f;if(done)return;var n=Object.keys(c).length;$('coEmpty').hidden=!!n;$('coPay').hidden=!n;$('bsList').hidden=false;$('coTotal').textContent=f(s);if(!$('coGo').disabled)$('coGo').textContent='Pay '+f(s)};
function busy(b,t){$('coGo').disabled=b;$('coGo').textContent=b?t:'Pay '+fmt(sum)}
function loadPs(){return ps||(ps=new Promise(function(ok,no){var s=document.createElement('script');s.src='https://js.paystack.co/v1/inline.js';s.onload=ok;s.onerror=function(){ps=null;no(new Error('Could not load the payment window. Check your connection and try again.'))};document.head.appendChild(s)}))}
function remember(o){cur=o;try{localStorage.setItem('sunny-bookshop-order',JSON.stringify({ref:o.ref,phone:o.phone}))}catch(e){}}
function pay(o,fail){remember(o);return loadPs().then(function(){PaystackPop.setup({key:PK,email:o.email,amount:o.duePesewas,currency:'GHS',ref:o.payRef,
metadata:{order_ref:o.ref,custom_fields:[{display_name:'Bookshop order',variable_name:'order_ref',value:o.ref},{display_name:'Books',variable_name:'books',value:o.items.map(function(i){return i.qty+' x '+i.title}).join(', ')}]},
callback:function(){confirm(o,fail,0)},onClose:function(){fail('Payment not completed. Your reference is '+o.ref+'. You can finish paying under Find an order.')}}).openIframe()})}
function confirm(o,fail,n){post({action:'check',ref:o.ref,phone:o.phone}).then(function(v){if(v.status==='pending')throw new Error('Payment not confirmed yet.');
window.bsClear();show(v);if(window.gtag)gtag('event','purchase',{transaction_id:v.ref,value:v.paid,currency:'GHS',items:v.items.map(function(i){return {item_id:i.slug,item_name:i.title,quantity:i.qty,price:i.pesewas/100}})})})
.catch(function(e){if(n<4)return setTimeout(function(){confirm(o,fail,n+1)},2000);fail(e.message+' If money left your account, do not pay again: WhatsApp '+HELP+' with your reference '+o.ref+'.')})}
function show(o){if(o.status==='cancelled'){$('fErr').textContent='This order was cancelled. WhatsApp '+HELP+' for help.';return}
done=true;remember(o);$('coEmpty').hidden=$('coPay').hidden=$('find').hidden=true;$('coDone').hidden=false;$('coTitle').textContent='Thank you, '+o.name;$('coRef').textContent=o.ref;$('coPaid').textContent=cedi(o.paid);
$('coLines').textContent='';o.items.forEach(function(i){var l=document.createElement('li'),a=document.createElement('span'),b=document.createElement('span');a.textContent=i.qty+' x '+i.title;b.textContent=cedi(i.qty*i.pesewas/100);l.append(a,b);$('coLines').append(l)});
$('coDel').hidden=o.status==='delivered';if(o.delivery){$('coArea').value=o.delivery.area;$('coAddr').value=o.delivery.address}$('coTitle').focus();scrollTo(0,0)}
$('coForm').onsubmit=function(e){e.preventDefault();$('coErr').textContent='';if($('coGo').disabled)return;var d={action:'order',items:cart,expectedPesewas:sum};new FormData(this).forEach(function(v,k){d[k]=v});
var fail=function(m){$('coErr').textContent=m;busy(false)};if(!d.name.trim())return fail('Enter your full name.');if(d.phone.replace(/\\D/g,'').length<10)return fail('Check the phone number.');busy(true,'Opening payment…');
ready.then(function(){if(!PK)throw new Error('Online payment is not available right now. WhatsApp '+HELP+' to order.');return post(d)}).then(function(o){return pay(o,fail)}).catch(function(x){fail(x.message)})};
$('find').onsubmit=function(e){e.preventDefault();var fail=function(m){$('fErr').textContent=m};fail('');post({action:'check',ref:$('fRef').value.trim(),phone:$('fPhone').value}).then(function(o){if(o.status!=='pending')return show(o);
return post({action:'retry',ref:o.ref,phone:o.phone}).then(function(r){if(r.status!=='pending')return show(r);return ready.then(function(){if(!PK)throw new Error('Online payment is not available right now.');return pay(r,fail)})})}).catch(function(x){fail(x.message)})};
$('coDel').onsubmit=function(e){e.preventDefault();var a=$('coArea').value.trim(),b=$('coAddr').value.trim();$('coDelErr').textContent='';if(!a||!b){$('coDelErr').textContent='Enter your area and your address or landmark.';return}
var m='Hello Sunny Bookshop, I have paid for my books. Please deliver them.\\n\\nOrder: '+cur.ref+'\\nName: '+cur.name+'\\nPhone: '+cur.phone+'\\nPaid for books: '+cedi(cur.paid)+'\\n\\n'+cur.items.map(function(i){return i.qty+' x '+i.title}).join('\\n')+'\\n\\nDeliver to: '+a+'\\n'+b+'\\n\\nPlease tell me the delivery charge. I understand I pay it separately.';
var url='https://wa.me/'+W+'?text='+encodeURIComponent(m),s=$('coSent');
post({action:'delivery',ref:cur.ref,phone:cur.phone,area:a,address:b},true).catch(function(x){$('coDelErr').textContent='We could not save your address here, so please make sure you send the WhatsApp message.'});
s.textContent='WhatsApp should now be open with your request. Tap send there. ';var l=document.createElement('a');l.href=url;l.target='_blank';l.rel='noopener';l.textContent='Open WhatsApp again';s.append(l);s.hidden=false;
var w=window.open(url,'_blank');if(w)w.opener=null;else location.href=url};
try{var p=JSON.parse(localStorage.getItem('sunny-bookshop-order')||'null');if(p){$('fRef').value=p.ref;$('fPhone').value=p.phone}}catch(e){}
})();
</script>
`;

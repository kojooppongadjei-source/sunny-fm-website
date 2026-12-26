// Sunny Bookshop: builds /for-sale/bookshop/ and one page per book from
// content/bookshop/books.json, and refreshes the bookshop rows on the
// home page and /for-sale/ (between the BOOKSHOP markers).
// To add a book or a price, edit books.json or use "Bookshop" in /admin/.
const fs = require('fs');
const path = require('path');

const SITE = 'https://sunnygh.com';
const BASE = '/for-sale/bookshop/';
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeJson = o => JSON.stringify(o).replace(/</g, '\\u003c');
const slugify = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const money = n => 'GH₵' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });

const CSS = `
.bs-chips,.bs-jump{display:flex;gap:10px;flex-wrap:wrap;margin:20px 0 4px}
.bs-chips button{font:inherit;font-size:15px;font-weight:600;padding:9px 18px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--navy);cursor:pointer}
.bs-chips button[aria-pressed=true]{background:var(--navy);border-color:var(--navy);color:#fff}
.bs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:30px 22px;padding:22px 0 56px}
.bs-book{display:flex;flex-direction:column}.bs-book[hidden]{display:none}
.bs-book>a{color:inherit;text-decoration:none}
.bs-cover{display:block;width:100%;aspect-ratio:12/17;object-fit:cover;border-radius:4px 8px 8px 4px;box-shadow:0 14px 28px -16px rgba(11,37,69,.5),0 0 0 1px rgba(11,37,69,.08);transition:transform .15s}
.bs-book>a:hover .bs-cover{transform:translateY(-3px)}
.bs-book h2{font-size:17px;line-height:1.3;color:var(--navy);margin:14px 0 2px}
.bs-by{font-size:14px;color:var(--muted)}.bs-price{font-weight:800;color:var(--navy);margin:6px 0 12px}
.bs-price.ask{font-weight:600;font-size:15px;color:var(--teal)}
.bs-add{margin-top:auto;font:inherit;font-size:15px;font-weight:700;padding:11px 16px;border-radius:999px;border:0;background:#0A7467;color:#fff;cursor:pointer}
.bs-add.ask{background:#fff;color:#0A7467;box-shadow:inset 0 0 0 2px #0A7467;text-align:center;text-decoration:none}
.bs-add.in{background:#E3F4F1;color:#08594F}.bs-add:disabled{background:#E3E9F2;color:var(--muted);cursor:default}
.bs-bar{position:fixed;left:0;right:0;bottom:0;z-index:50;background:#fff;border-top:1px solid var(--line);box-shadow:0 -12px 30px -18px rgba(11,37,69,.45)}
.bs-bar[hidden]{display:none}.bs-bar .wrap{padding-top:12px;padding-bottom:12px}
.bs-row{display:flex;justify-content:space-between;align-items:center;gap:14px}
.bs-row summary,.bs-sum{font-weight:700;color:var(--navy)}
.bs-toggle{font:inherit;font-weight:700;color:var(--navy);background:none;border:0;padding:8px 0;cursor:pointer;text-align:left;text-decoration:underline;text-underline-offset:3px}
.bs-bar .btn{padding:12px 24px;white-space:nowrap;background:#0A7467;color:#fff}
.bs-list{list-style:none;margin:0 0 10px;padding:0;max-height:42vh;overflow:auto}.bs-list[hidden]{display:none}
.bs-list li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--line);font-size:15px}
.bs-q{display:flex;align-items:center;gap:8px;flex:none}.bs-q button{width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:#fff;font:700 18px/1 inherit;color:var(--navy);cursor:pointer}
body.bs-has{padding-bottom:84px}
/* keep the seasonal carols button clear of the order bar */
body.bs-has .xm-fab{bottom:calc(var(--bs-h,76px) + 14px)!important}body.bs-has .xm-panel{bottom:calc(var(--bs-h,76px) + 76px)!important}
.bs-detail{display:grid;grid-template-columns:minmax(0,380px) 1fr;gap:48px;padding:20px 0 48px;align-items:start}
.bs-detail .bs-sub{font-size:20px;color:var(--muted);margin:0 0 10px;line-height:1.4}
.bs-detail .bs-price{font-size:26px;margin:18px 0}.bs-detail .bs-price.ask{font-size:18px}
.bs-acts{display:flex;gap:12px;flex-wrap:wrap}.bs-acts .bs-add{margin:0;padding:15px 24px;font-size:16px}.bs-acts .btn-ghost{padding:15px 24px}
.bs-about{max-width:38em;margin-top:28px}.bs-about h2{font-size:20px;color:var(--navy);margin:24px 0 6px}.bs-about p{margin:0 0 12px}
.bs-how{background:#fff;border:1px solid var(--line);border-radius:18px;padding:24px 28px;margin-bottom:40px}.bs-how h2{margin:0 0 6px;font-size:20px;color:var(--navy)}.bs-how p{margin:0}
@media (max-width:760px){.bs-grid{grid-template-columns:1fr 1fr;gap:26px 16px}.bs-detail{grid-template-columns:1fr;gap:26px}.bs-detail .bs-cover{max-width:270px;margin:0 auto}}
`;

function clientScript(shop) {
  const cat = {};
  shop.books.forEach(b => { if (b.available && b.price) cat[b.slug] = { t: b.title, p: Math.round(b.price * 100) }; });
  return `<script>
(function(){var C=${safeJson(cat)},K='sunny-bookshop',cart={},open=false;
var bar=document.getElementById('bsBar'),list=document.getElementById('bsList'),tog=document.getElementById('bsToggle');
function load(){cart={};try{var s=JSON.parse(localStorage.getItem(K)||'{}');Object.keys(s).forEach(function(k){if(Object.prototype.hasOwnProperty.call(C,k)&&s[k]>0)cart[k]=Math.min(99,Math.floor(s[k]))})}catch(e){}}
function save(){try{localStorage.setItem(K,JSON.stringify(cart))}catch(e){}}
function fmt(p){return 'GH₵'+(p/100).toLocaleString('en-US',{minimumFractionDigits:p%100?2:0,maximumFractionDigits:2})}
function btn(txt,label,fn){var b=document.createElement('button');b.type='button';b.textContent=txt;b.setAttribute('aria-label',label);b.onclick=fn;return b}
function set(k,n){if(n>0)cart[k]=Math.min(99,n);else delete cart[k];save();draw()}
function draw(){var ks=Object.keys(cart),n=0,sum=0;list.textContent='';
ks.forEach(function(k){var b=C[k],q=cart[k];n+=q;sum+=b.p*q;
var li=document.createElement('li'),s=document.createElement('span'),d=document.createElement('span'),c=document.createElement('b');s.textContent=b.t+' · '+fmt(b.p*q);d.className='bs-q';c.textContent=q;
d.append(btn('−','Remove one copy of '+b.t,function(){set(k,q-1)}),c,btn('+','Add one copy of '+b.t,function(){set(k,q+1)}));li.append(s,d);list.append(li)});
if(bar){bar.hidden=!n;document.body.classList.toggle('bs-has',!!n);if(!n)open=false;list.hidden=!open;tog.setAttribute('aria-expanded',open);
tog.textContent=n+(n===1?' book':' books')+' · '+fmt(sum);document.body.style.setProperty('--bs-h',bar.offsetHeight+'px')}
document.querySelectorAll('[data-add]').forEach(function(b){var i=!!cart[b.dataset.add];b.classList.toggle('in',i);b.textContent=i?'In your order ✓':'Add to order';b.setAttribute('aria-pressed',i)});
if(window.bsCheckout)window.bsCheckout(cart,sum,fmt)}
document.addEventListener('click',function(e){var b=e.target.closest('[data-add]');if(b){var k=b.dataset.add;set(k,cart[k]?0:1);return}
var f=e.target.closest('[data-cat]');if(f){document.querySelectorAll('[data-cat]').forEach(function(x){x.setAttribute('aria-pressed',x===f)});document.querySelectorAll('.bs-book').forEach(function(x){x.hidden=!!f.dataset.cat&&x.dataset.c!==f.dataset.cat})}});
if(tog)tog.onclick=function(){open=!open;draw()};
window.bsClear=function(){cart={};save();draw()};
window.addEventListener('pageshow',function(){load();draw()});load();draw()})();
</script>`;
}

const BAR = `<div class="bs-bar" id="bsBar" role="region" aria-label="Your book order" hidden><div class="wrap"><ul class="bs-list" id="bsList" hidden></ul><div class="bs-row"><button type="button" class="bs-toggle" id="bsToggle" aria-expanded="false" aria-controls="bsList"></button><a class="btn" id="bsGo" href="${BASE}checkout/">Checkout</a></div></div></div>`;

const { CHECKOUT_CSS, CHECKOUT_BODY, checkoutScript } = require('./bookshop-checkout');

const priceHtml = b => !b.available ? '<div class="bs-price ask">Sold out</div>'
  : b.price ? `<div class="bs-price">${money(b.price)}</div>` : '<div class="bs-price ask">Ask for price</div>';
const askUrl = (shop, b) => `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(`Hello Sunny Bookshop, how much is "${b.title}" by ${b.author}? I saw it on sunnygh.com.`)}`;
const addHtml = (b, shop) => !b.available ? '<button type="button" class="bs-add" disabled>Sold out</button>'
  : b.price ? `<button type="button" class="bs-add" data-add="${esc(b.slug)}">Add to order</button>`
    : `<a class="bs-add ask" href="${esc(askUrl(shop, b))}" target="_blank" rel="noopener">Ask on WhatsApp</a>`;
const bookUrl = b => `${BASE}${b.slug}/`;

function shell({ title, description, url, image, body, jsonLd, baseCss, shop, private: priv, bar = BAR, script = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${url}">
<link rel="icon" href="/favicon.png">${priv ? '\n<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(new URL(image, SITE).href)}">
<meta property="og:url" content="${SITE}${url}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700;800&display=swap" rel="stylesheet">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-W8W4N24JZK"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-W8W4N24JZK');</script>
${jsonLd ? `<script type="application/ld+json">${safeJson(jsonLd)}</script>` : ''}
<style>${baseCss}${CSS}</style>
</head>
<body>
<header class="top"><div class="wrap"><a href="/">Sunny <span>88.7 FM</span></a><nav><a href="${BASE}">Bookshop</a><a href="/for-sale/">For Sale</a><a class="hide-m" href="/listen-live/">Listen Live</a></nav></div></header>
<main class="wrap">
${body}
</main>
<footer><div class="wrap"><span>© ${new Date().getFullYear()} Sunny 88.7 FM · Sunny Bookshop · WhatsApp ${esc(shop.phone_display)}</span><a href="/">Back to sunnygh.com</a></div>
</footer>
${bar}
${script}${clientScript(shop)}
</body>
</html>`;
}

function replaceBlock(file, html) {
  if (!fs.existsSync(file)) return;
  const h = fs.readFileSync(file, 'utf8');
  const re = /<!--BOOKSHOP-->[\s\S]*?<!--\/BOOKSHOP-->/;
  if (!re.test(h)) { console.warn(`Bookshop markers missing in ${file}`); return; }
  fs.writeFileSync(file, h.replace(re, () => `<!--BOOKSHOP-->${html}<!--/BOOKSHOP-->`));
}

module.exports = function buildBookshop(ROOT) {
  const shop = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'bookshop', 'books.json'), 'utf8'));
  const seen = new Set();
  shop.books = (shop.books || []).filter(b => b && b.title && b.cover).map(b => {
    let slug = slugify(b.slug || b.title);
    while (seen.has(slug)) slug += '-2';
    seen.add(slug);
    const webp = String(b.cover).replace(/\.jpe?g$/i, '.webp');
    const thumb = webp !== b.cover && fs.existsSync(path.join(ROOT, webp)) ? webp : b.cover;
    return { ...b, slug, thumb, price: Number(b.price) > 0 ? Number(b.price) : null, available: b.available !== false };
  });
  const baseCss = (fs.readFileSync(path.join(ROOT, 'for-sale', 'index.html'), 'utf8').match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
  const outRoot = path.join(ROOT, 'for-sale', 'bookshop');
  fs.rmSync(outRoot, { recursive: true, force: true });
  const write = (rel, html) => { const d = path.join(outRoot, rel); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'index.html'), html); };
  const cover = (b, eager) => `<img class="bs-cover" src="${esc(b.thumb)}" width="480" height="680" alt="Cover of ${esc(b.title)} by ${esc(b.author)}"${eager ? '' : ' loading="lazy"'}>`;
  const card = (b, i) => `<article class="bs-book" data-c="${esc(b.category)}"><a href="${bookUrl(b)}">${cover(b, i < 4)}<h2>${esc(b.title)}</h2><div class="bs-by">${esc(b.author)}</div></a>${priceHtml(b)}${addHtml(b, shop)}</article>`;
  const how = `<section class="bs-how"><h2>How to order</h2><p>1. Add your books and pay online by mobile money or card. Payment goes to Apt Communications, which runs the bookshop checkout.<br>2. After you pay, send us your delivery request on WhatsApp.<br>3. We confirm the delivery charge. You pay for delivery separately.</p><p style="margin-top:10px">Paid already? <a href="${BASE}checkout/#find">Find your order</a>. Questions? WhatsApp ${esc(shop.phone_display)}.</p></section>`;
  const cats = [...new Set(shop.books.map(b => b.category).filter(Boolean))];

  write('', shell({
    title: 'Sunny Bookshop: Christian books in Accra | Sunny 88.7 FM',
    description: 'Books on faith, marriage and family, from Sunny 88.7 FM. Pay online, then request delivery.',
    url: BASE, image: shop.books[0] ? shop.books[0].cover : '/sunny-fm-logo.png', baseCss, shop,
    jsonLd: { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Sunny Bookshop', itemListElement: shop.books.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + bookUrl(b), name: b.title })) },
    body: `<section class="hero"><span class="eyebrow">Sunny Marketplace</span><h1>Sunny Bookshop</h1><p>Books on faith, marriage and family. Pay online, then send us your delivery request.</p></section>
<div class="bs-chips" role="group" aria-label="Filter books"><button type="button" data-cat="" aria-pressed="true">All books</button>${cats.map(c => `<button type="button" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>
<div class="bs-grid">${shop.books.map(card).join('\n')}</div>
${how}
<div class="sell"><div><h2>Are you an author?</h2><p>Talk to us about selling your book here.</p></div><a class="btn" href="https://wa.me/${esc(shop.whatsapp)}?text=${encodeURIComponent('Hello, I am an author and would like to sell my book in the Sunny Bookshop.')}" target="_blank" rel="noopener">WhatsApp us</a></div>`,
  }));

  for (const b of shop.books) {
    const more = shop.books.filter(x => x !== b).sort((x, y) => ((y.author === b.author) * 2 + (y.category === b.category)) - ((x.author === b.author) * 2 + (x.category === b.category))).slice(0, 4);
    const ld = { '@context': 'https://schema.org', '@type': b.price ? ['Book', 'Product'] : 'Book', name: b.title, author: { '@type': 'Person', name: b.author }, image: new URL(b.cover, SITE).href, description: b.description, url: SITE + bookUrl(b) };
    if (b.isbn) ld.isbn = String(b.isbn).replace(/[^0-9X]/gi, '');
    const bio = ((shop.authors || []).find(a => a && a.name === b.author) || {}).bio;
    if (b.price) ld.offers = { '@type': 'Offer', price: b.price, priceCurrency: 'GHS', availability: `https://schema.org/${b.available ? 'InStock' : 'OutOfStock'}`, url: SITE + bookUrl(b) };
    const ask = `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(`Hello Sunny Bookshop, I have a question about "${b.title}" by ${b.author} on sunnygh.com.`)}`;
    write(b.slug, shell({
      title: `${b.title} by ${b.author} | Sunny Bookshop`, description: `${b.description} Available from Sunny Bookshop, Accra.`,
      url: bookUrl(b), image: b.cover, baseCss, shop, jsonLd: ld,
      body: `<div class="crumbs"><a href="/">Home</a> / <a href="/for-sale/">For Sale</a> / <a href="${BASE}">Bookshop</a> / ${esc(b.title)}</div>
<div class="bs-detail"><div><img class="bs-cover" src="${esc(b.cover)}" width="720" height="1020" alt="Cover of ${esc(b.title)} by ${esc(b.author)}" fetchpriority="high"></div>
<div><span class="eyebrow">${esc(b.category)}</span><h1>${esc(b.title)}</h1>${b.subtitle ? `<p class="bs-sub">${esc(b.subtitle)}</p>` : ''}<div class="bs-by" style="font-size:17px">by ${esc(b.author)}</div>${priceHtml(b)}<div class="bs-acts">${addHtml(b, shop)}<a class="btn btn-ghost" href="${esc(ask)}" target="_blank" rel="noopener">Ask about this book</a></div><div class="bs-about"><h2>About the book</h2>${String(b.details || b.description || '').split(/\n\s*\n/).map(p => `<p>${esc(p.trim())}</p>`).join('')}${bio ? `<h2>About the author</h2><p>${esc(bio)}</p>` : ''}${b.isbn ? `<p class="bs-by">ISBN ${esc(b.isbn)}</p>` : ''}</div></div></div>
<h2 class="sec-h">More books</h2><div class="bs-grid">${more.map(x => card(x, 9)).join('\n')}</div>
${how}`,
    }));
  }

  write('checkout', shell({
    title: 'Checkout | Sunny Bookshop', description: 'Pay for your books, then send your delivery request.', url: BASE + 'checkout/', image: '/sunny-fm-logo.png',
    baseCss: baseCss + CHECKOUT_CSS, shop, private: true, bar: '', body: CHECKOUT_BODY, script: checkoutScript(shop),
  }));
  fs.mkdirSync(path.join(outRoot, 'admin'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'bookshop-admin.html'), path.join(outRoot, 'admin', 'index.html'));
  // Prices for the payment function (netlify/functions/bookshop.mjs)
  const catalog = {};
  shop.books.forEach(b => { if (b.available && b.price) catalog[b.slug] = { title: b.title, pesewas: Math.round(b.price * 100) }; });
  fs.writeFileSync(path.join(ROOT, 'netlify', 'bookshop-catalog.mjs'), `// Generated by scripts/build-bookshop.js from content/bookshop/books.json. Do not edit.\nexport default ${JSON.stringify(catalog, null, 2)};\n`);

  const strip = `<style>.bk-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}.bk-row a{text-decoration:none;color:inherit;font-size:14px;line-height:1.35;font-weight:600}.bk-row img{width:100%;height:auto;aspect-ratio:12/17;object-fit:cover;border-radius:3px 7px 7px 3px;box-shadow:0 10px 22px -14px rgba(0,0,0,.5);margin-bottom:8px;display:block}@media (max-width:760px){.bk-row{display:flex;overflow-x:auto;padding-bottom:8px}.bk-row a{flex:0 0 128px}}</style><div class="bk-row">${shop.books.filter(b => b.available).slice(0, 5).map(b => `<a href="${bookUrl(b)}"><img src="${esc(b.thumb)}" width="480" height="680" alt="Cover of ${esc(b.title)}" loading="lazy">${esc(b.title)}${b.price ? `<br>${money(b.price)}` : ''}</a>`).join('')}</div>`;
  replaceBlock(path.join(ROOT, 'index.html'), `
<div class="fs-band" id="bookshop"><div class="fs-inner"><div class="fs-head"><div><div class="cccb-kicker">Sunny Marketplace</div><h2 class="cccb-title">Sunny Bookshop</h2></div><a href="${BASE}" class="cccb-btn primary">See all ${shop.books.length} books</a></div>${strip}</div></div>
`);
  replaceBlock(path.join(ROOT, 'for-sale', 'index.html'), `
<section id="books"><div style="display:flex;justify-content:space-between;align-items:end;gap:16px;flex-wrap:wrap;margin-bottom:18px"><h2 class="sec-h">Sunny Bookshop<small>Books on faith, marriage and family. Pay online, then request delivery.</small></h2><a class="btn btn-ghost" href="${BASE}">See all ${shop.books.length} books</a></div>${strip}</section>
`);
  console.log(`Built Sunny Bookshop with ${shop.books.length} book(s).`);
  return [{ loc: SITE + BASE, changefreq: 'weekly', priority: '0.8' }, ...shop.books.map(b => ({ loc: SITE + bookUrl(b), changefreq: 'monthly', priority: '0.6' }))];
};

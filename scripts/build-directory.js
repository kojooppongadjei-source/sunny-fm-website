// Writes the approved CCC&B listings straight into directory/index.html, so search
// engines (and visitors on slow phones) see them without waiting for JavaScript.
// The page's own script still refreshes the list from the database when it loads.
// Runs on every Netlify deploy. Never fails the build: if the database can't be
// reached, the page is left exactly as it is and loads its listings as before.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', 'directory', 'index.html');
const box = { window: {}, URL };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'directory', 'config.js'), 'utf8'), box);
const C = box.window.SUNNY_DIR;
const S = box.window.SD;
const esc = S.esc;
// Public columns only: the same ones the page itself reads.
const COLS = 'slug,name,category,region,town,address,phone,whatsapp,email,description,logo_url,featured';

function row(b) {
  const logo = b.logo_url
    ? `<div class="logo"><img src="${esc(b.logo_url)}" alt="${esc(b.name)} logo" loading="lazy" width="84" height="84"></div>`
    : `<div class="logo" aria-hidden="true" style="background:${S.tint(b.name)}">${esc(S.initials(b.name))}</div>`;
  const place = [b.address || b.town, b.region].filter(Boolean).join(', ');
  const wa = S.waNumber(b.whatsapp);
  const actions = [
    b.phone && `<a class="btn btn-primary btn-sm" href="tel:${esc(b.phone.replace(/\s/g, ''))}">Call</a>`,
    wa && `<a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/${wa}">WhatsApp</a>`,
    b.email && `<a class="btn btn-ghost btn-sm" href="mailto:${esc(b.email)}">Email</a>`,
  ].filter(Boolean).join('');
  return `<article class="row${b.featured ? ' featured' : ''}">
    ${logo}
    <div>
      <h3><button type="button" data-open="${esc(b.slug)}">${esc(b.name)}</button>${b.featured ? '<span class="tag-feat">Featured</span>' : ''}</h3>
      <div class="meta"><span>${esc(b.category)}</span><span>${esc(place)}</span></div>
      ${b.description ? `<p class="desc">${esc(b.description)}</p>` : ''}
      <div class="actions">${actions}</div>
    </div>
    <div class="more"><button type="button" class="btn btn-ghost" data-open="${esc(b.slug)}">View details</button></div>
  </article>`;
}

function render(html, rows) {
  const open = '<!--LISTINGS-->', close = '<!--/LISTINGS-->';
  const a = html.indexOf(open), z = html.indexOf(close);
  if (a < 0 || z < a) throw new Error('listing markers not found in directory/index.html');
  return html.slice(0, a + open.length) + rows.map(row).join('\n') + html.slice(z);
}

async function main() {
  const url = `${C.SUPABASE_URL}/rest/v1/businesses?select=${COLS}&status=eq.approved&order=featured.desc,name.asc&limit=${C.PAGE_SIZE}`;
  const res = await fetch(url, { headers: { apikey: C.SUPABASE_ANON_KEY }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('no approved listings returned');
  fs.writeFileSync(FILE, render(fs.readFileSync(FILE, 'utf8'), rows));
  console.log(`CCC&B directory: wrote ${rows.length} listing(s) into the page.`);
}

module.exports = { render };
if (require.main === module) {
  main().catch(err => console.warn(`CCC&B directory: left as is (${err.message}).`));
}

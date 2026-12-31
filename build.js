// build.js
// Reads markdown content from /content/<collection>/*.md, processes front-matter,
// and generates:
//  1. /content/<collection>/index.json  — list of posts (for the listing page JS)
//  2. /<collection>/<slug>/index.html   — individual post pages
//
// Run automatically by Netlify on each deploy (see netlify.toml build command).

const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { marked } = require('marked');

const ROOT = __dirname;
const CONTENT_DIR = path.join(ROOT, 'content');

// Lightweight image dimension reader (no npm dependency) — supports PNG, JPEG, WEBP.
// Used to detect ad flyer orientation so landscape vs portrait images can be
// displayed differently (see renderSelfServiceAdCard).
function getImageDimensions(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    // PNG: signature + IHDR chunk holds width/height at fixed offsets
    if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    // JPEG: walk markers looking for SOF0/2 segment
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset < buf.length) {
        if (buf[offset] !== 0xff) break;
        const marker = buf[offset + 1];
        if (marker === 0xc0 || marker === 0xc2) {
          return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
        }
        const segLength = buf.readUInt16BE(offset + 2);
        offset += 2 + segLength;
      }
    }
    // WEBP (VP8/VP8L simple parse)
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const fmt = buf.toString('ascii', 12, 16);
      if (fmt === 'VP8 ') {
        return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      }
    }
  } catch (e) { /* fall through */ }
  return null;
}

// Collection config: folder name -> { urlPath, label, fields to expose in index }
const COLLECTIONS = {
  'news': {
    urlPath: 'news',
    label: 'News',
  },
  'lifestyle': {
    urlPath: 'lifestyle',
    label: 'Lifestyle',
  },
  'prayer-testimonies': {
    urlPath: 'prayer-testimonies',
    label: 'Prayer & Testimonies',
  },
 'preaching-teaching': {
    urlPath: 'preaching-teaching',
    label: 'Preaching & Teaching',
  },
  'events': {
    urlPath: 'events',
    label: 'Events',
  },
  'daily-bread': {
    urlPath: 'daily-bread',
    label: 'Sunny Daily Bread',
  },
  'gospel-countdown': {
    urlPath: 'gospel-countdown',
    label: 'Sunny Top 10 Gospel Countdown',
    seoTitle: 'Ghana Gospel Top 10 Songs This Week | Sunny Top 10 Gospel Countdown',
    seoDescription: "This week's top 10 gospel songs in Ghana, counted down every week on Sunny 88.7 FM — new entries, climbers and the No. 1 song, plus every past edition of the chart.",
  },
  'worship-chart': {
    urlPath: 'worship-chart',
    label: 'International Christian Worship Chart',
    noindex: true, // paused since Aug 2026; remove this line when weekly editions resume
  },
  'contemporary-chart': {
    urlPath: 'contemporary-chart',
    label: 'International Christian Contemporary Chart',
    noindex: true, // paused since Aug 2026; remove this line when weekly editions resume
  },
};

// Read shared header/footer snippets
const HEADER = fs.readFileSync(path.join(ROOT, '_includes', 'site-header.html'), 'utf8');
const FOOTER = fs.readFileSync(path.join(ROOT, '_includes', 'site-footer.html'), 'utf8');
const FOOTER_PLAYER = fs.readFileSync(path.join(ROOT, '_includes', 'footer-player.html'), 'utf8');

// ── Sister station: Spirit 88.3 FM (Kumasi), Starcom Group ──────────────────
// Headlines are refreshed before each build by scripts/fetch-sister-news.js.
const SISTER_UTM = 'utm_source=sunnygh&utm_medium=sister&utm_campaign=starcom';
let SISTER_NEWS = [];
try {
  SISTER_NEWS = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'sister', 'spirit-news.json'), 'utf8'));
} catch (e) { SISTER_NEWS = []; }

const GA_SNIPPET = `<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-W8W4N24JZK"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-W8W4N24JZK');
</script>`;

const LEGAL_LINKS = `<a href="/about/" style="color:inherit;">About Us</a> · <a href="/contact/" style="color:inherit;">Contact</a> · <a href="/privacy-policy/" style="color:inherit;">Privacy Policy</a> · <a href="/terms/" style="color:inherit;">Terms of Use</a>`;
const ADSENSE_SNIPPET = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3442619894645176"
     crossorigin="anonymous"></script>`;

const DONATE_SCRIPT = `
<script>
function snOpenDonate(){
  var amount = prompt("Enter donation amount in GHS:", "50");
  if(!amount || isNaN(amount) || Number(amount) <= 0) return;
  var email = prompt("Enter your email for the receipt:");
  if(!email) return;

  function launch(){
    var handler = PaystackPop.setup({
      key: 'pk_live_de0fc9e3b71f670c1d8e9cd4e3be3f125c9ceb8a',
      email: email,
      amount: Math.round(Number(amount) * 100),
      currency: 'GHS',
      ref: 'SUNNYDON' + Math.floor(Math.random() * 1000000000),
      callback: function(response){
        alert('Thank you! Your donation was successful. Reference: ' + response.reference);
      },
      onClose: function(){}
    });
    handler.openIframe();
  }

  // Load Paystack's SDK on demand instead of on every page load —
  // most visitors never click Donate, so this saves ~570KB of JS per pageview.
  if (window.PaystackPop) {
    launch();
  } else {
    var s = document.createElement('script');
    s.src = 'https://js.paystack.co/v1/inline.js';
    s.onload = launch;
    s.onerror = function(){ alert('Could not load the payment form. Please check your connection and try again.'); };
    document.head.appendChild(s);
  }
}
</script>`;

function slugFromFilename(filename) {
  // 2026-06-15-my-post-title.md -> my-post-title  (keep date prefix off the URL)
  const base = filename.replace(/\.md$/, '');
  const match = base.match(/^\d{4}-\d{2}-\d{2}-(.+)$/);
  return match ? match[1] : base;
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Google shows roughly 60 characters of a title. Keep the brand suffix only
// when it fits, using the shorter "| Sunny FM" before dropping it entirely.
function shortTitle(title) {
  const full = `${title} — Sunny 88.7 FM`;
  if (full.length <= 65) return full;
  const mid = `${title} | Sunny FM`;
  if (mid.length <= 65) return mid;
  return title;
}

function pageShell({ title, seoTitle, description, bodyHtml, ogImage, jsonLd, wide, url, noindex }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
${GA_SNIPPET}
${ADSENSE_SNIPPET}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(seoTitle || shortTitle(title))}</title>
<meta name="description" content="${escapeHtml(description)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : ''}
${url ? `<link rel="canonical" href="https://sunnygh.com${url}">` : ''}
${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}">` : ''}
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ''}
<style>
*{box-sizing:border-box;margin:0;padding:0;}
body{font-family:'Segoe UI',Arial,sans-serif;color:#1a1a1a;line-height:1.7;}
:root{--gold:#C8920A;--gold-dark:#a8760a;--cream:#FAF7F0;--muted:#888;--border:#e8e4dc;}
.wrap{max-width:760px;margin:0 auto;padding:32px 5% 64px;}
.eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:10px;}
.post-title{font-size:clamp(26px,4vw,40px);font-weight:800;line-height:1.2;margin-bottom:10px;}
.post-meta{font-size:13px;color:var(--muted);margin-bottom:24px;}
.post-image{width:100%;border-radius:14px;margin-bottom:24px;display:block;}
.post-body{font-size:16px;color:#333;}
.post-body p{margin-bottom:16px;}
.post-body h1,.post-body h2,.post-body h3{margin:28px 0 12px;font-weight:800;line-height:1.3;}
.post-body ul,.post-body ol{margin:0 0 16px 24px;}
.post-body li{margin-bottom:6px;}
.post-body a{color:var(--gold-dark);}
.post-body blockquote{border-left:3px solid var(--gold);padding-left:16px;color:#555;margin:20px 0;font-style:italic;}
.post-body img{max-width:100%;height:auto;display:block;border-radius:14px;margin:24px auto;}
.post-body table{width:100%;border-collapse:collapse;margin:20px 0;font-size:14px;}
.post-body th{background:var(--gold);color:#fff;text-align:left;padding:10px 14px;font-weight:700;}
.post-body td{padding:10px 14px;border-bottom:1px solid var(--border);}
.post-body tr:nth-child(even) td{background:var(--cream);}
.post-body table td:first-child{font-weight:800;color:var(--gold-dark);white-space:nowrap;}
.back-link{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--gold-dark);text-decoration:none;font-weight:600;margin-bottom:24px;}
.back-link:hover{text-decoration:underline;}
.tag{display:inline-block;background:#fff0e0;color:var(--gold-dark);font-size:11px;font-weight:700;padding:4px 12px;border-radius:20px;text-transform:uppercase;letter-spacing:.06em;margin-right:6px;}
.video-embed{position:relative;width:100%;padding-bottom:56.25%;border-radius:14px;overflow:hidden;margin-bottom:24px;background:#000;}
.video-embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0;}

/* List page styles */
.list-hero{padding:.5rem 0 0;margin-bottom:1.5rem;}
.list-hero h1{font-size:clamp(26px,4vw,38px);font-weight:800;color:#12161C;margin-bottom:6px;}
.list-hero p{font-size:15px;color:#4A5868;max-width:640px;margin:0;}
.post-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;}
.post-card{border:1px solid var(--border);border-radius:14px;overflow:hidden;text-decoration:none;color:inherit;transition:box-shadow .2s,transform .2s;display:block;background:#fff;}
.post-card:hover{box-shadow:0 6px 20px rgba(0,0,0,.08);transform:translateY(-2px);}
.post-card-img{width:100%;height:160px;object-fit:cover;object-position:center 8%;background:var(--cream);}
.post-card-body{padding:16px;}
.post-card-date{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px;}
.post-card-title{font-size:16px;font-weight:700;margin-bottom:6px;line-height:1.35;}
.post-card-summary{font-size:13px;color:#666;line-height:1.6;}
.empty-state{color:var(--muted);font-size:14px;text-align:center;padding:40px 0;}
.wrap-wide{max-width:1240px;}
@media(max-width:600px){.wrap{padding:20px 5% 48px;}}
</style>
</head>
<body>
${HEADER}
<div class="wrap${wide ? ' wrap-wide' : ''}">
${bodyHtml}
</div>
${FOOTER}
${FOOTER_PLAYER}
${DONATE_SCRIPT}
</body>
</html>`;
}

function buildCollection(collectionFolder, config) {
  const srcDir = path.join(CONTENT_DIR, collectionFolder);
  if (!fs.existsSync(srcDir)) {
    console.log(`No content folder for ${collectionFolder}, skipping.`);
    return;
  }

  const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.md'));
  const posts = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(srcDir, file), 'utf8');
    const { data, content } = matter(raw);
    const slug = slugFromFilename(file);
    const bodyHtml = marked.parse(content || '');

    const post = {
      slug,
      title: data.title || 'Untitled',
      seo_title: data.seo_title || data.title || 'Untitled',
      date: data.date || null,
      dateFormatted: formatDate(data.date),
      summary: data.summary || '',
      image: data.image || null,
      image_position: data.image_position || null,
      url: `/${config.urlPath}/${slug}/`,
      // Collection-specific extra fields
      tags: data.tags || [],
      category: data.category || null,
      entry_type: data.entry_type || null,
      submitted_by: data.submitted_by || null,
      preacher: data.preacher || null,
      preacher_bio: data.preacher_bio || null,
      // Writer byline fields (Lifestyle columns)
      author: data.author || null,
      author_title: data.author_title || null,
      author_photo: data.author_photo || null,
      author_bio: data.author_bio || null,
      series: data.series || null,
      youtube_id: data.youtube_id || null,
      audio_url: data.audio_url || null,
      // Event-specific fields
      event_date: data.event_date || null,
      event_date_formatted: formatDate(data.event_date),
      event_end_date: data.event_end_date || null,
      event_time: data.event_time || null,
      location: data.location || null,
      register_url: data.register_url || null,
      register_label: data.register_label || null,
      performer: data.performer || null,
      tag: data.tag || null,
      past: data.past || false,
      price: data.price || null,
      price_currency: data.price_currency || null,
      // Daily Bread-specific fields
      scripture_ref: data.scripture_ref || null,
      scripture_text: data.scripture_text || null,
      prayer: data.prayer || null,
    };

    posts.push({ ...post, bodyHtml, raw: data });
  }

  // Sort newest first
  posts.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  // Events: mark as past automatically once the event (or its end date) is over,
  // so finished events drop off the homepage and move to "Past events".
  if (config.urlPath === 'events') {
    const DAY = 24 * 3600 * 1000;
    for (const p of posts) {
      const end = Date.parse(p.event_end_date || p.event_date || '');
      if (!isNaN(end) && end + DAY < Date.now()) p.past = true;
    }
    // Upcoming soonest first, then past events most recent first
    posts.sort((a, b) => {
      if (a.past !== b.past) return a.past ? 1 : -1;
      const da = Date.parse(a.event_date || a.date || 0), db = Date.parse(b.event_date || b.date || 0);
      return a.past ? db - da : da - db;
    });
  }

  // Write JSON index (for the listing page to fetch client-side, if needed)
  const indexJsonPath = path.join(srcDir, 'index.json');
  fs.writeFileSync(
    indexJsonPath,
    JSON.stringify(posts.map(({ bodyHtml, raw, ...rest }) => rest), null, 2)
  );

  // Generate individual post pages
  const outDir = path.join(ROOT, config.urlPath);
  for (const post of posts) {
    const postDir = path.join(outDir, post.slug);
    fs.mkdirSync(postDir, { recursive: true });

    let mediaHtml = '';
    if (post.youtube_id) {
      mediaHtml += `<div class="video-embed"><iframe src="https://www.youtube.com/embed/${escapeHtml(post.youtube_id)}" title="${escapeHtml(post.title)}" allowfullscreen></iframe></div>`;
    }
    if (post.audio_url) {
      if (post.audio_url.includes('mixcloud.com')) {
        const mixPath = post.audio_url.replace('https://www.mixcloud.com', '').replace(/\/$/, '') + '/';
        const mixEmbed = `https://www.mixcloud.com/widget/iframe/?hide_cover=1&feed=${encodeURIComponent(mixPath)}`;
        mediaHtml += `<div style="margin-bottom:24px;"><iframe width="100%" height="120" src="${mixEmbed}" frameborder="0" allowfullscreen allow="autoplay"></iframe></div>`;
      } else {
        mediaHtml += `<audio controls style="width:100%;margin-bottom:24px;"><source src="${escapeHtml(post.audio_url)}"></audio>`;
      }
    }
    if (post.image && !post.youtube_id) {
      mediaHtml += `<img class="post-image" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}">`;
    }

    // Some entries (esp. Preaching & Teaching) only have a one-line body in the CMS
    // ("How to be Street Smart") with the real substance sitting unused in `summary`.
    // When the raw body is too thin to stand as a page on its own, promote the
    // summary into the visible body instead of leaving the page almost empty.
    const rawBodyWordCount = (post.bodyHtml || '').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    let effectiveBodyHtml = post.bodyHtml;
    if (rawBodyWordCount < 25 && post.summary) {
      const shortLine = (post.bodyHtml || '').replace(/<\/?p>/g, '').trim();
      effectiveBodyHtml = (shortLine ? `<p style="font-weight:700;color:var(--gold-dark);">${shortLine}</p>` : '')
        + `<p>${escapeHtml(post.summary)}</p>`;
      if (post.preacher) {
        effectiveBodyHtml += `<p>This teaching is part of Sunny 88.7 FM's Preaching &amp; Teaching lineup${post.series ? `, part of the <em>${escapeHtml(post.series)}</em> series` : ''}. Tune in to Sunny 88.7 FM or stream live at <a href="/listen-live/">sunnygh.com/listen-live</a> to catch more from ${escapeHtml(post.preacher)} and our other daily preachers.</p>`;
      }
    }

    let metaParts = [];
    if (post.author) metaParts.push(`By <strong>${escapeHtml(post.author)}</strong>${post.author_title ? `, ${escapeHtml(post.author_title)}` : ''}`);
    if (post.dateFormatted) metaParts.push(post.dateFormatted);
    if (post.preacher) metaParts.push(`Preacher: ${escapeHtml(post.preacher)}`);
    if (post.submitted_by) metaParts.push(`Submitted by: ${escapeHtml(post.submitted_by)}`);
    if (post.series) metaParts.push(`Series: ${escapeHtml(post.series)}`);

    let tagsHtml = '';
    const allTags = [
      ...(post.category ? [post.category] : []),
      ...(post.tags || []),
      ...(post.entry_type ? [post.entry_type] : []),
    ];
    if (allTags.length) {
      tagsHtml = `<div style="margin-bottom:16px;">${allTags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>`;
    }

    const dailyBreadHtml = config.urlPath === 'daily-bread' && (post.scripture_text || post.scripture_ref) ? `
      <div style="background:linear-gradient(135deg,#1a1200 0%,#0A0E1A 100%);border-radius:14px;padding:32px 28px;margin-bottom:28px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.18em;color:#D4AF37;font-weight:700;margin-bottom:14px;">📖 Today's Scripture</div>
        ${post.scripture_text ? `<div style="font-family:'Playfair Display',serif;font-size:20px;font-style:italic;line-height:1.7;color:#fff;margin-bottom:10px;">"${escapeHtml(post.scripture_text)}"</div>` : ''}
        ${post.scripture_ref ? `<div style="font-size:14px;color:#D4AF37;font-weight:700;">— ${escapeHtml(post.scripture_ref)}</div>` : ''}
      </div>
    ` : '';

    const dailyBreadPrayerHtml = config.urlPath === 'daily-bread' && post.prayer ? `
      <div style="background:var(--cream);border-left:4px solid var(--gold-dark);border-radius:8px;padding:24px 26px;margin:28px 0;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:10px;">🙏 Prayer</div>
        <div style="font-size:15px;line-height:1.8;color:var(--dark);">${escapeHtml(post.prayer)}</div>
      </div>
    ` : '';

    const dailyBreadShareHtml = config.urlPath === 'daily-bread' ? `
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:28px 0;">
        <a href="https://wa.me/?text=${encodeURIComponent((post.scripture_text ? '"' + post.scripture_text + '" — ' + (post.scripture_ref || '') + '\n\n' : '') + post.title + '\n\nhttps://sunnygh.com' + post.url)}" target="_blank" style="display:inline-flex;align-items:center;gap:8px;background:#25D366;color:#fff;padding:11px 22px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">💬 Share with a Friend</a>
        <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent('https://sunnygh.com' + post.url)}" target="_blank" style="display:inline-flex;align-items:center;gap:8px;background:#1877f2;color:#fff;padding:11px 22px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">Share on Facebook</a>
      </div>
    ` : '';

    const eventInfoHtml = config.urlPath === 'events' ? `
      <div style="background:var(--cream);border-radius:12px;padding:20px 24px;margin-bottom:24px;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;">
        ${post.event_date_formatted ? `<div><div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:4px;">📅 Date</div><div style="font-size:15px;font-weight:700;">${escapeHtml(post.event_date_formatted)}</div></div>` : ''}
        ${post.event_time ? `<div><div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:4px;">🕐 Time</div><div style="font-size:15px;font-weight:700;">${escapeHtml(post.event_time)}</div></div>` : ''}
        ${post.location ? `<div><div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:4px;">📍 Location</div><div style="font-size:15px;font-weight:700;">${escapeHtml(post.location)}</div></div>` : ''}
        ${post.tag ? `<div><div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:4px;">🏷️ Type</div><div style="font-size:15px;font-weight:700;">${escapeHtml(post.tag)}</div></div>` : ''}
      </div>
      ${post.register_url ? `<a href="${escapeHtml(post.register_url)}" style="display:inline-flex;align-items:center;gap:8px;background:#0F3D2B;color:#fff;padding:12px 24px;border-radius:8px;font-size:15px;font-weight:700;text-decoration:none;margin:0 10px 24px 0;">${escapeHtml(post.register_label || 'Register now')} &rarr;</a>` : ''}
      <a href="https://wa.me/233545223324?text=${encodeURIComponent('Hi, I would like to register for ' + post.title)}" target="_blank" style="display:inline-flex;align-items:center;gap:8px;background:#25D366;color:#fff;padding:12px 24px;border-radius:8px;font-size:15px;font-weight:700;text-decoration:none;margin-bottom:24px;">💬 Register via WhatsApp</a>
    ` : '';

    const preacherBioHtml = post.preacher_bio ? `
      <div style="background:var(--cream);border-radius:12px;padding:20px 24px;margin:24px 0;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:8px;">About ${escapeHtml(post.preacher || 'the Preacher')}</div>
        <div style="font-size:14px;line-height:1.75;color:#444;">${escapeHtml(post.preacher_bio)}</div>
      </div>
    ` : '';

    const isLifestyle = config.urlPath === 'lifestyle';
    const lifestyleAuthorHtml = isLifestyle && post.author ? `
      <div style="display:flex;gap:16px;align-items:flex-start;background:var(--cream);border-radius:12px;padding:20px 24px;margin:28px 0 16px;">
        ${post.author_photo ? `<img src="${escapeHtml(post.author_photo)}" alt="${escapeHtml(post.author)}" loading="lazy" style="width:64px;height:64px;border-radius:50%;object-fit:cover;flex-shrink:0;">` : ''}
        <div>
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:4px;">About the writer</div>
          <div style="font-size:16px;font-weight:800;margin-bottom:6px;">${escapeHtml(post.author)}${post.author_title ? `<span style="font-weight:500;color:#666;font-size:14px;"> · ${escapeHtml(post.author_title)}</span>` : ''}</div>
          ${post.author_bio ? `<div style="font-size:14px;line-height:1.7;color:#444;">${escapeHtml(post.author_bio)}</div>` : ''}
        </div>
      </div>` : '';
    const lifestyleFooterHtml = isLifestyle ? `
      ${lifestyleAuthorHtml}
      ${post.author ? `<p style="font-size:13px;color:#777;font-style:italic;margin:0 0 20px;">The views expressed in this article are the writer's own and do not necessarily reflect those of Sunny 88.7 FM.</p>` : ''}
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:0 0 28px;">
        <a href="https://wa.me/?text=${encodeURIComponent(post.title + '\n\nhttps://sunnygh.com' + post.url)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;background:#25D366;color:#fff;padding:11px 22px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">💬 Share on WhatsApp</a>
        <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent('https://sunnygh.com' + post.url)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;background:#1877f2;color:#fff;padding:11px 22px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">Share on Facebook</a>
        <a href="/lifestyle/#write-for-us" style="display:inline-flex;align-items:center;gap:8px;background:#fff;border:1.5px solid var(--border);color:var(--dark);padding:11px 22px;border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;">✍️ Write for Sunny Lifestyle</a>
      </div>` : '';

    const bodyHtml = `
      <a href="/${config.urlPath}/" class="back-link">&larr; Back to ${escapeHtml(config.label)}</a>
      <div class="eyebrow">${escapeHtml(config.label)}</div>
      <h1 class="post-title">${escapeHtml(post.title)}</h1>
      <div class="post-meta">${metaParts.join(' &middot; ')}</div>
      ${tagsHtml}
      ${mediaHtml}
      ${dailyBreadHtml}
      ${eventInfoHtml}
      <div class="post-body">${effectiveBodyHtml}</div>
      ${preacherBioHtml}
      ${lifestyleFooterHtml}
      ${dailyBreadPrayerHtml}
      ${dailyBreadShareHtml}
      ${config.urlPath === 'news' ? renderSisterSection('article') : ''}
    `;
    

    let eventJsonLd = null;
    if (config.urlPath === 'events' && post.event_date) {
      eventJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: post.title,
        startDate: post.event_date,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
        location: {
          '@type': 'Place',
          name: post.location || 'Ghana',
          address: post.location || 'Ghana',
        },
        image: post.image ? [`https://sunnygh.com${post.image}`] : undefined,
        description: post.summary || post.title,
        // No finish time given: the date alone says it ends that day, rather than the moment it starts.
        endDate: post.event_end_date || new Date(post.event_date).toISOString().slice(0, 10),
        performer: {
          '@type': 'PerformingGroup',
          name: post.performer || 'Sunny 88.7 FM',
        },
        organizer: {
          '@type': 'Organization',
          name: 'Sunny 88.7 FM',
          url: 'https://sunnygh.com',
        },
        offers: post.price ? {
          '@type': 'Offer',
          price: String(post.price).replace(/[^0-9.]/g, ''),
          priceCurrency: post.price_currency || 'GHS',
          availability: 'https://schema.org/InStock',
          validFrom: post.date || new Date().toISOString(),
          url: `https://sunnygh.com/${config.urlPath}/${post.slug}/`,
        } : undefined,
      };
    }

    // Article structured data for every non-event post (News -> NewsArticle),
    // so Google can show Sunny stories in Top Stories / Discover.
    let articleJsonLd = null;
    if (config.urlPath !== 'events') {
      const abs = u => (u && u.startsWith('/') ? `https://sunnygh.com${u}` : u);
      const published = post.date ? new Date(post.date).toISOString() : undefined;
      articleJsonLd = {
        '@context': 'https://schema.org',
        '@type': config.urlPath === 'news' ? 'NewsArticle' : 'Article',
        headline: String(post.title).slice(0, 110),
        description: post.summary || undefined,
        image: post.image ? [abs(post.image)] : ['https://sunnygh.com/sunny-fm-logo.png'],
        datePublished: published,
        dateModified: published,
        author: post.author
          ? { '@type': 'Person', name: post.author }
          : { '@type': 'Organization', name: 'Sunny 88.7 FM', url: 'https://sunnygh.com/' },
        publisher: {
          '@type': 'Organization',
          name: 'Sunny 88.7 FM',
          logo: { '@type': 'ImageObject', url: 'https://sunnygh.com/sunny-fm-logo.png' },
        },
        mainEntityOfPage: { '@type': 'WebPage', '@id': `https://sunnygh.com${post.url}` },
        articleSection: config.label,
      };
    }

    const html = pageShell({
      title: post.seo_title || post.title,
      description: post.summary || post.title,
      bodyHtml,
      ogImage: post.image,
      jsonLd: eventJsonLd || articleJsonLd,
      url: post.url,
      noindex: config.noindex,
    });

    fs.writeFileSync(path.join(postDir, 'index.html'), html);
  }

  // Generate the listing page
  let cardsHtml;
  if (posts.length === 0) {
    cardsHtml = `<div class="empty-state">No posts yet — check back soon!</div>`;
  } else {
    const renderCard = post => {
      const img = post.image
        ? `<img class="post-card-img" src="${escapeHtml(post.image)}" alt="${escapeHtml(post.title)}"${post.image_position ? ` style="object-position:${escapeHtml(post.image_position)};"` : ''}>`
        : config.urlPath === 'daily-bread'
          ? `<div class="post-card-img" style="display:flex;align-items:center;justify-content:center;font-size:32px;background:linear-gradient(135deg,#1a1200,#0A0E1A);">📖</div>`
          : `<div class="post-card-img" style="display:flex;align-items:center;justify-content:center;font-size:32px;">${config.urlPath === 'preaching-teaching' ? '📖' : config.urlPath === 'prayer-testimonies' ? '🙏' : config.urlPath === 'lifestyle' ? '✨' : config.urlPath === 'gospel-countdown' ? '🎵' : config.urlPath === 'worship-chart' ? '🌍' : config.urlPath === 'contemporary-chart' ? '🎧' : '📰'}</div>`;
      const cardSummary = config.urlPath === 'daily-bread' && post.scripture_ref
        ? `<span style="color:var(--gold-dark);font-weight:700;">${escapeHtml(post.scripture_ref)}</span> — ${escapeHtml(post.summary)}`
        : escapeHtml(post.summary);
      return `
        <a href="${post.url}" class="post-card">
          ${img}
          <div class="post-card-body">
            <div class="post-card-date">${post.author ? `${escapeHtml(post.author)} &middot; ` : ''}${post.dateFormatted}</div>
            <div class="post-card-title">${escapeHtml(post.title)}</div>
            <div class="post-card-summary">${cardSummary}</div>
          </div>
        </a>
      `;
    };
    if (config.urlPath === 'events') {
      const upcoming = posts.filter(p => !p.past), past = posts.filter(p => p.past);
      cardsHtml = (upcoming.length
          ? `<div class="post-grid">${upcoming.map(renderCard).join('')}</div>`
          : `<div class="empty-state">No upcoming events right now — check back soon!</div>`)
        + (past.length
          ? `<h2 style="font-size:20px;font-weight:800;margin:2.5rem 0 1rem;">Past events</h2><div class="post-grid" style="opacity:.8;">${past.map(renderCard).join('')}</div>`
          : '');
    } else {
      cardsHtml = `<div class="post-grid">` + posts.map(renderCard).join('') + `</div>`;
    }
  }

  const testimonyForm = config.urlPath === 'prayer-testimonies' ? `
    <div style="background:var(--cream);border-radius:16px;padding:2rem 1.5rem;margin-top:2rem;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:8px;">Share With Us</div>
      <h2 style="font-size:clamp(20px,3vw,28px);font-weight:800;margin-bottom:8px;">Share Your Testimony</h2>
      <p style="font-size:14px;color:#555;margin-bottom:24px;">Has God done something amazing in your life? We'd love to hear it — and share it to encourage others.</p>
      <form name="testimony-submission" method="POST" data-netlify="true" netlify-honeypot="bot-field" action="/prayer-testimonies/thank-you/" style="display:grid;gap:14px;">
        <input type="hidden" name="form-name" value="testimony-submission">
        <p style="display:none;"><label>Don't fill this out: <input name="bot-field"></label></p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <div>
            <label style="font-size:12px;font-weight:700;color:#333;display:block;margin-bottom:6px;">Your Name *</label>
            <input type="text" name="name" required placeholder="Full name" style="width:100%;padding:10px 14px;border:1px solid var(--border);border-radius:8px;font-size:14px;font-family:inherit;outline:none;">
          </div>
          <div>
            <label style="font-size:12px;font-weight:700;color:#333;display:block;margin-bottom:6px;">Phone / WhatsApp</label>
            <input type="tel" name="phone" placeholder="e.g. 054 522 3324" style="width:100%;padding:10px 14px;border:1px solid var(--border);border-radius:8px;font-size:14px;font-family:inherit;outline:none;">
          </div>
        </div>
        <div>
          <label style="font-size:12px;font-weight:700;color:#333;display:block;margin-bottom:6px;">Your Testimony *</label>
          <textarea name="testimony" required rows="6" placeholder="Tell us what God has done in your life..." style="width:100%;padding:10px 14px;border:1px solid var(--border);border-radius:8px;font-size:14px;font-family:inherit;outline:none;resize:vertical;"></textarea>
        </div>
        <div>
          <label style="font-size:12px;font-weight:700;color:#333;display:block;margin-bottom:6px;">May we share this on air or online?</label>
          <select name="permission" style="width:100%;padding:10px 14px;border:1px solid var(--border);border-radius:8px;font-size:14px;font-family:inherit;outline:none;background:#fff;">
            <option value="yes-both">Yes — on air and online</option>
            <option value="yes-online">Online only</option>
            <option value="yes-onair">On air only</option>
            <option value="no">No — just for your team</option>
          </select>
        </div>
        <button type="submit" style="background:var(--gold);color:#fff;border:none;padding:14px 28px;border-radius:8px;font-size:15px;font-weight:700;cursor:pointer;width:fit-content;">🙏 Submit My Testimony</button>
      </form>
    </div>
  ` : '';

  const testimonySuccessBanner = config.urlPath === 'prayer-testimonies' ? `
    <div id="testimony-success-banner" style="display:none;background:#ECFDF5;border:1.5px solid #10B981;border-radius:14px;padding:18px 22px;margin-bottom:1.5rem;align-items:center;gap:12px;">
      <span style="font-size:22px;">✅</span>
      <div>
        <div style="font-weight:800;color:#065F46;font-size:15px;">Thank you, your testimony was received!</div>
        <div style="font-size:13px;color:#065F46;opacity:.85;">Our team will review it, and it may be shared on air or here on the site soon.</div>
      </div>
    </div>
    <script>
      if (window.location.search.indexOf('submitted=true') !== -1) {
        var b = document.getElementById('testimony-success-banner');
        if (b) { b.style.display = 'flex'; b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      }
    </script>
  ` : '';

  const listBody = `
    <div class="list-hero">
      <h1>${getCollectionEmoji(config.urlPath)} ${escapeHtml(config.label)}</h1>
      <p>${getCollectionTagline(config.urlPath)}</p>
    </div>
    ${testimonySuccessBanner}
    ${cardsHtml}
    ${testimonyForm}
    ${config.urlPath === 'lifestyle' ? `
    <div id="write-for-us" style="background:var(--cream);border-radius:16px;padding:2rem 1.5rem;margin-top:2rem;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold-dark);font-weight:700;margin-bottom:8px;">Write for us</div>
      <h2 style="font-size:clamp(20px,3vw,28px);font-weight:800;margin-bottom:8px;">Have something to say?</h2>
      <p style="font-size:14px;color:#555;margin-bottom:18px;line-height:1.7;">We welcome thoughtful lifestyle and opinion pieces on faith, marriage, family, culture, work and everyday Christian living. Send your article (600 to 1,200 words), a short bio and a clear photo of yourself. Our editors review every submission and may edit for length and clarity.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <a href="mailto:info@sunnygh.com?subject=${encodeURIComponent('Lifestyle article submission')}" style="display:inline-flex;align-items:center;gap:8px;background:var(--gold);color:#fff;padding:12px 24px;border-radius:8px;font-size:15px;font-weight:700;text-decoration:none;">✉️ Email info@sunnygh.com</a>
        <a href="https://wa.me/233545223324?text=${encodeURIComponent('Hi Sunny FM, I would like to submit a lifestyle article.')}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;background:#25D366;color:#fff;padding:12px 24px;border-radius:8px;font-size:15px;font-weight:700;text-decoration:none;">💬 WhatsApp us</a>
      </div>
    </div>` : ''}
  `;

  const listHtml = pageShell({
    title: config.label,
    seoTitle: config.seoTitle,
    description: config.seoDescription || getCollectionTagline(config.urlPath),
    bodyHtml: listBody,
    wide: true,
    url: `/${config.urlPath}/`,
    noindex: config.noindex,
  });

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), listHtml);

  console.log(`Built ${posts.length} post(s) for ${config.label}`);
  return posts;
}

function getCollectionEmoji(urlPath) {
  switch (urlPath) {
    case 'news': return '📰';
    case 'lifestyle': return '✨';
    case 'prayer-testimonies': return '🙏';
    case 'preaching-teaching': return '📖';
    case 'events': return '📅';
    case 'gospel-countdown': return '🎵';
    case 'worship-chart': return '🌍';
    case 'contemporary-chart': return '🎧';
    default: return '';
  }
}

function getCollectionTagline(urlPath) {
  switch (urlPath) {
    case 'news': return 'The latest news and announcements from Sunny 88.7 FM and our community.';
    case 'lifestyle': return "Faith is not just for Sundays. It's how we love, parent, eat, work, and live.";
    case 'prayer-testimonies': return "You don't have to carry it alone. Bring your needs to God with us — and be encouraged by what He has already done.";
    case 'preaching-teaching': return 'Catch up on sermons and teachings from our roster of pastors and ministers.';
    case 'events': return 'Crusades, conferences, and community programs from Sunny 88.7 FM.';
    case 'gospel-countdown': return "Ghana's favourite gospel songs, ranked every week on Sunny 88.7 FM.";
    case 'worship-chart': return "Tracking the world's most-played Christian worship songs on radio, powered by Muzooka's music recognition technology.";
    case 'contemporary-chart': return "Tracking the world's most-played Christian contemporary songs on radio, powered by Muzooka's music recognition technology.";
    default: return '';
  }
}

// ── LEGAL PAGES (Privacy Policy / Terms) ──
// Required for Google AdSense approval and general compliance.
function buildLegalPages() {
  const lastUpdated = formatDate(new Date().toISOString());

  const privacyBody = `
    <div class="eyebrow">Legal</div>
    <h1 class="post-title">Privacy Policy</h1>
    <div class="post-meta">Last updated: ${lastUpdated}</div>
    <div class="post-body">
      <p>This Privacy Policy explains how Sunny 88.7 FM ("Sunny FM", "we", "us", "our"), operated by Sky Broadcasting Ltd., collects, uses, and protects information when you visit sunnygh.com (the "Site") or use our streaming, TV, and related services.</p>

      <h2>Information We Collect</h2>
      <p>We collect information in the following ways:</p>
      <ul>
        <li><strong>Automatically collected data:</strong> When you visit the Site, we use Google Analytics to collect standard usage data such as pages visited, time on site, device and browser type, and approximate location, to help us understand how the Site is used.</li>
        <li><strong>Cookies and similar technologies:</strong> We and our partners (including Google) use cookies and similar technologies to operate the Site, remember preferences, and serve relevant advertising.</li>
        <li><strong>Information you provide directly:</strong> If you submit a prayer request or testimony, register for an event, contact us, or make a donation, we collect the information you choose to provide, such as your name, phone number, email address, and message content.</li>
        <li><strong>Payment information:</strong> Donations and certain payments are processed by Paystack. We do not store your card details — these are handled directly by Paystack under its own privacy and security policies.</li>
      </ul>

      <h2>Advertising and Google AdSense</h2>
      <p>Sunny FM uses Google AdSense to display advertising on the Site. Google, as a third-party vendor, uses cookies to serve ads based on your prior visits to this and other websites. Google's use of advertising cookies enables it and its partners to serve ads based on your visit to our Site and/or other sites on the internet.</p>
      <p>You may opt out of personalized advertising by visiting <a href="https://adssettings.google.com" target="_blank" rel="noopener">Google Ads Settings</a>. Visitors from the EEA, UK, and Switzerland are shown a consent management prompt allowing them to accept or decline non-essential cookies and personalized advertising before any such data is collected.</p>

      <h2>How We Use Information</h2>
      <ul>
        <li>To operate, maintain, and improve the Site and our broadcasts</li>
        <li>To respond to prayer requests, testimonies, event registrations, and enquiries</li>
        <li>To process donations and advertising bookings</li>
        <li>To understand Site usage through aggregated analytics</li>
        <li>To display relevant advertising through Google AdSense</li>
      </ul>

      <h2>Sharing of Information</h2>
      <p>We do not sell your personal information. We may share information with service providers who help us operate the Site (such as Google, for analytics and advertising, and Paystack, for payment processing), or when required by law.</p>

      <h2>Your Choices</h2>
      <p>You can control cookies through your browser settings, and manage ad personalization through <a href="https://adssettings.google.com" target="_blank" rel="noopener">Google Ads Settings</a>. If you are in the EEA, UK, or Switzerland, you can update your consent choices at any time via the consent prompt on the Site.</p>

      <h2>Children's Privacy</h2>
      <p>The Site is intended for a general audience and is not directed at children under 13. We do not knowingly collect personal information from children under 13.</p>

      <h2>Changes to This Policy</h2>
      <p>We may update this Privacy Policy from time to time. Changes will be posted on this page with an updated "Last updated" date.</p>

      <h2>Contact Us</h2>
      <p>If you have questions about this Privacy Policy, please contact us at <a href="mailto:info@sunnygh.com">info@sunnygh.com</a> or call 054 522 3324. Our address is 45 Hilla Limann Avenue, North Ridge, Accra, Ghana.</p>
    </div>
  `;

  const termsBody = `
    <div class="eyebrow">Legal</div>
    <h1 class="post-title">Terms of Use</h1>
    <div class="post-meta">Last updated: ${lastUpdated}</div>
    <div class="post-body">
      <p>Welcome to sunnygh.com, operated by Sunny 88.7 FM (Sky Broadcasting Ltd.). By accessing or using this Site, you agree to these Terms of Use.</p>

      <h2>Use of the Site</h2>
      <p>You may use the Site for lawful, personal, non-commercial purposes, including listening to our livestream, watching Sunny TV, reading content, and engaging with our community features (prayer requests, testimonies, event registration).</p>

      <h2>Content</h2>
      <p>All content on this Site — including articles, images, logos, audio, and video — is owned by or licensed to Sunny 88.7 FM and is protected by copyright. You may not reproduce, redistribute, or use our content for commercial purposes without written permission.</p>

      <h2>User Submissions</h2>
      <p>If you submit a testimony, prayer request, or other content to us, you grant Sunny FM permission to use, edit, and share it (on air and/or online) according to the sharing preference you select at submission.</p>

      <h2>Donations and Payments</h2>
      <p>Donations and advertising payments made through the Site are processed securely via Paystack. All donations are voluntary and non-refundable unless otherwise agreed in writing.</p>

      <h2>Third-Party Links and Advertising</h2>
      <p>The Site may display advertising, including through Google AdSense, and may link to third-party websites. We are not responsible for the content or practices of third-party sites.</p>

      <h2>Disclaimer</h2>
      <p>The Site and its content are provided "as is" without warranties of any kind. We do our best to keep information accurate and up to date but cannot guarantee it is error-free.</p>

      <h2>Changes</h2>
      <p>We may update these Terms from time to time. Continued use of the Site after changes constitutes acceptance of the updated Terms.</p>

      <h2>Contact Us</h2>
      <p>Questions about these Terms can be sent to <a href="mailto:info@sunnygh.com">info@sunnygh.com</a> or 054 522 3324.</p>
    </div>
  `;

  const pages = [
    { slug: 'privacy-policy', title: 'Privacy Policy', description: "Sunny 88.7 FM's Privacy Policy — how we collect, use, and protect your information.", body: privacyBody },
    { slug: 'terms', title: 'Terms of Use', description: "Sunny 88.7 FM's Terms of Use for sunnygh.com.", body: termsBody },
  ];

  for (const page of pages) {
    const html = pageShell({
      title: page.title,
      description: page.description,
      bodyHtml: page.body,
      url: `/${page.slug}/`,
    });
    const outDir = path.join(ROOT, page.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), html);
  }
  console.log('Built legal pages: privacy-policy, terms');
}
buildLegalPages();

function buildResourcePages() {
  const stations = [
    {
      name: 'Sunny 88.7 FM',
      location: 'Accra, Greater Accra',
      desc: "Ghana's premier Christian radio station, broadcasting positive soul music, worship, preaching and devotions live from Accra since 2002. Stream free online or tune to 88.7 FM.",
      url: '/listen-live/',
      cta: 'Listen to Sunny FM live →',
      featured: true,
    },
    {
      name: 'Spirit 88.3 FM',
      location: 'Kumasi, Ashanti Region',
      desc: "Sunny FM's sister station in the Starcom Group, broadcasting gospel music and faith-based programming to the Ashanti Region from Kumasi.",
      url: 'https://spiritgh.com',
      cta: 'Visit Spirit FM →',
    },
    {
      name: 'Shaft FM 98.1',
      location: 'Obuasi, Ashanti Region',
      desc: 'A Starcom Group sister station broadcasting on 98.1 FM to Obuasi and the surrounding Ashanti Region.',
    },
    {
      name: 'Potters Radio 98.7',
      location: 'Accra, Greater Accra',
      desc: 'A Christian radio station broadcasting on 98.7 FM in the Greater Accra area.',
    },
    {
      name: 'Sweet Melodies 94.3 FM',
      location: 'Accra, Greater Accra',
      desc: 'A Christian contemporary station broadcasting from Accra since 2009, playing Christian and gospel music.',
    },
    {
      name: 'Life FM',
      location: 'Offinso, Ashanti Region',
      desc: 'A gospel station broadcasting from Offinso in partnership with Lifeword Broadcasting Ministry (USA), airing gospel music and community programs.',
    },
    {
      name: 'Sam Bennah Radio (SB-Radio)',
      location: 'Accra (online)',
      desc: 'A 24/7 Christian online radio station playing gospel music and godly messages.',
    },
    {
      name: 'Fullness In Christ Radio',
      location: 'Ashanti Region',
      desc: 'The official radio station of Fullness In Christ International Church, airing Christian talk and music programming.',
    },
  ];

  const stationCardsHtml = stations.map(s => `
        <div style="border:1px solid var(--border);border-radius:14px;padding:20px;${s.featured ? 'background:#fff9ec;border-color:var(--gold);' : ''}">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
            <h3 style="margin:0;font-size:19px;">${escapeHtml(s.name)}</h3>
            ${s.featured ? '<span class="tag" style="margin:0;">Featured</span>' : ''}
          </div>
          <div style="font-size:13px;color:var(--muted);margin-bottom:10px;">${escapeHtml(s.location)}</div>
          <p style="font-size:14.5px;color:#444;margin-bottom:${s.url ? '12px' : '0'};">${escapeHtml(s.desc)}</p>
          ${s.url ? `<a href="${s.url}" style="font-size:14px;font-weight:700;color:var(--gold-dark);text-decoration:none;">${escapeHtml(s.cta)}</a>` : ''}
        </div>`).join('\n');

  const faqs = [
    {
      q: 'What is the best Christian radio station in Ghana?',
      a: "Sunny 88.7 FM is one of Ghana's leading Christian radio stations, broadcasting worship music, gospel, preaching and devotions live from Accra since 2002. You can <a href=\"/listen-live/\">listen to Sunny FM live here</a>, free.",
    },
    {
      q: 'What are the gospel radio stations in Ghana?',
      a: 'Gospel radio stations in Ghana include Sunny 88.7 FM and Potters Radio 98.7 in Accra, Sweet Melodies 94.3 FM, Spirit 88.3 FM in Kumasi, Shaft FM 98.1 in Obuasi and Life FM in Offinso, plus online stations such as Sam Bennah Radio. Sunny FM also counts down Ghana\'s favourite gospel songs every week on the <a href="/gospel-countdown/">Sunny Top 10 Gospel Countdown</a>.',
    },
    {
      q: 'Which online radio stations in Accra play gospel music?',
      a: 'Sunny 88.7 FM streams gospel and worship music live from Accra 24/7 at <a href="/listen-live/">sunnygh.com/listen-live</a>, free and with no app needed. Potters Radio, Sweet Melodies and Sam Bennah Radio also stream online.',
    },
    {
      q: 'Which radio station airs Alpha Hour in Accra?',
      a: 'Sunny 88.7 FM airs Alpha Hour with Pastor Elvis Agyemang in Accra at 12 midnight, Monday to Saturday, and Spirit 88.3 FM airs it in Kumasi. See <a href="/alpha-hour/">how to listen to Alpha Hour on radio</a>.',
    },
    {
      q: 'Which Christian radio stations are in Accra?',
      a: 'Christian and gospel stations serving Accra include Sunny 88.7 FM, Potters Radio 98.7 and Sweet Melodies 94.3 FM, plus online stations such as Sam Bennah Radio.',
    },
    {
      q: 'Is there a gospel radio station in Kumasi?',
      a: "Yes. Spirit 88.3 FM, Sunny FM's sister station, broadcasts Christian and gospel programming to the Ashanti Region from Kumasi. Life FM in Offinso also airs gospel music.",
    },
    {
      q: 'Can I listen to Ghanaian Christian radio online for free?',
      a: 'Yes. Sunny FM and most Ghanaian Christian stations stream free online. Open the station\'s website on your phone, laptop or smart TV and press play. No app or sign-up is needed.',
    },
    {
      q: 'Can I listen to Ghana gospel radio from the UK, USA or Europe?',
      a: 'Yes. Online streams work anywhere in the world, so Ghanaians abroad can listen to Sunny FM live from the UK, USA, Germany, Canada or anywhere else with an internet connection.',
    },
    {
      q: 'What frequency is Sunny FM?',
      a: 'Sunny FM broadcasts on 88.7 FM in Accra and streams live 24/7 on sunnygh.com.',
    },
    {
      q: 'Where can I find this week\'s top gospel songs in Ghana?',
      a: 'Sunny FM counts down Ghana\'s favourite gospel songs every week on the <a href="/gospel-countdown/">Sunny Top 10 Gospel Countdown</a>.',
    },
  ];

  const stripTags = (h) => h.replace(/<[^>]+>/g, '');
  const faqHtml = faqs.map(f => `      <h3>${escapeHtml(f.q)}</h3>\n      <p>${f.a}</p>`).join('\n');

  const accra = stations.filter(s => /Accra/.test(s.location)).map(s => s.name);
  const ashanti = stations.filter(s => /Ashanti/.test(s.location)).map(s => s.name);

  const body = `
    <div class="eyebrow">Guide · ${new Date().getFullYear()}</div>
    <h1 class="post-title">Christian &amp; Gospel Radio Stations in Ghana</h1>
    <div class="post-meta">Updated ${formatDate(new Date().toISOString())}</div>
    <div class="post-body">
      <p>Looking for a Christian or gospel radio station in Ghana? This guide to gospel radio stations in Ghana lists Christian radio stations you can tune into on FM or stream free online, from Accra to Kumasi and beyond. Whether you want worship music, gospel hits, Bible teaching or a morning devotion, there's a station here for you.</p>
      <p>Want to start listening right now? <a href="/listen-live/"><strong>Press play on Sunny 88.7 FM live</strong></a>, Ghana's premier Christian radio station, streaming 24/7 from Accra.</p>
    </div>

    <div style="display:grid;gap:16px;margin:28px 0 32px;">
${stationCardsHtml}
    </div>

    <div class="post-body">
      <h2>Christian radio stations by region</h2>
      <p><strong>Greater Accra:</strong> ${accra.map(escapeHtml).join(', ')}.</p>
      <p><strong>Ashanti Region (Kumasi, Obuasi, Offinso):</strong> ${ashanti.map(escapeHtml).join(', ')}.</p>
      <p>Know a Christian station we've missed? Email <a href="mailto:info@sunnygh.com">info@sunnygh.com</a> and we'll consider adding it.</p>

      <h2>About Sunny 88.7 FM</h2>
      <p>Sunny 88.7 FM has broadcast positive soul music from Accra since 2002. The station plays worship and gospel music alongside preaching and teaching, prayer, family and lifestyle conversations, and the weekly <a href="/gospel-countdown/">Sunny Top 10 Gospel Countdown</a> of Ghana's favourite gospel songs. Sunny FM is part of the Starcom Group, together with sister stations Spirit 88.3 FM in Kumasi and Shaft FM in Obuasi. There's also <a href="/watch-tv/">Sunny TV</a>, which you can watch live online.</p>

      <h2>How to listen to Christian radio online in Ghana</h2>
      <p>Most Christian and gospel stations in Ghana stream live online for free. Here's how to listen to Sunny FM:</p>
      <ul>
        <li><strong>On your phone or laptop:</strong> go to <a href="/listen-live/">sunnygh.com/listen-live</a> and tap play.</li>
        <li><strong>On FM radio:</strong> tune to 88.7 FM anywhere in Accra's broadcast area.</li>
        <li><strong>On a smart TV:</strong> open sunnygh.com in the TV's browser, or see <a href="/how-to-watch-sunny-tv/">how to watch Sunny TV</a>.</li>
        <li><strong>From abroad:</strong> the online stream works in the UK, USA, Europe and everywhere else, with no VPN needed.</li>
      </ul>
      <p>Prefer television? See our guide to <a href="/christian-tv-stations-ghana/">Christian TV stations in Ghana</a>.</p>

      <h2>Frequently asked questions</h2>
${faqHtml}
    </div>
  `;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Christian Radio Stations in Ghana',
      itemListElement: stations.map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: s.name,
        ...(s.url ? { url: s.url.startsWith('http') ? s.url : `https://sunnygh.com${s.url}` } : {}),
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: stripTags(f.a) },
      })),
    },
  ];

  const html = pageShell({
    title: 'Christian & Gospel Radio Stations in Ghana',
    seoTitle: `Christian & Gospel Radio Stations in Ghana (${new Date().getFullYear()} Guide) — Accra & Kumasi | Sunny FM`,
    description: 'Gospel and Christian radio stations in Ghana: Sunny 88.7 FM, Spirit 88.3 FM, Potters Radio, Sweet Melodies and more. Find gospel radio stations in Accra and Kumasi and listen live online, free.',
    bodyHtml: body,
    url: '/christian-radio-stations-ghana/',
    jsonLd,
  });
  const outDir = path.join(ROOT, 'christian-radio-stations-ghana');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log('Built resource page: christian-radio-stations-ghana');
}

function buildTop10HubPage(allPostsByCollection) {
  const gospelPosts = allPostsByCollection['gospel-countdown'] || [];
  const worshipPosts = allPostsByCollection['worship-chart'] || [];
  const contemporaryPosts = allPostsByCollection['contemporary-chart'] || [];

  function renderChartCard(post, urlPath, emoji) {
    if (!post) return '';
    return `<a class="top10-card" href="${post.url}">
      <div class="top10-card-emoji">${emoji}</div>
      <div class="top10-card-body">
        <div class="top10-card-date">${escapeHtml(post.dateFormatted)}</div>
        <div class="top10-card-title">${escapeHtml(post.title)}</div>
        <div class="top10-card-summary">${escapeHtml(post.summary || '')}</div>
      </div>
    </a>`;
  }

  const body = `
<div class="eyebrow">Sunny 88.7 FM</div>
<h1 class="post-title" style="margin-bottom:8px;">Top 10 Charts</h1>
<p style="color:var(--muted);font-size:15px;margin-bottom:32px;max-width:600px;">
  Every week we track the songs Ghana and the world are playing most —
  from local gospel favourites to the biggest names in international
  Christian worship radio.
</p>

<h2 style="font-size:20px;font-weight:800;margin-bottom:14px;">🎵 Sunny Top 10 Gospel Countdown</h2>
<p style="color:var(--muted);font-size:14px;margin-bottom:16px;">Ghana's favourite gospel songs, ranked every week on Sunny 88.7 FM.</p>
<div class="top10-list" style="margin-bottom:36px;">
  ${gospelPosts.slice(0, 3).map(p => renderChartCard(p, 'gospel-countdown', '🎵')).join('')}
</div>
<a href="/gospel-countdown/" class="back-link" style="margin-bottom:36px;display:inline-flex;">See all countdown editions →</a>

<h2 style="font-size:20px;font-weight:800;margin-bottom:14px;margin-top:20px;">🌍 International Christian Worship Chart</h2>
<p style="color:var(--muted);font-size:14px;margin-bottom:16px;">Tracking the world's most-played Christian worship songs on radio, powered by Muzooka's music recognition technology.</p>
<div class="top10-list">
  ${worshipPosts.slice(0, 3).map(p => renderChartCard(p, 'worship-chart', '🌍')).join('')}
</div>
<a href="/worship-chart/" class="back-link" style="margin-top:16px;display:inline-flex;">See all Worship Chart editions →</a>

<h2 style="font-size:20px;font-weight:800;margin-bottom:14px;margin-top:20px;">🎧 International Christian Contemporary Chart</h2>
<p style="color:var(--muted);font-size:14px;margin-bottom:16px;">Tracking the world's most-played Christian contemporary songs on radio, powered by Muzooka's music recognition technology.</p>
<div class="top10-list">
  ${contemporaryPosts.slice(0, 3).map(p => renderChartCard(p, 'contemporary-chart', '🎧')).join('')}
</div>
<a href="/contemporary-chart/" class="back-link" style="margin-top:16px;display:inline-flex;">See all Contemporary Chart editions →</a>

<style>
.top10-list{display:flex;flex-direction:column;gap:12px;}
.top10-card{display:flex;gap:14px;align-items:flex-start;border:1px solid var(--border);border-radius:14px;padding:16px;text-decoration:none;color:inherit;background:#fff;transition:box-shadow .2s,transform .2s;}
.top10-card:hover{box-shadow:0 6px 20px rgba(0,0,0,.08);transform:translateY(-2px);}
.top10-card-emoji{font-size:26px;line-height:1;flex-shrink:0;}
.top10-card-date{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px;}
.top10-card-title{font-size:15px;font-weight:700;margin-bottom:4px;line-height:1.35;}
.top10-card-summary{font-size:13px;color:#666;line-height:1.6;}
</style>
`;

  const html = pageShell({
    title: 'Top 10 Charts',
    seoTitle: 'Christian Music Charts — Gospel, Worship & Contemporary Top 10 | Sunny 88.7 FM',
    description: "All of Sunny 88.7 FM's Christian music charts in one place — the Sunny Top 10 Gospel Countdown for Ghana's favourite gospel songs, the International Christian Worship Chart and the International Christian Contemporary Chart.",
    bodyHtml: body,
    url: '/top-10/',
  });
  const outDir = path.join(ROOT, 'top-10');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log('Built Top 10 hub page (/top-10/)');
}
buildResourcePages();

function buildChristianTvPage() {
  const stations = [
    { name: 'Sunny TV', location: 'Accra, Greater Accra', featured: true, url: '/watch-tv/', cta: 'Watch Sunny TV live →', url2: '/how-to-watch-sunny-tv/', cta2: 'Get the app for your TV →',
      desc: 'A Christian television station broadcasting gospel music, worship, church services and preaching from Accra, 24 hours a day. Sister station of Sunny 88.7 FM — watch free on the Sunny TV app for Fire TV, Google TV, Android TV, LG Smart TV, iPhone and Android, or online.' },
    { name: 'Pent TV', location: 'Accra, Greater Accra',
      desc: 'The television network of The Church of Pentecost, broadcasting sermons, Bible teaching and family-friendly programming.' },
    { name: 'AGTV (Assemblies of God TV)', location: 'Ghana',
      desc: 'The television station of the Assemblies of God, Ghana, airing gospel, leadership and church programming.' },
    { name: 'Genesis TV', location: 'Ghana',
      desc: 'Founded by Elvis Agyemang of Grace Mountain Ministry, broadcasting crusades, testimonies and ministry programmes.' },
    { name: 'Hope Channel Ghana', location: 'Ghana',
      desc: 'Operated by the Seventh-day Adventist Church, with spiritual, health and educational programming.' },
    { name: 'Lumen Christi TV', location: 'Ghana',
      desc: 'A Catholic television channel in Ghana covering Mass, church events and spiritual programmes.' },
    { name: 'Dominion TV', location: 'Ghana',
      desc: 'A Christian television channel broadcasting gospel and ministry programmes.' },
    { name: 'Praise TV', location: 'Ghana',
      desc: 'A gospel-centred channel featuring Christian movies, music videos and inspirational programming.' },
    { name: 'MBN TV', location: 'Accra, Greater Accra',
      desc: 'A Christian broadcasting station and studio based in Accra.' },
  ];

  const cards = stations.map(s => `
        <div style="border:1px solid var(--border);border-radius:14px;padding:20px;${s.featured ? 'background:#fff9ec;border-color:var(--gold);' : ''}">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
            <h3 style="margin:0;font-size:19px;">${escapeHtml(s.name)}</h3>
            ${s.featured ? '<span class="tag" style="margin:0;">Featured</span>' : ''}
          </div>
          <div style="font-size:13px;color:var(--muted);margin-bottom:10px;">${escapeHtml(s.location)}</div>
          <p style="font-size:14.5px;color:#444;margin-bottom:${s.url ? '12px' : '0'};">${escapeHtml(s.desc)}</p>
          ${s.url ? `<a href="${s.url}" style="font-size:14px;font-weight:700;color:var(--gold-dark);text-decoration:none;">${escapeHtml(s.cta)}</a>` : ''}${s.url2 ? `<span style="color:var(--muted);margin:0 8px;">·</span><a href="${s.url2}" style="font-size:14px;font-weight:700;color:var(--gold-dark);text-decoration:none;">${escapeHtml(s.cta2)}</a>` : ''}
        </div>`).join('\n');

  const faqs = [
    ['What are the Christian TV stations in Ghana?', 'Christian TV stations in Ghana include Sunny TV, Pent TV, AGTV, Genesis TV, Hope Channel Ghana, Lumen Christi TV, Dominion TV, Praise TV and MBN TV.'],
    ['Can I watch Ghanaian Christian TV online for free?', 'Yes. Sunny TV streams live and free at sunnygh.com/watch-tv, and many other Ghanaian Christian channels stream online too, so you can watch from anywhere in the world.'],
    ['Can I watch Ghanaian Christian TV on Google TV, Fire TV or LG Smart TV?', 'Yes. Sunny TV has its own free app for Amazon Fire TV and Firestick, Google TV, Android TV and LG Smart TV, as well as iPhone and Android. Search "Sunny TV" in your TV\'s app store, or follow the step-by-step guide at sunnygh.com/how-to-watch-sunny-tv. Many other Ghanaian Christian channels can be watched through YouTube or your TV\'s web browser.'],
    ['Is there a Christian TV station in Accra?', 'Yes. Sunny TV is a Christian television station based in Accra, broadcasting gospel music, worship, church services and preaching 24/7.'],
    ['Is there a Catholic TV station in Ghana?', 'Yes. Lumen Christi TV is a Catholic television channel in Ghana.'],
  ];

  const body = `
    <div class="eyebrow">Guide</div>
    <h1 class="post-title">Christian TV Stations in Ghana</h1>
    <div class="post-meta">Updated ${formatDate(new Date().toISOString())}</div>
    <div class="post-body">
      <p>Looking for Christian or gospel television in Ghana? Here's a guide to faith-based TV stations broadcasting in Ghana today, starting with Sunny TV — a Christian television station in Accra streaming gospel music, worship and preaching live, 24/7.</p>
    </div>

    <div style="display:grid;gap:16px;margin:28px 0 32px;">
${cards}
    </div>

    <div class="post-body">
      <h2>How to watch Christian TV online in Ghana</h2>
      <p>Many Ghanaian Christian channels, including Sunny TV, stream live online for free. Open the station's website on your phone, tablet, laptop or smart TV browser and press play — no decoder or sign-up needed. Prefer radio? See our guide to <a href="/christian-radio-stations-ghana/">Christian radio stations in Ghana</a>.</p>
      <h2>How to watch Christian TV on a smart TV</h2>
      <p>Sunny TV has its own free app for Amazon Fire TV and Firestick, Google TV, Android TV and LG Smart TV, so you can watch Ghanaian Christian TV straight from your TV's home screen. See <a href="/how-to-watch-sunny-tv/">how to watch Sunny TV on your TV</a> for step-by-step instructions for each device.</p>

      <h2>Frequently asked questions</h2>
${faqs.map(([q,a]) => `      <p><strong>${escapeHtml(q)}</strong><br>${escapeHtml(a)}</p>`).join('\n')}
    </div>
  `;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'ItemList', name: 'Christian TV stations in Ghana',
        itemListElement: stations.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, ...(s.url ? { url: 'https://sunnygh.com' + s.url } : {}) })) },
      { '@type': 'FAQPage',
        mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };

  const html = pageShell({
    title: 'Christian TV Stations in Ghana',
    description: 'A guide to Christian TV stations in Ghana — Sunny TV, Pent TV, AGTV, Genesis TV, Hope Channel, Lumen Christi TV and more. Watch gospel television online or on TV.',
    bodyHtml: body,
    url: '/christian-tv-stations-ghana/',
    jsonLd,
  });
  const outDir = path.join(ROOT, 'christian-tv-stations-ghana');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log('Built resource page: christian-tv-stations-ghana');
}
buildChristianTvPage();

function buildHowToWatchSunnyTvPage() {
  const L = {
    fire: 'https://www.amazon.com/dp/B0G11194JY',
    play: 'https://play.google.com/store/apps/details?id=com.sunnytv.sunnytv',
    lg: 'https://gb.lgappstv.com/main/integrated/search?searchText=Sunny%20TV',
    ios: 'https://apps.apple.com/app/sunny-tv-gh/id6752662936',
  };
  const sections = [
    { id: 'fire-tv', h: 'How to watch Sunny TV on Amazon Fire TV / Firestick', steps: [
      'On your Fire TV home screen, go to <strong>Find</strong> and select <strong>Search</strong>.',
      'Type <strong>Sunny TV</strong> and select the Sunny TV app.',
      'Select <strong>Get</strong> or <strong>Download</strong>, then <strong>Open</strong>.',
      `Or open the <a href="${L.fire}" target="_blank" rel="noopener">Sunny TV page on Amazon</a> on your phone or computer and send it to your Fire TV.`,
    ]},
    { id: 'google-tv', h: 'How to watch Sunny TV on Google TV and Android TV', steps: [
      'On your TV, open the <strong>Apps</strong> tab (Google TV) or the <strong>Google Play Store</strong> (Android TV).',
      'Search for <strong>Sunny TV</strong> and select <strong>Install</strong>.',
      `Or open <a href="${L.play}" target="_blank" rel="noopener">Sunny TV on Google Play</a> on your phone and choose your TV under “Install on more devices”.`,
    ]},
    { id: 'lg', h: 'How to watch Sunny TV on LG Smart TV', steps: [
      'Press the <strong>Home</strong> button on your LG remote and open the <strong>LG Content Store</strong> (Apps).',
      'Search for <strong>Sunny TV</strong> and select <strong>Install</strong>.',
      `Open the app from your home screen. You can also <a href="${L.lg}" target="_blank" rel="noopener">find Sunny TV in the LG app store online</a>.`,
    ]},
    { id: 'iphone', h: 'How to watch Sunny TV on iPhone and iPad', steps: [
      `Open the <a href="${L.ios}" target="_blank" rel="noopener">Sunny TV GH app on the App Store</a>, or search “Sunny TV GH” in the App Store.`,
      'Tap <strong>Get</strong>, then open the app and press play.',
    ]},
    { id: 'android', h: 'How to watch Sunny TV on Android phones and tablets', steps: [
      `Open <a href="${L.play}" target="_blank" rel="noopener">Sunny TV on Google Play</a>, or search “Sunny TV” in the Play Store.`,
      'Tap <strong>Install</strong>, then open the app and press play.',
    ]},
    { id: 'web', h: 'How to watch Sunny TV online', steps: [
      'Go to <a href="/watch-tv/">sunnygh.com/watch-tv</a> on any computer, phone, tablet or smart TV browser.',
      'Press play. No app, sign-up or payment needed.',
    ]},
  ];
  const faqs = [
    ['Is there a Sunny TV app for smart TVs?', 'Yes. Sunny TV has its own free app for Amazon Fire TV and Firestick, Google TV, Android TV and LG Smart TV. Search "Sunny TV" in your TV\'s app store to install it.'],
    ['Is the Sunny TV app free?', 'Yes. The Sunny TV app is free to download and watch on every platform.'],
    ['Which devices can I watch Sunny TV on?', 'Amazon Fire TV and Firestick, Google TV, Android TV, LG Smart TV, iPhone, iPad, Android phones and tablets, and any web browser at sunnygh.com/watch-tv.'],
    ['Can I watch Sunny TV outside Ghana?', 'Yes. Sunny TV streams worldwide, so viewers in the diaspora can watch on the app or online.'],
  ];
  const body = `
    <div class="eyebrow">Guide</div>
    <h1 class="post-title">How to Watch Sunny TV on Smart TV, Firestick and Phone</h1>
    <div class="post-meta">Updated ${formatDate(new Date().toISOString())}</div>
    <div class="post-body">
      <p>Sunny TV, the Christian TV station from Accra, Ghana, is free to watch on the Sunny TV app for Amazon Fire TV, Google TV, Android TV, LG Smart TV, iPhone, iPad and Android — or live online. Jump to your device:</p>
      <p style="display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 22px;">${[
        ['Amazon Fire TV', L.fire], ['Google TV & Android', L.play], ['LG Smart TV', L.lg], ['iPhone & iPad', L.ios],
      ].map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener" style="display:inline-block;padding:9px 16px;border:1px solid var(--gold);border-radius:999px;font-size:14px;font-weight:700;color:var(--gold-dark);text-decoration:none;background:#fff9ec;">Get Sunny TV for ${n}</a>`).join('')}</p>
      <ul>${sections.map(x => `<li><a href="#${x.id}">${x.h.replace('How to watch Sunny TV on ', '').replace('How to watch Sunny TV ', '')}</a></li>`).join('')}</ul>
${sections.map(x => `      <h2 id="${x.id}">${x.h}</h2>\n      <ol>${x.steps.map(t => `<li>${t}</li>`).join('')}</ol>`).join('\n')}
      <h2>Frequently asked questions</h2>
${faqs.map(([q, a]) => `      <p><strong>${escapeHtml(q)}</strong><br>${escapeHtml(a)}</p>`).join('\n')}
      <p><a href="/watch-tv/">Watch Sunny TV live now →</a></p>
    </div>
  `;
  const station = { '@id': 'https://sunnygh.com/watch-tv/#station' };
  const free = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
  const app = (type, name, os, u) => ({ '@type': type, name, operatingSystem: os, applicationCategory: 'EntertainmentApplication', installUrl: u, url: u, offers: free, publisher: station });
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': 'https://sunnygh.com/how-to-watch-sunny-tv/#page', url: 'https://sunnygh.com/how-to-watch-sunny-tv/',
        name: 'How to Watch Sunny TV on Fire TV, Google TV, LG, iPhone & Android', about: station },
      app('SoftwareApplication', 'Sunny TV for Fire TV', 'Fire OS', L.fire),
      app('MobileApplication', 'Sunny TV', 'Android, Android TV, Google TV', L.play),
      app('SoftwareApplication', 'Sunny TV for LG Smart TV', 'webOS', L.lg),
      app('MobileApplication', 'Sunny TV GH', 'iOS, iPadOS', L.ios),
      { '@type': 'FAQPage',
        mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };
  const html = pageShell({
    title: 'How to Watch Sunny TV on Fire TV, Google TV, LG, iPhone & Android',
    description: 'Watch Sunny TV, the Christian TV station from Ghana, free on Amazon Fire TV/Firestick, Google TV, Android TV, LG Smart TV, iPhone, iPad, Android or online. Step-by-step guide.',
    bodyHtml: body,
    url: '/how-to-watch-sunny-tv/',
    jsonLd,
  });
  const outDir = path.join(ROOT, 'how-to-watch-sunny-tv');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log('Built resource page: how-to-watch-sunny-tv');
}
buildHowToWatchSunnyTvPage();

function buildCouplesRetreatPage() {
  const WA = 'https://wa.me/233545223324?text=' + encodeURIComponent('Hi Sunny FM, please keep me updated about the Couples Retreat 2027.');
  const faqs = [
    ['What is the Sunny FM Couples Retreat?', 'The Sunny FM Couples Retreat is an annual Christian marriage retreat in Ghana organised by Sunny 88.7 FM. Married couples get away together for several days of teaching, honest conversation, fellowship and rest, with a supervised programme for their children.'],
    ['When and where is the next Couples Retreat?', 'The Couples Retreat 2027 will be held at Royal Senchi Resort in Akosombo, in the third quarter of 2027 (July to September). Exact dates and price will be announced on Sunny 88.7 FM and on this page. Register your interest to be told first.'],
    ['How much did the 2026 Couples Retreat cost?', 'The 2026 Couples Retreat at Aqua Safari Resort cost GH₵9,999 per couple. Pricing for 2027 will be announced with the dates.'],
    ['Can we bring our children?', 'Yes. In 2026 The WIT School ran a four-day children\'s programme at the retreat, with games, learning, Christian activities and supervised outdoor fun, so parents could take part fully.'],
    ['Is the retreat only for couples with problems?', 'No. Most couples come to invest in a marriage that is already good. In 2026 the retreat was about 80% booked a month before it began, and around 20 of the bookings were couples attending for the first time.'],
  ];
  const body = `
    <div class="eyebrow">Sunny FM Events</div>
    <h1 class="post-title">Couples Retreat Ghana — Sunny FM Couples Retreat 2027 at Royal Senchi</h1>
    <img src="/assets/uploads/royal-senchi-aerial-couples-retreat-2027.jpg" alt="Aerial view of Royal Senchi Resort on the Volta River, Akosombo, venue of the Sunny FM Couples Retreat 2027" width="1024" height="682" style="width:100%;height:auto;border-radius:14px;margin:8px 0 18px;">
    <div class="post-body">
      <p>The <strong>Sunny FM Couples Retreat</strong> is a Christian marriage retreat in Ghana, organised every year by Sunny 88.7 FM. It gives married couples time away together to reconnect, refresh and rediscover each other, with teaching, honest conversation, fellowship and rest, while the children enjoy a supervised programme of their own.</p>

      <h2>Couples Retreat 2027</h2>
      <p>The Couples Retreat 2027 is going to <strong>Royal Senchi Resort, Akosombo</strong>, by the Volta River, in <strong>the third quarter of 2027</strong>. Exact dates and price will be announced on Sunny 88.7 FM and here. Places filled fast in 2026, so register your interest below and we'll tell you first.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0 6px;">
        <img src="/assets/uploads/royal-senchi-room-couples-retreat-2027.jpg" alt="Guest room at Royal Senchi Resort, Akosombo" width="1024" height="683" loading="lazy" style="width:100%;height:auto;border-radius:10px;">
        <img src="/assets/uploads/royal-senchi-dining-couples-retreat-2027.jpg" alt="Dining hall at Royal Senchi Resort, Akosombo" width="1024" height="683" loading="lazy" style="width:100%;height:auto;border-radius:10px;">
      </div>
      <p style="font-size:13px;color:var(--muted);margin-top:0;">Royal Senchi Resort, Akosombo: riverside rooms, dining and grounds on the Volta.</p>

      <form name="couples-retreat-2027-interest" method="POST" data-netlify="true" netlify-honeypot="bot-field" action="/couples-retreat/thank-you/" style="display:grid;gap:12px;max-width:520px;margin:22px 0 10px;padding:20px;border:1px solid var(--gold);border-radius:14px;background:#fff9ec;">
        <input type="hidden" name="form-name" value="couples-retreat-2027-interest">
        <p style="position:absolute;left:-9999px;" aria-hidden="true"><label>Leave this empty <input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
        <label style="font-size:14px;font-weight:700;">Your names (husband &amp; wife)<input name="names" required style="display:block;width:100%;margin-top:4px;padding:10px;border:1px solid var(--border);border-radius:8px;font:inherit;"></label>
        <label style="font-size:14px;font-weight:700;">Phone / WhatsApp<input name="phone" type="tel" required style="display:block;width:100%;margin-top:4px;padding:10px;border:1px solid var(--border);border-radius:8px;font:inherit;"></label>
        <label style="font-size:14px;font-weight:700;">Email (optional)<input name="email" type="email" style="display:block;width:100%;margin-top:4px;padding:10px;border:1px solid var(--border);border-radius:8px;font:inherit;"></label>
        <label style="font-size:14px;font-weight:700;">Will you bring children?
          <select name="children" style="display:block;width:100%;margin-top:4px;padding:10px;border:1px solid var(--border);border-radius:8px;font:inherit;"><option>No</option><option>Yes</option><option>Not sure yet</option></select></label>
        <button type="submit" style="border:0;cursor:pointer;padding:13px 20px;border-radius:8px;font:inherit;font-weight:700;background:var(--gold-dark);color:#fff;">Register our interest</button>
      </form>
      <p>Prefer WhatsApp? <a href="${WA}" target="_blank" rel="noopener">Message Sunny FM on WhatsApp</a> and we'll add you to the list.</p>

      <h2>Couples Retreat 2026: A Time to Reconnect, Refresh and Rediscover</h2>
      <p>The 2026 retreat ran from <strong>27 to 30 August 2026 at Aqua Safari Resort</strong>, at GH₵9,999 per couple. It was about 80% booked a month before it began, with around 20 first-time couples among the bookings. <a href="/news/couples-retreat-2026/">See the 2026 retreat details</a>.</p>
      <ul>
        <li><a href="/news/marriage-doesnt-just-happen-kobna-jackson-couples-retreat/">Marriage doesn't just happen</a>: Kobina Jackson, founder of Doubles – The Marriage Conversation, on intentionality ahead of the retreat.</li>
        <li><a href="/news/whit-school-partners-sunny-fm-couples-retreat/">The WIT School</a> gave children their own four-day Aqua Safari programme.</li>
        <li><a href="/news/kino-international-hotel-partners-sunny-fm-couples-retreat/">Kinno International Hotel</a>, Tema, joined as a partner.</li>
      </ul>

      <h2>Frequently asked questions</h2>
${faqs.map(([q, a]) => `      <p><strong>${escapeHtml(q)}</strong><br>${escapeHtml(a)}</p>`).join('\n')}

      <p>More from Sunny FM: <a href="/events/">upcoming events</a> · <a href="/lifestyle/">marriage and family articles</a> · <a href="/listen-live/">listen live</a></p>
    </div>
  `;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': 'https://sunnygh.com/couples-retreat/#page', url: 'https://sunnygh.com/couples-retreat/',
        name: 'Sunny FM Couples Retreat — Christian marriage retreat in Ghana',
        publisher: { '@type': 'RadioStation', name: 'Sunny 88.7 FM', url: 'https://sunnygh.com/' } },
      { '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };
  let html = pageShell({
    title: 'Couples Retreat Ghana — Sunny FM Couples Retreat 2027 at Royal Senchi',
    seoTitle: 'Couples Retreat Ghana 2027 at Royal Senchi, Akosombo | Sunny 88.7 FM',
    description: 'The Sunny FM Couples Retreat 2027, a Christian marriage retreat in Ghana, is going to Royal Senchi Resort, Akosombo, in Q3 2027. Register your interest now.',
    bodyHtml: body,
    ogImage: 'https://sunnygh.com/assets/uploads/royal-senchi-aerial-couples-retreat-2027.jpg',
    url: '/couples-retreat/',
    jsonLd,
  });
  let outDir = path.join(ROOT, 'couples-retreat');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);

  html = pageShell({
    title: 'Thank you — Couples Retreat 2027',
    description: 'Thank you for registering your interest in the Sunny FM Couples Retreat 2027.',
    bodyHtml: `
    <div class="eyebrow">Couples Retreat 2027</div>
    <h1 class="post-title">Thank you! You're on the list.</h1>
    <div class="post-body">
      <p>We'll let you know first when the dates and price for the Sunny FM Couples Retreat 2027 at Royal Senchi Resort are announced.</p>
      <p>"Two are better than one, because they have a good return for their labour." (Ecclesiastes 4:9)</p>
      <p><a href="/couples-retreat/">Back to the Couples Retreat page</a> · <a href="/listen-live/">Listen to Sunny FM live</a></p>
    </div>`,
    url: '/couples-retreat/thank-you/',
    noindex: true,
  });
  outDir = path.join(ROOT, 'couples-retreat', 'thank-you');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log('Built resource page: couples-retreat');
}
buildCouplesRetreatPage();

function buildAlphaHourPage() {
  const faqs = [
    ['Which radio station airs Alpha Hour in Accra?', 'Sunny 88.7 FM airs Alpha Hour in Accra. Tune to 88.7 FM at 12 midnight, Monday to Saturday, or stream Sunny FM live at sunnygh.com/listen-live.'],
    ['Which radio station airs Alpha Hour in Kumasi?', 'Spirit 88.3 FM, Sunny FM\'s sister station, airs Alpha Hour in Kumasi and the Ashanti Region at 12 midnight, Monday to Saturday. Tune to 88.3 FM or stream it at spiritgh.com.'],
    ['What time is Alpha Hour on Sunny FM?', 'Alpha Hour airs live at 12 midnight (Ghana time, GMT), Monday to Saturday, on Sunny 88.7 FM in Accra and Spirit 88.3 FM in Kumasi. There is no Alpha Hour on Sunday nights.'],
    ['Can I listen to Alpha Hour on the radio from outside Ghana?', 'Yes. Stream Sunny 88.7 FM live at sunnygh.com/listen-live from anywhere in the world, including the UK, USA and Europe. Alpha Hour airs at 12 midnight Ghana time (GMT), Monday to Saturday. That is midnight in the UK in winter and 1am in summer, and 7pm Eastern Time in the US (8pm in summer).'],
    ['What is Alpha Hour?', 'Alpha Hour is a one-hour midnight prayer meeting led by Pastor Elvis Agyemang of Grace Mountain Ministry in Accra. It began online and is now carried by radio and TV stations across Ghana, including Sunny 88.7 FM and Spirit 88.3 FM.'],
  ];
  const body = `
    <div class="eyebrow">Listen</div>
    <h1 class="post-title">Alpha Hour on Radio in Accra &amp; Kumasi — Sunny 88.7 FM and Spirit 88.3 FM</h1>
    <div class="post-body">
      <p>Looking for the radio station that airs <strong>Alpha Hour</strong>? Join the midnight prayer on <strong>Sunny 88.7 FM in Accra</strong> and <strong>Spirit 88.3 FM in Kumasi</strong>. Both stations carry Alpha Hour with Pastor Elvis Agyemang <strong>live at 12 midnight, Monday to Saturday</strong>.</p>
      <p style="display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 22px;">
        <a href="/listen-live/" style="display:inline-block;padding:11px 18px;border-radius:999px;font-weight:700;background:var(--gold-dark);color:#fff;text-decoration:none;">▶ Listen to Sunny 88.7 FM live</a>
        <a href="https://spiritgh.com" target="_blank" rel="noopener" style="display:inline-block;padding:11px 18px;border:1px solid var(--gold);border-radius:999px;font-weight:700;color:var(--gold-dark);text-decoration:none;background:#fff9ec;">Spirit 88.3 FM, Kumasi</a>
      </p>

      <h2>How to listen to Alpha Hour on radio</h2>
      <ul>
        <li><strong>In Accra:</strong> tune to <strong>88.7 FM</strong> (Sunny FM).</li>
        <li><strong>In Kumasi and the Ashanti Region:</strong> tune to <strong>88.3 FM</strong> (Spirit FM).</li>
        <li><strong>Online, anywhere in the world:</strong> press play at <a href="/listen-live/">sunnygh.com/listen-live</a>. It works on your phone, laptop or smart TV browser, with no app or sign-up needed.</li>
      </ul>

      <h2>What time is Alpha Hour on Sunny FM?</h2>
      <p><strong>Alpha Hour airs live at 12 midnight, Monday to Saturday</strong> (Ghana time, GMT), on Sunny 88.7 FM and Spirit 88.3 FM. There is no Alpha Hour on Sunday nights. Listening from abroad? 12 midnight in Ghana is midnight in the UK in winter (1am in summer) and 7pm Eastern Time in the US (8pm in summer). See the full <a href="/listen-live/">Sunny FM programme schedule</a>.</p>

      <h2>Alpha Hour Convocation 2026: 31st Night at the Accra Sports Stadium</h2>
      <p>Alpha Hour crosses over into 2027 at the <strong>Alpha Hour Convocation</strong>, two nights at the <strong>Accra Sports Stadium</strong> on Wednesday 30 and Thursday 31 December 2026. The 31st night service starts at <strong>6:00 PM</strong>, with Pastor Elvis Agyemang and ministers including Diana Hamilton, Piesie Esther, MOG, Uncle Ato and Joe Beecham. Registration is on <a href="https://elvisagyemang.org/" target="_blank" rel="noopener">Pastor Agyemang's website</a>. Looking for other services that night? See our guide to <a href="/crossover-services/">crossover and watch night services in Accra and Kumasi</a>.</p>

      <h2>About Alpha Hour</h2>
      <p>Alpha Hour is a one-hour midnight prayer meeting led by Pastor Elvis Agyemang, founder of Grace Mountain Ministry in Accra. It began as an online prayer meeting and is now carried by radio and TV stations across Ghana. Sunny 88.7 FM and Spirit 88.3 FM carry the broadcast so you can pray along on FM radio, at home or on the move.</p>

      <h2>Frequently asked questions</h2>
${faqs.map(([q, a]) => `      <p><strong>${escapeHtml(q)}</strong><br>${escapeHtml(a)}</p>`).join('\n')}

      <p>More from Sunny FM: <a href="/christian-radio-stations-ghana/">Christian &amp; gospel radio stations in Ghana</a> · <a href="/preaching-teaching/">preaching and teaching</a> · <a href="/pray/">send a prayer request</a></p>
    </div>
  `;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'RadioStation', '@id': 'https://sunnygh.com/#radiostation', name: 'Sunny 88.7 FM', url: 'https://sunnygh.com/',
        address: { '@type': 'PostalAddress', addressLocality: 'Accra', addressCountry: 'GH' } },
      { '@type': 'RadioStation', name: 'Spirit 88.3 FM', url: 'https://spiritgh.com/',
        address: { '@type': 'PostalAddress', addressLocality: 'Kumasi', addressCountry: 'GH' } },
      { '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };
  const html = pageShell({
    title: 'Alpha Hour on Radio in Accra & Kumasi — Sunny 88.7 FM and Spirit 88.3 FM',
    seoTitle: 'Alpha Hour Radio Station in Accra & Kumasi — Listen Live on Sunny 88.7 FM',
    description: 'Which radio station airs Alpha Hour? Listen to Alpha Hour with Pastor Elvis Agyemang on Sunny 88.7 FM in Accra and Spirit 88.3 FM in Kumasi at 12 midnight, Monday to Saturday, or stream it live online.',
    bodyHtml: body,
    url: '/alpha-hour/',
    jsonLd,
  });
  const outDir = path.join(ROOT, 'alpha-hour');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log('Built resource page: alpha-hour');
}
buildAlphaHourPage();

// ---- Crossover / Watch Night services guide (31 Dec 2026) ----
// To add a church: append to CROSSOVER_LISTINGS (from the submission form in Netlify Forms), then deploy.
const CROSSOVER_YEAR = 2026;
const CROSSOVER_IMAGE = '/assets/uploads/crossover-services-2026.jpg';
const CROSSOVER_LISTINGS = [
  { church: 'Alpha Hour Convocation 2026 — Pastor Elvis Agyemang (Grace Mountain Ministry)', city: 'Accra', area: 'Accra Sports Stadium, Accra', time: '6:00 PM',
    start: '2026-12-31T18:00:00+00:00', free: true, ministers: ['Pastor Elvis Agyemang', 'Diana Hamilton', 'Piesie Esther', 'MOG', 'Uncle Ato', 'Joe Beecham'],
    note: 'The 31st night of the two-night Alpha Hour Convocation (first night Wednesday 30 December). Ministering: Diana Hamilton, Piesie Esther, MOG, Uncle Ato, Joe Beecham and others. Register on Pastor Agyemang\'s website.',
    url: 'https://elvisagyemang.org/' },
  { church: 'Greater Love Revival Ministries International', city: 'Accra', area: 'Golden Gate International School, Adenta New Site, Accra', time: '10:00 PM',
    start: '2026-12-31T22:00:00+00:00', ministers: ['Pastor Isaac H. Graceland'],
    note: 'Crossover service with Pastor Isaac H. Graceland, head of the church.' },
  { church: 'Calvary Charismatic Centre (CCC)', city: 'Kumasi', area: 'Ayigya, Kumasi', time: '7:00 PM',
    start: '2026-12-31T19:00:00+00:00', free: true, note: '31st Watch Night Service. Online church also available.',
    url: 'https://ccckumasi.org/' },
];
function buildCrossoverPage() {
  const Y = CROSSOVER_YEAR, NY = Y + 1;
  const byCity = (c) => CROSSOVER_LISTINGS.filter(l => l.city === c);
  const card = (l) => `
        <div style="border:1px solid var(--border);border-radius:14px;padding:18px;background:#fff;">
          <h3 style="margin:0 0 4px;font-size:18px;">${escapeHtml(l.church)}</h3>
          <div style="font-size:13px;color:var(--muted);margin-bottom:8px;">📍 ${escapeHtml(l.area)} · 🕖 ${l.time ? `${escapeHtml(l.time)}, ` : ''}Thursday 31 December ${Y}${l.time ? '' : ' (start time to be confirmed)'}${l.free ? ' · Free entry' : ''}</div>
          ${l.note ? `<p style="font-size:14.5px;color:#444;margin:0 0 8px;">${escapeHtml(l.note)}</p>` : ''}
          ${l.url ? `<a href="${l.url}" target="_blank" rel="noopener" style="font-size:14px;font-weight:700;color:var(--gold-dark);text-decoration:none;">Church website →</a>` : ''}
        </div>`;
  const section = (city) => {
    const list = byCity(city);
    return `
      <h2>Crossover services in ${city} ${Y}</h2>
      ${list.length ? `<div style="display:grid;gap:12px;margin:10px 0 20px;">${list.map(card).join('')}</div>`
        : `<p>Listings for ${city} are coming in. Is your church holding a 31st night service in ${city}? <a href="#add-your-church">Add it free below</a>.</p>`}`;
  };
  const faqs = [
    [`When is the crossover service ${Y}?`, `Crossover (watch night) services in Ghana are held on the night of Thursday 31 December ${Y}, usually starting between 7pm and 10pm and running past midnight into Friday 1 January ${NY}.`],
    ['What is a watch night or 31st night service?', 'A watch night service, also called a crossover or 31st night service, is a church service on New Year\'s Eve where Christians thank God for the year that is ending and pray into the new year. In Ghana, churches of every denomination hold one, with worship, testimonies, a New Year message and prayer at midnight.'],
    [`Where can I find a crossover service in Accra or Kumasi?`, `This page lists crossover services in Accra and Kumasi for ${Y}, and churches add their services as they announce them. Most churches also hold a 31st night service at their own branches, so check with your local church.`],
    ['Can I add my church\'s crossover service to this list?', 'Yes, it is free. Fill in the form on this page with your church name, location and start time, and Sunny FM will add it after checking the details.'],
    ['Can I join a crossover service if I can\'t go to church?', 'Yes. Many Ghanaian churches stream their 31st night service online, and you can listen to Sunny 88.7 FM live at sunnygh.com/listen-live as you cross into the new year.'],
  ];
  const body = `
    <div class="eyebrow">31st Night · ${Y}</div>
    <h1 class="post-title">Crossover &amp; Watch Night Services ${Y} in Accra and Kumasi</h1>
    <div class="post-body">
      <img src="${CROSSOVER_IMAGE}" alt="Crossover services ${Y}, Thursday 31 December, Accra and Kumasi" width="1200" height="675" style="width:100%;height:auto;border-radius:14px;margin:0 0 18px;">
      <p>Where are you crossing over into ${NY}? This is Sunny 88.7 FM's guide to <strong>crossover services</strong>, also called <strong>watch night</strong> or <strong>31st night services</strong>, on <strong>Thursday 31 December ${Y}</strong> in Accra, Kumasi and across Ghana. Churches are adding their services as they announce them, so check back.</p>
      <p><a href="#add-your-church"><strong>Church leaders: add your crossover service free →</strong></a></p>
${section('Accra')}
${section('Kumasi')}

      <h2>Can't make it to church on the 31st?</h2>
      <p>Cross into ${NY} with worship and the Word on <a href="/listen-live/">Sunny 88.7 FM live</a>, wherever you are, or watch <a href="/watch-tv/">Sunny TV</a> on the Sunny TV app.</p>

      <h2>Planning your 31st night</h2>
      <ul>
        <li><strong>Go early.</strong> Popular services fill up and traffic builds after 8pm, especially in Accra.</li>
        <li><strong>Plan your ride home</strong> before you leave. If you're travelling by road after midnight, travel with others and don't rush.</li>
        <li><strong>Keep children close</strong> in crowds, and agree a meeting point.</li>
        <li><strong>Bring your thanksgiving.</strong> Many churches take a special New Year offering, and some ask you to bring anointing oil or your Bible.</li>
      </ul>

      <h2 id="add-your-church">Add your church's crossover service</h2>
      <p>It's free. Sunny FM checks every listing before it appears on this page.</p>
      <form name="crossover-${Y}-listing" method="POST" data-netlify="true" netlify-honeypot="bot-field" action="/crossover-services/thank-you/" style="display:grid;gap:12px;max-width:560px;margin:14px 0 10px;padding:20px;border:1px solid var(--gold);border-radius:14px;background:#fff9ec;">
        <input type="hidden" name="form-name" value="crossover-${Y}-listing">
        <p style="position:absolute;left:-9999px;" aria-hidden="true"><label>Leave this empty <input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
        ${[['church','Church name','text',true],['location','Location (area and city)','text',true],['start_time','Start time on 31 December','text',true],['speaker','Main speaker or ministers (optional)','text',false],['website','Website or social media link (optional)','url',false],['contact_name','Your name','text',true],['contact_phone','Your phone / WhatsApp','tel',true]]
          .map(([n,l,t,r]) => `<label style="font-size:14px;font-weight:700;">${l}<input name="${n}" type="${t}"${r ? ' required' : ''} style="display:block;width:100%;margin-top:4px;padding:10px;border:1px solid var(--border);border-radius:8px;font:inherit;"></label>`).join('\n        ')}
        <button type="submit" style="border:0;cursor:pointer;padding:13px 20px;border-radius:8px;font:inherit;font-weight:700;background:var(--gold-dark);color:#fff;">Submit our service</button>
      </form>

      <h2>Frequently asked questions</h2>
${faqs.map(([q, a]) => `      <p><strong>${escapeHtml(q)}</strong><br>${escapeHtml(a)}</p>`).join('\n')}

      <p>More from Sunny FM: <a href="/events/">events</a> · <a href="/start-right/">Start Right Conference ${NY}</a> · <a href="/daily-bread/">Daily Bread devotional</a></p>
    </div>
  `;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      ...CROSSOVER_LISTINGS.map(l => ({
        '@type': 'Event', name: `${l.church} — Crossover / Watch Night Service ${Y}`,
        description: `${l.church}: 31st night watch night service in ${l.city} on Thursday 31 December ${Y}${l.time ? `, starting at ${l.time}` : ''}. ${l.note || ''}`.trim(),
        image: [`https://sunnygh.com${l.image || CROSSOVER_IMAGE}`],
        // Watch night services run past midnight, so without an exact finish time they end on 1 January.
        startDate: l.start, endDate: l.end || `${NY}-01-01`,
        performer: (l.ministers || [l.church]).map(name => ({ '@type': l.ministers ? 'Person' : 'Organization', name })),
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', eventStatus: 'https://schema.org/EventScheduled',
        location: { '@type': 'Place', name: l.church, address: { '@type': 'PostalAddress', addressLocality: l.area, addressCountry: 'GH' } },
        organizer: { '@type': 'Organization', name: l.church, ...(l.url ? { url: l.url } : {}) },
        ...(l.free ? { isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'GHS', availability: 'https://schema.org/InStock', validFrom: `${Y}-12-01`, url: l.url || 'https://sunnygh.com/crossover-services/' } } : {}),
      })),
      { '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ],
  };
  let html = pageShell({
    title: `Crossover & Watch Night Services ${Y} in Accra and Kumasi`,
    seoTitle: `Crossover Services ${Y} in Accra & Kumasi — 31st Night Watch Night Church Guide | Sunny FM`,
    description: `Find a crossover service for 31 December ${Y}: watch night and 31st night church services in Accra and Kumasi, with times and locations. Churches can add their service free.`,
    bodyHtml: body,
    url: '/crossover-services/',
    jsonLd,
  });
  let outDir = path.join(ROOT, 'crossover-services');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  html = pageShell({
    title: 'Thank you — crossover service submitted',
    description: 'Thank you for submitting your church\'s crossover service.',
    bodyHtml: `
    <div class="eyebrow">31st Night · ${Y}</div>
    <h1 class="post-title">Thank you! We've received your service.</h1>
    <div class="post-body">
      <p>Sunny FM will check the details and add your church to the crossover services guide shortly.</p>
      <p><a href="/crossover-services/">Back to the crossover services guide</a></p>
    </div>`,
    url: '/crossover-services/thank-you/',
    noindex: true,
  });
  outDir = path.join(ROOT, 'crossover-services', 'thank-you');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log(`Built resource page: crossover-services (${CROSSOVER_LISTINGS.length} listing(s))`);
}
buildCrossoverPage();

function buildSelfServiceAdvertPage() {
  const body = `
    <div class="eyebrow">Self Service</div>
    <h1 class="post-title">Self Service Advert</h1>
    <div class="post-body">
      <p>Promote your business or event on sunnygh.com with a self service advert. Upload your ad, pay online, and we'll place it in our homepage advertising spot after confirming your payment.</p>

      <h2>Benefits</h2>
      <ul>
        <li><strong>Affordable.</strong> Starting from GH₵20 per day.</li>
        <li><strong>Flexible.</strong> Advertise from 1 to 30 days.</li>
        <li><strong>Simple.</strong> A website is optional — your customers can reach you by phone, WhatsApp, or Instagram.</li>
        <li><strong>Convenient.</strong> Pay online with any mobile money wallet or card via Paystack.</li>
      </ul>

      <p>Once you submit and pay, our team reviews and places your advert on the homepage within 24 hours. If you have questions, email <a href="mailto:info@sunnygh.com">info@sunnygh.com</a>.</p>
    </div>

    <form id="ssa-form" onsubmit="return false" style="margin-top:32px;border:1px solid var(--border);border-radius:14px;padding:24px;">
      <p style="display:none;"><label>Don't fill this out: <input name="website" tabindex="-1" autocomplete="off"></label></p>

      <div style="margin-bottom:16px;">
        <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Business / advert name</label>
        <input type="text" name="business_name" required maxlength="120" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:14px;">
      </div>

      <div style="margin-bottom:16px;">
        <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Ad image</label>
        <input type="file" name="image_upload" accept="image/jpeg,image/png,image/webp" required style="width:100%;font-size:14px;">
        <img id="ssa-preview" alt="" style="display:none;max-width:220px;max-height:220px;margin-top:10px;border-radius:8px;border:1px solid var(--border);">
      </div>

      <div style="margin-bottom:16px;">
        <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Short description (shown on your ad card)</label>
        <textarea name="description" required maxlength="100" rows="2" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:14px;font-family:inherit;"></textarea>
      </div>

      <div style="margin-bottom:16px;">
        <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Link (website, WhatsApp link, or Instagram — required)</label>
        <input type="text" name="link" required maxlength="300" placeholder="https://wa.me/233..." style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:14px;">
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
        <div>
          <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Your email (for receipt)</label>
          <input type="email" name="email" required style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:14px;">
        </div>
        <div>
          <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Your phone / WhatsApp</label>
          <input type="tel" name="advertiser_contact" required style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:14px;">
        </div>
      </div>

      <div style="margin-bottom:20px;">
        <label style="display:block;font-size:13px;font-weight:700;margin-bottom:6px;">Duration</label>
        <select name="duration_days" id="ssa-duration" onchange="ssaCalcPrice()" style="width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:14px;">
          <option value="1">1 day</option>
          <option value="3">3 days</option>
          <option value="7" selected>7 days</option>
          <option value="14">14 days</option>
          <option value="21">21 days</option>
          <option value="30">30 days</option>
        </select>
      </div>

      <div style="display:flex;align-items:baseline;justify-content:space-between;padding:14px 16px;background:var(--cream);border-radius:8px;margin-bottom:20px;">
        <span style="font-size:13px;color:var(--muted);">Total (GH₵20/day)</span>
        <span id="ssa-price" style="font-size:22px;font-weight:800;">GH₵140</span>
      </div>

      <p id="ssa-error" role="alert" style="display:none;color:#B42318;font-size:14px;font-weight:600;margin:0 0 12px;"></p>
      <button type="button" id="ssa-submit-btn" onclick="ssaSubmit(event)" style="width:100%;background:var(--gold-dark);color:#fff;border:none;padding:14px;border-radius:8px;font-size:15px;font-weight:700;cursor:pointer;">Pay GH₵140 &amp; submit advert</button>
      <p style="font-size:12px;color:var(--muted);margin-top:10px;text-align:center;">Your advert details are saved first, then you pay securely via Paystack (mobile money or card).</p>
    </form>

    <script>
    var ssaOrder = null; // { ref, amount, email } once saved — reused if the advertiser retries payment
    function ssaCalcPrice(){
      var days = parseInt(document.getElementById('ssa-duration').value, 10);
      var price = days * 20;
      document.getElementById('ssa-price').textContent = 'GH₵' + price;
      document.getElementById('ssa-submit-btn').textContent = 'Pay GH₵' + price + ' & submit advert';
      ssaOrder = null; // details changed: save a fresh order
      return price;
    }
    ssaCalcPrice();
    document.getElementById('ssa-form').addEventListener('input', function(e){ if (e.target.name !== 'duration_days') ssaOrder = null; });

    function ssaError(msg){
      var el = document.getElementById('ssa-error');
      el.textContent = msg || ''; el.style.display = msg ? 'block' : 'none';
    }
    function ssaBusy(on, label){
      var btn = document.getElementById('ssa-submit-btn');
      btn.disabled = on; btn.style.opacity = on ? '.7' : '1';
      if (label) btn.textContent = label;
    }

    // Shrink the image in the browser so uploads stay small on mobile data (max 1600px, JPEG).
    function ssaReadImage(file){
      return new Promise(function(resolve, reject){
        if (['image/jpeg','image/png','image/webp'].indexOf(file.type) < 0) return reject(new Error('Use a JPG, PNG or WebP image.'));
        var fr = new FileReader();
        fr.onerror = function(){ reject(new Error('Could not read that image.')); };
        fr.onload = function(){
          var img = new Image();
          img.onerror = function(){ reject(new Error('Could not read that image.')); };
          img.onload = function(){
            var max = 1600, w = img.naturalWidth, h = img.naturalHeight;
            if (w <= max && h <= max && file.size < 1200000) return resolve(fr.result);
            var k = Math.min(1, max / Math.max(w, h));
            var c = document.createElement('canvas');
            c.width = Math.round(w * k); c.height = Math.round(h * k);
            var ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/jpeg', 0.85));
          };
          img.src = fr.result;
        };
        fr.readAsDataURL(file);
      });
    }
    document.querySelector('#ssa-form [name=image_upload]').addEventListener('change', function(){
      var f = this.files && this.files[0], pv = document.getElementById('ssa-preview');
      if (!f) { pv.style.display = 'none'; return; }
      pv.src = URL.createObjectURL(f); pv.style.display = 'block';
    });

    function ssaPost(payload){
      return fetch('/api/ads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ if (!r.ok && !d.error) d.error = 'Something went wrong. Please try again.'; return d; }); });
    }

    function ssaLoadPaystack(){
      return new Promise(function(resolve, reject){
        if (window.PaystackPop) return resolve();
        var s = document.createElement('script');
        s.src = 'https://js.paystack.co/v1/inline.js';
        s.onload = function(){ resolve(); };
        s.onerror = function(){ reject(new Error('Could not load the payment form. Please check your connection and try again.')); };
        document.head.appendChild(s);
      });
    }

    var ssaKey = null;
    function ssaConfig(){
      if (ssaKey) return Promise.resolve(ssaKey);
      return fetch('/api/ads?action=config').then(function(r){ return r.json(); }).then(function(d){ ssaKey = d.paystackKey; return ssaKey; });
    }

    async function ssaSubmit(e){
      e.preventDefault();
      ssaError('');
      var form = document.getElementById('ssa-form');
      var f = form.elements;
      var fields = ['business_name','image_upload','description','link','email','advertiser_contact'];
      for (var i = 0; i < fields.length; i++){
        if (!f[fields[i]].value.trim()){ ssaError('Please fill in all fields before continuing.'); f[fields[i]].focus(); return; }
      }
      if (!f.email.checkValidity()){ ssaError('Check your email address.'); f.email.focus(); return; }

      try {
        ssaBusy(true, 'Saving your advert…');
        var key = await ssaConfig();
        if (!ssaOrder){
          var image = await ssaReadImage(f.image_upload.files[0]);
          var d = await ssaPost({
            action: 'create', website: f.website.value,
            business_name: f.business_name.value, description: f.description.value, link: f.link.value,
            email: f.email.value, advertiser_contact: f.advertiser_contact.value,
            duration_days: f.duration_days.value, image: image
          });
          if (d.error) throw new Error(d.error);
          ssaOrder = d;
        }
        await ssaLoadPaystack();
        ssaBusy(true, 'Waiting for payment…');
        PaystackPop.setup({
          key: key,
          email: ssaOrder.email,
          amount: ssaOrder.amount * 100,
          currency: 'GHS',
          ref: ssaOrder.ref,
          metadata: { order_ref: ssaOrder.ref, business_name: f.business_name.value, phone: f.advertiser_contact.value },
          callback: function(){
            ssaBusy(true, 'Confirming payment…');
            var ref = ssaOrder.ref;
            ssaPost({ action: 'verify', ref: ref })
              .catch(function(){ return {}; })
              .then(function(){
                // The order is already saved; our team rechecks any payment that could not be confirmed here.
                window.location.href = '/self-service-advert/thank-you/?ref=' + encodeURIComponent(ref);
              });
          },
          onClose: function(){
            ssaBusy(false); ssaCalcPriceLabel();
            ssaError('Payment was not completed. Your details are saved — press the button to try paying again.');
          }
        }).openIframe();
      } catch (err) {
        ssaBusy(false); ssaCalcPriceLabel();
        ssaError(err.message || 'Something went wrong. Please try again.');
      }
    }
    function ssaCalcPriceLabel(){
      var days = parseInt(document.getElementById('ssa-duration').value, 10);
      document.getElementById('ssa-submit-btn').textContent = 'Pay GH₵' + (days * 20) + ' & submit advert';
    }
    </script>
  `;

  const html = pageShell({
    title: 'Self Service Advert',
    description: "Promote your business on sunnygh.com — upload your own advert, pay online, and we'll place it on the homepage.",
    bodyHtml: body,
    url: '/self-service-advert/',
    noindex: true,
  });
  fs.mkdirSync(path.join(ROOT, 'self-service-advert'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'self-service-advert', 'index.html'), html);

  const thankYouBody = `
    <div class="eyebrow">Self Service</div>
    <h1 class="post-title">Thanks — we've got your advert</h1>
    <div class="post-body">
      <p>Your advert details have been saved and your payment is with our team. We'll review your advert and place it on the homepage within 24 hours.</p>
      <p id="ssa-ref" style="display:none;">Your reference: <strong></strong> — keep this in case you need to contact us.</p>
      <script>(function(){var r=new URLSearchParams(location.search).get('ref');if(r&&/^SUNNYADS[0-9]+$/.test(r)){var p=document.getElementById('ssa-ref');p.querySelector('strong').textContent=r;p.style.display='block';}})();</script>
      <p>If you have any questions, email <a href="mailto:info@sunnygh.com">info@sunnygh.com</a> or call 054 522 3324.</p>
      <p><a href="/" class="back-link">&larr; Back to sunnygh.com</a></p>
    </div>
  `;
  const thankYouHtml = pageShell({
    title: 'Advert submitted',
    description: 'Your self service advert submission was received.',
    bodyHtml: thankYouBody,
    url: '/self-service-advert/thank-you/',
    noindex: true,
  });
  fs.mkdirSync(path.join(ROOT, 'self-service-advert', 'thank-you'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'self-service-advert', 'thank-you', 'index.html'), thankYouHtml);

  console.log('Built self-service-advert page and thank-you page');
}
buildSelfServiceAdvertPage();

function buildTestimonyThankYouPage() {
  const thankYouBody = `
    <div class="eyebrow">Prayer &amp; Testimonies</div>
    <h1 class="post-title">Thank you — your testimony was received 🙏</h1>
    <div class="post-body">
      <p>We're grateful you took the time to share what God has done in your life. Our team will review it, and with your permission it may be shared on air or here on the site to encourage others.</p>
      <p>If you have any questions, email <a href="mailto:sunnyfm@gmail.com">sunnyfm@gmail.com</a>.</p>
      <p><a href="/prayer-testimonies/" class="back-link">&larr; Back to Prayer &amp; Testimonies</a></p>
    </div>
  `;
  const thankYouHtml = pageShell({
    title: 'Testimony received',
    description: 'Your testimony submission to Sunny 88.7 FM was received.',
    bodyHtml: thankYouBody,
    url: '/prayer-testimonies/thank-you/',
    noindex: true,
  });
  fs.mkdirSync(path.join(ROOT, 'prayer-testimonies', 'thank-you'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'prayer-testimonies', 'thank-you', 'index.html'), thankYouHtml);
  console.log('Built prayer-testimonies thank-you page');
}
buildTestimonyThankYouPage();


// The homepage previously showed "Loading news..." / "Loading events..." placeholders
// that only filled in via client-side JS after fetching /content/*/index.json.
// That meant crawlers (including AdSense's review) could see an near-empty homepage.
// This renders the first batch of cards directly into index.html at build time;
// the existing client-side JS still runs afterward to keep them fresh.
function renderNewsCardHtml(p) {
  const img = p.image
    ? `<img class="news-card-img" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title || '')}"${p.image_position ? ` style="object-position:${escapeHtml(p.image_position)};"` : ''}>`
    : `<div class="news-card-img-placeholder">📰</div>`;
  const tags = [].concat(p.category ? [p.category] : [], p.tags || []);
  const cat = tags.length ? tags[0] : 'News';
  return `<a href="${p.url}" class="news-card">${img}<div class="news-card-body"><div class="news-card-cat">${escapeHtml(cat)}</div><div class="news-card-title">${escapeHtml(p.title || '')}</div><div class="news-card-date">${p.dateFormatted || ''}</div></div></a>`;
}

function renderEventCardHtml(p) {
  const img = p.image
    ? `<img class="event-card-img" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title || '')}">`
    : `<div class="event-card-img-placeholder">📅</div>`;
  const date = p.event_date_formatted || '';
  const loc = p.location ? '📍 ' + escapeHtml(p.location) : '';
  return `<a href="${p.url}" class="event-card">${img}<div class="event-card-body"><div class="event-card-title">${escapeHtml(p.title || '')}</div><div class="event-card-meta">${[date, loc].filter(Boolean).join(' · ')}</div><div class="event-card-btn">Register Now →</div></div></a>`;
}

function sisterLink(url) {
  const [base, hash] = url.split('#');
  return base + (base.includes('?') ? '&' : '?') + SISTER_UTM + (hash ? '#' + hash : '');
}

// "Breaking" / "Just in" style labels only make sense for 48 hours; after that
// the story shows as plain "News" so the homepage never looks stale.
function sisterTag(n) {
  if (!n.tag) return '';
  if (!/breaking|just in|live|happening now/i.test(n.tag)) return n.tag;
  const t = Date.parse(n.date);
  if (isNaN(t) || Date.now() - t > 48 * 3600 * 1000) return 'News';
  return n.tag;
}

function renderSisterSection(variant) {
  if (!SISTER_NEWS.length) return '';
  const cards = SISTER_NEWS.slice(0, variant === 'home' ? 6 : 3).map(n => `
    <a class="sis-card" href="${escapeHtml(sisterLink(n.url))}">
      ${n.image ? `<img src="${escapeHtml(n.image)}" alt="" loading="lazy">` : ''}
      <span class="sis-card-body">
        ${sisterTag(n) ? `<span class="sis-tag">${escapeHtml(sisterTag(n))}</span>` : ''}
        <span class="sis-title">${escapeHtml(n.title)}</span>
        ${n.date ? `<span class="sis-date">${escapeHtml(n.date)}</span>` : ''}
      </span>
    </a>`).join('');
  return `
<section class="sis sis-${variant}" aria-labelledby="sis-h-${variant}">
<style>
.sis{--sis-blue:#1D5FA5;--sis-blue-dark:#123F73;background:#EEF4FB;border:1px solid #D6E3F2;border-radius:16px;padding:22px;margin:8px 0;font-family:'Segoe UI',Arial,sans-serif;line-height:1.4;}
.sis-article{margin-top:40px;}
.sis-head{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:18px;}
.sis-logo{height:42px;width:auto;background:#fff;border-radius:10px;padding:5px 10px;border:1px solid #D6E3F2;}
.sis-titles{flex:1;min-width:180px;}
.sis-titles h2{font-size:19px;font-weight:800;color:#12161C;margin:0;line-height:1.25;}
.sis-titles p{font-size:13px;color:#4A5868;margin:3px 0 0;}
.sis-listen{display:inline-flex;align-items:center;gap:8px;background:var(--sis-blue);color:#fff!important;text-decoration:none!important;font-size:14px;font-weight:700;padding:10px 16px;border-radius:999px;white-space:nowrap;}
.sis-listen:hover,.sis-listen:focus-visible{background:var(--sis-blue-dark);}
.sis-listen svg{width:14px;height:14px;fill:currentColor;}
.sis-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px;}
.sis-home .sis-row{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px;}
.sis-home .sis-card{flex:0 0 230px;scroll-snap-align:start;}
.sis-card{display:flex;flex-direction:column;background:#fff;border:1px solid #D6E3F2;border-radius:12px;overflow:hidden;text-decoration:none!important;color:#12161C!important;transition:box-shadow .2s;}
.sis-card:hover,.sis-card:focus-visible{box-shadow:0 8px 20px rgba(18,63,115,.12);}
.sis-card img{width:100%;aspect-ratio:16/10;object-fit:cover;background:#D6E3F2;margin:0!important;border-radius:0!important;}
.sis-card-body{display:flex;flex-direction:column;gap:5px;padding:12px 14px 14px;flex:1;}
.sis-tag{font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--sis-blue);}
.sis-title{font-size:14.5px;font-weight:700;line-height:1.35;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;}
.sis-date{font-size:12px;color:#5F6B7A;margin-top:auto;padding-top:4px;}
@media(max-width:600px){.sis{padding:16px;border-radius:12px;}.sis-listen{width:100%;justify-content:center;}}
</style>
  <div class="sis-head">
    <img class="sis-logo" src="https://spiritgh.com/assets/spirit-fm-logo.png" alt="Spirit 88.3 FM">
    <div class="sis-titles">
      <h2 id="sis-h-${variant}">From our sister station in Kumasi</h2>
      <p>Spirit 88.3 FM, part of the Starcom Group</p>
    </div>
    <a class="sis-listen" href="${escapeHtml(sisterLink('https://spiritgh.com/#listen'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Listen to Spirit 88.3</a>
  </div>
  <div class="sis-row">${cards}</div>
</section>`;
}

// Christmas theme + Christmas music player on every page until 1 Jan 2027.
// After that date the next build strips it out again (christmas.js also switches itself off in the browser).
const XMAS_END = Date.UTC(2027, 0, 2);
function injectChristmasTheme() {
  const on = Date.now() < XMAS_END;
  const tag = `<!--XMAS--><link rel="stylesheet" href="/assets/christmas/christmas.css?v=1"><script src="/assets/christmas/christmas.js?v=1" defer></script><!--/XMAS-->`;
  const skip = new Set(['node_modules', '.git', 'admin', 'studio', '_includes', 'templates']);
  let count = 0;
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.name.endsWith('.html')) continue;
      let html = fs.readFileSync(full, 'utf8');
      if (!html.includes('</head>')) continue;
      const before = html;
      html = html.replace(/<!--XMAS-->[\s\S]*?<!--\/XMAS-->\n?/g, '');
      if (on) { html = html.replace('</head>', tag + '\n</head>'); count++; }
      if (html !== before) fs.writeFileSync(full, html);
    }
  })(ROOT);
  console.log(on ? `Christmas theme added to ${count} page(s).` : 'Christmas season over: theme removed.');
}

// Start Right Conference pop-up on public pages until the event, 30 Jan 2027.
// After that the next build strips it out (popup.js also switches itself off in the browser).
const START_RIGHT_END = Date.UTC(2027, 0, 30, 9);
function injectStartRightPopup() {
  const on = Date.now() < START_RIGHT_END;
  const tag = `<!--SRPOP--><script src="/assets/start-right/popup.js?v=1" defer></script><!--/SRPOP-->`;
  // Not on Start Right itself, staff pages, thank-you pages, legal pages, the app or the web design portfolio
  const skip = new Set(['node_modules', '.git', 'admin', 'studio', '_includes', 'templates', 'netlify', 'assets', 'ads', 'start-right', 'thank-you', 'app', 'web', 'privacy-policy', 'terms']);
  let count = 0;
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.name.endsWith('.html')) continue;
      let html = fs.readFileSync(full, 'utf8');
      if (!html.includes('</head>')) continue;
      const before = html;
      html = html.replace(/<!--SRPOP-->[\s\S]*?<!--\/SRPOP-->\n?/g, '');
      if (on) { html = html.replace('</head>', tag + '\n</head>'); count++; }
      if (html !== before) fs.writeFileSync(full, html);
    }
  })(ROOT);
  console.log(on ? `Start Right pop-up added to ${count} page(s).` : 'Start Right is over: pop-up removed.');
}

// SEO + legal basics on every page, including hand-built ones:
//  - share image fallback (WhatsApp/Facebook show the Sunny logo instead of nothing)
//  - absolute og:image URLs, og:type, og:site_name, og:url and a Twitter/X card
//  - Privacy Policy / Terms links on pages whose own footer doesn't have them
function injectSeoAndLegal() {
  const skip = new Set(['node_modules', '.git', 'admin', 'studio', '_includes', 'templates', 'netlify']);
  const LOGO = 'https://sunnygh.com/sunny-fm-logo.png';
  let ogCount = 0, legalCount = 0;
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.name.endsWith('.html')) continue;
      let html = fs.readFileSync(full, 'utf8');
      if (!html.includes('</head>')) continue;
      const before = html;
      html = html.replace(/<!--SEO-->[\s\S]*?<!--\/SEO-->\n?/g, '').replace(/<!--LEGAL-->[\s\S]*?<!--\/LEGAL-->\n?/g, '');
      // Relative share images -> absolute (Facebook/WhatsApp ignore relative ones)
      html = html.replace(/(<meta property="og:image" content=")\//g, '$1https://sunnygh.com/');
      const head = html.slice(0, html.indexOf('</head>'));
      const tags = [];
      if (!/property="og:image"/.test(head)) tags.push(`<meta property="og:image" content="${LOGO}">`);
      if (!/property="og:type"/.test(head)) tags.push(`<meta property="og:type" content="${/\/news\/[^/]+\//.test(full.replace(/\\/g, '/')) ? 'article' : 'website'}">`);
      if (!/property="og:site_name"/.test(head)) tags.push(`<meta property="og:site_name" content="Sunny 88.7 FM">`);
      const canon = head.match(/<link rel="canonical" href="([^"]+)"/);
      if (canon && !/property="og:url"/.test(head)) tags.push(`<meta property="og:url" content="${canon[1]}">`);
      if (!/name="twitter:card"/.test(head)) tags.push(`<meta name="twitter:card" content="summary_large_image">`);
      if (tags.length) { html = html.replace('</head>', `<!--SEO-->${tags.join('')}<!--/SEO-->\n</head>`); ogCount++; }
      if (/<!--LEGAL-->/.test(html) && !/<!--LEGAL-->[\s\S]*?href="\/about\/"[\s\S]*?<!--\/LEGAL-->/.test(html)) {
        html = html.replace(/(<!--LEGAL--><div[^>]*>)([\s\S]*?)(<\/div><!--\/LEGAL-->)/, (m, a, inner, c) => a + inner.replace(/<a href="\/privacy-policy\/"[\s\S]*?Terms of Use<\/a>/, LEGAL_LINKS) + c);
      }
      if (!/href="\/privacy-policy\/?"/.test(html)) {
        const links = LEGAL_LINKS;
        const idx = html.lastIndexOf('</footer>');
        if (idx !== -1) {
          html = html.slice(0, idx) + `<!--LEGAL--><div style="text-align:center;font-size:12px;opacity:.6;margin-top:14px;">${links}</div><!--/LEGAL-->` + html.slice(idx);
        } else {
          html = html.replace(/<\/body>(?![\s\S]*<\/body>)/, `<!--LEGAL--><div style="text-align:center;font-size:12px;color:#888;padding:18px 5% 90px;font-family:'Segoe UI',Arial,sans-serif;">© ${new Date().getFullYear()} Sunny 88.7 FM · ${links}</div><!--/LEGAL-->\n</body>`);
        }
        legalCount++;
      }
      if (!/href="\/about\/"/.test(html)) {
        html = html.replace(/<a href="\/privacy-policy\/" style="([^"]*)">Privacy Policy<\/a>/, (m, st) => `<a href="/about/" style="${st}">About Us</a> · <a href="/contact/" style="${st}">Contact</a> · ${m}`);
      }
      if (html !== before) fs.writeFileSync(full, html);
    }
  })(ROOT);
  console.log(`SEO share tags added to ${ogCount} page(s); legal links added to ${legalCount} page(s).`);
}

// Adds the Starcom Group / sister station line to the footer of every page.
function injectStarcomFooterLine() {
  const line = `<!--STARCOM--><div style="max-width:1100px;margin:24px auto 0;padding-top:18px;border-top:1px solid rgba(255,255,255,.1);font-size:12.5px;line-height:1.6;text-align:center;color:rgba(255,255,255,.55);">Sunny 88.7 FM is a Starcom Group station. Our sister station is <a href="${sisterLink('https://spiritgh.com/')}" style="color:#C8920A;font-weight:600;text-decoration:none;">Spirit 88.3 FM in Kumasi</a>.</div><!--/STARCOM-->`;
  const skip = new Set(['node_modules', '.git', 'admin', 'studio', '_includes', 'templates']);
  let count = 0;
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.name.endsWith('.html')) continue;
      let html = fs.readFileSync(full, 'utf8');
      if (!html.includes('</footer>')) continue;
      html = html.replace(/<!--STARCOM-->[\s\S]*?<!--\/STARCOM-->/g, '');
      html = html.replace('</footer>', line + '\n</footer>');
      fs.writeFileSync(full, html);
      count++;
    }
  })(ROOT);
  console.log(`Added Starcom Group sister-station line to ${count} footer(s).`);
}

// ── "YOUR DAY WITH SUNNY" homepage block ──────────────────────────────────
// Replaces the old Lifestyle Shows block. Three cards that update themselves:
//   1. On Air Now / Up Next  — from the schedule in _includes/footer-player.html
//   2. This Week's #1        — from the latest Sunny Top 10 Gospel Countdown post
//   3. Need Prayer?          — sends listeners to /pray/
// To sell the block, fill in YOUR_DAY_SPONSOR, e.g.
//   { name: 'Acme Ltd', logo: '/assets/sponsors/acme.png', url: 'https://acme.com' }
// Leave it null to show a "Sponsor this section" link to /advertise/.
const YOUR_DAY_SPONSOR = null;

// Programme name keyword -> presenter photo
const YOUR_DAY_PHOTOS = [
  [/morning drive/i, '/assets/jennifer-danquah.jpg|/assets/agyemang-oppong-peprah.jpg', 'center 6%|center 25%'],
  [/sunset drive/i, '/assets/uploads/baaba-ocran.jpg|/assets/vickie-amoah.jpg', 'center 35%|center 30%'],
  [/sam owusu/i, '/assets/uploads/dr-sam-owusu.jpg'],
  [/oyedepo/i, '/assets/uploads/bishop-david-oyedepo.jpg.jpg'],
  [/andy yawson/i, '/assets/uploads/pastor-andy-yawson.jpg.jpg'],
  [/eastwood anaba/i, '/assets/uploads/rev-eastwood-anaba.jpg.jpg'],
  [/tackie yarboi/i, '/assets/uploads/bishop-tackie-yarboi.jpg.jpg'],
  [/naasei|opoku sarkodie|potters hour/i, '/assets/uploads/nana-sei-opoku-sarkodie.jpg', '64% 12%'],
  [/kakra baiden|air power/i, '/assets/uploads/kakra-baiden.png', '50% 18%'],
];

function latestChartNumberOne() {
  const dir = path.join(CONTENT_DIR, 'gospel-countdown');
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.md'));
  let best = null;
  for (const f of files) {
    const { data, content } = matter(fs.readFileSync(path.join(dir, f), 'utf8'));
    const t = Date.parse(data.date || 0);
    if (!best || t > best.t) best = { t, data, content, slug: slugFromFilename(f) };
  }
  if (!best) return null;
  const row = best.content.split('\n').find(l => /^\|\s*#?1\s*\|/.test(l.trim()));
  if (!row) return null;
  const cells = row.split('|').map(c => c.trim()).filter(Boolean);
  return {
    song: cells[1] || '',
    artist: cells[2] || '',
    image: best.data.image || null,
    url: `/gospel-countdown/${best.slug}/`,
    week: best.data.title || '',
  };
}

function injectYourDay() {
  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(/<!-- YOUR DAY -->[\s\S]*?<!-- END YOUR DAY -->\n?/g, '');
  if (!html.includes('<!-- CCC&B PROMO -->')) { console.log('Your Day block: anchor not found, skipped.'); return; }

  const sched = FOOTER_PLAYER.match(/var DAYS=(\[[\s\S]*?\n\]);/);
  const scheduleJs = sched ? sched[1] : '[]';
  const no1 = latestChartNumberOne();
  const photosJs = '[' + YOUR_DAY_PHOTOS.map(([re, src, pos]) => `[${re.toString()},${JSON.stringify(src)},${JSON.stringify(pos || 'center 20%')}]`).join(',') + ']';

  const sponsorHtml = YOUR_DAY_SPONSOR
    ? `<a class="yd-sponsor" href="${escapeHtml(YOUR_DAY_SPONSOR.url || '#')}" target="_blank" rel="noopener sponsored">Brought to you by ${YOUR_DAY_SPONSOR.logo ? `<img src="${escapeHtml(YOUR_DAY_SPONSOR.logo)}" alt="${escapeHtml(YOUR_DAY_SPONSOR.name)}">` : `<b>${escapeHtml(YOUR_DAY_SPONSOR.name)}</b>`}</a>`
    : `<a class="yd-sponsor yd-sponsor-open" href="/advertise/">Sponsor this section →</a>`;

  const chartCard = no1 ? `
      <a class="yd-card yd-chart" href="${escapeHtml(no1.url)}">
        ${no1.image ? `<img class="yd-chart-img" src="${escapeHtml(no1.image)}" alt="Sunny Top 10 Gospel Countdown cover" loading="lazy" width="640" height="360">` : ''}
        <div class="yd-body">
          <div class="yd-eyebrow">🏆 This week's No. 1</div>
          <div class="yd-title">${escapeHtml(no1.song)}</div>
          <div class="yd-sub">${escapeHtml(no1.artist)}</div>
          <div class="yd-actions">
            <span class="yd-btn yd-btn-gold">See the full Top 10 →</span>
          </div>
          ${Date.now() < Date.UTC(2027, 0, 3) ? `<div class="yd-small">Listeners' Top 10 of 2026: <span class="yd-link" onclick="event.preventDefault();location.href='/vote/';">Vote for your song of the year</span></div>` : ''}
          <div class="yd-small">Want a song played? <span class="yd-link" onclick="event.preventDefault();location.href='/psf-playlist/';">Pick the PSF playlist &amp; win</span></div>
        </div>
      </a>` : `
      <a class="yd-card yd-chart" href="/gospel-countdown/">
        <div class="yd-body">
          <div class="yd-eyebrow">🏆 Sunny Top 10 Gospel Countdown</div>
          <div class="yd-title">Ghana's favourite gospel songs this week</div>
          <div class="yd-actions"><span class="yd-btn yd-btn-gold">See the countdown →</span></div>
        </div>
      </a>`;

  const block = `<!-- YOUR DAY -->
<style>
.yd-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;}
.yd-card{display:flex;flex-direction:column;border-radius:16px;overflow:hidden;text-decoration:none;color:inherit;background:#fff;border:1px solid var(--rose-dark);transition:transform .2s,box-shadow .2s;}
a.yd-card:hover{transform:translateY(-3px);box-shadow:0 10px 26px rgba(0,0,0,.08);}
.yd-body{padding:18px 20px 20px;display:flex;flex-direction:column;flex:1;}
.yd-eyebrow{font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--gold-dark);margin-bottom:8px;}
.yd-title{font-family:'Playfair Display',serif;font-size:21px;font-weight:600;line-height:1.25;margin-bottom:4px;}
.yd-sub{font-size:14px;color:#6b6b6b;font-weight:400;}
.yd-actions{margin-top:auto;padding-top:16px;display:flex;gap:8px;flex-wrap:wrap;}
.yd-btn{display:inline-flex;align-items:center;gap:6px;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:700;text-decoration:none;cursor:pointer;border:none;font-family:inherit;}
.yd-btn-gold{background:var(--gold);color:#fff;}
.yd-btn-gold:hover{background:var(--gold-dark);}
.yd-small{font-size:13px;color:#777;margin-top:12px;}
.yd-link{color:var(--gold-dark);font-weight:700;text-decoration:underline;cursor:pointer;}
.yd-onair{background:linear-gradient(160deg,#1f1a12,#2c2c2c);color:#fff;border:none;}
.yd-onair .yd-eyebrow{color:#f0c14b;display:flex;align-items:center;gap:8px;}
.yd-onair .yd-sub{color:rgba(255,255,255,.7);}
.yd-dot{width:8px;height:8px;border-radius:50%;background:#e53935;box-shadow:0 0 0 0 rgba(229,57,53,.6);animation:ydPulse 1.6s infinite;}
@keyframes ydPulse{70%{box-shadow:0 0 0 8px rgba(229,57,53,0);}100%{box-shadow:0 0 0 0 rgba(229,57,53,0);}}
.yd-host{display:flex;align-items:center;gap:14px;margin-bottom:6px;}
.yd-photo{width:64px;height:64px;border-radius:50%;object-fit:cover;object-position:center 20%;border:2px solid #f0c14b;flex-shrink:0;background:#fff;}
.yd-photo.is-logo{object-fit:contain;padding:6px;}
.yd-photos{display:flex;flex-shrink:0;}
.yd-photos .yd-photo+.yd-photo{margin-left:-18px;}
.yd-next{margin-top:16px;border-top:1px solid rgba(255,255,255,.12);padding-top:12px;}
.yd-next-row{display:flex;gap:12px;font-size:13.5px;padding:4px 0;color:rgba(255,255,255,.85);}
.yd-next-row b{color:#f0c14b;font-weight:700;min-width:62px;}
.yd-chart-img{width:100%;height:auto;aspect-ratio:2/1;object-fit:contain;display:block;background:#0b1d3a;}
.yd-pray{background:var(--gold-light);border-color:#f1e2bd;}
.yd-pray-icon{font-size:38px;line-height:1;margin-bottom:12px;}
.yd-pray p{font-size:14.5px;color:#555;font-weight:400;margin-top:6px;}
.yd-sponsor{font-size:12.5px;color:#888;text-decoration:none;display:inline-flex;align-items:center;gap:8px;}
.yd-sponsor img{height:26px;width:auto;}
.yd-sponsor b{color:var(--ink);}
.yd-sponsor-open{color:var(--gold-dark);font-weight:700;}
@media(max-width:900px){.yd-grid{grid-template-columns:1fr;}}
</style>
<div class="section" id="your-day">
  <div class="section-inner">
    <div class="section-hdr">
      <div class="section-title">Your Day with Sunny</div>
      ${sponsorHtml}
    </div>
    <div class="yd-grid">
      <div class="yd-card yd-onair">
        <div class="yd-body">
          <div class="yd-eyebrow"><span class="yd-dot"></span>On air now</div>
          <div class="yd-host">
            <div class="yd-photos" id="yd-photos"><img class="yd-photo is-logo" src="/assets/sunny-fm-logo.png" alt="" width="64" height="64"></div>
            <div>
              <div class="yd-title" id="yd-now">Sunny 88.7 FM</div>
              <div class="yd-sub" id="yd-now-sub">Positive Soul Music</div>
            </div>
          </div>
          <div class="yd-next" id="yd-next"></div>
          <div class="yd-actions">
            <a class="yd-btn yd-btn-gold" id="yd-listen" href="/listen-live/" onclick="return window.ydListen ? window.ydListen(this) : true;">▶ Listen Live</a>
            <a class="yd-btn" href="/listen-live/" style="background:rgba(255,255,255,.1);color:#fff;">Full schedule</a>
          </div>
        </div>
      </div>
      ${chartCard}
      <a class="yd-card yd-pray" href="/pray/">
        <div class="yd-body">
          <div class="yd-pray-icon">🙏</div>
          <div class="yd-eyebrow">Need prayer?</div>
          <div class="yd-title">You're not carrying this alone</div>
          <p>Send us your prayer request. We pray over listeners' requests live on air every morning.</p>
          <div class="yd-actions"><span class="yd-btn yd-btn-gold">Send a prayer request →</span></div>
        </div>
      </a>
    </div>
  </div>
</div>
<script>
(function(){
  var DAYS=${scheduleJs};
  var PHOTOS=${photosJs};
  function mins(t){var p=t.split(':');return (+p[0])*60+(+p[1]);}
  function fmt(t){var h=+t.split(':')[0],m=t.split(':')[1];var ap=h>=12?'PM':'AM';h=h%12||12;return h+':'+m+' '+ap;}
  function photo(s){for(var i=0;i<PHOTOS.length;i++){if(PHOTOS[i][0].test(s.p+' '+s.s))return PHOTOS[i];}return [null,'/assets/sunny-fm-logo.png','center'];}
  function update(){
    try{
      // Ghana time is UTC+0 all year, so listeners abroad see the Accra schedule correctly
      var n=new Date(),day=n.getUTCDay(),now=n.getUTCHours()*60+n.getUTCMinutes();
      var list=[];
      [0,1].forEach(function(off){var d=DAYS[(day+off)%7];if(!d)return;d.slots.slice().sort(function(a,b){return mins(a.t)-mins(b.t);}).forEach(function(s){list.push({t:s.t,p:s.p,s:s.s,m:mins(s.t)+off*1440});});});
      var prev=DAYS[(day+6)%7];
      if(prev&&prev.slots.length){var last=prev.slots.slice().sort(function(a,b){return mins(a.t)-mins(b.t);}).pop();list.unshift({t:last.t,p:last.p,s:last.s,m:mins(last.t)-1440});}
      var cur=0;for(var i=0;i<list.length;i++){if(list[i].m<=now)cur=i;}
      var c=list[cur];if(!c)return;
      document.getElementById('yd-now').textContent=c.p;
      document.getElementById('yd-now-sub').textContent=c.s;
      var pm=photo(c),srcs=pm[1].split('|'),pos=pm[2].split('|'),key=pm[1];var box=document.getElementById('yd-photos');if(box.getAttribute('data-key')!==key){box.setAttribute('data-key',key);box.innerHTML=srcs.map(function(u,k){var logo=/sunny-fm-logo/.test(u);return '<img class="yd-photo'+(logo?' is-logo':'')+'" src="'+u+'" alt="" width="64" height="64" style="object-position:'+(pos[k]||pos[0]||'center 20%')+'">';}).join('');}box.setAttribute('aria-label',c.s);
      var nx=list.slice(cur+1,cur+3).map(function(s){return '<div class="yd-next-row"><b>'+fmt(s.t)+'</b><span>'+s.p.replace(/</g,'&lt;')+'</span></div>';}).join('');
      document.getElementById('yd-next').innerHTML=nx?'<div class="yd-eyebrow" style="color:rgba(255,255,255,.55);margin-bottom:4px;">Up next</div>'+nx:'';
    }catch(e){}
  }
  update();setInterval(update,60000);
  // Listen Live: play in the footer player with visible feedback; if the stream
  // hasn't started within 5 seconds, open the Listen Live page instead.
  window.ydListen=function(btn){
    try{
      if(!window.sfpToggle||!document.getElementById('sfp-eq'))return true;
      var eq=document.getElementById('sfp-eq'),label='▶ Listen Live';
      if(eq.classList.contains('active')){window.sfpToggle();btn.textContent=label;return false;}
      window.sfpToggle();
      btn.textContent='⏳ Connecting…';
      var tries=0,iv=setInterval(function(){
        tries++;
        if(eq.classList.contains('active')){clearInterval(iv);btn.textContent='❚❚ Pause';}
        else if(tries>=20){clearInterval(iv);btn.textContent=label;location.href='/listen-live/';}
      },250);
      return false;
    }catch(e){return true;}
  };
  // Keep the button in step if the footer player is paused or played directly
  setInterval(function(){var b=document.getElementById('yd-listen'),eq=document.getElementById('sfp-eq');if(!b||!eq||/Connecting/.test(b.textContent))return;b.textContent=eq.classList.contains('active')?'❚❚ Pause':'▶ Listen Live';},1000);
})();
</script>
<!-- END YOUR DAY -->
`;
  html = html.replace('<!-- CCC&B PROMO -->', block + '<!-- CCC&B PROMO -->');
  fs.writeFileSync(indexPath, html);
  console.log(`Injected "Your Day with Sunny" block${no1 ? ` (No. 1: ${no1.song} — ${no1.artist})` : ''}.`);
}

function injectHomepageCards(collectionsPosts) {
  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(/<!-- SISTER STATION -->[\s\S]*?<!-- END SISTER STATION -->\n?/g, '');
  html = html.replace(/<!-- (?:OPINION|LIFESTYLE ROW) -->[\s\S]*?<!-- END (?:OPINION|LIFESTYLE ROW) -->\n?/g, '');

  const newsPosts = (collectionsPosts['news'] || []).slice(0, 6);
  // The latest weekly Gospel Top 10 chart leads the Latest News row
  const topChart = (collectionsPosts['gospel-countdown'] || [])[0];
  const chartCard = topChart ? renderNewsCardHtml({ ...topChart, category: 'Gospel Top 10', tags: [] }) : '';
  const newsHtml = newsPosts.length || chartCard
    ? chartCard + newsPosts.map(renderNewsCardHtml).join('')
    : `<div style="color:var(--muted);font-size:13px;padding:20px 0;">No news yet.</div>`;
  html = html.replace(
    /(<div class="scroll-row" id="news-row">)[\s\S]*?(<\/div>\s*<\/div>\s*<\/div>\s*\n\s*<!-- PREACHING)/,
    (match, open, close) => `${open}${newsHtml}${close}`
  );

  const upcomingEvents = (collectionsPosts['events'] || []).filter(p => !p.past).slice(0, 6);
  const eventsHtml = upcomingEvents.length
    ? upcomingEvents.map(renderEventCardHtml).join('')
    : `<div style="color:var(--muted);font-size:13px;padding:20px 0;">No upcoming events right now.</div>`;
  html = html.replace(
    /(<div class="scroll-row" id="events-row">)[\s\S]*?(<\/div>\s*<\/div>\s*<\/div>\s*\n\s*<!-- ADVERTISE PROMO BANNER)/,
    (match, open, close) => `${open}${eventsHtml}${close}`
  );

  // Lifestyle row, sits right under Latest News (inserted after the news
  // replacement above, because that regex expects news to be followed by PREACHING)
  const lifestylePosts = (collectionsPosts['lifestyle'] || []).slice(0, 6);
  if (lifestylePosts.length) {
    const lifestyleCards = lifestylePosts.map(p => renderNewsCardHtml({
      ...p,
      category: p.author ? `Lifestyle · ${p.author}` : (p.category || 'Lifestyle'),
      tags: [],
    })).join('');
    html = html.replace('<!-- PREACHING & TEACHING -->',
      `<!-- LIFESTYLE ROW -->\n<div class="section">\n  <div class="section-inner">\n    <div class="section-hdr">\n      <a href="/lifestyle/" class="section-title" style="text-decoration:none;">Lifestyle</a>\n      <a href="/lifestyle/" class="section-see-all">See all →</a>\n    </div>\n    <div class="scroll-row" id="lifestyle-row">${lifestyleCards}</div>\n  </div>\n</div>\n<!-- END LIFESTYLE ROW -->\n\n<!-- PREACHING & TEACHING -->`);
  }

  if (SISTER_NEWS.length) {
    html = html.replace('<!-- PREACHING & TEACHING -->',
      `<!-- SISTER STATION -->\n<div class="section">\n  <div class="section-inner">${renderSisterSection('home')}</div>\n</div>\n<!-- END SISTER STATION -->\n\n<!-- PREACHING & TEACHING -->`);
  }

  fs.writeFileSync(indexPath, html);
  console.log(`Injected ${topChart ? 'Gospel Top 10 + ' : ''}${newsPosts.length} news card(s), ${lifestylePosts.length} lifestyle card(s) and ${upcomingEvents.length} event card(s) into homepage.`);
}

// ── LINK HOMEPAGE PREACHING & TEACHING CARDS ──
// These cards are hand-maintained on the homepage (photo + name + schedule) and were
// plain <div>s with no link at all — clicking them did nothing. This wires each card
// to its matching post in the Preaching & Teaching collection by preacher name, so
// they actually navigate somewhere; falls back to the section listing page if no
// confident match is found.
function normalizeNameWords(name) {
  const titles = new Set(['bishop', 'rev', 'reverend', 'pastor', 'dr', 'prophet', 'apostle', 'rev.', 'dr.', 'na', 'international', 'n.a.', 'n.a']);
  return (name || '')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !titles.has(w));
}

function findPreachingUrl(collectionsPosts, cardName) {
  const posts = collectionsPosts['preaching-teaching'] || [];
  const cardWords = normalizeNameWords(cardName);
  let best = null;
  let bestScore = 0;
  for (const post of posts) {
    if (!post.preacher) continue;
    const postWords = normalizeNameWords(post.preacher);
    const score = cardWords.filter(w => postWords.includes(w)).length;
    if (score > bestScore) {
      bestScore = score;
      best = post;
    }
  }
  return best && bestScore > 0 ? best.url : '/preaching-teaching/';
}

function linkHomepagePreachingCards(collectionsPosts) {
  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  html = html.replace(
    /<div class="preach-card">([\s\S]*?)<div class="preach-card-name">([^<]+)<\/div>([\s\S]*?)<\/div>\s*<\/div>/g,
    (match, before, name, after) => {
      const url = findPreachingUrl(collectionsPosts, name);
      return `<a href="${url}" class="preach-card" style="text-decoration:none;color:inherit;display:block;">${before}<div class="preach-card-name">${name}</div>${after}</div></a>`;
    }
  );

  fs.writeFileSync(indexPath, html);
  console.log('Linked homepage Preaching & Teaching cards to their post pages.');
}

// ── SELF SERVICE ADS ──
// Reads content/self-service-ads/*.md (added manually via CMS after Kojo verifies
// payment on a submission) and returns the ones currently within their paid window.
function getActiveSelfServiceAds() {
  const dir = path.join(CONTENT_DIR, 'self-service-ads');
  if (!fs.existsSync(dir)) return [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const ads = [];
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.md')) continue;
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const { data } = matter(raw);
    if (!data.start_date || !data.business_name) continue;

    const start = new Date(data.start_date);
    start.setHours(0, 0, 0, 0);
    const durationDays = Number(data.duration_days) || 7;
    const end = new Date(start);
    end.setDate(end.getDate() + durationDays);

    if (today >= start && today < end) {
      let orientation = 'portrait';
      if (data.image) {
        const dims = getImageDimensions(path.join(ROOT, data.image.replace(/^\//, '')));
        if (dims && dims.width > dims.height) orientation = 'landscape';
      }
      ads.push({
        business_name: data.business_name,
        image: data.image || null,
        description: data.description || '',
        link: data.link || '#',
        phone_display: data.phone_display || null,
        orientation,
        // Optional list of designs; the homepage card shows one per day (see renderSelfServiceAdCard).
        rotation: Array.isArray(data.rotation)
          ? data.rotation.filter(r => r && r.image).map(r => ({ image: r.image, description: r.description || data.description || '' }))
          : null,
      });
    }
  }
  return ads;
}

// Index of today's design for a rotating ad: changes once a day (Accra time = UTC).
function rotationIndexForToday(count) {
  return Math.floor(Date.now() / 86400000) % count;
}

function renderSelfServiceAdCard(ad) {
  const isLandscape = ad.orientation === 'landscape';
  const rotation = ad.rotation && ad.rotation.length > 1 ? ad.rotation : null;
  if (rotation) {
    // Pick today's design at build time; the inline script in the ads box re-picks
    // in the browser so the design still changes daily between deploys.
    const today = rotation[rotationIndexForToday(rotation.length)];
    ad = Object.assign({}, ad, { image: today.image, description: today.description });
  }
  const rotAttr = rotation ? ` data-ssa-rotation="${escapeHtml(JSON.stringify(rotation))}"` : '';
  const img = ad.image
    ? `<img src="${escapeHtml(ad.image)}" alt="${escapeHtml(ad.business_name)}"${rotation ? ' class="ssa-rot-img"' : ''} style="width:100%;height:260px;object-fit:${isLandscape ? 'cover' : 'contain'};object-position:center;background:#f4f4f4;display:block;">`
    : `<div style="width:100%;height:260px;background:var(--bg);display:flex;align-items:center;justify-content:center;font-size:28px;">📢</div>`;
  return `
    <a href="${escapeHtml(ad.link)}" target="_blank" rel="noopener sponsored"${rotAttr} style="display:block;text-decoration:none;color:inherit;border-radius:10px;overflow:hidden;border:1px solid var(--border);background:var(--white);flex:0 0 220px;scroll-snap-align:start;">
      ${img}
      <div style="background:var(--navy,#16222E);color:#fff;padding:10px 12px;">
        <div style="font-size:12px;font-weight:700;margin-bottom:2px;">${escapeHtml(ad.business_name)}</div>
        <div${rotation ? ' class="ssa-rot-desc"' : ''} style="font-size:11px;color:rgba(255,255,255,.75);margin-bottom:6px;">${escapeHtml(ad.description)}</div>
        ${ad.phone_display ? `<div style="font-size:12px;font-weight:700;color:var(--gold,#D9A441);">📞 Call ${escapeHtml(ad.phone_display)}</div>` : ''}
      </div>
    </a>
  `;
}

// ── FEATURE DAILY BREAD ON THE LIFESTYLE PAGE ──
// Daily Bread no longer has its own top-nav link; instead it gets a featured
// widget at the top of the Lifestyle listing page (linking to /daily-bread/
// and previewing the latest devotional), since it's a natural fit under Lifestyle.
function injectDailyBreadIntoLifestyle(collectionsPosts) {
  const indexPath = path.join(ROOT, 'lifestyle', 'index.html');
  if (!fs.existsSync(indexPath)) return;
  let html = fs.readFileSync(indexPath, 'utf8');

  const dailyBreadPosts = collectionsPosts['daily-bread'] || [];
  const latest = dailyBreadPosts[0];

  const widgetHtml = `
    <a href="/daily-bread/" style="display:flex;align-items:center;gap:16px;background:linear-gradient(135deg,#1a1200,#0A0E1A);color:#fff;border-radius:16px;padding:20px 22px;margin:1.5rem 0;text-decoration:none;">
      <div style="font-size:32px;flex-shrink:0;line-height:1;">📖</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold);font-weight:700;margin-bottom:4px;">Sunny Daily Bread</div>
        ${latest ? `
          <div style="font-weight:800;font-size:16px;margin-bottom:2px;">${escapeHtml(latest.title)}</div>
          <div style="font-size:13px;color:rgba(255,255,255,.75);">${latest.scripture_ref ? escapeHtml(latest.scripture_ref) + ' — ' : ''}A daily word of encouragement</div>
        ` : `
          <div style="font-weight:800;font-size:16px;">A daily word of encouragement, every morning</div>
        `}
      </div>
      <div style="font-size:13px;font-weight:700;color:var(--gold);white-space:nowrap;flex-shrink:0;">Read Today →</div>
    </a>
  `;

  html = html.replace(
    /(<div class="list-hero">[\s\S]*?<\/div>)/,
    (match) => `${match}${widgetHtml}`
  );

  fs.writeFileSync(indexPath, html);
  console.log(`Injected Daily Bread widget into Lifestyle page${latest ? ` (featuring "${latest.title}")` : ''}.`);
}

function renderLandscapeAdBanner(ad) {
  return `
    <a href="${escapeHtml(ad.link)}" target="_blank" rel="noopener sponsored" style="display:flex;align-items:stretch;text-decoration:none;color:inherit;border-radius:16px;overflow:hidden;border:1px solid var(--border);background:var(--white);flex-wrap:wrap;">
      <img src="${escapeHtml(ad.image)}" alt="${escapeHtml(ad.business_name)}" style="flex:1 1 340px;min-width:280px;max-height:280px;object-fit:cover;display:block;">
      <div style="flex:1 1 260px;min-width:220px;background:var(--navy,#16222E);color:#fff;padding:24px 26px;display:flex;flex-direction:column;justify-content:center;gap:10px;">
        <div style="font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:var(--gold,#D9A441);font-weight:700;">Advertisement</div>
        <div style="font-size:18px;font-weight:800;line-height:1.25;">${escapeHtml(ad.business_name)}</div>
        <div style="font-size:13.5px;color:rgba(255,255,255,.8);line-height:1.5;">${escapeHtml(ad.description)}</div>
        ${ad.phone_display ? `<div style="font-size:14px;font-weight:700;color:var(--gold,#D9A441);margin-top:4px;">📞 Call ${escapeHtml(ad.phone_display)}</div>` : ''}
      </div>
    </a>
  `;
}

function injectLandscapeAdBanners(ads) {
  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  const landscapeAds = ads.filter(ad => ad.orientation === 'landscape');

  let bannerHtml = '';
  if (landscapeAds.length > 0) {
    bannerHtml = `
    <div class="section">
      <div class="section-inner" style="display:grid;gap:18px;">
        ${landscapeAds.map(renderLandscapeAdBanner).join('')}
      </div>
    </div>
    `;
  }

  html = html.replace(
    /<!-- LANDSCAPE AD BANNER -->[\s\S]*?<!-- END LANDSCAPE AD BANNER -->/,
    `<!-- LANDSCAPE AD BANNER -->${bannerHtml}<!-- END LANDSCAPE AD BANNER -->`
  );

  fs.writeFileSync(indexPath, html);
  console.log(`Injected ${landscapeAds.length} landscape ad banner(s).`);
}

// Re-picks today's design for rotating ads in the browser, so the ad changes
// daily even when the site hasn't been redeployed.
const ROTATING_AD_SCRIPT = `<script>(function(){try{var d=Math.floor(Date.now()/86400000);document.querySelectorAll('[data-ssa-rotation]').forEach(function(c){var r=JSON.parse(c.getAttribute('data-ssa-rotation'));if(!r.length)return;var t=r[d%r.length],i=c.querySelector('.ssa-rot-img'),e=c.querySelector('.ssa-rot-desc');if(i&&i.getAttribute('src')!==t.image)i.setAttribute('src',t.image);if(e)e.textContent=t.description;});}catch(x){}})();</script>`;

function injectSelfServiceAdsBox() {
  const indexPath = path.join(ROOT, 'index.html');
  const allAds = getActiveSelfServiceAds();
  injectLandscapeAdBanners(allAds);
  let html = fs.readFileSync(indexPath, 'utf8');
  const ads = allAds.filter(ad => ad.orientation !== 'landscape');

  let boxHtml;
  if (ads.length === 0) {
    boxHtml = `
      <div class="section" id="self-service-ads-box">
        <div class="section-inner" style="max-width:480px;">
          <div style="border:1px solid var(--border);border-radius:12px;padding:24px;text-align:center;">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted);font-weight:700;margin-bottom:10px;">Self Service Adverts</div>
            <div style="font-size:14px;color:var(--muted);margin-bottom:14px;">Promote your business here from as little as GH₵20/day.</div>
            <a href="/self-service-advert/" style="display:inline-block;background:var(--gold-dark,#C4652C);color:#fff;font-size:13px;font-weight:700;padding:10px 20px;border-radius:8px;text-decoration:none;">Upload Your Advert</a>
          </div>
        </div>
      </div>
    `;
  } else {
    const cardsHtml = ads.slice(0, 6).map(renderSelfServiceAdCard).join('');
    boxHtml = `
      <div class="section" id="self-service-ads-box">
        <div class="section-inner">
          <div class="section-hdr">
            <div class="section-title">Self Service Adverts</div>
            <a href="/self-service-advert/" class="section-see-all">Advertise here →</a>
          </div>
          <div class="scroll-row">${cardsHtml}${ROTATING_AD_SCRIPT}</div>
        </div>
      </div>
    `;
  }

  if (html.includes('id="self-service-ads-box"')) {
    html = html.replace(
      /<div class="section" id="self-service-ads-box">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*\n\s*(?=<!--)/,
      boxHtml.trim() + '\n\n'
    );
  } else {
    html = html.replace(
      /(<!-- ADVERTISE PROMO BANNER -->)/,
      boxHtml.trim() + '\n\n$1'
    );
  }

  fs.writeFileSync(indexPath, html);
  console.log(`Injected Self Service Ads box (${ads.length} active ad(s)).`);
}


const STATIC_PAGES = [
  { loc: 'https://sunnygh.com/', changefreq: 'daily', priority: '1.0' },
  { loc: 'https://sunnygh.com/listen-live/', changefreq: 'daily', priority: '0.9' },
  { loc: 'https://sunnygh.com/alpha-hour/', changefreq: 'monthly', priority: '0.8' },
  { loc: 'https://sunnygh.com/christian-radio-stations-ghana/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/watch-tv/', changefreq: 'daily', priority: '0.9' },
  { loc: 'https://sunnygh.com/christian-tv-stations-ghana/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/how-to-watch-sunny-tv/', changefreq: 'monthly', priority: '0.7' },
  { loc: 'https://sunnygh.com/news/', changefreq: 'daily', priority: '0.8' },
  { loc: 'https://sunnygh.com/events/', changefreq: 'weekly', priority: '0.8' },
  { loc: 'https://sunnygh.com/crossover-services/', changefreq: 'daily', priority: '0.9' },
  { loc: 'https://sunnygh.com/couples-retreat/', changefreq: 'monthly', priority: '0.8' },
  { loc: 'https://sunnygh.com/start-right/', changefreq: 'weekly', priority: '0.8' },
  { loc: 'https://sunnygh.com/time-with-ananse/', changefreq: 'weekly', priority: '0.8' },
  { loc: 'https://sunnygh.com/about/', changefreq: 'monthly', priority: '0.6' },
  { loc: 'https://sunnygh.com/contact/', changefreq: 'monthly', priority: '0.6' },
  { loc: 'https://sunnygh.com/agape-global/', changefreq: 'monthly', priority: '0.7' },
  { loc: 'https://sunnygh.com/lifestyle/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/vote/', changefreq: 'daily', priority: '0.8' },
  { loc: 'https://sunnygh.com/psf-playlist/', changefreq: 'daily', priority: '0.7' },
  { loc: 'https://sunnygh.com/preaching-teaching/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/gospel-countdown/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/worship-chart/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/contemporary-chart/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/top-10/', changefreq: 'weekly', priority: '0.7' },
  { loc: 'https://sunnygh.com/prayer-testimonies/', changefreq: 'weekly', priority: '0.6' },
  { loc: 'https://sunnygh.com/pray/', changefreq: 'monthly', priority: '0.6' },
  { loc: 'https://sunnygh.com/shoutout/', changefreq: 'monthly', priority: '0.6' },
  { loc: 'https://sunnygh.com/win/', changefreq: 'daily', priority: '0.6' },
  { loc: 'https://sunnygh.com/directory/', changefreq: 'daily', priority: '0.7' },
  { loc: 'https://sunnygh.com/for-sale/', changefreq: 'daily', priority: '0.7' },
  { loc: 'https://sunnygh.com/for-sale/nissan-sentra-2017-black/', changefreq: 'weekly', priority: '0.6' },
  { loc: 'https://sunnygh.com/for-sale/nissan-sentra-2017-grey/', changefreq: 'weekly', priority: '0.6' },
  { loc: 'https://sunnygh.com/for-sale/renault-samsung-qm3-grey/', changefreq: 'weekly', priority: '0.6' },
  { loc: 'https://sunnygh.com/directory/add.html', changefreq: 'monthly', priority: '0.5' },
  { loc: 'https://sunnygh.com/advertise/', changefreq: 'monthly', priority: '0.5' },
  { loc: 'https://sunnygh.com/self-service-advert/', changefreq: 'monthly', priority: '0.5' },
  { loc: 'https://sunnygh.com/privacy-policy/', changefreq: 'yearly', priority: '0.3' },
  { loc: 'https://sunnygh.com/terms/', changefreq: 'yearly', priority: '0.3' },
];

const allPostUrls = [];
const collectionsPosts = {};
for (const [folder, config] of Object.entries(COLLECTIONS)) {
  const posts = buildCollection(folder, config) || [];
  collectionsPosts[folder] = posts;
  for (const post of posts) {
    allPostUrls.push({
      loc: `https://sunnygh.com${post.url}`,
      changefreq: 'monthly',
      priority: '0.6',
      lastmod: post.date ? new Date(post.date).toISOString().split('T')[0] : null,
    });
  }
}

injectHomepageCards(collectionsPosts);
injectYourDay();
linkHomepagePreachingCards(collectionsPosts);
injectDailyBreadIntoLifestyle(collectionsPosts);
injectSelfServiceAdsBox();
buildTop10HubPage(collectionsPosts);
STATIC_PAGES.push(...require('./scripts/build-bookshop')(ROOT));
injectStarcomFooterLine();
injectSeoAndLegal();
injectChristmasTheme();
injectStartRightPopup();
(function injectCrossoverLinkOnEvents() {
  const f = path.join(ROOT, 'events', 'index.html');
  if (!fs.existsSync(f)) return;
  let h = fs.readFileSync(f, 'utf8');
  if (h.includes('/crossover-services/')) return;
  const marker = '<p>Crusades, conferences, and community programs from Sunny 88.7 FM.</p>';
  if (!h.includes(marker)) return;
  h = h.replace(marker, marker + `\n      <p style="margin-top:10px;"><a href="/crossover-services/" style="font-weight:700;color:var(--gold-dark);">⛪ Crossover &amp; Watch Night Services ${CROSSOVER_YEAR} in Accra and Kumasi →</a></p>`);
  fs.writeFileSync(f, h);
})();

// lastmod for static pages: the last git commit that touched the page's file,
// or the newest post under that path (e.g. / and /news/) if that is more recent.
// Skipped in a shallow clone, where every file would show the same latest commit.
function gitLastModified(relFile) {
  try {
    const { execSync } = require('child_process');
    if (gitLastModified.shallow === undefined) {
      gitLastModified.shallow = execSync('git rev-parse --is-shallow-repository', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() === 'true';
    }
    if (gitLastModified.shallow) return null;
    const out = execSync(`git log -1 --format=%cI -- "${relFile}"`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return out ? out.split('T')[0] : null;
  } catch (e) { return null; }
}
for (const page of STATIC_PAGES) {
  const p = new URL(page.loc).pathname;
  const file = p.endsWith('/') ? p.slice(1) + 'index.html' : p.slice(1);
  const dates = [gitLastModified(file)];
  for (const post of allPostUrls) {
    if (post.lastmod && post.loc !== page.loc && new URL(post.loc).pathname.startsWith(p)) dates.push(post.lastmod);
  }
  const today = new Date().toISOString().split('T')[0];
  const newest = dates.filter(d => d && d <= today).sort().pop();
  if (newest) page.lastmod = newest;
}

// Generate sitemap.xml: static pages + every individual post
// Pages marked noindex are left out: the sitemap should only list pages Google may show.
function isNoindex(loc) {
  let p = new URL(loc).pathname;
  try { p = decodeURIComponent(p); } catch (e) {}
  const f = path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p);
  return fs.existsSync(f) && /<meta name="robots" content="noindex/.test(fs.readFileSync(f, 'utf8'));
}
const sitemapEntries = [...STATIC_PAGES, ...allPostUrls].filter(e => !isNoindex(e.loc));
// Sitemap URLs must be ASCII: percent-encode characters like en dashes (–) in slugs,
// and escape & for XML. decodeURI first so already-encoded URLs aren't double-encoded.
function sitemapLoc(u) {
  let decoded = u;
  try { decoded = decodeURI(u); } catch (e) {}
  return encodeURI(decoded).replace(/&/g, '&amp;');
}
const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries.map(e => `
  <url>
    <loc>${sitemapLoc(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : ''}
    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>
  </url>`).join('\n')}

</urlset>
`;
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemapXml);
console.log(`Sitemap generated with ${sitemapEntries.length} URLs.`);

console.log('Build complete.');

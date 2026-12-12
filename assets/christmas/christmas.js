/* Sunny 88.7 FM — Christmas theme + Christmas music player.
   Runs only from SEASON_START to SEASON_END (Accra time = UTC). After 1 Jan 2027 it switches
   itself off in the browser, even before the next deploy removes it from the pages.
   Add ?xmas=on to any URL to preview outside the season, ?xmas=off to hide it. */
(function () {
  'use strict';
  var SEASON_START = Date.UTC(2026, 11, 1);      // 1 Dec 2026
  var SEASON_END   = Date.UTC(2027, 0, 2);       // ends at midnight going into 2 Jan 2027
  var LIVE_STREAM  = 'https://sunny-radio-server.cloud-ip.cc/radio/sunnyradio';
  var PLAYLIST_URL = '/assets/christmas/playlist.json';

  var q = location.search;
  var now = Date.now();
  if (/[?&]xmas=off/.test(q)) return;
  if (!/[?&]xmas=on/.test(q) && (now < SEASON_START || now >= SEASON_END)) return;
  if (/^\/(admin|studio)\b/.test(location.pathname)) return;

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  document.documentElement.classList.add('sn-xmas');

  /* ============ 1. Ribbon with a countdown ============ */
  function ribbonText() {
    var d = new Date(), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
    var xmas = Date.UTC(2026, 11, 25), today = Date.UTC(y, m, day);
    var left = Math.round((xmas - today) / 864e5);
    if (y === 2027) return '🎆 <span>Happy New Year 2027 from Sunny 88.7 FM!</span> <em>“Behold, I make all things new.” — Rev 21:5</em>';
    if (left > 1) return '✨ <span>Unto us a Saviour is born — Christ the Lord!</span> <em>Luke 2:11</em> <span class="xm-count">' + left + ' days to Christmas</span>';
    if (left === 1) return '✨ <span>Christmas Eve on Sunny 88.7 FM — Christ is coming!</span> <span class="xm-count">Tomorrow is Christmas</span>';
    if (left >= -1) return '🎄 <span>Merry Christmas! For unto you is born this day a Saviour, which is Christ the Lord.</span> <em>Luke 2:11</em>';
    var ny = Math.round((Date.UTC(2027, 0, 1) - today) / 864e5);
    return '🌟 <span>Season’s greetings from Sunny 88.7 FM!</span> <em>Thank You, Jesus, for 2026.</em> <span class="xm-count">' + ny + (ny === 1 ? ' day' : ' days') + ' to 2027</span>';
  }
  if (store('xm-ribbon-hidden') !== new Date().toDateString()) {
    var rib = el('div', 'xm-ribbon', ribbonText());
    var x = el('button', 'xm-x', '×'); x.setAttribute('aria-label', 'Hide Christmas banner');
    x.onclick = function () { rib.remove(); store('xm-ribbon-hidden', new Date().toDateString()); };
    rib.appendChild(x);
    document.body.insertBefore(rib, document.body.firstChild);
  }

  /* ============ 2. Lights under the header + star on the logo ============ */
  var head = document.querySelector('.site-header, .site-nav, header, nav');
  if (head) {
    if (getComputedStyle(head).position === 'static') head.style.position = 'relative';
    var lights = el('div', 'xm-lights');
    var cols = ['#e0262f', '#f2b705', '#1f9d55', '#2f7fe0', '#e86fb0'];
    var n = Math.max(10, Math.round(window.innerWidth / 48));
    for (var i = 0; i < n; i++) {
      var b = el('i'); b.style.setProperty('--c', cols[i % cols.length]); b.style.setProperty('--d', (i % 4) * 0.6 + 's');
      lights.appendChild(b);
    }
    head.appendChild(lights);
  }
  var logo = document.querySelector('.header-logo, .site-nav-logo');
  if (logo) {
    logo.classList.add('xm-star-host');
    logo.insertAdjacentHTML('beforeend', '<svg class="xm-star" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F2B705" d="M12 0l2.6 8.3L24 12l-9.4 3.7L12 24l-2.6-8.3L0 12l9.4-3.7z"/></svg>');
  }

  /* ============ 3. Gentle falling stars & snow ============ */
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) {
    var cv = el('canvas'); cv.id = 'xm-snow'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv);
    var cx = cv.getContext('2d'), W, H, dpr = Math.min(window.devicePixelRatio || 1, 2), flakes = [];
    function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size(); addEventListener('resize', size);
    var count = W < 600 ? 22 : 45;
    for (var f = 0; f < count; f++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, s: .25 + Math.random() * .6, w: Math.random() * 6.28, star: Math.random() < .3 });
    function drawStar(x, y, r) { cx.beginPath(); for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4, rr = k % 2 ? r * .45 : r * 1.8; cx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } cx.closePath(); cx.fill(); }
    (function tick() {
      if (!document.hidden) {
        cx.clearRect(0, 0, W, H);
        for (var j = 0; j < flakes.length; j++) {
          var p = flakes[j]; p.y += p.s; p.w += .01; p.x += Math.sin(p.w) * .35;
          if (p.y > H + 5) { p.y = -5; p.x = Math.random() * W; }
          if (p.star) { cx.fillStyle = 'rgba(232,170,20,.75)'; drawStar(p.x, p.y, p.r); }
          else { cx.fillStyle = 'rgba(170,190,210,.55)'; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.28); cx.fill(); }
        }
      }
      requestAnimationFrame(tick);
    })();
  }

  /* ============ 4. Christmas music player ============ */
  // Built-in music-box carols, synthesised in the browser (public-domain melodies, no downloads).
  // Notes are NAME:LENGTH in beats; "|" marks a bar. bass = one note per bar.
  var CAROLS = [
    { title: 'Silent Night', by: 'Franz Gruber, 1818', beat: .25, bass: 'C3 C3 C3 C3 G2 G2 C3 C3 F2 F2 C3 C3 F2 F2 C3 C3 G2 G2 C3 C3 C3 G2 C3',
      notes: 'G4:3 A4:1 G4:2|E4:6|G4:3 A4:1 G4:2|E4:6|D5:4 D5:2|B4:6|C5:4 C5:2|G4:6|A4:4 A4:2|C5:3 B4:1 A4:2|G4:3 A4:1 G4:2|E4:6|A4:4 A4:2|C5:3 B4:1 A4:2|G4:3 A4:1 G4:2|E4:6|D5:4 D5:2|F5:3 D5:1 B4:2|C5:6|E5:6|C5:3 G4:1 E4:2|G4:3 F4:1 D4:2|C4:12' },
    { title: 'Hark! The Herald Angels Sing', by: 'Felix Mendelssohn, 1840', beat: .42,
      notes: 'D4:1 G4:1 G4:1.5 F#4:.5 G4:1 B4:1 B4:1 A4:1 D5:1 D5:1 D5:1.5 C5:.5 B4:1 A4:1 B4:2 D4:1 G4:1 G4:1.5 F#4:.5 G4:1 B4:1 B4:1 A4:1 D5:1 A4:1 A4:1.5 F#4:.5 F#4:1 E4:1 D4:2 D5:1 D5:1 D5:1 G4:1 C5:1 B4:1 B4:1 A4:1 D5:1 D5:1 D5:1 G4:1 C5:1 B4:1 B4:1 A4:1 E5:1 E5:1 E5:1 D5:1 C5:1 B4:1 C5:2 A4:1 B4:.5 C5:.5 D5:1.5 G4:.5 G4:1 A4:1 B4:2 E5:1.5 E5:.5 E5:1 D5:1 C5:1 B4:1 C5:2 A4:1 B4:.5 C5:.5 D5:1.5 G4:.5 G4:1 A4:1 G4:3' },
    { title: 'Joy to the World', by: 'Isaac Watts / Lowell Mason, 1839', beat: .5,
      notes: 'D5:1 C#5:.75 B4:.25 A4:1.5 G4:.5 F#4:1 E4:1 D4:1.5 A4:.5 B4:1.5 B4:.5 C#5:1.5 C#5:.5 D5:3 D5:.5 D5:.5 C#5:.5 B4:.5 A4:.5 A4:.75 G4:.25 F#4:.5 D5:.5 D5:.5 C#5:.5 B4:.5 A4:.5 A4:.75 G4:.25 F#4:.5 F#4:.5 F#4:.5 F#4:.5 F#4:.5 F#4:.75 G4:.25 A4:1.5 G4:.25 F#4:.25 E4:.5 E4:.5 E4:.5 E4:.25 F#4:.25 G4:1.5 F#4:.25 E4:.25 D4:.5 D5:1 B4:.5 A4:.75 G4:.25 F#4:.5 G4:.5 F#4:1 E4:1 D4:3' },
    { title: 'We Wish You a Merry Christmas', by: 'Traditional English carol', beat: .38,
      notes: 'D4:1 G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 E4:1 E4:1 E4:1 A4:1 A4:.5 B4:.5 A4:.5 G4:.5 F#4:1 D4:1 D4:1 B4:1 B4:.5 C5:.5 B4:.5 A4:.5 G4:1 E4:1 D4:.5 D4:.5 E4:1 A4:1 F#4:1 G4:2 D4:1 G4:1 G4:1 G4:1 F#4:2 F#4:1 G4:1 F#4:1 E4:1 D4:2 A4:1 B4:1 A4:1 G4:1 D5:1 D4:1 D4:.5 D4:.5 E4:1 A4:1 F#4:1 G4:3' }
  ];

  var tracks = [{ kind: 'live', title: 'Sunny 88.7 FM — Live', sub: 'Christmas on air, live from Accra', icon: '📻' }];
  CAROLS.forEach(function (c) { tracks.push({ kind: 'box', title: c.title, sub: 'Music box · ' + c.by, icon: '🎵', carol: c }); });

  var cur = -1, playing = false, vol = parseFloat(store('xm-vol') || '0.8');
  var fileAudio = null, liveAudio = null, actx = null, master = null, boxTimer = null, boxStart = 0, boxLen = 0, progTimer = null;

  // --- Web Audio music box ---
  var SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(name) { var m = /^([A-G])(#|b)?(\d)$/.exec(name); var s = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; return 440 * Math.pow(2, (s - 69) / 12); }
  function ensureCtx() {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext; actx = new AC();
    master = actx.createGain(); master.gain.value = vol * .5;
    var delay = actx.createDelay(), fb = actx.createGain(), lp = actx.createBiquadFilter(), wet = actx.createGain();
    delay.delayTime.value = .27; fb.gain.value = .28; lp.type = 'lowpass'; lp.frequency.value = 2600; wet.gain.value = .35;
    master.connect(actx.destination); master.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(wet); wet.connect(actx.destination);
  }
  function chime(f, t, len, amp) {
    var g = actx.createGain(), o1 = actx.createOscillator(), o2 = actx.createOscillator(), o3 = actx.createOscillator(), g2 = actx.createGain(), g3 = actx.createGain();
    o1.frequency.value = f; o2.frequency.value = f * 2; o3.frequency.value = f * 4.2; o3.type = 'sine';
    g2.gain.value = .35; g3.gain.value = .08;
    o1.connect(g); o2.connect(g2); g2.connect(g); o3.connect(g3); g3.connect(g); g.connect(master);
    var end = t + Math.max(1.2, len * 1.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .006); g.gain.exponentialRampToValueAtTime(.0008, end);
    [o1, o2, o3].forEach(function (o) { o.start(t); o.stop(end + .05); });
  }
  function bassNote(f, t, len) {
    var g = actx.createGain(), o = actx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(master);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .03); g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.start(t); o.stop(t + len + .05);
  }
  function parseCarol(c) {
    var ev = [], t = 0, bars = c.notes.split('|'), bass = c.bass ? c.bass.split(' ') : [];
    bars.forEach(function (bar, bi) {
      var barStart = t;
      bar.trim().split(/\s+/).forEach(function (tok) { var p = tok.split(':'), d = parseFloat(p[1]); ev.push({ t: t, f: freq(p[0]) * 2, d: d }); t += d; });
      if (bass[bi]) ev.push({ t: barStart, f: freq(bass[bi]) * 2, d: t - barStart, bass: true });
    });
    return { ev: ev, beats: t };
  }
  function playCarol(c) {
    ensureCtx();
    var p = c._p || (c._p = parseCarol(c)), i = 0, t0 = actx.currentTime + .1;
    boxStart = t0; boxLen = p.beats * c.beat + 1.5;
    clearInterval(boxTimer);
    boxTimer = setInterval(function () {
      var horizon = actx.currentTime + .4;
      while (i < p.ev.length && t0 + p.ev[i].t * c.beat < horizon) {
        var e = p.ev[i], at = t0 + e.t * c.beat;
        if (e.bass) bassNote(e.f / 2, at, e.d * c.beat); else chime(e.f, at, e.d * c.beat, .32);
        i++;
      }
      if (i >= p.ev.length && actx.currentTime > t0 + boxLen) { clearInterval(boxTimer); next(); }
    }, 60);
  }
  function stopBox() { clearInterval(boxTimer); boxTimer = null; if (master) { var m = master; m.gain.setTargetAtTime(0, actx.currentTime, .05); master = null; setTimeout(function () { try { m.disconnect(); } catch (e) {} }, 400); actx.close && actx.close(); actx = null; } }

  // --- transport ---
  function stopAll() {
    stopBox();
    if (fileAudio) { fileAudio.pause(); }
    if (liveAudio) { liveAudio.pause(); liveAudio.src = ''; liveAudio = null; }
  }
  function silenceSiteBar() { if (typeof window.sfpPause === 'function') window.sfpPause(); }
  function play(idx) {
    if (idx < 0) idx = tracks.length - 1; if (idx >= tracks.length) idx = 1; // loop over carols, skip live on wrap
    stopAll(); silenceSiteBar(); cur = idx; var tr = tracks[idx];
    if (tr.kind === 'box') playCarol(tr.carol);
    else if (tr.kind === 'live') {
      liveAudio = new Audio(LIVE_STREAM); liveAudio.volume = vol;
      liveAudio.play().catch(function () { setNow('Tap play to listen live'); });
      liveAudio.onerror = function () { setNow('Live stream unavailable — try a carol'); setPlaying(false); };
    } else {
      if (!fileAudio) { fileAudio = new Audio(); fileAudio.preload = 'none'; fileAudio.onended = next; fileAudio.onerror = next; }
      fileAudio.src = tr.src; fileAudio.volume = vol; fileAudio.play().catch(function () {});
    }
    setPlaying(true); render(); store('xm-last', idx);
    if (window.gtag) try { gtag('event', 'xmas_player_play', { track: tr.title }); } catch (e) {}
  }
  function next() { if (cur >= 0) play(cur + 1); }
  function prev() { play(cur <= 0 ? 1 : cur - 1); }
  function toggle() {
    if (playing) { stopAll(); setPlaying(false); }
    else play(cur < 0 ? 1 : cur);
  }

  // --- UI ---
  var ICON = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6z"/></svg>',
    tree: '<svg viewBox="0 0 24 24"><path fill="#F2B705" d="M12 1l1.2 2.6L16 4l-2 1.9.5 2.8L12 7.4 9.5 8.7l.5-2.8L8 4l2.8-.4z"/><path fill="#fff" d="M12 8l4 5h-2l4 5h-5v3h-2v-3H6l4-5H8z"/></svg>'
  };
  var fab = el('button', 'xm-fab xm-pulse', ICON.tree + '<span class="xm-fab-label">Christmas Carols</span>');
  fab.setAttribute('aria-label', 'Open the Sunny Christmas music player');
  var panel = el('div', 'xm-panel');
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Sunny Christmas music player');
  panel.innerHTML =
    '<div class="xm-head"><h3>🎄 Sunny Christmas Carols</h3><p>Celebrating the birth of Jesus Christ</p><button class="xm-close" aria-label="Close">×</button></div>' +
    '<div class="xm-now"><div class="xm-art">⭐</div><div class="xm-meta"><div class="xm-title">Choose a carol</div><div class="xm-sub">or listen to Sunny 88.7 FM live</div><div class="xm-bar"><span></span></div></div></div>' +
    '<div class="xm-ctrls"><button class="xm-prev" aria-label="Previous">' + ICON.prev + '</button><button class="xm-play" aria-label="Play">' + ICON.play + '</button><button class="xm-next" aria-label="Next">' + ICON.next + '</button>' +
    '<label class="xm-vol" title="Volume">🔊<input type="range" min="0" max="1" step="0.05" aria-label="Volume"></label></div>' +
    '<div class="xm-list"></div>' +
    '<div class="xm-verse">“Glory to God in the highest, and on earth peace, good will toward men.” — Luke 2:14</div>';
  document.body.appendChild(panel); document.body.appendChild(fab);

  var $ = function (s) { return panel.querySelector(s); };
  var list = $('.xm-list'), bar = $('.xm-bar span'), volIn = $('.xm-vol input');
  volIn.value = vol;
  volIn.oninput = function () {
    vol = parseFloat(this.value); store('xm-vol', vol);
    if (master) master.gain.value = vol * .5; if (fileAudio) fileAudio.volume = vol; if (liveAudio) liveAudio.volume = vol;
  };
  fab.onclick = function () { fab.classList.remove('xm-pulse'); panel.classList.toggle('open'); };
  $('.xm-close').onclick = function () { panel.classList.remove('open'); };
  $('.xm-play').onclick = toggle; $('.xm-next').onclick = function () { play(cur < 0 ? 1 : cur + 1); }; $('.xm-prev').onclick = prev;

  function setNow(t, s) { $('.xm-title').textContent = t; if (s != null) $('.xm-sub').textContent = s; }
  function setPlaying(v) {
    playing = v; $('.xm-play').innerHTML = v ? ICON.pause : ICON.play; $('.xm-play').setAttribute('aria-label', v ? 'Pause' : 'Play');
    fab.classList.toggle('is-playing', v);
    clearInterval(progTimer);
    if (v) progTimer = setInterval(progress, 500); else bar.style.width = '0';
  }
  function progress() {
    var tr = tracks[cur]; if (!tr) return;
    if (tr.kind === 'box' && actx) bar.style.width = Math.min(100, (actx.currentTime - boxStart) / boxLen * 100) + '%';
    else if (tr.kind === 'file' && fileAudio && fileAudio.duration) bar.style.width = (fileAudio.currentTime / fileAudio.duration * 100) + '%';
    else if (tr.kind === 'live') bar.style.width = '100%';
  }
  function render() {
    var html = '', last = '';
    tracks.forEach(function (tr, i) {
      var g = tr.kind === 'live' ? 'Live radio' : tr.kind === 'file' ? 'Christmas songs' : 'Classic carols · music box';
      if (g !== last) { html += '<div class="xm-group">' + g + '</div>'; last = g; }
      html += '<button class="xm-item' + (i === cur ? ' active' : '') + '" data-i="' + i + '"><span class="xm-ic">' + (i === cur && playing ? '♪' : tr.icon) + '</span><span><b>' +
        (tr.kind === 'live' ? '<span class="xm-live-dot"></span>' : '') + esc(tr.title) + '</b><small>' + esc(tr.sub) + '</small></span></button>';
    });
    list.innerHTML = html;
    if (cur >= 0) { var t = tracks[cur]; setNow(t.title, t.sub); $('.xm-art').textContent = t.kind === 'live' ? '📻' : t.kind === 'file' ? '🎶' : '🔔'; }
  }
  function esc(s) { return String(s || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  list.onclick = function (e) { var b = e.target.closest('.xm-item'); if (b) play(+b.getAttribute('data-i')); };

  // If the visitor starts the site's own Live bar, stop the carols.
  if (typeof window.sfpToggle === 'function') {
    var origToggle = window.sfpToggle;
    window.sfpToggle = function () { if (playing) { stopAll(); setPlaying(false); render(); } return origToggle.apply(this, arguments); };
  }
  // Pause carols if the visitor starts the site's own live bar or any video on the page.
  document.addEventListener('play', function (e) { var t = e.target; if (playing && t !== fileAudio && t !== liveAudio) { stopAll(); setPlaying(false); render(); } }, true);

  // Sit above the site's bottom "Live" bar when it is showing.
  function lift() { var sb = document.getElementById('sfp-bar'); var h = sb && sb.offsetParent !== null ? sb.offsetHeight + 14 : 18; document.documentElement.style.setProperty('--xm-bottom', h + 'px'); }
  lift(); setInterval(lift, 1500);

  // Real Christmas songs uploaded through /assets/christmas/playlist.json are listed after the live stream.
  render();
  fetch(PLAYLIST_URL, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : []; }).then(function (songs) {
    if (!Array.isArray(songs) || !songs.length) return;
    var add = songs.filter(function (s) { return s && s.src; }).map(function (s) { return { kind: 'file', title: s.title || 'Christmas song', sub: s.artist || 'Sunny 88.7 FM', src: s.src, icon: '🎶' }; });
    var curTrack = tracks[cur];
    tracks.splice.apply(tracks, [1, 0].concat(add));
    if (curTrack) cur = tracks.indexOf(curTrack);
    render();
  }).catch(function () {});
})();

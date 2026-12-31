// Start Right Conference 2027 pop-up. Added to pages by injectStartRightPopup() in build.js.
// Shows once a day per visitor, shortly after the page opens, and stops by itself on 30 Jan 2027 (event day, 9am).
(function(){
  var END = Date.UTC(2027, 0, 30, 9), KEY = 'sn-start-right-popup', DAY = 864e5;
  if (Date.now() >= END || !window.HTMLDialogElement) return;
  try {
    if (Date.now() - Number(localStorage.getItem(KEY) || 0) < DAY) return;
  } catch (e) {}
  function track(name){ if (window.gtag) window.gtag('event', name, { page: location.pathname }); }

  function open(){
    var css = document.createElement('style');
    css.textContent =
      '.srp{border:0;padding:0;margin:auto;width:min(760px,calc(100vw - 32px));max-width:none;max-height:calc(100dvh - 32px);overflow:auto;border-radius:18px;background:#FFFDF7;color:#1E2A23;font:400 16px/1.5 Figtree,"Segoe UI",system-ui,Arial,sans-serif;box-shadow:0 30px 80px -20px rgba(15,61,43,.5)}' +
      '.srp::backdrop{background:rgba(15,61,43,.5)}' +
      '.srp *{box-sizing:border-box}' +
      '.srp-in{position:relative;display:grid;grid-template-columns:300px 1fr}' +
      '.srp img{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 30%;margin:0;border-radius:0}' +
      '.srp-t{padding:34px 32px 28px;align-self:center}' +
      '.srp .k{margin:0 40px 8px 0;font-size:14px;font-weight:600;color:#8A5F03}' +
      '.srp h2{margin:0 0 10px;font:800 32px/1.08 "Bodoni Moda",Didot,Georgia,serif;color:#0F3D2B;text-align:left}' +
      '.srp p{margin:0 0 14px;color:#3F4C44}' +
      '.srp .w{font-weight:600;color:#1E2A23}' +
      '.srp dl{display:flex;gap:28px;margin:0 0 6px;padding:14px 0 0;border-top:1px solid #E8DFC8}' +
      '.srp dt{font-size:14px;color:#5D6A62}.srp dd{margin:0;font-size:22px;font-weight:700;color:#0F3D2B}' +
      '.srp .n{font-size:14px;color:#5D6A62;margin-bottom:18px}' +
      '.srp .go{display:block;text-align:center;background:#0F3D2B;color:#fff;font-weight:600;font-size:17px;padding:14px 22px;border-radius:999px;text-decoration:none}' +
      '.srp .go:hover{background:#185C40}' +
      '.srp .no{display:block;width:100%;margin-top:6px;padding:11px;border:0;background:none;color:#3F4C44;font:500 15px inherit;font-family:inherit;cursor:pointer}' +
      '.srp .x{position:absolute;top:10px;right:10px;z-index:1;width:44px;height:44px;border:0;border-radius:50%;background:#F5EFE0;color:#0F3D2B;font:400 26px/1 Arial,sans-serif;cursor:pointer}' +
      '.srp :focus-visible{outline:3px solid #E3A008;outline-offset:2px}' +
      '@media(max-width:640px){.srp{width:min(400px,calc(100vw - 32px))}.srp-in{grid-template-columns:1fr}.srp img{height:190px;object-position:50% 24%}.srp-t{padding:20px 22px 14px}.srp h2{font-size:27px}.srp .k{margin-right:0}}' +
      '@media(max-width:640px) and (max-height:660px){.srp img{display:none}.srp .k{margin-right:44px}}';
    document.head.appendChild(css);

    var d = document.createElement('dialog');
    d.className = 'srp';
    d.setAttribute('aria-labelledby', 'srp-h');
    d.innerHTML = '<div class="srp-in"><button class="x" type="button" aria-label="Close">&times;</button>' +
      '<img src="/assets/start-right/popup-flyer.jpg" width="640" height="896" alt="">' +
      '<div class="srp-t"><p class="k">Sunny 88.7 FM &amp; Sunny TV present</p>' +
      '<h2 id="srp-h">Start Right Conference 2027</h2>' +
      '<p class="w">Saturday 30 January 2027, 9:00am, Accra</p>' +
      '<p>Start the new year right with the whole family. Children have their own Junior Edition.</p>' +
      '<dl><div><dt>Adult</dt><dd>GH\u20b5850</dd></div><div><dt>Junior</dt><dd>GH\u20b5400</dd></div></dl>' +
      '<p class="n">Covers all sessions and the lunch buffet.</p>' +
      '<a class="go" href="/start-right/#register">Register now</a>' +
      '<button class="no" type="button">Not now</button></div></div>';
    document.body.appendChild(d);
    var root = document.documentElement, was = root.style.overflow;
    function close(){ d.close(); }
    d.querySelector('.x').onclick = d.querySelector('.no').onclick = close;
    d.onclick = function(e){ if (e.target === d) close(); };
    d.addEventListener('close', function(){ root.style.overflow = was; d.remove(); });
    d.querySelector('.go').onclick = function(){ track('start_right_popup_click'); };
    d.showModal();
    root.style.overflow = 'hidden';
    try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
    track('start_right_popup_view');
  }
  function start(){ setTimeout(open, 1500); }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();

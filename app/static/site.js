/* SalonAutoZone shared page chrome: header, phone tab bar and footer.
   Usage: <link rel="stylesheet" href="/static/ui.css"> and
          <div id="site-header"></div> ... <script src="/static/site.js" defer></script>
   Add data-footer="off" on <body> to skip the footer, data-tabbar="off" to skip the tab bar. */
(function () {
  'use strict';

  // Smaller, mobile-friendly photos: ask Cloudinary for a resized, compressed copy
  // (auto WebP/AVIF where the phone supports it). Other URLs are returned unchanged.
  window.SAZImg = function (url, width) {
    url = String(url || '');
    if (url.indexOf('res.cloudinary.com') === -1 || url.indexOf('/image/upload/') === -1) return url;
    return url.replace('/image/upload/', '/image/upload/f_auto,q_auto,c_limit,w_' + (width || 600) + '/');
  };

  // Listing photos load only when they're about to scroll into view, so a long
  // list doesn't spend the buyer's data on photos they never see.
  // Usage: <div class="ph" data-bg="https://..."></div>
  (function () {
    function show(el) {
      var u = el.getAttribute('data-bg');
      el.removeAttribute('data-bg');
      if (u) el.style.backgroundImage = 'url("' + u.replace(/["\\\n\r]/g, encodeURIComponent) + '")';
    }
    var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); show(e.target); } });
    }, { rootMargin: '400px 0px' }) : null;
    function scan(root) {
      if (!root.querySelectorAll) return;
      if (root.hasAttribute && root.hasAttribute('data-bg')) { io ? io.observe(root) : show(root); }
      root.querySelectorAll('[data-bg]').forEach(function (el) { io ? io.observe(el) : show(el); });
    }
    window.SAZLazy = scan;
    function start() {
      scan(document.body);
      new MutationObserver(function (list) {
        list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
      }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  })();

  // If the server says it's in maintenance (503), show one banner explaining why things are empty.
  (function () {
    if (!window.fetch) return;
    var real = window.fetch, shown = false;
    function banner() {
      if (shown || !document.body) return;
      shown = true;
      var b = document.createElement('div');
      b.setAttribute('role', 'status');
      b.style.cssText = 'position:sticky;top:0;z-index:200;background:#8a5a00;color:#fff;padding:10px 16px;text-align:center;font-weight:700;font-size:15px';
      b.textContent = 'SalonAutoZone is down for a short maintenance. Please try again in a little while.';
      document.body.insertBefore(b, document.body.firstChild);
    }
    window.fetch = function () {
      return real.apply(this, arguments).then(function (r) {
        if (r.status === 503 && r.headers.get('Retry-After')) banner();
        return r;
      });
    };
  })();

  // Every password box gets an eye button to show or hide what's typed.
  (function () {
    var EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    var EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
    function add(input) {
      if (input.dataset.pwReveal || input.type !== 'password') return;
      input.dataset.pwReveal = '1';
      var wrap = document.createElement('span');
      wrap.className = 'pw-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pw-eye';
      b.setAttribute('aria-label', 'Show password');
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = EYE;
      b.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.innerHTML = show ? EYE_OFF : EYE;
        b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        b.setAttribute('aria-pressed', String(show));
        input.focus();
      });
      // Hide it again before the form is sent, so the browser saves it as a password.
      if (input.form) input.form.addEventListener('submit', function () {
        if (input.type === 'text') { input.type = 'password'; b.innerHTML = EYE; b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Show password'); }
      });
      wrap.appendChild(b);
    }
    function scan(root) {
      if (!root || !root.querySelectorAll) return;
      if (root.matches && root.matches('input[type=password]')) add(root);
      root.querySelectorAll('input[type=password]').forEach(add);
    }
    function start() {
      scan(document.body);
      new MutationObserver(function (list) {
        list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
      }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  })();

  var ICONS = {
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    part: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
    car: '<path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><path d="M5 12h14"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
    vin: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9v6m3-6v6m3-6v6m4-6v6"/>',
    cart: '<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    garage: '<path d="M3 21V9l9-6 9 6v12"/><path d="M7 21v-7h10v7"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }
  function token() {
    try { return localStorage.getItem('token') || localStorage.getItem('access_token') || ''; } catch (e) { return ''; }
  }
  function cartCount() {
    try {
      return (JSON.parse(localStorage.getItem('saz_cart') || '[]') || []).reduce(function (s, i) { return s + (Number(i.qty) || 0); }, 0);
    } catch (e) { return 0; }
  }

  var path = location.pathname;
  var params = new URLSearchParams(location.search);
  var onHome = path === '/' || path === '/marketplace';
  var section = onHome ? (params.get('tab') === 'cars' ? 'cars' : 'parts')
    : /^\/vehicle\//.test(path) ? 'cars'
    : /^\/(part|catalog)\//.test(path) ? 'parts'
    : /^\/vin/.test(path) ? 'vin'
    : /^\/(garage)/.test(path) ? 'garage'
    : /^\/(cart|checkout)/.test(path) ? 'cart'
    : /^\/(my-account|login|dashboard|my-subscription|orders)/.test(path) ? 'account'
    : /^\/(sell|become-a-seller)/.test(path) ? 'sell' : '';
  function cur(name) { return section === name ? ' aria-current="page"' : ''; }

  var loggedIn = !!token();
  var accountHref = loggedIn ? '/my-account' : '/login';
  var count = cartCount();

  function ensureFont() {
    if (!document.querySelector('link[href*="/static/chrome.css"]')) {
      var c = document.createElement('link');
      c.rel = 'stylesheet'; c.href = '/static/chrome.css?v=6';
      document.head.appendChild(c);
    }
    if (document.querySelector('link[data-saz-font]')) return;
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&display=swap';
    l.setAttribute('data-saz-font', '');
    document.head.appendChild(l);
  }

  function header() {
    return '<header class="saz-header"><div class="saz-wrap">' +
      '<a class="saz-logo" href="/"><img src="/static/logo-80.webp" alt="" width="40" height="40"><b>Salon<span>AutoZone</span></b></a>' +
      '<nav class="saz-nav" aria-label="Main">' +
        '<a href="/?tab=parts"' + cur('parts') + '>Parts</a>' +
        '<a href="/?tab=cars"' + cur('cars') + '>Cars</a>' +
        '<a href="/vin-tool"' + cur('vin') + '>VIN check</a>' +
        '<a href="/garage"' + cur('garage') + '>My garage</a>' +
      '</nav>' +
      '<div class="saz-actions">' +
        '<a class="saz-sell-btn" href="/sell" data-saz-sell>' + icon('plus') + 'Sell</a>' +
        '<a class="saz-icon" href="/cart" aria-label="Cart' + (count ? ', ' + count + ' items' : '') + '">' + icon('cart') +
          '<span class="saz-count" id="saz-cart-count"' + (count ? '' : ' hidden') + '>' + count + '</span></a>' +
        (loggedIn ? '<a class="saz-icon" href="/alerts" aria-label="Alerts" id="saz-bell">' + icon('bell') +
          '<span class="saz-count" id="saz-alert-count" hidden></span></a>' : '') +
        '<a class="saz-icon" href="' + accountHref + '" aria-label="' + (loggedIn ? 'My account' : 'Sign in') + '">' + icon('user') + '</a>' +
      '</div>' +
    '</div></header>';
  }

  function tabbar() {
    return '<nav class="saz-tabbar" aria-label="Quick links">' +
      '<a href="/?tab=parts"' + cur('parts') + '>' + icon('part') + 'Parts</a>' +
      '<a href="/?tab=cars"' + cur('cars') + '>' + icon('car') + 'Cars</a>' +
      '<a class="sell" href="/sell" data-saz-sell' + cur('sell') + '><span class="plus">' + icon('plus') + '</span>Sell</a>' +
      '<a href="/vin-tool"' + cur('vin') + '>' + icon('vin') + 'VIN</a>' +
      '<a href="' + accountHref + '"' + cur('account') + '>' + icon('user') + (loggedIn ? 'Account' : 'Sign in') + '</a>' +
    '</nav>';
  }

  function footer() {
    return '<footer class="saz-footer"><div class="saz-wrap">' +
      '<div><h4>SalonAutoZone</h4><p>Car parts and cars from sellers across Freetown, Bo, Kenema, Makeni and beyond.</p></div>' +
      '<div><h4>Buy</h4><a href="/?tab=parts">Parts</a><a href="/?tab=cars">Cars</a><a href="/businesses">Verified sellers</a><a href="/vin-tool">VIN check</a></div>' +
      '<div><h4>Sell</h4><a href="/sell">List a part or car</a><a href="/become-a-seller">Register a business</a><a href="/plans">Seller plans</a></div>' +
      '<div><h4>Account</h4><a href="' + accountHref + '">' + (loggedIn ? 'My account' : 'Sign in') + '</a><a href="/orders">My orders</a><a href="/track">Track an order</a><a href="/garage">My garage</a><a href="/drive">Deliver with us</a><a href="/app">Get the app</a></div>' +
    '</div></footer>';
  }

  function mount() {
    ensureFont();
    var body = document.body;
    var slot = document.getElementById('site-header');
    if (slot) slot.outerHTML = header();
    else body.insertAdjacentHTML('afterbegin', header());
    if (body.getAttribute('data-footer') !== 'off') {
      body.insertAdjacentHTML('beforeend', footer());
    }
    if (body.getAttribute('data-tabbar') !== 'off') {
      body.insertAdjacentHTML('beforeend', tabbar());
      body.classList.add('has-tabbar');
    }
  }

  // "Sell" asks what you're selling: parts are listed from the home page, cars on /sell.
  function sellSheet() {
    var el = document.getElementById('saz-sell-sheet');
    if (!el) {
      document.body.insertAdjacentHTML('beforeend',
        '<div class="saz-sheet" id="saz-sell-sheet" role="dialog" aria-modal="true" aria-labelledby="saz-sell-title"><div class="saz-sheet-panel">' +
        '<button class="saz-sheet-x" type="button" aria-label="Close" data-saz-close>&times;</button>' +
        '<h2 id="saz-sell-title">What are you selling?</h2>' +
        '<a class="saz-sheet-opt" href="/sell?type=part">' + icon('part') + 'A part or accessory</a>' +
        '<a class="saz-sheet-opt" href="/sell?type=car">' + icon('car') + 'A car, truck or bike</a>' +
        '</div></div>');
      el = document.getElementById('saz-sell-sheet');
      el.addEventListener('click', function (e) {
        if (e.target === el || e.target.closest('[data-saz-close]')) el.classList.remove('open');
      });
    }
    el.classList.add('open');
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-saz-sell]');
    if (t) { e.preventDefault(); sellSheet(); }
  });
  document.addEventListener('keydown', function (e) {
    var el = document.getElementById('saz-sell-sheet');
    if (e.key === 'Escape' && el) el.classList.remove('open');
  });

  document.addEventListener('saz-cart-change', function () {
    var el = document.getElementById('saz-cart-count');
    if (!el) return;
    var n = cartCount();
    el.textContent = n;
    el.hidden = !n;
  });

  // Unread alerts badge on the bell. Checks once a minute while the page is open.
  function refreshAlerts() {
    if (!loggedIn || !window.fetch) return;
    fetch('/api/alerts/unread', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var el = document.getElementById('saz-alert-count');
        if (!el || !d) return;
        el.textContent = d.unread > 9 ? '9+' : d.unread;
        el.hidden = !d.unread;
        var bell = document.getElementById('saz-bell');
        if (bell) bell.setAttribute('aria-label', d.unread ? 'Alerts, ' + d.unread + ' new' : 'Alerts');
      }).catch(function () {});
  }
  window.SAZAlerts = { refresh: refreshAlerts };

  // ---- Install as an app (Android: Chrome's install prompt; iPhone: Share > Add to Home Screen) ----
  var installEvent = null;
  function isStandalone() {
    try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; }
  }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function dismissedRecently() { var t = Number(store('saz_app_dismissed') || 0); return t && Date.now() - t < 14 * 864e5; }
  function hideBanner() { var b = document.getElementById('saz-app-banner'); if (b) b.remove(); }
  function showBanner(ios) {
    if (document.getElementById('saz-app-banner') || isStandalone() || dismissedRecently()) return;
    if (/^\/(admin|app|checkout|pay|offline)/.test(location.pathname)) return;
    if (window.matchMedia && !window.matchMedia('(max-width: 899px)').matches) return;
    var b = document.createElement('div');
    b.id = 'saz-app-banner'; b.className = 'saz-app-banner'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Get the app');
    b.innerHTML = '<img src="/static/icon-192.png" alt="" width="40" height="40">' +
      '<div class="t"><b>Get the SalonAutoZone app</b><span>' + (ios ? 'Tap Share, then “Add to Home Screen”.' : 'Quick to open, alerts for your orders.') + '</span></div>' +
      (ios ? '<a class="go" href="/app">How</a>' : '<button type="button" class="go">Install</button>') +
      '<button type="button" class="x" aria-label="Not now">×</button>';
    document.body.appendChild(b);
    b.querySelector('.x').addEventListener('click', function () { store('saz_app_dismissed', String(Date.now())); hideBanner(); });
    var go = b.querySelector('button.go');
    if (go) go.addEventListener('click', function () { promptInstall(); });
  }
  function promptInstall() {
    if (!installEvent) { location.href = '/app'; return Promise.resolve(false); }
    var ev = installEvent; installEvent = null;
    ev.prompt();
    return ev.userChoice.then(function (c) {
      hideBanner();
      if (c && c.outcome === 'accepted') { store('saz_app_installed', '1'); return true; }
      store('saz_app_dismissed', String(Date.now())); return false;
    }).catch(function () { return false; });
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); installEvent = e;
    document.dispatchEvent(new Event('saz-can-install'));
    // Ask on the second page someone opens, not the first
    var seen = Number(store('saz_pages') || 0);
    if (seen >= 1) showBanner(false);
  });
  window.addEventListener('appinstalled', function () { store('saz_app_installed', '1'); hideBanner(); });
  window.SAZInstall = {
    canPrompt: function () { return !!installEvent; }, prompt: promptInstall,
    standalone: isStandalone, ios: isIOS
  };
  function startInstall() {
    store('saz_pages', String(Number(store('saz_pages') || 0) + 1));
    if (isIOS() && !isStandalone() && Number(store('saz_pages')) >= 2 && /safari/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent)) showBanner(true);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    }
  }

  // ---- Our own visit counting (no outside trackers). A random id stays in this browser. ----
  function visitorId() {
    try {
      var v = localStorage.getItem('saz_vid');
      if (!v) { v = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('saz_vid', v); }
      return v;
    } catch (e) { return null; }
  }
  function hit(kind, detail) {
    try {
      var body = JSON.stringify({ kind: kind, path: location.pathname, ref: document.referrer || null, visitor: visitorId(),
        detail: detail || null, signed_in: loggedIn });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/analytics/hit', new Blob([body], { type: 'application/json' }));
      else fetch('/api/analytics/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
    } catch (e) {}
  }
  window.SAZTrack = { hit: hit, headers: function () { return { 'X-SAZ-Page': '1', 'X-SAZ-Visitor': visitorId() || '' }; } };
  if (!/^\/admin/.test(location.pathname)) hit('view');
  // WhatsApp and call taps, so shops can see how many people contacted them
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\/\d/.test(h)) hit('contact', 'whatsapp');
    else if (/^tel:/.test(h)) hit('contact', 'call');
  }, true);
  function startAlerts() {
    refreshAlerts();
    setInterval(function () { if (!document.hidden) refreshAlerts(); }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(); startAlerts(); startInstall(); });
  else { mount(); startAlerts(); startInstall(); }
})();

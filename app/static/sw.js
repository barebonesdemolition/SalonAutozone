/* SalonAutoZone alerts: shows a pop-up when the site sends one, even if the site is closed. */
var CACHE = 'saz-offline-v1';
var OFFLINE = '/offline';

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll([OFFLINE, '/static/icon-192.png']); }).catch(function () {}));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('saz-offline-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Pages always come fresh from the site. Only when the phone has no connection do we
// show a friendly "you're offline" page instead of the browser's error.
self.addEventListener('fetch', function (e) {
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).catch(function () {
    return caches.match(OFFLINE).then(function (r) { return r || Response.error(); });
  }));
});

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'SalonAutoZone', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'SalonAutoZone', {
    body: d.body || '',
    icon: '/static/icon-192.png',
    badge: '/static/icon-64.png',
    data: { url: d.url || '/alerts' },
    tag: d.tag || undefined
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/alerts';
  if (url.charAt(0) !== '/') url = '/alerts';  // only ever open our own pages
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if ('focus' in list[i]) { list[i].navigate(url); return list[i].focus(); }
    }
    return self.clients.openWindow(url);
  }));
});

/* 인터넷이 될 때는 늘 새것을 받고, 안 될 때만 지난번에 받아 둔 화면을 연다. 내역은 여기에 두지 않는다. */
var C = 'survival-web-26', SHELL = ["./", "style.css?26", "config.js?26", "parser.js?26", "shots.js?26", "files.js?26", "sync.js?26", "app.js?26", "web.js?26", "manifest.webmanifest", "icon-180.png"];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('survival-web-') === 0 && k !== C; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(function () { return caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' }).then(function (r) { return r || caches.match('./'); }); }));
});

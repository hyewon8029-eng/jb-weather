/* 전북 날씨 서비스 워커 — 앱 셸 오프라인 캐시 + API network-first + 타일 캐시 */
'use strict';

var VERSION = 'jbw-v1.0.0';
var SHELL_CACHE = VERSION + '-shell';
var API_CACHE = VERSION + '-api';
var TILE_CACHE = VERSION + '-tiles';
var TILE_MAX = 260;

var SHELL = [
  './',
  './index.html',
  './styles.css',
  './radar.js',
  './app.js',
  './manifest.webmanifest',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.svg',
  './icons/favicon-32.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) { return cache.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf('jbw-') === 0 && k.indexOf(VERSION) !== 0) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
    promise.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
      function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
  });
}

async function networkFirst(req, cacheName, fallbackUrl, stampCache) {
  var cache = await caches.open(cacheName);
  try {
    var res = await withTimeout(fetch(req), 9000);
    if (res && res.ok) {
      if (stampCache) {
        // 응답을 받은 시각을 헤더에 남겨, 오프라인에서 캐시로 답할 때 앱이 '오래된 자료'임을 알 수 있게 한다.
        var body = await res.clone().arrayBuffer();
        var headers = new Headers(res.headers);
        headers.set('X-JBW-Fetched-At', String(Date.now()));
        var stamped = new Response(body, { status: res.status, statusText: res.statusText, headers: headers });
        cache.put(req, stamped.clone());
        return stamped;
      }
      cache.put(req, res.clone());
      return res;
    }
    return res;
  } catch (err) {
    var cached = await cache.match(req);
    if (cached) return cached;
    if (fallbackUrl) {
      var fb = await cache.match(fallbackUrl);
      if (fb) return fb;
    }
    return new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

async function staleWhileRevalidate(req, cacheName) {
  var cache = await caches.open(cacheName);
  var cached = await cache.match(req, { ignoreSearch: true });
  var fresh = fetch(req).then(function (res) {
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  }).catch(function () { return null; });
  if (cached) return cached;
  var res2 = await fresh;
  return res2 || new Response('', { status: 503 });
}

async function tileCacheFirst(req, cacheName, maxEntries) {
  var cache = await caches.open(cacheName);
  var cached = await cache.match(req);
  if (cached) return cached;
  try {
    var res = await fetch(req);
    if (res && res.ok) {
      await cache.put(req, res.clone());
      var keys = await cache.keys();
      if (keys.length > maxEntries) {
        var extra = keys.length - maxEntries;
        for (var i = 0; i < extra; i++) await cache.delete(keys[i]);
      }
    }
    return res;
  } catch (err) {
    return new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      event.respondWith(networkFirst(req, SHELL_CACHE, './index.html'));
    } else {
      event.respondWith(staleWhileRevalidate(req, SHELL_CACHE));
    }
    return;
  }

  if (url.hostname === 'api.open-meteo.com' || url.hostname === 'air-quality-api.open-meteo.com' || url.hostname === 'api.rainviewer.com') {
    event.respondWith(networkFirst(req, API_CACHE, null, true));
    return;
  }

  if (url.hostname === 'tilecache.rainviewer.com' || url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(tileCacheFirst(req, TILE_CACHE, TILE_MAX));
    return;
  }
});

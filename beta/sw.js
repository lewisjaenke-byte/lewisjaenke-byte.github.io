// Bump VERSION whenever the game changes so phones pick up the new build.
const VERSION = 'hoarderbeta-v1.26';
const CORE = ['./', './index.html', './three.module.min.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './creepster.woff2', './logo.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
// Only clear our own old caches: the live game and the /beta/ copy share one origin.
const FAMILY = VERSION.replace(/v[\d.]+$/, '');
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k.startsWith(FAMILY) && !(FAMILY === 'hoarder-' && k.startsWith('hoarderbeta-'))).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first so updates arrive straight away; fall back to the cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  // Skip the browser's HTTP cache for our own files so a new version shows up straight away.
  const go = e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : same ? fetch(e.request, { cache: 'no-cache' }) : fetch(e.request);
  e.respondWith(go.then(r => { const copy = r.clone(); if (r.ok || r.type === 'opaque') caches.open(VERSION).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match('./index.html'))));
});

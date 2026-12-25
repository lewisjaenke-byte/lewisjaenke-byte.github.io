// Bump VERSION whenever the game changes so phones pick up the new build.
const VERSION = 'horderplaybeta-v2.39';
// v2.28 hordergame.com shows the home page at the root and the game at /play/. A worker left at the root by an early visit retires itself
// (clears its caches and unregisters) so it never serves the game over the home page. The github.io root keeps working as before.
const RETIRE = /(^|\.)hordergame\.com$|\.pages\.dev$/.test(location.hostname) && new URL(self.registration.scope).pathname === '/';
if (RETIRE) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^hoarder(beta)?-/.test(k)).map(k => caches.delete(k)))).then(() => self.registration.unregister()).then(() => self.clients.matchAll()).then(cs => cs.forEach(c => { try { c.navigate(c.url); } catch (x) { } }))); });
} else {
const CORE = ['./', './index.html', './three.module.min.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './creepster.woff2', './lilitaone.woff2', './nunito700.woff2', './nunito800.woff2', './logo.png'];
// v2.39 language files (lang/<code>.json, see tools/i18n). Cached for offline play, but a missing one never stops the install: the game falls back to English.
const LANG_FILES = ['./lang/es.json', './lang/fr.json', './lang/pt.json', './lang/de.json', './lang/id.json', './lang/ko.json', './lang/ja.json', './lang/it.json', './lang/ru.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))).then(() => Promise.all(LANG_FILES.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => { }))))).then(() => self.skipWaiting())); });
// Only clear our own old caches: the live game and the /beta/ copy share one origin.
const FAMILY = VERSION.replace(/v[\d.]+$/, '');
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k.startsWith(FAMILY) && !(FAMILY === 'hoarder-' && k.startsWith('hoarderbeta-'))).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Network first so updates arrive straight away; fall back to the cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  // Only our own files and the co-op library script are cached; everything else (co-op signalling etc.) goes straight to the network.
  if (!same && !/(^|\.)cdn\.jsdelivr\.net$/.test(new URL(e.request.url).hostname)) return;
  // Skip the browser's HTTP cache for our own files so a new version shows up straight away.
  const go = e.request.mode === 'navigate' ? fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : same ? fetch(e.request, { cache: 'no-cache' }) : fetch(e.request);
  // Only trust a real answer: not an error page, not a redirect, and for the game page itself, the game (a hotel or airport Wi-Fi login page is never stored).
  const isGame = e.request.mode === 'navigate' && /\/(index\.html)?$/.test(new URL(e.request.url).pathname);
  const net = go.then(async r => { let good = (r.ok && !r.redirected) || r.type === 'opaque';
    if (good && isGame) { try { good = (await r.clone().text()).includes('<title>Horder'); } catch (x) { good = false; } }
    if (good) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return { r, good }; });
  const cached = () => caches.match(e.request, { ignoreSearch: true }).then(m => m || (e.request.mode === 'navigate' ? caches.match('./index.html') : m));
  // Weak signal: if the network hasn't answered in a few seconds and we have a cached copy, use it (the fresh copy still lands in the cache for next time).
  e.respondWith(new Promise(res => { let done = false; const fin = r => { if (!done && r) { done = true; res(r); } };
    const t = setTimeout(() => cached().then(fin), same ? 3500 : 2500);
    net.then(({ r, good }) => { clearTimeout(t); if (good) fin(r); else cached().then(m => fin(m || r)); }, () => { clearTimeout(t); cached().then(m => { if (m) fin(m); else if (!done) { done = true; res(Response.error()); } }); }); }));
});
}

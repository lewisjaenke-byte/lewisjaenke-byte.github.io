// Bump VERSION whenever the game changes so phones pick up the new build.
const VERSION = 'horderplaybeta-v2.40';
// v2.28 hordergame.com shows the home page at the root and the game at /play/. A worker left at the root by an early visit retires itself
// (clears its caches and unregisters) so it never serves the game over the home page. The github.io root keeps working as before.
const RETIRE = /(^|\.)hordergame\.com$|\.pages\.dev$/.test(location.hostname) && new URL(self.registration.scope).pathname === '/';
if (RETIRE) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^hoarder(beta)?-/.test(k)).map(k => caches.delete(k)))).then(() => self.registration.unregister()).then(() => self.clients.matchAll()).then(cs => cs.forEach(c => { try { c.navigate(c.url); } catch (x) { } }))); });
} else {
// v2.40 first boot on a slow phone: the page registers this worker only once the menu is up, and the install no longer downloads everything a second time:
// - files are re-checked with the server ('no-cache': a short "not changed" answer when the browser already has the file) instead of always downloaded again ('reload');
// - the game page is fetched once and stored under both of its names (it was downloaded twice);
// - the maskable icon is the same picture as icon-512.png, and the manifest now points at that one file;
// - only the languages this phone has used are kept (the page names its language after the first install); any other language is cached the first time it is chosen.
const CORE = ['./three.module.min.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './creepster.woff2', './lilitaone.woff2', './nunito700.woff2', './nunito800.woff2', './logo.png'];
// language files (lang/<code>.json, see tools/i18n). A missing one never stops the install: the game falls back to English.
const LANG_FILES = ['./lang/es.json', './lang/fr.json', './lang/pt.json', './lang/de.json', './lang/id.json', './lang/ko.json', './lang/ja.json', './lang/it.json', './lang/ru.json', './lang/zh.json', './lang/vi.json', './lang/tr.json', './lang/pl.json', './lang/th.json'];
// extra font files a language needs (Polish letters). Cached with that language, never for anyone else.
const LANG_FONTS = { pl: ['./nunito700-ext.woff2', './nunito800-ext.woff2'] };
const get = u => fetch(new Request(u, { cache: 'no-cache' })).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r; });
const plain = async r => r.redirected ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers }) : r; /* a redirected answer cannot be served to a page load */
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(async c => {
  const page = await plain(await get('./')); await c.put('./', page.clone()); await c.put('./index.html', page);
  await Promise.all(CORE.map(u => get(u).then(r => c.put(u, r))));
  await Promise.all(LANG_FILES.concat(...Object.values(LANG_FONTS)).map(async u => { const old = await caches.match(u); if (!old) return; try { await c.put(u, await get(u)); } catch (x) { try { await c.put(u, old); } catch (y) { } } })); /* languages used on this phone move to the new version's cache (fresh if the network has them) */
}).then(() => self.skipWaiting())); });
self.addEventListener('message', e => { const d = e.data, u = d && d.t === 'lang' && typeof d.c === 'string' ? './lang/' + d.c + '.json' : ''; if (!u || !LANG_FILES.includes(u)) return;
  e.waitUntil(caches.open(VERSION).then(c => Promise.all([u].concat(LANG_FONTS[d.c] || []).map(f => c.match(f).then(m => m || get(f).then(r => c.put(f, r)).catch(() => { }))))).catch(() => { })); });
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

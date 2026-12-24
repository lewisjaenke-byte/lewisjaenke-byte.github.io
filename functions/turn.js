// Cloudflare Pages Function: hordergame.com/turn hands the game short-lived co-op relay (TURN) logins.
// The Metered secret key lives only in Cloudflare (Pages project "hordergame" > Settings > Variables and secrets,
// name METERED_SECRET, type Secret). It is never sent to players.
// Metered needs up to 2 minutes to spread a new login across its servers, so one login is made ahead of time,
// handed out for 4 hours, and kept valid for 24 hours (so a game started late in that window still works).
const APP = 'horder.metered.live';
const LIFE = 24 * 3600, SHARE = 4 * 3600, WARM = 150;
const ORIGINS = /^https:\/\/(hordergame\.com|[a-z0-9-]+\.hordergame\.pages\.dev|lewisjaenke-byte\.github\.io)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const URLS = ['turn:standard.relay.metered.ca:80', 'turn:standard.relay.metered.ca:80?transport=tcp', 'turn:standard.relay.metered.ca:443', 'turns:standard.relay.metered.ca:443?transport=tcp'];
const KEY = 'https://turn-cache.hordergame.com/v1';

function cors(origin) {
  const h = { 'content-type': 'application/json', 'cache-control': 'no-store', 'vary': 'Origin' };
  if (origin && ORIGINS.test(origin)) h['access-control-allow-origin'] = origin;
  return h;
}

async function make(env) {
  const r = await fetch('https://' + APP + '/api/v1/turn/credential?secretKey=' + encodeURIComponent(env.METERED_SECRET), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expiryInSeconds: LIFE, label: 'horder-auto' }),
  });
  if (!r.ok) { let m = ''; try { m = String((await r.json()).message || '').slice(0, 120); } catch (e) { } throw new Error('metered ' + r.status + (m ? ': ' + m : '')); }
  const j = await r.json();
  if (!j || !j.username || !j.password) throw new Error('metered reply');
  return { u: String(j.username), p: String(j.password), t: Date.now() };
}

// Free-plan route (Metered refuses to create logins on the free plan): METERED_TURN_KEY is the API key of one
// login made by hand in the Metered dashboard ("Show API Key" next to it); Metered returns that login's servers.
async function byKey(env, origin) {
  const cache = caches.default, K = KEY + '/key';
  try { const c = await cache.match(K); if (c) return new Response(await c.text(), { headers: cors(origin) }); } catch (e) { }
  let why = '';
  try {
    const r = await fetch('https://' + APP + '/api/v1/turn/credentials?apiKey=' + encodeURIComponent(env.METERED_TURN_KEY));
    if (r.ok) { const ice = await r.json(); if (Array.isArray(ice) && ice.length) {
      const body = JSON.stringify({ iceServers: ice.filter(x => x && typeof x.urls === 'string').slice(0, 8), ttl: 3600 });
      try { await cache.put(K, new Response(body, { headers: { 'cache-control': 'max-age=3600' } })); } catch (e) { }
      return new Response(body, { headers: cors(origin) }); } why = 'empty'; }
    else why = 'metered ' + r.status;
  } catch (e) { why = String(e.message || e); }
  return new Response(JSON.stringify({ err: 'relay unavailable', why }), { status: 503, headers: cors(origin) });
}

export async function onRequest({ request, env, waitUntil }) {
  const origin = request.headers.get('origin') || '';
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors(origin), 'access-control-allow-methods': 'GET', 'access-control-max-age': '86400' } });
  if (request.method !== 'GET') return new Response('{}', { status: 405, headers: cors(origin) });
  if (origin && !ORIGINS.test(origin)) return new Response('{}', { status: 403, headers: cors(origin) });
  if (env.METERED_TURN_KEY) return byKey(env, origin);
  if (!env.METERED_SECRET) return new Response('{"err":"not set up"}', { status: 503, headers: cors(origin) });
  const cache = caches.default, now = Date.now();
  let cur = null, next = null;
  try { const c = await cache.match(KEY); if (c) ({ cur, next } = await c.json()); } catch (e) { }
  const age = c => (now - c.t) / 1000;
  // the waiting login becomes the current one once it has had time to spread
  if (next && age(next) > WARM) { cur = next; next = null; }
  let changed = false, why = '';
  if (!cur || age(cur) > LIFE - 3600) { try { cur = await make(env); changed = true; } catch (e) { cur = null; why = String(e.message || e); } }
  else if (age(cur) > SHARE && !next) { try { next = await make(env); changed = true; } catch (e) { } }
  if (changed) {
    const keep = new Response(JSON.stringify({ cur, next }), { headers: { 'cache-control': 'max-age=' + LIFE } });
    try { const put = cache.put(KEY, keep); if (waitUntil) waitUntil(put); else await put; } catch (e) { }
  }
  if (!cur) return new Response(JSON.stringify({ err: 'relay unavailable', why }), { status: 503, headers: cors(origin) });
  const ice = [{ urls: 'stun:stun.relay.metered.ca:80' }, ...URLS.map(urls => ({ urls, username: cur.u, credential: cur.p }))];
  return new Response(JSON.stringify({ iceServers: ice, ttl: Math.max(60, Math.round(LIFE - age(cur))) }), { headers: cors(origin) });
}

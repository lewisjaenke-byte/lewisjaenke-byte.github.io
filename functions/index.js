// Cloudflare Pages Function for "/" only (hordergame.com): show the home page there. The game lives at /play/.
// GitHub Pages ignores this folder, so lewisjaenke-byte.github.io/ still opens the game for the 0.75 app.
export async function onRequest({ request, env }) {
  const u = new URL(request.url);
  for (const p of ['/home', '/home.html']) {
    const r = await env.ASSETS.fetch(new URL(p, u.origin));
    if (r.ok) return new Response(r.body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
  }
  return env.ASSETS.fetch(request);
}

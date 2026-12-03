// Highscore API for Unclaimed. Cloudflare Pages Function, storage: KV namespace bound as SCORES.
//   GET  /api/scores  -> { top: [{ name, score, time, claims }] }   (top 100)
//   POST /api/scores  -> { top, rank }   body: { name, score, time, claims }
const KEEP = 100;   // entries stored
const SHOW = 100;   // entries returned (the client list scrolls)

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet({ env }) {
  const top = (await env.SCORES.get('top', 'json')) || [];
  return json({ top: top.slice(0, SHOW) });
}

export async function onRequestPost({ request, env }) {
  // same-origin only
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'forbidden' }, 403);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }

  const name = String(body.name ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
  const score = Math.floor(Number(body.score));
  const time = Number(body.time);
  const claims = Math.floor(Number(body.claims));
  const bonus = Math.max(0, Math.floor(Number(body.bonus) || 0)); // "close call" bonuses, +5 each
  if (!name || ![score, time, claims].every(Number.isFinite)) return json({ error: 'invalid' }, 400);
  if (score < 1 || score > 50000 || time < 0 || time > 3600 || claims < 0) return json({ error: 'invalid' }, 400);
  // plausibility: score = (time + 5*claims) * 10 + 5*bonus; a claim token appears roughly every 7-11 s
  // and close calls are rate limited per pastry in the client (about 1 per second at most)
  if (claims > time / 6 + 2 || bonus > time * 2 + 5) return json({ error: 'implausible' }, 400);
  if (score > Math.floor((time + claims * 5) * 10) + bonus * 5 + 20) return json({ error: 'implausible' }, 400);

  let top = (await env.SCORES.get('top', 'json')) || [];
  const i = top.findIndex(e => e.name.toLowerCase() === name.toLowerCase());
  if (i === -1) top.push({ name, score, time: Math.round(time * 10) / 10, claims, ts: Date.now() });
  else if (score > top[i].score) top[i] = { name, score, time: Math.round(time * 10) / 10, claims, ts: Date.now() };
  top.sort((a, b) => b.score - a.score || a.ts - b.ts);
  top = top.slice(0, KEEP);
  await env.SCORES.put('top', JSON.stringify(top));

  const rank = top.findIndex(e => e.name.toLowerCase() === name.toLowerCase()) + 1;
  return json({ top: top.slice(0, SHOW), rank: rank || null });
}

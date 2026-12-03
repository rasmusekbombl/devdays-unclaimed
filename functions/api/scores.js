// Highscore API for Unclaimed. Cloudflare Pages Function, storage: KV namespace bound as SCORES.
//   GET  /api/scores  -> { top: [{ name, score, time, claims }] }   (top 100)
//   POST /api/scores  -> { top, rank }   body: { name, score, time, claims }
//   GET/POST take ?map=0..2 (body.map) for the per-map solo board
//   GET /api/scores?daily=YYYY-MM-DD and POST with body.daily use that day's challenge board
const KEEP = 100;   // entries stored
const SHOW = 100;   // entries returned (the client list scrolls)

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// daily challenge boards live under their own key (kept for 3 days); date is YYYY-MM-DD (UTC) and must be today or yesterday
const dayKey = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return null;
  const ms = Date.parse(d + 'T00:00:00Z'), now = Date.now();
  return Number.isFinite(ms) && Math.abs(now - ms) < 2 * 86400000 + 86400000 ? 'daily:' + d : null;
};

// solo boards are per map (the maps differ in difficulty): top:0, top:1, top:2
const boardKey = (daily, map) => {
  if (daily) return dayKey(daily);
  const m = map === undefined || map === null || map === '' ? 0 : Number(map);
  return Number.isInteger(m) && m >= 0 && m < 3 ? 'top:' + m : null;
};

export async function onRequestGet({ env, request }) {
  const q = new URL(request.url).searchParams, d = q.get('daily');
  const key = boardKey(d, q.get('map'));
  if (!key) return json({ error: 'bad date' }, 400);
  const top = (await env.SCORES.get(key, 'json')) || [];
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

  const key = boardKey(body.daily, body.map);
  if (!key) return json({ error: 'bad date' }, 400);
  let top = (await env.SCORES.get(key, 'json')) || [];
  const i = top.findIndex(e => e.name.toLowerCase() === name.toLowerCase());
  if (i === -1) top.push({ name, score, time: Math.round(time * 10) / 10, claims, ts: Date.now() });
  else if (score > top[i].score) top[i] = { name, score, time: Math.round(time * 10) / 10, claims, ts: Date.now() };
  top.sort((a, b) => b.score - a.score || a.ts - b.ts);
  top = top.slice(0, KEEP);
  await env.SCORES.put(key, JSON.stringify(top), key.startsWith('top') ? undefined : { expirationTtl: 3 * 86400 });

  const rank = top.findIndex(e => e.name.toLowerCase() === name.toLowerCase()) + 1;
  return json({ top: top.slice(0, SHOW), rank: rank || null });
}

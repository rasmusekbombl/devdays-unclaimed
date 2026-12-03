// UNCLAIMED multiplayer arena: one Durable Object per room, WebSocket protocol, no player cap.
// Players move client-side (position is reported); the server owns pastries, pickups, spills,
// collisions, rounds and the freeze/claim logic. Co-op: everyone fights the same pastries.

// ---------- Shared world constants (keep in sync with public/main.js) ----------
const HALF_X = 10, HALF_Z = 7, PLAYER_R = 0.4;
// Three arenas, played in rotation (one per round). Hinder lists must match MAPS in public/main.js.
const MAPS = [
  { name: 'Office Kitchen', cartZ: 1.4, lanes: [1.4, -3.7], vent: { x: 7.3, z: -4.2 }, obs: [
    { x: -7, z: -6.2, w: 6, d: 1.6 }, { x: 9.3, z: -6.3, w: 1.4, d: 1.4 }, { x: -4.5, z: -1.2, w: 3.2, d: 1.6 }, { x: 5.5, z: 3.4, w: 3, d: 1.6 },
    { x: 0, z: -6.5, w: 1, d: 1 }, { x: 1.3, z: -6.5, w: 1, d: 1 }, { x: 2.6, z: -6.5, w: 1, d: 1 } ] },
  { name: 'Christmas Party', hx: 13, hz: 8.5, cartZ: -4.6, lanes: [-4.6, 4.2], vent: { x: -7.5, z: -2.4 }, obs: [
    { x: 3.4, z: 0, w: 2.4, d: 2.4 }, { x: -12.05, z: 2, w: 1.9, d: 3.4 }, { x: 12.05, z: -2, w: 1.9, d: 3.4 }, { x: 6.2, z: -7.55, w: 3.4, d: 1.9 }, { x: 6.4, z: 7.55, w: 3.4, d: 1.9 },
    { x: -5, z: -7.75, w: 3.2, d: 1.5 }, { x: -6.2, z: 7.7, w: 2.2, d: 1.6 },
    { x: -12.2, z: -7.7, w: 1.6, d: 1.6 }, { x: -12.2, z: 7.7, w: 1.6, d: 1.6 }, { x: 12.2, z: 7.7, w: 1.6, d: 1.6 }, { x: 12.2, z: -7.7, w: 1.6, d: 1.6 } ] },
  { name: 'Rooftop Terrace', cartZ: 1.2, lanes: [1.2, 5.1], vent: { x: 7.9, z: -3.3 }, obs: [
    { x: 4.0, z: -5.075, w: 0.3, d: 3.85 }, { x: 4.995, z: -3.0, w: 1.69, d: 0.3 }, { x: 6.0, z: -1.575, w: 0.3, d: 3.15 }, // low ledges of the sun deck (client: dash over them)
    { x: 9.1, z: -6.4, w: 1.8, d: 1.2 }, { x: -4.5, z: -3.0, w: 3.6, d: 1 }, { x: 4.5, z: 3.3, w: 3.6, d: 1 }, { x: -9.5, z: 0.5, w: 1, d: 3.6 },
    { x: -9.15, z: -6.15, w: 1.7, d: 1.7 }, { x: 8.4, z: 6.55, w: 3.2, d: 0.9 }, { x: -8.4, z: 6.55, w: 3.2, d: 0.9 } ] },
];
for (const m of MAPS) { m.obs.hx = m.hx || 10; m.obs.hz = m.hz || 7; } // room half-sizes travel with the obstacle list
const TYPES = ['bun', 'wiener', 'kladd', 'princess', 'boss', 'megabun', 'semla'];
// steam vent by the machine of each map (same formula in the client; position comes from the map)
const VENT = { r: 2.3, at: 20, every: 18 };
const ventPhase = tm => { if (tm < VENT.at) return 0; const c = (tm - VENT.at) % VENT.every; return c >= 13.5 && c < 15.5 ? 1 : c >= 15.5 && c < 16.7 ? 2 : 0; };
// steam vent: a new random spot every cycle, derived from (seed, cycle) so solo, the arena server and every client agree
function ventSpot(seed, cycle, obs) {
  let a = (seed * 7919 + cycle * 104729 + 12345) >>> 0;
  const rng = () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 40; i++) {
    const x = (rng() * 2 - 1) * (obs.hx - 2), z = (rng() * 2 - 1) * (obs.hz - 1.6);
    if (Math.hypot(x, z) < 2.5 || obs.some(o => Math.abs(x - o.x) < o.w / 2 + 0.6 && Math.abs(z - o.z) < o.d / 2 + 0.6)) continue;
    return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
  }
  return { x: 6, z: -3 };
}
const CART_AT = 30, cartX = tm => 6.4 * Math.cos((tm - CART_AT) * 0.5); // cleaning cart rolls back and forth (same formula in the client)
const CHAT_COUNT = 5;
const TYPE = {
  megabun: { r: 1.4, speed: 0.8, name: 'Mega cinnamon bun' },
  semla: { r: 0.55, speed: 1.05, name: 'Semla' },
  bun: { r: 0.62, speed: 1.0, name: 'Cinnamon bun' }, wiener: { r: 0.5, speed: 1.2, name: 'Danish pastry' },
  kladd: { r: 0.8, speed: 0.8, name: 'Sticky chocolate cake' }, princess: { r: 0.85, speed: 0.72, name: 'Princess cake' },
  boss: { r: 1.5, speed: 0.62, name: 'Giant princess cake' },
};
const TICK_MS = 66;          // ~15 Hz simulation + snapshots
const WAKE = 2.4, FREEZE = 3.2, BOSS_FIRST = 60, BOSS_EVERY = 75, SPILL_LIFE = 16, DECOY_TTL = 6, DECOY_CD = 6;
const INTERMISSION = 8;

const rnd = (a, b) => a + Math.random() * (b - a);
const r2 = n => Math.round(n * 100) / 100;

function circleVsRect(px, pz, r, o) {
  const hx = o.w / 2, hz = o.d / 2;
  const cx = Math.max(o.x - hx, Math.min(px, o.x + hx)), cz = Math.max(o.z - hz, Math.min(pz, o.z + hz));
  const dx = px - cx, dz = pz - cz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 === 0) {
    const l = px - (o.x - hx), rr = o.x + hx - px, t = pz - (o.z - hz), b = o.z + hz - pz, m = Math.min(l, rr, t, b);
    if (m === l) return [-(l + r), 0]; if (m === rr) return [rr + r, 0];
    if (m === t) return [0, -(t + r)]; return [0, b + r];
  }
  const d = Math.sqrt(d2), push = r - d;
  return [dx / d * push, dz / d * push];
}
function resolve(p, r, obs, extra) {
  p.x = Math.max(-obs.hx + r, Math.min(obs.hx - r, p.x));
  p.z = Math.max(-obs.hz + r, Math.min(obs.hz - r, p.z));
  for (const o of obs) { const c = circleVsRect(p.x, p.z, r, o); if (c) { p.x += c[0]; p.z += c[1]; } }
  if (extra) { const c = circleVsRect(p.x, p.z, r, extra); if (c) { p.x += c[0]; p.z += c[1]; } }
}
function freeSpot(r, obs) {
  for (let i = 0; i < 60; i++) {
    const x = rnd(-1, 1) * (obs.hx - 1), z = rnd(-1, 1) * (obs.hz - 1);
    if (!obs.some(o => circleVsRect(x, z, r + 0.3, o))) return { x, z };
  }
  return { x: -obs.hx + 1.5, z: -obs.hz + 1.5 };
}
// ---------- Pathfinding: flow fields on a 0.4 grid so pastries walk AROUND furniture ----------
// (same block lives in public/main.js and worker/src/index.js; tools/test-nav.mjs checks it)
const NAV = 0.4, NAV_W = Math.round(28 / NAV) + 1, NAV_H = Math.round(20 / NAV) + 1; // the arrays fit the biggest room; each room's grid starts at its own corner (-hx,-hz), cells outside it count as walls
const navGrids = {}, navFields = new Map();
const NAV_8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function navBlocked(x, z, r, obs) {
  const hx = obs.hx || 10, hz = obs.hz || 7; // room half-sizes ride along on the obstacle list
  if (x < -hx + r || x > hx - r || z < -hz + r || z > hz - r) return true;
  for (const o of obs) {
    const px = Math.max(o.x - o.w / 2, Math.min(x, o.x + o.w / 2)), pz = Math.max(o.z - o.d / 2, Math.min(z, o.z + o.d / 2));
    if ((x - px) * (x - px) + (z - pz) * (z - pz) < r * r) return true;
  }
  return false;
}
function navClear(ax, az, bx, bz, r, obs) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
  for (let k = 1; k <= n; k++) { const u = k / n; if (navBlocked(ax + (bx - ax) * u, az + (bz - az) * u, r, obs)) return false; }
  return true;
}
function navGrid(r, obs, mk) {
  const ox = obs.hx || 10, oz = obs.hz || 7; // which cells a pastry of radius r can stand in (cached per map)
  const key = mk + ':' + r.toFixed(2);
  let g = navGrids[key];
  if (!g) { g = navGrids[key] = new Uint8Array(NAV_W * NAV_H); for (let j = 0; j < NAV_H; j++) for (let i = 0; i < NAV_W; i++) g[i + j * NAV_W] = navBlocked(-ox + i * NAV, -oz + j * NAV, r + 0.04, obs) ? 0 : 1; }
  return { key, g };
}
function navField(gk, g, tx, tz, reach, ox, oz) { // walking distance from every cell to the target (BFS from every cell within kill reach), cached per target cell
  let ti = Math.max(0, Math.min(NAV_W - 1, Math.round((tx + ox) / NAV))), tj = Math.max(0, Math.min(NAV_H - 1, Math.round((tz + oz) / NAV)));
  const key = gk + ':' + ti + ',' + tj; let f = navFields.get(key); if (f) return f;
  const seeds = [], span = Math.ceil(reach / NAV) + 1; // every cell the pastry can stand in that is close enough to catch the target
  for (let dj = -span; dj <= span; dj++) for (let di = -span; di <= span; di++) {
    const i = ti + di, j = tj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || !g[i + j * NAV_W]) continue;
    if (Math.hypot(-ox + i * NAV - tx, -oz + j * NAV - tz) <= reach) seeds.push(i + j * NAV_W);
  }
  if (!seeds.length) { // nothing in reach: aim at the nearest cell it can stand in
    let bi = -1, bj = -1, bd = 1e9;
    for (let dj = -8; dj <= 8; dj++) for (let di = -8; di <= 8; di++) { const i = ti + di, j = tj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || !g[i + j * NAV_W]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; bi = i; bj = j; } }
    if (bi < 0) return null; seeds.push(bi + bj * NAV_W);
  }
  if (navFields.size > 80) navFields.clear();
  const dist = new Int16Array(NAV_W * NAV_H).fill(-1), q = new Int32Array(NAV_W * NAV_H); let h = 0, tl = 0;
  for (const k of seeds) { dist[k] = 0; q[tl++] = k; }
  while (h < tl) {
    const k = q[h++], i = k % NAV_W, j = (k / NAV_W) | 0, dd = dist[k] + 1;
    for (const [di, dj] of NAV_8) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NAV_W || b >= NAV_H) continue;
      const n = a + b * NAV_W; if (!g[n] || dist[n] >= 0) continue;
      if (di && dj && (!g[a + j * NAV_W] || !g[i + b * NAV_W])) continue; // no cutting corners
      dist[n] = dd; q[tl++] = n;
    }
  }
  f = { dist, g }; navFields.set(key, f); return f;
}
// unit direction a pastry should walk to reach (tx,tz) around the furniture; null = nothing in the way, go straight
function navSteer(ex, ez, r, mk, obs, tx, tz, reach) {
  const rr = r * 0.97, ox = obs.hx || 10, oz = obs.hz || 7;
  if (navClear(ex, ez, tx, tz, rr, obs)) return null;
  const { key, g } = navGrid(r, obs, mk), f = navField(key, g, tx, tz, reach, ox, oz); if (!f) return null;
  const dist = f.dist;
  let ci = Math.max(0, Math.min(NAV_W - 1, Math.round((ex + ox) / NAV))), cj = Math.max(0, Math.min(NAV_H - 1, Math.round((ez + oz) / NAV)));
  if (dist[ci + cj * NAV_W] < 0) { // hugging a wall: step to the nearest cell the field covers
    let bd = 1e9, bi = -1, bj = -1;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || dist[i + j * NAV_W] < 0) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; bi = i; bj = j; } }
    if (bi < 0) return null; ci = bi; cj = bj;
  }
  let wx = null, wz = null, fx = null, fz = null;
  for (let s = 0; s < 12; s++) { // walk downhill, remember the farthest waypoint we can see from here
    const cur = dist[ci + cj * NAV_W]; if (cur === 0) break;
    let bn = -1, bi = 0, bj = 0;
    for (const [di, dj] of NAV_8) {
      const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= NAV_W || b >= NAV_H) continue;
      const n = a + b * NAV_W; if (dist[n] < 0 || dist[n] >= cur) continue;
      if (di && dj && (!g[a + cj * NAV_W] || !g[ci + b * NAV_W])) continue;
      if (bn < 0 || dist[n] < dist[bn]) { bn = n; bi = a; bj = b; }
    }
    if (bn < 0) break;
    ci = bi; cj = bj; const px = -ox + ci * NAV, pz = -oz + cj * NAV;
    if (fx === null) { fx = px; fz = pz; }
    if (navClear(ex, ez, px, pz, rr, obs)) { wx = px; wz = pz; }
  }
  if (wx === null) { if (fx === null) return null; wx = fx; wz = fz; }
  const dx = wx - ex, dz = wz - ez, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}
// roles: who each pastry aims at. Buns chase, wieners cut you off, kladd/princess lead long, semlor flank from the side. Close in, everyone just chases.
function aimAt(type, id, ex, ez, px, pz, vx, vz, obs) {
  const d = Math.hypot(px - ex, pz - ez);
  if (d < 3) return [px + vx * 0.15, pz + vz * 0.15];
  const lead = type === 'wiener' ? 1.1 : type === 'kladd' ? 0.8 : type === 'princess' ? 0.55 : 0;
  let tx = px + vx * lead, tz = pz + vz * lead;
  if (type === 'semla') { const s = (id % 2 ? 1 : -1) * Math.min(3.2, d * 0.45); tx += -(pz - ez) / d * s; tz += (px - ex) / d * s; }
  const hx = obs.hx || 10, hz = obs.hz || 7;
  return [Math.max(-hx + 0.8, Math.min(hx - 0.8, tx)), Math.max(-hz + 0.8, Math.min(hz - 0.8, tz))];
}
// ---------- end pathfinding ----------
const cleanLook = n => { n = Math.floor(Number(n)); return n >= 0 && n < 12 ? n : 0; };
const cleanName = s => String(s ?? '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Anonymous';

// ---------- Worker entry: route /ws?room=... to the room's Durable Object ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const room = (url.searchParams.get('room') || 'arena').replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'arena';
      return env.ARENA.get(env.ARENA.idFromName(room)).fetch(request);
    }
    if (url.pathname === '/records') { // arena record list (public, read-only)
      const room = (url.searchParams.get('room') || 'arena').replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'arena';
      return env.ARENA.get(env.ARENA.idFromName(room)).fetch(request);
    }
    return new Response('UNCLAIMED arena server is running.', { headers: { 'content-type': 'text/plain' } });
  },
};

// ---------- The room ----------
export class Arena {
  constructor(state, env) {
    this.state = state;
    this.records = [];        // all-time best rounds in this room: { name, score, time, claims, ts }
    state.blockConcurrencyWhile(async () => { this.records = (await state.storage.get('records')) || []; });
    this.players = new Map(); // id -> player
    this.nextId = 1;
    this.timer = null;
    this.round = 0;
    this.phase = 'idle';      // idle | play | over
    this.resetWorld();
  }

  resetWorld() {
    this.t = 0;               // time since round start
    this.ents = []; this.picks = []; this.spills = []; this.decoys = [];
    this.eid = 1;
    this.mapIdx = (Math.max(1, this.round) - 1) % MAPS.length; this.map = MAPS[this.mapIdx]; // maps rotate round by round
    this.fz = 0;
    this.nextEnemy = 14; this.nextPickup = 6; this.nextSpill = 18; this.nextBoss = BOSS_FIRST; this.bossPending = 0; this.bossCount = 0; this.bossType = 'boss';
    this.cart = null;         // cleaning cart obstacle, rolls in at CART_AT seconds
    this.overT = 0; this.results = null;
    this.addEnemy('bun', { x: 0, z: 0 }, WAKE);
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/records') {
      return new Response(JSON.stringify({ top: this.records.slice(0, 100) }), { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
    }
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const p = { id: this.nextId++, ws: server, name: null, x: 0, z: 4.4, ry: Math.PI, vx: 0, vz: 0, alive: true, born: 0, claims: 0, deadAt: 0, killer: '', decoyCD: 0, shield: false, lastMsg: Date.now(), lx: 0, lz: 4.4, lt: Date.now() };
    server.addEventListener('message', ev => this.onMessage(p, ev.data));
    const bye = () => this.onClose(p);
    server.addEventListener('close', bye); server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(p, obj) { try { p.ws.send(JSON.stringify(obj)); } catch { /* closed */ } }
  broadcast(obj) { const s = JSON.stringify(obj); for (const p of this.players.values()) { try { p.ws.send(s); } catch { /* closed */ } } }

  onMessage(p, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    p.lastMsg = Date.now();
    if (m.t === 'join' && !this.players.has(p.id)) {
      p.name = cleanName(m.name); p.look = [cleanLook(m.c), cleanLook(m.h)];
      const a = rnd(0, Math.PI * 2); p.x = Math.cos(a) * 1.5; p.z = 4 + Math.sin(a) * 0.6; p.lx = p.x; p.lz = p.z;
      p.waiting = this.phase !== 'idle'; // a round is running (or just ended): spectate until the next one starts
      p.born = this.t; p.alive = !p.waiting && this.phase !== 'over'; p.deadAt = this.t;
      this.players.set(p.id, p);
      this.send(p, { t: 'welcome', id: p.id, waiting: p.waiting });
      this.broadcast({ t: 'roster', list: [...this.players.values()].map(q => [q.id, q.name, q.look[0], q.look[1]]) });
      if (this.phase === 'idle') { this.phase = 'play'; this.round++; this.resetWorld(); p.born = 0; this.broadcast({ t: 'ev', k: 'round', n: this.round, map: this.mapIdx }); }
      if (!this.timer) { this.last = Date.now(); this.timer = setInterval(() => this.tick(), TICK_MS); }
    } else if (m.t === 'pos' && this.players.has(p.id) && !p.waiting) {
      const now = Date.now(), dt = Math.max(0.02, (now - p.lt) / 1000);
      const x = Number(m.x), z = Number(m.z), ry = Number(m.r);
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      const hx = this.map.obs.hx, hz = this.map.obs.hz;
      p.x = Math.max(-hx + PLAYER_R, Math.min(hx - PLAYER_R, x)); p.z = Math.max(-hz + PLAYER_R, Math.min(hz - PLAYER_R, z));
      p.ry = Number.isFinite(ry) ? ry : p.ry; p.ug = m.ug ? now : 0; // underground in a vent grate: safe for a moment
      p.vx = Math.max(-14, Math.min(14, p.vx * 0.5 + ((p.x - p.lx) / dt) * 0.5)); p.vz = Math.max(-14, Math.min(14, p.vz * 0.5 + ((p.z - p.lz) / dt) * 0.5)); // clamped: vent teleports are big jumps // for the Danish pastry's lead
      p.lx = p.x; p.lz = p.z; p.lt = now;
    } else if (m.t === 'chat' && this.players.has(p.id)) { // canned quick-chat only, rate limited
      const c = Math.floor(Number(m.c)), now = Date.now();
      if (c >= 0 && c < CHAT_COUNT && now - (p.chatAt || 0) > 700) { p.chatAt = now; this.broadcast({ t: 'ev', k: 'chat', id: p.id, c }); }
    } else if (m.t === 'ghost' && this.players.has(p.id) && !p.alive && !p.waiting && this.phase === 'play' && p.decoyCD <= 0) {
      p.decoyCD = DECOY_CD;
      this.decoys = this.decoys.filter(d => d.owner !== p.id);
      this.decoys.push({ id: this.eid++, x: p.x, z: p.z, ttl: DECOY_TTL, owner: p.id });
      this.broadcast({ t: 'ev', k: 'decoy', id: p.id, x: r2(p.x), z: r2(p.z) });
    }
  }

  onClose(p) {
    if (!this.players.delete(p.id)) return;
    this.decoys = this.decoys.filter(d => d.owner !== p.id);
    this.broadcast({ t: 'roster', list: [...this.players.values()].map(q => [q.id, q.name, q.look[0], q.look[1]]) });
    if (this.players.size === 0) { clearInterval(this.timer); this.timer = null; this.phase = 'idle'; }
  }

  addEnemy(type, at, sleep = 0) {
    const pos = at || (() => { // spawn away from players
      let best = freeSpot(TYPE[type].r, this.map.obs);
      for (let i = 0; i < 8; i++) { const c = freeSpot(TYPE[type].r, this.map.obs); if (this.minPlayerDist(c) > this.minPlayerDist(best)) best = c; }
      return best;
    })();
    const e = { id: this.eid++, type, x: pos.x, z: pos.z, ry: 0, r: TYPE[type].r, sleep, spawn: sleep ? 0 : 0.55, ch: 0, cht: 3, cdx: 0, cdz: 0 };
    this.ents.push(e); return e;
  }
  minPlayerDist(c) { let m = 99; for (const p of this.players.values()) if (p.alive) m = Math.min(m, Math.hypot(p.x - c.x, p.z - c.z)); return m; }
  alivePlayers() { return [...this.players.values()].filter(p => p.alive); }

  tick() {
    const now = Date.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    for (const p of this.players.values()) { if (now - p.lastMsg > 30000) { try { p.ws.close(); } catch { /* */ } this.onClose(p); } }
    if (!this.players.size) return;

    if (this.phase === 'play') this.simulate(dt);
    else if (this.phase === 'over') {
      this.overT += dt;
      if (this.overT >= INTERMISSION) { // next round: everyone revives
        this.phase = 'play'; this.round++; this.resetWorld();
        for (const p of this.players.values()) { p.waiting = false; p.alive = true; p.born = 0; p.claims = 0; p.decoyCD = 0; p.shield = false; p.killer = ''; const a = rnd(0, Math.PI * 2); p.x = Math.cos(a) * 1.5; p.z = 4 + Math.sin(a) * 0.6; }
        this.broadcast({ t: 'ev', k: 'round', n: this.round, map: this.mapIdx });
      }
    }
    this.snapshot();
  }

  score(p) { const end = p.alive ? this.t : p.deadAt; return Math.floor(((end - p.born) + p.claims * 5) * 10); }

  simulate(dt) {
    this.t += dt;
    const alive = this.alivePlayers(), nAlive = Math.max(1, alive.length);
    for (const p of this.players.values()) p.decoyCD = Math.max(0, p.decoyCD - dt);
    this.fz = Math.max(0, this.fz - dt);
    for (const d of this.decoys) d.ttl -= dt; this.decoys = this.decoys.filter(d => d.ttl > 0);

    // cleaning cart rolls in after CART_AT seconds
    if (this.t >= CART_AT) {
      if (!this.cart) { this.cart = { x: cartX(this.t), z: this.map.lanes[this.round % this.map.lanes.length], w: 2.0, d: 1.0 }; this.broadcast({ t: 'ev', k: 'cart' }); }
      this.cart.x = cartX(this.t);
    }

    // pastries
    const diff = Math.min(this.t, 120);
    for (const e of this.ents) {
      if (e.sleep > 0) { e.sleep -= dt; if (e.sleep <= 0) { e.sleep = 0; this.broadcast({ t: 'ev', k: 'wake' }); } continue; }
      if (e.spawn > 0) { e.spawn -= dt; continue; }
      if (this.fz > 0) continue;
      if (e.stun > 0) { e.stun -= dt; continue; }
      // chase the nearest living player; decoys are extra tempting
      let tx = null, tz = null, best = 1e9;
      for (const p of alive) {
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (d < best) { best = d; [tx, tz] = aimAt(e.type, e.id, e.x, e.z, p.x, p.z, p.vx, p.vz, this.map.obs); }
      }
      for (const d of this.decoys) { const dd = Math.hypot(d.x - e.x, d.z - e.z) * 0.55; if (dd < best) { best = dd; tx = d.x; tz = d.z; } }
      if (tx === null) continue;
      let ux = (tx - e.x), uz = (tz - e.z); const dist = Math.hypot(ux, uz) || 1, sp = (2.4 + diff * 0.028) * TYPE[e.type].speed;
      ux /= dist; uz /= dist;
      const nd = navSteer(e.x, e.z, e.r * 0.8, this.mapIdx, this.map.obs, tx, tz, e.r * 0.85 + PLAYER_R * 0.8); // walk around furniture instead of into it
      if (nd) { ux = nd[0]; uz = nd[1]; }
      e.ry = Math.atan2(ux, uz);
      let spd = sp;
      if (e.type === 'megabun') { // wind up, then charge in a straight line
        e.cht -= dt;
        if (e.ch === 0 && e.cht <= 0) { e.ch = 1; e.cht = 0.7; }
        if (e.ch === 1) { spd = 0; if (e.cht <= 0) { e.ch = 2; e.cht = 0.8; e.cdx = ux; e.cdz = uz; } }
        else if (e.ch === 2) { ux = e.cdx; uz = e.cdz; spd = sp * 3.4; if (e.cht <= 0) { e.ch = 0; e.cht = rnd(4, 6); } }
      }
      if (e.type === 'semla') { const w = Math.sin(this.t * 5 + e.id * 1.7) * 0.9 * spd; e.x += -uz * w * dt; e.z += ux * w * dt; } // zig-zags
      e.x += ux * spd * dt; e.z += uz * spd * dt;
      resolve(e, e.r * 0.8, this.map.obs, this.cart);
    }
    // separation
    for (let i = 0; i < this.ents.length; i++) for (let j = i + 1; j < this.ents.length; j++) {
      const a = this.ents[i], b = this.ents[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01, min = a.r + b.r - 0.2;
      if (d < min) { const k = (min - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    }
    // kills
    const venting = ventPhase(this.t) === 2, vs = venting ? ventSpot(this.round, Math.floor((this.t - VENT.at) / VENT.every), this.map.obs) : null;
    for (const p of alive) {
      if (p.ug && Date.now() - p.ug < 1600) continue; // in a vent
      if (venting && Math.hypot(p.x - vs.x, p.z - vs.z) < VENT.r - 0.1) {
        p.alive = false; p.deadAt = this.t; p.killer = 'Scalding steam';
        this.broadcast({ t: 'ev', k: 'death', id: p.id, by: p.killer, x: r2(p.x), z: r2(p.z), score: this.score(p) });
        continue;
      }
      for (const e of this.ents) {
        if (e.sleep > 0 || e.spawn > 0) continue;
        if (Math.hypot(e.x - p.x, e.z - p.z) < e.r * 0.85 + PLAYER_R * 0.8) {
          if (p.shield) { // the shield pops and shoves the pastry away
            p.shield = false; e.stun = 1.4; const kx = e.x - p.x, kz = e.z - p.z, kd = Math.hypot(kx, kz) || 1;
            e.x += kx / kd * 2.2; e.z += kz / kd * 2.2; resolve(e, e.r * 0.8, this.map.obs, this.cart);
            this.broadcast({ t: 'ev', k: 'shieldhit', id: p.id, x: r2(p.x), z: r2(p.z) });
            continue;
          }
          p.alive = false; p.deadAt = this.t; p.killer = TYPE[e.type].name;
          this.broadcast({ t: 'ev', k: 'death', id: p.id, by: p.killer, x: r2(p.x), z: r2(p.z), score: this.score(p) });
          break;
        }
      }
    }

    // spawns scale with the number of living players
    this.nextEnemy -= dt;
    if (this.nextEnemy <= 0 && this.ents.length < 5 + nAlive * 2 && this.ents.length < 60) {
      const r = Math.random(), n = this.ents.length;
      const type = n < 2 ? 'wiener' : (this.t > 40 && r < 0.18) ? 'princess' : (this.t > 25 && r > 0.84) ? 'semla' : r < 0.4 ? 'bun' : r < 0.75 ? 'wiener' : 'kladd';
      this.addEnemy(type); this.nextEnemy = Math.max(3, 13 / Math.sqrt(nAlive));
      this.broadcast({ t: 'ev', k: 'spawn', type });
    }
    this.nextPickup -= dt;
    if (this.nextPickup <= 0) {
      if (this.picks.length < Math.min(2 + Math.floor(nAlive / 2), 8)) { const s = freeSpot(0.6, this.map.obs); this.picks.push({ id: this.eid++, kind: (rr => rr < 0.4 ? 0 : rr < 0.75 ? 1 : 2)(Math.random()), x: s.x, z: s.z }); }
      this.nextPickup = 7 + Math.random() * 4;
    }
    this.nextSpill -= dt;
    if (this.nextSpill <= 0) {
      if (this.spills.length < 3 + Math.floor(nAlive / 3)) { const r = rnd(1.0, 1.35), s = freeSpot(r, this.map.obs); this.spills.push({ id: this.eid++, x: s.x, z: s.z, r: r * 0.9, age: 0 }); }
      this.nextSpill = rnd(13, 19) / Math.sqrt(Math.max(1, nAlive / 2));
    }
    for (const s of this.spills) s.age += dt; this.spills = this.spills.filter(s => s.age < SPILL_LIFE);

    // boss
    this.nextBoss -= dt;
    if (this.nextBoss <= 0 && this.bossPending <= 0 && !this.ents.some(e => e.type === 'boss' || e.type === 'megabun')) {
      this.bossType = this.bossCount++ % 2 === 0 ? 'boss' : 'megabun'; // alternate: giant princess cake, mega cinnamon bun
      this.bossPending = 2.8; this.nextBoss = BOSS_EVERY; this.broadcast({ t: 'ev', k: 'bosswarn', type: this.bossType });
    }
    if (this.bossPending > 0) { this.bossPending -= dt; if (this.bossPending <= 0) { this.addEnemy(this.bossType); this.broadcast({ t: 'ev', k: 'boss', type: this.bossType }); } }

    // pickups
    for (let i = this.picks.length - 1; i >= 0; i--) {
      const k = this.picks[i];
      const who = alive.find(p => p.alive && Math.hypot(k.x - p.x, k.z - p.z) < 0.85);
      if (!who) continue;
      this.picks.splice(i, 1);
      if (k.kind === 0) this.broadcast({ t: 'ev', k: 'coffee', id: who.id, x: r2(k.x), z: r2(k.z) });
      else if (k.kind === 2) { who.shield = true; this.broadcast({ t: 'ev', k: 'shield', id: who.id, x: r2(k.x), z: r2(k.z) }); }
      else { who.claims++; this.fz = FREEZE; this.broadcast({ t: 'ev', k: 'claim', id: who.id, x: r2(k.x), z: r2(k.z) }); }
    }

    // round over?
    if (this.players.size && !this.alivePlayers().length) {
      this.phase = 'over'; this.overT = 0;
      const res = [...this.players.values()].filter(p => !p.waiting).map(p => ({ id: p.id, name: p.name, score: this.score(p), time: r2(p.deadAt - p.born), claims: p.claims, by: p.killer })).sort((a, b) => b.score - a.score);
      this.results = res;
      // arena records: best round per name, kept in Durable Object storage
      let changed = false;
      for (const r of res) {
        if (r.score < 20) continue;
        const i = this.records.findIndex(x => x.name.toLowerCase() === r.name.toLowerCase());
        if (i === -1 || r.score > this.records[i].score) {
          const rec = { name: r.name, score: r.score, time: r.time, claims: r.claims, ts: Date.now() };
          if (i === -1) this.records.push(rec); else this.records[i] = rec;
          r.rec = true; changed = true;
        }
      }
      if (changed) {
        this.records.sort((a, b) => b.score - a.score || a.ts - b.ts); this.records = this.records.slice(0, 100);
        this.state.storage.put('records', this.records);
        for (const r of res) if (r.rec && !this.records.some(x => x.name.toLowerCase() === r.name.toLowerCase() && x.score === r.score)) r.rec = false;
      }
      this.broadcast({ t: 'ev', k: 'roundover', n: this.round, results: res.slice(0, 12), wait: INTERMISSION, records: this.records.slice(0, 5) });
    }
  }

  snapshot() {
    const s = {
      t: 's', rn: this.round, mp: this.mapIdx, ph: this.phase, tm: r2(this.t), fz: r2(this.fz),
      p: [...this.players.values()].filter(p => !p.waiting).map(p => [p.id, r2(p.x), r2(p.z), r2(p.ry), p.alive ? 1 : 0, this.score(p), p.claims, r2(p.decoyCD), p.shield ? 1 : 0, p.ug && Date.now() - p.ug < 1600 ? 1 : 0]),
      ca: this.cart ? 1 : 0,
      e: this.ents.map(e => [e.id, TYPES.indexOf(e.type), r2(e.x), r2(e.z), r2(e.ry), e.sleep > 0 ? 1 : 0, e.spawn > 0 ? 1 : 0, e.ch]),
      k: this.picks.map(k => [k.id, k.kind, r2(k.x), r2(k.z)]),
      sp: this.spills.map(q => [q.id, r2(q.x), r2(q.z), r2(q.r), r2(q.age)]),
      dc: this.decoys.map(d => [d.id, r2(d.x), r2(d.z), r2(d.ttl)]),
    };
    this.broadcast(s);
  }
}

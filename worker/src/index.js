// UNCLAIMED multiplayer arena: one Durable Object per room, WebSocket protocol, no player cap.
// Players move client-side (position is reported); the server owns pastries, pickups, spills,
// collisions, rounds and the freeze/claim logic. Co-op: everyone fights the same pastries.

// ---------- Shared world constants (keep in sync with public/main.js) ----------
const HALF_X = 10, HALF_Z = 7, PLAYER_R = 0.4;
// Three arenas, played in rotation (one per round). Hinder lists must match MAPS in public/main.js.
const MAPS = [
  { name: 'Office Kitchen', cartZ: 1.4, vent: { x: 7.3, z: -4.2 }, obs: [
    { x: -7, z: -6.2, w: 6, d: 1.6 }, { x: 9.3, z: -6.3, w: 1.4, d: 1.4 }, { x: -4.5, z: -1.2, w: 3.2, d: 1.6 }, { x: 5.5, z: 3.4, w: 3, d: 1.6 },
    { x: -7.6, z: -4.3, w: 1, d: 1 }, { x: -6.3, z: -4.3, w: 1, d: 1 }, { x: -5.0, z: -4.3, w: 1, d: 1 }, { x: 2.8, z: -4.6, w: 1, d: 1 } ] },
  { name: 'Conference Room', cartZ: -5.3, vent: { x: 7.6, z: -3.9 }, obs: [
    { x: -5.2, z: 0, w: 1.9, d: 6.2 }, { x: 5.2, z: 0, w: 1.9, d: 6.2 }, { x: 9.4, z: -6.4, w: 1.2, d: 1.2 },
    { x: -9.5, z: -6.5, w: 1, d: 1 }, { x: -9.5, z: 6.5, w: 1, d: 1 }, { x: 9.5, z: 6.5, w: 1, d: 1 } ] },
  { name: 'Rooftop Terrace', cartZ: 0, vent: { x: 7.9, z: -3.3 }, obs: [
    { x: -4.6, z: -3.6, w: 4, d: 1 }, { x: 6.4, z: -2.7, w: 1, d: 3.6 }, { x: 4.6, z: 3.6, w: 4, d: 1 }, { x: -6.4, z: 2.7, w: 1, d: 3.6 },
    { x: 9.1, z: -6.4, w: 1.8, d: 1.2 }, { x: -9.15, z: -6.15, w: 1.7, d: 1.7 }, { x: 0.8, z: -6.15, w: 1.7, d: 1.7 },
    { x: 8.4, z: 6.55, w: 3.2, d: 0.9 }, { x: -3.2, z: 6.55, w: 3.2, d: 0.9 } ] },
];
const TYPES = ['bun', 'wiener', 'kladd', 'princess', 'boss', 'megabun', 'semla'];
// steam vent by the machine of each map (same formula in the client; position comes from the map)
const VENT = { r: 2.3, at: 20, every: 18 };
const ventPhase = tm => { if (tm < VENT.at) return 0; const c = (tm - VENT.at) % VENT.every; return c >= 13.5 && c < 15.5 ? 1 : c >= 15.5 && c < 16.7 ? 2 : 0; };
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
  p.x = Math.max(-HALF_X + r, Math.min(HALF_X - r, p.x));
  p.z = Math.max(-HALF_Z + r, Math.min(HALF_Z - r, p.z));
  for (const o of obs) { const c = circleVsRect(p.x, p.z, r, o); if (c) { p.x += c[0]; p.z += c[1]; } }
  if (extra) { const c = circleVsRect(p.x, p.z, r, extra); if (c) { p.x += c[0]; p.z += c[1]; } }
}
function freeSpot(r, obs) {
  for (let i = 0; i < 60; i++) {
    const x = rnd(-1, 1) * (HALF_X - 1), z = rnd(-1, 1) * (HALF_Z - 1);
    if (!obs.some(o => circleVsRect(x, z, r + 0.3, o))) return { x, z };
  }
  return { x: -HALF_X + 1.5, z: -HALF_Z + 1.5 };
}
const cleanLook = n => { n = Math.floor(Number(n)); return n >= 0 && n < 8 ? n : 0; };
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
    const p = { id: this.nextId++, ws: server, name: null, x: 0, z: 4.4, ry: Math.PI, vx: 0, vz: 0, alive: true, born: 0, claims: 0, deadAt: 0, killer: '', decoyCD: 0, lastMsg: Date.now(), lx: 0, lz: 4.4, lt: Date.now() };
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
      p.x = Math.max(-HALF_X + PLAYER_R, Math.min(HALF_X - PLAYER_R, x)); p.z = Math.max(-HALF_Z + PLAYER_R, Math.min(HALF_Z - PLAYER_R, z));
      p.ry = Number.isFinite(ry) ? ry : p.ry;
      p.vx = p.vx * 0.5 + ((p.x - p.lx) / dt) * 0.5; p.vz = p.vz * 0.5 + ((p.z - p.lz) / dt) * 0.5; // for the Danish pastry's lead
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
        for (const p of this.players.values()) { p.waiting = false; p.alive = true; p.born = 0; p.claims = 0; p.decoyCD = 0; p.killer = ''; const a = rnd(0, Math.PI * 2); p.x = Math.cos(a) * 1.5; p.z = 4 + Math.sin(a) * 0.6; }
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
      if (!this.cart) { this.cart = { x: cartX(this.t), z: this.map.cartZ, w: 2.0, d: 1.0 }; this.broadcast({ t: 'ev', k: 'cart' }); }
      this.cart.x = cartX(this.t);
    }

    // pastries
    const diff = Math.min(this.t, 120);
    for (const e of this.ents) {
      if (e.sleep > 0) { e.sleep -= dt; if (e.sleep <= 0) { e.sleep = 0; this.broadcast({ t: 'ev', k: 'wake' }); } continue; }
      if (e.spawn > 0) { e.spawn -= dt; continue; }
      if (this.fz > 0) continue;
      // chase the nearest living player; decoys are extra tempting
      let tx = null, tz = null, best = 1e9;
      for (const p of alive) {
        const lead = e.type === 'wiener' ? 0.45 : 0, px = p.x + p.vx * lead, pz = p.z + p.vz * lead, d = Math.hypot(px - e.x, pz - e.z);
        if (d < best) { best = d; tx = px; tz = pz; }
      }
      for (const d of this.decoys) { const dd = Math.hypot(d.x - e.x, d.z - e.z) * 0.55; if (dd < best) { best = dd; tx = d.x; tz = d.z; } }
      if (tx === null) continue;
      let ux = (tx - e.x), uz = (tz - e.z); const dist = Math.hypot(ux, uz) || 1, sp = (2.4 + diff * 0.028) * TYPE[e.type].speed;
      e.ry = Math.atan2(ux, uz); ux /= dist; uz /= dist;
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
    const venting = ventPhase(this.t) === 2;
    for (const p of alive) {
      if (venting && Math.hypot(p.x - this.map.vent.x, p.z - this.map.vent.z) < VENT.r - 0.1) {
        p.alive = false; p.deadAt = this.t; p.killer = 'Scalding steam';
        this.broadcast({ t: 'ev', k: 'death', id: p.id, by: p.killer, x: r2(p.x), z: r2(p.z), score: this.score(p) });
        continue;
      }
      for (const e of this.ents) {
        if (e.sleep > 0 || e.spawn > 0) continue;
        if (Math.hypot(e.x - p.x, e.z - p.z) < e.r * 0.85 + PLAYER_R * 0.8) {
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
      if (this.picks.length < Math.min(2 + Math.floor(nAlive / 2), 8)) { const s = freeSpot(0.6, this.map.obs); this.picks.push({ id: this.eid++, kind: Math.random() < 0.55 ? 0 : 1, x: s.x, z: s.z }); }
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
      p: [...this.players.values()].filter(p => !p.waiting).map(p => [p.id, r2(p.x), r2(p.z), r2(p.ry), p.alive ? 1 : 0, this.score(p), p.claims, r2(p.decoyCD)]),
      ca: this.cart ? 1 : 0,
      e: this.ents.map(e => [e.id, TYPES.indexOf(e.type), r2(e.x), r2(e.z), r2(e.ry), e.sleep > 0 ? 1 : 0, e.spawn > 0 ? 1 : 0, e.ch]),
      k: this.picks.map(k => [k.id, k.kind, r2(k.x), r2(k.z)]),
      sp: this.spills.map(q => [q.id, r2(q.x), r2(q.z), r2(q.r), r2(q.age)]),
      dc: this.decoys.map(d => [d.id, r2(d.x), r2(d.z), r2(d.ttl)]),
    };
    this.broadcast(s);
  }
}

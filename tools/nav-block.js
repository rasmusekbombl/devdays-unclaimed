// ---------- Pathfinding: flow fields on a 0.4 grid so pastries walk AROUND furniture ----------
// (same block lives in public/main.js and worker/src/index.js; tools/test-nav.mjs checks it)
const NAV = 0.4, NAV_W = Math.round(HALF_X * 2 / NAV) + 1, NAV_H = Math.round(HALF_Z * 2 / NAV) + 1;
const navGrids = {}, navFields = new Map();
const NAV_8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function navBlocked(x, z, r, obs) {
  if (x < -HALF_X + r || x > HALF_X - r || z < -HALF_Z + r || z > HALF_Z - r) return true;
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
function navGrid(r, obs, mk) { // which cells a pastry of radius r can stand in (cached per map)
  const key = mk + ':' + r.toFixed(2);
  let g = navGrids[key];
  if (!g) { g = navGrids[key] = new Uint8Array(NAV_W * NAV_H); for (let j = 0; j < NAV_H; j++) for (let i = 0; i < NAV_W; i++) g[i + j * NAV_W] = navBlocked(-HALF_X + i * NAV, -HALF_Z + j * NAV, r + 0.04, obs) ? 0 : 1; }
  return { key, g };
}
function navField(gk, g, tx, tz, reach) { // walking distance from every cell to the target (BFS from every cell within kill reach), cached per target cell
  let ti = Math.max(0, Math.min(NAV_W - 1, Math.round((tx + HALF_X) / NAV))), tj = Math.max(0, Math.min(NAV_H - 1, Math.round((tz + HALF_Z) / NAV)));
  const key = gk + ':' + ti + ',' + tj; let f = navFields.get(key); if (f) return f;
  const seeds = [], span = Math.ceil(reach / NAV) + 1; // every cell the pastry can stand in that is close enough to catch the target
  for (let dj = -span; dj <= span; dj++) for (let di = -span; di <= span; di++) {
    const i = ti + di, j = tj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || !g[i + j * NAV_W]) continue;
    if (Math.hypot(-HALF_X + i * NAV - tx, -HALF_Z + j * NAV - tz) <= reach) seeds.push(i + j * NAV_W);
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
  const rr = r * 0.97;
  if (navClear(ex, ez, tx, tz, rr, obs)) return null;
  const { key, g } = navGrid(r, obs, mk), f = navField(key, g, tx, tz, reach); if (!f) return null;
  const dist = f.dist;
  let ci = Math.max(0, Math.min(NAV_W - 1, Math.round((ex + HALF_X) / NAV))), cj = Math.max(0, Math.min(NAV_H - 1, Math.round((ez + HALF_Z) / NAV)));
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
    ci = bi; cj = bj; const px = -HALF_X + ci * NAV, pz = -HALF_Z + cj * NAV;
    if (fx === null) { fx = px; fz = pz; }
    if (navClear(ex, ez, px, pz, rr, obs)) { wx = px; wz = pz; }
  }
  if (wx === null) { if (fx === null) return null; wx = fx; wz = fz; }
  const dx = wx - ex, dz = wz - ez, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}
// roles: who each pastry aims at. Buns chase, wieners cut you off, kladd/princess lead long, semlor flank from the side. Close in, everyone just chases.
function aimAt(type, id, ex, ez, px, pz, vx, vz) {
  const d = Math.hypot(px - ex, pz - ez);
  if (d < 3) return [px + vx * 0.15, pz + vz * 0.15];
  const lead = type === 'wiener' ? 1.1 : type === 'kladd' ? 0.8 : type === 'princess' ? 0.55 : 0;
  let tx = px + vx * lead, tz = pz + vz * lead;
  if (type === 'semla') { const s = (id % 2 ? 1 : -1) * Math.min(3.2, d * 0.45); tx += -(pz - ez) / d * s; tz += (px - ex) / d * s; }
  return [Math.max(-HALF_X + 0.8, Math.min(HALF_X - 0.8, tx)), Math.max(-HALF_Z + 0.8, Math.min(HALF_Z - 0.8, tz))];
}
// ---------- end pathfinding ----------

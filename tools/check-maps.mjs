// Validates every arena layout: no enclosed pockets, no spots where the player can stand but pastries cannot reach,
// and a clear lane for the cleaning cart.  Usage: node tools/check-maps.mjs   (reads MAPS from worker/src/index.js)
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
const MAPS = new Function(src.slice(src.indexOf('const MAPS = ['), src.indexOf('];', src.indexOf('const MAPS = [')) + 2) + '\nreturn MAPS;')();
let HX = 10, HZ = 7, NX = 0, NZ = 0; const STEP = 0.1; // set per map below
const PLAYER_R = 0.4, SLACK = 0.2;
const TYPES = { wiener: 0.5, semla: 0.55, bun: 0.62, kladd: 0.8, princess: 0.85, boss: 1.5, megabun: 1.4 }; // r; collision uses 0.8*r, kill reach 0.85*r+0.32
const cx = i => -HX + i * STEP, cz = j => -HZ + j * STEP;
function hits(x, z, r, obs) {
  if (x < -HX + r - 1e-9 || x > HX - r + 1e-9 || z < -HZ + r - 1e-9 || z > HZ - r + 1e-9) return true;
  for (const o of obs) {
    const px = Math.max(o.x - o.w / 2, Math.min(x, o.x + o.w / 2)), pz = Math.max(o.z - o.d / 2, Math.min(z, o.z + o.d / 2));
    if ((x - px) ** 2 + (z - pz) ** 2 < r * r - 1e-9) return true;
  }
  return false;
}
function flood(free, sx, sz) {
  const seen = new Uint8Array(NX * NZ); let si = Math.round((sx + HX) / STEP), sj = Math.round((sz + HZ) / STEP);
  if (!free[si + sj * NX]) { // snap to nearest free cell
    let best = 1e9; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (free[i + j * NX]) { const d = (i - si) ** 2 + (j - sj) ** 2; if (d < best) { best = d; var bi = i, bj = j; } }
    si = bi; sj = bj;
  }
  const st = [si + sj * NX]; seen[st[0]] = 1;
  while (st.length) { const k = st.pop(), i = k % NX, j = (k / NX) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const n = a + b * NX; if (free[n] && !seen[n]) { seen[n] = 1; st.push(n); } } }
  return seen;
}
const gridFree = (r, obs) => { const f = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) f[i + j * NX] = hits(cx(i), cz(j), r, obs) ? 0 : 1; return f; };
let bad = 0;
for (const [mi, m] of MAPS.entries()) {
  console.log(`\n== ${m.name}`);
  const issues = [];
  HX = m.hx || 10; HZ = m.hz || 7; NX = Math.round(HX * 2 / STEP) + 1; NZ = Math.round(HZ * 2 / STEP) + 1;
  // cart lane (cart is 2 x 1, travels x in [-6.4, 6.4])
  for (const lz of m.lanes) for (const o of m.obs) if (Math.abs(o.x - 0) - o.w / 2 < 7.4 && Math.abs(o.z - lz) < o.d / 2 + 0.5) issues.push(`cart lane (z=${lz}) crosses obstacle at ${o.x},${o.z}`);
  // overlapping obstacles / platter / spawn clearance
  for (let a = 0; a < m.obs.length; a++) for (let b = a + 1; b < m.obs.length; b++) { const A = m.obs[a], B = m.obs[b]; if (Math.abs(A.x - B.x) < (A.w + B.w) / 2 && Math.abs(A.z - B.z) < (A.d + B.d) / 2) issues.push(`obstacles overlap: ${A.x},${A.z} / ${B.x},${B.z}`); }
  if (hits(0, 0, 1.3, m.obs)) issues.push('platter area (r 1.3 at 0,0) blocked');
  for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283, x = Math.cos(a) * 1.5, z = 4 + Math.sin(a) * 0.6; if (hits(x, z, PLAYER_R, m.obs)) { issues.push(`spawn point blocked at ${x.toFixed(1)},${z.toFixed(1)}`); break; } }
  // player region
  const pFree = gridFree(PLAYER_R, m.obs), P = flood(pFree, 0, 4.4);
  let pocket = 0; for (let k = 0; k < pFree.length; k++) if (pFree[k] && !P[k]) pocket++;
  if (pocket) issues.push(`${pocket} player-free cells are cut off from the spawn (sealed pockets)`);
  // pickups / spills spawn with clearance r+0.3 (use 0.6 + 0.3, and spill r up to 1.35)
  const pickFree = gridFree(0.9, m.obs); let strand = 0; for (let k = 0; k < pickFree.length; k++) if (pickFree[k] && !P[k]) strand++;
  if (strand) issues.push(`${strand} pickup-spawn cells unreachable for the player`);
  for (const [name, R] of Object.entries(TYPES)) {
    const cr = R * 0.8, kill = R * 0.85 + PLAYER_R * 0.8;
    const free = gridFree(cr + SLACK, m.obs), Q = flood(free, 0, 0); // SLACK: pathfinding needs breathing room, not a razor-thin gap
    // pastries spawn on any free spot with r + 0.3 clearance: must be inside the connected region
    const spawn = gridFree(R + 0.3, m.obs); let stuck = 0; for (let k = 0; k < spawn.length; k++) if (spawn[k] && !Q[k]) stuck++;
    if (stuck) issues.push(`${name}: ${stuck} spawn cells are disconnected from the platter (it would spawn stuck)`);
    // player cells the pastry can never reach (safe spots)
    const rad = Math.ceil(kill / STEP), safe = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = i + j * NX; if (!P[k]) continue;
      let ok = false;
      for (let dj = -rad; dj <= rad && !ok; dj++) for (let di = -rad; di <= rad; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; if (Q[a + b * NX] && (di * di + dj * dj) * STEP * STEP < kill * kill) { ok = true; break; } }
      if (!ok) safe.push([cx(i), cz(j)]);
    }
    if (safe.length && process.env.SHOW === name) { for (let j = 0; j < NZ; j += 5) { let row = ''; for (let i = 0; i < NX; i += 4) { const k = i + j * NX; row += safe.some(([x, z]) => Math.abs(x - cx(i)) < 0.21 && Math.abs(z - cz(j)) < 0.26) ? 'S' : !pFree[k] ? '#' : '.'; } console.log('    ' + row); } }
    if (safe.length) { const xs = safe.map(s => s[0]), zs = safe.map(s => s[1]); issues.push(`${name}: ${safe.length} SAFE cells (x ${Math.min(...xs).toFixed(1)}..${Math.max(...xs).toFixed(1)}, z ${Math.min(...zs).toFixed(1)}..${Math.max(...zs).toFixed(1)})`); }
  }
  if (issues.length) { bad += issues.length; issues.forEach(s => console.log('  ✗ ' + s)); } else console.log('  ✓ clean');
}
process.exit(bad ? 1 : 0);

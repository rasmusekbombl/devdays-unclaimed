// Simulates every pastry type chasing a STANDING player on every map: they must always reach the player (no camping behind furniture).
// Usage: node tools/test-nav.mjs
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const code = 'const HALF_X = 10, HALF_Z = 7, PLAYER_R = 0.4;\n' + cut('const MAPS = [', 'const TYPES') + cut('function circleVsRect', 'function freeSpot') + cut('// ---------- Pathfinding', '// ---------- end pathfinding ----------') +
  '\nreturn { MAPS, resolve, navSteer, navBlocked };';
const { MAPS, resolve, navSteer, navBlocked } = new Function(code)();
const R = { wiener: 0.5, semla: 0.55, bun: 0.62, kladd: 0.8, princess: 0.85, boss: 1.5, megabun: 1.4 };
let fails = 0, worst = 0, runs = 0;
for (const [mi, m] of MAPS.entries()) {
  for (const [type, r] of Object.entries(R)) {
    const cr = r * 0.8, kill = r * 0.85 + 0.32, pts = [];
    for (let x = -(m.obs.hx - 1); x <= m.obs.hx - 1; x += 1.5) for (let z = -(m.obs.hz - 1); z <= m.obs.hz - 1; z += 1.5) if (!navBlocked(x, z, 0.4, m.obs)) pts.push([x, z]);
    const starts = pts.filter(([x, z]) => !navBlocked(x, z, r + 0.3, m.obs)); // spawns need r+0.3 clearance
    let bad = 0, mx = 0;
    for (const [px, pz] of pts) for (const [sx, sz] of starts) {
      if (Math.hypot(px - sx, pz - sz) < 2.5) continue;
      const e = { x: sx, z: sz }; let t = 0, ok = false; const sp = 2.4 * (type === 'boss' ? 0.62 : 1), dt = 1 / 30;
      while (t < 60) {
        t += dt;
        const dx = px - e.x, dz = pz - e.z, d = Math.hypot(dx, dz);
        if (d < kill) { ok = true; break; }
        let ux = dx / d, uz = dz / d; const nd = navSteer(e.x, e.z, cr, mi, m.obs, px, pz, kill); if (nd) { ux = nd[0]; uz = nd[1]; }
        e.x += ux * sp * dt; e.z += uz * sp * dt; resolve(e, cr, m.obs, null);
      }
      runs++; if (!ok) { bad++; if (bad <= 2) console.log(`  ✗ ${m.name} ${type}: from ${sx},${sz} never reached player at ${px},${pz}`); } else mx = Math.max(mx, t);
    }
    worst = Math.max(worst, mx); fails += bad;
    console.log(`${bad ? '✗' : '✓'} ${m.name.padEnd(16)} ${type.padEnd(9)} ${bad ? bad + ' stuck' : 'slowest ' + mx.toFixed(1) + 's'}`);
  }
}
console.log(`\n${runs} chases, ${fails} failed, slowest ${worst.toFixed(1)}s`);
process.exit(fails ? 1 : 0);

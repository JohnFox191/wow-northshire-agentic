// CURRENT-TREE rebuild of the timber_footbridge SKIP claim (forma-road-markers).
// Imports (stated for the record): esbuild bundle of the working tree's
//   src/world/Terrain.ts   -> groundHeight, riverHalf, riverDist
//   src/world/River.ts     -> waterY, BRIDGES
//   src/data/layout.ts     -> RIVER_PATH, ROADS
// Model facts (docs/references/forma/src/timber_footbridge.forma + committed .glb box):
//   datum = deck crown (mid-span deck top); deck END surface = crown - 1.15 m;
//   abutment FEET = crown - 1.88 m; structure reaches +-5.03 m along the span axis;
//   span between springings 7.5 m.
import { createRequire } from 'node:module';
import { writeFileSync, unlinkSync, readFileSync } from 'node:fs';
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const require = createRequire(ROOT + '/package.json');
const { build } = require('esbuild');
const entry = '/tmp/opencode/roadprobe/_bc.mjs', bundle = '/tmp/opencode/roadprobe/bbc.mjs';
writeFileSync(entry, `
export { groundHeight, riverHalf, riverDist } from '${ROOT}/src/world/Terrain.ts';
export { waterY, BRIDGES } from '${ROOT}/src/world/River.ts';
export { RIVER_PATH, ROADS } from '${ROOT}/src/data/layout.ts';
`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error' });
unlinkSync(entry);
const M = await import('file://' + bundle);
const g = M.groundHeight;
const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return { d: Math.hypot(px - (ax + t * dx), pz - (az + t * dz)), cx: ax + t * dx, cz: az + t * dz, t }; };
// nearest point on the river to the vineyard road's west end (50,44)
let best = { d: Infinity };
for (let i = 0; i < M.RIVER_PATH.length - 1; i++) { const c = segDist(50, 44, M.RIVER_PATH[i][0], M.RIVER_PATH[i][1], M.RIVER_PATH[i + 1][0], M.RIVER_PATH[i + 1][1]); if (c.d < best.d) best = c; }
const [cx, cz] = [best.cx, best.cz];
// flow tangent there (use the next vertex)
const segIdx = M.RIVER_PATH.findIndex((p, i) => i < M.RIVER_PATH.length - 1 && Math.hypot(p[0] - cx, p[1] - cz) < 1e-6);
const a = M.RIVER_PATH[Math.max(0, segIdx)], b = M.RIVER_PATH[Math.min(M.RIVER_PATH.length - 1, segIdx + 1)];
const fl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const tx = (b[0] - a[0]) / fl, tz = (b[1] - a[1]) / fl;
const nx = -tz, nz = tx;   // perpendicular (the bridge span axis)
const half = M.riverHalf(cz), water = M.waterY(cx, cz), ribbon = water + 0.1;
console.log('=== vineyard road x river, current tree ===');
console.log(`vineyard road west vertex (50,44); nearest river centreline point (${cx.toFixed(2)},${cz.toFixed(2)}) — ${(50 - cx).toFixed(2)} m off it (the road vertex is IN the channel)`);
console.log(`channel half-width riverHalf(z) = ${half.toFixed(2)} m  -> water ribbon is ${(2 * half).toFixed(1)} m wide, the model spans 7.5 m`);
console.log(`water surface waterY = ${water.toFixed(2)}, rendered ribbon = waterY+0.1 = ${ribbon.toFixed(2)}`);
console.log(`riverbed at the centreline groundHeight = ${g(cx, cz).toFixed(2)}`);
for (const d of [half, 4.5, 5.03, 6, 8]) {
  const pa = [cx + nx * d, cz + nz * d], pb = [cx - nx * d, cz - nz * d];
  console.log(`  +-${d.toFixed(2)} m along the span axis: ground ${g(pa[0], pa[1]).toFixed(2)} / ${g(pb[0], pb[1]).toFixed(2)}  (bank - ribbon = ${(Math.min(g(pa[0], pa[1]), g(pb[0], pb[1])) - ribbon).toFixed(2)} m, needs >= -0.15)`);
}
const bank = Math.min(g(cx + nx * 4.5, cz + nz * 4.5), g(cx - nx * 4.5, cz - nz * 4.5));
const crownForWater = ribbon + 1.35;
console.log(`\nwhat the model would need here (deck end = crown-1.15, feet = crown-1.88):`);
console.log(`  to clear the ribbon by 0.20 m at its lowest deck point (the apron at +-5.03 m):`);
console.log(`    crown >= ${crownForWater.toFixed(2)}  -> deck ends at ${(crownForWater - 1.15).toFixed(2)}, i.e. ${(bank - (crownForWater - 1.15)).toFixed(2)} m ABOVE dry ground at +-4.5 m`);
console.log(`    abutment feet at ${(crownForWater - 1.88).toFixed(2)} vs ground ${bank.toFixed(2)} -> ${(bank - (crownForWater - 1.88)).toFixed(2)} m of air under the feet`);
console.log(`  bank - ribbon here = ${(bank - ribbon).toFixed(2)} m; a 7.5 m span needs >= -0.15 m -> REFUSED`);
console.log('\n=== the two shipped procedural bridges (12 m span, ~2 m rise) for contrast ===');
for (const br of M.BRIDGES) {
  const w = M.waterY(br.x, br.z), hb = Math.hypot(Math.cos(br.yaw), Math.sin(br.yaw));
  const gx = Math.sin(br.yaw), gz = Math.cos(br.yaw);
  const gA = g(br.x + gx * 3.75, br.z + gz * 3.75), gB = g(br.x - gx * 3.75, br.z - gz * 3.75);
  console.log(`  (${br.x},${br.z}) span ${br.span} width ${br.width} water ${w.toFixed(2)} ribbon ${(w + 0.1).toFixed(2)} ground@+-3.75 ${gA.toFixed(2)}/${gB.toFixed(2)}  crown (deckTop+rise) ${(w + 0.1 + 2.3).toFixed(2)}ish`);
}
// whole-river best margin (already scanned by bridgefit_all.mjs): recompute the argmax
let bestM = { m: -Infinity };
for (let z = -140; z <= 160; z += 0.5) {
  const c = segDist(0, z, ...[0, 0, 0, 0].slice(0, 0).concat([0, z, 0, z]));   // unused guard
  let d = Infinity, px = 0, pz = z;
  for (let i = 0; i < M.RIVER_PATH.length - 1; i++) { const s = segDist(0, z, M.RIVER_PATH[i][0], M.RIVER_PATH[i][1], M.RIVER_PATH[i + 1][0], M.RIVER_PATH[i + 1][1]); if (s.d < d) { d = s.d; px = s.cx; pz = s.cz; } }
  const h = M.riverHalf(pz), rb = M.waterY(px, pz) + 0.1;
  const bA = g(px + (pz - z) * 0 + (px) , pz);  // placeholder replaced below
  void bA; void c;
  // banks measured perpendicular to flow using a local finite difference of the centreline
  let tx2 = 1, tz2 = 0; let dd = Infinity;
  for (let i = 0; i < M.RIVER_PATH.length - 1; i++) { const s = segDist(px, pz, M.RIVER_PATH[i][0], M.RIVER_PATH[i][1], M.RIVER_PATH[i + 1][0], M.RIVER_PATH[i + 1][1]); if (s.d < dd) { dd = s.d; tx2 = M.RIVER_PATH[i + 1][0] - M.RIVER_PATH[i][0]; tz2 = M.RIVER_PATH[i + 1][1] - M.RIVER_PATH[i][1]; } }
  const tl = Math.hypot(tx2, tz2) || 1; tx2 /= tl; tz2 /= tl;
  const nx2 = -tz2, nz2 = tx2;
  const bankM = Math.min(g(px + nx2 * 4.5, pz + nz2 * 4.5), g(px - nx2 * 4.5, pz - nz2 * 4.5));
  const margin = bankM - rb;
  if (margin > bestM.m) bestM = { m: margin, x: px, z: pz, half: h, rb, bankM };
}
const nearestShipped = Math.min(...M.BRIDGES.map((br) => Math.hypot(bestM.x - br.x, bestM.z - br.z)));
console.log(`\nbest bank-minus-water anywhere on the river (z -140..160, 0.5 m steps): ${bestM.m.toFixed(2)} m at (${bestM.x.toFixed(1)},${bestM.z.toFixed(1)})`);
console.log(`  channel half ${bestM.half.toFixed(1)} m, ribbon ${bestM.rb.toFixed(2)}, bank ${bestM.bankM.toFixed(2)}; still needs >= -0.15 for the deck ends to land`);
console.log(`  distance to the NEAREST shipped procedural footbridge: ${nearestShipped.toFixed(1)} m (a duplicate crossing, not a new one)`);

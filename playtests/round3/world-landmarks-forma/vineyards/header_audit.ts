/**
 * header_audit.ts — re-derives every number quoted in src/world/landmarks/Vineyards.ts's
 * comments from the same real math as placement_probe.ts, so the prose cannot drift from the
 * table. It also re-runs the garrick_shack admissibility scan against the SHIPPED prop set
 * (with an explicit NaN guard: two earlier passes of mine had a NaN comparator that silently
 * admitted everything, so any metric that comes back non-finite is a hard error here).
 *
 * Run:  esbuild header_audit.ts --bundle --platform=node --format=cjs --outfile=/tmp/hdr.cjs
 *       node /tmp/hdr.cjs [arborRotY]
 */
import { groundHeight, nearestRoadInfo, riverDist, riverHalf, ROADS, LANDMARKS } from './probe_entry';

type Asset = 'garrick_shack' | 'wine_press' | 'harvest_barrels' | 'grape_arbor' | 'defias_raid_camp';
const BOX: Record<Asset, [number, number, number, number]> = {
  garrick_shack: [-2.478, 2.598, -3.784, 0.837], wine_press: [-1.525, 1.785, -0.820, 0.820],
  harvest_barrels: [-0.975, 1.345, -0.727, 0.997], grape_arbor: [-3.710, 3.710, -1.313, 0.920],
  defias_raid_camp: [-1.650, 1.710, -1.554, 0.601] };
const PACK_BOX: [number, number, number, number] = [-1.88, 1.73, -1.26, 1.93];   // shipped defias_camp.glb

const ARBOR_ROT = Number(process.argv[2] || 0.2311);
const OWN_GATE = Number(process.argv[3] || 2.5);
const X0 = Number(process.argv[4] || 96); const X1 = Number(process.argv[5] || 112);
const Z0 = Number(process.argv[6] || 42); const Z1 = Number(process.argv[7] || 68);
const FINAL: Array<[string, Asset, number, number, number, string]> = [
  ['arbor#1', 'grape_arbor', 98.6, 65.9, ARBOR_ROT, 'low'],
  ['arbor#2', 'grape_arbor', 100.8, 71.2, ARBOR_ROT, 'low'],
  ['press', 'wine_press', 96.5, 42.0, 2.9229, 'low'],
  ['barrels#1', 'harvest_barrels', 100.5, 45.5, -0.2187, 'low'],
  ['barrels#2', 'harvest_barrels', 98.0, 38.0, -0.2187, 'full'],
  ['barrels#3', 'harvest_barrels', 100.5, 34.5, -0.2187, 'full'],
  ['barrels#4', 'harvest_barrels', 96.3, 61.0, 2.8966, 'full'],
  ['raid_camp', 'defias_raid_camp', 104.0, 51.5, -0.245, 'low'],
  ['barrels#5', 'harvest_barrels', 107.8, 48.4, -0.245, 'full'],
  ['shack', 'garrick_shack', 96.0, 51.0, -Math.PI / 2, 'low']];

const hull = (x: number, z: number, rot: number, key: Asset): Array<[number, number]> => {
  const [x0, x1, z0, z1] = BOX[key]; const c = Math.cos(rot); const s = Math.sin(rot);
  const p: Array<[number, number]> = [];
  for (const lx of [x0, (x0 + x1) / 2, x1]) for (const lz of [z0, (z0 + z1) / 2, z1]) {
    p.push([x + lx * c + lz * s, z - lx * s + lz * c]); }
  return p;
};
const packRect = (x: number, z: number, rot: number) => {
  const [x0, x1, z0, z1] = PACK_BOX; const c = Math.cos(rot); const s = Math.sin(rot);
  const xs: number[] = []; const zs: number[] = [];
  for (const lx of [x0, x1]) for (const lz of [z0, z1]) { xs.push(lx * c + lz * s); zs.push(-lx * s + lz * c); }
  return { x0: x + Math.min(...xs), x1: x + Math.max(...xs), z0: z + Math.min(...zs), z1: z + Math.max(...zs) };
};
const PACKA = packRect(90, 44, -0.6); const PACKB = packRect(105.5, 64.5, 2.6);   // FormaProps.ts rows
const ROWS = 5; const ROW_LEN = 34; const ROW_PITCH = 2.3; const ROW_OFF = 9.6;
const v = LANDMARKS.vineyard; const road = ROADS.find((q) => q.name === 'vineyard')!;
const a3 = road.pts[road.pts.length - 3]; const b3 = road.pts[road.pts.length - 1];
const yaw = Math.atan2(b3[1] - a3[1], b3[0] - a3[0]);       // Vineyard.ts roadYaw(): row direction = (cos yaw, -sin yaw)
const cc = Math.cos(yaw); const ss = Math.sin(yaw);
const vx = v.x - Math.sin(yaw) * ROW_OFF; const vz = v.z + Math.cos(yaw) * ROW_OFF;
const rowLine = (x: number, z: number) => {
  const dx = x - vx; const dz = z - vz; const lx = dx * cc + dz * ss; const lz = -dx * ss + dz * cc;
  let d = Infinity;
  for (let i = 0; i < ROWS; i++) { const lzr = (i - 2) * ROW_PITCH;
    d = Math.min(d, Math.abs(lx) <= ROW_LEN / 2 ? Math.abs(lz - lzr)
      : Math.hypot(lx - (lx > 0 ? ROW_LEN / 2 : -ROW_LEN / 2), lz - lzr)); }
  return d;
};
const BARN = { x0: 76.5, x1: 91.5, z0: 34, z1: 44 };        // solveBarnSite replayed: site (84,39)
const PROC = { x0: 108.04, x1: 115.96, z0: 56.27, z1: 63.73 };  // Vineyard.ts's procedural camp
const GAPR = (pts: Array<[number, number]>, R: { x0: number; x1: number; z0: number; z1: number }) =>
  Math.min(...pts.map(([px, pz]) => Math.hypot(Math.max(R.x0 - px, px - R.x1, 0), Math.max(R.z0 - pz, pz - R.z1, 0))));
const GAPPP = (p: Array<[number, number]>, q: Array<[number, number]>) =>
  Math.min(...p.map(([ax, az]) => Math.min(...q.map(([bx, bz]) => Math.hypot(ax - bx, az - bz)))));
const fin = (n: number, where: string) => { if (!Number.isFinite(n)) throw new Error('non-finite metric at ' + where); return n; };

/* 1 ─ rotY: does each asymmetric asset face the closest point of the lane, and is the
 *    symmetric arbor's long axis on the trellis-row direction? */
const lanePt = (x: number, z: number) => {
  let best = { d: Infinity, px: 0, pz: 0 };
  for (let i = 0; i < road.pts.length - 1; i++) {
    const p1 = road.pts[i]; const p2 = road.pts[i + 1];
    const ex = p2[0] - p1[0]; const ez = p2[1] - p1[1]; const L = ex * ex + ez * ez;
    const t = Math.max(0, Math.min(1, ((x - p1[0]) * ex + (z - p1[1]) * ez) / L));
    const px = p1[0] + t * ex; const pz = p1[1] + t * ez; const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, px, pz }; }
  return best;
};
console.log(`row direction as a rotY: rotY === yaw === ${yaw.toFixed(4)} rad (mod PI); lane runs (50,44)->(112,60)`);
console.log('=== rotY audit ===');
for (const [nm, key, x, z, rot] of FINAL) {
  if (key === 'grape_arbor') {
    let e = rot - yaw; while (e > Math.PI / 2) e -= Math.PI; while (e < -Math.PI / 2) e += Math.PI;
    console.log(`${nm.padEnd(11)} symmetric tunnel: long axis ${e >= 0 ? '+' : ''}${(e * 57.3).toFixed(1)} deg from the trellis-row direction`);
    continue; }
  const lp = lanePt(x, z);
  const want = Math.atan2(lp.px - x, lp.pz - z) + (key === 'wine_press' ? Math.PI : 0);
  let e = rot - want; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
  console.log(`${nm.padEnd(11)} rotY=${rot.toFixed(4)} front-to-lane=${want.toFixed(4)} off by ${(e * 57.3).toFixed(1)} deg, lane ${lp.d.toFixed(1)} m`);
}

/* 2 ─ clearances per row */
console.log('=== per-row metrics (measured .glb hulls) ===');
const rows = FINAL.map(([nm, key, x, z, rot], i) => {
  const pts = hull(x, z, rot, key);
  const hs = pts.map(([px, pz]) => groundHeight(px, pz));
  const y0 = groundHeight(x, z); const rr = nearestRoadInfo(x, z);
  const own = Math.min(...FINAL.filter((_, j) => j !== i)
    .map(([, k2, x2, z2, r2]) => GAPPP(pts, hull(x2, z2, r2, k2))));
  const o = { nm, x, z, rot, y0, sink: fin(y0 - Math.min(...hs), nm + ' sink'), bury: fin(Math.max(...hs) - y0, nm + ' bury'),
    road: fin(rr.dist - rr.width * 0.5, nm + ' road'), rows: fin(Math.min(...pts.map(([px, pz]) => rowLine(px, pz))), nm + ' rows'),
    barn: fin(GAPR(pts, BARN), nm + ' barn'), proc: fin(GAPR(pts, PROC), nm + ' proc'),
    packA: fin(GAPR(pts, PACKA), nm + ' packA'), packB: fin(GAPR(pts, PACKB), nm + ' packB'),
    own: fin(own, nm + ' own'), spawn: fin(Math.min(Math.hypot(x - 78, z - 52), Math.hypot(x - 112, z - 60), Math.hypot(x - 105, z - 63)), nm + ' spawn'),
    river: fin(riverDist(x, z) - riverHalf(z), nm + ' river') };
  console.log(`${nm.padEnd(11)} (${x},${z}) rotY=${rot.toFixed(4)} y=${y0.toFixed(3)} sink=${o.sink.toFixed(3)} bury=${o.bury.toFixed(3)} `
    + `road=${o.road.toFixed(2)} rows=${o.rows.toFixed(2)} barn=${o.barn.toFixed(2)} proc=${o.proc.toFixed(2)} `
    + `packA=${o.packA.toFixed(2)} packB=${o.packB.toFixed(2)} own=${o.own.toFixed(2)} spawn=${o.spawn.toFixed(1)} river=${o.river.toFixed(1)}`);
  return o;
});
const mx = (k: 'sink' | 'bury') => { const b = rows.slice().sort((p, q) => q[k] - p[k])[0]; return `${b[k].toFixed(3)} m on ${b.nm}`; };
const mn = (k: 'road' | 'rows' | 'barn' | 'proc' | 'own' | 'spawn') => { const b = rows.slice().sort((p, q) => p[k] - q[k])[0]; return `${b[k].toFixed(2)} m (${b.nm})`; };
console.log(`MAX sink ${mx('sink')} · MAX bury ${mx('bury')}`);
console.log(`MIN road ${mn('road')} · MIN row-line ${mn('rows')} · MIN barn ${mn('barn')} · MIN proc-camp ${mn('proc')} · MIN own-prop ${mn('own')} · MIN spawn ${mn('spawn')}`);
console.log(`MIN packA ${mn('packA')} · MIN packB ${mn('packB')}`);

/* 3 ─ the press cluster vs Vineyard.ts's own barn dressing */
const DRESS: Array<[string, number, number, number]> = [['press/vat', 73.9, 40.4, 2.5], ['hay@door', 88.2, 45.3, 1.2],
  ['stackA', 90.4, 32.8, 1.6], ['stackB', 76.8, 33.6, 1.6], ['stackC', 79.8, 67.9, 1.6]];
let dMin = Infinity; let dAt = '';
for (const r of rows.slice(2, 6)) for (const [dn, dx, dz, rad] of DRESS) {
  const g = Math.hypot(r.x - dx, r.z - dz) - rad; if (g < dMin) { dMin = g; dAt = r.nm + ' <-> ' + dn; } }
console.log(`press cluster vs barn dressing: closest ${dMin.toFixed(2)} m (${dAt})`);

/* 4 ─ garrick_shack admissibility scan against the SHIPPED prop set */
console.log(`=== garrick_shack scan x ${X0}..${X1} z ${Z0}..${Z1} step 0.5 (door west): bury<=0.14, sink<=0.08, proc>=1, packA/B>=1.5, own>=OWN_GATE, road>=0.6 ===`);
const admit: Array<{ x: number; z: number; d: number; o: any; fails: string }> = [];
for (let x = X0; x <= X1; x += 0.5) for (let z = Z0; z <= Z1; z += 0.5) {
  const pts = hull(x, z, -Math.PI / 2, 'garrick_shack');
  const hs = pts.map(([px, pz]) => groundHeight(px, pz)); const y0 = groundHeight(x, z);
  const rr = nearestRoadInfo(x, z);
  const own = Math.min(...FINAL.filter((_, j) => j !== 9).map(([, k2, x2, z2, r2]) => GAPPP(pts, hull(x2, z2, r2, k2))));
  const o = { sink: fin(y0 - Math.min(...hs), `shack@${x},${z} sink`), bury: fin(Math.max(...hs) - y0, `shack@${x},${z} bury`),
    road: fin(rr.dist - rr.width * 0.5, `shack@${x},${z} road`), proc: fin(GAPR(pts, PROC), 'proc'),
    pack: fin(Math.min(GAPR(pts, PACKA), GAPR(pts, PACKB)), 'pack'), own: fin(own, `shack@${x},${z} own`) };
  const f: string[] = [];
  if (o.bury > 0.14) f.push('bury>' + o.bury.toFixed(2)); if (o.sink > 0.08) f.push('sink');
  if (o.proc < 1.0) f.push('proc'); if (o.pack < 1.5) f.push('pack'); if (o.own < OWN_GATE) f.push('own ' + o.own.toFixed(2));
  if (o.road < 0.6) f.push('road');
  admit.push({ x, z, d: Math.hypot(x - 112, z - 60), o, fails: f.join(',') });
}
const ok = admit.filter((c) => !c.fails);
ok.sort((p, q) => p.d - q.d);
console.log(`${ok.length} admissible; closest 6 to the (112,60) anchor:`);
for (const c of ok.slice(0, 6)) console.log(`  (${c.x},${c.z}) anchorDist=${c.d.toFixed(1)} sink=${c.o.sink.toFixed(3)} bury=${c.o.bury.toFixed(3)} road=${c.o.road.toFixed(2)} proc=${c.o.proc.toFixed(2)} pack=${c.o.pack.toFixed(2)} own=${c.o.own.toFixed(2)}`);
const near = admit.filter((c) => c.d < 17);
const tally: Record<string, number> = {};
for (const c of near) { const k = c.fails.split(',').filter(Boolean).map((f) => f.split(' ')[0]).sort().join('+') || 'ADMITTED'; tally[k] = (tally[k] || 0) + 1; }
console.log(`cells within 17 m of the anchor: ${near.length}; failure mix: ${JSON.stringify(tally)}`);
const ship = admit.find((c) => c.x === 96 && c.z === 51);
console.log(`shipped row (96,51): sink=${ship!.o.sink.toFixed(3)} bury=${ship!.o.bury.toFixed(3)} road=${ship!.o.road.toFixed(2)} `
  + `proc=${ship!.o.proc.toFixed(2)} pack=${ship!.o.pack.toFixed(2)} own=${ship!.o.own.toFixed(2)} FAILS: ${ship!.fails || 'nothing'}`);
const bestRoad = ok.slice().sort((p, q) => q.o.road - p.o.road)[0];
if (bestRoad) console.log(`  best road clearance among admissible: (${bestRoad.x},${bestRoad.z}) road=${bestRoad.o.road.toFixed(2)} proc=${bestRoad.o.proc.toFixed(2)} pack=${bestRoad.o.pack.toFixed(2)} own=${bestRoad.o.own.toFixed(2)} sink=${bestRoad.o.sink.toFixed(3)}`);
const rank = ok.indexOf(ok.find((c) => c.x === 96 && c.z === 51)!);
console.log(`  rank by closeness to the anchor: ${rank + 1} of ${ok.length}`);
for (const [x, z] of [[112, 60], [107.5, 62]] as Array<[number, number]>) {
  const pts = hull(x, z, -Math.PI / 2, 'garrick_shack');
  const hs = pts.map(([px, pz]) => groundHeight(px, pz)); const y0 = groundHeight(x, z);
  console.log(`anchor variant (${x},${z}): y=${y0.toFixed(3)} bury=${(Math.max(...hs) - y0).toFixed(2)} proc=${GAPR(pts, PROC).toFixed(2)} packB=${GAPR(pts, PACKB).toFixed(2)}`);
}

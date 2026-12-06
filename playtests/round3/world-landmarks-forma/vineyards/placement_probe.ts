/**
 * placement_probe.ts — the coordinate audit for src/world/landmarks/Vineyards.ts.
 *
 * It imports the REAL world math (groundHeight / nearestRoadInfo / riverDist / riverHalf
 * plus the ROADS + LANDMARKS tables) and measures the ten shipped rows using each asset's
 * MEASURED GLB hull (the corner table below is read out of the exported .glb accessors, so
 * roof overhangs are included — a centre-based rectangle hides them and lied to me once).
 * For every row it prints:
 *   sink/bury   ground spread across the rotated hull vs the y:'ground' datum (ctx.y at the
 *               datum point) — this is the floater/clipping audit the world audits demand
 *   road        clearance to the metalled edge of the nearest road (dist - width/2)
 *   rows        nearest hull corner to a procedural trellis row LINE (segment-clamped, so
 *               past a row end it measures to the end post)
 *   barn        hull-to-hull clearance to the barn footprint that Vineyard.ts's own
 *               solveBarnSite picks at runtime (replayed here: it lands at (84,39), rect
 *               x 76.5..91.5 z 34..44 — NOT the (84,26) a buggy first pass reported: the
 *               site solver's tie-break must be distance-to-row-block, and comparing NaN
 *               distances silently keeps the first candidate)
 *   proc        clearance to the procedural Garrick camp footprint in Vineyard.ts
 *   campPack    clearance to the two existing defias_camp instances in FormaProps.ts,
 *               measured against their rotated .glb bounding hulls, not anchor points
 *   selfProps   clearance to the nearest prop of this same pack
 *
 * Run:  npx esbuild placement_probe.ts --bundle --platform=node --format=cjs \
 *         --outfile=/tmp/probe.cjs && node /tmp/probe.cjs
 */
import { groundHeight, nearestRoadInfo, riverDist, riverHalf, ROADS, LANDMARKS } from './probe_entry';

type Asset = 'garrick_shack' | 'wine_press' | 'harvest_barrels' | 'grape_arbor' | 'defias_raid_camp';

/** local-footprint hulls measured from public/models/landmarks/vineyards/*.glb (X0,X1,Z0,Z1) */
const BOX: Record<Asset, [number, number, number, number]> = {
  garrick_shack: [-2.478, 2.598, -3.784, 0.837],
  wine_press: [-1.525, 1.785, -0.820, 0.820],
  harvest_barrels: [-0.975, 1.345, -0.727, 0.997],
  grape_arbor: [-3.710, 3.710, -1.313, 0.920],
  defias_raid_camp: [-1.650, 1.710, -1.554, 0.601],
};
/** shipped defias_camp.glb hull, used for the two existing FormaProps.ts rows */
const PACK_BOX: [number, number, number, number] = [-1.88, 1.73, -1.26, 1.93];

const hull = (x: number, z: number, rot: number, key: Asset) => {
  const [x0, x1, z0, z1] = BOX[key]; const c = Math.cos(rot), s = Math.sin(rot);
  const p: Array<[number, number]> = [];
  for (const lx of [x0, (x0 + x1) / 2, x1]) for (const lz of [z0, (z0 + z1) / 2, z1]) {
    p.push([x + lx * c + lz * s, z - lx * s + lz * c]);
  }
  return p;
};
const packRect = (x: number, z: number, rot: number) => {
  const [x0, x1, z0, z1] = PACK_BOX; const c = Math.cos(rot), s = Math.sin(rot);
  const xs: number[] = []; const zs: number[] = [];
  for (const lx of [x0, x1]) for (const lz of [z0, z1]) { xs.push(lx * c + lz * s); zs.push(-lx * s + lz * c); }
  return { x0: x + Math.min(...xs), x1: x + Math.max(...xs), z0: z + Math.min(...zs), z1: z + Math.max(...zs) };
};
const PACKS = [packRect(90, 44, -0.6), packRect(105.5, 64.5, 2.6)];   // src/world/FormaProps.ts rows

const ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3, ROW_OFF = 9.6;
const v = LANDMARKS.vineyard;
const road = ROADS.find((q) => q.name === 'vineyard')!;
const a = road.pts[road.pts.length - 3], b = road.pts[road.pts.length - 1];
const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);                 // Vineyard.ts roadYaw()
const cc = Math.cos(yaw), ss = Math.sin(yaw);
const vx = v.x - Math.sin(yaw) * ROW_OFF, vz = v.z + Math.cos(yaw) * ROW_OFF;
const rowLine = (x: number, z: number) => {
  const dx = x - vx, dz = z - vz; const lx = dx * cc + dz * ss, lz = -dx * ss + dz * cc;
  let d = Infinity;
  for (let i = 0; i < ROWS; i++) {
    const lzr = (i - 2) * ROW_PITCH;
    d = Math.min(d, Math.abs(lx) <= ROW_LEN / 2 ? Math.abs(lz - lzr)
      : Math.hypot(lx - (lx > 0 ? ROW_LEN / 2 : -ROW_LEN / 2), lz - lzr));
  }
  return d;
};
const BARN = { x0: 76.5, x1: 91.5, z0: 34, z1: 44 };                        // solved site (84,39)
const PROC = { x0: 108.04, x1: 115.96, z0: 56.27, z1: 63.73 };             // Vineyard.ts shack AABB
const SPAWN: Array<[number, number]> = [[78, 52], [112, 60], [105, 63]];   // spawns.ts centres

const rectGap = (pts: Array<[number, number]>, R: { x0: number; x1: number; z0: number; z1: number }) =>
  Math.min(...pts.map(([px, pz]) => Math.hypot(Math.max(R.x0 - px, px - R.x1, 0), Math.max(R.z0 - pz, pz - R.z1, 0))));

const FINAL: Array<[string, Asset, number, number, number, string]> = [
  ['arbor#1', 'grape_arbor', 98.6, 65.9, 2.8966, 'low'],
  ['arbor#2', 'grape_arbor', 100.8, 71.2, 2.8966, 'low'],
  ['press', 'wine_press', 96.5, 42.0, 2.9229, 'low'],
  ['barrels#1', 'harvest_barrels', 100.5, 45.5, -0.2187, 'low'],
  ['barrels#2', 'harvest_barrels', 98.0, 38.0, -0.2187, 'full'],
  ['barrels#3', 'harvest_barrels', 100.5, 34.5, -0.2187, 'full'],
  ['barrels#4', 'harvest_barrels', 96.3, 61.0, 2.8966, 'full'],
  ['raid_camp', 'defias_raid_camp', 104.0, 51.5, -0.245, 'low'],
  ['barrels#5', 'harvest_barrels', 107.8, 48.4, -0.245, 'full'],
  ['shack', 'garrick_shack', 96.0, 51.0, -Math.PI / 2, 'low'],
];

console.log('row block x 58.20..93.40 z 52.97..69.72 (Vineyard.ts frame) | BARN solved = (84,39) '
  + 'rect x 76.5..91.5 z 34..44 | procedural Garrick camp rect x 108.04..115.96 z 56.27..63.73');
let sMax = 0; let bMax = 0; let ownMin = 99; let ownAt = '';
for (let i = 0; i < FINAL.length; i++) {
  const [nm, key, x, z, rot] = FINAL[i];
  const others = FINAL.filter((_, j) => j !== i)
    .map(([, k2, x2, z2, r2]) => hull(x2, z2, r2, k2));
  const pts = hull(x, z, rot, key);
  const hs = pts.map(([px, pz]) => groundHeight(px, pz));
  const y0 = groundHeight(x, z);
  const rr = nearestRoadInfo(x, z);
  const sink = y0 - Math.min(...hs); const bury = Math.max(...hs) - y0;
  const self = Math.min(...others.map((q) => Math.min(...pts.map(([px, pz]) =>
    Math.min(...q.map(([qx, qz]) => Math.hypot(px - qx, pz - qz)))))));
  sMax = Math.max(sMax, sink); bMax = Math.max(bMax, bury);
  if (self < ownMin) { ownMin = self; ownAt = nm; }
  console.log(`${nm.padEnd(11)} (${x},${z}) rotY=${rot.toFixed(4)} y=${y0.toFixed(3)} sink=${sink.toFixed(3)} bury=${bury.toFixed(3)} `
    + `road=${(rr.dist - rr.width * 0.5).toFixed(2)} rows=${Math.min(...pts.map(([px, pz]) => rowLine(px, pz))).toFixed(2)} `
    + `barn=${rectGap(pts, BARN).toFixed(2)} proc=${rectGap(pts, PROC).toFixed(2)} campPack=${Math.min(...PACKS.map((R) => rectGap(pts, R))).toFixed(2)} `
    + `ownProps=${self.toFixed(2)} spawn=${Math.min(...SPAWN.map(([sx, sz]) => Math.hypot(x - sx, z - sz))).toFixed(1)} `
    + `river=${(riverDist(x, z) - riverHalf(z)).toFixed(1)} minTier=${FINAL[i][5]}`);
}
console.log(`MAX sink ${sMax.toFixed(3)} m · MAX bury ${bMax.toFixed(3)} m · closest own-prop pair ${ownMin.toFixed(2)} m (${ownAt})`);

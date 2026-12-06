/**
 * row_frame.ts — prints the ACTUAL trellis-row + vineyard-fence geometry that
 * src/world/Vineyard.ts builds (same constants, same at() mapping, same road yaw), then
 * measures my ten rows against the world-space geometry instead of a reconstruction.
 */
import { groundHeight, ROADS, LANDMARKS } from './probe_entry';

const ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3, ROW_OFF = 9.6;          // Vineyard.ts:28-30
const v = LANDMARKS.vineyard;
const road = ROADS.find((q) => q.name === 'vineyard')!;
const a3 = road.pts[road.pts.length - 3], b3 = road.pts[road.pts.length - 1];
const yaw = Math.atan2(b3[1] - a3[1], b3[0] - a3[0]);
const c = Math.cos(yaw), s = Math.sin(yaw);
const vx = v.x - Math.sin(yaw) * ROW_OFF, vz = v.z + Math.cos(yaw) * ROW_OFF;
const at = (row: number, along: number): [number, number] => {
  const lz = (row - (ROWS - 1) / 2) * ROW_PITCH;
  return [vx + along * c - lz * s, vz + along * s + lz * c];
};
console.log(`LANDMARKS.vineyard = (${v.x},${v.z})  yaw=${yaw.toFixed(4)}  block centre=(${vx.toFixed(2)},${vz.toFixed(2)})`);
for (let r = 0; r < ROWS; r++) {
  const w = at(r, -ROW_LEN / 2), e = at(r, ROW_LEN / 2);
  console.log(`  row ${r}: west end (${w[0].toFixed(1)},${w[1].toFixed(1)}) y=${groundHeight(w[0], w[1]).toFixed(2)}  east end (${e[0].toFixed(1)},${e[1].toFixed(1)}) y=${groundHeight(e[0], e[1]).toFixed(2)}`);
}
const fence = { north: [at(-0.9, -21), at(-0.9, 21)], south: [at(4.9, -21), at(4.9, 21)],
  east: [at(4.9, 21), at(6.7, 21)], west: [at(-0.9, -21), at(-2.7, -21)] };
for (const [n, seg] of Object.entries(fence))
  console.log(`  fence ${n}: (${seg[0][0].toFixed(1)},${seg[0][1].toFixed(1)}) -> (${seg[1][0].toFixed(1)},${seg[1][1].toFixed(1)})`);

const segDist = (x: number, z: number, p: [number, number], q: [number, number]) => {
  const ex = q[0] - p[0], ez = q[1] - p[1]; const L = ex * ex + ez * ez;
  const t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / L));
  return Math.hypot(x - (p[0] + t * ex), z - (p[1] + t * ez));
};
// exact .glb hulls (X0,X1,Z0,Z1) measured out of the exported accessors, as in placement_probe
type Asset = 'garrick_shack' | 'wine_press' | 'harvest_barrels' | 'grape_arbor' | 'defias_raid_camp';
const BOX: Record<Asset, [number, number, number, number]> = {
  garrick_shack: [-2.478, 2.598, -3.784, 0.837], wine_press: [-1.525, 1.785, -0.820, 0.820],
  harvest_barrels: [-0.975, 1.345, -0.727, 0.997], grape_arbor: [-3.710, 3.710, -1.313, 0.920],
  defias_raid_camp: [-1.650, 1.710, -1.554, 0.601] };
const hull = (x: number, z: number, rot: number, key: Asset): Array<[number, number]> => {
  const [x0, x1, z0, z1] = BOX[key]; const cr = Math.cos(rot), sr = Math.sin(rot); const p: Array<[number, number]> = [];
  for (const lx of [x0, (x0 + x1) / 2, x1]) for (const lz of [z0, (z0 + z1) / 2, z1]) p.push([x + lx * cr + lz * sr, z - lx * sr + lz * cr]);
  return p; };
const MINE: Array<[string, Asset, number, number, number]> = [
  ['arbor#1', 'grape_arbor', 98.6, 65.9, 0.2311], ['arbor#2', 'grape_arbor', 100.8, 71.2, 0.2311],
  ['press', 'wine_press', 96.5, 42.0, 2.9229], ['barrels#1', 'harvest_barrels', 100.5, 45.5, -0.2187],
  ['barrels#2', 'harvest_barrels', 98.0, 38.0, -0.2187], ['barrels#3', 'harvest_barrels', 100.5, 34.5, -0.2187],
  ['barrels#4', 'harvest_barrels', 96.3, 61.0, 2.8966], ['raid_camp', 'defias_raid_camp', 104.0, 51.5, -0.245],
  ['barrels#5', 'harvest_barrels', 107.8, 48.4, -0.245], ['shack', 'garrick_shack', 96.0, 51.0, -Math.PI / 2]];
const FENCE_NOTE = `north line has a gate gap on its west half (Vineyard.ts keeps a <= -11.3 open) and the east side is OPEN between the north and south lines - the east polyline only jogs across the outer corner; measured as 4 ideal segments, so a small over-read of coverage is possible near the gate`;
console.log('=== my props vs the REAL row segments (5 x 34 m trellis lines) and fence lines ===');
console.log(FENCE_NOTE);
for (const [nm, key, x, z, rot] of MINE) {
  const pts = hull(x, z, rot, key);
  let dRow = Infinity; let dFence = Infinity; let which = '';
  for (const [px, pz] of pts) {
    for (let r = 0; r < ROWS; r++) { const d = segDist(px, pz, at(r, -ROW_LEN / 2), at(r, ROW_LEN / 2)); if (d < dRow) { dRow = d; which = 'row ' + r; } }
    for (const [fn, seg] of Object.entries(fence)) { const d = segDist(px, pz, seg[0], seg[1]); if (d < dFence) { dFence = d; } }
  }
  const dx = x - vx, dz = z - vz; const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  const row = 2 + lz / ROW_PITCH;
  const inside = Math.abs(lx) <= 21 && row >= -0.9 && row <= 4.9;
  console.log(`${nm.padEnd(11)} (${x},${z}) hull-to-row-segment ${dRow.toFixed(2)} m (nearest ${which}) · hull-to-fence ${dFence.toFixed(2)} m · local a=${lx.toFixed(1)} r=${row.toFixed(2)} => ${inside ? 'INSIDE the fenced block' : 'outside the fence'}`);
}

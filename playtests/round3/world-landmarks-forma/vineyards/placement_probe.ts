import { groundHeight, nearestRoadInfo, ROADS, LANDMARKS } from './probe_entry.ts';
// the FINAL shipped rows (copied from src/world/landmarks/Vineyards.ts)
const T: Array<[string, number, number, number, number, number]> = [
  ['grape_arbor', 99.6, 66.1, 2.8966, 7.42, 1.96],
  ['grape_arbor', 100.8, 71.2, 2.8966, 7.42, 1.96],
  ['wine_press', 90.5, 35.2, 2.9229, 3.20, 1.70],
  ['harvest_barrels', 88.6, 35.4, -0.2187, 2.10, 1.60],
  ['harvest_barrels', 94.4, 33.0, -0.2187, 2.10, 1.60],
  ['harvest_barrels', 93.6, 37.6, -0.2187, 2.10, 1.60],
  ['harvest_barrels', 95.8, 61.6, 2.8966, 2.10, 1.60],
  ['defias_raid_camp', 104.0, 51.5, -0.245, 3.05, 2.35],
  ['harvest_barrels', 107.0, 49.8, -0.245, 2.10, 1.60],
  ['garrick_shack', 107.5, 62.0, -Math.PI / 2, 3.60, 4.40],
];
const ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3, ROW_OFF = 9.6;
const v = LANDMARKS.vineyard; const r = ROADS.find((x) => x.name === 'vineyard')!;
const yaw = Math.atan2(r.pts[4][1] - r.pts[2][1], r.pts[4][0] - r.pts[2][0]);
const c = Math.cos(yaw), s = Math.sin(yaw);
const vx = v.x - Math.sin(yaw) * ROW_OFF, vz = v.z + Math.cos(yaw) * ROW_OFF;
const toLocal = (x: number, z: number) => { const dx = x - vx, dz = z - vz; return [dx * c + dz * s, -dx * s + dz * c]; };
const rowLine = (x: number, z: number) => { const [lx, lz] = toLocal(x, z); let d = Infinity;
  for (let i = 0; i < ROWS; i++) { const lzr = (i - 2) * ROW_PITCH;
    d = Math.min(d, Math.abs(lx) <= ROW_LEN / 2 ? Math.abs(lz - lzr) : Math.hypot(lx - (lx > 0 ? ROW_LEN / 2 : -ROW_LEN / 2), lz - lzr)); } return d; };
const BARN = { x0: 76.25, x1: 91.75, z0: 20.75, z1: 31.25 };
const PROC = { x0: 108.04, x1: 115.96, z0: 56.27, z1: 63.73 };
let sinkMax = 0, buryMax = 0;
for (const [nm, x, z, rot, len, wid] of T) {
  const hl = len / 2, hw = wid / 2, cr = Math.cos(rot), sr = Math.sin(rot);
  const hs: number[] = []; const corners: Array<[number, number]> = [];
  for (const u of [-1, 0, 1]) for (const w of [-1, 0, 1]) {
    const lx = u * hl, lz = w * hw;
    const px = x + lx * cr + lz * sr, pz = z - lx * sr + lz * cr; corners.push([px, pz]); hs.push(groundHeight(px, pz));
  }
  const y0 = groundHeight(x, z), rr = nearestRoadInfo(x, z);
  const sink = y0 - Math.min(...hs), bury = Math.max(...hs) - y0;
  sinkMax = Math.max(sinkMax, sink); buryMax = Math.max(buryMax, bury);
  const barnC = Math.max(BARN.x0 - x, x - BARN.x1, BARN.z0 - z, z - BARN.z1);
  const procC = Math.max(PROC.x0 - x, x - PROC.x1, PROC.z0 - z, z - PROC.z1);
  console.log(`${nm.padEnd(17)} (${x},${z}) rotY=${rot.toFixed(4)} y=${y0.toFixed(3)} sink=${sink.toFixed(3)} bury=${bury.toFixed(3)} ` +
    `roadEdge=${(rr.dist - rr.width * 0.5).toFixed(1)} rowLine=${rowLine(x, z).toFixed(1)} barn=${barnC.toFixed(1)} procShack=${procC.toFixed(1)} ` +
    `pack=${Math.min(Math.hypot(x - 90, z - 44), Math.hypot(x - 105.5, z - 64.5)).toFixed(1)} spawn=${Math.min(Math.hypot(x - 78, z - 52), Math.hypot(x - 112, z - 60), Math.hypot(x - 105, z - 63)).toFixed(1)}`);
}
console.log(`MAX sink ${sinkMax.toFixed(3)} m · MAX bury ${buryMax.toFixed(3)} m`);

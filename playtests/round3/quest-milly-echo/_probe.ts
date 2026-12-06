// _probe.ts — the real-code half of measure_crates.mjs.
// Bundled by esbuild (platform=node) from the repo root and executed by the .mjs harness.
// Nothing here re-implements terrain maths: it calls the SAME functions the shipped game
// calls for grounding (Terrain.groundHeight) and for nav-walkability (the slope test in
// World.cellWalkable is |∇h| over ±1.2 m > 0.95).
import { groundHeight, riverDist, riverHalf, nearestRoadInfo } from '../../../src/world/Terrain';
import { LANDMARKS, ROADS } from '../../../src/data/layout';

export interface Sample {
  x: number; z: number; y: number;
  /** |∇h| over ±1.2 m, the exact quantity World.cellWalkable thresholded at 0.95 */
  slope: number;
  /** row-local frame of the trellis block (along = with the rows, perp = across them) */
  along: number; perp: number;
  /** metres to the nearest trellis-row centreline (canopy cards span ±0.72 of it) */
  dRow: number;
  /** which row line is nearest (0..4) */
  nearestRow: number;
  /** inside the fence ring of the vineyard block? */
  insideFence: boolean;
  /** metres to the nearest of Vineyard.ts's 8 SCENERY crates (same look as a harvest crate) */
  dScenery: number;
  /** metres to the vineyard lane centreline (minus its half-width) */
  roadClear: number;
  /** metres outside the river channel */
  riverClear: number;
  walkable: boolean;
}

export interface Frame {
  /** block centre (world) */
  vx: number; vz: number;
  /** rows direction */
  yaw: number; c: number; s: number;
  rows: number; rowLen: number; rowPitch: number; rowOff: number;
  /** fence extents in the local frame */
  alongMax: number; perpMax: number;
  /** the 8 scenery-crate positions in world space, from the same at(row, along) maths */
  scenery: { x: number; z: number }[];
}

/** The row frame, exactly as src/world/Vineyard.ts builds it (constants come from the harness,
 *  which reads them out of that file's source so a world-lane change shows up as a crash here). */
export function frame(k: { ROWS: number; ROW_LEN: number; ROW_PITCH: number; ROW_OFF: number }): Frame {
  const r = ROADS.find((x) => x.name === 'vineyard') ?? ROADS[0]!;
  const pts = r.pts;
  const a = pts[Math.max(0, pts.length - 3)]!, b = pts[pts.length - 1]!;
  const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const V = LANDMARKS.vineyard;
  const vx = V.x - s * k.ROW_OFF, vz = V.z + c * k.ROW_OFF;
  const toWorld = (along: number, perp: number): [number, number] => [
    vx + along * c - perp * s, vz + along * s + perp * c,
  ];
  const scenery: { x: number; z: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const along = -12 + (i % 4) * 8.5;
    const row = 1 + Math.floor(i / 4);
    const perp = (row - (k.ROWS - 1) / 2) * k.ROW_PITCH;
    const [x, z] = toWorld(along, perp);
    scenery.push({ x, z });
  }
  return {
    vx, vz, yaw, c, s,
    rows: k.ROWS, rowLen: k.ROW_LEN, rowPitch: k.ROW_PITCH, rowOff: k.ROW_OFF,
    alongMax: k.ROW_LEN / 2 + 4, perpMax: ((k.ROWS - 1) / 2 + 0.9) * k.ROW_PITCH,
    scenery,
  };
}

export function toWorld(f: Frame, along: number, perp: number): { x: number; z: number } {
  const [x, z] = [f.vx + along * f.c - perp * f.s, f.vz + along * f.s + perp * f.c];
  return { x: +x.toFixed(2), z: +z.toFixed(2) };
}

export function toLocal(f: Frame, x: number, z: number): { along: number; perp: number } {
  const dx = x - f.vx, dz = z - f.vz;
  return { along: dx * f.c + dz * f.s, perp: dx * -f.s + dz * f.c };
}

export function sample(f: Frame, x: number, z: number): Sample {
  const e = 1.2;
  const slope = Math.hypot(groundHeight(x + e, z) - groundHeight(x - e, z),
    groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
  const l = toLocal(f, x, z);
  const half = (f.rows - 1) / 2;
  let nearestRow = 0, dRow = Infinity;
  for (let r = 0; r < f.rows; r++) {
    const line = (r - half) * f.rowPitch;
    const d = Math.abs(l.perp - line);
    if (d < dRow) { dRow = d; nearestRow = r; }
  }
  let dScenery = Infinity;
  for (const sc of f.scenery) dScenery = Math.min(dScenery, Math.hypot(x - sc.x, z - sc.z));
  const road = nearestRoadInfo(x, z);
  return {
    x: +x.toFixed(2), z: +z.toFixed(2), y: +groundHeight(x, z).toFixed(2),
    slope: +slope.toFixed(3), along: +l.along.toFixed(2), perp: +l.perp.toFixed(2),
    dRow: +dRow.toFixed(2), nearestRow,
    insideFence: Math.abs(l.along) <= f.alongMax && Math.abs(l.perp) <= f.perpMax,
    dScenery: +dScenery.toFixed(2),
    roadClear: +(road.dist - road.width * 0.5).toFixed(2),
    riverClear: +(riverDist(x, z) - riverHalf(z)).toFixed(2),
    walkable: slope <= 0.95,
  };
}

/** Is a spot clear of the canopy band of every row (i.e. NOT sunk inside a trellis)? */
export function inCanopy(f: Frame, s: Sample): boolean {
  // canopy cards are cross-cards 1.45 wide centred on the row line → ±0.72 lateral,
  // and they run the full ROW_LEN; a crate body is ±0.35.
  return s.dRow < 0.72 + 0.35 && Math.abs(s.along) <= f.rowLen / 2 + 0.4;
}

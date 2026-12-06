/**
 * Terrain — analytic Elwynn bowl + a painted ground map.
 *
 * Shape: a wide valley floor (y≈0) ringed by forest ridges that rise to ~26 m, with the
 * Northshire River trench carved through the east side. Everything is one 25.6k-quad
 * heightfield drawn with ONE draw call: a single Lambert material whose map_fragment is
 * swapped for a 3-fetch painted blend (macro baked map × tiling grass detail × tiling
 * paving detail, masked by the baked alpha). That is how you get a hand-painted
 * multitexture floor for less cost than one photo-splat pass.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { VALLEY, RIVER_PATH, RIVER_WIDTH, ROADS, ABBEY, LANDMARKS, WATERFALL } from '../data/layout';
import { lam } from './Kit';
import { mulberry32, cfbm, cnoise, rgba, mixHex, blob, stroke, makeCanvas, toTex, grassDetailTextures } from './ProceduralTextures';

export const HALF = VALLEY.extent / 2; // 200 m
export const SEG = 120;                 // 3.3 m quads: silhouette detail comes from the painted map
export const HSTEP = 1;                 // height sample resolution (m)
export const HRES = Math.round(VALLEY.extent / HSTEP) + 1; // 401

// ---------------------------------------------------------------- shape

function dSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** distance to the river polyline (also used by the water ribbon + nav) */
export function riverDist(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const a = RIVER_PATH[i]!, b = RIVER_PATH[i + 1]!;
    const d = dSeg(x, z, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

/** river half-width at a given z (tapers 4.5 m → 6.5 m downstream) */
export function riverHalf(z: number): number {
  const t = Math.min(1, Math.max(0, (z + 140) / 300));
  return RIVER_WIDTH * 0.5 * (1 + t * 0.42);
}

/** how far along the river (0 = source, 1 = south exit) — drives water UV scroll */
export function riverT(z: number): number {
  return Math.min(1, Math.max(0, (z + 140) / 300));
}

function roadDist(x: number, z: number, idx: number): number {
  const pts = ROADS[idx]!.pts;
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    best = Math.min(best, dSeg(x, z, a[0], a[1], b[0], b[1]));
  }
  return best;
}

/** minimum distance to any road + which road (0 main, 1 plaza, 2 east, 3 farm, 4 mine, 5 vineyard) */
export function nearestRoadInfo(x: number, z: number): { dist: number; idx: number; width: number; cobble: boolean } {
  let best = Infinity, idx = -1;
  for (let i = 0; i < ROADS.length; i++) {
    const d = roadDist(x, z, i);
    if (d < best) { best = d; idx = i; }
  }
  const r = ROADS[idx]!;
  return { dist: best, idx, width: r.width, cobble: r.cobble };
}

/** Rim ridge height: the forest wall around the valley (lore §2 — valley in a fold of hills). */
function rimHeight(x: number, z: number): number {
  const r = VALLEY.rim;
  const dn = (r.n - z), de = (x - r.e), dw = (r.w - x), ds = (z - r.s);
  const out = Math.max(dn, de, dw, ds); // >0 outside the rim ellipse
  if (out <= -46) return 0;
  const t = Math.min(1, Math.max(0, (out + 46) / 62));
  const h = t * t * (3 - 2 * t);
  // two ridges of different height so the north wall reads taller (mine ridge)
  const nBoost = z < r.n + 20 ? 1.28 : 1;
  return h * 26 * nBoost;
}

/** gentle meadow undulation, ±0.75 m, plus a low rise under the abbey terrace */
function meadow(x: number, z: number): number {
  const a = cfbm(x / 62, z / 62, 1, 3, 41) - 0.5;
  const b = cfbm(x / 22, z / 22, 1, 2, 91) - 0.5;
  let h = a * 1.5 + b * 0.7;
  // abbey terrace: site sits ~0.9 m above the plaza approach
  const dAbbey = Math.hypot(x - ABBEY.center.x, z - ABBEY.center.z);
  h += 0.95 * Math.max(0, 1 - dAbbey / 46);
  // east road embankment where it crosses the flood plain. B8: fade it out inside the
  // river channel (max(0,(d-hw)/4)) so it never raises the bed under the water sheet.
  if (z > -22 && z < 12 && x > 44 && x < 130) {
    const dd = riverDist(x, z), hw2 = riverHalf(z);
    h += 0.8 * Math.max(0, 1 - Math.abs(z + 6) / 16) * Math.max(0, Math.min(1, (dd - hw2) / 4));
  }
  return h;
}

/** carve the river trench; returns negative depth contribution */
function riverCut(x: number, z: number): number {
  const d = riverDist(x, z);
  const hw = riverHalf(z);
  if (d > hw + 12) return 0;
  // B8: flat bed out to 0.9·hw then a steeper, deeper wall (-4.3) so the waterline sits a
  // clear ~2 m below the flood plain and the channel actually reads at the crossings.
  const t = Math.min(1, Math.max(0, (d - hw * 0.9) / 12));
  const bank = 1 - t * t * (3 - 2 * t);
  // the falls at the source sit on a lip: raise ground just upstream of WATERFALL
  return -4.3 * bank;
}

// ---------------------------------------------------------------- north gorge (V1-05 / D4)
// NOTES_WATER_BRIDGES §2: the river drops through a NOTCH between two huge rounded granite
// walls. V1-05 said the cliff did not exist at all — the river crawled down a grass slope.
// This is one analytic step: the upstream plateau is raised DROP metres inside a narrow
// notch around the channel (two rounded spurs flank it), and a plunge bowl is scooped out
// below the lip. The River builder reads these constants so the collars/veils fit the rock.
export const FALLS = {
  x: WATERFALL.x, z: WATERFALL.z,
  drop: 7.0,            // cliff step height (V1-05 brief: 6-8 m)
  notchHalf: 6.8,       // full raise within this |dx| of the channel
  wallHalf: 22,         // raise fades to zero (rounded granite wall shoulders)
  slide: 3.4,           // rounded lip: the last metres before the free fall
  poolCz: WATERFALL.z + 5.2, poolR: 13, poolDepth: 2.6,
} as const;

/** river channel centreline x around the gorge (segment (30,-140)→(33,-110)) */
export function gorgeChannelX(z: number): number { return 30 + (z + 140) * 0.1; }

/** 0 outside the gorge, 1 deep inside the notch (shared by carve + paint) */
export function gorgeMask(x: number, z: number): number {
  const dx = Math.abs(x - gorgeChannelX(z));
  if (dx > FALLS.wallHalf || z > FALLS.z + FALLS.poolR + 8 || z < FALLS.z - 40) return 0;
  const lat = 1 - smooth01((dx - FALLS.notchHalf) / (FALLS.wallHalf - FALLS.notchHalf));
  return lat;
}

function smooth01(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/** height contribution of the gorge: plateau above the lip, bowl below it */
function gorgeCut(x: number, z: number): number {
  const lat = gorgeMask(x, z);
  if (lat <= 0) return 0;
  let h = 0;
  // upstream plateau, ramped over `slide` metres into the lip at FALLS.z
  if (z < FALLS.z) {
    const along = smooth01((FALLS.z - z) / FALLS.slide);
    h += FALLS.drop * lat * along;
  }
  // plunge bowl scooped under the lip, dead-centred slightly downstream
  const r = Math.hypot(x - FALLS.x, (z - FALLS.poolCz) * 1.15) / FALLS.poolR;
  if (r < 1.05) h -= FALLS.poolDepth * lat * (1 - smooth01((r - 0.18) / 0.87));
  return h;
}


/** spurs and ridges that close the valley in: Echo Ridge (N, the mine hill), the
 *  west wood ridge along the farm road, and the east bank rise behind the vineyards.
 *  Without these the valley reads as a plain, so this is what makes the place. */
function spurHeight(x: number, z: number): number {
  let h = 0;
  // Echo Ridge: rises steeply north of the mine yard so the mine can be dug into it
  if (z < -88) {
    const t = Math.min(1, (-z - 88) / 36);
    const s = t * t * (3 - 2 * t);
    const lat = Math.max(0, 1 - Math.pow(Math.abs(x - 6) / 96, 2));
    h += 21 * s * lat;
    // a shoulder that hides the kobold camps from the abbey
    h += 5.5 * s * Math.max(0, 1 - Math.pow(Math.abs(x + 34) / 52, 2));
  }
  // west woods along the farm road
  if (x < -78) {
    const t = Math.min(1, (-x - 78) / 46);
    h += 11 * t * t * (1 + 0.35 * Math.sin(z * 0.07));
  }
  // east bank rise behind the vineyards / toward Eastvale
  if (x > 108) {
    const t = Math.min(1, (x - 108) / 40);
    h += 9 * t * t;
  }
  // south shoulder either side of the Goldshire pass
  if (z > 96) {
    const t = Math.min(1, (z - 96) / 34);
    const away = Math.min(1, Math.abs(x - 2) / 46);
    h += 12 * t * t * away;
  }
  return h;
}

/** the height function everything samples (single source of truth) */
export function groundHeight(x: number, z: number): number {
  let h = rimHeight(x, z) + spurHeight(x, z) + meadow(x, z) + riverCut(x, z) + gorgeCut(x, z);
  // keep the plaza / abbey approaches flat enough to walk and to read architecturally
  const dPlaza = Math.hypot(x - ABBEY.plaza.x, z - ABBEY.plaza.z);
  if (dPlaza < 26) {
    const flatY = 0.95;
    h = h * Math.min(1, dPlaza / 26) + flatY * (1 - Math.min(1, dPlaza / 26));
  }
  // vineyard bench (a gentle man-made terrace on the east flood plain)
  const dVin = Math.hypot(x - LANDMARKS.vineyard.x, z - LANDMARKS.vineyard.z);
  if (dVin < 44) h += 0.35 * Math.max(0, 1 - dVin / 44);
  return h;
}

/** baked height cache for cheap heightAt (bilinear) */
export class HeightField {
  readonly data = new Float32Array(HRES * HRES);
  constructor() {
    for (let iz = 0; iz < HRES; iz++) {
      const z = -HALF + iz * HSTEP;
      for (let ix = 0; ix < HRES; ix++) {
        this.data[iz * HRES + ix] = groundHeight(-HALF + ix * HSTEP, z);
      }
    }
  }
  at(x: number, z: number): number {
    const fx = (Math.min(HALF, Math.max(-HALF, x)) + HALF) / HSTEP;
    const fz = (Math.min(HALF, Math.max(-HALF, z)) + HALF) / HSTEP;
    const ix = Math.min(HRES - 2, Math.max(0, Math.floor(fx)));
    const iz = Math.min(HRES - 2, Math.max(0, Math.floor(fz)));
    const tx = fx - ix, tz = fz - iz;
    const d = this.data;
    const a = d[iz * HRES + ix]!, b = d[iz * HRES + ix + 1]!, c = d[(iz + 1) * HRES + ix]!, e = d[(iz + 1) * HRES + ix + 1]!;
    return (a + (b - a) * tx) * (1 - tz) + (c + (e - c) * tx) * tz;
  }
  /** surface normal (finite differences) */
  normal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 1.0;
    const hl = this.at(x - e, z), hr = this.at(x + e, z), hd = this.at(x, z - e), hu = this.at(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }
}

// ---------------------------------------------------------------- painted ground map

const MASK_N = 320;    // mask resolution: 1.25 m per mask cell
const GROUND_PX = 1024; // final map resolution (strokes are painted at this size)

/** Paint the macro ground map + the paving mask that selects the fine detail layer. */
export function bakeGroundMap(hf: HeightField): readonly [THREE.CanvasTexture, THREE.CanvasTexture] {
  const R = mulberry32(2024);
  // ---- 1. mask pass at 1.25 m resolution (the expensive distance fields live here only)
  const mk = makeCanvas(MASK_N);
  const img = mk.c.createImageData(MASK_N, MASK_N);
  const d = img.data;
  const cell = VALLEY.extent / MASK_N;
  // cheap reject tables: river x per row, and road bounding boxes
  const riverX = new Float32Array(MASK_N);
  for (let py = 0; py < MASK_N; py++) {
    const z = -HALF + (py + 0.5) * cell;
    let bx = 0, bd = Infinity;
    for (let i = 0; i < RIVER_PATH.length - 1; i++) {
      const a = RIVER_PATH[i]!, b = RIVER_PATH[i + 1]!;
      if ((z >= a[1] && z <= b[1]) || (z >= b[1] && z <= a[1])) {
        const t = (z - a[1]) / (b[1] - a[1] || 1);
        const x = a[0] + (b[0] - a[0]) * t;
        if (Math.abs(x) < bd) { bd = Math.abs(x); bx = x; }
      }
    }
    riverX[py] = bd === Infinity ? 1e9 : bx;
  }
  for (let py = 0; py < MASK_N; py++) {
    const z = -HALF + (py + 0.5) * cell;
    const nearRiver = Math.abs(riverX[py]) < 1e8;
    for (let pxi = 0; pxi < MASK_N; pxi++) {
      const x = -HALF + (pxi + 0.5) * cell;
      const i = (py * MASK_N + pxi) * 4;
      const y = hf.at(x, z);
      const sx = hf.at(x + 1.2, z) - hf.at(x - 1.2, z);
      const sz = hf.at(x, z + 1.2) - hf.at(x, z - 1.2);
      const slope = Math.hypot(sx, sz) / 2.4;
      const out = Math.max(VALLEY.rim.n - z, x - VALLEY.rim.e, VALLEY.rim.w - x, z - VALLEY.rim.s);

      // meadow tint modulation from height + slope + noise (the base wash is painted below)
      const n1 = cnoise(x * 0.055, z * 0.055, 400, 3);
      const n2 = cnoise(x * 0.017, z * 0.017, 400, 7);
      // W1: less negative bias and more base weight — the meadow floor was mixing 45 %
      // grassShadow, which is what made open grassland read as overcast.
      const sunn = Math.min(1, Math.max(0, n1 * 0.95 + n2 * 0.62 - 0.10 + (y / 26) * 0.14));
      let col = mixHex(mixHex(PAL.grassShadow, PAL.grassBase, 0.66), PAL.grassSun, sunn);
      // W1: steep slopes used to darken toward deep olive, which on a north face the sun never
      // reaches (Echo Ridge from the mine road) went near-black blue-grey and read as a
      // floating dark mass. Steep ground now goes to dry bracken/ochre-rock instead: the slope
      // still reads as slope, but it stays in the sunlit value range.
      if (slope > 0.62) col = mixHex(col, mixHex(PAL.oliveDeep, 0x9a8b62, 0.55), Math.min(0.24, (slope - 0.62) * 0.62));
      let paved = 0;

      // --- rim: forest floor then bare rock on the steep walls
      if (out > -40) {
        const t = Math.min(1, (out + 40) / 44);
        col = mixHex(col, PAL.oliveDeep, t * 0.55);
        const rocky = Math.min(1, Math.max(0, (slope - 0.55) / 0.6));
        if (rocky > 0) {
          const n = 0.5 + 0.5 * cnoise(x * 0.3, z * 0.3, 999, 3);
          col = mixHex(col, mixHex(PAL.stoneShadow, PAL.stoneMid, n * 0.85), rocky * (0.6 + n * 0.35));
        }
      }
      // --- river bed + banks
      if (nearRiver) {
        const rd = riverDist(x, z), hw = riverHalf(z);
        if (rd < hw + 7) {
          const bt = (rd - hw) / 7;
          if (bt < 0.3) col = mixHex(col, mixHex(PAL.dirt, PAL.stoneMid, 0.4), (1 - bt / 0.3) * 0.85);
          else col = mixHex(col, PAL.soil, (1 - bt) * 0.55);
          // V1-05: NO paving-detail dots in the gorge — from the lip to the pool tail the
          // bed is smooth wet granite + pebbles, and the dot lattice there read as a
          // bathroom mat on the falls slope (V1-03 family, worst right here).
          if (z > FALLS.z + FALLS.poolR + 6) paved = Math.max(paved, 0.4 * Math.max(0, 1 - Math.abs(bt)));
        }
      }
      // --- north gorge rock (V1-05): warm sunlit granite on the notch walls and the
      // shelf above the lip; NOTES samples ~#928973 sunlit / #3D4632 shade.
      {
        const gm = gorgeMask(x, z);
        if (gm > 0) {
          const shelf = z < FALLS.z + 3 ? 1 : Math.max(0, 1 - (z - FALLS.z - 3) / 10);
          const gran = mixHex(PAL.stoneMid, 0x928973, 0.55);
          const shade = mixHex(0x3d4632, 0x5b6060, 0.4);
          const rn = 0.5 + 0.5 * cnoise(x * 0.22, z * 0.22, 777, 3);
          const wallRock = Math.max(slope > 0.32 ? (slope - 0.32) * 1.5 : 0, shelf * 0.5);
          const granite = mixHex(shade, gran, rn * shelf + 0.35);
          col = mixHex(col, granite, Math.min(1, wallRock) * gm * (0.55 + rn * 0.4));
          // plunge bowl floor: dark teal-wet stone so the calm pool reads deep
          const pr = Math.hypot(x - FALLS.x, (z - FALLS.poolCz) * 1.15) / FALLS.poolR;
          if (pr < 0.9) col = mixHex(col, mixHex(0x404c4c, 0x374c45, pr), (1 - pr) * 0.8 * gm);
        }
      }
      // --- roads
      // W1 (round 3: "clearer dirt paths"). The old band was 2.4 m wide at 50 % soil, which
      // put the path in the same value range as the dry grass beside it — at playtest
      // distances the farm and mine roads simply vanished. Dirt roads now carry a wider,
      // fully-saturated warm-earth core with a sunlit crown, and only the cobbles stay grey.
      const road = nearestRoadInfo(x, z);
      const half = road.width * 0.5;
      const shoulder = road.cobble ? 2.4 : 3.4;
      if (road.dist < half + shoulder) {
        const m = Math.min(1, (half + shoulder - road.dist) / (shoulder * 0.62));
        const n = 0.55 + 0.45 * cnoise(x * 0.4, z * 0.4, 997, 2);
        const rc = road.cobble
          ? mixHex(PAL.cobble, PAL.stoneLight, n * 0.45)
          : mixHex(mixHex(PAL.dirt, PAL.soil, n * 0.34), 0xc0a163, (1 - n) * 0.5);
        col = mixHex(col, rc, m);
        // W1: only STONE surfaces write the paving mask. The paving detail is a mortar lattice,
        // and any nonzero dirt-road weight painted it onto every track in the valley - the mine
        // road read as grey cobble at every playtest distance. A dirt road is now pure baked
        // earth with the grass grain's brightness mottling over it.
      }
      // --- farm plots (tilled rows)
      if (Math.abs(x - LANDMARKS.farmPlots.x) < 21 && z > 29 && z < 59) {
        const rows = Math.sin((z - 29) * 2.0) * 0.5 + 0.5;
        col = mixHex(col, mixHex(PAL.soil, PAL.mapBrown, rows), 0.74);
        // (W1: no paving mask - tilled earth, see the roads comment)
      }
      // --- vineyard rows
      const dvx = x - LANDMARKS.vineyard.x, dvz = z - LANDMARKS.vineyard.z;
      if (Math.abs(dvx) < 27 && Math.abs(dvz) < 23) {
        if (Math.sin((dvx * 0.94 + dvz * 0.34)) > 0.15) {
          col = mixHex(col, mixHex(PAL.soil, PAL.mapBrown, 0.25), 0.7);
          // (W1: no paving mask - gravel between vine rows is earth)
        }
      }
      // --- trampled earth
      for (const s of SCARS) {
        const dd = Math.hypot(x - s[0], z - s[1]);
        if (dd < s[2]) {
          const m = (1 - dd / s[2]) * s[3];
          col = mixHex(col, s[4], m);
          // (W1: no paving mask - trampled earth stays earth)
        }
      }
      d[i] = (col >> 16) & 255; d[i + 1] = (col >> 8) & 255; d[i + 2] = col & 255;
      d[i + 3] = Math.round(Math.min(1, paved) * 255);
    }
  }
  // ---- 1b. THE ALPHA CHANNEL WAS DOUBLY BOUND (W1, the actual root cause of "the valley reads
  // overcast/flat"). The loop above parks the paving mask in alpha, but this same canvas is then
  // drawImage'd over the grassBase fill — and source-over composites BY ALPHA. So every texel that
  // was not paved (the entire valley floor, every road once the mask stopped being written) was
  // transparent and silently fell back to the flat base fill: the baked meadow gradient, the slope
  // bracken, the road earth and the tilled plots were all computed and then thrown away. The mask is
  // lifted out into its own array first, then the colour canvas is made opaque as it always should
  // have been.
  const maskVals = new Uint8ClampedArray(MASK_N * MASK_N);
  for (let i = 0; i < MASK_N * MASK_N; i++) {
    maskVals[i] = d[i * 4 + 3]!;
    d[i * 4 + 3] = 255;
  }
  mk.c.putImageData(img, 0, 0);

  // ---- 2. the paving mask goes into its own opaque texture (never an alpha channel)
  const mkMask = makeCanvas(MASK_N);
  {
    const mi = mkMask.c.createImageData(MASK_N, MASK_N);
    for (let i = 0; i < MASK_N * MASK_N; i++) {
      const p = maskVals[i]!;
      mi.data[i * 4] = p; mi.data[i * 4 + 1] = p; mi.data[i * 4 + 2] = p; mi.data[i * 4 + 3] = 255;
    }
    mkMask.c.putImageData(mi, 0, 0);
  }
  const maskTex = toTex(mkMask.canvas);
  maskTex.wrapS = maskTex.wrapT = THREE.ClampToEdgeWrapping;

  // ---- 3. upscale the colour mask to the final canvas (bilinear), then hand-stroke on top
  const out2 = makeCanvas(GROUND_PX);
  out2.c.imageSmoothingEnabled = true;
  out2.c.imageSmoothingQuality = 'high';
  // first an opaque base so bilinear upscaling has something to blend against
  out2.c.fillStyle = css2(PAL.grassBase); out2.c.fillRect(0, 0, GROUND_PX, GROUND_PX);
  out2.c.drawImage(mk.canvas, 0, 0, MASK_N, MASK_N, 0, 0, GROUND_PX, GROUND_PX);
  const c = out2.c;
  const scale = GROUND_PX / VALLEY.extent;
  const wpx = (w: number) => (w + HALF) * scale;
  c.save();
  c.globalAlpha = 0.5;
  for (let i = 0; i < 420; i++) {
    const r = ROADS[Math.floor(R() * ROADS.length)]!;
    const t = R() * (r.pts.length - 1);
    const i0 = Math.min(r.pts.length - 2, Math.floor(t));
    const f = t - i0;
    const a = r.pts[i0]!, b = r.pts[i0 + 1]!;
    const x = wpx(a[0] + (b[0] - a[0]) * f), y = wpx(a[1] + (b[1] - a[1]) * f);
    const off = (R() - 0.5) * r.width * scale;
    stroke(c, x + off, y + off, 6 + R() * 22, (R() - 0.5) * 0.35, 2 + R() * 4, rgba(r.cobble ? PAL.stoneShadow : PAL.mapBrown, 0.4));
  }
  c.globalAlpha = 0.42;
  for (let i = 0; i < 900; i++) { // meadow litter: tufts + flower dots at final resolution
    const x = R() * GROUND_PX, y = R() * GROUND_PX;
    stroke(c, x, y, 3 + R() * 6, -1.5 + (R() - 0.5), 1.6, rgba(R() < 0.5 ? PAL.grassSun : PAL.oliveDeep, 0.7));
  }
  c.globalAlpha = 0.85;
  for (let i = 0; i < 260; i++) { // flowers only on green (cheap check against the mask)
    const x = R() * GROUND_PX, y = R() * GROUND_PX;
    const a = c.getImageData(x | 0, y | 0, 1, 1).data;
    if (a[3] > 120) continue;
    blob(c, x, y, 2 + R() * 2.4, rgba(R() < 0.4 ? PAL.stormwindGold : 0xf2f2ee, 0.85));
  }
  c.restore();
  const tex = toTex(out2.canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; // the map covers exactly the terrain
  return [tex, maskTex] as const;
}

function css2(hex: number): string { return '#' + hex.toString(16).padStart(6, '0'); }

/** [x, z, radius, strength, colour] trampled/scared earth patches */
const SCARS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [ABBEY.gate.x, ABBEY.gate.z, 10, 0.7, PAL.dirt],
  [ABBEY.plaza.x, ABBEY.plaza.z, 15, 0.35, PAL.cobble],
  [LANDMARKS.spawn.pos.x, LANDMARKS.spawn.pos.z, 8, 0.66, PAL.dirt],
  [LANDMARKS.mineEntrance.x, LANDMARKS.mineEntrance.z + 5, 13, 0.72, PAL.soil],
  [LANDMARKS.southGate.x, LANDMARKS.southGate.z, 9, 0.62, PAL.dirt],
  [ABBEY.graveyard.x, ABBEY.graveyard.z, 10, 0.6, PAL.soil],
  [LANDMARKS.koboldCampA.x, LANDMARKS.koboldCampA.z, 14, 0.6, PAL.soil],
  [LANDMARKS.koboldCampB.x, LANDMARKS.koboldCampB.z, 13, 0.6, PAL.soil],
  [LANDMARKS.eagan.x, LANDMARKS.eagan.z, 8, 0.5, PAL.dirt],
  [LANDMARKS.vineyard.x + 6, LANDMARKS.vineyard.z + 8, 12, 0.5, PAL.soil],
];

// ---------------------------------------------------------------- terrain mesh + material

export function buildTerrain(ground: THREE.CanvasTexture, paved: THREE.CanvasTexture): THREE.Mesh {
  const g = new THREE.PlaneGeometry(VALLEY.extent, VALLEY.extent, SEG, SEG);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, groundHeight(x, z));
    uv.setXY(i, (x + HALF) / VALLEY.extent, (z + HALF) / VALLEY.extent);
  }
  g.computeVertexNormals();
  const { grassD, paveD } = grassDetailTextures();
  const mat = lam('terrain', { color: 0xffffff, map: ground });
  injectSplat(mat, grassD, paveD, paved);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'terrain';
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Swap map_fragment for a painted blend: macro map (RGB colour, A = paving mask)
 * multiplied by two tiling detail maps. Keeps MeshLambert's lighting + fog intact
 * and costs three texture fetches for the whole 400 × 400 m valley — one draw call.
 */
/**
 * Grain statistics for a detail map, measured from the map's own canvas: `gain` puts its mean
 * luminance at 1.0 and `k` rescales its relative (mean-normalised) contrast to `targetDev`, so
 * the shader modulates the baked map's BRIGHTNESS by a known, visible amount instead of
 * multiplying in the detail's own hue and average darkness.
 */
function grainStats(t: THREE.Texture, targetDev: number): { gain: number; k: number } {
  const img = t.image as HTMLCanvasElement | ImageBitmap | undefined;
  // The shader samples these maps in LINEAR space (toTex tags them SRGBColorSpace, three
  // decodes on fetch) and weighs the channels equally, so the statistics have to be measured in
  // that same space with those same weights. Measuring in canvas units puts the mean about 1.6x
  // too high and silently pins the whole grain at its floor - which is how a detail pass ends up
  // a quarter darker than the build it replaced.
  const eotf = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  try {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const k = c.getContext('2d', { willReadFrequently: true })!;
    k.drawImage(img as CanvasImageSource, 0, 0, 64, 64);
    const d = k.getImageData(0, 0, 64, 64).data;
    let m = 0, m2 = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = (eotf(d[i] / 255) + eotf(d[i + 1] / 255) + eotf(d[i + 2] / 255)) / 3;
      m += l; m2 += l * l; n++;
    }
    m /= n; m2 /= n;
    const std = Math.sqrt(Math.max(0, m2 - m * m));
    const rel = m > 0.005 ? std / m : 0;
    return { gain: 1 / Math.max(0.02, m), k: rel > 1e-3 ? targetDev / rel : 1 };
  } catch {
    return { gain: 1, k: 1 };
  }
}

function injectSplat(mat: THREE.MeshLambertMaterial, grassD: THREE.Texture, paveD: THREE.Texture, paved: THREE.Texture): void {
  const gs = grainStats(grassD, 0.20);
  const ps = grainStats(paveD, 0.16);
  mat.userData.grain = gs;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrassD = { value: grassD };
    sh.uniforms.uPaveD = { value: paveD };
    sh.uniforms.uPaveMask = { value: paved };
    sh.uniforms.uGrassGain = { value: gs.gain };
    sh.uniforms.uGrassK = { value: gs.k };
    sh.uniforms.uPaveGain = { value: ps.gain };
    sh.uniforms.uPaveK = { value: ps.k };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTUv = transformed.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTUv;\nuniform sampler2D uGrassD;\nuniform sampler2D uPaveD;\nuniform sampler2D uPaveMask;\n'
        + 'uniform float uGrassGain;\nuniform float uGrassK;\nuniform float uPaveGain;\nuniform float uPaveK;\n'
        + '// W1: a detail layer contributes its BRIGHTNESS only. dot() takes its luminance, the\n'
        + '// gain puts the map mean at 1, k sets how hard that grain bites. Hue stays the baked\n'
        + '// map\'s business - multiplying raw detail RGB in is what greyed the whole valley.\n'
        + 'float grain(vec3 d, float gain, float k) { return clamp(1.0 + (dot(d, vec3(0.333333)) * gain - 1.0) * k, 0.52, 1.55); }')
      .replace('#include <map_fragment>', `
        vec4 gnd = texture2D( map, vMapUv );
        float paved = texture2D( uPaveMask, vMapUv ).r;
        // W1 (round 3, the real "overcast" mechanism): both detail layers used to be multiplied
        // in at raw RGB, so the ground was map × detail-hue × detail-darkness. The grass detail
        // averages about 0.5 luminance, which dragged every baked colour down with it, and it
        // leans green, which greyed warm earth — a sunlit ochre road came out the same value as
        // a wet slate path. The grain is now a mean-1 brightness modulator.
        // branch, do not blend: on a software rasteriser a coherent branch saves a fetch
        vec3 paint;
        if (paved < 0.5) {
          paint = gnd.rgb * grain( texture2D( uGrassD, vTUv * 0.42 ).rgb, uGrassGain, uGrassK ) * 0.70;
          if (paved > 0.06) {
            paint *= mix( vec3(1.0), vec3( grain( texture2D( uPaveD, vTUv * 1.05 ).rgb, uPaveGain, uPaveK ) ), paved * 1.25 );
          }
        } else {
          paint = gnd.rgb * grain( texture2D( uPaveD, vTUv * 1.05 ).rgb, uPaveGain, uPaveK ) * 0.75;
        }
        diffuseColor.rgb = paint;
      `);
  };
  mat.customProgramCacheKey = () => 'northshire-terrain-splat';
}


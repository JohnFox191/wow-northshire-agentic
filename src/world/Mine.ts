/**
 * Echo Ridge Mine (lore §2/§5, NOTES_MINE_CAMPS §1.2–§1.3): a rock cut at the foot of the
 * north ridge, with the mine mouth built as the canon reads it — a **steep cross-gable timber
 * long-house half-buried in the hillside** (maroon shingles #77392C, blue-grey ore seam
 * #374658 breaking out above the roof, pale ash-grey spoil apron #6E7B84 fanning out to the
 * valley, narrow-gauge rails running dead-centre down the apron and dying in a derailed cart).
 * Behind the mouth a bent ~30 m drift descends continuously into the Laborer chamber, so the
 * walk-in route for 'Skirmish at Echo Ridge' works and the interior never surfaces through
 * the ridge (V1-10).
 *
 * V0-01 fix: the cave shell no longer binds the shared 14-tile atlas with metre UVs (that is
 * what painted grass/water/wood across every face). It now uses its own single-tile slate-blue
 * cave-rock texture, tiled by world metres.
 */
import * as THREE from 'three';
import { LANDMARKS } from '../data/layout';
import { Kit, lam, geoGable, geoSphere, geoCyl, geoQuad } from './Kit';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { groundHeight } from './Terrain';
import { caveRockTexture, shingleTexture, spoilTexture } from './ProceduralTextures';

/** corridor polyline from the portal into the chamber, with the floor it stands on */
const TUN_PATH: Array<[number, number]> = (() => {
  const e = LANDMARKS.mineEntrance, inn = LANDMARKS.mineInterior;
  return [[e.x, e.z - 1.2], [e.x - 0.8, e.z - 7], [e.x - 2.5, e.z - 13], [e.x + 1.5, inn.z + 6], [inn.x, inn.z + 5.6]];
})();
/** metres of continuous descent, mouth floor → chamber floor (V0-01: was a 26 m discontinuity) */
const TUN_DESCENT = 6.5;
const TUN_LEN = (() => { let L = 0; for (let i = 0; i < TUN_PATH.length - 1; i++) L += Math.hypot(TUN_PATH[i + 1]![0] - TUN_PATH[i]![0], TUN_PATH[i + 1]![1] - TUN_PATH[i]![1]); return L; })();
/** the floor the portal threshold sits on, and the terminal floor of the chamber */
const MOUTH_FLOOR = groundHeight(TUN_PATH[0]![0], TUN_PATH[0]![1]) + 0.05;
const END_FLOOR = MOUTH_FLOOR - TUN_DESCENT;
/** where the drift is buried: the portal plane */
const PORTAL_X = LANDMARKS.mineEntrance.x;
const PORTAL_Z = LANDMARKS.mineEntrance.z - 1.2;

/** Half-width of the mapped cave AIR. It starts at the timber portal's clear opening and opens
 *  out into a worked drift once the corridor is buried in the cut (s ≥ 5 m). The nav grid is
 *  baked straight off this footprint, so it has to be at least half the visible corridor. */
const AIR_HW_MOUTH = 2.05, AIR_HW_FULL = 2.9, TAPER_S0 = 5, TAPER_S1 = 10.5;
const airHwAtS = (s: number): number =>
  AIR_HW_MOUTH + (AIR_HW_FULL - AIR_HW_MOUTH) * Math.min(1, Math.max(0, (s - TAPER_S0) / (TAPER_S1 - TAPER_S0)));

/** Arc length at which the descent has to be finished: the chamber's SOUTH DOORWAY, measured
 *  off the polyline (24.96 m of the 25.35 m path), not guessed. The old DESCENT_S=24 guess and
 *  the TUN_LEN ramp the floor actually used differed by 0.106 m at the doorway. */
const DESCENT_S = (() => {
  const zDoor = LANDMARKS.mineInterior.z + 5.7;
  let acc = 0;
  for (let i = 0; i < TUN_PATH.length - 1; i++) {
    const [, az] = TUN_PATH[i]!, [, bz] = TUN_PATH[i + 1]!;
    const [ax, bx] = [TUN_PATH[i]![0], TUN_PATH[i + 1]![0]];
    const seg = Math.hypot(bx - ax, bz - az);
    if (az !== bz && (az - zDoor) * (bz - zDoor) <= 0) return acc + seg * (az - zDoor) / (az - bz);
    acc += seg;
  }
  return TUN_LEN;
})();
/** One floor bay of the drift. The visible floor slabs in buildTunnel are built at exactly
 *  these heights, so feet and rock coincide; the old drift laid ONE flat slab per polyline
 *  segment (up to 0.76 m off the analytic ramp) while heightAt walked a smooth incline. */
/** Brightness gain on the mine's own rock (see buildMine): 1.0 shipped an albedoMean of 0.236. */
const CAVE_ROCK_GAIN = 1.95;

const BAY = DESCENT_S / Math.max(1, Math.round(DESCENT_S / 0.9));
/** Which bay's lantern card carries the drift's PointLight: the card nearest 40% down the
 *  drift (just past the first bend). Kept on the same 8-bay rhythm as the cards themselves. */
const LIT_LANTERN_B = 4 + 8 * Math.max(0, Math.round((TUN_LEN * 0.4 - 4 * BAY) / (8 * BAY)));

/** Clear HEIGHT of the mine air; the chamber is a taller worked-out stope than the drift. */
/**
 * Crown height above the drift floor. 2.65 matched the portal's clear opening exactly, which is
 * correct for a ducking adit but leaves no room for the follow camera: PlayerAvatar forces
 * camDist 3.9 in a kind-2 interior and puts the eye at feet + EYE(1.55) + 0.35 + 3.9·sin(pitch)
 * ≈ feet + 3.24 m, so at 2.65 the camera has been *above the roof* for the whole drift — the
 * first four metres of any walk-in read as a screenful of rock (measured: frames f0030/f0034 of
 * the round-3 after recording). 3.3 keeps it a low timbered shaft, stays under the porch's open
 * volume (mineHillAt clears the mouth to MOUTH_FLOOR + 3.3) and under the `mineCeilAt > 4` line
 * World uses to tell the drift from the chamber, and the portal opening is raised with it so the
 * roof still sits just above the frame instead of a metre behind it.
 */
export const TUN_CEIL = 3.3;
const CHAMBER_CEIL = 5.6;
/** Laborer chamber analytic box (its walls are drawn at ±6.1/±5.7 — see buildTunnel) */
const CHAMBER_HW = 6.2, CHAMBER_HD = 5.7;

/** Floor height at arc length s: the height of the BAY you are standing in, which is the height
 *  the floor slab under you was built at. Bottoms out at DESCENT_S = the chamber doorway, so
 *  the corridor meets the chamber floor with no step and stops descending under the walls. */
export const tunFloorAtS = (s: number): number =>
  MOUTH_FLOOR - TUN_DESCENT * Math.min(1, (Math.floor(s / BAY) * BAY) / DESCENT_S);

/**
 * Where (x,z) falls on the drift: arc length s from the portal + distance d from the
 * centreline, or null. `z > PORTAL_Z` is refused outright: the polyline's round START CAP used
 * to hang 2.1 m of MOUTH_FLOOR out into the yard, so heightAt lifted the player 1.38 m above
 * the apron two metres before the door even began (QA's "threshold snag").
 */
function tunProj(x: number, z: number): { s: number; d: number } | null {
  if (z > PORTAL_Z) return null;
  let best = Infinity, s = 0, acc = 0;
  for (let i = 0; i < TUN_PATH.length - 1; i++) {
    const [ax, az] = TUN_PATH[i]!, [bx, bz] = TUN_PATH[i + 1]!;
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t, pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    const seg = Math.hypot(dx, dz);
    if (d < best) { best = d; s = acc + seg * t; }
    acc += seg;
  }
  return { s, d: best };
}

/**
 * The mapped cave AIR at (x,z) — the drift or the Laborer chamber — with its floor and clear
 * height, or null in the open. THIS is what World.cellWalkable bakes the nav grid from: the
 * nav lattice is 2 m, so the footprint it reads has to be the corridor you can actually see,
 * not a 2.1 m ribbon down the middle of it (the old footprint put the walkable drift in one
 * column of cells and left (8,-108) — dead centre of the drift — un-bakeable).
 */
export function mineAirAt(x: number, z: number): { s: number; d: number; floor: number; ceil: number } | null {
  const inn = LANDMARKS.mineInterior;
  if (Math.abs(x - inn.x) < CHAMBER_HW && Math.abs(z - inn.z) < CHAMBER_HD) {
    return { s: DESCENT_S, d: 0, floor: END_FLOOR, ceil: CHAMBER_CEIL };
  }
  const p = tunProj(x, z);
  if (!p || p.d > airHwAtS(p.s)) return null;
  return { s: p.s, d: p.d, floor: tunFloorAtS(p.s), ceil: TUN_CEIL };
}

/**
 * The nav lattice is a 2 m grid (World NAV_STEP) and isWalkable(x,z) answers for the WHOLE cell
 * whose bake point sits down-left of you, so a cell the mine makes walkable can stand you up to
 * 2·√2 = 2.83 m outside the drift's air — out there the raw heightfield is the ridge 12-29 m
 * over your head. That is the "heightAt breaks inside the drift" launch (and the stall in front
 * of it). Anywhere you stand in a cell the mine claimed, the answer is the drift's own floor at
 * YOUR position: continuous with the air (same formula, no step), and never the ridge.
 *
 * It is keyed off the same lattice World bakes, so it claims exactly the cells the nav can put
 * you in and no others — the bench on the hillside above the mine keeps its own ground.
 */
function shadowFloor(x: number, z: number): number | null {
  if (z > PORTAL_Z) return null;                       // the yard keeps its own apron
  const cell = mineAirAt(2 * Math.floor(x / 2), 2 * Math.floor(z / 2));
  if (!cell) return null;
  const p = tunProj(x, z);
  return p ? tunFloorAtS(p.s) : cell.floor;
}

/** If (x,z) is inside the mine interior, the walkable floor height there; else null. */
export function tunnelFloor(x: number, z: number): number | null {
  const a = mineAirAt(x, z);
  if (a) return a.floor;
  return shadowFloor(x, z);
}

/** Clear HEIGHT of the mine air at (x,z) (0 outside the shell) — lets the camera choose a
 *  short arm in the 2.65 m drift and a normal one in the 5.6 m worked-out stope. */
export function mineCeilAt(x: number, z: number): number {
  const a = mineAirAt(x, z);
  if (a) return a.ceil;
  return shadowFloor(x, z) !== null ? TUN_CEIL : 0;
}

/** Floor of the mine air space (drift or chamber) containing (x,y,z), or null. W1b camera fix.
 *  The chamber box is the INTERIOR faces (walls at ±6.1/±5.7 are solid) + the drift doorway. */
export function mineRoomAt(x: number, y: number, z: number): number | null {
  const inn = LANDMARKS.mineInterior;
  if (Math.abs(x - inn.x) < 5.8 && Math.abs(z - inn.z) < 5.4) {
    if (y >= END_FLOOR - 0.6 && y <= END_FLOOR + CHAMBER_CEIL + 0.3) return END_FLOOR;
    return null;
  }
  if (Math.abs(x - inn.x) < 3.0 && z > inn.z - 6.0 && z < inn.z + 6.0) {
    if (y >= END_FLOOR - 0.6 && y <= END_FLOOR + CHAMBER_CEIL + 0.3) return END_FLOOR;
  }
  const p = tunProj(x, z);
  if (!p) return null;
  const f = tunnelFloor(x, z);            // the drift air, or the drift floor of the nav cell you are in
  if (f === null) return null;
  if (y < f - 0.55 && p.s > 3) return null;
  if (y > f + TUN_CEIL + 0.7) return null;
  return f;
}

/**
 * True when (x,y,z) sits in the solid geometry around the mine that the follow-camera must
 * not cross: the timbered long-house over the adit (minus its open porch/portal). The rock
 * itself needs no encoding — World.camAnchorFor breaks the march on the heightfield there.
 */
export function mineHillAt(x: number, y: number, z: number): boolean {
  const dx = Math.abs(x - PORTAL_X);
  const inHouse = dx <= 5.4 && z <= PORTAL_Z + 1.15 && z >= PORTAL_Z - 8.6 && y >= MOUTH_FLOOR - 0.4 && y <= MOUTH_FLOOR + 7.9;
  if (!inHouse) return false;
  // the open mouth + the porch the player walks through: |x| clear, up to lintel height
  if (dx <= 1.95 && y <= MOUTH_FLOOR + 3.3 && z >= PORTAL_Z - 7.4) return false;
  return true;
}

/** flattened blob of an arbitrary material (boulders, spoil lobes, ore seam) — Kit.sphereT
 *  with an explicit single-tile material so it can never hit the shared atlas. */
function blobOf(k: Kit, mat: THREE.Material, tilePx: number, r: number, xf: { p?: number[]; s?: number[]; r?: number[] }, ws = 8, hs = 6, tint = 1): void {
  const g = geoSphere(r, ws, hs);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * Math.PI * r) / tilePx, uv.getY(i) * (Math.PI * r) / tilePx);
  k.add(g, mat, xf as never, tint);
}

export function buildMine(ctx: Ctx, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  g.name = 'mine';
  const k = new Kit();
  const e = LANDMARKS.mineEntrance;
  const inn = LANDMARKS.mineInterior;

  // ---- dedicated single-tile materials (never the shared atlas — see header) -------------
  // ATMOSPHERE-LANE FOLD-IN (measured, routed through the coordinator): caveRockTexture's
  // albedoMean is 0.236 — roughly a fifth of the grass outside — and the seam carried a cool
  // #a9bccf tint on top, so the drift read as painted black at any sun position and the
  // lanterns below had nothing to light. Colour components ABOVE 1 are legal in three and
  // simply scale the map, so the gain lives here rather than in ProceduralTextures.ts (not
  // this lane's file): R>G>B keeps it a warm Elwynn sandstone grey instead of a blue cast.
  const caveRock = lam('mineCaveRock', { map: caveRockTexture() });
  caveRock.color.setRGB(CAVE_ROCK_GAIN, CAVE_ROCK_GAIN * 0.89, CAVE_ROCK_GAIN * 0.75);
  const shingle = lam('mineShingle', { map: shingleTexture() });
  const spoil = lam('mineSpoil', { map: spoilTexture() });
  const seam = lam('mineSeam', { map: caveRockTexture() });
  seam.color.setRGB(CAVE_ROCK_GAIN * 0.72, CAVE_ROCK_GAIN * 0.66, CAVE_ROCK_GAIN * 0.62);
  const timber = mats.plankDark;
  const timberPale = mats.plank;

  // ---- rock cut: the hill opened into, + the canon blue-grey ore seam above the roof -----
  const cuts: Array<[number, number, number, number, number]> = [
    [e.x - 5.6, e.z - 6.5, 6.0, 6.4, 0.98],
    [e.x + 5.4, e.z - 7.5, 6.4, 7.0, 1.04],
    [e.x + 0.2, e.z - 12.0, 9.0, 7.2, 1.1],
  ];
  for (const [cx, cz, r, h, tint] of cuts) {
    blobOf(k, seam, 2.6, r, { p: [cx, groundHeight(cx, cz) + h * 0.24, cz], s: [1, h / r, 1.05], r: [0.08, Math.random(), 0.05] }, 9, 6, tint * 1.35);
  }
  // the seam band itself: a slate-blue shelf where the ore breaks through the ochre hill
  for (let i = 0; i < 5; i++) {
    const bx = e.x - 6 + i * 3.1, bz = e.z - 9.6 - (i % 2) * 2.2;
    blobOf(k, seam, 2.2, 2.4 + (i % 3) * 0.7, { p: [bx, groundHeight(bx, bz) + 1.1, bz], s: [1.5, 0.5, 1.1], r: [0, i * 0.7, 0.05] }, 8, 5, 1.15 + (i % 3) * 0.15);
  }

  // ---- spoil apron: pale ash-grey tailings fan, cooler than any dirt in the valley -------
  // Low lobes only: their crowns stay within ~0.12 m of the analytic ground so the player
  // never walks inside the apron (the natural grade is already the ramp up to the mouth).
  const lobes: Array<[number, number, number]> = [
    [e.x, e.z + 1.6, 3.6], [e.x - 2.6, e.z + 3.8, 3.0], [e.x + 2.8, e.z + 4.2, 3.2],
    [e.x - 1.2, e.z + 6.2, 2.6], [e.x + 1.8, e.z + 6.8, 2.4], [e.x + 4.4, e.z + 2.4, 2.2],
    [e.x - 4.4, e.z + 2.0, 2.1], [e.x + 0.6, e.z + 8.6, 2.0], [e.x - 3.2, e.z + 8.2, 1.7],
  ];
  for (const [lx, lz, lr] of lobes) {
    blobOf(k, spoil, 2.0, lr, { p: [lx, groundHeight(lx, lz) - lr * 0.9, lz], s: [1, 0.13, 0.82], r: [0, (lx + lz) * 0.7, 0] }, 9, 5, 1);
  }
  for (let i = 0; i < 22; i++) { // shot rock scattered down the apron
    const a = Math.random() * Math.PI * 2, rr = 3 + Math.random() * 11;
    const x = e.x + Math.cos(a) * rr, z = e.z + 3 + Math.sin(a) * rr * 0.7;
    blobOf(k, caveRock, 1.6, 0.3 + Math.random() * 0.55, { p: [x, groundHeight(x, z) - 0.12, z], s: [1, 0.62, 1], r: [0, Math.random() * 3, 0] }, 6, 4, 0.95);
  }

  // ---- the timbered long-house over the adit (NOTES §1.2) -------------------------------
  const py = MOUTH_FLOOR;                 // floor the threshold stands on
  const clear = 3.2, clearH = TUN_CEIL - 0.1;   // 3.2 m wide × drift-height tall: the roof lands just above the frame
  const postH = clearH + 0.5;
  const bodyD = 7.0;                      // how deep the cribbing runs back INTO the hill
  const half = clear / 2 + 0.28;          // post centreline
  // two posts + knee braces + the heavy lintel
  for (const s of [-1, 1]) {
    k.box(timber, 0.56, postH, 0.56, { p: [PORTAL_X + s * half, py + postH / 2 - 0.15, PORTAL_Z] }, 1.5, 1);
    k.box(timber, 0.3, 1.35, 0.3, { p: [PORTAL_X + s * (half + 0.58), py + 0.82, PORTAL_Z], r: [0, 0, s * 0.72] }, 1.3, 0.94);
    k.box(timber, 0.26, 1.2, 0.26, { p: [PORTAL_X + s * (half + 0.26), py + postH - 0.45, PORTAL_Z + 0.45], r: [0.48, 0, s * 0.3] }, 1.3, 0.94);
    // diamond gusset plates at the post/lintel joints (the wiki-gg signature detail)
    for (const t of [-1, 1]) {
      k.flatBox(0x21242b, 0.34, 0.34, 0.08, { p: [PORTAL_X + s * half, py + postH - 0.5 + t * 0.02, PORTAL_Z + 0.31], r: [0, 0, Math.PI / 4] });
    }
    // caged lantern on each post — the "you've arrived" marker
    const ly = py + 1.8;
    k.box(timber, 0.26, 0.3, 0.26, { p: [PORTAL_X + s * (half - 0.42), ly, PORTAL_Z + 0.4] }, 1, 1.15);
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), mats.glowWarm);
    lamp.position.set(PORTAL_X + s * (half - 0.42), ly, PORTAL_Z + 0.52);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    g.add(lamp);
  }
  k.box(timber, clear + 1.9, 0.62, 0.72, { p: [PORTAL_X, py + postH + 0.16, PORTAL_Z] }, 1.6, 1.06);   // lintel
  k.box(timber, clear + 1.2, 0.3, 0.56, { p: [PORTAL_X, py + postH + 0.62, PORTAL_Z - 0.05] }, 1.4, 0.9); // capping beam

  // side cribbing: horizontal plank walls stepping down the hill, buried as the ground rises
  const plateY = py + postH + 0.8;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const cz = PORTAL_Z - 0.95 - i * 2.0;
      const baseY = groundHeight(PORTAL_X + s * (half + 1.0), cz) - 0.12;
      const hh = plateY - baseY;
      if (hh < 0.35) continue;                       // fully buried in the cut — nothing floats
      k.box(timber, 0.4, hh, 2.1, { p: [PORTAL_X + s * (half + 0.9), baseY + hh / 2, cz] }, 1.5, i % 2 ? 0.96 : 1.02);
      // log cribbing courses read as horizontal timber, not one flat wall
      for (let cc = 0; cc < Math.min(5, Math.floor(hh / 0.62)); cc++) {
        k.box(timberPale, 0.5, 0.14, 2.12, { p: [PORTAL_X + s * (half + 0.94), baseY + 0.42 + cc * 0.62, cz] }, 1.2, 0.82);
      }
    }
  }
  // front wall panels beside the opening + the gable board over the lintel
  for (const s of [-1, 1]) {
    k.box(timber, 1.5, postH + 0.7, 0.34, { p: [PORTAL_X + s * (half + 1.35), py + (postH + 0.7) / 2 - 0.15, PORTAL_Z] }, 1.5, 0.98);
  }
  const gableW = clear + 2.6 + 2.7;
  k.add(geoGable(gableW, 1.65, 0.36, 1.5), timber, { p: [PORTAL_X, py + postH + 0.85, PORTAL_Z] }, 1.02);
  // back wall, plugging the long-house into the rock cut
  k.add(geoGable(gableW, 1.65, 0.4, 1.5), timber, { p: [PORTAL_X, py + postH + 0.85, PORTAL_Z - bodyD] }, 0.94);
  k.box(timber, 0.5, postH + 2.5, 0.5, { p: [PORTAL_X - half - 2.0, py + (postH + 2.5) / 2 - 0.15, PORTAL_Z - bodyD] }, 1.4, 0.92);
  k.box(timber, 0.5, postH + 2.5, 0.5, { p: [PORTAL_X + half + 2.0, py + (postH + 2.5) / 2 - 0.15, PORTAL_Z - bodyD] }, 1.4, 0.9);

  // steep cross-gable shingle roof (≈52°) sitting ON the frame, eaves over the cribbing
  const rise = 3.5, roofW = gableW + 0.9, roofD = bodyD + 1.5;
  const roofGeo = geoGable(roofW, rise, roofD, 2.4);
  k.add(roofGeo, shingle, { p: [PORTAL_X, py + postH + 0.85, PORTAL_Z - bodyD / 2 + 0.35] }, 1);
  const ang = Math.atan2(rise, roofW / 2), slopeLen = Math.hypot(rise, roofW / 2);
  for (const s of [-1, 1]) {
    // bargeboards along the front gable edges
    k.box(mats.plankDark, slopeLen, 0.22, 0.16, { p: [PORTAL_X + s * roofW / 4, py + postH + 0.85 + rise / 2 + 0.12, PORTAL_Z + 0.55], r: [0, 0, s * -ang] }, 1.2, 0.86);
  }
  k.box(mats.plankDark, 0.4, 0.26, roofD + 0.3, { p: [PORTAL_X, py + postH + 0.85 + rise + 0.08, PORTAL_Z - bodyD / 2 + 0.35] }, 1.2, 0.8); // ridge cap
  // small shed-hood over the mouth (echo_ridge_mine_closed shows a mini-gable on the front)
  k.box(shingle, clear + 2.4, 0.18, 1.5, { p: [PORTAL_X, py + postH + 1.15, PORTAL_Z + 0.75], r: [0.3, 0, 0] }, 1.6, 1.02);
  for (const s of [-1, 1]) k.box(timber, 0.16, 0.9, 0.16, { p: [PORTAL_X + s * (half + 0.9), py + postH + 0.6, PORTAL_Z + 0.75], r: [0.25, 0, 0] }, 1.1, 0.95);

  // the mouth itself — W1b: the old full-width black slab PLUGGED the view down the drift
  // (the opening read as a painted-on rectangle). It is now an open reveal: drift walls and
  // the warm lamp glow deeper in are visible from the yard (light = navigation), with a dark
  // stone-jamb ring just inside the lintel to hide the house/drift seam.
  for (const s of [-1, 1]) k.flatBox(0x14161c, 0.28, clearH + 0.3, 1.2, { p: [PORTAL_X + s * (clear / 2 - 0.05), py + (clearH + 0.3) / 2, PORTAL_Z - 0.72] });
  k.flatBox(0x14161c, clear + 0.1, 0.28, 1.2, { p: [PORTAL_X, py + clearH + 0.1, PORTAL_Z - 0.72] });
  // (a dim portal face used to hang here; it always plugged the reveal from some angle — the
  //  cribs + roof already close the joint, so the mouth is kept a genuinely open hole)
  // the canon plank door — hung open ~70° on the right post (readable door, open route)
  {
    const dx = Math.cos(-0.42) * 0.8, dz = Math.sin(-0.42) * 0.8;
    k.box(mats.plank, 1.6, 2.55, 0.14, { p: [PORTAL_X + half + dx, py + 1.28, PORTAL_Z + 0.18 + dz], r: [0, -0.42, 0.05] }, 1.2, 1.0);
    k.box(mats.plankDark, 1.66, 0.14, 0.1, { p: [PORTAL_X + half + dx, py + 1.9, PORTAL_Z + 0.18 + dz], r: [0, -0.42 + 0.66, 0.05] }, 0, 1);
    for (const hy of [0.45, 2.1]) k.flatBox(0x21242b, 0.42, 0.12, 0.16, { p: [PORTAL_X + half + dx * 0.35, py + hy, PORTAL_Z + 0.18 + dz * 0.35], r: [0, -0.42, 0] });
    k.flatBox(0x21242b, 0.1, 0.5, 0.1, { p: [PORTAL_X + half + dx * 1.55, py + 1.35, PORTAL_Z + 0.18 + dz * 1.55] }); // ring pull
  }
  for (const [gy, gz, gs] of [[py + 0.55, PORTAL_Z - 2.9, 2.2], [py + 0.5, PORTAL_Z - 5.9, 2.8]] as const) {
    const fire = new THREE.Mesh(new THREE.PlaneGeometry(gs, gs), mats.glowWarm);
    fire.position.set(PORTAL_X, gy, gz);
    fire.rotation.y = Math.PI;
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    g.add(fire);
  }

  // NOTE: side bays are deliberately left as open cribs over the road — the long-house reads
  // as timber sheds built along the hill, and a dirt/road floor is authentic. Spoil-bank
  // blobs here were tried and read as floating shelves (removed in W1b).

  // ---- rails: narrow gauge out of the mouth, decaying across the apron into a dead cart --
  const gauge = 0.375;
  for (let i = 0; i < 11; i++) {
    const zz = PORTAL_Z + 0.6 + i * 1.05;
    const decayed = i > 6;                       // half-buried, thinning ties
    for (const s of [-1, 1]) {
      const xx = PORTAL_X + s * gauge;
      const yy = groundHeight(xx, zz) + (decayed ? 0.02 : 0.07);
      k.flatBox(0x6b6f74, 0.12, 0.1, 1.05, { p: [xx, yy, zz], r: [0, 0, s * (decayed ? 0.16 : 0)] });
    }
    if (!decayed && i % 2 === 0) k.box(timber, 1.5, 0.1, 0.3, { p: [PORTAL_X, groundHeight(PORTAL_X, zz) + 0.02, zz] }, 1.1, 0.9);
  }
  // one bent rail flicking up at the end of the run
  k.flatBox(0x6b6f74, 0.12, 1.0, 0.12, { p: [PORTAL_X + gauge, groundHeight(PORTAL_X + gauge, PORTAL_Z + 9.6) + 0.4, PORTAL_Z + 9.6], r: [0.35, 0, 0.12] });
  // the derailed cart, 7–8 m out from the mouth, dumped across the apron
  const dz2 = PORTAL_Z + 8.4, dy2 = groundHeight(PORTAL_X + 1.6, dz2);
  k.box(timberPale, 1.5, 0.85, 2.2, { p: [PORTAL_X + 1.6, dy2 + 0.5, dz2], r: [0.55, 0.7, 0.45] }, 1.3, 1);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    k.cylT(timber, 'bark', 0.3, 0.3, 0.13, 8, { p: [PORTAL_X + 1.6 + s * 0.7, dy2 + 0.3 + t * 0.4, dz2 + t * 0.8], r: [0.4, Math.PI / 2 + 0.3, 0.4] }, 1.1, 0.95);
  }
  // a working cart on the rails just outside the mouth (canon: pale ore, dead centre)
  const cz3 = PORTAL_Z + 3.1, cy3 = groundHeight(PORTAL_X, cz3);
  k.box(timberPale, 1.35, 0.8, 1.9, { p: [PORTAL_X, cy3 + 0.62, cz3] }, 1.3, 1.04);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    k.cylT(timber, 'bark', 0.28, 0.28, 0.12, 8, { p: [PORTAL_X + s * 0.66, cy3 + 0.3, cz3 + t * 0.66], r: [0, Math.PI / 2, 0] }, 1.1, 0.95);
  }
  for (let i = 0; i < 6; i++) blobOf(k, seam, 1.2, 0.2 + Math.random() * 0.12, { p: [PORTAL_X - 0.4 + Math.random() * 0.8, cy3 + 1.0, cz3 - 0.6 + Math.random() * 1.2], s: [1.2, 0.7, 1] }, 6, 4, 1.1);

  // ---- mouth dressing: bushes flanking the opening, crate + barrel, road-turn lantern ----
  for (const s of [-1, 1]) {
    const bx = PORTAL_X + s * (half + 2.4), bz = PORTAL_Z + 0.8;
    // W1b: the old dark-olive blobs read as black holes in the ground — now lit gorse-green
    // mounds, sunk to grade, with a smaller sibling mound.
    blobOf(k, lam('mineBush', { map: caveRockTexture(), color: 0x77854d }), 1.2, 0.95, { p: [bx, groundHeight(bx, bz) + 0.06, bz], s: [1.3, 0.62, 1.15] }, 7, 5, 1.3);
    blobOf(k, lam('mineBush2', { map: caveRockTexture(), color: 0x8a955a }), 1.0, 0.6, { p: [bx - s * 0.9, groundHeight(bx, bz) + 0.04, bz + 0.7], s: [1.2, 0.6, 1] }, 6, 4, 1.3);
  }
  k.box(timberPale, 0.8, 0.8, 0.8, { p: [PORTAL_X - half - 2.2, groundHeight(PORTAL_X - half - 2.2, PORTAL_Z + 1.4) + 0.35, PORTAL_Z + 1.4], r: [0.12, 0.5, 0.1] }, 1.2, 1.02);
  k.cylT(timber, 'bark', 0.34, 0.38, 0.95, 9, { p: [PORTAL_X + half + 2.3, groundHeight(PORTAL_X + half + 2.3, PORTAL_Z + 1.8) + 0.47, PORTAL_Z + 1.8] }, 1.4, 1);
  // forked post + lantern at the road turn where mineN dead-ends on the apron
  {
    const lx = e.x + 4.6, lz = e.z + 7.4, ly = groundHeight(lx, lz);
    k.cylT(timber, 'bark', 0.11, 0.14, 2.5, 6, { p: [lx, ly + 1.25, lz] }, 1.3, 1);
    k.cylT(timber, 'bark', 0.08, 0.09, 0.8, 5, { p: [lx - 0.24, ly + 2.5, lz], r: [0, 0, 0.55] }, 1.1, 0.95);
    k.box(timber, 0.3, 0.34, 0.3, { p: [lx - 0.42, ly + 2.62, lz] }, 1, 1.2);
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), mats.glowWarm);
    lamp.position.set(lx - 0.42, ly + 2.62, lz);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    g.add(lamp);
  }

  // ---- kobold camp: hide tents, campfire, lanterns, dig scratches -------------------------
  const hide = lam('koboldHide', { map: spoilTexture(), color: 0xbfae8f });
  const tents: Array<[number, number]> = [[e.x - 10, e.z + 4], [e.x - 6.5, e.z + 9.5], [e.x + 9, e.z + 7]];
  for (const [tx, tz] of tents) {
    const ty = groundHeight(tx, tz);
    const cone = new THREE.ConeGeometry(2.3, 3.0, 7).toNonIndexed();
    const uv = cone.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.6 / 1.7, uv.getY(i) * 3.0 / 1.7);
    k.add(cone, hide, { p: [tx, ty + 1.42, tz], r: [0, Math.random(), 0] }, 1);
    k.box(timber, 0.12, 3.2, 0.12, { p: [tx, ty + 1.6, tz] }, 1, 1);
    for (const s of [-1, 1]) k.box(timber, 0.1, 1.6, 0.1, { p: [tx + s * 1.0, ty + 0.8, tz + 1.4], r: [0.5, 0, s * 0.3] }, 1, 1);
    // hide seams + a stone skirt so the tent reads as stitched, not a blank cone
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2;
      k.box(timber, 0.06, 2.4, 0.06, { p: [tx + Math.cos(a) * 0.85, ty + 1.25, tz + Math.sin(a) * 0.85], r: [Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42] }, 1, 0.72);
    }
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2;
      blobOf(k, caveRock, 1, 0.24, { p: [tx + Math.cos(a) * 2.25, ty + 0.04, tz + Math.sin(a) * 2.25], s: [1, 0.6, 1] }, 5, 4, 0.9);
    }
  }
  const fx = e.x + 1.5, fz = e.z + 8.5, fy = groundHeight(fx, fz);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    blobOf(k, caveRock, 1.4, 0.32, { p: [fx + Math.cos(a) * 1.25, fy + 0.06, fz + Math.sin(a) * 1.25], s: [1, 0.7, 1] }, 6, 4, 0.9);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    k.cylT(timber, 'bark', 0.09, 0.11, 1.5, 5, { p: [fx + Math.cos(a) * 0.4, fy + 0.55, fz + Math.sin(a) * 0.4], r: [0.5 * Math.cos(a), 0, 0.5 * Math.sin(a)] }, 1.1, 1);
  }
  const fire = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), mats.glowWarm);
  fire.position.set(fx, fy + 0.75, fz);
  fire.rotation.x = -Math.PI / 2.6;
  ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  g.add(fire);
  // a gnaw-pile by the campfire (same scavenger beat as the chamber; NOTES_MINE_CAMPS §1.2)
  {
    const px0 = fx + 2.3, pz0 = fz - 1.1;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283;
      k.flat(geoCyl(0.04, 0.05, 0.24 + (i % 3) * 0.09, 5, 0), 0xd6cfb6, { p: [px0 + Math.cos(a) * 0.28, groundHeight(px0, pz0) + 0.05, pz0 + Math.sin(a) * 0.28], r: [1.45, a, a] });
    }
    k.flat(geoSphere(0.13, 6, 4), 0xd6cfb6, { p: [px0 - 0.25, groundHeight(px0, pz0) + 0.07, pz0 + 0.18], s: [1.2, 0.8, 1] });
  }
  // lanterns on posts (unlit glow quads: keeps the point-light budget at zero)
  for (const [lx, lz] of [[e.x - 3.4, e.z - 1.5], [e.x + 3.6, e.z + 2.2]] as const) {
    const ly = groundHeight(lx, lz);
    k.cylT(timber, 'bark', 0.09, 0.11, 2.6, 5, { p: [lx, ly + 1.3, lz] }, 1.1, 1);
    k.box(timber, 0.3, 0.36, 0.3, { p: [lx, ly + 2.5, lz] }, 1, 1.2);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), mats.glowWarm);
    gl.position.set(lx, ly + 2.5, lz);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    g.add(gl);
  }
  // dig scratches + disturbed earth decals around the cut
  const decalMat = lam('digDecal', { map: mats.decal.map, transparent: true, depthWrite: false, opacity: 0.85 });
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, rr = 3 + Math.random() * 15;
    const x = e.x + Math.cos(a) * rr, z = e.z - 2 + Math.sin(a) * rr;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(3 + Math.random() * 4, 3 + Math.random() * 4), decalMat);
    d.rotation.x = -Math.PI / 2;
    d.rotation.z = Math.random() * 3;
    d.position.set(x, groundHeight(x, z) + 0.04, z);
    g.add(d);
  }

  // ---- interior: bent drifting corridor from the portal down to the chamber -------------
  const tunnel = buildTunnel(ctx, mats, caveRock, inn.x, inn.z);
  g.add(tunnel);

  // The drift + chamber lanterns are the only point lights the mine owns, and their `distance`
  // falloff means they never illuminate anything outside the rock — but falloff does NOT make them
  // free elsewhere: three.js compiles the light loop from the lights VISIBLE in the scene, so the
  // Abbey paid ~+133 ms/frame at identical pixels for them (qa-fleet loot3arm, B-vs-C). They are
  // therefore switched off until the hero is within one long walk of the mouth: the footprint radius
  // is the portal→chamber span plus 20 m, so the whole interior and the spoil apron are lit, and the
  // first frame the hero is further than that the light count drops back to what main ships.
  const lanterns = (tunnel.userData.mineLanterns ?? []) as THREE.PointLight[];
  const span = Math.hypot(inn.x - PORTAL_X, inn.z - PORTAL_Z);
  ctx.registerGatedLights(
    lanterns,
    (PORTAL_X + inn.x) / 2,
    (PORTAL_Z + inn.z) / 2,
    span / 2 + 20,
  );

  g.add(k.build('mine'));
  return g;
}

/** A point on the drift centreline at arc length s, with its left-hand normal + yaw. */
function pointAtS(s: number): { x: number; z: number; nx: number; nz: number } {
  let acc = 0;
  for (let i = 0; i < TUN_PATH.length - 1; i++) {
    const [ax, az] = TUN_PATH[i]!, [bx, bz] = TUN_PATH[i + 1]!;
    const seg = Math.hypot(bx - ax, bz - az);
    if (acc + seg >= s || i === TUN_PATH.length - 2) {
      const t = Math.min(1, Math.max(0, seg > 0 ? (s - acc) / seg : 0));
      const dx = (bx - ax) / (seg || 1), dz = (bz - az) / (seg || 1);
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx: dz, nz: -dx };
    }
    acc += seg;
  }
  const last = TUN_PATH[TUN_PATH.length - 1]!;
  return { x: last[0], z: last[1], nx: 1, nz: 0 };
}

/** Ctx.animate writes `.opacity` on every registered flicker each frame; a PointLight has no
 *  opacity, so this forwards the same gentle wave to the lantern's intensity. One hook for the
 *  whole scene, and it stops with lowFx like the banner/flicker pass it rides on. */
function flickerLight(ctx: Ctx, light: THREE.PointLight, intensity: number, amp: number, spd: number): void {
  const driver = {
    get opacity(): number { return light.intensity / intensity; },
    set opacity(v: number) { light.intensity = intensity * v; },
  };
  light.intensity = intensity;
  ctx.registerFlicker(driver as unknown as THREE.Material, 1, amp, spd);
}

/** Warm lantern light that actually lands on the rock (unlit glow cards alone read as painted
 *  cards). Four lights total: two down the drift, two in the stope. Their `distance` falloff means
 *  nothing outside the rock is lit — which is NOT the same as nothing outside the rock pays for
 *  them, see Ctx.gateLights; the falloff is a per-fragment term, the light COUNT is the per-pixel
 *  shader term. So every lantern built here is also registered to the mine's footprint gate. */
function lanternLight(ctx: Ctx, g: THREE.Group, x: number, y: number, z: number, intensity: number, dist: number, spd: number): void {
  const l = new THREE.PointLight(0xffb066, intensity, dist, 2);
  l.position.set(x, y, z);
  g.add(l);
  // remembered so buildMine can gate the whole set on the hero's distance (Ctx.gateLights)
  const bag = (g.userData.mineLanterns ??= [] as THREE.PointLight[]);
  bag.push(l);
  flickerLight(ctx, l, intensity, 0.17, spd);
}

/** Corridor of floor bays + the Laborer chamber; one merged mesh per material. */
function buildTunnel(ctx: Ctx, mats: Mats, caveRock: THREE.Material, x1: number, z1: number): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  const ceil = TUN_CEIL;
  const timber = mats.plankDark;
  const seam = lam('mineSeam', { map: caveRockTexture() });   // cached: same instance as the yard
  // One bay per BAY metres of drift: the floor/ceiling/walls of a bay sit at EXACTLY the
  // height tunnelFloor() returns inside it, so the avatar never walks knee-deep in the floor
  // slab or floats over it (the old shell was one flat slab per polyline segment).
  const NB = Math.max(1, Math.ceil(TUN_LEN / BAY));
  for (let b = 0; b < NB; b++) {
    const s0 = b * BAY, s1 = Math.min(TUN_LEN, (b + 1) * BAY);
    const a0 = pointAtS(s0), a1 = pointAtS(s1);
    const sc = (s0 + s1) / 2;
    const ang = Math.atan2(a1.x - a0.x, a1.z - a0.z);
    const nx = Math.cos(ang), nz = -Math.sin(ang);
    const mx = (a0.x + a1.x) / 2, mz = (a0.z + a1.z) / 2;
    const fy = tunFloorAtS(s0);
    const hw = airHwAtS(sc);
    // the floor/ceiling slabs overhang the walls once the drift is buried, so a player pushed
    // to the far side of a nav cell (see shadowFloor) still stands on visible cave floor
    const ledge = 0.25 + 0.9 * Math.min(1, Math.max(0, (sc - TAPER_S0) / (TAPER_S1 - TAPER_S0)));
    const dep = (s1 - s0) + (b ? 0.24 : 0.02);
    // The walls overlap each other by most of a bay. Two boxes hinged at a vertex only tile
    // perfectly if their angles match: on the OUTER side of a bend their far ends splay apart by
    // BAY·sin(Δ/2) — up to ~0.19 m where the polyline turns hardest — and through that slit you
    // see the empty inside of the hill, i.e. SKY: a pale blue band standing in the drift wall
    // (measured on the fixed framing at screen x 110-140, y 210-520, and no material hide in a
    // 177-material sweep removed it because it was never a surface). Interpenetrating the bays
    // costs no geometry and closes the notch; the price is a shallow rib on the inner wall.
    k.box(caveRock, 2 * (hw + ledge), 0.35, dep, { p: [mx, fy - 0.175, mz], r: [0, ang, 0] }, 1.9, 0.82);
    k.box(caveRock, 2 * (hw + ledge), 0.45, dep, { p: [mx, fy + ceil + 0.225, mz], r: [0, ang, 0] }, 2.1, 0.55);
    for (const s of [-1, 1]) {
      k.box(caveRock, 0.62, ceil + 1.4, (s1 - s0) + 0.9, { p: [mx + nx * s * (hw + 0.25), fy + ceil / 2 - 0.45, mz + nz * s * (hw + 0.25)], r: [0, ang, 0] }, 1.9, 0.7 + s * 0.06);
    }
    if (b && b % 3 === 0) {   // pit props every ~2.7 m
      for (const s of [-1, 1]) k.box(timber, 0.22, ceil, 0.22, { p: [a0.x + nx * s * (hw - 0.06), fy + ceil / 2, a0.z + nz * s * (hw - 0.06)], r: [0, ang, 0] }, 1.3, 1);
      k.box(timber, 2 * hw - 0.05, 0.24, 0.26, { p: [a0.x, fy + ceil - 0.12, a0.z], r: [0, ang, 0] }, 1.2, 0.95);
    }
    // rails down the middle of the drift (canon: they run inside the south corridor)
    for (const s of [-1, 1]) {
      k.flatBox(0x6b6f74, 0.11, 0.09, (s1 - s0) * 0.96, { p: [mx + nx * s * 0.375, fy + 0.045, mz + nz * s * 0.375], r: [0, ang, 0] });
    }
    // a lantern every ~7 m so the player navigates toward light
    if (b % 8 === 4) {
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), mats.glowWarm);
      gl.position.set(mx, fy + 2.0, mz);
      ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
      g.add(gl);
      k.box(timber, 0.26, 0.3, 0.26, { p: [mx + nx * (hw - 0.12), fy + 2.0, mz + nz * (hw - 0.12)], r: [0, ang, 0] }, 1, 1.2);
      // ONE of the four drift lanterns carries a real light — the card just past the first
      // bend, where the corridor's shape has to be read. The others stay unlit cards: the
      // point-light budget for the whole mine is 4 (drift + doorway + two in the chamber).
      if (b === LIT_LANTERN_B) lanternLight(ctx, g, mx, fy + 1.85, mz, 26, 13, 5.3);
    }
  }
  // light at the doorway, so the chamber reads from the drift and the drift reads from the door
  lanternLight(ctx, g, x1, END_FLOOR + 2.3, z1 + 5.2, 22, 12, 4.4);

  // ---- the Laborer chamber (flat on the terminal floor line) ----------------------------
  // W1b: the room is a worked-out STOPEN, not a 2.65 m tube — a taller roof lets the follow
  // camera stand up inside it, and the south wall now has the doorway the drift arrives at
  // (before, the corridor ran straight through a sealed wall slab).
  const cy = END_FLOOR;
  const cCeil = 5.6;
  k.box(caveRock, 12.4, 0.3, 11.4, { p: [x1, cy - 0.15, z1] }, 1.9, 0.85);
  k.box(caveRock, 13, 0.5, 12, { p: [x1, cy + cCeil + 0.25, z1] }, 2.2, 0.5);
  for (const s of [-1, 1]) k.box(caveRock, 0.6, cCeil + 0.5, 11.4, { p: [x1 + s * 6.1, cy + (cCeil + 0.5) / 2 - 0.2, z1] }, 1.9, 0.66);
  // north wall solid; south wall split for the drift doorway + timbered lintel. The gap is as
  // wide as the drift that arrives in it (the drift opened out to 5.8 m, this gap was 3.6 m, so
  // the walk-in cut straight through a solid wall slab on either side of the doorway).
  k.box(caveRock, 12.4, cCeil + 0.5, 0.6, { p: [x1, cy + (cCeil + 0.5) / 2 - 0.2, z1 - 5.7] }, 1.9, 0.7);
  for (const s of [-1, 1]) k.box(caveRock, 3.2, cCeil + 0.5, 0.6, { p: [x1 + s * 4.6, cy + (cCeil + 0.5) / 2 - 0.2, z1 + 5.7] }, 1.9, 0.7);
  k.box(caveRock, 6.2, cCeil - 3.2, 0.6, { p: [x1, cy + cCeil - (cCeil - 3.2) / 2 + 0.05, z1 + 5.7] }, 1.9, 0.7);
  k.box(timber, 6.4, 0.3, 0.5, { p: [x1, cy + 3.05, z1 + 5.7] }, 1.3, 0.95);
  for (const s of [-1, 1]) k.box(timber, 0.28, 3.0, 0.5, { p: [x1 + s * 3.05, cy + 1.5, z1 + 5.7] }, 1.3, 1);
  // canon rock island the walk orbits, so the room reads as a worked-out stope
  blobOf(k, caveRock, 2.4, 2.6, { p: [x1 - 1.4, cy + 0.4, z1 + 1.2], s: [1.35, 1.15, 0.9] }, 8, 5, 1.05);
  blobOf(k, caveRock, 2.2, 1.8, { p: [x1 + 2.2, cy + 0.2, z1 - 2.6], s: [1.2, 0.9, 1.15] }, 7, 5, 0.95);
  // ore shelves + crates + candle racks along the east wall (the kobold stash beat)
  for (let i = 0; i < 4; i++) {
    k.box(mats.plankDark, 2.2, 0.16, 0.8, { p: [x1 + 4.7, cy + 0.9 + i * 0.62, z1 - 3.4 + i * 0.9], r: [0, -0.1, 0] }, 1.2, 1);
    for (let b = 0; b < 3; b++) blobOf(k, seam, 1.2, 0.2, { p: [x1 + 4.05 + b * 0.5, cy + 1.05 + i * 0.62, z1 - 3.4 + i * 0.9], s: [1.3, 0.7, 1] }, 6, 4, 1.15);
  }
  k.box(mats.plank, 1.4, 1.2, 1.4, { p: [x1 + 4, cy + 0.6, z1 + 3], r: [0, 0.4, 0] }, 1.2, 1.05);
  k.box(mats.plank, 1.1, 1.0, 1.1, { p: [x1 + 4.6, cy + 1.15, z1 + 2.2], r: [0, 0.9, 0.06] }, 1.2, 0.95);
  // timber deck / loft along the north-west, per NOTES §1.3 striped-bar ramp marker
  k.box(mats.plank, 4.4, 0.2, 3.2, { p: [x1 - 3.6, cy + 1.0, z1 + 3.4], r: [0, 0.08, 0] }, 1.4, 1.02);
  for (const s of [-1, 1]) k.box(mats.plankDark, 0.22, 1.0, 0.22, { p: [x1 - 3.6 + s * 1.9, cy + 0.5, z1 + 3.4 + 1.3] }, 1.1, 0.95);
  // supports
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) k.box(mats.plankDark, 0.24, cCeil, 0.24, { p: [x1 + s * 3.2, cy + cCeil / 2, z1 - 2 + i * 3.4] }, 1.2, 1);
    k.box(mats.plankDark, 6.6, 0.24, 0.28, { p: [x1, cy + cCeil - 0.12, z1 - 2 + i * 3.4] }, 1.2, 0.95);
  }
  // the stash lantern + the chest nook light: the two warm beacons of the room
  for (const [lx, lz, s] of [[x1 + 4.4, z1 - 3.2, 3.0], [x1 - 3.4, z1 + 4.2, 2.6], [x1 - 4.6, z1 - 4.2, 2.2]] as const) {
    const gl = new THREE.Mesh(geoQuad(s, s), mats.glowWarm);
    gl.position.set(lx, cy + 3.4, lz);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    g.add(gl);
  }
  // and the two that actually light it: the kobold stash (the quest objective) and the west
  // lantern by the loft. Glow cards alone light nothing — this is what puts warm light ON the
  // rock. Together with the drift + doorway lanterns the mine's whole point-light budget is 4.
  lanternLight(ctx, g, x1 + 4.2, cy + 2.7, z1 - 2.6, 34, 15, 5.9);
  lanternLight(ctx, g, x1 - 3.4, cy + 2.9, z1 + 4.2, 30, 14, 4.9);
  // --- kobold gnaw-piles (NOTES_MINE_CAMPS §1.2: "mixed small bones + gnawed chunks + a
  // few coins/shiny rocks — kobolds are thieves/scavengers")
  const bone = lam('bone', { color: 0xd6cfb6, vertexColors: false });
  const boneOld = lam('boneOld', { color: 0xa89e83, vertexColors: false });
  for (const [bx0, bz0, n, old] of [[x1 - 3.8, z1 - 2.2, 9, 0], [x1 + 2.6, z1 + 4.6, 7, 1], [x1 + 4.9, z1 + 1.0, 6, 0]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + bx0, rr = 0.22 + (i % 3) * 0.16;
      k.cyl(old ? boneOld : bone, 0.045, 0.055, 0.26 + (i % 4) * 0.08, 5, { p: [bx0 + Math.cos(a) * rr, cy + 0.06, bz0 + Math.sin(a) * rr], r: [1.42, a, a * 0.7] }, 0, 0.95 + (i % 3) * 0.1);
    }
    k.flat(geoSphere(0.15, 6, 4), old ? 0xa89e83 : 0xd6cfb6, { p: [bx0 + 0.3, cy + 0.09, bz0 - 0.2], s: [1.25, 0.8, 1.1] }); // gnawed chunk
    if (!old) for (let c = 0; c < 3; c++) k.flat(geoCyl(0.07, 0.07, 0.025, 6, 0), 0xc9a13c, { p: [bx0 - 0.4 + c * 0.14, cy + 0.02, bz0 + 0.35 - c * 0.1], r: [0, c * 1.1, 0.1] });
  }
  g.add(k.build('tunnel'));
  return g;
}

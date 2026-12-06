/**
 * The Northshire vineyards (SE, across the river): five trellis rows of grape cards on
 * posts and wires, the red barn, crates (the 'Grapes of Safety' manifest props), barrels,
 * fence, and Garrick Padfoot's ramshackle shack with its Battered Chest — the little
 * wrongness at the edge of a peaceful farming valley (quest 'Brotherhood of Thieves').
 *
 * PERF (perf-vinmine): every untextured solid-colour fitting (barn trim/boards, dark
 * recesses, crate battens/lids/interiors, barrel hoops, must surface, wires, shack door
 * and window) rides Kit.flat()/flatBox() — the shared white vertex-coloured lambert — so
 * ~10 bespoke lam() buckets collapse into ONE merged draw. Textured surfaces (barn plank
 * walls, shingle roof, plinth, grape cards, hay, crate bodies, shack planks, fences) keep
 * their materials; colour-tinted plank surfaces (crates, shack walls/roof) reuse
 * mats.plank with the material colour folded into the vertex tint, so the whole timber
 * family shares a single bucket. Look is pixel-preserved: white×vertexColor × map × tint
 * multiplies out identically to the old per-colour materials.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { LANDMARKS, ROADS } from '../data/layout';
import { Kit, lam, uni, wavePlane, crossCard, twoSided, geoBox, geoCyl, geoGable, hash1 } from './Kit';
import { barnPlankTexture, signBoardTexture } from './ProceduralTextures';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { groundHeight, riverDist, riverHalf, nearestRoadInfo } from './Terrain';
import { ModelLibrary } from '../models/ModelLibrary';

/**
 * GARRICK'S HUT — the footprint of the shipped `garrick_shack.glb` at its site rotY (-PI/2, door
 * facing WEST down the vineyard lane), in world metres, plus the 1.2 m margin the trellis guard
 * uses. Both numbers are MEASURED, not guessed: `x` spans the glb's local -2.478..2.598 and `z`
 * its -3.784..0.837 (playtests/round3/world-landmarks-forma/shack-swap/glb_hull.cjs reads them out
 * of the .glb accessors), and rotY = -PI/2 maps a local point onto world (dz = +lx, dx = -lz) —
 * which is how the same hull is documented in landmarks/Vineyards.ts. The rect below is therefore
 * the hut's own plan, roof overhangs included: x 109.96..116.98, z 56.32..63.80.
 *
 * WHY A GUARD AT ALL: `shack_plinth.ts` (same directory) re-derives the real trellis math of this
 * file and prints that ZERO posts/canopy cards fall inside this rect on today's ground — the rows
 * stop ~4 m short of the site. So this is not a workaround for a visible overlap; it is the
 * invariant that keeps it invisible: the rows ride the road chord (ROADS.vineyard's last leg), the
 * hut sits on the chord's terminus, and any future move of either would otherwise start growing
 * vines through the walls, which is exactly the class of defect the vineyards scan was written
 * for. Skipping is free in all four loops: they already set `.count` from the index they filled.
 */
const SHACK_ROT = -Math.PI / 2;
const SHACK_RECT = (() => {
  const c = Math.cos(SHACK_ROT), s = Math.sin(SHACK_ROT);
  const xs: number[] = [], zs: number[] = [];
  for (const lx of [-2.478, 2.598]) for (const lz of [-3.784, 0.837]) {
    xs.push(lx * c + lz * s); zs.push(-lx * s + lz * c);
  }
  const G = LANDMARKS.garrickShack;
  return {
    x0: G.x + Math.min(...xs) - 1.2, x1: G.x + Math.max(...xs) + 1.2,
    z0: G.z + Math.min(...zs) - 1.2, z1: G.z + Math.max(...zs) + 1.2,
  };
})();
/** true when a trellis element would stand in the hut's footprint (+1.2 m of wall breathing room) */
const underShack = (x: number, z: number): boolean =>
  x > SHACK_RECT.x0 && x < SHACK_RECT.x1 && z > SHACK_RECT.z0 && z < SHACK_RECT.z1;

/** G-spec (NOTES_MINE_CAMPS §5 / VISUAL_MOTION_REFERENCES): 5 rows × 34 m, pitch 2.3 m,
 *  posts every ~1.4 m, rows PARALLEL to the vineyard road spline, view corridor to barn. */
const ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3;
/** how far the row block is pushed off the road (m, perpendicular) so the lane is clear */
const ROW_OFF = 9.6;

/** flat() colour helper: an old `lam({color:hex}) × tint` result re-encoded as the
 *  absolute sRGB hex Kit.flat() bakes into the vertex colour — pixel-equal under
 *  MeshLambert (the multiply happens in linear working space either way). */
function shade(hex: number, t: number): number {
  if (t === 1) return hex;
  const c = new THREE.Color(hex);
  const o = new THREE.Color().setRGB(
    Math.min(1, c.r * t), Math.min(1, c.g * t), Math.min(1, c.b * t), THREE.LinearSRGBColorSpace);
  return o.getHex(THREE.SRGBColorSpace);
}
/** Fold a material colour into a vertex-tint triple so a tinted plank surface can share
 *  the shared mats.plank bucket instead of declaring its own material + program. */
function tintLin(hex: number, t = 1): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r * t, c.g * t, c.b * t];
}

/** direction of the vineyard road (the rows run with it, per the field note) */
function roadYaw(): number {
  const r = ROADS.find((x) => x.name === 'vineyard') ?? ROADS[0]!;
  const pts = r.pts;
  const a = pts[Math.max(0, pts.length - 3)]!, b = pts[pts.length - 1]!;
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/**
 * V0-04 — the barn used to be hard-coded at (vineyard.x-22, vineyard.z-6) = (56,46), which
 * put its west wall INSIDE the Northshire River channel (channel spans x 44–54 at z 46) and
 * its body across the vineyard road (road centreline passes z≈46.2 at x 56). Players and
 * follow-cameras ended up sealed inside the hollow shell. The site is now solved: the first
 * candidate east/south of the rows with real clearance from BOTH the channel and the road.
 * HARD RULE (d7dd9bb): placement, maroon/cream colours, BARN_RECT/BARN_CLEAR and the
 * addFence export are load-bearing. Only the BATCHING of boards/trim changed (flat merge).
 */
export interface BarnSite { x: number; z: number; y: number; w: number; d: number; riverClear: number; roadClear: number }

function solveBarnSite(rowBlock: { x0: number; x1: number; z0: number; z1: number }): BarnSite {
  const W = 15, D = 10;                       // barn footprint (metres), axis-aligned
  let best: BarnSite | null = null;
  const dTo = (s: { x: number; z: number }) => Math.hypot(s.x - (rowBlock.x0 + rowBlock.x1) / 2, s.z - (rowBlock.z0 + rowBlock.z1) / 2);
  for (let x = 84; x <= 112; x += 1) {
    for (let z = 26; z <= 48; z += 1) {
      // clearance is measured from the FOOTPRINT EDGES, not the centre
      let riverClear = Infinity, roadClear = Infinity;
      for (let i = 0; i <= 6; i++) {
        for (let j = 0; j <= 6; j++) {
          const px = x - W / 2 + (i / 6) * W, pz = z - D / 2 + (j / 6) * D;
          riverClear = Math.min(riverClear, riverDist(px, pz) - riverHalf(pz));
          const r = nearestRoadInfo(px, pz);
          roadClear = Math.min(roadClear, r.dist - r.width * 0.5);
        }
      }
      if (riverClear < 8 || roadClear < 4.5) continue;
      // must not overlap the trellis block (3 m margin) or crowd Garrick's shack
      if (x + W / 2 + 3 > rowBlock.x0 && x - W / 2 - 3 < rowBlock.x1 &&
          z + D / 2 + 3 > rowBlock.z0 && z - D / 2 - 3 < rowBlock.z1) continue;
      if (Math.hypot(x - LANDMARKS.garrickShack.x, z - LANDMARKS.garrickShack.z) < 15) continue;
      const cand: BarnSite = { x, z, y: groundHeight(x, z), w: W, d: D, riverClear: +riverClear.toFixed(1), roadClear: +roadClear.toFixed(1) };
      if (!best || dTo(cand) < dTo(best)) best = cand;
    }
  }
  return best ?? { x: 96, z: 38, y: groundHeight(96, 38), w: W, d: D, riverClear: 0, roadClear: 0 };
}

/** solid AABB of the barn — World.ts adds this to its WALLS so nobody can walk into the shell */
export let BARN_RECT = { x0: 0, x1: 0, z0: 0, z1: 0 };
/** debug readout for the playtest harness (clearances in metres) */
export let BARN_CLEAR = { river: 0, road: 0 };

export interface Vineyard { group: THREE.Group; crates: THREE.Vector3[] }

export function buildVineyard(ctx: Ctx, mats: Mats): Vineyard {
  const g = new THREE.Group();
  g.name = 'vineyard';
  const v = LANDMARKS.vineyard;
  const yaw = roadYaw();                 // rows parallel to the lane (was 0.52 rad = 30°)
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // perpendicular offset of the whole block, away from the road centreline
  const vx = v.x - Math.sin(yaw) * ROW_OFF, vz = v.z + Math.cos(yaw) * ROW_OFF;
  const k = new Kit();
  const at = (row: number, along: number): [number, number, number] => {
    const lx = along, lz = (row - (ROWS - 1) / 2) * ROW_PITCH;
    const x = vx + lx * c - lz * s, z = vz + lx * s + lz * c;
    return [x, z, groundHeight(x, z)];
  };

  // ---- trellis rows: posts (instanced), top wire, grape canopy cards
  const NPOST = Math.round(ROW_LEN / 1.4) + 1;              // G-spec: posts every ~1.4 m
  const postGeo = new THREE.BoxGeometry(0.11, 1.9, 0.11);   // G-spec: Ø10–12 cm
  const postMat = mats.plankDark;
  const posts: THREE.InstancedMesh | null = new THREE.InstancedMesh(postGeo, postMat, ROWS * NPOST);
  posts.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  const qt = new THREE.Quaternion();
  const eu = new THREE.Euler();
  let pi = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let i = 0; i < NPOST; i++) {
      const along = -ROW_LEN / 2 + (i / (NPOST - 1)) * ROW_LEN;
      const [x, z, y] = at(r, along);
      if (underShack(x, z)) continue;              // no post inside Garrick's walls (see SHACK_RECT)
      eu.set(0, yaw + (i % 3 - 1) * 0.04, 0);
      qt.setFromEuler(eu);
      m4.compose(new THREE.Vector3(x, y + 0.85, z), qt, new THREE.Vector3(1, 1, 1));
      posts.setMatrixAt(pi++, m4);
    }
    // top wire + mid wire: six grounded segments per row (one long straight wire floats
    // above or buries itself under the slope as soon as the ground moves). PERF: flat()
    // — 60 grey wire segments used to be their own lam('wire') bucket; now they ride the
    // vineyard's single vertex-coloured flat merge.
    const ZW = new THREE.Vector3(0, 0, 1);
    for (const wy of [1.55, 0.95]) {
      const SEGS = 6;
      for (let sI = 0; sI < SEGS; sI++) {
        const [ax, az, ay] = at(r, -ROW_LEN / 2 + (sI / SEGS) * ROW_LEN);
        const [bx, bz, by] = at(r, -ROW_LEN / 2 + ((sI + 1) / SEGS) * ROW_LEN);
        if (underShack(ax, az) || underShack(bx, bz)) continue;   // a wire must not cross the hut
        const dx = bx - ax, dy = by - ay, dz = bz - az;
        const len = Math.hypot(dx, dy, dz);
        const wg = new THREE.BoxGeometry(0.05, 0.05, len);
        wg.translate(0, 0, len / 2);
        wg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ZW, new THREE.Vector3(dx, dy, dz).normalize()));
        k.flat(wg, 0x8b8f94, { p: [ax, ay + wy, az] });
      }
    }
  }
  posts.instanceMatrix.needsUpdate = true;
  posts.count = pi;
  g.add(posts);

  // grape canopy + hanging clusters: two instanced draws for the whole vineyard.
  // V1-01 family (black-card read): the shared grape material has no emissive floor, so
  // sun-averted leaves collapsed to black (vp1_20). Local card materials carry the same
  // small emissive floor the tree/bush cards got in world-3a, and the instance tints are
  // biased to the lit end of the flora ladder (NOTES_ART_FLORA §3). KEPT TEXTURED.
  const vine = lam('vineLeaf', { map: mats.grape.map ?? null, alphaTest: 0.35, side: THREE.DoubleSide, color: 0xe4ecd4, emissive: 0x2e411f });
  const vineCluster = lam('vineCluster', { map: mats.grape.map ?? null, alphaTest: 0.32, side: THREE.DoubleSide, color: 0xd8c0a8, emissive: 0x301c12 });
  {
    // GROUNDING (round 3 floating-prop audit): the vine card grows UP from its origin (geo y
    // 0..1.32), so the old y + 0.99 left all 200 vine plants hovering a full metre over the soil
    // — a leaf mass on no stems. They now stand on the soil and reach up to the mid wire (0.95 m).
    const cross = crossCard(1.45, 1.32);
    const nCan = ROWS * 40;
    const canopy = new THREE.InstancedMesh(cross, vine, nCan);
    canopy.frustumCulled = false;
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), vv = new THREE.Vector3();
    const col = new THREE.Color();
    let ci = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let i = 0; i < 40; i++) {
        const along = -ROW_LEN / 2 + (i / 39) * ROW_LEN;
        const [x, z, y] = at(r, along);
        if (underShack(x, z)) continue;              // no canopy inside the hut's footprint
        const sc = 0.85 + Math.sin(i * 1.7 + r) * 0.18;
        ee.set(-0.12, yaw + Math.sin(i * 0.7) * 0.1, 0);
        qq.setFromEuler(ee);
        mm.compose(vv.set(x, y + 0.08, z), qq, new THREE.Vector3(sc, sc, sc));
        canopy.setMatrixAt(ci, mm);
        col.setHex(i % 10 < 3 ? PAL.canopySun : i % 10 < 8 ? PAL.canopy : PAL.oliveDeep);
        canopy.setColorAt(ci, col);
        ci++;
      }
    }
    canopy.count = ci;
    canopy.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    g.add(canopy);

    const clusterGeo = twoSided(new THREE.PlaneGeometry(0.72, 0.95));
    clusterGeo.translate(0, -0.45, 0);
    const nClus = ROWS * 12;
    const clusters = new THREE.InstancedMesh(clusterGeo, vineCluster, nClus);
    clusters.frustumCulled = false;
    let qi = 0;
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < 12; i++) {
      const [x, z, y] = at(r, -ROW_LEN / 2 + (i / 11) * ROW_LEN + 0.7);
      if (underShack(x, z)) continue;              // no bunch hanging through a wall
      ee.set(0, yaw + (i % 2) * 0.9, 0);
      qq.setFromEuler(ee);
      mm.compose(vv.set(x, y + 1.0, z), qq, new THREE.Vector3(1, 1, 1));
      clusters.setMatrixAt(qi++, mm);
    }
    clusters.instanceMatrix.needsUpdate = true;
    g.add(clusters);
  }

  // ---- red barn — V0-04: solved clear of the channel AND the lane, plank skin, real door
  // (the old fixed site (56,46) put the shell in the river and across the road).
  const rowBlock = {
    x0: Math.min(...[0, 1, 2, 3, 4].flatMap((r) => [-ROW_LEN / 2, ROW_LEN / 2].map((a) => at(r, a)[0]))),
    x1: Math.max(...[0, 1, 2, 3, 4].flatMap((r) => [-ROW_LEN / 2, ROW_LEN / 2].map((a) => at(r, a)[0]))),
    z0: Math.min(...[0, 1, 2, 3, 4].flatMap((r) => [-ROW_LEN / 2, ROW_LEN / 2].map((a) => at(r, a)[1]))),
    z1: Math.max(...[0, 1, 2, 3, 4].flatMap((r) => [-ROW_LEN / 2, ROW_LEN / 2].map((a) => at(r, a)[1]))),
  };
  const site = solveBarnSite(rowBlock);
  BARN_RECT = { x0: site.x - site.w / 2 - 0.25, x1: site.x + site.w / 2 + 0.25, z0: site.z - site.d / 2 - 0.25, z1: site.z + site.d / 2 + 0.25 };
  BARN_CLEAR = { river: site.riverClear, road: site.roadClear };
  // eslint-disable-next-line no-console
  console.log(`[vineyard] rows ${ROWS}×${ROW_LEN} m pitch ${ROW_PITCH} yaw ${(yaw * 57.2958).toFixed(1)}° · barn @${site.x},${site.z} · clear: river ${site.riverClear} m, road ${site.roadClear} m`);
  const bx = site.x, bz = site.z, by = site.y;
  const BW = site.w, BD = site.d;
  const doorZ = bz + BD / 2;                 // the front faces the lane + the rows
  // NOTES_MINE_CAMPS measured: wall maroon-red plank, shingle roof #482B2E, cream-tan trim
  // PERF: only the two TEXTURED barn skins stay dedicated materials. The cream trim and
  // the dark recesses are solid colours — they ride the flat() merge (same colour maths).
  const barnWall = lam('barnPlank', { map: barnPlankTexture() });
  const barnRoof = lam('barnRoof', { map: mats.roofTex, color: 0x59393a, emissive: 0x1c1414 });
  const TRIM = 0xc9a06a, DARK = 0x241610;
  k.boxT(mats.atlas, 'limestone', BW + 0.7, 0.62, BD + 0.7, { p: [bx, by + 0.16, bz] }, 1.9, 0.9);  // stone plinth
  k.add(geoBox(BW, 6.2, BD, 2.4), barnWall, { p: [bx, by + 3.5, bz] }, 1);
  for (const sz of [-1, 1]) {
    k.add(geoGable(BD, 3.1, 0.4, 2.4), barnWall, { p: [bx, by + 6.6, bz + sz * (BD / 2 - 0.2)], r: [0, Math.PI / 2, 0] }, sz < 0 ? 0.94 : 1);
  }
  addRoof(k, barnRoof, { w: BD + 1.6, len: BW + 1.6, rise: 3.2, cx: bx, cz: bz, base: by + 6.6, axis: 'x' });
  // board-and-batten corners + a mid rail so the long walls are not flat
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.flatBox(TRIM, 0.3, 6.4, 0.3, { p: [bx + sx * (BW / 2 - 0.1), by + 3.6, bz + sz * (BD / 2 - 0.1)] });
  }
  k.flatBox(shade(TRIM, 1.02), BW + 0.14, 0.26, 0.16, { p: [bx, by + 3.9, doorZ + 0.06] });
  k.flatBox(shade(TRIM, 0.96), 0.16, 0.26, BD + 0.14, { p: [bx - BW / 2 - 0.06, by + 3.9, bz] });
  k.flatBox(shade(TRIM, 0.96), 0.16, 0.26, BD + 0.14, { p: [bx + BW / 2 + 0.06, by + 3.9, bz] });
  // big doors: dark recess, cream jamb/lintel, two plank leaves with Z-braces
  const doorW = 4.6, doorH = 5.0;
  k.flatBox(DARK, doorW, doorH, 0.3, { p: [bx, by + doorH / 2 + 0.3, doorZ - 0.06] });
  for (const sx of [-1, 1]) k.flatBox(TRIM, 0.42, doorH + 0.8, 0.34, { p: [bx + sx * (doorW / 2 + 0.2), by + doorH / 2 + 0.5, doorZ + 0.05] });
  k.flatBox(shade(TRIM, 1.04), doorW + 1.2, 0.42, 0.34, { p: [bx, by + doorH + 0.75, doorZ + 0.05] });
  for (const sx of [-1, 1]) {
    const lx = bx + sx * doorW / 4;
    k.box(mats.plank, doorW / 2 - 0.1, doorH - 0.15, 0.16, { p: [lx, by + doorH / 2 + 0.3, doorZ + 0.12] }, 1.2, 1);
    k.flatBox(shade(TRIM, 1.1), doorW / 2 - 0.3, 0.2, 0.1, { p: [lx, by + 1.1, doorZ + 0.2] });
    k.flatBox(shade(TRIM, 1.1), doorW / 2 - 0.3, 0.2, 0.1, { p: [lx, by + doorH - 0.6, doorZ + 0.2] });
    k.flatBox(shade(TRIM, 1.05), 0.22, doorH - 0.8, 0.1, { p: [lx, by + doorH / 2 + 0.3, doorZ + 0.2], r: [0, 0, sx * 0.62] });
  }
  // hayloft: gable door, trim frame, cantilevered hoist beam
  k.flatBox(DARK, 2.6, 2.0, 0.2, { p: [bx, by + 7.6, doorZ - 0.18] });
  k.flatBox(shade(TRIM, 1.05), 3.1, 0.3, 0.24, { p: [bx, by + 8.75, doorZ - 0.14] });
  for (const sx of [-1, 1]) k.flatBox(TRIM, 0.28, 2.4, 0.24, { p: [bx + sx * 1.5, by + 7.6, doorZ - 0.14] });
  k.box(mats.plankDark, 0.2, 0.2, 2.6, { p: [bx, by + 9.1, doorZ + 1.1] }, 1.1, 1);
  // two small windows either side of the doors (dark glass + cream surround + muntin)
  for (const sx of [-1, 1]) {
    const wx = bx + sx * 5.2;
    k.flatBox(shade(TRIM, 1.02), 1.5, 1.5, 0.18, { p: [wx, by + 4.4, doorZ + 0.06] });
    k.flatBox(DARK, 1.15, 1.15, 0.1, { p: [wx, by + 4.4, doorZ + 0.14] });
    k.flatBox(TRIM, 0.12, 1.15, 0.08, { p: [wx, by + 4.4, doorZ + 0.2] });
  }
  for (let i = 0; i < 5; i++) k.flatBox(TRIM, 0.3, 6.2, 0.2, { p: [bx - 6 + i * 3, by + 3.5, doorZ + 0.07] });
  // hay stacked at the door (V2-03: never giants)
  k.cylT(mats.hay, 'hay', 0.85, 0.9, 1.15, 9, { p: [bx + 3.4, by + 0.58, doorZ + 1.5], r: [Math.PI / 2, 0, 0.2] }, 1.4, 1);
  k.cylT(mats.hay, 'hay', 0.8, 0.85, 1.05, 9, { p: [bx + 5.0, by + 0.55, doorZ + 1.1], r: [Math.PI / 2, 0, -0.3] }, 1.4, 0.92);
  k.cylT(mats.hay, 'hay', 0.88, 0.88, 1.2, 9, { p: [bx + 4.2, by + 1.62, doorZ + 1.3], r: [Math.PI / 2, 0, 0.05] }, 1.4, 1.06);

  // ---- crates (interactable manifest crates), barrels, wheelbarrow, tools
  // PERF: the crate body used its own lam('crate') (plank map × 0xc8a870); the colour now
  // rides mats.plank as a vertex tint, so barn doors + crates + shack timber share ONE
  // textured bucket. Battens/lids/open interiors are solid colours → flat().
  const crates: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    const along = -12 + (i % 4) * 8.5;
    const row = 1 + Math.floor(i / 4);
    const [x, z, y] = at(row, along);
    const s2 = 0.95 + (i % 3) * 0.14;
    const ry = yaw + i * 0.5;
    k.box(mats.plank, s2, s2, s2, { p: [x, y + s2 / 2, z], r: [0, ry, 0] }, 1.2, tintLin(0xc8a870));
    // corner battens make it read as a crate, not a cube
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.flatBox(0x6f4f28, 0.12, s2 * 1.02, 0.12, { p: [x + sx * s2 * 0.42, y + s2 / 2, z + sz * s2 * 0.42], r: [0, ry, 0] });
    }
    k.flatBox(shade(0xd8bd8a, 1.05), s2 * 1.04, 0.1, s2 * 1.04, { p: [x, y + s2 + 0.04, z], r: [0, ry, 0] });
    if (i % 3 === 0) {
      // open crate interior — was a loose PlaneGeometry mesh (its own draw); now a thin
      // flat box merged into the shared colour bucket
      k.flatBox(0x3b2a14, s2 * 0.94, 0.06, s2 * 0.94, { p: [x, y + s2 + 0.09, z], r: [0, ry, 0] });
    }
    crates.push(new THREE.Vector3(x, y + s2, z));
  }
  // press / vat — parked by the barn apron (was floating mid-plot at v.x-16)
  const pxv = bx - BW / 2 - 2.6, pzv = bz + 1.4, pyv = groundHeight(pxv, pzv);
  k.cylT(mats.plank, 'bark', 1.5, 1.35, 1.6, 12, { p: [pxv, pyv + 0.8, pzv] }, 1.5, 1);
  // must surface: intended solid grape purple (the old cylT silently discarded the colour)
  k.flat(geoCyl(1.35, 1.35, 0.1, 12), 0x5b2740, { p: [pxv, pyv + 1.55, pzv] });
  k.box(mats.plankDark, 0.3, 1.9, 0.3, { p: [pxv, pyv + 2.4, pzv] }, 1, 1);
  // barrel stacks (V2-03: the old 1.0 m barrels read as giants next to the posts).
  // PERF: hoops were a lam('hoop') colour that cylT discarded (they rendered as bark);
  // they are now their intended iron grey and ride the flat() merge.
  for (const [ox, oz, n] of [[bx + 6.4, bz - 6.2, 3], [bx - 7.2, bz - 5.4, 2], [vx + 4, vz + 6.6, 3]] as const) {
    for (let i = 0; i < n; i++) {
      const x = ox + (i % 2) * 0.7 - 0.35, z = oz + Math.floor(i / 2) * 0.68;
      const y = groundHeight(x, z);
      const bs = 0.55 + (i % 3) * 0.05;
      k.cylT(mats.plank, 'bark', 0.28 * bs * 2, 0.31 * bs * 2, 0.7 * bs * 2, 10, { p: [x, y + 0.35 * bs * 2, z], r: [0, hash1(x * 3 + z) * 3.14, 0] }, 1.5, 1);
      for (const hy of [0.16, 0.54]) k.flat(geoCyl(0.32 * bs * 2, 0.32 * bs * 2, 0.06, 10), 0x5c5f63, { p: [x, y + hy * bs * 2, z] });
    }
  }

  // ---- fence around the vineyard (instanced posts + rails). V0-04 spec: a GATE GAP in the
  // north line lines up with the lane, so the corridor down a row runs out to the barn.
  // Each polyline is its own addFence call — one continuous list would bridge the gap.
  const atp = (r: number, a: number): [number, number] => { const [x, z] = at(r, a); return [x, z]; };
  const northA: Array<[number, number]> = [], northB: Array<[number, number]> = [];
  for (let i = 0; i <= 26; i++) {
    const a = -ROW_LEN / 2 - 4 + (i / 26) * (ROW_LEN + 8);
    (i <= 6 ? northA : northB).push(atp(-0.9, a));
  }
  const eastEnd: Array<[number, number]> = [];
  for (let i = 0; i <= 12; i++) eastEnd.push(atp(ROWS - 0.1 + (i / 12) * 1.8, ROW_LEN / 2 + 4));
  const south: Array<[number, number]> = [];
  for (let i = 26; i >= 0; i--) south.push(atp(ROWS - 1 + 0.9, -ROW_LEN / 2 - 4 + (i / 26) * (ROW_LEN + 8)));
  const westEnd: Array<[number, number]> = [];
  for (let i = 12; i >= 0; i--) westEnd.push(atp(-0.9 - (i / 12) * 1.8, -ROW_LEN / 2 - 4));
  const fenceLines = [northA, northB, eastEnd, south, westEnd];
  for (const line of fenceLines) addFence(k, mats, line);

  // ---- Garrick's shack — the SHIPPED FORMA HUT, on a cut stone terrace (was 40 plank kit boxes)
  //
  // WHY: `LANDMARKS.garrickShack` (112,60) is the terminus of ROADS.vineyard and the anchor every
  // dependent reads — Deputy Willem's bounty ("Garrick Padfoot … was seen at a shack near the
  // vineyards"), spawns.ts:40-41 (Garrick + his one linked thug), the two bounty pickets in
  // content/wolvesDefias.ts, CampGlow.ts:36, footsteps.ts:86, AudioEngine.ts:383, Minimap.ts, and
  // the G-relative Defias lookout pack in FormaProps.ts. Retiring the procedural camp HERE, rather
  // than moving the anchor, is the only edit that moves nothing: the anchor, the road terminus and
  // the objective point all stay exactly where the lore lane solved them.
  //
  // WHY A PLINTH: the site sits on the centreline of a bank that rises east at a measured 0.355 m
  // per metre, and garrick_shack.glb carries its datum at the doorway with a FLAT floor — set down
  // bare it buries 1.49 m at the back and stands 0.28 m proud at the door. That is why the
  // vineyards scan (landmarks/Vineyards.ts, which is where this asset's other row lives) found
  // ZERO admissible cells within 17 m of the anchor and left a note for the lane owner: "retire the
  // procedural camp in Vineyard.ts — the hut then wants the anchor plus a terraced foundation".
  // This is that foundation: garrick_shack_plinth.glb is a flat cut terrace 0.44 m over the site's
  // natural ground, retaining-faced downhill, buried uphill, reached by a five-riser stone stair off
  // the lane, with the DOORWAY left as a recess down to natural ground — because World.heightAt
  // (World.ts:375-386) knows the abbey floors and the bridge decks ONLY, so a raised deck is
  // invisible to characters, and Enemy.spawnMob gives Garrick home 112.41,60.9, INSIDE the hut's own
  // plan. The recess is what keeps him standing on grass instead of inside solid stone.
  // playtests/round3/world-landmarks-forma/shack-swap/shack_plinth.ts derives every number here.
  const sh = LANDMARKS.garrickShack;
  const sy = groundHeight(sh.x, sh.z);
  /** terrace top over the site's natural ground — the hut's floor line (shack_plinth.ts §1-2) */
  const SHACK_LIFT = 0.44;
  const placeSiteProp = (file: string, y: number, name: string, tag: string): void => {
    void ModelLibrary
      .place(`/models/landmarks/vineyards/${file}.glb`, new THREE.Vector3(sh.x, y, sh.z), SHACK_ROT, 1, undefined, { merge: true })
      .then((obj) => {
        if (!obj) return;                       // a missing .glb resolves null: never a boot gate
        obj.name = name;                        // the handle playtests search the scene graph for
        obj.userData.landmark = { pack: 'vineyard-site', tag: `Garrick’s shack: ${tag} (LANDMARKS.garrickShack ${sh.x},${sh.z})`, minTier: 'minimal' };
        g.add(obj);
      });
  };
  placeSiteProp('garrick_shack_plinth', sy, 'forma-shack-plinth', 'cut stone terrace');
  placeSiteProp('garrick_shack', sy + SHACK_LIFT, 'forma-garrick-shack', 'the hut itself, door open west down the lane');
  // torn Stormwind banner nailed up, still flying the wrong way — re-homed to the door's south-west
  // cheek: the old post stood at (sh.x+2.9, sh.z+1.0), which is now INSIDE the hut's hull.
  const torn = new THREE.Mesh(wavePlane(1.5, 1.9, 5, 4), mats.banner);
  torn.position.set(sh.x - 2.6, sy + 2.2, sh.z - 1.5);
  torn.rotation.y = 1.2;
  ctx.registerBanner(torn, 0.16, 2.4);
  g.add(torn);
  // the banner post moved with the hut (its old spot was on top of the new hull), so it too is posed
  // off the ground under its own base rather than the anchor's sample
  k.cylT(mats.plankDark, 'bark', 0.1, 0.12, 3.2, 5, { p: [sh.x - 2.6, groundHeight(sh.x - 2.6, sh.z - 1.5) + 1.6, sh.z - 1.5], r: [0, 0, 0.1] }, 1.1, 1);
  // campfire, bedroll, crate-stool, and the Battered Chest — the camp's dressing stays exactly
  // where it stood: all five props are on natural ground OUTSIDE the terrace footprint, and the
  // fire's offset is load-bearing (CampGlow.ts:36 lights point+(-3.2,+3.4) — same offset here).
  const cf = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), mats.glowWarm);
  cf.position.set(sh.x - 3.2, groundHeight(sh.x - 3.2, sh.z + 3.4) + 0.7, sh.z + 3.4);
  cf.rotation.x = -Math.PI / 2.6;
  ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  g.add(cf);
  // GROUNDING (round 3): the fire ring and the bedroll used the SHACK's single ground sample, so
  // on the slope east of the door the eight stones hovered up to 0.70 m and the bedroll 0.38 m
  // above the surface the player walks. Each now takes the ground under its own position.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rx = sh.x - 3.2 + Math.cos(a) * 1.05, rz = sh.z + 3.4 + Math.sin(a) * 1.05;
    k.sphereT(mats.atlas, 'rock', 0.3, { p: [rx, groundHeight(rx, rz) + 0.13, rz], s: [1, 0.7, 1] }, 6, 4, 1.4, 0.9);
  }
  k.cylT(mats.hay, 'plaster', 0.34, 0.34, 1.7, 7, { p: [sh.x - 1.2, groundHeight(sh.x - 1.2, sh.z + 4.6) + 0.3, sh.z + 4.6], r: [0, 0.7, Math.PI / 2] }, 1.3, 0.9);
  // the chest, moved 3 m in from the lane side of the doorway so it sits on the fire apron where a
  // player walking up the lane finds it (the old spot was against the plank shack's south wall, which
  // the Forma hut's terrace now covers). Because it moves, it takes the round-3 grounding rule with
  // it: `sy` is the ground at the ANCHOR, and the apron it now stands on is 0.59 m lower, so posed on
  // `sy` the chest would float over the very prop the bounty points at (same rule this block now
  // applies to the fire ring and the bedroll).
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.9), lam('chest', { map: mats.plank.map ?? null, color: 0x7a5a33 }));
  chest.position.set(sh.x - 2.05, groundHeight(sh.x - 2.05, sh.z + 2.35) + 0.42, sh.z + 2.35);
  chest.rotation.y = 0.8;
  chest.name = 'batteredChest';       // the quest handle — stays its own named mesh
  g.add(chest);
  // iron band: was a loose Mesh, now merged into the flat bucket (same place/size/tilt)
  k.flatBox(0x63666a, 1.36, 0.14, 0.96, { p: [sh.x - 2.05, groundHeight(sh.x - 2.05, sh.z + 2.35) + 0.52, sh.z + 2.35], r: [0, 0.8, 0] });
  // crooked signpost — V2-17: two posts, near-upright, board text fitted so it cannot
  // run off the edge, and the board is big enough to read at quest distance
  for (const s of [-1, 1]) k.cylT(mats.plankDark, 'bark', 0.1, 0.12, 2.5, 5, { p: [sh.x - 5.4 + s * 1.0, sy + 1.25, sh.z + 5.6], r: [0.03, 0, s * 0.05] }, 1.1, 1);
  k.box(uni('signPelt', { map: signBoardTexture(['PELTSKINNER'], false) }), 2.9, 1.15, 0.11, { p: [sh.x - 5.4, sy + 2.25, sh.z + 5.62], r: [0, -0.06, -0.04] });

  g.add(k.build('vineyard'));
  return { group: g, crates };
}

/**
 * Post-and-rail fence along a polyline. The rails are aimed with a quaternion built from
 * the actual 3D post-to-post direction, so they FOLLOW the ground instead of lying level
 * and floating off the slope at both ends (the old Z-roll Euler was banking, not pitching).
 * Long spans get an extra mid-post so rails never span a dip.
 * Exported: Dressing.ts reuses this for farm/homestead paddocks. Signature is frozen.
 */
export function addFence(k: Kit, mats: Mats, pts: Array<[number, number]>): void {
  const Z = new THREE.Vector3(0, 0, 1);
  const rail = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, hy: number): void => {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.2) return;
    const rg = new THREE.BoxGeometry(0.1, 0.13, len + 0.12);
    rg.translate(0, 0, (len + 0.12) / 2);
    rg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(dx, dy, dz).normalize()));
    k.add(rg, mats.plankDark, { p: [ax, ay + hy, az] }, 1);
  };
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i]!;
    const y = groundHeight(x, z);
    k.box(mats.plankDark, 0.17, 1.35, 0.17, { p: [x, y + 0.62, z], r: [0, (i * 0.7) % 3, 0] }, 1.1, 1);
    if (i === pts.length - 1) continue;
    const [bx, bz] = pts[i + 1]!;
    const by = groundHeight(bx, bz);
    const span = Math.hypot(bx - x, bz - z);
    // mid-post on long spans (keeps the rail line tied to the ground on slopes)
    let ex = bx, ey = by, ez = bz;
    if (span > 2.6) {
      const mx = (x + bx) / 2, mz = (z + bz) / 2, my = groundHeight(mx, mz);
      k.box(mats.plankDark, 0.16, 1.3, 0.16, { p: [mx, my + 0.6, mz], r: [0, (i * 1.3) % 3, 0] }, 1.1, 0.97);
      for (const hy of [0.95, 0.55]) rail(x, y, z, mx, my, mz, hy);
      ex = mx; ey = my; ez = mz;
    }
    for (const hy of [0.95, 0.55]) {
      if (span > 2.6) rail(ex, ey, ez, bx, by, bz, hy);
      else rail(x, y, z, bx, by, bz, hy);
    }
  }
}

/** simple gable roof in an arbitrary material */
function addRoof(k: Kit, m: THREE.Material, o: { w: number; len: number; rise: number; cx: number; cz: number; base: number; axis: 'x' | 'z' }): void {
  const ang = Math.atan2(o.rise, o.w / 2);
  const slopeLen = Math.hypot(o.rise, o.w / 2);
  for (const s of [-1, 1]) {
    const rg = new THREE.BoxGeometry(slopeLen, 0.3, o.len).toNonIndexed();
    const uv = rg.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * slopeLen / 3.2, uv.getY(i) * o.len / 4.0);
    if (o.axis === 'z') { rg.rotateZ(s > 0 ? -ang : Math.PI + ang); k.add(rg, m, { p: [o.cx + s * (o.w / 4), o.base + o.rise / 2, o.cz] }); }
    else { rg.rotateY(Math.PI / 2); rg.rotateX(s > 0 ? ang : Math.PI - ang); k.add(rg, m, { p: [o.cx, o.base + o.rise / 2, o.cz + s * (o.w / 4)] }); }
  }
  if (o.axis === 'z') k.box(m, 0.7, 0.34, o.len + 0.4, { p: [o.cx, o.base + o.rise + 0.05, o.cz] }, 1.2, 0.7);
  else k.box(m, o.len + 0.4, 0.34, 0.7, { p: [o.cx, o.base + o.rise + 0.05, o.cz] }, 1.2, 0.7);
}

export { PAL };

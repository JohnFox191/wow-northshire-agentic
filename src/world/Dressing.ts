/**
 * Dressing — the stuff that turns a heightfield into Elwynn Forest: instanced oaks and
 * pines, 1700 wind-swayed grass cards, rocks, fences, farm plots, the graveyard, signposts
 * and the far silhouettes outside the walls. Every category is instanced and shares a single
 * wind uniform so sway costs nothing.
 *
 * DRAW COST RULE (Round 3 perf lane): every world-spanning category is registered with
 * DrawBudget, which splits it into grid cells so whole cells are frustum-culled and swaps in
 * leaner geometry / hides cells past a distance. One valley-wide InstancedMesh cannot be
 * culled at all — its bounding sphere contains the valley — which measured as ~2/3 of the
 * foliage rasterised off-screen at the Abbey hero viewpoint.
 */
import * as THREE from 'three';
import { LANDMARKS, ABBEY, ROADS } from '../data/layout';
import { Kit, geoCyl, geoQuad, retile, hash1, lam, uni } from './Kit';
import { DrawBudget, chunkInstanced, chunkMesh, crossCards, mergeCards } from './DrawBudget';
import { boulderTexture, signBoardTexture } from './ProceduralTextures';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { groundHeight, riverDist, riverHalf, nearestRoadInfo, HeightField } from './Terrain';
import { addFence } from './Vineyard';

/** everything you must not bury under a tree */
const KEEPOUTS: Array<[number, number, number]> = [
  [0, 2, 24], [0, 20, 15], [0, 28, 8], [ABBEY.graveyard.x, ABBEY.graveyard.z, 11],
  [LANDMARKS.vineyard.x, LANDMARKS.vineyard.z, 30], [LANDMARKS.garrickShack.x, LANDMARKS.garrickShack.z, 11],
  [LANDMARKS.mineEntrance.x, LANDMARKS.mineEntrance.z, 18], [LANDMARKS.koboldCampA.x, LANDMARKS.koboldCampA.z, 12],
  [LANDMARKS.koboldCampB.x, LANDMARKS.koboldCampB.z, 12], [LANDMARKS.farmPlots.x, LANDMARKS.farmPlots.z, 26],
  [LANDMARKS.eastBlockade.x, LANDMARKS.eastBlockade.z, 12], [LANDMARKS.riverBridgeE.x, LANDMARKS.riverBridgeE.z, 12],
  [LANDMARKS.sRoadSouthBridge.x, LANDMARKS.sRoadSouthBridge.z, 12], [LANDMARKS.southGate.x, LANDMARKS.southGate.z, 12],
  [LANDMARKS.spawn.pos.x, LANDMARKS.spawn.pos.z, 7], [LANDMARKS.eagan.x, LANDMARKS.eagan.z, 8],
  [LANDMARKS.vendorsW.x, LANDMARKS.vendorsW.z, 10], [LANDMARKS.millyWagon.x, LANDMARKS.millyWagon.z, 9],
  [LANDMARKS.wRoad.x + 20, LANDMARKS.wRoad.z, 12],
];

export function canPlace(x: number, z: number, pad = 0): boolean {
  if (Math.abs(x) > 185 || Math.abs(z) > 190) return false;
  for (const [kx, kz, kr] of KEEPOUTS) if (Math.hypot(x - kx, z - kz) < kr + pad) return false;
  // V2-10 family: nothing may grow INSIDE the abbey terrace (42 × 46 at y 1.45) or on the
  // cobble plaza disc — cards and rocks used to poke through the paving.
  if (Math.abs(x) < 22.5 + pad && z > -21 - pad && z < 27 + pad) return false;
  if (Math.hypot(x - ABBEY.plaza.x, z - ABBEY.plaza.z) < 13.5 + pad) return false;
  const road = nearestRoadInfo(x, z);
  if (road.dist < road.width * 0.5 + 1.6 + pad) return false;
  if (riverDist(x, z) < riverHalf(z) + 2.2 + pad) return false;
  const y = groundHeight(x, z);
  const sx = groundHeight(x + 1.5, z) - groundHeight(x - 1.5, z);
  const sz = groundHeight(x, z + 1.5) - groundHeight(x, z - 1.5);
  if (Math.hypot(sx, sz) / 3 > 0.85) return false; // no trees on cliff faces
  if (y > 30) return false;
  return true;
}

/** scatter n points inside a rect/annulus with rejection sampling */
/** Uniform over the valley ellipse (centre -7.5,-7.5; radii ~152 x 128). */
function scatter(n: number, seed: number, test: (x: number, z: number) => boolean, out: Array<[number, number]>): void {
  let tries = 0;
  while (out.length < n && tries < n * 60) {
    tries++;
    const a = hash1(seed + tries * 7) * Math.PI * 2;
    const r = Math.sqrt(hash1(seed + tries * 13));
    const x = -7.5 + Math.cos(a) * r * 150;
    const z = -7.5 + Math.sin(a) * r * 126;
    if (test(x, z)) out.push([x, z]);
  }
}

export interface Dressing {
  group: THREE.Group;
  /** grass container (chunked cells live inside it) — the governor switches this one `.visible` */
  grass: THREE.Object3D;
  /** shared clock every wind-swayed card material samples */
  windU: { value: number };
  /** chunk/frustum/LOD manager for everything built here — World drives `budget.update` */
  budget: DrawBudget;
  /** tier density: 0 full, 1 low, 2 minimal — thins per-cell counts for farm/bush/rock/pine */
  setTier(level: 0 | 1 | 2): void;
}

/** grid edge for the broad sparse categories (bush/rock/crop/props). This is NOT chosen by
 *  "what looks culled" — it is a draw-call budget: on SwiftShader each submitted draw call
 *  costs ~0.5-1 ms of CPU no matter how few triangles it carries, and the canopy pose (camera
 *  pitched up: the frustum then spans most of the map) measured 535 draws at CELL 55 against
 *  the base's 89, i.e. 2.5 fps vs 3.7. 90 m cells keep the off-frustum win (the Abbey hero
 *  view still rejects everything behind/beside it) at ~a quarter of the cell count. */
const CELL = 90;
/** trees get a tighter grid: they are the one category whose cull is worth the extra calls,
 *  a copse cell is 60-300 leaf cards and the hero views are all tree-framed */
const TREE_CELL = 75;
/** oak limbs are stubby and live INSIDE the leaf mass: past this they are sub-pixel noise */
const LIMB_FAR = 48;
/** 1 m grass cards: gone from the frame at this range long before they leave the frustum */
const GRASS_FAR = 42;
/** far boulders read as speckle on the heightfield; their 80-tri shells do not need drawing */
const ROCK_FAR = 96;
/** bushes: a 2.4 m crossed pair is a green smudge past this, at ~20 px tall */
const BUSH_FAR = 66;
/** farm crops: a 1.15 m cross card in a plot the player walks past, not through */
const CROP_FAR = 110;
/** The lean-swap distance. This is NOT a "when it stops being a tree" distance, it is the
 *  distance at which a 5.2 × 4.2 m leaf card is under ~60 px on screen: past it, four crossed
 *  cards and two are indistinguishable in a still frame, and the rasteriser pays for half the
 *  leaf fragments it was paying for. Chosen from the Abbey hero pose, where the copses that
 *  dominate the frame sit at 25-90 m: they are exactly what this switch moves. */
const LO_FAR = 46;

export function buildDressing(ctx: Ctx, mats: Mats, budget: DrawBudget): Dressing {
  const g = new THREE.Group();
  g.name = 'dressing';
  const wU = { value: 0 };
  void ctx;

  /** wind sway injected into any card material (phase from the instance/camera-free world pos) */
  const windify = (m: THREE.Material, amp: number): void => {
    m.onBeforeCompile = (sh: { vertexShader: string; uniforms: Record<string, { value: number }> }) => {
      sh.uniforms.uWindT = wU;
      sh.uniforms.uWindA = { value: amp };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWindT;\nuniform float uWindA;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 wip = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
          #else
            vec3 wip = vec3(0.0);
          #endif
          float wph = wip.x * 0.31 + wip.z * 0.24;
          float wsw = sin(uWindT * 1.55 + wph) + 0.35 * sin(uWindT * 3.1 + wph * 1.7);
          float wh = clamp(transformed.y, 0.0, 2.2);
          transformed.x += wsw * uWindA * wh * 0.055;
          transformed.z += wsw * uWindA * wh * 0.032;`);
    };
    m.customProgramCacheKey = () => 'northshire-wind';
  };

  const grassMat = lam('grassWind', { map: mats.grass.map ?? null, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xddeacf, emissive: 0x1b2a12 });
  windify(grassMat, 1.15);
  // V1-03 — multiplicative tint ladder. Instance colours multiply the card texture, and the
  // card textures are ALREADY mid-green, so tinting with a PAL green (canopy 0x557f31)
  // squared the darkness and every leaf/pine/bush card went near-black. These are
  // near-white hues with a green bias: they shift tone without crushing value.
  const LEAF_SUN = 0xeaf1cf, LEAF_MID = 0xcaddb0, LEAF_SHADE = 0xa6c48e;
  const PINE_SUN = 0xdceab8, PINE_MID = 0xbcd6a2, PINE_SHADE = 0x98b888;
  const leafMat = lam('leafWind', { map: mats.foliage.map ?? null, alphaTest: 0.42, side: THREE.DoubleSide, emissive: 0x243a18 });
  windify(leafMat, 0.55);
  const bushMat = lam('bushWind', { map: mats.bush.map ?? null, alphaTest: 0.42, side: THREE.DoubleSide, emissive: 0x20331a });
  windify(bushMat, 0.45);

  // ---------------------------------------------------------------- oaks
  const oakPts: Array<[number, number]> = [];
  // deliberate copses so the approach to the abbey reads like Elwynn, not a lawn
  const GROVE: Array<[number, number]> = [
    [-19, 41], [18, 37], [-22, 56], [21, 54], [-17, 66], [16, 68],
    [-30, 44], [-38, 52], [-26, 62], [-44, 38], [-34, 70], [-50, 58],
    [30, 40], [38, 34], [26, 62], [44, 50], [34, 70], [50, 28],
    [-46, 8], [-52, -8], [46, 16], [54, 6], [-40, 84], [-30, 92],
    [22, -34], [34, -28], [-28, -30], [-38, -44], [58, -32], [-58, 22],
  ];
  for (const [gx, gz] of GROVE) {
    for (let i = 0; i < 3; i++) {
      const x = gx + (hash1(gx * 7 + i * 13) - 0.5) * 13, z = gz + (hash1(gz * 5 + i * 17) - 0.5) * 13;
      if (canPlace(x, z, 1.2)) oakPts.push([x, z]);
    }
  }
  scatter(150, 101, (x, z) => {
    // oaks like the valley floor and lower slopes, in loose copses
    const copse = Math.sin(x * 0.045) * Math.cos(z * 0.052) + 0.35;
    return copse > -0.05 && groundHeight(x, z) < 17 && canPlace(x, z, 1.5);
  }, oakPts);
  const trunkGeo = retile(geoCyl(0.36, 0.62, 3.6, 7, 1.9), 'bark');
  const trunks = new THREE.InstancedMesh(trunkGeo, mats.atlas, oakPts.length);
  trunks.frustumCulled = false;
  const mm = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const ee = new THREE.Euler();
  const vv = new THREE.Vector3();
  // V1-03 — ONE scale per tree. Trunk and canopy used to be drawn with two different
  // random scales (hash1(i*31) vs hash1(i*17)), so the canopy of a small tree with a big
  // card set floated up to 2.2 m above the trunk top: a green island in the air. The trunk
  // geometry is 3.6 m tall centred on its origin, so its crown sits at 3.55·sc — the canopy
  // centre is now keyed to exactly that (4.7·sc, card half-height 2.1·sc ⇒ 0.7·sc overlap).
  oakPts.forEach(([x, z], i) => {
    const y = groundHeight(x, z);
    const sc = 0.85 + hash1(i * 31) * 0.6;
    ee.set(0, hash1(i) * 6.28, (hash1(i + 5) - 0.5) * 0.09);
    qq.setFromEuler(ee);
    mm.compose(vv.set(x, y + 1.75 * sc, z), qq, new THREE.Vector3(sc, sc, sc));
    trunks.setMatrixAt(i, mm);
  });
  trunks.instanceMatrix.needsUpdate = true;
  trunks.name = 'oakTrunk';
  g.add(trunks);
  chunkInstanced(budget, trunks, { cell: TREE_CELL });

  // ---- scaffold limbs (NOTES_ART_FLORA §2): bare oak trunks carry 5 stubby limbs that
  // run out into the leaf mass. Without them every tree is a perfect lollipop.
  {
    const limbGeo = retile(geoCyl(0.06, 0.17, 2.0, 5, 0.8), 'bark');
    limbGeo.translate(0, 1.0, 0);                      // grow from its base along +Y
    const limbs = new THREE.InstancedMesh(limbGeo, mats.atlas, oakPts.length * 5);
    limbs.frustumCulled = false;
    let li = 0;
    oakPts.forEach(([x, z], i) => {
      const y = groundHeight(x, z);
      const sc = 0.85 + hash1(i * 31) * 0.6;
      const base = 2.15 + hash1(i * 23) * 0.5;         // where the crown starts to branch
      for (let j = 0; j < 5; j++) {
        const yaw = hash1(i * 11 + j * 3) * 6.283;
        const lift = 0.82 + hash1(i * 13 + j) * 0.5;   // radians out of vertical
        ee.set(lift, yaw, 0, 'YXZ');
        qq.setFromEuler(ee);
        const ls = sc * (0.75 + hash1(i + j * 19) * 0.5);
        mm.compose(vv.set(x, y + (base + j * 0.24) * sc, z), qq, vv.clone().set(ls, ls, ls));
        limbs.setMatrixAt(li++, mm);
      }
    });
    limbs.count = li;
    limbs.instanceMatrix.needsUpdate = true;
    limbs.name = 'oakLimb';
    g.add(limbs);
    // limbs are INSIDE the leaf mass: at the minimal tier half of them can go with zero
    // visible change (the cards draw over them), and the adaptive row is exactly where a
    // frame needs the relief. Canopies are NOT thinned — dropping crown instances would
    // leave bare trunks; crown relief already comes from the LO swap + far distance bands.
    chunkInstanced(budget, limbs, { cell: TREE_CELL, cullDist: LIMB_FAR, fracs: [1, 0.5] });
  }

  // canopy: crossed leaf cards per tree — one instanced draw, and some plane always presents
  // a lit face. Two geometries: FULL (4 verticals + sky-facing cap) near the camera, LEAN
  // (2 crossed verticals + cap) past LO_FAR, where a 5 m card is a couple of pixels wide.
  // Neither is passed through Kit.twoSided(): three.js already flips the shading normal for
  // back faces of a DoubleSide material, so the duplicated triangle set shaded identically
  // and only doubled the triangles AND the fragments every card costs.
  const canopyGeo = (yaws: number[], cap: boolean): THREE.BufferGeometry => {
    const parts = yaws.map((y) => { const q = geoQuad(5.2, 4.2); q.rotateY(y); return q; });
    if (cap) { const c = geoQuad(4.4, 3.6); c.rotateX(-Math.PI / 2); c.translate(0, 1.1, 0); parts.push(c); }   // cap faces the SKY
    return mergeCards(parts);
  };
  const canopyHi = canopyGeo([Math.PI / 4, Math.PI / 4 + Math.PI / 2, 0, Math.PI / 2], true);
  const canopyLo = canopyGeo([0, Math.PI / 2], false);
  const canopy = new THREE.InstancedMesh(canopyHi, leafMat, oakPts.length);
  canopy.frustumCulled = false;
  const col = new THREE.Color();
  oakPts.forEach(([x, z], i) => {
    const y = groundHeight(x, z);
    const sc = 0.85 + hash1(i * 31) * 0.6;            // SAME scale as the trunk + limbs
    ee.set(0, hash1(i * 3) * 6.28, 0);
    qq.setFromEuler(ee);
    mm.compose(vv.set(x, y + 4.7 * sc, z), qq, new THREE.Vector3(sc, sc * (0.82 + hash1(i) * 0.3), sc));
    canopy.setMatrixAt(i, mm);
    const t = hash1(i * 29);
    col.setHex(t < 0.4 ? LEAF_SUN : t < 0.9 ? LEAF_MID : LEAF_SHADE);
    canopy.setColorAt(i, col);
  });
  canopy.instanceMatrix.needsUpdate = true;
  if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
  canopy.name = 'oakCanopy';
  g.add(canopy);
  chunkInstanced(budget, canopy, { cell: TREE_CELL, loGeometry: canopyLo, loDist: LO_FAR });

  // ---------------------------------------------------------------- pines (rim forest)
  const pinePts: Array<[number, number]> = [];
  scatter(210, 505, (x, z) => {
    const out = Math.max(VALLEY_RIM_N() - z, x - 152, -165 - x, z - 128);
    const high = groundHeight(x, z) > 6.5;          // conifer clothing on the spurs
    if (out < -30 && !high) return false;
    return canPlace(x, z, 1.2);
  }, pinePts);
  const crown = pineCrownGeo(3);
  // LEAN far pine: one open spire that covers the same silhouette as the three stacked cones
  // (base y 2.1 → apex y 10.4), 7 tris instead of 42 and none of their interpenetrating
  // internal surfaces — the near pine's three overlapping cones are themselves overdraw.
  const crownLo = new THREE.BufferGeometry();
  {
    const c = new THREE.ConeGeometry(2.5, 8.3, 7, 1, true).toNonIndexed();
    c.translate(0, 6.25, 0);
    const pa = c.getAttribute('position'), ua = c.getAttribute('uv') as THREE.BufferAttribute;
    const posArr: number[] = [], uvArr: number[] = [];
    for (let j = 0; j < pa.count; j++) { posArr.push(pa.getX(j), pa.getY(j), pa.getZ(j)); uvArr.push(ua.getX(j) * 4 / 2.2, ua.getY(j) * 5 / 2.2); }
    crownLo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    crownLo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    crownLo.computeVertexNormals();
    retile(crownLo, 'pineNeedle');
  }
  const pineTrunk = retile(geoCyl(0.26, 0.5, 5.2, 6, 2.0), 'bark');
  // pine crowns are solid cones on the atlas tile whose base IS PAL.pine — tinting them
  // with PAL.pine again put them at ~5 % luminance (the black-fir read on the north road)
  const pineMat = lam('pineCrown', { map: mats.atlasTex, color: 0xffffff, emissive: 0x1f3120 });
  const pineCrown = new THREE.InstancedMesh(crown, pineMat, pinePts.length);
  const pineTrunks = new THREE.InstancedMesh(pineTrunk, mats.atlas, pinePts.length);
  pineCrown.frustumCulled = false; pineTrunks.frustumCulled = false;
  pinePts.forEach(([x, z], i) => {
    const y = groundHeight(x, z);
    const sc = 0.75 + hash1(i * 19) * 0.75;
    ee.set(0, hash1(i * 7) * 6.28, 0);
    qq.setFromEuler(ee);
    mm.compose(vv.set(x, y + 2.6 * sc, z), qq, new THREE.Vector3(sc, sc, sc));
    pineCrown.setMatrixAt(i, mm);
    mm.compose(vv.set(x, y + 2.5 * sc, z), qq, new THREE.Vector3(sc, sc, sc));
    pineTrunks.setMatrixAt(i, mm);
    const t = hash1(i * 41);
    col.setHex(t < 0.3 ? PINE_SUN : t < 0.7 ? PINE_MID : PINE_SHADE);
    pineCrown.setColorAt(i, col);
  });
  pineCrown.instanceMatrix.needsUpdate = true;
  pineTrunks.instanceMatrix.needsUpdate = true;
  if (pineCrown.instanceColor) pineCrown.instanceColor.needsUpdate = true;
  pineCrown.name = 'pineCrown'; pineTrunks.name = 'pineTrunk';
  g.add(pineCrown, pineTrunks);
  chunkInstanced(budget, pineCrown, { cell: TREE_CELL, loGeometry: crownLo, loDist: LO_FAR, fracs: [0.6, 0.3] });
  chunkInstanced(budget, pineTrunks, { cell: TREE_CELL, fracs: [0.6, 0.3] });

  // ---------------------------------------------------------------- grass cards
  const N_GRASS = 1700;
  const crossGeo = new THREE.BufferGeometry();
  {
    const a = geoQuad(1.05, 1.0), b = geoQuad(1.05, 1.0);
    b.rotateY(Math.PI / 2);
    const posArr: number[] = [], uvArr: number[] = [], normArr: number[] = [];
    for (const p of [a, b]) {
      const pa = p.getAttribute('position'), ua = p.getAttribute('uv'), na = p.getAttribute('normal');
      for (let j = 0; j < pa.count; j++) {
        posArr.push(pa.getX(j), pa.getY(j) - 0.5, pa.getZ(j));
        uvArr.push(ua.getX(j), ua.getY(j));
        normArr.push(na.getX(j), na.getY(j), na.getZ(j));
      }
    }
    crossGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    crossGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    crossGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  }
  const grass = new THREE.InstancedMesh(crossGeo, grassMat, N_GRASS);
  grass.frustumCulled = false;
  let gi = 0, tries = 0;
  while (gi < N_GRASS && tries < N_GRASS * 40) {
    tries++;
    const a = hash1(900 + tries * 11) * 6.28318;
    const r = Math.sqrt(hash1(1200 + tries * 17)) * 175;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!canPlace(x, z, 0.2)) continue;
    const y = groundHeight(x, z);
    if (y > 19) continue;
    const sc = 0.7 + hash1(tries * 23) * 0.9;
    ee.set(0, hash1(tries * 5) * 6.283, 0);
    qq.setFromEuler(ee);
    mm.compose(vv.set(x, y + 0.5 * sc, z), qq, new THREE.Vector3(sc, sc * (0.8 + hash1(tries) * 0.7), sc));
    grass.setMatrixAt(gi, mm);
    const t = hash1(tries * 37);
    const near = nearestRoadInfo(x, z);
    const dry = near.dist < near.width * 0.5 + 4 ? 0.35 : 0;
    col.setHex(t < 0.16 + dry ? LEAF_SUN : t < 0.55 ? LEAF_MID : t < 0.85 ? LEAF_MID : LEAF_SHADE);
    grass.setColorAt(gi, col);
    gi++;
  }
  grass.count = gi;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.name = 'grass';
  g.add(grass);
  // grass is the single largest card count in the valley (1 700 crosses = 4 tris + 4 card
  // faces each). Two cheap wins: chunked cells are frustum-culled, and a 1 m card is NOT a
  // readable object past ~46 m, so its cells stop drawing at all past that range.
  const grassCards = chunkInstanced(budget, grass, { cell: 60, cullDist: GRASS_FAR, fracs: [1, 0.6], thinByDistance: true });

  // ---------------------------------------------------------------- bushes + rocks
  // GROUNDING (round 3 floating-prop audit): crossCard() grows UP from its origin (geo y
  // 0..2.0), so the grass-card habit of lifting the instance by half its height left all 150
  // bushes hovering 0.77-1.80 m over the ground the player walks (measured against world.hf.at).
  // The base now sits AT the ground, sunk a few cm so the card's bottom edge cannot catch light
  // on a slope.
  const k = new Kit();
  const bushPts: Array<[number, number]> = [];
  scatter(150, 2002, (x, z) => canPlace(x, z, 0.6) && groundHeight(x, z) < 21, bushPts);
  {
    const bushGeo = crossCards(2.4, 2.0);
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushPts.length);
    bushes.frustumCulled = false;
    bushPts.forEach(([x, z], i) => {
      const y = groundHeight(x, z);
      const sc = 0.8 + hash1(i * 13) * 1.1;
      ee.set(0, hash1(i) * 3.14, 0);
      qq.setFromEuler(ee);
      mm.compose(vv.set(x, y - 0.06 * sc, z), qq, new THREE.Vector3(sc, sc, sc));
      bushes.setMatrixAt(i, mm);
      col.setHex(hash1(i * 7) < 0.3 ? LEAF_SUN : hash1(i * 11) < 0.5 ? LEAF_SHADE : LEAF_MID);
      bushes.setColorAt(i, col);
    });
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.name = 'bush';
    g.add(bushes);
    chunkInstanced(budget, bushes, { cell: CELL, cullDist: BUSH_FAR, fracs: [1, 0.45], thinByDistance: true });
  }
  // ---------------------------------------------------------------- rocks (V1-01 rework)
  const rockPts: Array<[number, number]> = [];
  scatter(150, 3003, (x, z) => canPlace(x, z, 0.3), rockPts);
  const rocks = new THREE.InstancedMesh(boulderGeo(), rockMat(), rockPts.length);
  rocks.frustumCulled = false;
  rockPts.forEach(([x, z], i) => {
    const y = groundHeight(x, z);
    // scale capped at 1.4 m radius in the field and 0.5 m inside the abbey vista, where the
    // old draw reached ~3 m and read as a shard pile (the shot here measured ~100 cm)
    const dAbbey = Math.hypot(x, z);
    const sc = dAbbey < 34 ? 0.2 + Math.min(0.3, hash1(i * 71) * 0.9) : 0.35 + Math.min(1.05, hash1(i * 71) * 1.5);
    ee.set(hash1(i) * 0.3, hash1(i * 3) * 6.28, hash1(i * 5) * 0.3);
    qq.setFromEuler(ee);
    mm.compose(vv.set(x, y + sc * 0.2, z), qq, new THREE.Vector3(sc * (1 + hash1(i) * 0.25), sc * (0.72 + hash1(i * 9) * 0.2), sc));
    rocks.setMatrixAt(i, mm);
    // tint = near-white with ±15 % brightness and a warm/cool granite bias. The material
    // map already carries the mid-grey value, so multiplying by stoneShadow here is what
    // made every boulder near-black (0x5b6060 map × 0x5b6060 tint = RGB 32,36,36).
    const j = 0.86 + hash1(i * 13) * 0.34;
    const warm = hash1(i * 7) < 0.42;
    col.setRGB(j * (warm ? 1.06 : 0.93), j, j * (warm ? 0.93 : 1.1));
    rocks.setColorAt(i, col);
  });
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.name = 'rock';
  g.add(rocks);
  chunkInstanced(budget, rocks, { cell: CELL, cullDist: ROCK_FAR, fracs: [0.8, 0.35], thinByDistance: true });

  // ---------------------------------------------------------------- farms, fences, litter
  const fp = LANDMARKS.farmPlots;
  const cropPts: Array<[number, number]> = [];
  // tilled rects
  for (let i = 0; i < 4; i++) {
    const px = fp.x + (i % 2) * 17 - 8.5, pz = fp.z + Math.floor(i / 2) * 13 - 6;
    const py = groundHeight(px, pz);
    const plot = new THREE.Mesh(new THREE.PlaneGeometry(15, 11), mats.soil);
    plot.rotation.x = -Math.PI / 2;
    plot.rotation.z = 0.04 * (i % 2 ? 1 : -1);
    plot.position.set(px, py + 0.06, pz);
    g.add(plot);
    cropPts.push([px, pz]);
  }
  // every crop row in one instanced draw
  // GROUNDING (round 3): crossCard grows up from its origin, so the old +0.48 lift left all 308
  // crop cards standing 0.48 m above the tilled soil. The card base now sits in the soil.
  {
    const cropGeo = crossCards(1.15, 1.0);
    const nCrop = cropPts.length * 7 * 11;
    const crops = new THREE.InstancedMesh(cropGeo, bushMat, nCrop);
    crops.frustumCulled = false;
    let ci = 0;
    for (const [px, pz] of cropPts) {
      for (let r = 0; r < 7; r++) {
        const rz = pz - 4.6 + r * 1.55;
        for (let c = 0; c < 11; c++) {
          const rx = px - 6.6 + c * 1.32;
          ee.set(0, c * 0.7 + r, 0);
          qq.setFromEuler(ee);
          mm.compose(vv.set(rx, groundHeight(rx, rz) - 0.04, rz), qq, new THREE.Vector3(1, 1, 1));
          crops.setMatrixAt(ci, mm);
          col.setHex(ci % 5 === 0 ? 0xe4dfa8 : ci % 5 === 4 ? 0xb9cc92 : 0xcddcae);
          crops.setColorAt(ci, col);
          ci++;
        }
      }
    }
    crops.count = ci;
    crops.instanceMatrix.needsUpdate = true;
    if (crops.instanceColor) crops.instanceColor.needsUpdate = true;
    crops.name = 'cropRow';
    g.add(crops);
    chunkInstanced(budget, crops, { cell: CELL, cullDist: Math.min(CROP_FAR, 140), fracs: [0, 0] });
  }

  // fence along the farm road + abbey garden + farm plots
  const fenceLines: Array<Array<[number, number]>> = [];
  const fr: Array<[number, number]> = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const x = -30 + t * -98, z = 30 + t * 6 + Math.sin(t * 6) * 1.2;
    fr.push([x, z - 5.2]);
  }
  fenceLines.push(fr);
  const gar: Array<[number, number]> = [];
  for (let i = 0; i <= 10; i++) gar.push([-16 + (i / 10) * 10, 34 + Math.sin(i) * 0.6]);
  for (let i = 0; i <= 8; i++) gar.push([-6 - (i / 8) * 10, 34 - (i / 8) * 12]);
  fenceLines.push(gar);
  const farm: Array<[number, number]> = [];
  for (let i = 0; i <= 16; i++) farm.push([fp.x - 20 + (i / 16) * 40, fp.z + 15]);
  for (let i = 0; i <= 10; i++) farm.push([fp.x + 20, fp.z + 15 - (i / 10) * 30]);
  for (let i = 16; i >= 0; i--) farm.push([fp.x - 20 + (i / 16) * 40, fp.z - 15]);
  fenceLines.push(farm);
  for (const line of fenceLines) addFence(k, mats, line);

  // haystacks, woodpiles, cart, stump, well, wagon wheel
  for (const [hx, hz] of [[fp.x + 14, fp.z - 8], [fp.x + 17, fp.z - 4], [fp.x - 18, fp.z + 9]] as const) {
    const y = groundHeight(hx, hz);
    k.cylT(mats.hay, 'hay', 1.6, 1.75, 2.2, 10, { p: [hx, y + 1.1, hz], r: [Math.PI / 2, 0, 0.1] }, 1.5, 1);
    k.cylT(mats.hay, 'hay', 1.25, 1.35, 1.8, 10, { p: [hx + 0.3, y + 3.0, hz - 0.2], r: [Math.PI / 2, 0, -0.08] }, 1.5, 1.06);
  }
  for (const [wx, wz] of [[-24, 40], [fp.x - 6, fp.z + 20], [LANDMARKS.eagan.x - 3, LANDMARKS.eagan.z + 2]] as const) {
    const y = groundHeight(wx, wz);
    for (let i = 0; i < 5; i++) {
      k.cylT(mats.atlas, 'bark', 0.22, 0.24, 2.4, 6, { p: [wx + (i % 2) * 0.5, y + 0.24 + Math.floor(i / 2) * 0.42, wz], r: [0, 0.3, Math.PI / 2] }, 1.6, 0.95 + (i % 2) * 0.1);
    }
  }
  // well by the plaza crossroads
  const wellX = -14, wellZ = 44, wellY = groundHeight(wellX, wellZ);
  k.cylT(mats.atlas, 'limestone', 1.5, 1.6, 1.2, 10, { p: [wellX, wellY + 0.6, wellZ] }, 1.7, 1.02);
  k.cylT(mats.atlas, 'limestone', 1.7, 1.7, 0.24, 10, { p: [wellX, wellY + 1.3, wellZ] }, 1.4, 1.1);
  k.cylT(mats.atlas, 'water', 1.2, 1.2, 0.06, 10, { p: [wellX, wellY + 1.05, wellZ] }, 1, 0.75);
  for (const s of [-1, 1]) k.box(mats.plankDark, 0.18, 2.4, 0.18, { p: [wellX + s * 1.3, wellY + 2.4, wellZ] }, 1.1, 1);
  k.box(mats.plankDark, 3.2, 0.16, 2.0, { p: [wellX, wellY + 3.7, wellZ], r: [0.42, 0, 0] }, 1.2, 1);
  k.cylT(mats.plankDark, 'bark', 0.1, 0.1, 2.6, 6, { p: [wellX, wellY + 3.4, wellZ], r: [0, 0, Math.PI / 2] }, 1, 1);
  // cart with a broken wheel
  const cartX = -20, cartZ = 34, cartY = groundHeight(cartX, cartZ);
  k.box(mats.plank, 2.2, 0.3, 3.6, { p: [cartX, cartY + 0.9, cartZ], r: [0, 0.5, 0.06] }, 1.2, 1);
  for (const s of [-1, 1]) k.box(mats.plank, 2.2, 0.8, 0.2, { p: [cartX, cartY + 1.35, cartZ + s * 1.7], r: [0, 0.5, 0.06] }, 1.1, 1.05);
  k.cylT(mats.plankDark, 'bark', 0.66, 0.66, 0.14, 12, { p: [cartX - 1.1, cartY + 0.66, cartZ + 1.2], r: [0, Math.PI / 2 + 0.5, 0.4] }, 1.3, 1);
  for (let i = 0; i < 6; i++) k.box(mats.plankDark, 0.1, 1.2, 0.1, { p: [cartX - 1.1, cartY + 0.66, cartZ + 1.2], r: [i * 0.52, Math.PI / 2 + 0.5, 0.4] }, 1, 1.1);
  // stumps + fallen log
  for (const [sx2, sz2] of [[-38, 52], [-44, 30], [62, 26], [-8, -40]] as const) {
    const y = groundHeight(sx2, sz2);
    k.cylT(mats.atlas, 'bark', 0.5, 0.66, 0.9, 8, { p: [sx2, y + 0.4, sz2] }, 1.7, 0.95);
  }
  {
    const lx = -50, lz = 60, ly = groundHeight(lx, lz);
    k.cylT(mats.atlas, 'bark', 0.5, 0.58, 7.5, 8, { p: [lx, ly + 0.5, lz], r: [Math.PI / 2, 0.4, 0] }, 2.2, 1);
  }

  // ---------------------------------------------------------------- graveyard
  const gy2 = ABBEY.graveyard;
  for (let i = 0; i < 14; i++) {
    const a = hash1(i * 61) * 6.28, r = 2 + Math.sqrt(hash1(i * 71)) * 8;
    const x = gy2.x + Math.cos(a) * r, z = gy2.z + Math.sin(a) * r * 0.8;
    const y = groundHeight(x, z);
    const tilt = (hash1(i) - 0.5) * 0.3;
    if (i % 3 === 0) {
      k.box(mats.atlas, 0.5, 1.5, 0.18, { p: [x, y + 0.65, z], r: [tilt, hash1(i * 3) * 3.14, tilt * 0.6] }, 1.4, 1.05);
      k.box(mats.atlas, 1.1, 0.24, 0.7, { p: [x, y + 0.18, z], r: [0, hash1(i * 3) * 3.14, 0] }, 1.3, 0.95);
    } else {
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 0.2), mats.atlas);
      stone.position.set(x, y + 0.5, z);
      stone.rotation.set(tilt, hash1(i * 5) * 3.14, tilt * 0.7);
      k.add(stone.geometry, mats.atlas, { p: [x, y + 0.5, z], r: [tilt, hash1(i * 5) * 3.14, tilt * 0.7] }, 0.92 + hash1(i) * 0.2);
    }
  }

  // ---------------------------------------------------------------- signposts
  // V1-09: the 'NORTHSHIRE / ABBEY' board used to stand at (-6,40) — about 14 m from the
  // abbey gate's own NORTHSHIRE welcome board, so the gate read as a double sign. The
  // abbey gate board is canonical, so this one is gone. Remaining boards are re-baked with
  // signBoardTexture(), which MEASURES the lettering and shrinks it to fit inside a margin
  // (the old bake let 'ECHO RIDGE' run off the right-hand edge), and each board now sits
  // between two posts instead of hovering beside a single one.
  const signs: Array<[number, number, string[], boolean]> = [
    [12, 34, ['GOLDSHIRE', 'SOUTH'], false],
    [22, -4, ['EASTVALE'], true],
    [-4, -30, ['ECHO RIDGE'], false],
    [-56, 38, ['WESTBROOK'], true],
  ];
  for (const [sx3, sz3, lines, arrow] of signs) {
    const y = groundHeight(sx3, sz3);
    for (const s of [-1, 1]) {
      k.cylT(mats.plankDark, 'bark', 0.11, 0.14, 2.75, 6, { p: [sx3 + s * 0.95, y + 1.37, sz3], r: [0, 0, s * 0.02] }, 1.2, 1);
    }
    // Kit.uni caches BY KEY — a constant key would hand EVERY board the first cached
    // material (all four planks showing 'GOLDSHIRE'), so the key must embed the text.
    k.box(uni('signPlank' + lines.join('|') + arrow, { map: signBoardTexture(lines, arrow) }), 2.9, 1.2, 0.12, { p: [sx3, y + 2.34, sz3 + 0.06], r: [0, 0, 0.01] });
    k.box(mats.plankDark, 3.1, 0.14, 0.2, { p: [sx3, y + 2.98, sz3], r: [0, 0, 0.01] }, 1, 1);
  }

  // ---------------------------------------------------------------- distant silhouettes
  const sil = lam('silhouette', { color: 0x88a2b8 });
  const wt = LANDMARKS.westbrookTower;
  const wy = groundHeight(wt.x, wt.z);
  k.cylT(sil, 'limestone', 5.5, 6.5, 22, 8, { p: [wt.x, wy + 11, wt.z] }, 3, 1);
  k.coneT(sil, 'limestone', 7.2, 7, 8, { p: [wt.x, wy + 25, wt.z] }, 2.4, 1);
  k.box(sil, 22, 4, 1.4, { p: [wt.x + 12, wy + 2, wt.z - 4] }, 3, 0.95);
  // Eastvale camp hints at the blockade
  const eb = LANDMARKS.eastBlockade;
  for (const [ox, oz] of [[10, -6], [16, 4], [22, -10]] as const) {
    const x = eb.x + ox, z = eb.z + oz, y = groundHeight(x, z);
    for (let i = 0; i < 4; i++) k.cylT(mats.atlas, 'bark', 0.3, 0.34, 4.2, 6, { p: [x + i * 0.8, y + 0.35, z], r: [0, 0.2, Math.PI / 2] }, 2, 0.9);
    k.box(mats.plankDark, 3.4, 0.24, 1.0, { p: [x + 1.4, y + 0.95, z], r: [0, 0.3, 0] }, 1.2, 1);
    k.box(mats.plankDark, 0.3, 0.9, 0.3, { p: [x, y + 0.45, z] }, 1, 1);
    k.box(mats.plankDark, 0.3, 0.9, 0.3, { p: [x + 2.8, y + 0.45, z] }, 1, 1);
  }
  // the guarded south pass: two tower-ish gatehouses flanking the road
  const sg = LANDMARKS.southGate;
  for (const s of [-1, 1]) {
    const x = sg.x + s * 7, z = sg.z, y = groundHeight(x, z);
    k.box(mats.atlas, 5, 7.5, 5, { p: [x, y + 3.75, z] }, 2, 1);
    k.box(mats.atlas, 6, 0.6, 6, { p: [x, y + 7.8, z] }, 1.5, 1.1);
    k.coneT(ROOFRED(mats), 'limestone', 4.0, 3.4, 4, { p: [x, y + 9.6, z], r: [0, Math.PI / 4, 0] }, 1.8, 1);
  }
  for (const s of [-1, 1]) k.box(mats.plankDark, 0.3, 5.2, 0.3, { p: [sg.x + s * 3.2, groundHeight(sg.x, sg.z) + 2.6, sg.z] }, 1.1, 1);
  k.box(mats.plankDark, 7, 0.4, 0.5, { p: [sg.x, groundHeight(sg.x, sg.z) + 5.4, sg.z] }, 1.2, 1);

  const props = k.build('props');
  g.add(props);
  // Kit merges every prop that shares a material into ONE mesh — right for draw calls, but a
  // merged mesh whose parts span the valley carries a valley-sized bounding sphere and is
  // therefore never culled. Chunking the merged RESULT keeps the per-material merge and gets
  // the culling back (the graveyard does not draw when the player is at the mine).
  for (const m of props.children.slice()) if ((m as THREE.Mesh).isMesh) chunkMesh(budget, m as THREE.Mesh, { cell: CELL, cullDist: 150 });

  const setTier = (level: 0 | 1 | 2): void => { budget.setLevel(level); };
  return { group: g, grass: grassCards, windU: wU, budget, setTier };
}

function ROOFRED(mats: Mats): THREE.Material {
  return lam('roofSil', { map: mats.roofTex, color: 0xa8564a });
}

/**
 * V1-01 — one rounded granite boulder, watertight. The old prop scaled each vertex of a
 * NON-INDEXED icosahedron by a per-vertex random, so the three corners of every triangle
 * moved differently and the "boulder" tore into a pile of black spikes with daylight
 * between the facets. Noise here is keyed to the quantised vertex position, so shared
 * corners agree and the shell stays closed; subdivision 1 gives a rounded silhouette.
 */
function boulderGeo(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const seen = new Map<number, number>();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = (Math.round(x * 97) + 512) * 1048576 + (Math.round(y * 97) + 512) * 1024 + (Math.round(z * 97) + 512);
    let n = seen.get(key);
    if (n === undefined) { n = 0.84 + hash1(key % 100003) * 0.34; seen.set(key, n); }
    pos.setXYZ(i, x * n, y * n * 0.74, z * n);
  }
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.7, uv.getY(i) * 1.7);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** Bright boulder surface + a grey emissive floor so sun-averted faces stay granite, not void. */
function rockMat(): THREE.MeshLambertMaterial {
  return lam('rockBoulder', { map: boulderTexture(), flat: true, color: 0xe9e5da, emissive: 0x303538 });
}

/**
 * Pine crown builder: the shipped near pine stacks 3 capped cones (42 tris); `levels` picks how
 * many of them, which is how the far-LOD single spire is made to match the same silhouette.
 * UVs are re-scaled to the needle tile exactly as the original hand-rolled merge did.
 */
function pineCrownGeo(levels: number): THREE.BufferGeometry {
  const all = [
    { geo: new THREE.ConeGeometry(2.5, 4.6, 7).toNonIndexed(), y: 4.4 },
    { geo: new THREE.ConeGeometry(2.0, 4.2, 7).toNonIndexed(), y: 6.6 },
    { geo: new THREE.ConeGeometry(1.35, 3.6, 7).toNonIndexed(), y: 8.6 },
  ].slice(0, levels);
  const posArr: number[] = [], uvArr: number[] = [];
  for (const c of all) {
    c.geo.translate(0, c.y, 0);
    const pa = c.geo.getAttribute('position'), ua = c.geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let j = 0; j < pa.count; j++) {
      posArr.push(pa.getX(j), pa.getY(j), pa.getZ(j));
      uvArr.push(ua.getX(j) * 4 / 2.2, ua.getY(j) * 5 / 2.2);
    }
    c.geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  out.computeVertexNormals();
  retile(out, 'pineNeedle');
  return out;
}

/** north rim line (kept local so this file does not need the whole VALLEY import) */
function VALLEY_RIM_N(): number { return -150; }

/** heightfield re-export for the nav grid (kept here to avoid a second import site) */
export const hfForNav: HeightField | null = null;
export { ROADS };

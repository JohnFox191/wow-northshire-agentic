/**
 * Northshire Abbey — the hero building (lore §3, abbey_01.jpg + abbey_valley_aerial.jpg).
 *
 * Cruciform limestone basilica on a walled terrace: 32 m nave running north–south, two
 * transepts, a three-tier octagonal tower with spire over the crossing, a glowing rose
 * window and an open arched portal on the south face (the side you walk up to from the
 * plaza), a west portal into the great hall, an exterior stair to the bell landing, and a
 * wooden post-and-rail gate at ABBEY.gate.
 *
 * PERF (B1): every untextured solid-colour fitting (portal voids, gold trim, bell, belfry
 * insets, books, fruit, cloth, canvas, blood/skin, plaster ceiling) routes through
 * Kit.flat()/flatBox() and merges into ONE vertex-coloured draw. All limestone surfaces —
 * including the cone/pyramid/cylinder cap ornaments that previously rode the *white*
 * `tileMat('limestone')` — merge into ONE warm-limestone draw: the white look is folded
 * into per-vertex tints that divide the warm material colour back out (Lambert multiplies
 * material colour × vertex colour, so the product, and the pixels, are unchanged). The 14
 * lancet windows share ONE material + one merged mesh; the 10 warm glow quads merge into
 * one mesh that still references the exact `mats.glowWarm` instance so the flicker
 * animation keeps driving it; the spire joins the roof merge. ~76 abbey draws → ~19.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PAL } from '../data/palette';
import { ABBEY, LANDMARKS } from '../data/layout';
import { Kit, wavePlane, lam, tileMat, twoSided, geoCyl, geoSphere, geoGable, geoQuad } from './Kit';
import { lancetMat, type Mats } from './Mats';
import type { Ctx } from './Ctx';

const T = 0.85;          // wall thickness
const FLOOR = 1.45;      // terrace-top height the whole complex stands on
const NAVE_Z0 = -14;     // north door plane
const NAVE_Z1 = 18;      // south (front) facade
const NAVE_HW = ABBEY.naveWidth / 2;
const NAVE_H = 10.6;
const TR_Z = -3;         // transept band
const TR_LEN = 8.6;      // how far each transept arm sticks out

const LIME_HEX = 0xe4dcc8;                       // the warm coursing tint M carries
const LIME = new THREE.Color(LIME_HEX);          // linear working-space colour of M
// Per-channel reciprocals: an ornament that used to render on the WHITE limestone tile
// material gets its old vertex tint multiplied by these so warm-M × tint' == white × tint.
const INV_LIME: readonly [number, number, number] = [1 / LIME.r, 1 / LIME.g, 1 / LIME.b];

/** Fold a white-limestone tint into one compatible with the warm M material. */
function wT(t: number | readonly [number, number, number]): [number, number, number] {
  const [r, g, b] = typeof t === 'number' ? [t, t, t] : t;
  return [r * INV_LIME[0], g * INV_LIME[1], b * INV_LIME[2]];
}

/** sRGB hex for a flat colour scaled by a Lambert tint (used for shaded flat caps). */
function tintHex(hex: number, t: number): number {
  return new THREE.Color(hex).multiplyScalar(t).getHex();
}

/** Cone (cap pyramid) on the shared warm-limestone merge — pixel-identical to Kit.coneT('limestone'). */
function coneM(k: Kit, M: THREE.Material, r: number, h: number, seg: number, xf: Parameters<Kit['add']>[2], mpt: number, tint: number): void {
  const g = new THREE.ConeGeometry(r, h, seg).toNonIndexed();
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * r) / mpt, uv.getY(i) * h / mpt);
  k.add(g, M, xf, wT(tint));
}
/** Cylinder on the shared warm-limestone merge — pixel-identical to Kit.cylT(…,'limestone'). */
function cylM(k: Kit, M: THREE.Material, rt: number, rb: number, h: number, seg: number, xf: Parameters<Kit['add']>[2], mpt: number, tint: number): void {
  k.add(geoCyl(rt, rb, h, seg, mpt), M, xf, wT(tint));
}
/** Gable prism on the shared warm-limestone merge — pixel-identical to Kit.gableT(…,'limestone'). */
function gableM(k: Kit, M: THREE.Material, w: number, h: number, d: number, xf: Parameters<Kit['add']>[2], mpt: number, tint: number): void {
  k.add(geoGable(w, h, d, mpt), M, xf, wT(tint));
}

export function buildAbbey(ctx: Ctx, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  g.name = 'abbey';
  const k = new Kit();
  const M = tileMat('limestone', LIME_HEX);     // warm Northshire coursing (own texture)
  const ROOF = mats.roof;
  const WOOD = mats.plankDark;
  const roofTex = mats.roofTex;
  roofTex.repeat.set(1, 1);
  // ONE lancet glazing material for every window in the abbey (was 3 seeds across 14 meshes).
  const LANCET = lancetMat(0);
  LANCET.side = THREE.DoubleSide;

  // Warm glow quads (lamps + interior sconces) are merged by hand into a single mesh that
  // uses the SHARED mats.glowWarm instance itself — ctx.registerFlicker drives that exact
  // material, so a Kit vertex-colour clone would freeze the flicker; the merge does not.
  const glowGeos: THREE.BufferGeometry[] = [];
  const glowQuad = (w: number, h: number, p: readonly [number, number, number], ry: number): void => {
    const q = new THREE.PlaneGeometry(w, h).toNonIndexed();
    q.rotateY(ry);
    q.translate(p[0], p[1], p[2]);
    glowGeos.push(q);
  };

  // ---------------------------------------------------------------- terrace + plinth
  const terrace = FLOOR;
  k.boxTileM(M, 42, 1.5, 46, { p: [0, terrace - 0.75, 3] }, 2.0, 0.94); // big platform
  k.boxTileM(M, 44, 0.5, 48, { p: [0, terrace - 1.45, 3] }, 2.0, 0.8);  // footing
  // terrace parapet + steps at the south front
  k.boxTileM(M, 42, 0.55, 0.7, { p: [0, terrace + 0.27, 25.6] }, 2, 1.05);
  for (let s = 0; s < 3; s++) k.boxTileM(M, 13, 0.34, 0.9, { p: [0, terrace - 0.17 - s * 0.34, 26.4 + s * 0.9] }, 1.6, 1.02);
  for (const sx of [-1, 1]) { // cheek walls of the stair
    k.boxTileM(M, 0.7, 1.1, 3.1, { p: [sx * 6.9, terrace - 0.1, 27.6] }, 2, 1);
  }

  // ---------------------------------------------------------------- nave shell
  const naveLen = NAVE_Z1 - NAVE_Z0;
  const naveCz = (NAVE_Z0 + NAVE_Z1) / 2;
  // side walls (x = ±7) in three bays so we can leave window piers
  for (const sx of [-1, 1]) {
    k.boxTileM(M, T, NAVE_H, naveLen, { p: [sx * (NAVE_HW + T / 2), terrace + NAVE_H / 2, naveCz] }, 2.1, sx < 0 ? 1.0 : 0.97);
    // stepped buttresses
    for (let b = 0; b < 5; b++) {
      const bz = NAVE_Z0 + 4.5 + b * 7.2;
      k.boxTileM(M, 1.5, NAVE_H * 0.62, 1.7, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.31, bz] }, 1.6, 1.02);
      k.boxTileM(M, 1.05, NAVE_H * 0.3, 1.25, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.62 + NAVE_H * 0.15, bz] }, 1.6, 1.06);
      k.boxTileM(M, 1.75, 0.4, 1.95, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.94, bz] }, 1.4, 1.1); // surbase
      coneM(k, M, 0.75, 1.5, 4, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.94 + 0.9, bz], r: [0, Math.PI / 4, 0] }, 1.4, 1.04);
    }
    // plinth course
    k.boxTileM(M, 1.15, 0.9, naveLen + 1, { p: [sx * (NAVE_HW + 0.55), terrace + 0.45, naveCz] }, 1.8, 0.86);
  }
  // north end wall (with a modest door for the back route)
  k.boxTileM(M, ABBEY.naveWidth + 2 * T, NAVE_H, T, { p: [0, terrace + NAVE_H / 2, NAVE_Z0 - T / 2] }, 2.1, 0.93);
  k.boxTileM(M, 2.6, 0.7, 1.3, { p: [0, terrace + 5.9, NAVE_Z0 - T / 2] }, 1.6, 1.0); // lintel over north door
  for (const sx of [-1, 1]) k.boxTileM(M, 1.5, 3.6, 1.2, { p: [sx * 2.05, terrace + 1.8, NAVE_Z0 - T / 2] }, 1.6, 0.9);
  k.boxTileM(M, 2.9, 1.1, 1.5, { p: [0, terrace + 4.05, NAVE_Z0 - T / 2] }, 1.5, 1.05); // arch block
  // north door leaf (open, swung)
  k.box(WOOD, 1.35, 3.4, 0.16, { p: [-1.5, terrace + 1.7, NAVE_Z0 - 1.1], r: [0, 0.9, 0] }, 0, 1);

  // south facade: the hero front — jambs + rose band + archivolts around an open portal
  const zf = NAVE_Z1 + T / 2;
  const doorW = 3.5, doorH = 5.4;
  k.boxTileM(M, (ABBEY.naveWidth + 2 * T) / 2 - doorW / 2, NAVE_H, T, { p: [-(doorW / 2 + ((ABBEY.naveWidth + 2 * T) / 2 - doorW / 2) / 2), terrace + NAVE_H / 2, zf] }, 2.1, 1);
  k.boxTileM(M, (ABBEY.naveWidth + 2 * T) / 2 - doorW / 2, NAVE_H, T, { p: [(doorW / 2 + ((ABBEY.naveWidth + 2 * T) / 2 - doorW / 2) / 2), terrace + NAVE_H / 2, zf] }, 2.1, 1);
  k.boxTileM(M, doorW + 1.6, NAVE_H - doorH - 0.2, T, { p: [0, terrace + doorH + (NAVE_H - doorH) / 2 + 0.1, zf] }, 2.1, 1.03);
  // portal jambs + archivolt rings
  for (const sx of [-1, 1]) {
    k.boxTileM(M, 0.85, doorH + 0.6, 1.35, { p: [sx * (doorW / 2 + 0.42), terrace + (doorH + 0.6) / 2, zf + 0.16] }, 1.5, 1.08);
  }
  for (let a = 0; a < 5; a++) { // voussoirs of the arch
    const ang = Math.PI * (0.08 + a * 0.21);
    const r = doorW / 2 + 0.42;
    k.boxTileM(M, 0.95, 0.72, 1.35, { p: [Math.cos(ang) * r, terrace + doorH - 0.5 + Math.sin(ang) * r * 0.72, zf + 0.16], r: [0, 0, ang - Math.PI / 2] }, 1.4, 1.12 - a * 0.02);
  }
  // hood mould + tympanum lintel band
  k.boxTileM(M, doorW + 3.2, 0.5, 1.6, { p: [0, terrace + doorH + 2.15, zf + 0.22] }, 1.5, 1.14);
  k.flatBox(PAL.goldTrim, doorW + 2.2, 0.36, 1.3, { p: [0, terrace + doorH - 0.28, zf + 0.2] });
  // outer doorway reveal (dark interior visible) — flat, merges into the shared colour bucket
  k.flatBox(0x241d16, doorW, doorH, 0.2, { p: [0, terrace + doorH / 2, NAVE_Z1 - 0.1] });
  // open oak door leaves, hung inside
  for (const sx of [-1, 1]) {
    k.box(WOOD, doorW / 2 - 0.1, doorH - 0.35, 0.18, { p: [sx * (doorW / 2 - 0.28), terrace + (doorH - 0.35) / 2, NAVE_Z1 - 0.9], r: [0, sx * 0.75, 0] }, 1.1, 1);
    k.box(mats.plank, doorW / 2 - 0.5, 0.14, 0.22, { p: [sx * (doorW / 2 - 0.5), terrace + doorH * 0.55, NAVE_Z1 - 1.15], r: [0, sx * 0.75, 0] }, 1, 1.2);
  }

  // rose window band on the south facade
  const roseY = terrace + 8.4;
  const roseR = 2.35;
  k.boxTileM(M, 7.2, 5.2, 0.55, { p: [0, roseY, zf + 0.28] }, 1.7, 1.06); // surround block
  const ring = new THREE.TorusGeometry(roseR + 0.32, 0.3, 6, 20);
  k.add(ring.toNonIndexed(), M, { p: [0, roseY, zf + 0.62] }, wT(1.12)); // joins the warm-limestone merge
  const rose = new THREE.Mesh(new THREE.CircleGeometry(roseR, 22), mats.rose);
  rose.position.set(0, roseY, zf + 0.66);
  g.add(rose);
  // thin columns flanking the rose + a carved string course across the facade
  for (const sx of [-1, 1]) {
    cylM(k, M, 0.28, 0.32, 3.0, 8, { p: [sx * 4.4, terrace + 6.4, zf + 0.35] }, 1.2, 1.05);
    k.boxTileM(M, 0.9, 0.35, 0.9, { p: [sx * 4.4, terrace + 4.9, zf + 0.35] }, 1.3, 1.1);
  }
  k.boxTileM(M, ABBEY.naveWidth + 2 * T + 0.4, 0.42, 0.8, { p: [0, terrace + 4.55, zf + 0.3] }, 1.5, 1.12);

  // nave lancets, both sides — one shared glazing material, merged into one mesh
  for (const sx of [-1, 1]) {
    for (let b = 0; b < 4; b++) {
      const wz = NAVE_Z0 + 8 + b * 7.2;
      const wx = sx * (NAVE_HW + T + 0.06);
      const wy = terrace + 6.55;
      k.quad(LANCET, 1.5, 3.1, { p: [wx, wy, wz], r: [0, sx < 0 ? -Math.PI / 2 : Math.PI / 2, 0] });
      k.boxTileM(M, 0.34, 3.7, 2.1, { p: [wx + sx * 0.04, wy, wz] }, 1.4, 1.09); // frame block
      coneM(k, M, 1.05, 1.1, 3, { p: [wx + sx * 0.04, wy + 2.2, wz], r: [0, sx < 0 ? -Math.PI / 2 : Math.PI / 2, 0] }, 1.4, 1.06);
    }
  }

  // ---------------------------------------------------------------- roofs
  const roofOverhang = 0.85;
  const roofRise = 3.6;
  // nave gable: two slopes + ridge cap, red tile, eaves past the wall
  addGableRoof(k, { w: ABBEY.naveWidth + roofOverhang * 2, len: naveLen + roofOverhang * 2, rise: roofRise, cx: 0, cz: naveCz, base: terrace + NAVE_H, axis: 'z', m: ROOF });
  // gable end walls (triangles) north & south
  gableM(k, M, ABBEY.naveWidth + 0.2, roofRise - 0.15, 0.5, { p: [0, terrace + NAVE_H, NAVE_Z1 - 0.1] }, 1.8, 1.0);
  gableM(k, M, ABBEY.naveWidth + 0.2, roofRise - 0.15, 0.5, { p: [0, terrace + NAVE_H, NAVE_Z0 + 0.1] }, 1.8, 0.95);
  // transepts
  for (const sx of [-1, 1]) {
    const armC = sx * (NAVE_HW + TR_LEN / 2);
    const armW = TR_LEN, armD = 9.6, armH = 8.4;
    k.boxTileM(M, armW, armH, armD, { p: [armC, terrace + armH / 2, TR_Z] }, 2.1, sx < 0 ? 0.99 : 0.96);
    k.boxTileM(M, armW + 0.9, 0.9, armD + 0.9, { p: [armC, terrace + 0.45, TR_Z] }, 1.8, 0.85);
    addGableRoof(k, { w: armD + roofOverhang * 2, len: armW + roofOverhang, rise: 2.7, cx: armC, cz: TR_Z, base: terrace + armH, axis: 'x', m: ROOF });
    // transept end gable + rose + portal
    const ex = sx * (NAVE_HW + TR_LEN + T / 2);
    k.boxTileM(M, T, armH, armD, { p: [ex, terrace + armH / 2, TR_Z] }, 2.1, 1.02);
    gableM(k, M, armD + 0.2, 2.55, 0.5, { p: [ex + sx * 0.1, terrace + armH, TR_Z], r: [0, Math.PI / 2, 0] }, 1.8, 1.04);
    k.quad(LANCET, 1.35, 2.8, { p: [ex + sx * 0.55, terrace + 5.6, TR_Z], r: [0, sx < 0 ? -Math.PI / 2 : Math.PI / 2, 0] });
    // side doorway (west = into the great hall, east = Llane's porch)
    k.flatBox(0x241d16, 0.2, 4.2, 2.6, { p: [ex + sx * 0.05, terrace + 2.1, TR_Z + 3.0] });
    k.boxTileM(M, 1.2, 4.9, 0.9, { p: [ex, terrace + 2.45, TR_Z + 1.55] }, 1.5, 1.1);
    k.boxTileM(M, 1.2, 4.9, 0.9, { p: [ex, terrace + 2.45, TR_Z + 4.45] }, 1.5, 1.1);
    k.boxTileM(M, 1.3, 0.6, 3.8, { p: [ex, terrace + 4.6, TR_Z + 3.0] }, 1.5, 1.13);
  }

  // ---------------------------------------------------------------- tower over the crossing
  const tx = ABBEY.tower.x, tz = ABBEY.tower.z;
  const towerBase = terrace + NAVE_H - 0.4;
  // crossing piers (the tower stands on four piers + arches, so the hall stays walkable)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.boxTileM(M, 1.7, NAVE_H + 1.6, 1.7, { p: [tx + sx * 3.5, terrace + (NAVE_H + 1.6) / 2, tz + sz * 3.5] }, 1.9, 1.05);
    k.boxTileM(M, 2.2, 0.6, 2.2, { p: [tx + sx * 3.5, terrace + 0.3, tz + sz * 3.5] }, 1.5, 1.1);
    k.boxTileM(M, 2.1, 0.55, 2.1, { p: [tx + sx * 3.5, terrace + NAVE_H + 1.3, tz + sz * 3.5] }, 1.5, 1.12);
  }
  // crossing arches (thin lintels spanning pier to pier)
  for (const s of [-1, 1]) {
    k.boxTileM(M, 7.2, 0.7, 0.8, { p: [tx, terrace + NAVE_H - 0.6, tz + s * 3.5] }, 1.6, 1.08);
    k.boxTileM(M, 0.8, 0.7, 7.2, { p: [tx + s * 3.5, terrace + NAVE_H - 0.6, tz] }, 1.6, 1.08);
  }
  k.boxTileM(M, 9.4, 0.7, 9.4, { p: [tx, towerBase + 0.35, tz] }, 2.0, 1.0); // tower plinth
  // tier 1: octagon
  cylM(k, M, 3.5, 3.9, 6.0, 8, { p: [tx, towerBase + 3, tz] }, 2.0, 1.04);
  k.boxTileM(M, 8.6, 0.5, 8.6, { p: [tx, towerBase + 0.25, tz] }, 1.6, 1.1); // plinth band
  // belfry: open arches (the bell hangs here) + corner colonettes
  const belfryY = towerBase + 6.0;
  cylM(k, M, 3.25, 3.5, 4.6, 8, { p: [tx, belfryY + 2.3, tz], r: [0, Math.PI / 8, 0] }, 1.9, 1.07);
  for (let a = 0; a < 8; a++) { // arch openings drawn as dark inset quads — flat, merged
    const ang = (a / 8) * Math.PI * 2 + Math.PI / 8;
    const rr = 3.42;
    k.flat(geoQuad(1.5, 3.0), 0x1d1a16, { p: [tx + Math.sin(ang) * rr, belfryY + 2.5, tz + Math.cos(ang) * rr], r: [0, ang, 0] });
  }
  for (const cxx of [-1, 1]) for (const czz of [-1, 1]) {
    cylM(k, M, 0.34, 0.4, 5.4, 6, { p: [tx + cxx * 3.1, belfryY + 2.7, tz + czz * 3.1] }, 1.3, 1.1);
  }
  k.boxTileM(M, 8.0, 0.55, 8.0, { p: [tx, belfryY + 4.85, tz], r: [0, Math.PI / 8, 0] }, 1.5, 1.12); // eaves
  // tier 3: lantern + spire
  const t3 = belfryY + 5.2;
  cylM(k, M, 1.9, 2.35, 3.0, 8, { p: [tx, t3 + 1.5, tz] }, 1.6, 1.05);
  for (let a = 0; a < 4; a++) { // lantern glazing — same shared lancet material
    const ang = (a / 4) * Math.PI * 2;
    k.quad(LANCET, 0.85, 1.7, { p: [tx + Math.sin(ang) * 2.06, t3 + 1.6, tz + Math.cos(ang) * 2.06], r: [0, ang, 0] });
  }
  cylM(k, M, 2.75, 2.9, 0.45, 8, { p: [tx, t3 + 3.2, tz] }, 1.4, 1.12);
  const spireBase = t3 + 3.42;
  // spire in tile red, over a stone drum — joins the roof merge (same texture, same UVs)
  const spireG = new THREE.ConeGeometry(2.74, 7.5, 8).toNonIndexed();
  const spireUv = spireG.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < spireUv.count; i++) spireUv.setXY(i, spireUv.getX(i) * 4.2, spireUv.getY(i) * 3.4);
  k.add(spireG, ROOF, { p: [tx, spireBase + 3.75, tz] });
  // gilt weathervane needle + orb — flat gold, merged
  const vaneY = spireBase + 7.6 + 0.9;
  k.flat(geoCyl(0.05, 0.05, 2.2, 5), PAL.goldTrim, { p: [tx, vaneY, tz] });
  k.flat(geoSphere(0.32, 8, 6), PAL.goldTrim, { p: [tx, vaneY - 1.2, tz] });

  // ---------------------------------------------------------------- exterior bell stair
  const stairTo = { x: ABBEY.bellTowerBase.x + 0.6, z: ABBEY.bellTowerBase.z + 3.4 };
  const landY = belfryY + 0.1;
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const ang = -0.35 + t * 1.75; // wraps around the tower's SE face
    const rr = 5.0;
    k.boxTileM(M, 1.6, 0.3, 1.15, { p: [tx + Math.sin(ang) * rr, terrace + 0.35 + t * (landY - terrace - 0.2), tz + Math.cos(ang) * rr], r: [0, ang, 0] }, 1.5, 1.0 - t * 0.06);
    // rail
    k.box(WOOD, 0.14, 1.0, 0.14, { p: [tx + Math.sin(ang) * (rr + 0.8), terrace + 0.9 + t * (landY - terrace), tz + Math.cos(ang) * (rr + 0.8)] }, 1.1, 1);
  }
  k.boxTileM(M, 3.0, 0.35, 2.6, { p: [stairTo.x + 1.4, landY - 0.2, stairTo.z + 1.0] }, 1.5, 1.05); // landing
  k.boxTileM(M, 3.0, 0.2, 0.3, { p: [stairTo.x + 1.4, landY + 0.6, stairTo.z + 2.25] }, 1.3, 1.1);
  // the bell itself, hung in the belfry opening facing the plaza — flat bronze, merged.
  // The old DoubleSide on the open tube is reproduced EXACTLY by duplicating every tri
  // with a flipped normal (twoSided), so a FrontSide flat merge shades identically.
  k.flat(twoSided(geoCyl(0.42, 0.95, 1.5, 10, 0, true)), 0xa8792f, { p: [tx, belfryY + 2.1, tz + 2.4] });
  k.flat(geoCyl(0.46, 0.46, 0.22, 10), 0xa8792f, { p: [tx, belfryY + 2.95, tz + 2.4] });

  // ---------------------------------------------------------------- interior great hall
  buildInterior(k, ctx, mats, terrace, glowQuad);

  // ---------------------------------------------------------------- plaza, lamps, banners, gate
  // cobble plaza disc in front of the portal
  const plazaY = terrace + 0.02;
  const discGeo = new THREE.CircleGeometry(13, 28).toNonIndexed();
  {
    const uv = discGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 2 - 1) * 13 / 2.1, (uv.getY(i) * 2 - 1) * 13 / 2.1);
  }
  const disc = new THREE.Mesh(discGeo, tileMat('cobble'));
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(0, plazaY + 0.03, ABBEY.plaza.z);
  g.add(disc);

  // gate: post-and-rail wooden gateway at ABBEY.gate
  const gz = ABBEY.gate.z, gy = ctx.y(0, gz);
  for (const sx of [-1, 1]) {
    k.cylT(mats.plank, 'bark', 0.34, 0.42, 4.6, 7, { p: [sx * 3.6, gy + 2.3, gz] }, 1.5, 1);
    k.box(mats.plank, 0.5, 0.5, 0.5, { p: [sx * 3.6, gy + 4.7, gz], r: [0, Math.PI / 4, 0] }, 1.2, 1.15);
    k.box(mats.plankDark, 0.5, 0.55, 7.4, { p: [sx * 1.85, gy + 3.7, gz] }, 1.2, 1);
    k.box(mats.plankDark, 0.42, 0.4, 7.4, { p: [sx * 1.85, gy + 2.5, gz] }, 1.2, 0.9);
  }
  k.box(mats.plankDark, 7.6, 0.55, 0.7, { p: [0, gy + 4.35, gz] }, 1.2, 1.05);
  k.box(mats.sign(['NORTHSHIRE'], true), 3.6, 1.5, 0.12, { p: [0, gy + 3.2, gz + 0.42] });
  // lamp posts on the plaza (warm unlit glow, no shadow map cost)
  for (const [lx, lz] of [[-8.5, 22], [8.5, 22], [-8.5, 30], [8.5, 30]] as const) {
    const ly = ctx.y(lx, lz);
    k.cylT(mats.plankDark, 'bark', 0.13, 0.17, 3.5, 6, { p: [lx, ly + 1.75, lz] }, 1.2, 1);
    k.box(mats.plankDark, 0.44, 0.55, 0.44, { p: [lx, ly + 3.6, lz] }, 1, 1.1);
    glowQuad(1.9, 1.9, [lx, ly + 3.6, lz], Math.PI / 4);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  }
  // two Stormwind banners on the south facade (kept as live meshes: ctx animates their vertices)
  const bTex = mats.banner;
  for (const sx of [-1, 1]) {
    const bg = wavePlane(2.1, 3.4, 6, 5);
    const b = new THREE.Mesh(bg, bTex);
    b.position.set(sx * 5.9, terrace + 7.3, zf + 0.75);
    b.rotation.y = sx * 0.12;
    g.add(b);
    ctx.registerBanner(b, 0.14, 1.7);
    k.box(mats.plankDark, 2.5, 0.16, 0.16, { p: [sx * 5.9, terrace + 9.1, zf + 0.7] }, 1, 1);
    for (const cxx of [-1, 1]) k.cylT(mats.plankDark, 'bark', 0.07, 0.07, 0.5, 5, { p: [sx * 5.9 + cxx * 1.15, terrace + 8.95, zf + 0.7], r: [Math.PI / 2, 0, 0] }, 1, 1);
  }
  // vendor wagons in the west courtyard (Dermot / Janos / Godric / Danil)
  const wv = LANDMARKS.vendorsW;
  for (let i = 0; i < 4; i++) {
    const ang = -1.15 + i * 0.42;
    const wx = wv.x + Math.cos(ang) * 3.2, wz = wv.z + Math.sin(ang) * 7.4 - 2;
    buildWagon(k, ctx, mats, wx, wz, ang + Math.PI / 2, i);
  }
  // planters, urns, haybales, bench — the courtyard litter that sells the place
  for (const [px, pz, s] of [[-4.6, 24.6, 1], [4.6, 24.6, 1], [-11, 20, 0.85], [11.5, 15, 0.9]] as const) {
    const py = terrace;
    k.boxTileM(M, 1.5 * s, 0.8 * s, 1.5 * s, { p: [px, py + 0.4 * s, pz] }, 1.4, 1.02);
    k.box(mats.soil, 1.2 * s, 0.18, 1.2 * s, { p: [px, py + 0.82 * s, pz] }, 1, 1);
    // bush cards merge into one shared bucket; scale goes into the transform, UVs unchanged
    k.add(twoSided(geoQuad(1.5, 1.2)), mats.bush, { p: [px, py + 1.3 * s, pz], r: [0, 0.6, 0], s: [s, s, s] });
    k.add(twoSided(geoQuad(1.5, 1.2)), mats.bush, { p: [px, py + 1.3 * s, pz], r: [0, 2.1, 0], s: [s, s, s] });
  }
  for (const [hx, hz] of [[-14.5, 22], [-16, 25.5], [15, 24]] as const) {
    const hy = ctx.y(hx, hz);
    k.cylT(mats.hay, 'hay', 1.15, 1.15, 1.5, 10, { p: [hx, hy + 0.75, hz], r: [Math.PI / 2, 0.3, 0] }, 1.4, 1);
  }
  k.box(mats.plank, 2.6, 0.5, 0.7, { p: [ABBEY.graveyard.x - 4, ctx.y(ABBEY.graveyard.x - 4, ABBEY.graveyard.z) + 0.55, ABBEY.graveyard.z] }, 1.1, 1);
  for (const sx of [-1, 1]) k.box(mats.plankDark, 0.24, 0.55, 0.6, { p: [ABBEY.graveyard.x - 4 + sx * 1.1, ctx.y(ABBEY.graveyard.x - 4, ABBEY.graveyard.z) + 0.28, ABBEY.graveyard.z] }, 1, 1);

  // garden wall around the terrace (low, with piers) — reads as the monastery precinct
  const wallPts: Array<[number, number, number, number]> = [
    [-21, -16, -21, 26], [21, -16, 21, 26], [-21, 26, -4.5, 26], [4.5, 26, 21, 26], [-21, -16, 21, -16],
  ];
  for (const [x0, z0, x1, z1] of wallPts) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const wy = ctx.y(mx, mz);
    k.boxTileM(M, 0.7, 1.5, len, { p: [mx, wy + 0.75, mz], r: [0, ang, 0] }, 1.8, 1.0);
    k.boxTileM(M, 0.95, 0.28, len, { p: [mx, wy + 1.6, mz], r: [0, ang, 0] }, 1.4, 1.1);
    for (let i = 0; i <= Math.floor(len / 7); i++) {
      const t = len === 0 ? 0 : (i * 7) / len;
      const px2 = x0 + (x1 - x0) * Math.min(1, t), pz2 = z0 + (z1 - z0) * Math.min(1, t);
      k.boxTileM(M, 1.1, 2.0, 1.1, { p: [px2, ctx.y(px2, pz2) + 1.0, pz2] }, 1.5, 1.06);
      coneM(k, M, 0.6, 0.7, 4, { p: [px2, ctx.y(px2, pz2) + 2.35, pz2], r: [0, Math.PI / 4, 0] }, 1.3, 1.1);
    }
  }

  // one mesh for every warm glow quad (4 lamp flames + 6 interior sconces). Uses the
  // SHARED mats.glowWarm instance so ctx.registerFlicker still drives it.
  if (glowGeos.length) {
    const mergedGlow = mergeGeometries(glowGeos, false);
    for (const q of glowGeos) q.dispose();
    if (mergedGlow) {
      const glowMesh = new THREE.Mesh(mergedGlow, mats.glowWarm);
      glowMesh.name = 'abbey_glow';
      glowMesh.matrixAutoUpdate = false;
      glowMesh.updateMatrix();
      g.add(glowMesh);
    }
  }
  const built = k.build('abbey');
  g.add(built);
  return g;
}

// ---------------------------------------------------------------- helpers

/** Two roof slopes + ridge cap + eave fascia. axis 'z' = ridge runs north–south. */
function addGableRoof(k: Kit, o: { w: number; len: number; rise: number; cx: number; cz: number; base: number; axis: 'x' | 'z'; m?: THREE.Material; flatColour?: number }): void {
  const ang = Math.atan2(o.rise, o.w / 2);
  const slopeLen = Math.hypot(o.rise, o.w / 2);
  const thick = 0.34;
  const flat = o.flatColour;
  for (const s of [-1, 1]) {
    // slope slab: local X runs DOWN the slope, local Z runs ALONG the ridge
    const g = new THREE.BoxGeometry(slopeLen, thick, o.len).toNonIndexed();
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * slopeLen / 3.2, uv.getY(i) * o.len / 4.0);
    if (o.axis === 'z') {
      g.rotateZ(s > 0 ? -ang : Math.PI + ang);
      if (flat !== undefined) k.flat(g, flat, { p: [o.cx + s * (o.w / 4), o.base + o.rise / 2, o.cz] });
      else k.add(g, o.m!, { p: [o.cx + s * (o.w / 4), o.base + o.rise / 2, o.cz] });
    } else {
      // ridge along X: rotate the same slab about Y so its fall points ±Z
      g.rotateY(Math.PI / 2);
      g.rotateX(s > 0 ? ang : Math.PI - ang);
      if (flat !== undefined) k.flat(g, flat, { p: [o.cx, o.base + o.rise / 2, o.cz + s * (o.w / 4)] });
      else k.add(g, o.m!, { p: [o.cx, o.base + o.rise / 2, o.cz + s * (o.w / 4)] });
    }
  }
  const dark = 0.55;
  // caps/eaves: the old path shaded them as material-colour × tint; the flat path bakes the
  // same product into the vertex colour (8-bit sRGB round-trip on the baked tint only).
  if (o.axis === 'z') {
    if (flat !== undefined) { k.flatBox(tintHex(flat, dark), 0.75, 0.36, o.len + 0.5, { p: [o.cx, o.base + o.rise + 0.06, o.cz] }); for (const s of [-1, 1]) k.flatBox(tintHex(flat, dark), 0.26, 0.46, o.len, { p: [o.cx + s * (o.w / 2 - 0.1), o.base - 0.12, o.cz] }); }
    else { k.box(o.m!, 0.75, 0.36, o.len + 0.5, { p: [o.cx, o.base + o.rise + 0.06, o.cz] }, 1.2, dark); for (const s of [-1, 1]) k.box(o.m!, 0.26, 0.46, o.len, { p: [o.cx + s * (o.w / 2 - 0.1), o.base - 0.12, o.cz] }, 1.1, dark); }
  } else {
    if (flat !== undefined) { k.flatBox(tintHex(flat, dark), o.len + 0.5, 0.36, 0.75, { p: [o.cx, o.base + o.rise + 0.06, o.cz] }); for (const s of [-1, 1]) k.flatBox(tintHex(flat, dark), o.len, 0.46, 0.26, { p: [o.cx, o.base - 0.12, o.cz + s * (o.w / 2 - 0.1)] }); }
    else { k.box(o.m!, o.len + 0.5, 0.36, 0.75, { p: [o.cx, o.base + o.rise + 0.06, o.cz] }, 1.2, dark); for (const s of [-1, 1]) k.box(o.m!, o.len, 0.46, 0.26, { p: [o.cx, o.base - 0.12, o.cz + s * (o.w / 2 - 0.1)] }, 1.1, dark); }
  }
}

/** The great hall interior: visible through both open portals. */
function buildInterior(k: Kit, ctx: Ctx, mats: Mats, terrace: number, glowQuad: (w: number, h: number, p: readonly [number, number, number], ry: number) => void): void {
  const plaster = 0xd8cdb4; // flat ceiling colour — the whole interior ceiling merges flat
  const floorM = lam('hallFloor', { map: mats.atlasTex, color: 0xb9a883 });
  // floor + plastered walls seen from inside
  k.box(floorM, ABBEY.naveWidth - 0.2, 0.12, NAVE_Z1 - NAVE_Z0 - 0.4, { p: [0, terrace + 0.06, (NAVE_Z0 + NAVE_Z1) / 2] }, 2.4, 1);
  const ceilY = terrace + NAVE_H - 1.1;
  // two colonnades
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const pz = NAVE_Z0 + 5 + i * 6.6;
      cylM(k, tileMat('limestone', LIME_HEX), 0.42, 0.5, NAVE_H - 1.8, 8, { p: [sx * 3.6, terrace + (NAVE_H - 1.8) / 2, pz] }, 1.6, 1.08);
      k.box(mats.atlas, 1.3, 0.4, 1.3, { p: [sx * 3.6, terrace + 0.2, pz] }, 1.4, 1.02);
      k.box(mats.atlas, 1.25, 0.35, 1.25, { p: [sx * 3.6, terrace + NAVE_H - 1.7, pz] }, 1.4, 1.1);
    }
    // arcade beams
    k.box(mats.plankDark, 0.5, 0.7, NAVE_Z1 - NAVE_Z0 - 4, { p: [sx * 3.6, terrace + NAVE_H - 1.3, (NAVE_Z0 + NAVE_Z1) / 2] }, 1.2, 1);
  }
  // ceiling: two plaster slopes (flat-merged, incl. shaded caps)
  addGableRoof(k, { w: ABBEY.naveWidth - 0.6, len: NAVE_Z1 - NAVE_Z0 - 1, rise: 2.4, cx: 0, cz: (NAVE_Z0 + NAVE_Z1) / 2, base: ceilY, axis: 'z', flatColour: plaster });
  // furnishings: altar table, candles, weapon rack, bookcase, trestle table, benches
  k.box(mats.atlas, 3.0, 1.1, 1.4, { p: [0, terrace + 0.55, NAVE_Z0 + 3.2] }, 1.4, 1.06);
  k.box(mats.plank, 3.4, 0.16, 1.7, { p: [0, terrace + 1.18, NAVE_Z0 + 3.2] }, 1.1, 1.1);
  k.flatBox(PAL.bannerBlue, 3.4, 0.7, 0.06, { p: [0, terrace + 0.85, NAVE_Z0 + 4.06] });
  for (const sx of [-1, 1]) {
    cylM(k, tileMat('limestone', LIME_HEX), 0.12, 0.16, 1.5, 6, { p: [sx * 2.4, terrace + 1.9, NAVE_Z0 + 3.4] }, 1, 1.1);
    k.box(mats.hay, 0.1, 0.5, 0.1, { p: [sx * 2.4, terrace + 2.85, NAVE_Z0 + 3.4] }, 1, 1.6);
  }
  // weapon rack (axes + spear butts) and a bookcase
  k.box(mats.plankDark, 0.4, 1.9, 3.4, { p: [-5.6, terrace + 0.95, NAVE_Z0 + 12] }, 1.1, 1);
  for (let i = 0; i < 4; i++) {
    k.cylT(mats.plank, 'bark', 0.06, 0.06, 1.5, 5, { p: [-5.3, terrace + 1.5, NAVE_Z0 + 10.9 + i * 0.8], r: [0.2, 0, 0.25] }, 1, 1);
    k.box(mats.plank, 0.34, 0.5, 0.12, { p: [-5.1, terrace + 2.1, NAVE_Z0 + 10.9 + i * 0.8], r: [0, 0, 0.25] }, 1, 1.1);
  }
  k.box(mats.plankDark, 2.4, 2.4, 0.6, { p: [5.4, terrace + 1.2, NAVE_Z0 + 14] }, 1.1, 1);
  for (let r = 0; r < 3; r++) for (let b = 0; b < 5; b++) {
    k.flatBox([0x7d3826, 0x2f4e9c, 0x3b5f33][r] ?? 0x7d3826, 0.28, 0.42, 0.4, { p: [4.5 + b * 0.36, terrace + 0.55 + r * 0.75, NAVE_Z0 + 14] });
  }
  // trestle table + benches (where the trainees sleep)
  k.box(mats.plank, 4.2, 0.16, 1.7, { p: [0, terrace + 0.86, NAVE_Z1 - 8] }, 1.2, 1.05);
  for (const sx of [-1, 1]) k.box(mats.plankDark, 0.28, 0.86, 1.5, { p: [sx * 1.7, terrace + 0.43, NAVE_Z1 - 8] }, 1.1, 1);
  // three wounded trainees lying on straw (block figures — readable, cheap; all flat-colour)
  for (let i = 0; i < 3; i++) {
    const bx = -3.4 + i * 3.4, bz = NAVE_Z1 - 5.4;
    k.box(mats.hay, 2.3, 0.22, 1.15, { p: [bx, terrace + 0.2, bz] }, 1.3, 1);
    k.flatBox(PAL.bloodBandana, 1.5, 0.34, 0.72, { p: [bx - 0.1, terrace + 0.46, bz] });
    k.flatBox(PAL.skin, 0.42, 0.36, 0.44, { p: [bx - 1.0, terrace + 0.48, bz] });
    k.box(mats.plank, 0.8, 0.2, 0.6, { p: [bx - 1.25, terrace + 0.3, bz] }, 1, 1.2);
  }
  // cellar doorway stub with cage bars (the quest's hidden cellar)
  const cz2 = NAVE_Z1 - 1.2;
  k.flatBox(0x120f0c, 2.2, 2.4, 0.2, { p: [-4.6, terrace + 1.2, cz2] });
  for (let b = 0; b < 4; b++) k.cylT(mats.plankDark, 'bark', 0.06, 0.06, 2.4, 5, { p: [-5.5 + b * 0.6, terrace + 1.2, cz2 - 0.15] }, 1, 1.4);
  k.box(mats.plankDark, 2.6, 0.2, 0.24, { p: [-4.6, terrace + 2.45, cz2 - 0.15] }, 1, 1.3);
  // sconces glowing on the piers (merged into the abbey's single glow mesh)
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    glowQuad(1.5, 1.5, [sx * 3.0, terrace + 4.2, NAVE_Z0 + 7 + i * 9], sx < 0 ? -Math.PI / 2 : Math.PI / 2);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  }
}

/** market wagon: box body, canvas tilt, four wheels, goods on top */
function buildWagon(k: Kit, ctx: Ctx, mats: Mats, x: number, z: number, yaw: number, kind: number): void {
  const y = ctx.y(x, z);
  const W = mats.plank, D = mats.plankDark;
  k.box(D, 2.0, 0.28, 3.4, { p: [x, y + 0.85, z], r: [0, yaw, 0] }, 1.2, 1);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      k.cylT(W, 'bark', 0.52, 0.52, 0.16, 10, { p: [x + Math.cos(yaw) * s * 0.95 + Math.sin(yaw) * t * 1.15, y + 0.52, z - Math.sin(yaw) * s * 0.95 + Math.cos(yaw) * t * 1.15], r: [0, yaw + Math.PI / 2, 0] }, 1.2, 1);
    }
  }
  for (const s of [-1, 1]) k.box(W, 0.16, 0.8, 3.3, { p: [x + Math.cos(yaw) * s * 0.95, y + 1.4, z], r: [0, yaw, 0] }, 1.1, 1);
  for (const s of [-1, 1]) k.box(W, 2.0, 0.8, 0.16, { p: [x, y + 1.4, z + s * 1.6], r: [0, yaw, 0] }, 1.1, 1.05);
  // goods: crates / barrels / produce crates, per vendor
  if (kind === 0) {
    for (let i = 0; i < 3; i++) k.box(W, 0.7, 0.6, 0.7, { p: [x - 0.5 + i * 0.55, y + 1.75, z - 0.8 + i * 0.7], r: [0, yaw + i * 0.4, 0] }, 1, 1.1);
  } else if (kind === 1) {
    for (let i = 0; i < 2; i++) k.cylT(D, 'bark', 0.4, 0.44, 0.95, 9, { p: [x - 0.5 + i, y + 1.6, z], r: [0, yaw, 0] }, 1.1, 1);
  } else if (kind === 2) {
    k.box(mats.hay, 1.6, 0.9, 2.4, { p: [x, y + 1.85, z], r: [0, yaw, 0] }, 1.3, 1);
  } else {
    k.flatBox(0x9c7a3a, 1.5, 0.5, 2.2, { p: [x, y + 1.72, z], r: [0, yaw, 0] });
    for (let i = 0; i < 8; i++) k.flatBox([0xb8452e, 0x7fa344, 0xc9a13c][i % 3] ?? 0xb8452e, 0.24, 0.22, 0.24, { p: [x - 0.6 + (i % 3) * 0.5, y + 2.05, z - 0.7 + Math.floor(i / 3) * 0.5] });
  }
  // canvas tilt hood on two bows (closed slabs — the old DoubleSide was redundant on a box)
  const canvas = 0xd8cdb4;
  for (const s of [-1, 1]) k.flatBox(canvas, 2.1, 0.1, 0.1, { p: [x, y + 2.9, z + s * 1.1], r: [0.35 * s, yaw, 0] });
  k.flatBox(canvas, 2.0, 2.4, 0.1, { p: [x, y + 2.5, z], r: [0, yaw, 0.16] });
  for (const s of [-1, 1]) k.cylT(mats.plankDark, 'bark', 0.07, 0.07, 2.2, 5, { p: [x + Math.cos(yaw) * s * 0.95, y + 2.4, z + s * 1.1], r: [0, yaw, 0.1 * s] }, 1, 1);
}

/**
 * Northshire Abbey — the hero building (lore §3, abbey_01.jpg + abbey_valley_aerial.jpg).
 *
 * Cruciform limestone basilica on a walled terrace: 32 m nave running north–south, two
 * transepts, a three-tier octagonal tower with spire over the crossing, a glowing rose
 * window and an open arched portal on the south face (the side you walk up to from the
 * plaza), a west portal into the great hall, an exterior stair to the bell landing, and a
 * wooden post-and-rail gate at ABBEY.gate. Everything is merged into ~10 draw calls.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { ABBEY, LANDMARKS } from '../data/layout';
import { Kit, wavePlane, lam, tileMat, twoSided, geoQuad } from './Kit';
import { lancetMat, type Mats } from './Mats';
import { flagstoneTexture } from './ProceduralTextures';
import type { Ctx } from './Ctx';

const T = 0.85;          // wall thickness
const FLOOR = 1.45;      // terrace-top height the whole complex stands on
const NAVE_Z0 = -14;     // north door plane
const NAVE_Z1 = 18;      // south (front) facade
const NAVE_HW = ABBEY.naveWidth / 2;
const NAVE_H = 10.6;
const TR_Z = -3;         // transept band
const TR_LEN = 8.6;      // how far each transept arm sticks out

export function buildAbbey(ctx: Ctx, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  g.name = 'abbey';
  const k = new Kit();
  const M = tileMat('limestone', 0xe4dcc8);   // warm Northshire coursing (own texture)
  const ROOF = mats.roof;
  const WOOD = mats.plankDark;
  const roofTex = mats.roofTex;
  roofTex.repeat.set(1, 1);

  // ---------------------------------------------------------------- terrace + plinth
  const terrace = FLOOR;
  k.boxTileM(M, 42, 3.0, 46, { p: [0, terrace - 1.5, 3] }, 2.0, 0.94);   // big platform rooted deep into terrain
  k.boxTileM(M, 44, 2.2, 48, { p: [0, terrace - 2.35, 3] }, 2.0, 0.8);  // deep footing down to y = -2.0
  // terrace parapet + steps at the south front. QA R3 §2 (B): the parapet used to run the
  // FULL 42 m, straight across the stair corridor — walking the wall route meant wading
  // chest-deep through the stone. It now stops at the stair mouth (|x| ≤ 4.6), matching the
  // garden wall's own 4.5 m gate gap; the walk band itself is solid-blocked outside it
  // (World.buildSolids), so nothing clips a wall again.
  k.boxTileM(M, 16.4, 0.55, 0.7, { p: [-12.8, terrace + 0.27, 25.6] }, 2, 1.05);
  k.boxTileM(M, 16.4, 0.55, 0.7, { p: [12.8, terrace + 0.27, 25.6] }, 2, 1.05);
  for (let s = 0; s < 3; s++) {
    const stepTop = terrace - s * 0.34;
    const stepH = stepTop + 1.0; // solid masonry risers rooted into terrain so stairs never float
    k.boxTileM(M, 13, stepH, 0.9, { p: [0, stepTop - stepH / 2, 26.4 + s * 0.9] }, 1.6, 1.02);
  }
  for (const sx of [-1, 1]) { // cheek walls of the stair
    k.boxTileM(M, 0.7, 1.1, 3.1, { p: [sx * 6.9, terrace - 0.1, 27.6] }, 2, 1);
  }

  // ---------------------------------------------------------------- nave shell
  const naveLen = NAVE_Z1 - NAVE_Z0;
  const naveCz = (NAVE_Z0 + NAVE_Z1) / 2;
  // side walls (x = ±7) in bays with REAL window openings — V1-06/V2-11: the lancets were
  // bright cards glued to a solid wall, so from outside they read as hairline scratches and
  // from inside the hall never had window light. Each of the 4 bays now has a true hole
  // (1.7 m × 4.0 m, sill at +4.7 under a lancet head), and the stained glass sits inside the
  // reveal — glowing through from both sides, MeshBasic = lit at dusk without a light source.
  const winZ: number[] = [];
  for (let b = 0; b < 4; b++) winZ.push(NAVE_Z0 + 8 + b * 7.2);
  const W_WIN = 0.85, Y0 = terrace + 4.7, Y1 = terrace + 8.7;
  for (const sx of [-1, 1]) {
    const wx = sx * (NAVE_HW + T / 2);
    const tint = sx < 0 ? 1.0 : 0.97;
    // full-height piers between the openings
    let zc = NAVE_Z0;
    for (const wz of winZ) {
      const seg = wz - W_WIN - zc;
      if (seg > 0.01) k.boxTileM(M, T, NAVE_H, seg, { p: [wx, terrace + NAVE_H / 2, zc + seg / 2] }, 2.1, tint);
      // sill under the opening, head over it
      k.boxTileM(M, T, Y0 - terrace, 2 * W_WIN, { p: [wx, terrace + (Y0 - terrace) / 2, wz] }, 2.1, tint);
      k.boxTileM(M, T, terrace + NAVE_H - Y1, 2 * W_WIN, { p: [wx, (Y1 + terrace + NAVE_H) / 2, wz] }, 2.1, tint);
      zc = wz + W_WIN;
    }
    k.boxTileM(M, T, NAVE_H, NAVE_Z1 - zc, { p: [wx, terrace + NAVE_H / 2, zc + (NAVE_Z1 - zc) / 2] }, 2.1, tint);
    // stepped buttresses
    for (let b = 0; b < 5; b++) {
      const bz = NAVE_Z0 + 4.5 + b * 7.2;
      k.boxTileM(M, 1.5, NAVE_H * 0.62, 1.7, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.31, bz] }, 1.6, 1.02);
      k.boxTileM(M, 1.05, NAVE_H * 0.3, 1.25, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.62 + NAVE_H * 0.15, bz] }, 1.6, 1.06);
      k.boxTileM(M, 1.75, 0.4, 1.95, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.94, bz] }, 1.4, 1.1); // surbase
      k.coneT(M, 'limestone', 0.75, 1.5, 4, { p: [sx * (NAVE_HW + 1.0), terrace + NAVE_H * 0.94 + 0.9, bz], r: [0, Math.PI / 4, 0] }, 1.4, 1.04);
    }
    // plinth course
    k.boxTileM(M, 1.15, 0.9, naveLen + 1, { p: [sx * (NAVE_HW + 0.55), terrace + 0.45, naveCz] }, 1.8, 0.86);
  }
  // north end wall (with a modest door for the back route) — V1-07: the gable had NO window,
  // so the nave read as a blind box from the north field. A lancet opening with lit glass now
  // sits over the door arch; the reveal is real, the pane is emissive on both sides.
  const NWALL_W = ABBEY.naveWidth + 2 * T, NZ = NAVE_Z0 - T / 2;
  k.boxTileM(M, NWALL_W, 4.8, T, { p: [0, terrace + 2.4, NZ] }, 2.1, 0.93);                       // under course
  k.boxTileM(M, (NWALL_W - 1.7) / 2, 5.7, T, { p: [-(NWALL_W + 1.7) / 4, terrace + 7.65, NZ] }, 2.1, 0.93); // jamb W
  k.boxTileM(M, (NWALL_W - 1.7) / 2, 5.7, T, { p: [(NWALL_W + 1.7) / 4, terrace + 7.65, NZ] }, 2.1, 0.93);  // jamb E
  k.boxTileM(M, NWALL_W, NAVE_H - 10.5, T, { p: [0, terrace + (10.5 + NAVE_H) / 2, NZ] }, 2.1, 0.93);        // head course
  k.boxTileM(M, 2.6, 0.7, 1.3, { p: [0, terrace + 5.9, NZ] }, 1.6, 1.0); // lintel over north door
  for (const sx of [-1, 1]) k.boxTileM(M, 1.5, 3.6, 1.2, { p: [sx * 2.05, terrace + 1.8, NZ] }, 1.6, 0.9);
  k.boxTileM(M, 2.9, 1.1, 1.5, { p: [0, terrace + 4.05, NZ] }, 1.5, 1.05); // arch block
  // the gable lancet: lit pane in the reveal + head
  {
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 2.5), lancetMat(1));
    (gl.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    gl.position.set(0, terrace + 8.4, NZ);
    g.add(gl);
    k.boxTileM(M, 2.3, 0.4, 1.15, { p: [0, terrace + 6.15, NZ - 0.06] }, 1.5, 1.08); // sill band
    k.coneT(M, 'limestone', 1.15, 1.15, 3, { p: [0, terrace + 10.6, NZ - 0.04], r: [0, Math.PI, 0] }, 1.4, 1.06);
  }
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
  // outer doorway reveal (dark interior visible)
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
  k.add(ring.toNonIndexed(), tileMat('limestone'), { p: [0, roseY, zf + 0.62] }, 1.12);
  const rose = new THREE.Mesh(new THREE.CircleGeometry(roseR, 22), mats.rose);
  rose.position.set(0, roseY, zf + 0.66);
  g.add(rose);
  // thin columns flanking the rose + a carved string course across the facade
  for (const sx of [-1, 1]) {
    k.cylT(M, 'limestone', 0.28, 0.32, 3.0, 8, { p: [sx * 4.4, terrace + 6.4, zf + 0.35] }, 1.2, 1.05);
    k.boxTileM(M, 0.9, 0.35, 0.9, { p: [sx * 4.4, terrace + 4.9, zf + 0.35] }, 1.3, 1.1);
  }
  k.boxTileM(M, ABBEY.naveWidth + 2 * T + 0.4, 0.42, 0.8, { p: [0, terrace + 4.55, zf + 0.3] }, 1.5, 1.12);

  // nave lancets, both sides — the panes now stand IN the wall reveal (real openings cut in
  // the side walls above), not glued to the outside face (V1-07/V2-11). From the courtyard the
  // glass reads as light coming THROUGH the building; from inside it is the hall's daylight.
  for (const sx of [-1, 1]) {
    for (let b = 0; b < 4; b++) {
      const wz = winZ[b]!;
      const wx = sx * (NAVE_HW + T / 2);   // wall centreline = the reveal
      const wy = terrace + 6.7;
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.5), lancetMat(b % 3));
      (gl.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
      gl.position.set(wx, wy, wz);
      gl.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(gl);
      // outer trim that does NOT plug the hole: flanking jamb strips + sill + head cone
      for (const tz of [-1, 1]) {
        k.boxTileM(M, 0.42, 4.6, 0.5, { p: [wx + sx * 0.12, wy, wz + tz * 1.12] }, 1.4, 1.09);
      }
      k.boxTileM(M, 0.5, 0.34, 2.3, { p: [wx + sx * 0.14, terrace + 4.55, wz] }, 1.5, 1.12);   // sill
      k.coneT(M, 'limestone', 1.05, 1.1, 3, { p: [wx + sx * 0.14, wy + 2.6, wz], r: [0, sx < 0 ? -Math.PI / 2 : Math.PI / 2, 0] }, 1.4, 1.06);
    }
  }

  // ---------------------------------------------------------------- roofs
  const roofOverhang = 0.85;
  const roofRise = 3.6;
  // nave gable: two slopes + ridge cap, red tile, eaves past the wall
  addGableRoof(k, { w: ABBEY.naveWidth + roofOverhang * 2, len: naveLen + roofOverhang * 2, rise: roofRise, cx: 0, cz: naveCz, base: terrace + NAVE_H, axis: 'z', m: ROOF });
  // gable end walls (triangles) north & south
  k.gableT(M, 'limestone', ABBEY.naveWidth + 0.2, roofRise - 0.15, 0.5, { p: [0, terrace + NAVE_H, NAVE_Z1 - 0.1] }, 1.8, 1.0);
  k.gableT(M, 'limestone', ABBEY.naveWidth + 0.2, roofRise - 0.15, 0.5, { p: [0, terrace + NAVE_H, NAVE_Z0 + 0.1] }, 1.8, 0.95);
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
    k.gableT(M, 'limestone', armD + 0.2, 2.55, 0.5, { p: [ex + sx * 0.1, terrace + armH, TR_Z], r: [0, Math.PI / 2, 0] }, 1.8, 1.04);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 2.8), lancetMat(1));
    (gl.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    gl.position.set(ex + sx * 0.55, terrace + 5.6, TR_Z);
    gl.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(gl);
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
  k.cylT(M, 'limestone', 3.5, 3.9, 6.0, 8, { p: [tx, towerBase + 3, tz] }, 2.0, 1.04);
  k.boxTileM(M, 8.6, 0.5, 8.6, { p: [tx, towerBase + 0.25, tz] }, 1.6, 1.1); // plinth band
  // belfry: open arches (the bell hangs here) + corner colonettes
  const belfryY = towerBase + 6.0;
  k.cylT(M, 'limestone', 3.25, 3.5, 4.6, 8, { p: [tx, belfryY + 2.3, tz], r: [0, Math.PI / 8, 0] }, 1.9, 1.07);
  for (let a = 0; a < 8; a++) { // arch openings drawn as dark inset quads
    const ang = (a / 8) * Math.PI * 2 + Math.PI / 8;
    const rr = 3.42;
    k.flat(new THREE.PlaneGeometry(1.5, 3.0), 0x1d1a16, { p: [tx + Math.sin(ang) * rr, belfryY + 2.5, tz + Math.cos(ang) * rr], r: [0, ang, 0] });
  }
  for (const cxx of [-1, 1]) for (const czz of [-1, 1]) {
    k.cylT(M, 'limestone', 0.34, 0.4, 5.4, 6, { p: [tx + cxx * 3.1, belfryY + 2.7, tz + czz * 3.1] }, 1.3, 1.1);
  }
  k.boxTileM(M, 8.0, 0.55, 8.0, { p: [tx, belfryY + 4.85, tz], r: [0, Math.PI / 8, 0] }, 1.5, 1.12); // eaves
  // tier 3: lantern + spire
  const t3 = belfryY + 5.2;
  k.cylT(M, 'limestone', 1.9, 2.35, 3.0, 8, { p: [tx, t3 + 1.5, tz] }, 1.6, 1.05);
  for (let a = 0; a < 4; a++) {
    const ang = (a / 4) * Math.PI * 2;
    const q = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.7), lancetMat(0));
    q.position.set(tx + Math.sin(ang) * 2.06, t3 + 1.6, tz + Math.cos(ang) * 2.06);
    q.rotation.y = ang;
    g.add(q);
  }
  k.cylT(M, 'limestone', 2.75, 2.9, 0.45, 8, { p: [tx, t3 + 3.2, tz] }, 1.4, 1.12);
  const spireBase = t3 + 3.42;
  // spire in tile red, over a stone drum
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.74, 7.5, 8), ROOF);
  spire.position.set(tx, spireBase + 3.75, tz);
  g.add(spire);
  const spireUv = spire.geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < spireUv.count; i++) spireUv.setXY(i, spireUv.getX(i) * 4.2, spireUv.getY(i) * 3.4);
  // gilt weathervane needle + orb
  const vaneY = spireBase + 7.6 + 0.9;
  k.flat(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), PAL.goldTrim, { p: [tx, vaneY, tz] });
  k.flat(new THREE.SphereGeometry(0.32, 8, 6), PAL.goldTrim, { p: [tx, vaneY - 1.2, tz] });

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
  // the bell itself, hung in the belfry opening facing the plaza
  const bellMat = lam('bell', { color: 0xa8792f, vertexColors: false });
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.95, 1.5, 10, 1, true), bellMat);
  (bell.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
  bell.position.set(tx, belfryY + 2.1, tz + 2.4);
  k.flat(new THREE.CylinderGeometry(0.46, 0.46, 0.22, 10), 0xa8792f, { p: [tx, belfryY + 2.95, tz + 2.4] });
  g.add(bell);

  // ---------------------------------------------------------------- interior great hall
  const interiorGlow: THREE.Mesh[] = [];
  buildInterior(k, ctx, mats, terrace, interiorGlow);

  // ---------------------------------------------------------------- plaza, lamps, banners, gate
  // cobble plaza disc in front of the portal — clipped strictly inside the terrace south edge
  // (worldZ <= 25.45) so it never overhangs the stairs or slices through Deputy Willem at z=28.
  const plazaY = terrace + 0.015;
  const discGeo = new THREE.CircleGeometry(13, 28).toNonIndexed();
  {
    const pos = discGeo.getAttribute('position') as THREE.BufferAttribute;
    const uv = discGeo.getAttribute('uv') as THREE.BufferAttribute;
    const minLocalY = ABBEY.plaza.z - 25.45; // after rotation.x = -PI/2, worldZ = plaza.z - localY
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = Math.max(minLocalY, pos.getY(i));
      pos.setY(i, ly);
      uv.setXY(i, lx / 2.8, ly / 2.8);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    discGeo.computeBoundingBox();
    discGeo.computeBoundingSphere();
  }
  const disc = new THREE.Mesh(discGeo, tileMat('cobble'));
  disc.name = 'abbey_plaza_disc';
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(0, plazaY, ABBEY.plaza.z);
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
  // QA R3 §2 (A): the NORTHSHIRE board used to hang dead-centre in the gate opening at
  // eye height (gy+3.2), squarely inside the third-person sight corridor — approaching the
  // arch filled the screen with blurry letters and hid Willem. Re-proportioned and seated
  // on the TOP lintel like a real gate sign (3.4 × 1.1, base gy+4.15), above the sightline;
  // the spring camera additionally stops-and-lifts at its volume (World.buildSolids) and
  // the board fades near/through the camera (PlayerAvatar obstruction fade).
  k.box(mats.sign(['NORTHSHIRE'], true), 3.4, 1.1, 0.12, { p: [0, gy + 4.7, gz + 0.42] });
  // lamp posts on the plaza (warm unlit glow, no shadow map cost)
  for (const [lx, lz] of [[-8.5, 22], [8.5, 22], [-8.5, 30], [8.5, 30]] as const) {
    const ly = ctx.y(lx, lz);
    k.cylT(mats.plankDark, 'bark', 0.13, 0.17, 3.5, 6, { p: [lx, ly + 1.75, lz] }, 1.2, 1);
    k.box(mats.plankDark, 0.44, 0.55, 0.44, { p: [lx, ly + 3.6, lz] }, 1, 1.1);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), mats.glowWarm);
    fl.position.set(lx, ly + 3.6, lz);
    fl.rotation.y = Math.PI / 4;
    g.add(fl);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  }
  // two Stormwind banners on the south facade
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
    const bush = new THREE.Mesh(twoSided(new THREE.PlaneGeometry(1.5 * s, 1.2 * s)), mats.bush);
    bush.position.set(px, py + 1.3 * s, pz); bush.rotation.y = 0.6;
    g.add(bush);
    const b2 = bush.clone(); b2.rotation.y = 2.1; g.add(b2);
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
      k.coneT(M, 'limestone', 0.6, 0.7, 4, { p: [px2, ctx.y(px2, pz2) + 2.35, pz2], r: [0, Math.PI / 4, 0] }, 1.3, 1.1);
    }
  }

  for (const q of interiorGlow) g.add(q);
  const built = k.build('abbey');
  g.add(built);
  return g;
}

// ---------------------------------------------------------------- helpers

/** Two roof slopes + ridge cap + eave fascia. axis 'z' = ridge runs north–south. */
function addGableRoof(k: Kit, o: { w: number; len: number; rise: number; cx: number; cz: number; base: number; axis: 'x' | 'z'; m: THREE.Material }): void {
  const ang = Math.atan2(o.rise, o.w / 2);
  const slopeLen = Math.hypot(o.rise, o.w / 2);
  const thick = 0.34;
  for (const s of [-1, 1]) {
    // slope slab: local X runs DOWN the slope, local Z runs ALONG the ridge
    const g = new THREE.BoxGeometry(slopeLen, thick, o.len).toNonIndexed();
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * slopeLen / 3.2, uv.getY(i) * o.len / 4.0);
    if (o.axis === 'z') {
      g.rotateZ(s > 0 ? -ang : Math.PI + ang);
      k.add(g, o.m, { p: [o.cx + s * (o.w / 4), o.base + o.rise / 2, o.cz] });
    } else {
      // ridge along X: rotate the same slab about Y so its fall points ±Z
      g.rotateY(Math.PI / 2);
      g.rotateX(s > 0 ? ang : Math.PI - ang);
      k.add(g, o.m, { p: [o.cx, o.base + o.rise / 2, o.cz + s * (o.w / 4)] });
    }
  }
  const dark = 0.55;
  if (o.axis === 'z') {
    k.box(o.m, 0.75, 0.36, o.len + 0.5, { p: [o.cx, o.base + o.rise + 0.06, o.cz] }, 1.2, dark);
    for (const s of [-1, 1]) k.box(o.m, 0.26, 0.46, o.len, { p: [o.cx + s * (o.w / 2 - 0.1), o.base - 0.12, o.cz] }, 1.1, dark);
  } else {
    k.box(o.m, o.len + 0.5, 0.36, 0.75, { p: [o.cx, o.base + o.rise + 0.06, o.cz] }, 1.2, dark);
    for (const s of [-1, 1]) k.box(o.m, o.len, 0.46, 0.26, { p: [o.cx, o.base - 0.12, o.cz + s * (o.w / 2 - 0.1)] }, 1.1, dark);
  }
}

/**
 * The walkable height the abbey's own floors put under the player's feet, or null outside
 * them. V0-02's second half: the nave slab's top is at 1.57 m but the terrain heightfield
 * under the building is ~0.73 m, so `World.heightAt` was holding the player 0.8 m INSIDE the
 * nave floor — which is why every fitted bench read as a "floating platform shelf" and the
 * octagonal centre was unreadable from anywhere. Same trick the mine already uses
 * (`tunnelFloor`): the interior supplies its own floor to the spatial query.
 */
/**
 * The walking height the abbey's OWN surfaces put under feet and props, or null outside them.
 * V0-02's second half: the nave slab's top is 1.57 m but the heightfield under the building is
 * ~0.95 m, so `World.heightAt` was holding the player 0.8 m INSIDE the great-hall floor — which
 * is why every fitted bench read as a "floating platform shelf" and the octagonal centre was
 * unreadable from any vantage. Same trick the mine already uses (`tunnelFloor`): the building
 * supplies its own floor to the spatial query. It also covers the walled terrace (platform top
 * 1.45, heightfield ~0.9), which is why monks stood knee-deep and the market wagons' wheels
 * read as half-sunk, and the south stair so walking up it is three steps instead of a snap.
 */
export function abbeyFloor(x: number, z: number): number | null {
  // nave interior (through either open portal) — the flagstone slab
  if (Math.abs(x) <= NAVE_HW - 0.1 && z >= NAVE_Z0 + 0.1 && z <= NAVE_Z1 - 0.1) return FLOOR + 0.12;
  // the south stair: three ashlar treads down to the approach grade
  if (Math.abs(x) <= 6.9) {
    if (z > 27.75 && z <= 28.65) return FLOOR - 0.68;
    if (z > 26.85 && z <= 27.75) return FLOOR - 0.34;
    if (z > 26.0 && z <= 26.85) return FLOOR;
  }
  // the walled terrace precinct (platform box is 42 × 46, z = -20..26)
  if (Math.abs(x) <= 21 && z >= -20 && z <= 26.0) return FLOOR;
  return null;
}

/**
 * Floor of the nave air space containing (x,y,z), or null — the abbey half of the W1b
 * follow-camera containment (World.camAnchorFor): it keeps the spring arm INSIDE the great
 * hall instead of popping through the north wall when the player looks south.
 */
export function abbeyRoomAt(x: number, y: number, z: number): number | null {
  if (Math.abs(x) <= NAVE_HW + 0.15 && z >= NAVE_Z0 - 0.15 && z <= NAVE_Z1 + 0.15 &&
      y >= FLOOR - 0.2 && y <= FLOOR + NAVE_H + 2.6) return FLOOR + 0.12;
  return null;
}

/**
 * True when (x,y,z) is in the abbey's solid wall/gable/roof volume around the nave — the
 * march-stop half of the camera containment. The south portal opening is carved out so a
 * player standing in the doorway keeps the camera in the door reveal, not in the facade.
 */
export function abbeyWallAt(x: number, y: number, z: number): boolean {
  const hw = NAVE_HW + T + 0.3;
  if (Math.abs(x) > hw || z < NAVE_Z0 - T - 0.3 || z > NAVE_Z1 + T + 1.7) return false;
  if (y < FLOOR - 1.2 || y > FLOOR + NAVE_H + 3.6) return false;
  if (Math.abs(x) <= NAVE_HW && z >= NAVE_Z0 && z <= NAVE_Z1) return false;   // nave air
  // south hero portal: open arch, jambs at |x| 1.75 — the camera rides through this gap
  if (Math.abs(x) <= 2.0 && z >= NAVE_Z1 - 0.6 && y <= FLOOR + 5.7) return false;
  return true;
}

/** The great hall interior: visible through both open portals. */
function buildInterior(k: Kit, ctx: Ctx, mats: Mats, terrace: number, out: THREE.Mesh[]): void {
  const plaster = lam('plaster', { color: 0xd8cdb4, vertexColors: false });
  // V0-02 fix: a DEDICATED single-tile flagstone texture. `mats.atlasTex` is the 14-tile
  // atlas; feeding it the metre-scaled UVs that Kit.geoBox emits made every 2.4 m square of
  // nave floor re-display all fourteen tiles (grass/water/wood included) — the checkerboard.
  const floorM = lam('hallFloor', { map: flagstoneTexture() });
  // floor + plastered walls seen from inside
  k.box(floorM, ABBEY.naveWidth - 0.2, 0.12, NAVE_Z1 - NAVE_Z0 - 0.4, { p: [0, terrace + 0.06, (NAVE_Z0 + NAVE_Z1) / 2] }, 2.3, 1);
  const ceilY = terrace + NAVE_H - 1.1;
  // two colonnades
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const pz = NAVE_Z0 + 5 + i * 6.6;
      k.cylT(mats.atlas, 'limestone', 0.42, 0.5, NAVE_H - 1.8, 8, { p: [sx * 3.6, terrace + (NAVE_H - 1.8) / 2, pz] }, 1.6, 1.08);
      // V0-01/V0-02 family: these were `k.box(mats.atlas, …, 1.4)` — metre UVs straight into
      // the 14-tile atlas, so each plinth displayed the whole atlas as a mosaic. Same tile as
      // the rest of the building now.
      k.boxTileM(tileMat('limestone', 0xe4dcc8), 1.3, 0.4, 1.3, { p: [sx * 3.6, terrace + 0.2, pz] }, 1.4, 1.02);
      k.boxTileM(tileMat('limestone', 0xe4dcc8), 1.25, 0.35, 1.25, { p: [sx * 3.6, terrace + NAVE_H - 1.7, pz] }, 1.4, 1.1);
    }
    // arcade beams
    k.box(mats.plankDark, 0.5, 0.7, NAVE_Z1 - NAVE_Z0 - 4, { p: [sx * 3.6, terrace + NAVE_H - 1.3, (NAVE_Z0 + NAVE_Z1) / 2] }, 1.2, 1);
  }
  // ceiling: two plaster slopes
  addGableRoof(k, { w: ABBEY.naveWidth - 0.6, len: NAVE_Z1 - NAVE_Z0 - 1, rise: 2.4, cx: 0, cz: (NAVE_Z0 + NAVE_Z1) / 2, base: ceilY, axis: 'z', m: plaster });
  // D6 / NOTES_ARCH_ABBEY §2.1: the centre of this building is an OCTAGONAL ROTUNDA under the
  // tower, not a barrel-vaulted nave. The tower already stands on four crossing piers at
  // (±3.5, −2±3.5) and its shaft above the roof is an 8-sided drum, so an eight-faced vault at
  // the crossing is exactly what the structure can carry — it is built here as the Main Hall.
  buildRotunda(k, mats, terrace);
  // furnishings: altar table, candles, weapon rack, bookcase, trestle table, benches
  k.boxTileM(tileMat('limestone', 0xe4dcc8), 3.0, 1.1, 1.4, { p: [0, terrace + 0.55, NAVE_Z0 + 3.2] }, 1.5, 1.06);
  k.box(mats.plank, 3.4, 0.16, 1.7, { p: [0, terrace + 1.18, NAVE_Z0 + 3.2] }, 1.1, 1.1);
  // The altar's frontal cloth. QA round 3 caught this as "a flat blue box floating in front of
  // the altar": it hung 0.16 m in front of the tiled table body and its top edge floated below
  // the mensa plank, so nothing it touched made it read as cloth. It is now the width of the
  // table body (so the oak plank frames it), flush with the plank's front face, and its top edge
  // tucked up under the plank — a hanging frontal, attached to something.
  k.flatBox(PAL.bannerBlue, 2.92, 0.78, 0.06, { p: [0, terrace + 0.78, NAVE_Z0 + 4.01] });
  for (const sx of [-1, 1]) {
    k.cylT(mats.atlas, 'limestone', 0.12, 0.16, 1.5, 6, { p: [sx * 2.4, terrace + 1.9, NAVE_Z0 + 3.4] }, 1, 1.1);
    k.box(mats.hay, 0.1, 0.5, 0.1, { p: [sx * 2.4, terrace + 2.85, NAVE_Z0 + 3.4] }, 1, 1.6);
  }
  // weapon rack (axes + spear butts) and, on the west wall, the LIBRARY NOOK — the canon
  // Library Wing beat (NOTES_ARCH_ABBEY §6: "floor-to-ceiling oak bookcases of red/brown
  // leather tomes + lectern"). The building is one great hall in this scope, so the library
  // reads as a fitted corner rather than a separate wing (wing noted in the W1b report).
  k.box(mats.plankDark, 0.4, 1.9, 3.4, { p: [-5.6, terrace + 0.95, NAVE_Z0 + 12] }, 1.1, 1);
  for (let i = 0; i < 4; i++) {
    k.cylT(mats.plank, 'bark', 0.06, 0.06, 1.5, 5, { p: [-5.3, terrace + 1.5, NAVE_Z0 + 10.9 + i * 0.8], r: [0.2, 0, 0.25] }, 1, 1);
    k.box(mats.plank, 0.34, 0.5, 0.12, { p: [-5.1, terrace + 2.1, NAVE_Z0 + 10.9 + i * 0.8], r: [0, 0, 0.25] }, 1, 1.1);
  }
  for (const bz2 of [8.6, 10.9, 13.2]) {
    k.box(mats.plankDark, 0.72, 4.3, 2.0, { p: [-6.4, terrace + 2.15, bz2] }, 1.3, 1);        // full-height oak case
    for (let r = 0; r < 4; r++) for (let b = 0; b < 4; b++) {
      const tone = [0x7d3826, 0x5e2a1d, 0x3b5f33, 0x2f4e9c][(r + b + Math.round(bz2)) % 4];
      k.flatBox(tone, 0.3, 0.62, 0.34, { p: [-5.92, terrace + 0.75 + r * 1.02, bz2 - 0.7 + b * 0.46] });
    }
    k.box(mats.plank, 0.8, 0.08, 2.0, { p: [-6.32, terrace + 4.34, bz2] }, 1.1, 1.06);        // cornice
  }
  // lectern with an open codex facing the rotunda (kept clear of the weapon rack, z 7.3-10.7)
  k.box(mats.plankDark, 0.5, 1.1, 0.5, { p: [-5.7, terrace + 0.55, 6.2] }, 1.2, 1);
  k.box(mats.plank, 1.0, 0.12, 0.7, { p: [-5.6, terrace + 1.22, 6.2], r: [0.5, 0, 0] }, 1.1, 1.05);
  k.flatBox(PAL.parchment, 0.8, 0.05, 0.55, { p: [-5.62, terrace + 1.31, 6.19], r: [0.5, 0, 0] });
  // trestle table + benches (where the trainees sleep)
  k.box(mats.plank, 4.2, 0.16, 1.7, { p: [0, terrace + 0.86, NAVE_Z1 - 8] }, 1.2, 1.05);
  for (const sx of [-1, 1]) k.box(mats.plankDark, 0.28, 0.86, 1.5, { p: [sx * 1.7, terrace + 0.43, NAVE_Z1 - 8] }, 1.1, 1);
  // three wounded trainees lying on straw (block figures — readable, cheap)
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
  // sconces glowing on the piers
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), mats.glowWarm);
    q.position.set(sx * 3.0, terrace + 4.2, NAVE_Z0 + 7 + i * 9);
    q.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    out.push(q);
  }
}

/**
 * The octagonal Main Hall (D6 rotunda), drawn at the crossing under the tower: eight shafts
 * (the four diagonal ones landing on the tower's own crossing piers), four open arches on the
 * nave/transept axes, an eight-faced clerestory drum, a shallow faceted plaster dome on a gilt
 * ring, and the canon knotwork plinth in the middle with blue swags. Everything sits under the
 * nave roof line, so the exterior silhouette is untouched.
 */
function buildRotunda(k: Kit, mats: Mats, terrace: number): void {
  const cx = ABBEY.tower.x, cz = ABBEY.tower.z;
  const floorY = terrace + 0.12;
  const R = 5.1;                       // circumradius of the octagon
  const side = 2 * R * Math.sin(Math.PI / 8);
  const archY = floorY + 6.0;
  const stone = tileMat('limestone', 0xe4dcc8);
  const plaster = lam('plaster', { color: 0xd8cdb4, vertexColors: false });
  const plasterWarm = lam('rotundaWarm', { color: 0xe8d8b4, vertexColors: false });
  const gold = lam('gold', { color: PAL.goldTrim, vertexColors: false });
  const swag = lam('cloth', { color: PAL.bannerBlue, vertexColors: false });

  const vx = (i: number) => cx + Math.cos((i * 45 + 22.5) * Math.PI / 180) * R;
  const vz = (i: number) => cz + Math.sin((i * 45 + 22.5) * Math.PI / 180) * R;

  // eight shafts + caps, landing on the crossing piers on the diagonals
  for (let i = 0; i < 8; i++) {
    const px = vx(i), pz = vz(i);
    k.cylT(stone, 'limestone', 0.42, 0.5, archY - floorY, 8, { p: [px, floorY + (archY - floorY) / 2, pz] }, 1.5, 1.06);
    k.boxTileM(stone, 1.1, 0.3, 1.1, { p: [px, floorY + 0.15, pz] }, 1.4, 1.02);
    k.boxTileM(stone, 1.0, 0.34, 1.0, { p: [px, archY + 0.17, pz] }, 1.4, 1.1);
  }
  // ring: eight arch lintels tying the octagon together — seated ON the capitals (V0-02's
  // "floating shelf" read came from the old 0.3 m air gap between shaft cap and ring)
  for (let i = 0; i < 8; i++) {
    const ax = vx(i), az = vz(i), bx = vx((i + 1) % 8), bz = vz((i + 1) % 8);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const ang = Math.atan2(bx - ax, bz - az);
    k.boxTileM(stone, 0.62, 0.66, side + 0.5, { p: [mx, archY + 0.33, mz], r: [0, ang, 0] }, 1.5, 1.08);
  }
  // the four DIAGONAL faces are solid plaster with a blind arcade (niche-bust alcoves);
  // the four CARDINAL faces stay open so the nave and transept axes run through the rotunda
  for (let i = 0; i < 8; i++) {
    const diagonal = i % 2 === 0;
    const ax = vx(i), az = vz(i), bx = vx((i + 1) % 8), bz = vz((i + 1) % 8);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const ang = Math.atan2(bx - ax, bz - az);
    if (diagonal) {
      k.add(geoQuad(side, archY - floorY, 1.7), plaster, { p: [mx, floorY + (archY - floorY) / 2, mz], r: [0, ang + Math.PI, 0] }, 1.02);
      // the arch head reads as a dark half-lobed recess set into the panel
      k.flat(geoQuad(side * 0.52, 2.1, 0), 0x1d1a16, { p: [mx, floorY + 1.5, mz], r: [0, ang + Math.PI, 0] });
    } else {
      // blue swag hung high across the open arch, out of the sightline to the plinth
      k.add(geoQuad(side * 0.78, 1.5, 0), swag, { p: [mx, archY - 1.05, mz], r: [0, ang + Math.PI, 0] }, 1.04);
    }
  }
  // eight-faced clerestory drum + its light wells (seated directly on the ring course)
  const drumY = archY + 0.66, drumH = 2.0, drumR = R * Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * 45) * Math.PI / 180;
    const px = cx + Math.cos(a) * (drumR - 0.16), pz = cz + Math.sin(a) * (drumR - 0.16);
    const ang = Math.atan2(Math.cos(a), Math.sin(a));
    k.add(geoQuad(2 * drumR * Math.sin(Math.PI / 8), drumH, 1.7), plasterWarm, { p: [px, drumY + drumH / 2, pz], r: [0, ang + Math.PI, 0] }, 1.05);
    k.flat(geoQuad(0.95, 1.25, 0), 0x1d1a16, { p: [cx + Math.cos(a) * (drumR - 0.3), drumY + drumH * 0.52, cz + Math.sin(a) * (drumR - 0.3)], r: [0, ang + Math.PI, 0] });
  }
  // shallow faceted dome on a gilt ring, wholly under the nave roof line
  const domeR = drumR - 0.15, domeY = drumY + drumH;
  const domeGeo = twoSided(new THREE.SphereGeometry(domeR, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed());
  domeGeo.scale(1, 0.38, 1);
  k.add(domeGeo, plasterWarm, { p: [cx, domeY, cz], r: [0, Math.PI / 8, 0] }, 1.06);
  k.add(new THREE.TorusGeometry(domeR + 0.05, 0.16, 5, 8).toNonIndexed(), gold, { p: [cx, domeY + 0.05, cz], r: [Math.PI / 2, 0, 0] }, 1.12);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), gold);
  boss.position.set(cx, domeY + domeR * 0.38 + 0.1, cz);
  boss.name = 'rotunda_boss';
  // the knotwork plinth: two octagonal steps, a carved block, gilt edge ring, open codex
  k.cylT(stone, 'limestone', 2.0, 2.15, 0.2, 8, { p: [cx, floorY + 0.1, cz], r: [0, Math.PI / 8, 0] }, 1.4, 1.05);
  k.cylT(stone, 'limestone', 1.5, 1.62, 0.22, 8, { p: [cx, floorY + 0.31, cz], r: [0, Math.PI / 8, 0] }, 1.4, 1.08);
  k.cylT(stone, 'limestone', 0.95, 1.05, 0.62, 8, { p: [cx, floorY + 0.73, cz], r: [0, Math.PI / 8, 0] }, 1.4, 1.1);
  k.add(new THREE.TorusGeometry(1.0, 0.07, 4, 8).toNonIndexed(), gold, { p: [cx, floorY + 1.05, cz], r: [Math.PI / 2, 0, 0] }, 1.15);
  k.box(mats.plank, 0.9, 0.14, 0.62, { p: [cx, floorY + 1.12, cz], r: [0, Math.PI / 8, -0.12] }, 1.1, 1.1);
  k.flatBox(PAL.parchment, 0.78, 0.08, 0.52, { p: [cx, floorY + 1.21, cz], r: [0, Math.PI / 8, -0.12] });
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
    for (let i = 0; i < 8; i++) k.flatBox([0xb8452e, 0x7fa344, 0xc9a13c][i % 3], 0.24, 0.22, 0.24, { p: [x - 0.6 + (i % 3) * 0.5, y + 2.05, z - 0.7 + Math.floor(i / 3) * 0.5] });
  }
  // canvas tilt hood on two bows
  const canvas = lam('canvas', { color: 0xd8cdb4, vertexColors: false, side: THREE.DoubleSide });
  for (const s of [-1, 1]) k.box(canvas, 2.1, 0.1, 0.1, { p: [x, y + 2.9, z + s * 1.1], r: [0.35 * s, yaw, 0] }, 1, 1);
  k.box(canvas, 2.0, 2.4, 0.1, { p: [x, y + 2.5, z], r: [0, yaw, 0.16] }, 1, 1.02);
  for (const s of [-1, 1]) k.cylT(mats.plankDark, 'bark', 0.07, 0.07, 2.2, 5, { p: [x + Math.cos(yaw) * s * 0.95, y + 2.4, z + s * 1.1], r: [0, yaw, 0.1 * s] }, 1, 1);
}


/**
 * The Northshire vineyards (SE, across the river): five trellis rows of grape cards on
 * posts and wires, the red barn, crates (the 'Grapes of Safety' manifest props), barrels,
 * fence, and Garrick Padfoot's ramshackle shack with its Battered Chest — the little
 * wrongness at the edge of a peaceful farming valley (quest 'Brotherhood of Thieves').
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { LANDMARKS } from '../data/layout';
import { Kit, lam, wavePlane, crossCard, twoSided } from './Kit';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { groundHeight } from './Terrain';

const ROWS = 5, ROW_LEN = 34, ROW_GAP = 4.6;

export interface Vineyard { group: THREE.Group; crates: THREE.Vector3[] }

export function buildVineyard(ctx: Ctx, mats: Mats): Vineyard {
  const g = new THREE.Group();
  g.name = 'vineyard';
  const v = LANDMARKS.vineyard;
  const yaw = 0.52; // rows run with the slope, roughly east–south-east
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const k = new Kit();
  const at = (row: number, along: number): [number, number, number] => {
    const lx = along, lz = (row - (ROWS - 1) / 2) * ROW_GAP;
    const x = v.x + lx * c - lz * s, z = v.z + lx * s + lz * c;
    return [x, z, groundHeight(x, z)];
  };

  // ---- trellis rows: posts (instanced), top wire, grape canopy cards
  const postGeo = new THREE.BoxGeometry(0.16, 1.9, 0.16);
  const postMat = mats.plankDark;
  const posts: THREE.InstancedMesh | null = new THREE.InstancedMesh(postGeo, postMat, ROWS * 18);
  posts.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  const qt = new THREE.Quaternion();
  const eu = new THREE.Euler();
  let pi = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let i = 0; i < 18; i++) {
      const along = -ROW_LEN / 2 + (i / 17) * ROW_LEN;
      const [x, z, y] = at(r, along);
      eu.set(0, yaw + (i % 3 - 1) * 0.04, 0);
      qt.setFromEuler(eu);
      m4.compose(new THREE.Vector3(x, y + 0.85, z), qt, new THREE.Vector3(1, 1, 1));
      posts.setMatrixAt(pi++, m4);
    }
    // top wire + mid wire as thin long boxes
    for (const wy of [1.55, 0.95]) {
      const [ax, az, ay] = at(r, -ROW_LEN / 2);
      const [bx, bz] = at(r, ROW_LEN / 2);
      const len = Math.hypot(bx - ax, bz - az);
      k.box(lam('wire', { color: 0x8b8f94, vertexColors: false }), len, 0.05, 0.05,
        { p: [(ax + bx) / 2, ay + wy, (az + bz) / 2], r: [0, yaw, 0] });
    }
  }
  posts.instanceMatrix.needsUpdate = true;
  posts.count = pi;
  g.add(posts);

  // grape canopy + hanging clusters: two instanced draws for the whole vineyard
  {
    const cross = crossCard(1.55, 1.5);
    const nCan = ROWS * 40;
    const canopy = new THREE.InstancedMesh(cross, mats.grape, nCan);
    canopy.frustumCulled = false;
    const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), vv = new THREE.Vector3();
    const col = new THREE.Color();
    let ci = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let i = 0; i < 40; i++) {
        const along = -ROW_LEN / 2 + (i / 39) * ROW_LEN;
        const [x, z, y] = at(r, along);
        const sc = 0.85 + Math.sin(i * 1.7 + r) * 0.18;
        ee.set(-0.12, yaw + Math.sin(i * 0.7) * 0.1, 0);
        qq.setFromEuler(ee);
        mm.compose(vv.set(x, y + 1.12, z), qq, new THREE.Vector3(sc, sc, sc));
        canopy.setMatrixAt(ci, mm);
        col.setHex(i % 7 === 0 ? PAL.canopySun : i % 3 === 0 ? PAL.oliveDeep : PAL.canopy);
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
    const clusters = new THREE.InstancedMesh(clusterGeo, mats.grape, nClus);
    clusters.frustumCulled = false;
    let qi = 0;
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < 12; i++) {
      const [x, z, y] = at(r, -ROW_LEN / 2 + (i / 11) * ROW_LEN + 0.7);
      ee.set(0, yaw + (i % 2) * 0.9, 0);
      qq.setFromEuler(ee);
      mm.compose(vv.set(x, y + 1.0, z), qq, new THREE.Vector3(1, 1, 1));
      clusters.setMatrixAt(qi++, mm);
    }
    clusters.instanceMatrix.needsUpdate = true;
    g.add(clusters);
  }

  // ---- red barn
  const bx = v.x - 22, bz = v.z - 6;
  const by = groundHeight(bx, bz);
  // NOTES_MINE_CAMPS measured: wall maroon-red #8A3324, shingle roof #482B2E, cream-tan trim
  const barnWall = lam('barnRed', { color: 0x8a3324 });
  const barnTrim = lam('barnTrim', { color: 0xc9a06a });
  const barnRoof = lam('barnRoof', { map: mats.roofTex, color: 0x482b2e });
  k.box(barnWall, 15, 6.2, 10, { p: [bx, by + 3.1, bz] }, 2, 1);
  k.gableT(barnWall, 'limestone', 10, 3.1, 0.4, { p: [bx, by + 6.2, bz - 4.9], r: [0, Math.PI / 2, 0] }, 2, 1);
  k.gableT(barnWall, 'limestone', 10, 3.1, 0.4, { p: [bx, by + 6.2, bz + 4.9], r: [0, Math.PI / 2, 0] }, 2, 1);
  addRoof(k, barnRoof, { w: 11.6, len: 15.6, rise: 3.2, cx: bx, cz: bz, base: by + 6.2, axis: 'x' });
  // big door + trim boards + hayloft
  k.box(lam('barnDoor', { color: 0x5c3122 }), 4.6, 5.0, 0.3, { p: [bx, by + 2.5, bz + 5.1] }, 1.2, 1);
  for (const sx of [-1, 1]) k.box(barnTrim, 0.42, 5.4, 0.34, { p: [bx + sx * 2.5, by + 2.7, bz + 5.15] }, 1, 1);
  k.box(barnTrim, 5.4, 0.42, 0.34, { p: [bx, by + 5.2, bz + 5.15] }, 1, 1);
  for (let i = 0; i < 5; i++) k.box(barnTrim, 0.3, 6.2, 0.2, { p: [bx - 6 + i * 3, by + 3.1, bz + 5.05] }, 1, 1);
  k.box(lam('hayloftDark', { color: 0x2b1c14 }), 2.6, 2.0, 0.2, { p: [bx, by + 7.2, bz + 4.6] });
  k.cylT(mats.hay, 'hay', 1.1, 1.1, 1.4, 9, { p: [bx + 3.4, by + 0.7, bz + 6.4], r: [Math.PI / 2, 0, 0.2] }, 1.4, 1);
  k.cylT(mats.hay, 'hay', 1.1, 1.1, 1.4, 9, { p: [bx + 5.6, by + 0.7, bz + 6.0], r: [Math.PI / 2, 0, -0.3] }, 1.4, 0.92);
  k.cylT(mats.hay, 'hay', 1.15, 1.15, 1.5, 9, { p: [bx + 4.5, by + 2.05, bz + 6.2], r: [Math.PI / 2, 0, 0.05] }, 1.4, 1.06);

  // ---- crates (interactable manifest crates), barrels, wheelbarrow, tools
  const crates: THREE.Vector3[] = [];
  const crateMat = lam('crate', { map: mats.plank.map ?? null, color: 0xc8a870 });
  for (let i = 0; i < 8; i++) {
    const along = -12 + (i % 4) * 8.5;
    const row = 1 + Math.floor(i / 4);
    const [x, z, y] = at(row, along);
    const s2 = 0.95 + (i % 3) * 0.14;
    k.box(crateMat, s2, s2, s2, { p: [x, y + s2 / 2, z], r: [0, yaw + i * 0.5, 0] }, 1.2, 1);
    // corner battens make it read as a crate, not a cube
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.box(lam('crateBatten', { color: 0x6f4f28 }), 0.12, s2 * 1.02, 0.12, { p: [x + sx * s2 * 0.42, y + s2 / 2, z + sz * s2 * 0.42], r: [0, yaw + i * 0.5, 0] });
    }
    k.box(lam('crateLid', { color: 0xd8bd8a }), s2 * 1.04, 0.1, s2 * 1.04, { p: [x, y + s2 + 0.04, z], r: [0, yaw + i * 0.5, 0] }, 1, 1.05);
    if (i % 3 === 0) {
      const open = new THREE.Mesh(new THREE.PlaneGeometry(s2, s2), lam('crateOpen', { color: 0x3b2a14 }));
      open.position.set(x, y + s2 + 0.1, z);
      open.rotation.x = -Math.PI / 2;
      g.add(open);
    }
    crates.push(new THREE.Vector3(x, y + s2, z));
  }
  for (const [ox, oz, n] of [[v.x + 8, v.z + 14, 3], [v.x - 14, v.z + 8, 2], [v.x + 2, v.z - 12, 3]] as const) {
    for (let i = 0; i < n; i++) {
      const x = ox + (i % 2) * 1.2 - 0.6, z = oz + Math.floor(i / 2) * 1.1;
      const y = groundHeight(x, z);
      k.cylT(mats.plank, 'bark', 0.5, 0.55, 1.25, 10, { p: [x, y + 0.62, z], r: [0, Math.random(), 0] }, 1.5, 1);
      for (const by2 of [0.28, 0.95]) k.cylT(lam('hoop', { color: 0x5c5f63 }), 'bark', 0.56, 0.56, 0.09, 10, { p: [x, y + by2, z] }, 1.2, 1.4);
    }
  }
  // press / vat
  k.cylT(mats.plank, 'bark', 1.5, 1.35, 1.6, 12, { p: [v.x - 16, groundHeight(v.x - 16, v.z + 4) + 0.8, v.z + 4] }, 1.5, 1);
  k.cylT(lam('must', { color: 0x5b2740 }), 'bark', 1.35, 1.35, 0.1, 12, { p: [v.x - 16, groundHeight(v.x - 16, v.z + 4) + 1.55, v.z + 4] }, 1, 1);
  k.box(mats.plankDark, 0.3, 1.9, 0.3, { p: [v.x - 16, groundHeight(v.x - 16, v.z + 4) + 2.4, v.z + 4] }, 1, 1);

  // ---- fence around the vineyard (instanced posts + rails)
  const fencePts: Array<[number, number]> = [];
  for (let i = 0; i <= 26; i++) { const a = -ROW_LEN / 2 - 4 + (i / 26) * (ROW_LEN + 8); const [x, z] = at(-0.9, a); fencePts.push([x, z]); }
  for (let i = 0; i <= 12; i++) { const [x, z] = at(ROWS - 0.1 + (i / 12) * 1.8, ROW_LEN / 2 + 4); fencePts.push([x, z]); }
  for (let i = 26; i >= 0; i--) { const a = -ROW_LEN / 2 - 4 + (i / 26) * (ROW_LEN + 8); const [x, z] = at(ROWS - 1 + 0.9, a); fencePts.push([x, z]); }
  for (let i = 12; i >= 0; i--) { const [x, z] = at(-0.9 - (i / 12) * 1.8, -ROW_LEN / 2 - 4); fencePts.push([x, z]); }
  addFence(k, mats, fencePts);

  // ---- Garrick's shack
  const sh = LANDMARKS.garrickShack;
  const sy = groundHeight(sh.x, sh.z);
  const shackWall = lam('shackWall', { map: mats.plank.map ?? null, color: 0x8b7448 });
  const shackRoof = lam('shackRoof', { map: mats.plank.map ?? null, color: 0x5d4529 });
  k.box(shackWall, 5.6, 2.9, 4.8, { p: [sh.x, sy + 1.45, sh.z], r: [0, 0.35, 0.035] }, 1.4, 1);
  k.box(shackRoof, 6.4, 0.24, 5.6, { p: [sh.x - 0.2, sy + 3.25, sh.z - 0.2], r: [0.12, 0.35, -0.14] }, 1.3, 1);
  k.box(shackRoof, 6.4, 0.24, 5.6, { p: [sh.x + 0.5, sy + 3.5, sh.z + 0.4], r: [-0.3, 0.35, 0.1] }, 1.3, 0.9);
  for (let i = 0; i < 5; i++) k.box(shackWall, 0.18, 3.0, 0.18, { p: [sh.x - 2.6 + i * 1.3, sy + 1.5, sh.z + 2.5], r: [0, 0.35, (i % 2 ? 1 : -1) * 0.05] }, 1, 1.08);
  k.box(lam('shackDoor', { color: 0x3a2a18 }), 1.3, 2.2, 0.14, { p: [sh.x + 1.3, sy + 1.1, sh.z + 2.4], r: [0, 0.35 + 0.5, 0] }, 1, 1);
  k.box(lam('shackWindow', { color: 0x14100a }), 1.1, 0.9, 0.1, { p: [sh.x - 1.6, sy + 1.8, sh.z + 2.45], r: [0, 0.35, 0] });
  // torn Stormwind banner nailed up, still flying the wrong way
  const torn = new THREE.Mesh(wavePlane(1.5, 1.9, 5, 4), mats.banner);
  torn.position.set(sh.x + 2.9, sy + 2.2, sh.z + 1.0);
  torn.rotation.y = 1.2;
  ctx.registerBanner(torn, 0.16, 2.4);
  g.add(torn);
  k.cylT(mats.plankDark, 'bark', 0.1, 0.12, 3.2, 5, { p: [sh.x + 2.9, sy + 1.6, sh.z + 1.0], r: [0, 0, 0.1] }, 1.1, 1);
  // campfire, bedroll, crate-stool, and the Battered Chest
  const cf = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), mats.glowWarm);
  cf.position.set(sh.x - 3.2, sy + 0.7, sh.z + 3.4);
  cf.rotation.x = -Math.PI / 2.6;
  ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  g.add(cf);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.sphereT(mats.atlas, 'rock', 0.3, { p: [sh.x - 3.2 + Math.cos(a) * 1.05, sy + 0.08, sh.z + 3.4 + Math.sin(a) * 1.05], s: [1, 0.7, 1] }, 6, 4, 1.4, 0.9);
  }
  k.cylT(mats.hay, 'plaster', 0.34, 0.34, 1.7, 7, { p: [sh.x - 1.2, sy + 0.32, sh.z + 4.6], r: [0, 0.7, Math.PI / 2] }, 1.3, 0.9);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.9), lam('chest', { map: mats.plank.map ?? null, color: 0x7a5a33 }));
  chest.position.set(sh.x + 0.6, sy + 0.42, sh.z + 4.2);
  chest.rotation.y = 0.8;
  chest.name = 'batteredChest';
  g.add(chest);
  const chestBand = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 0.96), lam('ironBand', { color: 0x63666a }));
  chestBand.position.copy(chest.position); chestBand.position.y += 0.1; chestBand.rotation.y = 0.8;
  g.add(chestBand);
  // crooked signpost
  k.cylT(mats.plankDark, 'bark', 0.1, 0.12, 2.4, 5, { p: [sh.x - 5.4, sy + 1.2, sh.z + 5.6], r: [0.1, 0, -0.16] }, 1.1, 1);
  k.box(mats.sign(['PELTSKINNER'], false), 2.1, 0.85, 0.1, { p: [sh.x - 5.6, sy + 2.1, sh.z + 5.65], r: [0, -0.16, -0.16] });

  g.add(k.build('vineyard'));
  return { group: g, crates };
}

/** generic post-and-rail fence along a polyline (instanced posts + merged rails) */
export function addFence(k: Kit, mats: Mats, pts: Array<[number, number]>): void {
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i]!;
    const y = groundHeight(x, z);
    k.box(mats.plankDark, 0.17, 1.35, 0.17, { p: [x, y + 0.62, z], r: [0, (i * 0.7) % 3, 0] }, 1.1, 1);
    if (i === pts.length - 1) continue;
    const [bx, bz] = pts[i + 1]!;
    const by = groundHeight(bx, bz);
    const len = Math.hypot(bx - x, bz - z);
    const ang = Math.atan2(bx - x, bz - z);
    for (const hy of [0.95, 0.55]) {
      const dy = (y + by) / 2 + hy;
      k.box(mats.plankDark, 0.1, 0.13, len, { p: [(x + bx) / 2, dy, (z + bz) / 2], r: [0, ang, Math.atan2(by - y, len) * (hy > 0.7 ? 1 : 1)] }, 1.1, 1);
    }
  }
}

/** simple gable roof in an arbitrary material */
function addRoof(k: Kit, m: THREE.Material, o: { w: number; len: number; rise: number; cx: number; cz: number; base: number; axis: 'x' | 'z' }): void {
  const ang = Math.atan2(o.rise, o.w / 2);
  const slopeLen = Math.hypot(o.rise, o.w / 2);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(slopeLen, 0.3, o.len).toNonIndexed();
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * slopeLen / 3.2, uv.getY(i) * o.len / 4.0);
    if (o.axis === 'z') { g.rotateZ(s > 0 ? -ang : Math.PI + ang); k.add(g, m, { p: [o.cx + s * (o.w / 4), o.base + o.rise / 2, o.cz] }); }
    else { g.rotateY(Math.PI / 2); g.rotateX(s > 0 ? ang : Math.PI - ang); k.add(g, m, { p: [o.cx, o.base + o.rise / 2, o.cz + s * (o.w / 4)] }); }
  }
  if (o.axis === 'z') k.box(m, 0.7, 0.34, o.len + 0.4, { p: [o.cx, o.base + o.rise + 0.05, o.cz] }, 1.2, 0.7);
  else k.box(m, o.len + 0.4, 0.34, 0.7, { p: [o.cx, o.base + o.rise + 0.05, o.cz] }, 1.2, 0.7);
}

export { PAL };

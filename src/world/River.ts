/**
 * Northshire River — water ribbon along RIVER_PATH, the falls at its source, foam, mist,
 * the two stone arch bridges the road uses to cross, and the felled-log blockade that
 * closes the Eastvale road (lore §2: the valley has one way in and one way out).
 */
import * as THREE from 'three';
import { RIVER_PATH, WATERFALL, LANDMARKS, ABBEY } from '../data/layout';
import { Kit, retile, lam, twoSided } from './Kit';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { riverHalf, groundHeight } from './Terrain';

/** point along the river polyline at arc-length fraction t (0 source → 1 mouth) */
function sampleRiver(t: number): { x: number; z: number; nx: number; nz: number; dist: number } {
  const segs: number[] = [];
  let total = 0;
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const a = RIVER_PATH[i]!, b = RIVER_PATH[i + 1]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push(d); total += d;
  }
  let want = t * total, acc = 0;
  for (let i = 0; i < segs.length; i++) {
    if (acc + segs[i]! >= want || i === segs.length - 1) {
      const a = RIVER_PATH[i]!, b = RIVER_PATH[i + 1]!;
      const f = Math.min(1, Math.max(0, (want - acc) / (segs[i]! || 1)));
      const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      return { x, z, nx: -dz / l, nz: dx / l, dist: want };
    }
    acc += segs[i]!;
  }
  const a = RIVER_PATH[0]!;
  return { x: a[0], z: a[1], nx: 1, nz: 0, dist: 0 };
}

/** water surface height at a point on the river */
export function waterY(x: number, z: number): number {
  const bed = groundHeight(x, z);
  const bank = Math.max(groundHeight(x + riverHalf(z) + 3, z), groundHeight(x - riverHalf(z) - 3, z));
  return Math.min(bed + 2.35, bank - 0.18);
}

const RIBBON_STEPS = 96;

export function buildRiver(ctx: Ctx, mats: Mats): { group: THREE.Group; waterTex: THREE.Texture; foamTex: THREE.Texture } {
  const g = new THREE.Group();
  g.name = 'river';

  // ---- main ribbon (2 triangles per step, uv.v accumulates for the scroll)
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  const fpos: number[] = [], fuvs: number[] = [], fidx: number[] = [];
  let vAcc = 0;
  let prevX = 0, prevZ = 0;
  for (let i = 0; i <= RIBBON_STEPS; i++) {
    const t = i / RIBBON_STEPS;
    const s = sampleRiver(t);
    const hw = riverHalf(s.z) * 0.98;
    const y = waterY(s.x, s.z) + 0.1;
    if (i > 0) vAcc += Math.hypot(s.x - prevX, s.z - prevZ);
    prevX = s.x; prevZ = s.z;
    // left / right bank edge
    const lx = s.x - s.nx * hw, lz = s.z - s.nz * hw;
    const rx = s.x + s.nx * hw, rz = s.z + s.nz * hw;
    const lY = Math.min(y, groundHeight(lx, lz) + 0.35);
    const rY = Math.min(y, groundHeight(rx, rz) + 0.35);
    pos.push(lx, lY, lz, rx, rY, rz);
    const u = hw / 2.2;
    uvs.push(0, vAcc / 2.2, u, vAcc / 2.2);
    const fx = (hw - 0.8) / hw;
    fpos.push(lx + (rx - lx) * (1 - fx) * 0.5, lY + 0.04, lz + (rz - lz) * (1 - fx) * 0.5,
      rx - (rx - lx) * (1 - fx) * 0.5, rY + 0.04, rz - (rz - lz) * (1 - fx) * 0.5);
    fuvs.push(0, vAcc / 1.4, 1, vAcc / 1.4);
    if (i < RIBBON_STEPS) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      fidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  wGeo.setIndex(idx);
  wGeo.computeVertexNormals();
  const water = new THREE.Mesh(wGeo, mats.water);
  water.name = 'riverWater';
  water.renderOrder = 2;
  g.add(water);

  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
  fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fuvs, 2));
  fGeo.setIndex(fidx);
  fGeo.computeVertexNormals();
  const foam = new THREE.Mesh(fGeo, mats.foam);
  foam.renderOrder = 3;
  foam.visible = false; // only near the falls: toggled by distance in World.update
  g.add(foam);

  // ---- waterfall at the source: rock lip + falling sheet + plunge foam + mist
  const k = new Kit();
  const wf = WATERFALL;
  const poolY = waterY(wf.x, wf.z + 6);
  const lipY = poolY + 4.1;
  const hw = riverHalf(wf.z);
  // ledge across the river
  k.box(mats.bridge, hw * 2 + 9, 4.6, 7, { p: [wf.x, lipY - 2.3, wf.z - 3.6] }, 2.0, 1.0);
  k.box(mats.bridge, hw * 2 + 5, 1.0, 3.4, { p: [wf.x, lipY - 0.35, wf.z - 1.2] }, 1.8, 1.06);
  for (const s of [-1, 1]) { // jaw rocks
    k.sphereT(mats.atlas, 'rock', 2.5, { p: [wf.x + s * (hw + 1.6), lipY - 1.4, wf.z - 0.4], s: [1, 0.8, 1] }, 7, 5, 2.2, 0.94);
    k.sphereT(mats.atlas, 'rock', 1.7, { p: [wf.x + s * (hw + 3.4), poolY + 0.6, wf.z + 1.6], s: [1, 0.7, 1] }, 7, 5, 2.2, 0.88);
  }
  k.sphereT(mats.atlas, 'rock', 1.3, { p: [wf.x - 1.2, poolY + 0.3, wf.z + 3.2], s: [1, 0.6, 1] }, 7, 5, 2.2, 0.82);
  const falls = k.build('waterfall');
  g.add(falls);

  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(hw * 1.8, 4.3, 1, 3), mats.water);
  sheet.position.set(wf.x, lipY - 2.0, wf.z - 0.6);
  sheet.rotation.x = 0.16;
  g.add(sheet);
  const sheetFoam = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.0, 4.6), mats.foam);
  sheetFoam.position.set(wf.x, lipY - 2.05, wf.z - 0.45);
  sheetFoam.rotation.x = 0.16;
  g.add(sheetFoam);
  const plunge = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.4, 2.6), mats.foam);
  plunge.rotation.x = -Math.PI / 2;
  plunge.position.set(wf.x, poolY + 0.12, wf.z + 1.6);
  g.add(plunge);
  const mist: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7 + i * 2.5, 6 + i * 2), mats.mist);
    m.position.set(wf.x + (i - 1.5) * 2.2, poolY + 1.6 + i * 0.7, wf.z + 2.6 + i * 0.5);
    mist.push(m);
    g.add(m);
  }
  // mist always faces the camera roughly: keep them upright billboards

  // ---- reeds + bank rocks along the water
  const rk = new Kit();
  for (let i = 0; i < 150; i++) {
    const t = 0.06 + (i / 150) * 0.92;
    const s = sampleRiver(t);
    const side = i % 2 === 0 ? 1 : -1;
    const off = (riverHalf(s.z) + 0.4 + Math.random() * 2.2) * side;
    const x = s.x + s.nx * off, z = s.z + s.nz * off;
    if (Math.abs(x) > 170 || Math.abs(z) > 170) continue;
    const y = groundHeight(x, z);
    if (y > waterY(s.x, s.z) + 1.2) continue;
    rk.quad(mats.reed, 1.5 + Math.random(), 1.5 + Math.random() * 1.2, { p: [x, y + 0.8, z], r: [0, Math.random() * 3.14, 0] });
    if (i % 6 === 0) rk.sphereT(mats.atlas, 'rock', 0.45 + Math.random() * 0.6, { p: [x - s.nx * side, y - 0.1, z - s.nz * side], s: [1, 0.7, 1] }, 6, 4, 2, 0.9);
  }
  g.add(rk.build('bankDressing'));

  // ---- bridges
  g.add(buildBridge(ctx, mats, LANDMARKS.riverBridgeE.x, LANDMARKS.riverBridgeE.z, Math.PI / 2, 12, 7.2));
  g.add(buildBridge(ctx, mats, LANDMARKS.sRoadSouthBridge.x, LANDMARKS.sRoadSouthBridge.z, 0.72, 12, 7));
  void ABBEY;

  // ---- Eastvale road blockade: felled logs + brush + a warning board
  const bk = new Kit();
  const bx = LANDMARKS.eastBlockade.x, bz = LANDMARKS.eastBlockade.z;
  const by = ctx.y(bx, bz);
  for (let i = 0; i < 7; i++) {
    const ang = -0.5 + (i % 3) * 0.42;
    const len = 6 + (i % 4) * 1.6;
    const yy = by + 0.45 + Math.floor(i / 3) * 0.85;
    bk.cylT(mats.atlas, 'bark', 0.42, 0.5, len, 8, { p: [bx + (i - 3) * 0.7, yy, bz + (i % 2) * 0.9], r: [Math.PI / 2, 0, ang] }, 2.4, 1 - i * 0.03);
    if (i % 2 === 0) bk.cylT(mats.atlas, 'bark', 0.1, 0.12, 1.1, 5, { p: [bx + (i - 3) * 0.7 + 0.5, yy + 0.4, bz + (i % 2) * 0.9], r: [0.6, 0, 1.2] }, 1.4, 1.1);
  }
  for (let i = 0; i < 10; i++) {
    const q = new THREE.Mesh(twoSided(new THREE.PlaneGeometry(2.4, 2.0)), mats.bush);
    q.position.set(bx - 4 + Math.random() * 8, by + 1.1 + Math.random(), bz - 2 + Math.random() * 4);
    q.rotation.y = Math.random() * 3.14;
    g.add(q);
  }
  for (const s of [-1, 1]) {
    bk.cylT(mats.plankDark, 'bark', 0.14, 0.16, 2.2, 6, { p: [bx + s * 3.4, by + 1.1, bz + 2.2] }, 1.2, 1);
  }
  bk.box(mats.sign(['EASTVALE', 'ROAD CLOSED'], false), 3.0, 1.3, 0.12, { p: [bx, by + 1.9, bz + 2.25] });
  g.add(bk.build('blockade'));

  // ---- gentle ford stones where the farm road dips (visual only)
  const fs = new Kit();
  for (let i = 0; i < 9; i++) {
    const z = 74 + i * 1.6;
    const x = 22 + Math.sin(i) * 2.4;
    fs.sphereT(mats.atlas, 'rock', 0.5 + Math.random() * 0.4, { p: [x, waterY(x, z) - 0.15, z], s: [1.2, 0.42, 1.2] }, 7, 4, 2.0, 1.05);
  }
  g.add(fs.build('ford'));

  return { group: g, waterTex: mats.water.map ?? mats.atlasTex, foamTex: mats.foam.map ?? mats.atlasTex };
}

/** Stone arch bridge: deck + arch ribs + parapets with wooden hand rails. */
function buildBridge(ctx: Ctx, mats: Mats, x: number, z: number, yaw: number, span: number, width: number): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  const wy = waterY(x, z);
  const deckY = wy + 1.55;
  const c = Math.cos(yaw), s2 = Math.sin(yaw);
  const along: [number, number] = [s2, c]; // travel direction across the river
  const roadY = Math.max(ctx.y(x + along[0] * 9, z + along[1] * 9), ctx.y(x - along[0] * 9, z - along[1] * 9));
  const dy = Math.max(deckY, roadY + 0.15);
  // deck
  k.box(mats.bridge, width, 0.6, span, { p: [x, dy - 0.3, z], r: [0, yaw, 0] }, 1.9, 1.02);
  // arch ribs under the deck (half tori)
  for (const t of [-1, 1]) {
    const tor = new THREE.TorusGeometry(span * 0.42, 0.55, 5, 12, Math.PI);
    const geo = retile(tor.toNonIndexed(), 'limestone');
    geo.rotateY(Math.PI / 2);
    geo.rotateZ(Math.PI);
    k.add(geo, mats.bridge, { p: [x + c * t * (width / 2 - 0.8), wy + 0.9, z - s2 * t * (width / 2 - 0.8)], r: [0, yaw, 0] });
  }
  // abutments on each bank
  for (const t of [-1, 1]) {
    const ax = x + along[0] * t * (span / 2 - 0.4), az = z + along[1] * t * (span / 2 - 0.4);
    k.box(mats.bridge, width + 1.2, 4.4, 2.2, { p: [ax, dy - 2.2, az], r: [0, yaw, 0] }, 1.9, 0.92);
    k.box(mats.bridge, width + 2.0, 0.5, 2.9, { p: [ax, dy + 0.15, az], r: [0, yaw, 0] }, 1.5, 1.08);
  }
  // parapets + rails
  for (const t of [-1, 1]) {
    const px = x + c * t * (width / 2 - 0.25), pz = z - s2 * t * (width / 2 - 0.25);
    k.box(mats.bridge, 0.5, 1.15, span + 1.4, { p: [px, dy + 0.58, pz], r: [0, yaw, 0] }, 1.6, 1.06);
    k.box(mats.plankDark, 0.2, 0.18, span + 1.6, { p: [px, dy + 1.24, pz], r: [0, yaw, 0] }, 1.1, 1);
    for (let i = -2; i <= 2; i++) {
      const qx = px + along[0] * i * (span / 4), qz = pz + along[1] * i * (span / 4);
      k.box(mats.plankDark, 0.2, 0.7, 0.2, { p: [qx, dy + 1.5, qz], r: [0, yaw, 0] }, 1, 1);
    }
  }
  g.add(k.build('bridge'));
  return g;
}

/** Dark, still pool water material variant for the abbey's mill pond / wetlands. */
export function pondMaterial(): THREE.MeshLambertMaterial {
  return lam('pond', { color: 0x5f88a8, transparent: true, opacity: 0.8, depthWrite: false });
}

/**
 * Echo Ridge Mine (lore §2/§5): a rock cut at the foot of the north ridge, timbered portal
 * frame, ore cart on rails, kobold tents and a campfire — plus a bent 30 m tunnel that
 * reaches a small chamber where the Laborers squat (the 'A Threat Within' cellar route).
 * The interior is a corridor of box segments with a 2.6 m ceiling, so you can walk in.
 *
 * PERF (perf-vinmine): the tunnel now merges into the SAME Kit as the yard, so pit props,
 * sleepers and supports share one timber bucket instead of two. The 12 dig decals used to
 * be 12 loose transparent meshes (12 draw calls); they merge into one. The campfire +
 * lantern + portal glow quads merge into one additive mesh. Rails + portal timber ride the
 * shared vertex-coloured flat() merge. ~27 draws → ~11.
 *
 * B3 (Director baseline): the portal read near-BLACK (std 0.075) — plankDark timber in the
 * cut's shade with a Lambert-dead interior. The portal timber is now flat mid-oak tones in
 * a top-lit AO ramp (lintel brightest, braces deepest), the mouth carries a warm emissive
 * recess (portalMouth) + an additive lantern glow, and the first two corridor segments get
 * a vertex-colour light ramp that dies into the moody dark by the bend. Still a moody
 * mine — just a readable one.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LANDMARKS } from '../data/layout';
import { Kit, lam } from './Kit';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { groundHeight } from './Terrain';

/** corridor polyline from the portal into the chamber, with the floor it stands on */
const TUN_PATH: Array<[number, number]> = (() => {
  const e = LANDMARKS.mineEntrance, inn = LANDMARKS.mineInterior;
  return [[e.x, e.z - 1.2], [e.x - 0.8, e.z - 7], [e.x - 2.5, e.z - 13], [e.x + 1.5, inn.z + 6], [inn.x, inn.z]];
})();
const TUN_HW = 2.1;
const TUN_DESCENT = 1.25;
const TUN_LEN = (() => { let L = 0; for (let i = 0; i < TUN_PATH.length - 1; i++) L += Math.hypot(TUN_PATH[i + 1]![0] - TUN_PATH[i]![0], TUN_PATH[i + 1]![1] - TUN_PATH[i]![1]); return L; })();

/** flat() colour helper: a `colour × tint` pair re-encoded as the absolute sRGB hex
 *  Kit.flat() bakes into vertex colours (linear-space multiply, pixel-equal result). */
function shade(hex: number, t: number): number {
  if (t === 1) return hex;
  const c = new THREE.Color(hex);
  const o = new THREE.Color().setRGB(
    Math.min(1, c.r * t), Math.min(1, c.g * t), Math.min(1, c.b * t), THREE.LinearSRGBColorSpace);
  return o.getHex(THREE.SRGBColorSpace);
}

/** bake a world-placed plane into its own geometry (for merging loose quads) */
function bakeQuad(w: number, h: number, p: [number, number, number], r: [number, number, number] = [0, 0, 0]): THREE.BufferGeometry {
  const q = new THREE.PlaneGeometry(w, h);
  q.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(p[0], p[1], p[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])),
    new THREE.Vector3(1, 1, 1)));
  return q;
}

/** If (x,z) is inside the mine interior, the walkable floor height there; else null. */
export function tunnelFloor(x: number, z: number): number | null {
  const inn = LANDMARKS.mineInterior;
  // chamber: a 12 × 11 box at the end of the drift
  if (Math.abs(x - inn.x) < 6.2 && Math.abs(z - inn.z) < 5.7) {
    return groundHeight(inn.x, inn.z) - 0.4 - TUN_DESCENT;
  }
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
  if (best > TUN_HW) return null;
  const startY = groundHeight(TUN_PATH[0]![0], TUN_PATH[0]![1]);
  return startY - 0.42 - TUN_DESCENT * Math.min(1, s / TUN_LEN);
}

export function buildMine(ctx: Ctx, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  g.name = 'mine';
  const k = new Kit();
  const e = LANDMARKS.mineEntrance;
  const inn = LANDMARKS.mineInterior;
  const ey = groundHeight(e.x, e.z);
  const glowGeos: THREE.BufferGeometry[] = [];   // loose glow quads merged at the end

  // ---- rock cut: three displaced boulder masses the hill was opened into
  const cuts: Array<[number, number, number, number, number]> = [
    [e.x - 8.5, e.z - 7, 9.5, 8.5, 0.95],
    [e.x + 8.0, e.z - 8.5, 10.5, 10.5, 1.05],
    [e.x + 0.5, e.z - 12.5, 13.0, 9.0, 1.12],
  ];
  for (const [cx, cz, r, h, tint] of cuts) {
    k.sphereT(mats.atlas, 'rock', r, { p: [cx, groundHeight(cx, cz) + h * 0.42, cz], s: [1, h / r, 1.05], r: [0.08, Math.random(), 0.05] }, 9, 6, 2.6, tint);
  }
  // spoil heap + scattered shot rock
  k.sphereT(mats.atlas, 'soil', 6.2, { p: [e.x - 1, ey + 1.1, e.z + 5.6], s: [1.5, 0.42, 1.1], r: [0, 0.5, 0] }, 9, 5, 2.2, 1);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, rr = 4 + Math.random() * 12;
    const x = e.x + Math.cos(a) * rr, z = e.z + 3 + Math.sin(a) * rr * 0.7;
    k.sphereT(mats.atlas, 'rock', 0.4 + Math.random() * 0.8, { p: [x, groundHeight(x, z) - 0.1, z], s: [1, 0.65, 1], r: [0, Math.random() * 3, 0] }, 6, 4, 2, 0.95);
  }

  // ---- timbered portal frame (the classic mine mouth)
  // B3: mid-oak flat timber in an AO ramp (sunlit lintel → shaded braces) replaces the
  // near-black plankDark skin that only ever faced away from the sun here.
  const W_POST = 0x7d5f3c, W_BRACE = 0x68492b, W_LL = 0x8d6d47, W_SHED = 0x715434;
  const portalX = e.x, portalZ = e.z - 1.2;
  const py = groundHeight(portalX, portalZ);
  const postH = 3.4, opening = 3.6;
  for (const s of [-1, 1]) {
    k.flatBox(W_POST, 0.62, postH, 0.62, { p: [portalX + s * opening / 2, py + postH / 2 - 0.2, portalZ] });
    // knee braces
    k.flatBox(shade(W_BRACE, 0.95), 0.34, 1.5, 0.34, { p: [portalX + s * (opening / 2 + 0.62), py + 0.9, portalZ], r: [0, 0, s * 0.7] });
    k.flatBox(shade(W_BRACE, 0.95), 0.3, 1.4, 0.3, { p: [portalX + s * (opening / 2 + 0.3), py + postH - 0.5, portalZ + 0.5], r: [0.5, 0, s * 0.35] });
  }
  k.flatBox(shade(W_LL, 1.02), opening + 1.9, 0.66, 0.8, { p: [portalX, py + postH - 0.1, portalZ] });
  k.flatBox(shade(W_LL, 0.92), opening + 0.6, 0.42, 0.5, { p: [portalX, py + postH + 0.42, portalZ - 0.1] });
  // plank roof shedding water off the cut
  for (const s of [-1, 1]) k.flatBox(shade(W_SHED, 0.9), 2.4, 0.2, 5.6, { p: [portalX + s * 1.9, py + postH + 0.7, portalZ - 2.4], r: [0.34, 0, s * 0.12] });
  // B3: the mouth lining + back wall — warm emissive mid-tone so the black hole reads as
  // a tunnel (Lambert has no bounce, so the recess needs its own light floor).
  const mouth = lam('portalMouth', { color: 0x6a5138, emissive: 0x46290f });
  k.box(mouth, 4.2, 3.0, 0.4, { p: [portalX, py + 1.2, portalZ - 2.9] }, 1.6, 1);
  for (const s of [-1, 1]) k.box(mouth, 0.3, 3.0, 2.9, { p: [portalX + s * 1.95, py + 1.2, portalZ - 1.5] }, 1.6, 0.9);
  k.box(mouth, 3.9, 0.12, 3.2, { p: [portalX, py - 0.4, portalZ - 1.5] }, 1.6, 0.85);
  // lantern light from the first drift (additive, merged into the shared glow mesh)
  glowGeos.push(bakeQuad(3.2, 2.8, [portalX, py + 1.35, portalZ - 2.6]));

  // ---- rails + ore cart + pit props down the yard
  // PERF: the rails were a lam('iron') bucket; they ride the flat merge now.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const zz = e.z - 0.5 - i * 2.4;
      const xx = portalX + s * 0.62;
      const yy = groundHeight(xx, zz) + 0.06;
      k.flatBox(0x6b6f74, 0.14, 0.12, 2.4, { p: [xx, yy, zz] });
      if (i % 2 === 0) k.box(mats.plankDark, 1.6, 0.1, 0.34, { p: [portalX, yy - 0.05, zz] }, 1, 0.9);
    }
  }
  // cart
  const cz = e.z - 6.5, cyy = groundHeight(portalX, cz);
  k.box(mats.plank, 1.6, 0.9, 2.3, { p: [portalX, cyy + 0.72, cz], r: [0, 0.16, 0] }, 1.1, 1.05);
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    k.cylT(mats.plankDark, 'bark', 0.34, 0.34, 0.14, 8, { p: [portalX + s * 0.75 + 0.16, cyy + 0.34, cz + t * 0.8], r: [0, Math.PI / 2 + 0.16, 0] }, 1.1, 1);
  }
  for (let i = 0; i < 7; i++) k.sphereT(mats.atlas, 'rock', 0.24 + Math.random() * 0.16, { p: [portalX - 0.5 + Math.random(), cyy + 1.2, cz - 0.7 + Math.random() * 1.4], s: [1, 0.8, 1] }, 6, 4, 1.6, 0.72);
  // a second cart tipped over
  k.box(mats.plank, 1.5, 0.8, 2.1, { p: [portalX + 4.2, groundHeight(portalX + 4.2, e.z - 9) + 0.5, e.z - 9], r: [0.5, 0.7, 0.4] }, 1.1, 0.95);

  // ---- kobold camp: tents, campfire, lanterns, dig scratches
  const tents: Array<[number, number]> = [[e.x - 10, e.z + 4], [e.x - 6.5, e.z + 9.5], [e.x + 9, e.z + 7]];
  for (const [tx, tz] of tents) {
    const ty = groundHeight(tx, tz);
    k.coneT(mats.atlas, 'plaster', 2.3, 3.0, 7, { p: [tx, ty + 1.5, tz], r: [0, Math.random(), 0] }, 1.7, 0.82);
    k.box(mats.plankDark, 0.12, 3.2, 0.12, { p: [tx, ty + 1.6, tz] }, 1, 1);
    for (const s of [-1, 1]) k.box(mats.plankDark, 0.1, 1.6, 0.1, { p: [tx + s * 1.0, ty + 0.8, tz + 1.4], r: [0.5, 0, s * 0.3] }, 1, 1);
  }
  const fx = e.x + 1.5, fz = e.z + 8.5, fy = groundHeight(fx, fz);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    k.sphereT(mats.atlas, 'rock', 0.32, { p: [fx + Math.cos(a) * 1.25, fy + 0.1, fz + Math.sin(a) * 1.25], s: [1, 0.7, 1] }, 6, 4, 1.5, 0.9);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    k.cylT(mats.plankDark, 'bark', 0.09, 0.11, 1.5, 5, { p: [fx + Math.cos(a) * 0.4, fy + 0.55, fz + Math.sin(a) * 0.4], r: [0.5 * Math.cos(a), 0, 0.5 * Math.sin(a)] }, 1.1, 1);
  }
  ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  glowGeos.push(bakeQuad(2.6, 2.6, [fx, fy + 0.75, fz], [-Math.PI / 2.6, 0, 0]));
  // lanterns on posts (unlit glow quads: keeps the point-light budget at zero)
  for (const [lx, lz] of [[e.x - 3.4, e.z - 1.5], [e.x + 3.6, e.z + 2.2]] as const) {
    const ly = groundHeight(lx, lz);
    k.cylT(mats.plankDark, 'bark', 0.09, 0.11, 2.6, 5, { p: [lx, ly + 1.3, lz] }, 1.1, 1);
    k.box(mats.plankDark, 0.3, 0.36, 0.3, { p: [lx, ly + 2.5, lz] }, 1, 1.2);
    ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
    glowGeos.push(bakeQuad(1.7, 1.7, [lx, ly + 2.5, lz]));
  }
  // dig scratches + disturbed earth decals around the cut. PERF: twelve loose transparent
  // planes (twelve draws) merge into ONE decal mesh — same material, same look.
  const decalMat = lam('digDecal', { map: mats.decal.map, transparent: true, depthWrite: false, opacity: 0.85 });
  const decalGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, rr = 3 + Math.random() * 15;
    const x = e.x + Math.cos(a) * rr, z = e.z - 2 + Math.sin(a) * rr;
    const sz = 3 + Math.random() * 4;
    decalGeos.push(bakeQuad(sz, sz, [x, groundHeight(x, z) + 0.04, z], [-Math.PI / 2, 0, Math.random() * 3]));
  }
  const decalMerged = mergeGeometries(decalGeos, false);
  if (decalMerged) g.add(new THREE.Mesh(decalMerged, decalMat));

  // ---- interior: bent corridor from the portal to the chamber (same Kit → shared buckets)
  buildTunnel(ctx, mats, k, glowGeos, portalX, portalZ, py, inn.x, inn.z);

  // one merged additive glow mesh for every flicker quad in the yard + tunnel
  const glowMerged = mergeGeometries(glowGeos, false);
  if (glowMerged) g.add(new THREE.Mesh(glowMerged, mats.glowWarm));

  g.add(k.build('mine'));
  return g;
}

/** Corridor of box segments + a chamber; parts merge into the caller's Kit. */
function buildTunnel(ctx: Ctx, mats: Mats, k: Kit, glowGeos: THREE.BufferGeometry[], x0: number, z0: number, _y0: number, x1: number, z1: number): void {
  void ctx; void x0; void z0;
  const rockDark = lam('tunnelRock', { map: mats.atlasTex, color: 0x7a7f86 });
  const path = TUN_PATH;
  const ceil = 2.65;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i]!, [bx, bz] = path[i + 1]!;
    const len = Math.hypot(bx - ax, bz - az);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const ang = Math.atan2(bx - ax, bz - az);
    const fy = (tunnelFloor(mx, mz) ?? groundHeight(mx, mz) - 0.4) + 0.1;
    // B3: entrance light ramp — the mouth segments get a lifted vertex-colour tint (as if
    // the daylight reached a few metres in) and it dies out by the bend, keeping the deep
    // corridor moody. No shadow map, no extra draw: just baked AO the other way.
    const w = Math.max(0, 1 - i / 2);
    // floor, ceiling, two walls
    k.box(rockDark, 4.0, 0.3, len + 0.6, { p: [mx, fy - 0.15, mz], r: [0, ang, 0] }, 2.4, 0.8 + 0.38 * w);
    k.box(rockDark, 4.2, 0.35, len + 0.6, { p: [mx, fy + ceil, mz], r: [0, ang, 0] }, 2.4, 0.62 + 0.42 * w);
    const nx = Math.cos(ang), nz = -Math.sin(ang);
    for (const s of [-1, 1]) {
      k.box(rockDark, 0.45, ceil + 0.5, len + 0.6, { p: [mx + nx * s * 2.0, fy + ceil / 2, mz + nz * s * 2.0], r: [0, ang, 0] }, 2.4, 0.7 + s * 0.04 + 0.35 * w);
    }
    // pit props every 3 m
    const posts = Math.max(1, Math.round(len / 3));
    for (let p = 0; p <= posts; p++) {
      const t = p / posts;
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      const pyy = (tunnelFloor(px, pz) ?? groundHeight(px, pz) - 0.4) + 0.1;
      for (const s of [-1, 1]) k.box(mats.plankDark, 0.22, ceil, 0.22, { p: [px + nx * s * 1.75, pyy + ceil / 2, pz + nz * s * 1.75], r: [0, ang, 0] }, 1.1, 1);
      k.box(mats.plankDark, 3.9, 0.24, 0.26, { p: [px, pyy + ceil - 0.12, pz], r: [0, ang, 0] }, 1.1, 0.95);
    }
  }
  // chamber at the end (the Laborer spawn area)
  const cy = (tunnelFloor(x1, z1) ?? groundHeight(x1, z1) - 0.4) + 0.1;
  k.box(rockDark, 12, 0.3, 11, { p: [x1, cy - 0.15, z1] }, 2.4, 0.85);
  k.box(rockDark, 12.6, 0.4, 11.6, { p: [x1, cy + ceil + 1.1, z1] }, 2.4, 0.55);
  for (const s of [-1, 1]) {
    k.box(rockDark, 0.5, ceil + 2.0, 11, { p: [x1 + s * 6, cy + (ceil + 2) / 2 - 0.2, z1] }, 2.4, 0.66);
    k.box(rockDark, 12, ceil + 2.0, 0.5, { p: [x1, cy + (ceil + 2) / 2 - 0.2, z1 + s * 5.5] }, 2.4, 0.7);
  }
  // ore shelves, crates, a/support post lantern, cobweb-dark corners
  for (let i = 0; i < 4; i++) {
    k.box(mats.plankDark, 2.2, 0.16, 0.8, { p: [x1 - 4.6, cy + 0.9 + i * 0.62, z1 - 3.4 + i * 0.2], r: [0, 0.1, 0] }, 1.1, 1);
    for (let b = 0; b < 3; b++) k.sphereT(mats.atlas, 'rock', 0.2, { p: [x1 - 5.3 + b * 0.7, cy + 1.05 + i * 0.62, z1 - 3.4], s: [1.3, 0.7, 1] }, 6, 4, 1.5, 1.25);
  }
  k.box(mats.plank, 1.4, 1.2, 1.4, { p: [x1 + 4, cy + 0.6, z1 + 3], r: [0, 0.4, 0] }, 1.1, 1.05);
  k.box(mats.plank, 1.1, 1.0, 1.1, { p: [x1 + 4.6, cy + 1.6, z1 + 2.2], r: [0, 0.9, 0] }, 1.1, 0.95);
  // supports
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) k.box(mats.plankDark, 0.24, ceil + 1.6, 0.24, { p: [x1 + s * 3.2, cy + (ceil + 1.6) / 2, z1 - 2 + i * 3.4] }, 1.1, 1);
    k.box(mats.plankDark, 6.6, 0.24, 0.28, { p: [x1, cy + ceil + 1.4, z1 - 2 + i * 3.4] }, 1.1, 0.95);
  }
  ctx.registerFlicker(mats.glowWarm, 0.85, 0.25, 6.5);
  glowGeos.push(bakeQuad(3.2, 3.2, [x1 - 1.5, cy + 2.2, z1 - 4.6]));
}

/**
 * Northshire River — water ribbon along RIVER_PATH, the falls at its source, foam, mist,
 * the two WOOD arched footbridges (D1) the roads use to cross, and the felled-log blockade
 * that closes the Eastvale road (lore §2: the valley has one way in and one way out).
 *
 * PERF (baseline census B1: "river ≈ 33 draws/frame — water/foam/each bridge plank"):
 * every STATIC, OPAQUE piece of this file now queues into ONE `Kit`, and `Kit.build()`
 * emits one mesh per material — so falls collars, bank rocks, abutment sills and ford
 * stones are a single `rock`-tiled mesh; both bridge decks are a single timber mesh; all
 * rails/posts/cappings/stringers are one flat-colour mesh; 10 blockade bush cards and 150
 * reed cards are one mesh each. Before: 2 bridge groups × 4 materials + 10 loose bush
 * quads + 4 mist planes + 3 veil ribbons + 4 kit groups ≈ 34 draws. After: water + veil +
 * 2 foam sheets + mist + 7 merged buckets = 12 draws, and 2 fewer materials touched per
 * frame. Transparent pieces stay separate on purpose (they are depth-sorted individually).
 *
 * B8 (director baseline): the water deck is NOT missing at the east crossing — see the
 * note on `waterY` below for the measurement and for the Terrain-side patch that fixes it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RIVER_PATH, WATERFALL, LANDMARKS } from '../data/layout';
import { PAL } from '../data/palette';
import { Kit, lam, twoSided, wavePlane, geoBox } from './Kit';
import { mixHex } from './ProceduralTextures';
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

/**
 * water surface height at a point on the river
 *
 * B8 VERDICT ("no water visible at the east river bridge crossing", `04_east_bridge.jpg`):
 * measured against the terrain mesh here at the crossing (z −6…−2, river centre x 42.6):
 * the bed is −3.3 m, the water sheet is −1.87 m and the terrain surface is above it in
 * 0 of 10 channel cells — the ribbon is present, continuous and 0.2…1.45 m clear of the
 * bed, and it is in fact visible north of the deck in the baseline shot. What makes the
 * crossing read as "a platform on land" is that `bank − 0.18` puts the waterline within
 * ~0.15 m of the surrounding flood plain, so there is no visible channel cut, and that
 * `meadow()`'s east-road embankment (+0.8 m, x 44…130, −22 < z < 12) raises the bed inside
 * the east half of the channel. Both live in Terrain.ts, which this lane does not own; the
 * patch to land there is: deepen `riverCut` to about −4.3 with the flat bottom out to
 * d < hw*0.9, and fade the embankment inside the channel by `max(0, (d − hw)/4)`.
 * (River-side alternative the referee can pull instead: freeboard `bank − 0.18` →
 * `bank − 0.75`, which cuts a visible channel — everything here derives its height from
 * this function so the falls/decks/foam follow it coherently.)
 * The formula itself is FROZEN: World.isWet / PlayerAvatar wading read it.
 */
export function waterY(x: number, z: number): number {
  const bed = groundHeight(x, z);
  const bank = Math.max(groundHeight(x + riverHalf(z) + 3, z), groundHeight(x - riverHalf(z) - 3, z));
  return Math.min(bed + 2.35, bank - 0.18);
}

const RIBBON_STEPS = 96;

/** The two D1 timber footbridges — shared between builder and the heightAt/inRiver queries. */
export const BRIDGES: ReadonlyArray<{ x: number; z: number; yaw: number; span: number; width: number }> = [
  { x: LANDMARKS.riverBridgeE.x, z: LANDMARKS.riverBridgeE.z, yaw: Math.PI / 2, span: 12, width: 7.2 },
  { x: LANDMARKS.sRoadSouthBridge.x, z: LANDMARKS.sRoadSouthBridge.z, yaw: 0.72, span: 12, width: 7 },
];
const deckEndY = (b: { x: number; z: number; yaw: number; span: number }): number => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const roadY = Math.max(groundHeight(b.x + s * 9, b.z + c * 9), groundHeight(b.x - s * 9, b.z - c * 9));
  return Math.max(roadY + 0.4, waterY(b.x, b.z) + 0.95);   // D1: deck = road + 0.4 m
};

/** Deck surface height at (x,z) if standing on one of the bridges, else null. */
export function bridgeDeckAt(x: number, z: number): number | null {
  for (const b of BRIDGES) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    const along = [s, c] as const, perp = [c, -s] as const;
    const dx = x - b.x, dz = z - b.z;
    const dA = dx * along[0] + dz * along[1];
    const dP = Math.abs(dx * perp[0] + dz * perp[1]);
    if (dP > b.width / 2 + 0.3 || Math.abs(dA) > b.span / 2 + 0.4) continue;
    const t = dA / b.span + 0.5;
    const rise = b.span / 6;
    return deckEndY(b) + rise * (1 - Math.pow(2 * t - 1, 2));
  }
  return null;
}

/**
 * The white base material that every untextured solid-colour fitting in this file merges
 * into. `Kit.add()` writes the requested colour into the per-vertex `color` attribute and
 * routes the part through `withVC(base)`, so all of them land in ONE mesh with ONE draw:
 * MeshLambert multiplies white × vertexColor, so it shades like the solid `lam()` colour
 * it replaced. This is the same trick as `Kit.flat()`/`flatMat()` on the `perf-render` Kit
 * (dc74b42), re-expressed on the Kit API that exists on this branch so the file compiles
 * either way; the material parameters are identical, so after the lanes merge the two
 * share one compiled program.
 */
let _flatWhite: THREE.MeshLambertMaterial | null = null;
function flatWhite(): THREE.MeshLambertMaterial {
  if (!_flatWhite) {
    _flatWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
    _flatWhite.name = 'flatWhite';
  }
  return _flatWhite;
}

/** mean tone of `plankTexture(base, dark)` — used for the flat timber fittings above */
const plankTone = (base: number, dark: number): [number, number, number] => {
  const c = new THREE.Color(mixHex(base, dark, 0.5));
  return [c.r, c.g, c.b];
};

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
  water.name = 'riverWater';           // World.ts reads this name for waterLevelY — keep it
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

  // ---- waterfall at the source (D4): rounded granite collars, 2-3 tan veil ribbons,
  // thin mist ≤0.15, and the plunge pool runs DEAD CALM downstream.
  const k = new Kit();                 // ONE bucket list for every static opaque piece below
  const wf = WATERFALL;
  const poolY = waterY(wf.x, wf.z + 6);
  const lipY = poolY + 4.1;
  const hw = riverHalf(wf.z);
  // ledge across the river — rounded granite collars (rock tile, never timber)
  for (let i = -2; i <= 2; i++) {
    k.sphereT(mats.atlas, 'rock', 2.1 + (2 - Math.abs(i)) * 0.5, { p: [wf.x + i * (hw * 0.55), lipY - 1.15, wf.z - 2.2], s: [1.15, 0.62, 1] }, 8, 5, 2.2, 0.96 + (i % 2) * 0.06);
  }
  k.sphereT(mats.atlas, 'rock', 2.4, { p: [wf.x, lipY - 2.2, wf.z - 4.2], s: [1.6, 0.75, 1] }, 8, 5, 2.2, 0.9);
  for (const s of [-1, 1]) { // jaw rocks
    k.sphereT(mats.atlas, 'rock', 2.5, { p: [wf.x + s * (hw + 1.6), lipY - 1.4, wf.z - 0.4], s: [1, 0.8, 1] }, 7, 5, 2.2, 0.94);
    k.sphereT(mats.atlas, 'rock', 1.7, { p: [wf.x + s * (hw + 3.4), poolY + 0.6, wf.z + 1.6], s: [1, 0.7, 1] }, 7, 5, 2.2, 0.88);
  }
  k.sphereT(mats.atlas, 'rock', 1.3, { p: [wf.x - 1.2, poolY + 0.3, wf.z + 3.2], s: [1, 0.6, 1] }, 7, 5, 2.2, 0.82);

  // three tan veil ribbons of different width/length over the lip — merged into ONE mesh.
  // They used to be three Meshes (3 draws) registered as three banners; the wave rig keys
  // its phase off local x, so the merged sheet still flutters across its width, just at
  // one speed instead of three near-identical ones.
  const veil = lam('fallsVeil', { map: mats.foam.map ?? null, color: 0xcbb89a, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide });
  const veilX = wf.x, veilY = lipY - 2.4, veilZ = wf.z - 0.9;   // the merged mesh's pivot
  const veils: THREE.BufferGeometry[] = [];
  for (const [i, vw, vh] of [[-1, 0.62, 4.5], [0, 1.0, 4.9], [1, 0.55, 4.2]] as const) {
    const rib = wavePlane(hw * vw * 1.9, vh, 4, 3);
    rib.rotateX(0.16);                                     // was mesh.rotation.x
    // was mesh.position = (wf.x + i*hw*0.52, lipY - vh/2 - 0.15, wf.z - 0.9)
    rib.translate(i * hw * 0.52, (lipY - vh / 2 - 0.15) - veilY, 0);
    veils.push(rib);
  }
  const veilGeo = mergeGeometries(veils, false);
  for (const v of veils) if (v !== veilGeo) v.dispose();
  if (veilGeo) {
    const rib = new THREE.Mesh(veilGeo, veil);
    rib.position.set(veilX, veilY, veilZ);
    rib.renderOrder = 2;
    ctx.registerBanner(rib, 0.05, 2.2);  // gentle flutter, same billboard rig as banners
    g.add(rib);
  }

  // foam at the lip + the churn in the plunge pool: kept as two Meshes on purpose —
  // World.update picks the LAST direct child carrying `mats.foam` and toggles its
  // visibility by distance to the falls, and the sheet has to stay visible so the falls
  // still read as a waterfall from the valley (it is the 60 m gate, merging them would
  // make the whole falls vanish beyond it).
  const sheetFoam = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.0, 4.6), mats.foam);
  sheetFoam.position.set(wf.x, lipY - 2.05, wf.z - 0.45);
  sheetFoam.rotation.x = 0.16;
  g.add(sheetFoam);
  const plunge = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.4, 2.6), mats.foam);
  plunge.rotation.x = -Math.PI / 2;
  plunge.position.set(wf.x, poolY + 0.12, wf.z + 1.6);
  g.add(plunge);

  // ---- mist bank: four upright cards, merged into ONE draw (they are static)
  const mists: THREE.BufferGeometry[] = [];
  const mistY = poolY + 1.6;
  for (let i = 0; i < 4; i++) {
    const m = new THREE.PlaneGeometry(7 + i * 2.5, 6 + i * 2);
    m.translate((i - 1.5) * 2.2, (mistY + i * 0.7) - mistY, 2.6 + i * 0.5);   // was mesh.position
    mists.push(m);
  }
  const mistGeo = mergeGeometries(mists, false);
  for (const m of mists) if (m !== mistGeo) m.dispose();
  if (mistGeo) {
    const mistBank = new THREE.Mesh(mistGeo, mats.mist);
    mistBank.position.set(wf.x, mistY, wf.z);   // upright, as the four cards were
    g.add(mistBank);
  }

  // ---- reeds + bank rocks along the water (same placement, same materials, merged here)
  for (let i = 0; i < 150; i++) {
    const t = 0.06 + (i / 150) * 0.92;
    const s = sampleRiver(t);
    const side = i % 2 === 0 ? 1 : -1;
    const off = (riverHalf(s.z) + 0.4 + Math.random() * 2.2) * side;
    const x = s.x + s.nx * off, z = s.z + s.nz * off;
    if (Math.abs(x) > 170 || Math.abs(z) > 170) continue;
    const y = groundHeight(x, z);
    if (y > waterY(s.x, s.z) + 1.2) continue;
    k.quad(mats.reed, 1.5 + Math.random(), 1.5 + Math.random() * 1.2, { p: [x, y + 0.8, z], r: [0, Math.random() * 3.14, 0] });
    if (i % 6 === 0) k.sphereT(mats.atlas, 'rock', 0.45 + Math.random() * 0.6, { p: [x - s.nx * side, y - 0.1, z - s.nz * side], s: [1, 0.7, 1] }, 6, 4, 2, 0.9);
  }

  // ---- bridges (D1 timber footbridges) — both decks in ONE timber draw, all fittings in
  // one flat-colour draw, both abutment sills folded into the shared rock bucket.
  for (const b of BRIDGES) buildBridge(k, mats, b);

  // ---- Eastvale road blockade: felled logs + brush + a warning board
  const bx = LANDMARKS.eastBlockade.x, bz = LANDMARKS.eastBlockade.z;
  const by = ctx.y(bx, bz);
  for (let i = 0; i < 7; i++) {
    const ang = -0.5 + (i % 3) * 0.42;
    const len = 6 + (i % 4) * 1.6;
    const yy = by + 0.45 + Math.floor(i / 3) * 0.85;
    k.cylT(mats.atlas, 'bark', 0.42, 0.5, len, 8, { p: [bx + (i - 3) * 0.7, yy, bz + (i % 2) * 0.9], r: [Math.PI / 2, 0, ang] }, 2.4, 1 - i * 0.03);
    if (i % 2 === 0) k.cylT(mats.atlas, 'bark', 0.1, 0.12, 1.1, 5, { p: [bx + (i - 3) * 0.7 + 0.5, yy + 0.4, bz + (i % 2) * 0.9], r: [0.6, 0, 1.2] }, 1.4, 1.1);
  }
  for (let i = 0; i < 10; i++) {   // 10 loose quads before → one merged card mesh now
    k.add(twoSided(new THREE.PlaneGeometry(2.4, 2.0)), mats.bush,
      { p: [bx - 4 + Math.random() * 8, by + 1.1 + Math.random(), bz - 2 + Math.random() * 4], r: [0, Math.random() * 3.14, 0] });
  }
  for (const s of [-1, 1]) {
    k.cylT(mats.plankDark, 'bark', 0.14, 0.16, 2.2, 6, { p: [bx + s * 3.4, by + 1.1, bz + 2.2] }, 1.2, 1);
  }
  k.box(mats.sign(['EASTVALE', 'ROAD CLOSED'], false), 3.0, 1.3, 0.12, { p: [bx, by + 1.9, bz + 2.25] });

  // ---- gentle ford stones where the farm road dips (visual only)
  for (let i = 0; i < 9; i++) {
    const z = 74 + i * 1.6;
    const x = 22 + Math.sin(i) * 2.4;
    k.sphereT(mats.atlas, 'rock', 0.5 + Math.random() * 0.4, { p: [x, waterY(x, z) - 0.15, z], s: [1.2, 0.42, 1.2] }, 7, 4, 2.0, 1.05);
  }

  // Built LAST: `Kit.build` returns a Group, and World.ts scans the river group's DIRECT
  // children for the foam material — the plunge sheet above has to stay the last of them.
  g.add(k.build('riverDressing'));

  return { group: g, waterTex: mats.water.map ?? mats.atlasTex, foamTex: mats.foam.map ?? mats.atlasTex };
}

/**
 * D1 (DESIGN_DECISIONS): WOOD arched footbridge — timber trio planks, rise:span ≈ 1:6,
 * deck sits road+0.4 m, capped posts 0.95 m tall, twin rails at 0.75 m. Built as arc
 * segments so the hump reads from the road approach, stringers and rails follow the arc.
 * Queues into the caller's Kit, so the two bridges share their merged meshes.
 */
function buildBridge(k: Kit, mats: Mats, b: { x: number; z: number; yaw: number; span: number; width: number }): void {
  const { x, z, yaw, span, width } = b;
  const rise = span / 6;                                   // 2 m over a 12 m span
  const c = Math.cos(yaw), s2 = Math.sin(yaw);
  const along: [number, number] = [s2, c];                 // travel direction across the river
  const endY = deckEndY(b);                               // deck = road + 0.4, clears flood
  const arcY = (t: number) => endY + rise * (1 - Math.pow(2 * t - 1, 2) * 1.0); // t 0..1 across span
  const SEG = 7;
  const yawOf = (t0: number, t1: number) => Math.atan2(arcY(t1) - arcY(t0), span * (t1 - t0));
  // flat-colour timber tones: the mean of the two plank textures these fittings used to
  // carry. At 19 cm posts / 12×14 cm rails a whole 128² plank sheet is smeared over one
  // face anyway, so the average tone is what actually reads at gameplay distance.
  const plank = plankTone(PAL.woodOak, PAL.woodDark);
  const dark = plankTone(PAL.woodDark, 0x33210c);
  // the stringers carried tint 0.92 on top of plankDark — folded into the colour instead
  const darkStr: [number, number, number] = [dark[0] * 0.92, dark[1] * 0.92, dark[2] * 0.92];
  // deck: plank segments tangent-following the arc — the one surface that keeps its texture
  for (let i = 0; i < SEG; i++) {
    const t0 = i / SEG, t1 = (i + 1) / SEG, tm = (t0 + t1) / 2;
    const segLen = span / SEG + 0.12;
    const px = x + along[0] * (span * (tm - 0.5)), pz = z + along[1] * (span * (tm - 0.5));
    const seg = new THREE.BoxGeometry(width, 0.34, segLen);
    seg.rotateX(-yawOf(t0, t1));                    // pitch in span-local space, then yaw
    k.add(seg, mats.bridge, { p: [px, (arcY(t0) + arcY(t1)) / 2 - 0.17, pz], r: [0, yaw, 0] }, 1);
  }
  // stringers under the deck (two timber spines following the arc)
  for (const t of [-1, 1]) {
    for (let i = 0; i < SEG; i++) {
      const t0 = i / SEG, t1 = (i + 1) / SEG, tm = (t0 + t1) / 2;
      const px = x + along[0] * (span * (tm - 0.5)) + c * t * (width / 2 - 0.45);
      const pz = z + along[1] * (span * (tm - 0.5)) - s2 * t * (width / 2 - 0.45);
      k.box(flatWhite(), 0.3, 0.32, span / SEG + 0.15, { p: [px, (arcY(t0) + arcY(t1)) / 2 - 0.42, pz], r: [0, yaw, 0] }, 0, darkStr);
    }
  }
  // dry-stone abutment sills at each bank (only the footings are masonry)
  for (const t of [-1, 1]) {
    const ax = x + along[0] * t * (span / 2 - 0.3), az = z + along[1] * t * (span / 2 - 0.3);
    k.boxT(mats.atlas, 'rock', width + 1.6, 1.3, 2.4, { p: [ax, endY - 1.05, az], r: [0, yaw, 0] }, 2.0, 0.94);
  }
  // rails: capped posts 0.95 m + twin rails 0.75 m, following the arc in segments
  for (const t of [-1, 1]) {
    const px = x + c * t * (width / 2 - 0.22), pz = z - s2 * t * (width / 2 - 0.22);
    for (let i = -2; i <= 2; i++) {
      const tm = (i + 2) / 4;
      const qxp = px + along[0] * (span * (tm - 0.5)), qzp = pz + along[1] * (span * (tm - 0.5));
      const qy = arcY(tm);
      k.box(flatWhite(), 0.19, 0.95, 0.19, { p: [qxp, qy + 0.56, qzp], r: [0, yaw, 0] }, 0, plank);
      k.box(flatWhite(), 0.3, 0.09, 0.3, { p: [qxp, qy + 1.07, qzp], r: [0, yaw, 0.2] }, 0, dark); // capping
    }
    for (const h of [0.75, 0.48]) { // twin rails as three arc-following planks per side
      for (const [t0, t1] of [[0, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1]] as const) {
        const tm = (t0 + t1) / 2;
        const rx = px + along[0] * (span * (tm - 0.5)), rz = pz + along[1] * (span * (tm - 0.5));
        const rail = geoBox(0.12, 0.14, span / 3 + 0.25);
        rail.rotateX(-yawOf(t0, t1));
        k.add(rail, flatWhite(), { p: [rx, (arcY(t0) + arcY(t1)) / 2 + h, rz], r: [0, yaw, 0] }, plank);
      }
    }
  }
}

/** Dark, still pool water — D3 deep ladder colour, not blue. */
export function pondMaterial(): THREE.MeshLambertMaterial {
  return lam('pond', { color: 0x455a55, transparent: true, opacity: 0.8, depthWrite: false });
}

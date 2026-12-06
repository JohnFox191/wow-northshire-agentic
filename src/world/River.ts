/**
 * Northshire River — water ribbon along RIVER_PATH, the falls at its source, foam, mist,
 * the two WOOD arched footbridges (D1) the roads use to cross, and the felled-log blockade
 * that closes the Eastvale road (lore §2: the valley has one way in and one way out).
 */
import * as THREE from 'three';
import { RIVER_PATH, WATERFALL, LANDMARKS, ABBEY } from '../data/layout';
import { Kit, geoSphere, lam, uni, twoSided, wavePlane, crossCard } from './Kit';
import { boulderTexture, fallsVeilTexture, foamChurnTexture, foamTexture, puffTexture } from './ProceduralTextures';
import type { Mats } from './Mats';
import type { Ctx } from './Ctx';
import { riverHalf, groundHeight, FALLS, gorgeChannelX } from './Terrain';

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

/** Scale a plane's UVs to metre-based texture repeats (stops 0..1 foam stretching to giant blobs). */
function uvScaled(g: THREE.BufferGeometry, su: number, sv: number): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return g;
}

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

export function buildRiver(ctx: Ctx, mats: Mats): { group: THREE.Group; waterTex: THREE.Texture; foamTex: THREE.Texture; veilTex: THREE.Texture } {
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
    fuvs.push(0, vAcc / 2, (2 * hw * fx) / 2, vAcc / 2);   // metre-tiled (was u 0..1 stretched across the whole width)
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

  // ---- waterfall at the source (D4 / V1-05): real gorge — a ~7 m granite lip carved by
  // Terrain.gorgeCut, rounded wall spurs, a granite collar, layered white-blue rushing-water
  // ribbons over the face (WATERFALL QA3: streak sheets on independent parallax scrolls + spray
  // + crest aeration — never a flat strip), a thin trickle on the right flank, a churning foam
  // plunge ring with splash puffs, and thin mist (α ≤ 0.15). The plunge pool below runs DEAD
  // CALM — that calmness is the Classic look.
  const wf = WATERFALL;
  const chx = gorgeChannelX(FALLS.z);
  const poolY = waterY(wf.x, FALLS.poolCz);
  const crestY = waterY(chx, FALLS.z - FALLS.slide - 1);   // upstream surface on the plateau
  const hw = riverHalf(wf.z);
  const dropY = crestY - poolY;

  // bright warm granite — the same boulder idiom as the field rocks, sunlit tan-grey
  const GRAN = boulderTexture(11);
  const mixc = (hex: number, t: number): number => {
    const r = Math.min(255, Math.round(((hex >> 16) & 255) * t));
    const g = Math.min(255, Math.round(((hex >> 8) & 255) * t));
    const b = Math.min(255, Math.round((hex & 255) * t));
    return (r << 16) | (g << 8) | b;
  };
  const graniteOf = (tint: number): THREE.MeshLambertMaterial =>
    lam('gorgeGranite' + tint, { map: GRAN, flat: true, color: mixc(0xbfb09a, tint), emissive: 0x2e3133 });
  const boulder = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, tint = 1): THREE.Mesh => {
    const m = new THREE.Mesh(geoSphere(r, 9, 6), graniteOf(tint));
    m.position.set(x, y, z);
    m.scale.set(sx * (0.9 + ((x * 31 + z * 17) % 1 + 1) % 1 * 0.24), sy, sz);
    m.rotation.y = (x * 7 + z * 13) % 6.28;
    // W1 (grounding audit): every gorge boulder is SEATED, never perched. The authored heights
    // above are written against the water levels (crestY / poolY), but the gorge is carved steep,
    // so a mass placed "3.4 under the crest" can end up metres clear of the slope it stands on —
    // the round-3 sweep measured the flank rocks hanging 7-9 m over the gorge floor. geoSphere is
    // symmetric in y, so the contact point is y - r*sy: lower anything whose underside is above the
    // surface it should be resting on, and bury it 0.25 m so it reads as settled rock, not a ball.
    const halfY = r * sy;
    const gy = ctx.hf.at(x, z);
    if (m.position.y - halfY > gy - 0.25) m.position.y = gy - 0.25 + halfY;
    return m;
  };
  const falls = new THREE.Group();
  falls.name = 'waterfall';
  // bulging lip/shoulder across the channel (water spills over its crown)
  for (let i = -2; i <= 2; i++) {
    falls.add(boulder(2.1 + (2 - Math.abs(i)) * 0.55, chx + i * (hw * 0.55), crestY - 1.35, FALLS.z - 2.4, 1.15, 0.62, 1.1, 0.94 + (i % 2) * 0.06));
  }
  // the two HUGE rounded walls flanking the notch (NOTES §2 setting)
  for (const s of [-1, 1]) {
    falls.add(boulder(6.8, chx + s * (hw + 4.6), crestY - 3.4, FALLS.z - 2.0, 1.0, 0.9, 1.35, s < 0 ? 1 : 0.92));
    falls.add(boulder(3.1, chx + s * (hw + 2.4), crestY - 4.8, FALLS.z + 0.8, 1.1, 0.7, 1.1, 0.96));
    // fat rounded masses at the pool edge — right side is the stacked cluster
    falls.add(boulder(s < 0 ? 2.3 : 1.7, chx + s * (hw + 2.9), poolY - 0.2, FALLS.poolCz - 2.6, 1, 0.72, 1, 0.9));
  }
  const stack = [[1.7, 0.35, -1.4], [1.35, 1.35, -0.6], [1.0, 2.2, 0.15]] as const;
  for (const [r, dy, dz] of stack) falls.add(boulder(r, chx + hw + 3.3, poolY + dy, FALLS.poolCz + dz, 1, 0.85, 1, 0.97));
  // two boulders closing the LEFT of the pool + a cushion at the impact (reads through the veil)
  falls.add(boulder(2.4, chx - hw - 3.6, poolY - 0.3, FALLS.poolCz + 1.4, 1.1, 0.75, 1.2, 0.88));
  falls.add(boulder(1.6, chx - hw - 1.4, poolY - 0.4, FALLS.poolCz + 4.2, 1, 0.68, 1, 0.93));
  falls.add(boulder(1.5, chx - hw * 0.35, poolY - 0.9, FALLS.z + 2.4, 1.2, 0.6, 1.1, 0.85));
  g.add(falls);

  // ---- layered waterfall (WATERFALL QA3): white-blue streak ribbons on independently scrolling
  // texture clones (parallax), a wider low-alpha spray behind them, an aerated crest band, a
  // churning plunge ring and crossed splash puffs at the impact — +4 quads over the old 3-veil
  // build. The plunge pool below stays DEAD CALM: that calmness is the Classic look.
  const veilTex = fallsVeilTexture(0);
  const veilB = fallsVeilTexture(1);           // second streak pattern so layers parallax
  const veilScroll: { tex: THREE.Texture; spd: number; ring?: number }[] = [];
  const scrollClone = (t: THREE.Texture, spd: number, ring = 0): THREE.Texture => {
    const cl = t.clone();
    cl.needsUpdate = true;
    veilScroll.push(ring ? { tex: cl, spd, ring } : { tex: cl, spd });
    return cl;
  };
  const veil = uni('fallsVeil', { map: veilTex, color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  const veilLayer = (key: string, map: THREE.Texture, op: number, col = 0xffffff): THREE.MeshBasicMaterial =>
    uni(key, { map, color: col, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide });
  const ribbon = (w: number, h: number, x: number, y: number, z: number, tilt: number, spd: number, mat: THREE.Material): THREE.Mesh => {
    const rib = new THREE.Mesh(wavePlane(w, h, 5, 4), mat);
    rib.position.set(x, y, z);
    rib.rotation.x = tilt;
    rib.renderOrder = 2;
    ctx.registerBanner(rib, 0.05, spd); // gentle wobble, same rig as banners
    return rib;
  };
  const vh = dropY + 2.6;                       // reach from above the crest into the pool
  const vcy = (crestY + 0.9 + poolY - 0.5) / 2; // face centre
  // wide low-alpha spray layer behind the sheets (depth cue, scrolls slowest)
  const sprayMat = veilLayer('fallsSpray', scrollClone(veilB, 0.55), 0.3, 0xd8ecf8);
  const spray = new THREE.Mesh(wavePlane(hw * 2.25, vh + 1.8, 5, 3), sprayMat);
  spray.position.set(chx + 0.2, vcy + 0.2, FALLS.z - 0.45);
  spray.rotation.x = 0.12;
  spray.renderOrder = 1;
  g.add(spray);
  g.add(ribbon(hw * 1.18, vh, chx - hw * 0.5, vcy, FALLS.z + 0.15, 0.1, 2.1, veil));
  g.add(ribbon(hw * 1.55, vh + 0.5, chx + hw * 0.16, vcy - 0.12, FALLS.z + 0.34, 0.11, 2.6,
    veilLayer('fallsVeilB', scrollClone(veilTex, 1.5), 0.66)));
  g.add(ribbon(hw * 1.0, vh - 0.5, chx + hw * 0.72, vcy + 0.25, FALLS.z + 0.05, 0.09, 1.7,
    veilLayer('fallsVeilC', scrollClone(veilB, 0.8), 0.7)));
  // the rounded-lip slide: water gathered on the plateau spills over the collar crown
  const slideMat = veilLayer('fallsSlide', scrollClone(veilTex, 1.05), 0.8);
  const slide = new THREE.Mesh(wavePlane(hw * 1.9, FALLS.slide + 2.2, 5, 3), slideMat);
  slide.position.set(chx, crestY - 0.28, FALLS.z - FALLS.slide * 0.52);
  slide.rotation.x = Math.PI / 2 - 0.5;         // near-horizontal, tilting down to the lip
  slide.renderOrder = 2;
  g.add(slide);
  // aerated crest band: the white waterline where the river goes over the lip (churns on alpha)
  const crestMat = veilLayer('fallsCrest', scrollClone(mats.foam.map ?? foamTexture(), 1.3), 0.85, 0xf2fbff);
  const crest = new THREE.Mesh(uvScaled(new THREE.PlaneGeometry(hw * 1.5, 1.9), hw * 1.5 / 2.1, 1.9 / 2.1), crestMat);
  crest.position.set(chx, crestY + 0.5, FALLS.z - FALLS.slide * 0.85);
  crest.rotation.x = Math.PI / 2 - 0.62;
  crest.renderOrder = 2;
  ctx.registerFlicker(crestMat, 0.85, 0.3, 4.6);
  g.add(crest);
  // thin secondary trickle cascade on the right flank (visible in northshire_river_falls.jpg)
  const trickle = veilLayer('fallsTrickle', scrollClone(veilB, 1.3), 0.55, 0xbcdcef);
  const tri = new THREE.Mesh(wavePlane(hw * 0.5, dropY * 0.72, 3, 3), trickle);
  tri.position.set(chx + hw * 1.34, poolY + dropY * 0.46, FALLS.z + 0.6);
  tri.renderOrder = 2;
  g.add(tri);

  // ---- impact foam: churning plunge ring (own churn texture, swirls + alpha pulse), an angled
  // sheet foot and a downstream fade (mats.foam: hidden far from the falls by World).
  const sheetFoam = new THREE.Mesh(uvScaled(new THREE.PlaneGeometry(hw * 2.3, 3.2), hw * 2.3 / 2.2, 3.2 / 2.2), mats.foam);
  sheetFoam.position.set(chx, poolY + 1.5, FALLS.z + 1.15);
  sheetFoam.rotation.x = 0.55;
  g.add(sheetFoam);
  const plungeMat = uni('fallsPlunge', { map: scrollClone(foamChurnTexture(), 1.25, 0.08), color: 0xeaf6ff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const plunge = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.6, 3.6), plungeMat);
  plunge.rotation.x = -Math.PI / 2;
  plunge.position.set(chx, poolY + 0.14, FALLS.z + 2.0);
  ctx.registerFlicker(plungeMat, 0.85, 0.28, 3.2);
  g.add(plunge);
  const fadeFoam = new THREE.Mesh(uvScaled(new THREE.PlaneGeometry(hw * 1.8, 3.6), hw * 1.8 / 2.2, 3.6 / 2.2), mats.foam);
  fadeFoam.rotation.x = -Math.PI / 2;
  fadeFoam.position.set(chx + 0.6, poolY + 0.13, FALLS.poolCz + 2.6);
  fadeFoam.renderOrder = 2;
  g.add(fadeFoam);
  // splash puffs at the plunge: crossed aerated cards, alpha-pulsed (+1 draw)
  const splashMat = uni('fallsSplash', { map: puffTexture(1.6, 21), color: 0xe8f6ff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  const splash = new THREE.Mesh(crossCard(5.6, 4.6), splashMat);
  splash.position.set(chx, poolY + 0.05, FALLS.z + 1.9);
  ctx.registerFlicker(splashMat, 0.5, 0.55, 5.2);
  g.add(splash);
  const mist: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7 + i * 2.5, 6 + i * 2), mats.mist);
    m.position.set(chx + (i - 1.5) * 2.2, poolY + 1.6 + i * 0.7, FALLS.z + 2.6 + i * 0.5);
    mist.push(m);
    g.add(m);
  }
  // mist always faces the camera roughly: keep them upright billboards
  ctx.registerFlicker(mats.mist, 0.14, 0.6, 1.7);  // the mist breathes
  ctx.registerFlicker(mats.foam, 0.9, 0.22, 3.4);  // impact foam churns (it is only visible near the falls)

  // ---- reeds + bank rocks along the water
  const rk = new Kit();
  for (let i = 0; i < 150; i++) {
    const t = 0.06 + (i / 150) * 0.92;
    const s = sampleRiver(t);
    const side = i % 2 === 0 ? 1 : -1;
    const off = (riverHalf(s.z) + 0.4 + Math.random() * 2.2) * side;
    const x = s.x + s.nx * off, z = s.z + s.nz * off;
    if (Math.abs(x) > 170 || Math.abs(z) > 170) continue;
    // W1: same source of truth the collision/visual terrain uses (hf.at), not the analytic
    // groundHeight - the carved banks are exactly where the two disagree, and reeds planted on the
    // pre-carve number hung over the trench they were meant to grow out of.
    const y = ctx.hf.at(x, z);
    if (y > waterY(s.x, s.z) + 1.2) continue;
    rk.quad(mats.reed, 1.5 + Math.random(), 1.5 + Math.random() * 1.2, { p: [x, y + 0.8, z], r: [0, Math.random() * 3.14, 0] });
    if (i % 6 === 0) rk.sphereT(mats.atlas, 'rock', 0.45 + Math.random() * 0.6, { p: [x - s.nx * side, y - 0.1, z - s.nz * side], s: [1, 0.7, 1] }, 6, 4, 2, 0.9);
  }
  g.add(rk.build('bankDressing'));

  // ---- bridges (D1 timber footbridges)
  for (const b of BRIDGES) g.add(buildBridge(mats, b));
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
    // W1 (grounding audit): the brush used to be hung off the blockade's own centre height, so on
    // the sloping bank each card inherited the wrong ground and the ones downhill floated up to
    // 2.4 m clear of the earth (the sweep caught all of them). Sample the ground under each card
    // and bury its base 0.15 m - a plane is centred on its origin, so the base is y - h/2.
    const px = bx - 4 + Math.random() * 8, pz = bz - 2 + Math.random() * 4;
    q.position.set(px, ctx.hf.at(px, pz) + 1.0 - 0.15, pz);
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

  // the falls' layered sheets scroll at their own rates — the clone list rides on veilTex so
  // World.update's river block (the ONLY water animation loop) can drive them all.
  veilTex.userData.scroll = veilScroll;
  return { group: g, waterTex: mats.water.map ?? mats.atlasTex, foamTex: mats.foam.map ?? mats.atlasTex, veilTex };
}

/**
 * D1 (DESIGN_DECISIONS): WOOD arched footbridge — timber trio planks, rise:span ≈ 1:6,
 * deck sits road+0.4 m, capped posts 0.95 m tall, twin rails at 0.75 m. Built as arc
 * segments so the hump reads from the road approach, stringers and rails follow the arc.
 */
function buildBridge(mats: Mats, b: { x: number; z: number; yaw: number; span: number; width: number }): THREE.Group {
  const { x, z, yaw, span, width } = b;
  const g = new THREE.Group();
  const k = new Kit();
  const rise = span / 6;                                   // 2 m over a 12 m span
  const c = Math.cos(yaw), s2 = Math.sin(yaw);
  const along: [number, number] = [s2, c];                 // travel direction across the river
  const endY = deckEndY(b);                               // deck = road + 0.4, clears flood
  const arcY = (t: number) => endY + rise * (1 - Math.pow(2 * t - 1, 2) * 1.0); // t 0..1 across span
  const SEG = 7;
  const yawOf = (t0: number, t1: number) => Math.atan2(arcY(t1) - arcY(t0), span * (t1 - t0));
  // deck: plank segments tangent-following the arc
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
      k.box(mats.plankDark, 0.3, 0.32, span / SEG + 0.15, { p: [px, (arcY(t0) + arcY(t1)) / 2 - 0.42, pz], r: [0, yaw, 0] }, 1.4, 0.92);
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
      k.box(mats.plank, 0.19, 0.95, 0.19, { p: [qxp, qy + 0.56, qzp], r: [0, yaw, 0] }, 1.2, 1);
      k.box(mats.plankDark, 0.3, 0.09, 0.3, { p: [qxp, qy + 1.07, qzp], r: [0, yaw, 0.2] }, 1, 1); // capping
    }
    for (const h of [0.75, 0.48]) { // twin rails as three arc-following planks per side
      for (const [t0, t1] of [[0, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 1]] as const) {
        const tm = (t0 + t1) / 2;
        const rx = px + along[0] * (span * (tm - 0.5)), rz = pz + along[1] * (span * (tm - 0.5));
        const rail = new THREE.BoxGeometry(0.12, 0.14, span / 3 + 0.25);
        rail.rotateX(-yawOf(t0, t1));
        k.add(rail, mats.plank, { p: [rx, (arcY(t0) + arcY(t1)) / 2 + h, rz], r: [0, yaw, 0] }, 1);
      }
    }
  }
  g.add(k.build('bridge'));
  return g;
}

/** Dark, still pool water — D3 deep ladder colour, not blue. */
export function pondMaterial(): THREE.MeshLambertMaterial {
  return lam('pond', { color: 0x455a55, transparent: true, opacity: 0.8, depthWrite: false });
}

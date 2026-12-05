/**
 * Kit — shared materials + a merge-everything geometry builder.
 *
 * Two hard performance rules live here:
 *  1. Only MeshLambertMaterial / MeshBasicMaterial. On a software rasteriser (SwiftShader)
 *     the BRDF cost dominates, and for a matte stylised Elwynn the GGX terms buy nothing.
 *  2. Kit.build() merges every part that shares a material into ONE mesh, so the whole
 *     abbey is ~8 draw calls instead of ~200. Draw-call budget is the real constraint.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tileUV, tileTexture, type AtlasTile } from './ProceduralTextures';

export type MatKind = 'lambert' | 'basic';
const cache = new Map<string, THREE.Material>();

export interface MatOpts {
  color?: number;
  map?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  alphaTest?: number;
  emissive?: number;
  flat?: boolean;
  depthWrite?: boolean;
  blending?: THREE.Blending;
  fog?: boolean;
  vertexColors?: boolean;
  polygonOffset?: boolean;
}

/** Registry-backed Lambert material (keyed; same key returns the same instance). */
export function lam(key: string, o: MatOpts = {}): THREE.MeshLambertMaterial {
  const ex = cache.get(key);
  if (ex) return ex as THREE.MeshLambertMaterial;
  const m = new THREE.MeshLambertMaterial({
    color: o.color ?? 0xffffff,
    map: o.map ?? null,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide,
    alphaTest: o.alphaTest ?? 0,
    flatShading: o.flat ?? false,
    depthWrite: o.depthWrite ?? true,
    vertexColors: o.vertexColors ?? false,
    polygonOffset: o.polygonOffset ?? false,
    fog: o.fog ?? true,
  });
  if (o.emissive !== undefined) m.emissive = new THREE.Color(o.emissive);
  cache.set(key, m);
  return m;
}

/** Unlit material for glazing, glow, sky, banners-in-shadow, water foam. */
export function uni(key: string, o: MatOpts = {}): THREE.MeshBasicMaterial {
  const ex = cache.get(key);
  if (ex) return ex as THREE.MeshBasicMaterial;
  const m = new THREE.MeshBasicMaterial({
    color: o.color ?? 0xffffff,
    map: o.map ?? null,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide,
    alphaTest: o.alphaTest ?? 0,
    depthWrite: o.depthWrite ?? true,
    blending: o.blending ?? THREE.NormalBlending,
    vertexColors: o.vertexColors ?? false,
    fog: o.fog ?? true,
  });
  cache.set(key, m);
  return m;
}

// ---------------------------------------------------------------- geometry helpers

/** Box with per-face UVs scaled so one texture tile covers `mpt` metres (no shader hacks). */
export function geoBox(w: number, h: number, d: number, mpt = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (mpt > 0) {
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    // face order: +X (d,h) -X (d,h) +Y (w,d) -Y (w,d) +Z (w,h) -Z (w,h)
    const ext: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) {
      const [su, sv] = ext[f];
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        uv.setXY(i, uv.getX(i) * su / mpt, uv.getY(i) * sv / mpt);
      }
    }
    uv.needsUpdate = true;
  }
  return g.toNonIndexed();
}

export function geoQuad(w: number, h: number, mpt = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  if (mpt > 0) {
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / mpt, uv.getY(i) * h / mpt);
    uv.needsUpdate = true;
  }
  return g.toNonIndexed();
}

export function geoCyl(rt: number, rb: number, h: number, seg = 8, mpt = 0, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  if (mpt > 0) {
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const circ = 2 * Math.PI * ((rt + rb) / 2);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ / mpt, uv.getY(i) * h / mpt);
    uv.needsUpdate = true;
  }
  return g.toNonIndexed();
}

export function geoCone(r: number, h: number, seg = 8): THREE.BufferGeometry {
  return new THREE.ConeGeometry(r, h, seg).toNonIndexed();
}

export function geoSphere(r: number, ws = 8, hs = 6): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, ws, hs).toNonIndexed();
}

/** Triangular prism: gable roof / gable wall. Ridge runs along Z, base w × d, height h. */
export function geoGable(w: number, h: number, d: number, mpt = 0): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2;
  const su = mpt > 0 ? 1 / mpt : 1;
  const slope = Math.hypot(hw, h) * su;
  const W = w * su, H = h * su, D = d * su;
  const v: number[] = [];
  const t: number[] = [];
  const tri = (a: number[], b: number[], c: number[], ua: number[], ub: number[], uc: number[]) => {
    v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    t.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };
  const P = (x: number, y: number, z: number) => [x, y, z];
  // west slope
  tri(P(-hw, 0, -hd), P(-hw, 0, hd), P(0, h, hd), [0, 0], [slope, 0], [slope, D]);
  tri(P(-hw, 0, -hd), P(0, h, hd), P(0, h, -hd), [0, 0], [slope, D], [slope, 0]);
  // east slope
  tri(P(hw, 0, hd), P(hw, 0, -hd), P(0, h, -hd), [0, 0], [slope, 0], [slope, D]);
  tri(P(hw, 0, hd), P(0, h, -hd), P(0, h, hd), [0, 0], [slope, D], [slope, 0]);
  // gable ends
  tri(P(-hw, 0, hd), P(hw, 0, hd), P(0, h, hd), [0, 0], [W, 0], [W / 2, H]);
  tri(P(hw, 0, -hd), P(-hw, 0, -hd), P(0, h, -hd), [0, 0], [W, 0], [W / 2, H]);
  // underside
  tri(P(-hw, 0, hd), P(-hw, 0, -hd), P(hw, 0, -hd), [0, 0], [0, D], [W, D]);
  tri(P(-hw, 0, hd), P(hw, 0, -hd), P(hw, 0, hd), [0, 0], [W, D], [W, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.computeVertexNormals();
  return g;
}

/** Wrap metre-scaled UVs into one atlas tile's sub-rect (seam-safe: fract first). */
/**
 * Material for an atlas tile. Architecture deliberately does NOT share the atlas: a tile
 * repeated many times across a wall samples a high mip level, and atlas neighbours bleed
 * together into camouflage. One small dedicated RepeatWrapping texture per surface fixes
 * it and costs nothing (Lambert + a 128² texture).
 */
const tileMatCache = new Map<string, THREE.MeshLambertMaterial>();
export function tileMat(tile: AtlasTile, colour: number = 0xffffff): THREE.MeshLambertMaterial {
  const key = tile + ':' + colour;
  const hit = tileMatCache.get(key);
  if (hit) return hit;
  const m = lam('tile_' + key, { map: tileTexture(tile), color: colour });
  tileMatCache.set(key, m);
  return m;
}

export function retile(g: THREE.BufferGeometry, tile: AtlasTile): THREE.BufferGeometry {
  const { u0, v0, du, dv } = tileUV(tile);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const fu = uv.getX(i) - Math.floor(uv.getX(i));
    const fv = uv.getY(i) - Math.floor(uv.getY(i));
    uv.setXY(i, u0 + fu * du, v0 + fv * dv);
  }
  uv.needsUpdate = true;
  return g;
}

/** Half-torus arch (stone bridge / portal). Arc in the XY plane, extruded along Z. */
export function geoArch(R: number, tube: number, depth: number, seg = 12, tubular = 8): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, tube, tubular, seg, Math.PI);
  g.rotateZ(0);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  // stretch along Z to give the arch depth
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * (depth / (tube * 2)) );
  g.computeVertexNormals();
  return g.toNonIndexed();
}

// ---------------------------------------------------------------- builder

interface Xf { p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] }

/** one vertex-colour clone per material: shading variation is free, extra draw calls are not */
const vcCache = new Map<string, THREE.Material>();
export function withVC(mat: THREE.Material): THREE.Material {
  const hit = vcCache.get(mat.uuid);
  if (hit) return hit;
  const c = mat.clone() as THREE.Material & { vertexColors?: boolean };
  c.vertexColors = true;
  vcCache.set(mat.uuid, c);
  return c;
}

/**
 * ONE shared vertex-coloured white lambert. Every solid-colour, untextured prop that
 * Kit.flat() folds in merges into a single draw because they all reference this exact
 * material instance. MeshLambert multiplies material.color(white) × vertexColor, so a
 * solid colour set on the vertex `color` attribute shades identically to a per-material
 * `lam({colour})` — the high-tier look is preserved while ~N materials collapse to 1.
 */
let _flatMat: THREE.MeshLambertMaterial | null = null;
export function flatMat(): THREE.MeshLambertMaterial {
  if (_flatMat) return _flatMat;
  _flatMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  _flatMat.name = 'flatVC';
  return _flatMat;
}

export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /**
   * Add a transformed copy of `geo`. `tint` multiplies the material colour; rather than
   * depend on a vertex-colour attribute everywhere, tints are folded into cached material
   * clones quantised to six steps — same look, no black-mesh failure mode.
   */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, xf: Xf = {}, tint: number | readonly [number, number, number] = 1): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g.getAttribute('uv1')) g.deleteAttribute('uv1');
    if (g.getAttribute('color')) g.deleteAttribute('color');
    const n = g.getAttribute('position').count;
    const [tr, tg, tb] = typeof tint === 'number' ? [tint, tint, tint] : tint;
    const carr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { carr[i * 3] = tr; carr[i * 3 + 1] = tg; carr[i * 3 + 2] = tb; }
    g.setAttribute('color', new THREE.BufferAttribute(carr, 3));
    const real = withVC(mat);
    const { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = xf;
    this.q.setFromEuler(this.e.set(r[0], r[1], r[2]));
    this.m.compose(new THREE.Vector3(p[0], p[1], p[2]), this.q, new THREE.Vector3(s[0], s[1], s[2]));
    g.applyMatrix4(this.m);
    let list = this.parts.get(real);
    if (!list) { list = []; this.parts.set(real, list); }
    list.push(g);
  }

  /** Convenience: textured box with metre-based UVs. */
  box(mat: THREE.Material, w: number, h: number, d: number, xf: Xf = {}, mpt = 0, tint?: number | readonly [number, number, number]): void {
    this.add(geoBox(w, h, d, mpt), mat, xf, tint ?? 1);
  }

  /**
   * Tiled-surface variants. The material argument is ignored: the tile name picks the
   * dedicated texture (see tileMat), which is what keeps masonry from sampling grass.
   */
  boxT(_mat: THREE.Material, tile: AtlasTile, w: number, h: number, d: number, xf: Xf = {}, mpt = 1.6, tint?: number | readonly [number, number, number]): void {
    this.add(geoBox(w, h, d, mpt), tileMat(tile), xf, tint ?? 1);
  }
  cylT(_mat: THREE.Material, tile: AtlasTile, rt: number, rb: number, h: number, seg: number, xf: Xf = {}, mpt = 1.6, tint?: number | readonly [number, number, number]): void {
    this.add(geoCyl(rt, rb, h, seg, mpt), tileMat(tile), xf, tint ?? 1);
  }
  quadT(_mat: THREE.Material, tile: AtlasTile, w: number, h: number, xf: Xf = {}, mpt = 1.6, tint?: number | readonly [number, number, number]): void {
    this.add(geoQuad(w, h, mpt), tileMat(tile), xf, tint ?? 1);
  }
  gableT(_mat: THREE.Material, tile: AtlasTile, w: number, h: number, d: number, xf: Xf = {}, mpt = 1.6, tint?: number | readonly [number, number, number]): void {
    this.add(geoGable(w, h, d, mpt), tileMat(tile), xf, tint ?? 1);
  }
  coneT(_mat: THREE.Material, tile: AtlasTile, r: number, h: number, seg: number, xf: Xf = {}, mpt = 1.6, tint?: number | readonly [number, number, number]): void {
    const g = new THREE.ConeGeometry(r, h, seg).toNonIndexed();
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * r) / mpt, uv.getY(i) * h / mpt);
    this.add(g, tileMat(tile), xf, tint ?? 1);
  }
  sphereT(_mat: THREE.Material, tile: AtlasTile, r: number, xf: Xf = {}, ws = 8, hs = 6, mpt = 1.6, tint?: number | readonly [number, number, number]): void {
    const g = new THREE.SphereGeometry(r, ws, hs).toNonIndexed();
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * Math.PI * r) / mpt, uv.getY(i) * (Math.PI * r) / mpt);
    this.add(g, tileMat(tile), xf, tint ?? 1);
  }

  /** plain box in a named tile material (terrace slabs, plaza stone, etc.) */
  boxTile(tile: AtlasTile, w: number, h: number, d: number, xf: Xf = {}, mpt = 1.6, tint: number | readonly [number, number, number] = 1): void {
    this.add(geoBox(w, h, d, mpt), tileMat(tile), xf, tint);
  }

  /**
   * FLAT-COLOUR merge path — the primary draw-call killer. Every untextured,
   * solid-colour primitive routed through here lands in ONE shared vertex-coloured
   * material bucket (`flatMat`), so dozens of bespoke `lam('book'/'gold'/'blood'/…)`
   * fittings collapse to a SINGLE draw call. The colour is baked into the per-vertex
   * `color` attribute and the material base is white, so MeshLambert renders
   * pixel-for-pixel like a solid `lam(colour)` did — the HIGH-tier look is identical.
   * `colour` is a hex sRGB value (same space as the old `lam({color})`).
   */
  flat(geo: THREE.BufferGeometry, colour: number, xf: Xf = {}): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g.getAttribute('uv1')) g.deleteAttribute('uv1');
    if (g.getAttribute('color')) g.deleteAttribute('color');
    const n = g.getAttribute('position').count;
    const c = new THREE.Color(colour);            // sRGB hex → linear working space
    const carr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { carr[i * 3] = c.r; carr[i * 3 + 1] = c.g; carr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(carr, 3));
    const { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = xf;
    this.q.setFromEuler(this.e.set(r[0], r[1], r[2]));
    this.m.compose(new THREE.Vector3(p[0], p[1], p[2]), this.q, new THREE.Vector3(s[0], s[1], s[2]));
    g.applyMatrix4(this.m);
    const mat = flatMat();
    let list = this.parts.get(mat);
    if (!list) { list = []; this.parts.set(mat, list); }
    list.push(g);
  }
  /** convenience: a flat-colour box (metre UVs unused — flat colour has no texture). */
  flatBox(colour: number, w: number, h: number, d: number, xf: Xf = {}): void {
    this.flat(geoBox(w, h, d), colour, xf);
  }

  /** box in an explicit (already tile-textured) material — keeps a whole building on one draw */
  boxTileM(mat: THREE.Material, w: number, h: number, d: number, xf: Xf = {}, mpt = 1.6, tint: number | readonly [number, number, number] = 1): void {
    this.add(geoBox(w, h, d, mpt), mat, xf, tint);
  }

  cyl(mat: THREE.Material, rt: number, rb: number, h: number, seg: number, xf: Xf = {}, mpt = 0, tint?: number | readonly [number, number, number]): void {
    this.add(geoCyl(rt, rb, h, seg, mpt), mat, xf, tint ?? 1);
  }

  quad(mat: THREE.Material, w: number, h: number, xf: Xf = {}, mpt = 0, tint?: number | readonly [number, number, number]): void {
    this.add(geoQuad(w, h, mpt), mat, xf, tint ?? 1);
  }

  /** Total primitives queued (for debug). */
  get count(): number { let n = 0; for (const l of this.parts.values()) n += l.length; return n; }

  /** Merge into one mesh per material; returns a Group to add to the scene. */
  build(name: string, opts: { castShadow?: boolean } = {}): THREE.Group {
    void opts;
    const grp = new THREE.Group();
    grp.name = name;
    let mi = 0;
    for (const [mat, list] of this.parts) {
      const merged = list.length === 1 ? list[0]! : mergeGeometries(list, false);
      if (!merged) continue;
      for (const g of list) if (g !== merged) g.dispose();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${name}_${mi++}`;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      grp.add(mesh);
    }
    this.parts.clear();
    return grp;
  }
}

/** Repetitive-but-cheap ground shadow blob (no shadow maps: a dark radial quad). */
export function contactShadow(parent: THREE.Group, tex: THREE.Texture, x: number, y: number, z: number, r: number, strength = 0.5): THREE.Mesh {
  const mat = uni('shadowBlob', { map: tex, transparent: true, opacity: strength, depthWrite: false, color: 0x1a2418 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.renderOrder = 1;
  parent.add(m);
  return m;
}

/** Wind-wave plane grid (banners, flags): caller animates the vertices in World.update. */
export function wavePlane(w: number, h: number, segsX = 6, segsY = 4): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(w, h, segsX, segsY);
}

/** Cheap deterministic hash in 0..1 for scattering loops. */
export function hash1(i: number): number {
  let n = Math.imul(i + 1, 0x9e3779b1);
  n = n ^ (n >>> 15); n = Math.imul(n, 0x85ebca6b);
  n = n ^ (n >>> 13);
  return (n >>> 0) / 4294967295;
}

/** Two crossed cards (base at y=0) — the workhorse geometry for instanced foliage. */
export function crossCard(w: number, h: number): THREE.BufferGeometry {
  const a = geoQuad(w, h), b = geoQuad(w * 0.94, h * 0.94);
  b.rotateY(Math.PI / 2);
  const pos: number[] = [], uv: number[] = [], norm: number[] = [];
  for (const g of [a, b]) {
    const p = g.getAttribute('position'), u = g.getAttribute('uv'), n = g.getAttribute('normal'), ix = g.getIndex();
    const order = ix ? [0, 1, 2, 2, 3, 0] : Array.from({ length: p.count }, (_, j) => j);
    for (const j of order) {
      pos.push(p.getX(j), p.getY(j) + h / 2, p.getZ(j));
      uv.push(u.getX(j), u.getY(j));
      norm.push(n.getX(j), n.getY(j), n.getZ(j));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return twoSided(out);
}

/**
 * MeshLambertMaterial shades per-vertex, so `side: DoubleSide` cannot save a card: the
 * back face keeps its front-facing normal and goes black. Duplicate every triangle with
 * the opposite winding and a negated normal — both sides then catch the sun.
 */
export function twoSided(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.getAttribute('position');
  const uv = src.getAttribute('uv');
  const n = src.getAttribute('normal');
  const tris = Math.floor(p.count / 3);
  const pos = new Float32Array(tris * 6 * 3);
  const nrm = new Float32Array(tris * 6 * 3);
  const uvs = new Float32Array(tris * 6 * 2);
  const idx = [0, 1, 2, 0, 2, 1];
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 6; k++) {
      const s = t * 3 + idx[k]!;
      const d = (t * 6 + k) * 3;
      pos[d] = p.getX(s); pos[d + 1] = p.getY(s); pos[d + 2] = p.getZ(s);
      const flip = k < 3 ? 1 : -1;
      nrm[d] = n.getX(s) * flip; nrm[d + 1] = n.getY(s) * flip; nrm[d + 2] = n.getZ(s) * flip;
      if (uv) {
        const d2 = (t * 6 + k) * 2;
        uvs[d2] = uv.getX(s); uvs[d2 + 1] = uv.getY(s);
      }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

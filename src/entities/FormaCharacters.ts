/**
 * FormaCharacters — turns the Forma `.glb` character kits into the rig's own house style.
 *
 * The world's characters are merged, VERTEX-COLOURED, flat-shaded `MeshLambertMaterial`
 * batches (see builders/geo.ts): one material per character keeps SwiftShader cheap and lets
 * the hero's death fade touch one material. Forma exports the opposite shape — one node per
 * part, one `MeshStandardMaterial` each — so this module is the adapter:
 *
 *   glb node tree  →  bake every node's world matrix into its triangles
 *                  →  split into TWO buckets by material NAME: `*_glow` (and anything with
 *                     emissive_strength > 1.2) goes to the glow bucket, everything else to the
 *                     body bucket
 *                  →  bake each bucket's material colour into a per-triangle vertex colour
 *                  →  one BufferGeometry per bucket
 *
 * Net effect: a Forma-sculpted pauldron costs ONE draw call and shares the shared vertex-colour
 * Lambert, exactly like the procedural body it bolts onto. Geometry is cached per
 * (url + recolour key), so thirty NPCs wearing the same helmet share one buffer.
 *
 * COLOUR SPACE: Forma writes mat(color) as sRGB triples and converts them to LINEAR
 * baseColorFactor on export (measured: (0.541,0.435,0.302) → 0.254/0.159/0.074), and three
 * reads that straight into `material.color` as working-space linear. GeoMerge writes vertex
 * colours the same way (`Color.setHex(hex, SRGBColorSpace)` = linear). So `material.color`
 * can be copied into the colour attribute as-is and a Forma part matches a procedural part
 * hex for hex — no conversion, and no per-material brightness drift.
 *
 * Nothing here throws or rejects on a missing asset: every entry point resolves to null, so a
 * dropped `.glb` means the procedural body simply stays on.
 */
import * as THREE from 'three';
import { ModelLibrary } from '../models/ModelLibrary';
import { charMaterial } from './builders/geo';

export interface FormaKit {
  /** vertex-coloured, flat-shaded, merged body geometry (may be null if the asset was all-glow) */
  body: THREE.BufferGeometry | null;
  /** emissive parts as a separate geometry, to be drawn unlit (null when the asset has none) */
  glow: THREE.BufferGeometry | null;
  /** local-space bounds of the whole asset (both buckets) in the game's Y-up space */
  box: THREE.Box3;
  /** drawn triangle count of both buckets, for the asset budget log */
  tris: number;
}

export interface KitOpts {
  /** per-material-name colour override, e.g. { militia_crest: 0xc9a13c } — tints ONE material
   *  (hex in sRGB, same convention as the procedural builders) without re-exporting the mesh. */
  recolor?: Record<string, number>;
  /** drop materials whose name matches (exact or prefix with '*') instead of drawing them */
  hide?: string[];
}

/** One unlit material for every Forma glow part in the game (candles, flames, gilt glints). */
let glowMat: THREE.MeshBasicMaterial | null = null;
export function formaGlowMaterial(): THREE.MeshBasicMaterial {
  if (!glowMat) glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, vertexColors: true });
  return glowMat;
}

const _v = new THREE.Vector3();
const _c = new THREE.Color();

interface Bucket { pos: number[]; nor: number[]; col: number[]; tris: number }
const newBucket = (): Bucket => ({ pos: [], nor: [], col: [], tris: 0 });

function bakeBucket(b: Bucket, src: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, xform: THREE.Matrix4, xcol: THREE.Color | null): void {
  const g = src.index ? src.toNonIndexed() : src;
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  if (!p) return;
  _c.copy(mat.color);
  if (xcol) _c.copy(xcol);
  // emissive-only parts still need a body colour when they land in the glow bucket
  const count = p.count;
  for (let i = 0; i < count; i++) {
    _v.fromBufferAttribute(p, i).applyMatrix4(xform);
    b.pos.push(_v.x, _v.y, _v.z);
    if (n) {
      // normals: these assets are authored at uniform scale, so transformNormal is exact
      _v.fromBufferAttribute(n, i).transformDirection(xform);
      b.nor.push(_v.x, _v.y, _v.z);
    } else b.nor.push(0, 1, 0);
    b.col.push(_c.r, _c.g, _c.b);
  }
  b.tris += count / 3;
  if (g !== src) g.dispose();
}

function finish(b: Bucket): THREE.BufferGeometry | null {
  if (b.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.nor), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.col), 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

const isGlow = (m: THREE.MeshStandardMaterial): boolean =>
  /_glow$/.test(m.name || '') || (m.emissiveIntensity ?? 0) > 1.2;

const hiddenBy = (name: string, hide: string[]): boolean => hide.some((h) =>
  h.endsWith('*') ? name.startsWith(h.slice(0, -1)) : name === h);

const kitCache = new Map<string, FormaKit | null>();
const kitPending = new Map<string, Promise<FormaKit | null>>();
const kitMaterials = new Set<THREE.BufferGeometry>();

/**
 * Load + flatten one Forma character asset into vertex-coloured geometry.
 * Cached per (url, recolour/hide signature). Resolves null for a missing or empty asset —
 * never rejects, so callers can treat "asset absent" as the normal fallback path.
 */
export function formaKit(url: string, opts: KitOpts = {}): Promise<FormaKit | null> {
  const key = `${url}|${JSON.stringify(opts.recolor ?? {})}|${(opts.hide ?? []).join(',')}`;
  const hit = kitCache.get(key);
  if (hit !== undefined) return Promise.resolve(hit);
  const pend = kitPending.get(key);
  if (pend) return pend;

  const p = (async () => {
    const template = await ModelLibrary.get(url);
    if (!template) { kitCache.set(key, null); kitPending.delete(key); return null; }
    template.updateMatrixWorld(true);
    const body = newBucket();
    const glow = newBucket();
    const recolor = opts.recolor ?? {};
    const hide = opts.hide ?? [];
    template.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat) return;
      if (hiddenBy(mat.name || '', hide)) return;
      const over = recolor[mat.name || ''];
      const xcol = over === undefined ? null : new THREE.Color().setHex(over, THREE.SRGBColorSpace);
      // A glow material's colour comes from its emissive term, scaled, clamped into [0,1]
      const glowTint: THREE.Color | null = isGlow(mat)
        ? new THREE.Color(Math.min(1, mat.emissive.r * (mat.emissiveIntensity || 1) + mat.color.r * 0.25),
          Math.min(1, mat.emissive.g * (mat.emissiveIntensity || 1) + mat.color.g * 0.25),
          Math.min(1, mat.emissive.b * (mat.emissiveIntensity || 1) + mat.color.b * 0.25))
        : null;
      bakeBucket(isGlow(mat) ? glow : body, mesh.geometry, mat, mesh.matrixWorld, glowTint ?? xcol);
    });
    const kit: FormaKit = {
      body: finish(body),
      glow: finish(glow),
      box: new THREE.Box3(),
      tris: body.tris + glow.tris,
    };
    if (kit.body) kit.body.computeBoundingBox();
    if (kit.glow) kit.glow.computeBoundingBox();
    if (kit.body?.boundingBox) kit.box.union(kit.body.boundingBox);
    if (kit.glow?.boundingBox) kit.box.union(kit.glow.boundingBox);
    kitMaterials.add(kit.body as THREE.BufferGeometry);
    kitMaterials.add(kit.glow as THREE.BufferGeometry);
    kitCache.set(key, kit);
    kitPending.delete(key);
    return kit;
  })();
  kitPending.set(key, p);
  return p;
}

export interface MountOpts extends KitOpts {
  /** local position of the asset's authored datum inside `parent` */
  pos?: [number, number, number];
  /** yaw, radians (0 keeps the asset's authored facing) */
  rotY?: number;
  /** uniform multiplier applied after `fitH` */
  scale?: number;
  /** uniform scale so the asset's authored HEIGHT equals this many metres (0 = no fit) */
  fitH?: number;
  /** pitch/roll applied after yaw — for tilting a spear or a shield off vertical */
  rotX?: number;
  /** with `fitH`: 'origin' (THE DEFAULT) scales about the mount datum and leaves the triangles
   *  exactly where the crafter authored them, which is what every caller here needs — all of them
   *  are joint- or gear-anchored (a hip, a shoulder, a belt line) and the shipped `.glb` datums
   *  are measured in this rig's own decimetres. 'bottom' additionally re-centres the bbox footprint
   *  on the datum, which is what a FLOOR-standing prop wants; only pass it for those. */
  fitMode?: 'origin' | 'bottom';
  /** name for the mounted group (debug/scene-graph legibility) */
  name?: string;
  /** material for the body bucket; defaults to the shared character Lambert */
  material?: THREE.Material;
  /** switched off as soon as this asset's geometry actually lands — the " Forma replaces the
   *  procedural part" path, so a shipped mesh never double-draws with the box it replaces,
   *  and still falls back to the box when the asset is missing. */
  hideOnLoad?: THREE.Object3D;
  /** called once, after the geometry has been added (never for a missing asset), so a caller can
   *  finish a swap that `hideOnLoad` cannot express — e.g. hiding a second, different object. */
  onMount?: (group: THREE.Group) => void;
}

/**
 * Mount a Forma kit under `parent` at the given datum. Returns the group immediately (empty),
 * filled in when the asset resolves, or null only for a hard argument error. The caller never
 * has to await: an absent asset simply leaves the group empty, so the procedural part stays.
 */
export function mountForma(parent: THREE.Object3D, url: string, opts: MountOpts = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = opts.name ?? `forma:${url.replace(/^.*\//, '').replace(/\.glb$/, '')}`;
  const [px, py, pz] = opts.pos ?? [0, 0, 0];
  g.position.set(px, py, pz);
  g.rotation.order = 'YXZ';
  g.rotation.y = opts.rotY ?? 0;
  g.rotation.x = opts.rotX ?? 0;
  parent.add(g);

  void formaKit(url, opts).then((kit) => {
    if (!kit) return;                                   // asset absent: procedural fallback stays
    const h = kit.box.max.y - kit.box.min.y;
    const k = opts.fitH && h > 1e-4
      ? (opts.fitH / h) * (opts.scale ?? 1)
      : (opts.scale ?? 1);
    g.scale.setScalar(k);
    // 'origin' is the default on purpose: see MountOpts.fitMode. A joint-anchored limb part that
    // gets auto-lifted so its bbox min sits on the pivot walks straight up through the torso.
    const bottom = opts.fitMode === 'bottom';
    if (kit.body) {
      const m = new THREE.Mesh(kit.body, opts.material ?? charMaterial());
      m.name = `${g.name}#body`;
      // 'bottom' re-centres the footprint on the mount point so a floor prop's authored datum can
      // be "centre of its base" without the caller knowing the footprint; 'origin' leaves the
      // triangles where the crafter put them, which is what a joint-anchored limb part needs.
      if (bottom && kit.body.boundingBox) {
        const bb = kit.body.boundingBox;
        m.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      }
      g.add(m);
    }
    if (kit.glow) {
      const m = new THREE.Mesh(kit.glow, formaGlowMaterial());
      m.name = `${g.name}#glow`;
      if (bottom && kit.glow.boundingBox) {
        const bb = kit.glow.boundingBox;
        m.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      }
      g.add(m);
    }
    if (opts.hideOnLoad) opts.hideOnLoad.visible = false;
    if (opts.onMount) opts.onMount(g);
  });
  return g;
}

/** Total number of distinct Forma character buffers resident (asset-budget telemetry). */
export function formaCharacterAssetCount(): number {
  let n = 0;
  for (const g of kitMaterials) if (g) n++;
  return n;
}

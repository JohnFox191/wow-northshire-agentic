/**
 * ModelLibrary — runtime loader + clone cache for the shipped Forma `.glb` hero props.
 *
 * Contract (src/models/README.md "Loading rules"):
 *  1. Load once, clone many — one GLTFLoader hit per url; `group.clone(true)` shares the
 *     buffers so N copies cost N draw calls and ~0 extra geometry memory.
 *  5. No shadow flags — the rig has no shadow pass, so every node is forced to
 *     `castShadow/receiveShadow = false` while we still hold the template (clone() copies
 *     those flags, so every instance inherits them for free).
 *
 * The peers are concurrently crafting the 12 `.glb` files into `public/models/`, so a missing
 * file is a SUPPORTED state, not an error: a load failure resolves to `null` and warns at most
 * once per url. This must never reject / throw / gate boot — a prop that simply does not appear
 * is far better than a black screen. Materials are left exactly as Forma exported them
 * (flat-coloured `MeshStandardMaterial`, no image textures); rebinding them to the world's
 * atlas/Lambert set is a later integration step, so `place()` exposes an OPTIONAL `remap` hook
 * (default identity) that callers can pass without this file changing.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Resolve root-relative asset URLs (`/models/...`) against Vite's configured base (`./` for GitHub Pages). */
export function resolveAssetUrl(url: string): string {
  if (!url.startsWith('/')) return url;
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return base.endsWith('/') ? `${base}${url.slice(1)}` : `${base}/${url.slice(1)}`;
}

/** Optional per-instance material rebind; default (absent) leaves Forma materials untouched. */
export type RemapFn = (m: THREE.Material) => THREE.Material;

/**
 * Build a draw-call-merged COPY of a template: every plain visible single-material Mesh is
 * baked into world space, bucketed by material NAME + colour + emissive identity (forma
 * re-exports duplicate entries for one recipe — colour-verified dedupe banks the difference),
 * and merged into one Mesh per bucket. The big
 * packs carry the win (kobold_camp_pack 89 pre-merge draws → 8; defias_camp 29 → 8;
 * mine_lift_frame 24 → 7; L3G full-tier census 373 → 107); the small abbey/farm props were
 * already few-mesh and cost ~1 draw either way — but never more than unmerged. The source
 * template is left untouched (unmerged consumers — node-group filtering per README rule 4 —
 * keep their trees). InstancedMesh / hidden / multi-material meshes are carried across as
 * matrix-baked copies. Any merge failure (attribute mismatch) falls back to a plain deep
 * clone: never worse.
 */
function mergedCopy(base: THREE.Group): THREE.Group {
  const out = new THREE.Group();
  out.name = `${base.name}#merged`;
  base.updateMatrixWorld(true);
  const mergeable = new Set<THREE.Mesh>();
  base.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if ((m as THREE.InstancedMesh).isInstancedMesh || !m.visible || Array.isArray(m.material)) return;
    mergeable.add(m);
  });
  if (mergeable.size < 2) return base.clone(true);
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  for (const mesh of mergeable) {
    const g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld); // bake: the merged root sits at the template origin
    const mat = mesh.material as THREE.MeshStandardMaterial;
    // Bucket key = name + base colour + emissive identity. forma re-exports the same recipe
    // under duplicate material entries (mine_lift_frame ships 13 objects / 7 names) whose
    // baseColorFactor is IDENTICAL — only metallic/roughness drift ±0.15 (invisible under the
    // flat MeshLambert rebind, and these materials are replaced at integration). Keying on the
    // visible parameters banks those draws (full tier 107 → ~96, L4-verify N2) while a true
    // colour/emissive difference always keeps its own bucket.
    const col = mat.color ? `${mat.color.r.toFixed(3)},${mat.color.g.toFixed(3)},${mat.color.b.toFixed(3)}` : 'nc';
    const em = mat.emissive ? `e${mat.emissive.r.toFixed(2)},${mat.emissive.g.toFixed(2)},${mat.emissive.b.toFixed(2)}@${mat.emissiveIntensity ?? 1}` : 'ne';
    const key = `${mat.name || `n${mat.id}`}|${col}|${em}`;
    const b = buckets.get(key) ?? { mat, geos: [] };
    b.geos.push(g);
    buckets.set(key, b);
  }
  const merged: THREE.Mesh[] = [];
  let ok = true;
  for (const b of buckets.values()) {
    let g: THREE.BufferGeometry | null = null;
    try {
      g = mergeGeometries(b.geos, false);
    } catch {
      ok = false;
      break;
    }
    if (!g) {
      ok = false;
      break;
    }
    const m = new THREE.Mesh(g, b.mat);
    m.name = `merged:${b.mat.name ?? ''}`;
    merged.push(m);
  }
  for (const b of buckets.values()) for (const g of b.geos) g.dispose(); // consumed or discarded
  if (!ok || merged.length === 0) return base.clone(true); // graceful: unmerged clone
  for (const m of merged) out.add(m);
  base.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mergeable.has(mesh)) return;
    const c = new THREE.Mesh(mesh.geometry, mesh.material); // shared buffers, world-baked
    c.matrix.copy(mesh.matrixWorld);
    c.matrixAutoUpdate = false;
    c.name = mesh.name;
    out.add(c);
  });
  out.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  return out;
}

class ModelLibraryClass {
  private readonly loader = new GLTFLoader();
  /** url -> in-flight / resolved template promise (null = the load failed). Cached once per url. */
  private readonly cache = new Map<string, Promise<THREE.Group | null>>();
  /** url#merge -> draw-call-merged template copies (derived from the same loads). */
  private readonly mergedCache = new Map<string, Promise<THREE.Group | null>>();
  /** resolved templates, kept so dispose() can free their GPU buffers exactly once. */
  private readonly templates = new Set<THREE.Group>();
  /** urls we have already warned about — the console.warn is once-per-url, never spammy. */
  private readonly warned = new Set<string>();

  /**
   * Resolve the shared, CLONE-SAFE TEMPLATE for a url, or null if the asset is missing/failed.
   * `merge: true` returns the draw-call-merged variant (one Mesh per material) for repeated
   * world dressing; the default template keeps forma's node tree so callers can still filter
   * node groups (README rule 4). Callers that want an instance use `place()` (which clones);
   * a direct caller MUST clone before mutating — the returned Group is shared.
   */
  get(url: string, merge = false): Promise<THREE.Group | null> {
    const cache = merge ? this.mergedCache : this.cache;
    const key = merge ? `${url}#merge` : url;
    let p = cache.get(key);
    if (!p) {
      p = merge ? this.loadMerged(url) : this.load(url);
      cache.set(key, p);
    }
    return p;
  }

  /** Derive (once per url) the merged copy from the resolved base template. Never rejects. */
  private async loadMerged(url: string): Promise<THREE.Group | null> {
    const base = await this.get(url, false);
    if (!base) return null;
    const merged = mergedCopy(base);
    this.templates.add(merged);
    return merged;
  }

  /** One GLTFLoader hit per url; on failure warns once and resolves null (never rejects). */
  private async load(url: string): Promise<THREE.Group | null> {
    try {
      const gltf = await this.loader.loadAsync(resolveAssetUrl(url));
      const template = gltf.scene as THREE.Group;
      // Rule 5 — no shadow pass in the rig. Set on the template once; clone() copies the flags.
      template.traverse((o) => {
        o.castShadow = false;
        o.receiveShadow = false;
      });
      this.templates.add(template);
      return template;
    } catch (err) {
      if (!this.warned.has(url)) {
        this.warned.add(url);
        // eslint-disable-next-line no-console
        console.warn(`[models] could not load ${url} (skipping this prop):`, err);
      }
      return null;
    }
  }

  /**
   * Await the template, clone it, apply the transform (position / rotation.y / uniform scale)
   * and return the instance — or null when the url is missing. Never throws. `remap`, when
   * given, is applied to the CLONE's materials only, so the shared template stays reusable.
   * `opts.merge` places from the draw-call-merged template (world dressing default).
   * Datum: the returned object's origin is the asset footprint centre at ground level; +Y up.
   */
  async place(
    url: string,
    pos: THREE.Vector3,
    rotY: number,
    scale = 1,
    remap?: RemapFn,
    opts?: { merge?: boolean },
  ): Promise<THREE.Object3D | null> {
    const template = await this.get(url, opts?.merge ?? false);
    if (!template) return null;

    const inst = template.clone(true);
    if (remap) {
      inst.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const m = mesh.material;
        if (Array.isArray(m)) mesh.material = m.map((one) => remap(one));
        else mesh.material = remap(m);
      });
    }
    inst.position.copy(pos);
    inst.rotation.y = rotY;
    inst.scale.setScalar(scale);
    return inst;
  }

  /** Free every cached template's geometries + materials once, then drop all state. */
  dispose(): void {
    const seen = new Set<THREE.BufferGeometry | THREE.Material>();
    for (const t of this.templates) {
      t.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry;
        if (g && !seen.has(g)) {
          g.dispose();
          seen.add(g);
        }
        const mats = mesh.material;
        const list = Array.isArray(mats) ? mats : [mats];
        for (const m of list) {
          if (m && !seen.has(m)) {
            m.dispose();
            seen.add(m);
          }
        }
      });
    }
    this.templates.clear();
    this.cache.clear();
    this.mergedCache.clear();
    this.warned.clear();
  }
}

/** Process-wide singleton: one cache, one loader, shared across every prop system. */
export const ModelLibrary = new ModelLibraryClass();

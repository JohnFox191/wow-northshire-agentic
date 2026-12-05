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

/** Optional per-instance material rebind; default (absent) leaves Forma materials untouched. */
export type RemapFn = (m: THREE.Material) => THREE.Material;

class ModelLibraryClass {
  private readonly loader = new GLTFLoader();
  /** url -> in-flight / resolved template promise (null = the load failed). Cached once per url. */
  private readonly cache = new Map<string, Promise<THREE.Group | null>>();
  /** resolved templates, kept so dispose() can free their GPU buffers exactly once. */
  private readonly templates = new Set<THREE.Group>();
  /** urls we have already warned about — the console.warn is once-per-url, never spammy. */
  private readonly warned = new Set<string>();

  /**
   * Resolve the shared, CLONE-SAFE TEMPLATE for a url, or null if the asset is missing/failed.
   * Callers that want an instance use `place()` (which clones); a direct caller MUST clone
   * before mutating — the returned Group is shared with every other consumer of the url.
   */
  get(url: string): Promise<THREE.Group | null> {
    let p = this.cache.get(url);
    if (!p) {
      p = this.load(url);
      this.cache.set(url, p);
    }
    return p;
  }

  /** One GLTFLoader hit per url; on failure warns once and resolves null (never rejects). */
  private async load(url: string): Promise<THREE.Group | null> {
    try {
      const gltf = await this.loader.loadAsync(url);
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
   * Datum: the returned object's origin is the asset footprint centre at ground level; +Y up.
   */
  async place(
    url: string,
    pos: THREE.Vector3,
    rotY: number,
    scale = 1,
    remap?: RemapFn,
  ): Promise<THREE.Object3D | null> {
    const template = await this.get(url);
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
    this.warned.clear();
  }
}

/** Process-wide singleton: one cache, one loader, shared across every prop system. */
export const ModelLibrary = new ModelLibraryClass();

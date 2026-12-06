/**
 * DrawBudget — spatial chunking + distance LOD for the static world dressing.
 *
 * WHY THIS FILE EXISTS
 * The valley's oaks/pines/grass/bushes/rocks were each ONE InstancedMesh spanning the whole
 * 400 × 400 m valley with `frustumCulled = false`. An InstancedMesh's bounding sphere unions
 * every instance, so three.js can never cull it: at the Abbey hero viewpoint the probe
 * measured 1 869 instanced props submitted against 521 actually inside the frustum, i.e.
 * roughly two thirds of the foliage triangles and card fragments were rasterised off-screen.
 * The same trap applies to any merged mesh whose parts are spread across the map (terrain,
 * Kit's merged props): one huge sphere, always "visible", always fully rasterised.
 *
 * WHAT IT DOES
 *  · chunkInstanced() splits one spread-out InstancedMesh into grid-cell InstancedMeshes that
 *    SHARE the source geometry + material (no new shader program, no new upload) and have a
 *    tight per-cell bounding sphere → three.js frustum culling now rejects whole cells.
 *  · chunkMesh() does the same for a merged Mesh by bucketing triangles into cells and
 *    copying every vertex attribute.
 *  · Per-category distance LOD: a leaner `loGeometry` swaps in past a distance (3-card oak
 *    canopy, single-cone pine), and `cullDist` hides cells whose content is too far to read
 *    (grass cards, oak limbs, far rocks) — the pieces a player cannot resolve anyway.
 *  · setLevel() thins counts PER CELL (the old global `.count` thinning only ever emptied the
 *    END of the valley, i.e. one side of the map), which is what the auto-quality governor drives.
 *
 * COST BOOK: chunking trades one draw call for the handful of VISIBLE cells it contains
 * (~0.02 ms of setup each on this rasteriser) to stop paying vertices + card fragments for
 * geometry nobody can see. The numbers are in playtests/round3/perf-abbey-lod/, not here.
 */
import * as THREE from 'three';

/** fraction of the full instance count kept at tier `low` and tier `minimal` */
export type TierFracs = [low: number, min: number];

export interface ChunkOpts {
  /** grid cell edge in metres */
  cell: number;
  /** leaner geometry swapped in past `loDist` (instanced categories only) */
  loGeometry?: THREE.BufferGeometry;
  /** world distance beyond which `loGeometry` replaces the full one (default 70 m) */
  loDist?: number;
  /** world distance beyond which the cell is hidden entirely (default: never) */
  cullDist?: number;
  /** per-tier instance-count fractions (default [1, 1] = never thin) */
  fracs?: TierFracs;
  /** thin by DISTANCE band at tier low/minimal instead of by position in the scatter list
   *  (keeps the player's immediate surroundings intact; see DrawBudget.densityFrac) */
  thinByDistance?: boolean;
}

interface Cell {
  near: THREE.Object3D;
  far: THREE.Object3D | null;
  /** world-space centroid of the cell's content, and a conservative enclosing radius */
  cx: number; cy: number; cz: number; r: number;
  /** full instance count (near and far share transforms, so one number serves both) */
  nFull: number;
  /** cached answer of the ?nodress suppression predicate for this cell's name */
  seamHidden: boolean;
}

interface Category {
  name: string;
  cells: Cell[];
  instanced: boolean;
  loDist: number;
  cullDist: number;
  fracs: TierFracs;
  thinByDistance: boolean;
}

export interface BudgetRow {
  cells: number; shownCells: number; instances: number; shownInstances: number; draws: number; tris: number;
}

export class DrawBudget {
  private cats: Category[] = [];
  private level: 0 | 1 | 2 = 0;
  /** Set by World while the ?nodress A/B seam is live: names it hides STAY hidden whatever
   *  this system's distance LOD decides, so the seam remains a valid measurement lever. */
  suppress: ((name: string) => boolean) | null = null;
  suppressDirty = true;
  /** number of update() calls (diagnostics) */
  ticks = 0;

  /** internal — called by the chunk helpers, not by scene code */
  _add(cat: Category): void { this.cats.push(cat); }

  /**
   * Density by DISTANCE, not by position in the scatter list.
   * The old tier thinning set `mesh.count = k` on one valley-wide InstancedMesh, which keeps
   * the FIRST k instances — i.e. it emptied one END of the map while leaving the bushes next
   * to the player intact. Thinning the far field instead is both the cheaper trade (far cards
   * are the numerous, sub-pixel ones) and the one that never makes the player's own immediate
   * surroundings look stripped. Counts are recomputed every 20 ticks, not every frame, so a
   * walking player cannot make instances flicker.
   */
  private densityFrac(level: 0 | 1 | 2, d: number): number {
    if (level === 0) return 1;
    if (level === 1) return d < 50 ? 1 : d < 110 ? 0.6 : 0.35;
    return d < 50 ? 0.8 : d < 110 ? 0.35 : 0.1;
  }

  /** Apply the auto-quality tier: 0 full, 1 low, 2 minimal. */
  setLevel(level: 0 | 1 | 2): void {
    if (level === this.level) return;
    this.level = level;
    this.recount(true);
  }

  /** Push per-cell instance counts from the current tier + distance bands. */
  private recount(force = false): void {
    const p = this.lastCam;
    for (const c of this.cats) {
      if (!c.instanced) continue;
      const base = this.level === 0 ? 1 : this.level === 1 ? c.fracs[0] : c.fracs[1];
      for (const cell of c.cells) {
        let n = cell.nFull * base;
        if (c.thinByDistance) {
          const dx = p.x - cell.cx, dy = p.y - cell.cy, dz = p.z - cell.cz;
          n *= this.densityFrac(this.level, Math.sqrt(dx * dx + dy * dy + dz * dz) - cell.r);
        }
        n = Math.max(0, Math.round(n));
        if (!force) n -= n % 2;                     // quantised: no flicker across small moves
        (cell.near as THREE.InstancedMesh).count = n;
        if (cell.far) (cell.far as THREE.InstancedMesh).count = n;
      }
    }
  }

  private lastCam = new THREE.Vector3();

  /**
   * Per-frame: pick near / lo / hidden per cell from the camera. A few hundred cheap tests.
   *
   * A cell shows EITHER its full near mesh OR its lean far mesh — never both — and past the
   * category's cull distance NEITHER is drawn, so a cell always pays exactly one draw call
   * worth of CPU submission when it is on screen. (Measured lesson, canopy pose: an earlier
   * version swapped `near` OFF at the lo distance, so every cell kept submitting a draw call
   * forever and 25 extra draws cost 26 ms of SwiftShader CPU — more than the lean mesh saved.
   * On this engine a draw call is ~1 ms of CPU, so the number of cells you chunk into is a
   * real budget: fewer, bigger cells win.)
   */
  update(camera: THREE.Camera): void {
    this.ticks++;
    this.lastCam.copy(camera.position);
    if (this.suppressDirty) {
      for (const c of this.cats) for (const cell of c.cells) cell.seamHidden = this.suppress ? this.suppress(cell.near.name) : false;
      this.suppressDirty = false;
    }
    if (this.ticks % 20 === 0) this.recount();
    const p = camera.position;
    for (const c of this.cats) {
      const lo = c.loDist, cu = c.cullDist;
      for (const cell of c.cells) {
        if (cell.seamHidden) { cell.near.visible = false; if (cell.far) cell.far.visible = false; continue; }
        const dx = p.x - cell.cx, dy = p.y - cell.cy, dz = p.z - cell.cz;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - cell.r;   // distance to nearest content
        // A cell whose nearest content is beyond the FAR plane is behind the renderer's own
        // depth cutoff — three.js frustum-culls it the same way (Sphere.intersectsFrustum
        // rejects spheres further than `far`), so the governor's `far` tightens culling too.
        const lim = Math.min(cu, (camera as THREE.PerspectiveCamera).far ?? Infinity);
        if (d > lim) { cell.near.visible = false; if (cell.far) cell.far.visible = false; continue; }
        if (!cell.far) { cell.near.visible = true; continue; }
        const useLo = d > lo;
        cell.near.visible = !useLo;
        cell.far.visible = useLo;
      }
    }
  }

  /** Live census for the perf harness (window.__DRAW_BUDGET__). */
  stats(): Record<string, BudgetRow> {
    const out: Record<string, BudgetRow> = {};
    for (const c of this.cats) {
      const row: BudgetRow = { cells: c.cells.length, shownCells: 0, instances: 0, shownInstances: 0, draws: 0, tris: 0 };
      for (const cell of c.cells) {
        if (cell.near.visible || (cell.far && cell.far.visible)) row.shownCells++;
        row.instances += cell.nFull;
        for (const o of [cell.near, cell.far]) {
          if (!o || !o.visible) continue;
          const n = c.instanced ? ((o as THREE.InstancedMesh).count || 0) : 1;
          row.draws++;
          row.tris += geometryTris(o) * n;
          if (c.instanced) row.shownInstances += n;
        }
      }
      out[c.name] = row;
    }
    return out;
  }
}

function geometryTris(o: THREE.Object3D): number {
  const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
  if (!geo) return 0;
  const idx = geo.getIndex(), pos = geo.getAttribute('position');
  return idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
}

// ------------------------------------------------------------------ instancing

const _m = new THREE.Matrix4();
const _wp = new THREE.Vector3();
const _col = new THREE.Color();
const _dec = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
const _ip = new THREE.Vector3();

/**
 * Split a world-spanning InstancedMesh into grid-cell InstancedMeshes placed where the source
 * was (same parent, same local transform via a container Group), then remove the source.
 * Returns the container Group so the caller can keep one `.visible` switch for the category.
 */
export function chunkInstanced(budget: DrawBudget, src: THREE.InstancedMesh, o: ChunkOpts): THREE.Group {
  const cell = o.cell;
  const base = src.name || 'inst';
  const parent = src.parent;
  src.updateWorldMatrix(true, false);
  const W = src.matrixWorld.clone();
  const hasColor = src.instanceColor !== null;
  const geoSphere = src.geometry.boundingSphere
    ?? (src.geometry.computeBoundingSphere(), src.geometry.boundingSphere);

  const buckets = new Map<string, number[]>();
  for (let i = 0; i < src.count; i++) {
    src.getMatrixAt(i, _m);
    _wp.setFromMatrixPosition(_m).applyMatrix4(W);
    const k = `${Math.floor(_wp.x / cell)}_${Math.floor(_wp.z / cell)}`;
    let b = buckets.get(k);
    if (!b) { b = []; buckets.set(k, b); }
    b.push(i);
  }

  const group = new THREE.Group();
  group.name = base;                       // keeps `?nodress=<base>` matching the whole category
  const cells: Cell[] = [];
  const loGeo = o.loGeometry || null;
  for (const [k, idxs] of buckets) {
    const near = new THREE.InstancedMesh(src.geometry, src.material as THREE.Material, idxs.length);
    near.name = `${base}_${k}`;
    let far: THREE.InstancedMesh | null = null;
    if (loGeo) { far = new THREE.InstancedMesh(loGeo, src.material as THREE.Material, idxs.length); far.name = `${base}_lo_${k}`; }
    let sx = 0, sy = 0, sz = 0, r = 0;
    for (let j = 0; j < idxs.length; j++) {
      src.getMatrixAt(idxs[j]!, _m);
      near.setMatrixAt(j, _m);
      if (far) far.setMatrixAt(j, _m);
      if (hasColor) { src.getColorAt(idxs[j]!, _col); near.setColorAt(j, _col); if (far) far.setColorAt(j, _col); }
      _wp.setFromMatrixPosition(_m).applyMatrix4(W);
      sx += _wp.x; sy += _wp.y; sz += _wp.z;
      // conservative enclosing radius about the cell's horizontal centre
      const ccx = (Math.floor(_wp.x / cell) + 0.5) * cell, ccz = (Math.floor(_wp.z / cell) + 0.5) * cell;
      _m.decompose(_ip, _dec.q, _dec.s);
      const inst = (geoSphere ? geoSphere.radius : 0) * Math.max(_dec.s.x, _dec.s.y, _dec.s.z);
      r = Math.max(r, Math.hypot(_ip.x - ccx, _ip.z - ccz) + inst + Math.abs(_ip.y - _wp.y));
    }
    near.count = idxs.length; if (far) far.count = idxs.length;
    near.instanceMatrix.needsUpdate = true; if (far) far.instanceMatrix.needsUpdate = true;
    if (hasColor && near.instanceColor) near.instanceColor.needsUpdate = true;
    if (hasColor && far && far.instanceColor) far.instanceColor.needsUpdate = true;
    near.frustumCulled = true; if (far) far.frustumCulled = true;
    near.renderOrder = src.renderOrder; if (far) far.renderOrder = src.renderOrder;
    near.computeBoundingSphere(); if (far) far.computeBoundingSphere();
    cells.push({ near, far, cx: sx / idxs.length, cy: sy / idxs.length, cz: sz / idxs.length,
      r: r + cell * 0.75, nFull: idxs.length, seamHidden: false });
    group.add(near);
    if (far) group.add(far);
  }
  group.position.copy(src.position); group.quaternion.copy(src.quaternion); group.scale.copy(src.scale);
  if (parent) { parent.add(group); parent.remove(src); }
  src.dispose();                            // instance buffers only; geometry + material are shared

  budget._add({
    name: base, instanced: true, cells,
    loDist: loGeo ? (o.loDist ?? 70) : Infinity,
    cullDist: o.cullDist ?? Infinity,
    fracs: o.fracs ?? [1, 1], thinByDistance: o.thinByDistance === true,
  });
  budget.suppressDirty = true;
  return group;
}

// ------------------------------------------------------------------ merged meshes

/**
 * Split a spread-out merged Mesh into per-cell meshes (every attribute copied, material shared
 * → same shader program). Terrain grid + Kit's merged props are the two users: their combined
 * bounding spheres are exactly why one corner of the map pays for the whole map.
 */
export function chunkMesh(budget: DrawBudget, src: THREE.Mesh, o: ChunkOpts): THREE.Group {
  const cell = o.cell;
  const base = src.name || 'mesh';
  const parent = src.parent;
  src.updateWorldMatrix(true, false);
  const W = src.matrixWorld.clone();
  const geo = src.geometry;
  const index = geo.getIndex();
  const pos = geo.getAttribute('position');
  const names = Object.keys(geo.attributes);
  const triCount = index ? index.count / 3 : pos.count / 3;

  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ctr = new THREE.Vector3();
  const at = (v: THREE.Vector3, i: number) => v.fromBufferAttribute(pos, i).applyMatrix4(W);
  const buckets = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    const ia = index ? index.getX(t * 3) : t * 3, ib = index ? index.getX(t * 3 + 1) : t * 3 + 1, ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    at(a, ia); at(b, ib); at(c, ic);
    ctr.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const k = `${Math.floor(ctr.x / cell)}_${Math.floor(ctr.z / cell)}`;
    let arr = buckets.get(k);
    if (!arr) { arr = []; buckets.set(k, arr); }
    arr.push(ia, ib, ic);
  }

  const group = new THREE.Group();
  group.name = base;
  const cells: Cell[] = [];
  // The chunk geometry carries WORLD positions, so the group's effective world transform must
  // be identity: parent it where src was, but set its local matrix to the INVERSE of the
  // parent's world matrix (baking W already used src.matrixWorld, which includes the parent
  // chain — every current caller is identity anyway, this just makes any future one correct).
  // Cell centres/radii are world-space, so they stay honest for any source transform.
  const nm = new THREE.Matrix3().setFromMatrix4(W);
  for (const [k, verts] of buckets) {
    const g = new THREE.BufferGeometry();
    for (const name of names) {
      const at2 = geo.getAttribute(name);
      const itemSize = at2.itemSize;
      const Ctor = (at2.array.constructor as Float32ArrayConstructor);
      const arr = new Ctor(verts.length * itemSize);
      for (let j = 0; j < verts.length; j++) {
        const vi = verts[j]!;
        for (let comp = 0; comp < itemSize; comp++) arr[j * itemSize + comp] = at2.getComponent(vi, comp);
      }
      if (name === 'position') {
        const v = new THREE.Vector3();
        for (let j = 0; j < verts.length; j += 3) {
          v.set(arr[j]!, arr[j + 1]!, arr[j + 2]!).applyMatrix4(W);
          arr[j] = v.x; arr[j + 1] = v.y; arr[j + 2] = v.z;
        }
      } else if (name === 'normal') {
        const v = new THREE.Vector3();
        for (let j = 0; j < verts.length; j += 3) {
          v.set(arr[j]!, arr[j + 1]!, arr[j + 2]!).applyMatrix3(nm).normalize();
          arr[j] = v.x; arr[j + 1] = v.y; arr[j + 2] = v.z;
        }
      }
      g.setAttribute(name, new THREE.BufferAttribute(arr, itemSize, (at2 as THREE.BufferAttribute).normalized === true));
    }
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, src.material as THREE.Material);
    mesh.name = `${base}_${k}`;
    mesh.frustumCulled = true;
    mesh.renderOrder = src.renderOrder;
    mesh.receiveShadow = src.receiveShadow; mesh.castShadow = src.castShadow;
    let sx = 0, sy = 0, sz = 0;
    for (let j = 0; j < verts.length; j += 3) { at(a, verts[j]!); sx += a.x; sy += a.y; sz += a.z; }
    const n = verts.length / 3;
    // positions are world-baked, so the geometry's own bounding sphere is the true one
    const rr = (g.boundingSphere ? g.boundingSphere.radius : 0) + cell * 0.5;
    cells.push({ near: mesh, far: null, cx: sx / n, cy: sy / n, cz: sz / n, r: rr, nFull: 1, seamHidden: false });
    group.add(mesh);
  }
  if (parent) {
    parent.add(group); parent.remove(src);
    group.matrixAutoUpdate = false;
    group.matrix.copy(parent.matrixWorld).invert();   // parentWorld × this = identity → baked world verts are exact
  }
  src.geometry.dispose();                   // chunks own fresh copies; the source buffer is dead

  budget._add({ name: base, instanced: false, cells, loDist: Infinity, cullDist: o.cullDist ?? Infinity, fracs: [1, 1], thinByDistance: false });
  budget.suppressDirty = true;
  return group;
}

/**
 * Crossed card pair WITHOUT the doubled triangle set. Kit.crossCard() runs its quads through
 * twoSided(), which duplicates every triangle with a flipped normal. three.js already flips the
 * shading normal for back faces of a DoubleSide material (normal_fragment_begin's
 * `normal *= faceDirection`), so the duplicate copy shades identically to the single one and
 * only doubles the triangles AND the fragments every card costs. Same pixels, half the cost.
 */
export function crossCards(w: number, h: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [];
  const push = (geo: THREE.BufferGeometry) => {
    const p = geo.getAttribute('position'), u = geo.getAttribute('uv'), n = geo.getAttribute('normal');
    const ix = geo.getIndex();
    const order = ix ? [0, 1, 2, 2, 3, 0] : Array.from({ length: p.count }, (_, j) => j);
    for (const j of order) {
      pos.push(p.getX(j), p.getY(j) + h / 2, p.getZ(j));
      uv.push(u.getX(j), u.getY(j));
      nrm.push(n.getX(j), n.getY(j), n.getZ(j));
    }
    geo.dispose();
  };
  const a = new THREE.PlaneGeometry(w, h).toNonIndexed();
  const b = new THREE.PlaneGeometry(w * 0.94, h * 0.94).toNonIndexed();
  b.rotateY(Math.PI / 2);
  push(a); push(b);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

/** Concatenate non-indexed card geometries (position/uv/normal) into one geometry. */
export function mergeCards(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [];
  for (const p of parts) {
    const pa = p.getAttribute('position'), ua = p.getAttribute('uv'), na = p.getAttribute('normal');
    for (let j = 0; j < pa.count; j++) {
      pos.push(pa.getX(j), pa.getY(j), pa.getZ(j));
      uv.push(ua.getX(j), ua.getY(j));
      nrm.push(na.getX(j), na.getY(j), na.getZ(j));
    }
    p.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

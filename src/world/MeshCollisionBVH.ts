/**
 * MeshCollisionBVH — lightweight, toggleable OBB + Triangle BVH collision engine.
 *
 * Indexes static world structures (Abbey, Vineyard, Mine, Bridges), opaque instanced solids
 * (tree trunks, rocks, posts, fences), and asynchronously loaded Forma `.glb` landmark packs
 * without modifying the builders that created them.
 *
 * Architecture:
 *  - Broadphase: flat binary BVH (longest-axis midpoint split) over primitive AABBs.
 *  - Narrowphase:
 *      · OBB primitives for rotated InstancedMesh solids & small props (exact local-frame clamp).
 *      · Steep-triangle primitives (|normal.y| < 0.72) for large merged shells & Forma GLBs so
 *        open doorways, arches, stairs, and floors stay walkable while walls, transepts, piers,
 *        barns, and props block accurately.
 */
import * as THREE from 'three';

export interface MeshBvhStats {
  enabled: boolean;
  obbs: number;
  tris: number;
  bvhNodes: number;
  buildMs: number;
}

interface ObbPrim {
  kind: 0;
  cx: number; cy: number; cz: number;
  // orthonormal axes in world space
  ux: number; uy: number; uz: number;
  vx: number; vy: number; vz: number;
  wx: number; wy: number; wz: number;
  hx: number; hy: number; hz: number;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
}

interface TriPrim {
  kind: 1;
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  mx: number; my: number; mz: number;
}

type Prim = ObbPrim | TriPrim;

interface BvhNode {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  left: number;   // child index (>=0) or -1 if leaf
  right: number;
  start: number;  // leaf range into prims[]
  count: number;
}

const SKIP_NAME_RE = /terrain|sky|cloud|water|river|foam|veil|mist|glow|flame|campglow|grass|canopy|leaf|leaves|bush|crop|flower|banner|plaza_disc|disc|limb|player|npc|enemy|vfx|loot|feel|spark|mote|decal|shadow/i;
const SKIP_MAT_RE = /water|foam|veil|mist|glow|grass|leaf|bush|crop|sky|cloud|banner|terrain/i;

/** Known open portal doorways (e.g. Abbey south doorway dark reveal plane) kept clear. */
function inOpenDoorway(x: number, y: number, z: number): boolean {
  // Abbey south main portal opening (Abbey.ts:114-131): |x| < 1.85, z around 17.5..19.2
  if (Math.abs(x) < 1.85 && z > 16.9 && z < 19.2 && y > 1.2 && y < 6.7) return true;
  // Echo Ridge Mine open mouth reveal (Mine.ts:336-339)
  if (Math.abs(x - 8) < 1.55 && z > -97.8 && z < -95.2 && y < 6.0) return true;
  return false;
}

function isSkippableObject(o: THREE.Object3D): boolean {
  if (o.name && (o.name.endsWith('_lo') || SKIP_NAME_RE.test(o.name))) return true;
  return false;
}

function isSkippableMaterial(mat: THREE.Material | THREE.Material[] | undefined): boolean {
  if (!mat) return true;
  const list = Array.isArray(mat) ? mat : [mat];
  for (const m of list) {
    if (!m) continue;
    const anyM = m as THREE.Material & { alphaTest?: number; depthWrite?: boolean; transparent?: boolean };
    if (anyM.transparent || anyM.depthWrite === false || (anyM.alphaTest ?? 0) > 0.05) return true;
    if (m.name && SKIP_MAT_RE.test(m.name)) return true;
  }
  return false;
}

/** Closest point on triangle (A, B, C) to point P (Ericson RTCD §5.1.5). Writes into out[0..2]. */
function closestPointOnTri(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  out: Float64Array,
): void {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out[0] = ax; out[1] = ay; out[2] = az; return; }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out[0] = bx; out[1] = by; out[2] = bz; return; }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out[0] = ax + v * abx; out[1] = ay + v * aby; out[2] = az + v * abz;
    return;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out[0] = cx; out[1] = cy; out[2] = cz; return; }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out[0] = ax + w * acx; out[1] = ay + w * acy; out[2] = az + w * acz;
    return;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    out[0] = bx + w * (cx - bx); out[1] = by + w * (cy - by); out[2] = bz + w * (cz - bz);
    return;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out[0] = ax + abx * v + acx * w;
  out[1] = ay + aby * v + acy * w;
  out[2] = az + abz * v + acz * w;
}

/** Ray-segment vs AABB slab test for t in [0, maxT]. */
function segHitsAabb(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxT: number,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
): boolean {
  let tmin = 0, tmax = maxT;
  const invX = Math.abs(dx) > 1e-8 ? 1 / dx : (ox >= minX && ox <= maxX ? Infinity : NaN);
  if (Number.isNaN(invX)) return false;
  if (Number.isFinite(invX)) {
    let t1 = (minX - ox) * invX, t2 = (maxX - ox) * invX;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  const invY = Math.abs(dy) > 1e-8 ? 1 / dy : (oy >= minY && oy <= maxY ? Infinity : NaN);
  if (Number.isNaN(invY)) return false;
  if (Number.isFinite(invY)) {
    let t1 = (minY - oy) * invY, t2 = (maxY - oy) * invY;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : (oz >= minZ && oz <= maxZ ? Infinity : NaN);
  if (Number.isNaN(invZ)) return false;
  if (Number.isFinite(invZ)) {
    let t1 = (minZ - oz) * invZ, t2 = (maxZ - oz) * invZ;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return tmax >= 0 && tmin <= maxT;
}

/** Ray-segment vs OBB slab test returning hit t in [0, maxT] or -1. */
function segHitsObb(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxT: number, p: ObbPrim,
): number {
  const rx = ox - p.cx, ry = oy - p.cy, rz = oz - p.cz;
  const lox = rx * p.ux + ry * p.uy + rz * p.uz;
  const loy = rx * p.vx + ry * p.vy + rz * p.vz;
  const loz = rx * p.wx + ry * p.wy + rz * p.wz;
  const ldx = dx * p.ux + dy * p.uy + dz * p.uz;
  const ldy = dx * p.vx + dy * p.vy + dz * p.vz;
  const ldz = dx * p.wx + dy * p.wy + dz * p.wz;

  let tmin = 0, tmax = maxT;
  const testAxis = (lo: number, ld: number, h: number): boolean => {
    if (Math.abs(ld) < 1e-8) return Math.abs(lo) <= h;
    let t1 = (-h - lo) / ld, t2 = (h - lo) / ld;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    return tmin <= tmax;
  };
  if (!testAxis(lox, ldx, p.hx)) return -1;
  if (!testAxis(loy, ldy, p.hy)) return -1;
  if (!testAxis(loz, ldz, p.hz)) return -1;
  return tmin >= 0 && tmin <= maxT ? tmin : -1;
}

/** Möller–Trumbore segment vs triangle (double-sided) returning hit t in [0, maxT] or -1. */
function segHitsTri(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  maxT: number, p: TriPrim,
): number {
  const e1x = p.bx - p.ax, e1y = p.by - p.ay, e1z = p.bz - p.az;
  const e2x = p.cx - p.ax, e2y = p.cy - p.ay, e2z = p.cz - p.az;
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-8) return -1;
  const invDet = 1 / det;
  const sx = ox - p.ax, sy = oy - p.ay, sz = oz - p.az;
  const u = (sx * hx + sy * hy + sz * hz) * invDet;
  if (u < 0 || u > 1) return -1;
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < 0 || u + v > 1) return -1;
  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t >= 0 && t <= maxT ? t : -1;
}

const LEAF_CAP = 12;

export class MeshCollisionBVH {
  enabled = true;
  private prims: Prim[] = [];
  private nodes: BvhNode[] = [];
  private obbCount = 0;
  private triCount = 0;
  private buildMs = 0;
  private lastSignature = -1;
  private syncTimer = 0;
  private readonly stack = new Int32Array(256);
  private readonly tmpClosest = new Float64Array(3);

  stats(): MeshBvhStats {
    return {
      enabled: this.enabled,
      obbs: this.obbCount,
      tris: this.triCount,
      bvhNodes: this.nodes.length,
      buildMs: Math.round(this.buildMs * 10) / 10,
    };
  }

  /** Compute a cheap structural fingerprint of static world + Forma landmark groups. */
  private sceneSignature(rootScene: THREE.Scene, worldRoot: THREE.Object3D): number {
    let count = 0;
    const scan = (obj: THREE.Object3D) => {
      if ((obj as THREE.Mesh).isMesh) count++;
      const ch = obj.children;
      for (let i = 0; i < ch.length; i++) scan(ch[i]!);
    };
    scan(worldRoot);
    for (const c of rootScene.children) {
      if (c.name === 'formaProps' || c.name.startsWith('landmark-')) scan(c);
    }
    return count;
  }

  /** Lazily rebuild whenever async Forma `.glb` assets finish mounting (checked ~1 Hz). */
  syncIfNeeded(rootScene: THREE.Scene, worldRoot: THREE.Object3D, dt: number): void {
    if (!this.enabled) return;
    this.syncTimer -= dt;
    if (this.syncTimer > 0 && this.nodes.length > 0) return;
    this.syncTimer = 1.2;
    const sig = this.sceneSignature(rootScene, worldRoot);
    if (sig !== this.lastSignature) {
      this.rebuild(rootScene, worldRoot);
      this.lastSignature = sig;
    }
  }

  forceRebuild(rootScene: THREE.Scene, worldRoot: THREE.Object3D): void {
    this.rebuild(rootScene, worldRoot);
    this.lastSignature = this.sceneSignature(rootScene, worldRoot);
  }

  private rebuild(rootScene: THREE.Scene, worldRoot: THREE.Object3D): void {
    const t0 = performance.now();
    const prims: Prim[] = [];
    let obbs = 0;
    let tris = 0;

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    const instMat = new THREE.Matrix4();
    const worldMat = new THREE.Matrix4();
    const locCenter = new THREE.Vector3();
    const locHalf = new THREE.Vector3();
    const axX = new THREE.Vector3();
    const axY = new THREE.Vector3();
    const axZ = new THREE.Vector3();
    const wCenter = new THREE.Vector3();

    const pushObb = (geo: THREE.BufferGeometry, m: THREE.Matrix4) => {
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      if (!bb) return;
      bb.getCenter(locCenter);
      bb.getSize(locHalf).multiplyScalar(0.5);
      // Skip degenerate or huge flat planes
      if (locHalf.y < 0.08 || (locHalf.x < 0.04 && locHalf.z < 0.04)) return;
      wCenter.copy(locCenter).applyMatrix4(m);
      m.extractBasis(axX, axY, axZ);
      const sx = axX.length(), sy = axY.length(), sz = axZ.length();
      if (sx < 1e-4 || sy < 1e-4 || sz < 1e-4) return;
      axX.divideScalar(sx); axY.divideScalar(sy); axZ.divideScalar(sz);
      const hx = locHalf.x * sx, hy = locHalf.y * sy, hz = locHalf.z * sz;
      // Ignore tiny pebbles (<18cm) or gigantic valley bounds (>25m)
      if (hy < 0.18 || Math.max(hx, hz) < 0.12 || Math.max(hx, hy, hz) > 25) return;
      if (inOpenDoorway(wCenter.x, wCenter.y, wCenter.z)) return;
      const ex = Math.abs(axX.x) * hx + Math.abs(axY.x) * hy + Math.abs(axZ.x) * hz;
      const ey = Math.abs(axX.y) * hx + Math.abs(axY.y) * hy + Math.abs(axZ.y) * hz;
      const ez = Math.abs(axX.z) * hx + Math.abs(axY.z) * hy + Math.abs(axZ.z) * hz;
      prims.push({
        kind: 0,
        cx: wCenter.x, cy: wCenter.y, cz: wCenter.z,
        ux: axX.x, uy: axX.y, uz: axX.z,
        vx: axY.x, vy: axY.y, vz: axY.z,
        wx: axZ.x, wy: axZ.y, wz: axZ.z,
        hx, hy, hz,
        minX: wCenter.x - ex, minY: wCenter.y - ey, minZ: wCenter.z - ez,
        maxX: wCenter.x + ex, maxY: wCenter.y + ey, maxZ: wCenter.z + ez,
      });
      obbs++;
    };

    const pushTriangles = (geo: THREE.BufferGeometry, m: THREE.Matrix4) => {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos || pos.count < 3) return;
      const idx = geo.getIndex();
      const triN = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      for (let i = 0; i < triN; i++) {
        const i0 = idx ? idx.getX(i * 3) : i * 3;
        const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
        const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
        vA.fromBufferAttribute(pos, i0).applyMatrix4(m);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(m);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(m);
        const minY = Math.min(vA.y, vB.y, vC.y);
        const maxY = Math.max(vA.y, vB.y, vC.y);
        // Ignore geometry completely out of playable vertical range (high spires, deep footings)
        if (minY > 36 || maxY < -12) continue;
        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        nrm.crossVectors(e1, e2);
        const area2 = nrm.length();
        if (area2 < 1e-4) continue;
        // Skip horizontal surfaces (floors, stair treads, roofs) so player walks on them cleanly
        if (Math.abs(nrm.y / area2) > 0.72) continue;
        const mx = (vA.x + vB.x + vC.x) / 3;
        const my = (vA.y + vB.y + vC.y) / 3;
        const mz = (vA.z + vB.z + vC.z) / 3;
        if (inOpenDoorway(mx, my, mz)) continue;
        prims.push({
          kind: 1,
          ax: vA.x, ay: vA.y, az: vA.z,
          bx: vB.x, by: vB.y, bz: vB.z,
          cx: vC.x, cy: vC.y, cz: vC.z,
          minX: Math.min(vA.x, vB.x, vC.x), minY, minZ: Math.min(vA.z, vB.z, vC.z),
          maxX: Math.max(vA.x, vB.x, vC.x), maxY, maxZ: Math.max(vA.z, vB.z, vC.z),
          mx, my, mz,
        });
        tris++;
      }
    };

    const collect = (obj: THREE.Object3D, parentWorld: THREE.Matrix4 | null) => {
      if (isSkippableObject(obj)) return;
      obj.updateMatrix();
      const curWorld = parentWorld ? new THREE.Matrix4().multiplyMatrices(parentWorld, obj.matrix) : obj.matrixWorld.clone();

      const inst = obj as THREE.InstancedMesh;
      const mesh = obj as THREE.Mesh;
      if (inst.isInstancedMesh && inst.geometry && !isSkippableMaterial(inst.material)) {
        const cnt = inst.count ?? 0;
        for (let i = 0; i < cnt; i++) {
          inst.getMatrixAt(i, instMat);
          worldMat.multiplyMatrices(curWorld, instMat);
          pushObb(inst.geometry, worldMat);
        }
      } else if (mesh.isMesh && mesh.geometry && !isSkippableMaterial(mesh.material)) {
        const pos = mesh.geometry.getAttribute('position');
        const idx = mesh.geometry.getIndex();
        const tCount = idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
        // Small standalone meshes become ultra-cheap tight OBBs; complex shells/GLBs get wall-triangle BVH
        if (tCount <= 24) pushObb(mesh.geometry, curWorld);
        else pushTriangles(mesh.geometry, curWorld);
      }

      const ch = obj.children;
      for (let i = 0; i < ch.length; i++) collect(ch[i]!, curWorld);
    };

    // Collect static world children (abbey, mine, vineyard, river bridges, dressing solid instances)
    worldRoot.updateMatrixWorld(true);
    for (const c of worldRoot.children) collect(c, worldRoot.matrixWorld);
    // Collect Forma hero props and Round-3 landmark packs
    for (const c of rootScene.children) {
      if (c.name === 'formaProps' || c.name.startsWith('landmark-')) {
        c.updateMatrixWorld(true);
        collect(c, null);
      }
    }

    this.prims = prims;
    this.nodes = [];
    this.obbCount = obbs;
    this.triCount = tris;
    if (prims.length > 0) this.buildNode(0, prims.length);
    this.buildMs = performance.now() - t0;
  }

  private buildNode(start: number, count: number): number {
    const prims = this.prims;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = start; i < start + count; i++) {
      const p = prims[i]!;
      if (p.minX < minX) minX = p.minX;
      if (p.minY < minY) minY = p.minY;
      if (p.minZ < minZ) minZ = p.minZ;
      if (p.maxX > maxX) maxX = p.maxX;
      if (p.maxY > maxY) maxY = p.maxY;
      if (p.maxZ > maxZ) maxZ = p.maxZ;
    }

    const idx = this.nodes.length;
    const node: BvhNode = { minX, minY, minZ, maxX, maxY, maxZ, left: -1, right: -1, start, count };
    this.nodes.push(node);
    if (count <= LEAF_CAP) return idx;

    const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
    const axis = ex >= ez && ex >= ey ? 0 : ez >= ey ? 2 : 1;
    const mid = axis === 0 ? (minX + maxX) * 0.5 : axis === 1 ? (minY + maxY) * 0.5 : (minZ + maxZ) * 0.5;

    let i = start;
    let j = start + count - 1;
    while (i <= j) {
      const p = prims[i]!;
      const c = axis === 0 ? (p.minX + p.maxX) * 0.5 : axis === 1 ? (p.minY + p.maxY) * 0.5 : (p.minZ + p.maxZ) * 0.5;
      if (c < mid) {
        i++;
      } else {
        const tmp = prims[i]!;
        prims[i] = prims[j]!;
        prims[j] = tmp;
        j--;
      }
    }

    let leftCount = i - start;
    if (leftCount === 0 || leftCount === count) leftCount = count >> 1;

    node.left = this.buildNode(start, leftCount);
    node.right = this.buildNode(start + leftCount, count - leftCount);
    node.start = 0;
    node.count = 0;
    return idx;
  }

  /**
   * Resolve horizontal player capsule penetration against the OBB + Triangle BVH.
   * Mutates `pos.x` and `pos.z` in place with smooth sliding along walls/OBBs.
   */
  resolvePlayerMove(oldX: number, oldZ: number, pos: THREE.Vector3, radius = 0.35): void {
    if (!this.enabled || this.nodes.length === 0) return;

    const nodes = this.nodes;
    const prims = this.prims;
    const stack = this.stack;
    const closest = this.tmpClosest;
    const r2 = radius * radius;
    const moveLen = Math.hypot(pos.x - oldX, pos.z - oldZ);

    // Two vertical torso spheres cover [feet + 0.40 .. feet + 1.50] without catching ground steps
    const ySamples = [pos.y + 0.65, pos.y + 1.25];

    for (let iter = 0; iter < 3; iter++) {
      let totalPushX = 0;
      let totalPushZ = 0;
      let hits = 0;

      for (let sy = 0; sy < 2; sy++) {
        const py = ySamples[sy]!;
        const qMinX = pos.x - radius, qMaxX = pos.x + radius;
        const qMinY = py - radius, qMaxY = py + radius;
        const qMinZ = pos.z - radius, qMaxZ = pos.z + radius;

        let sp = 0;
        stack[sp++] = 0;

        while (sp > 0) {
          const n = nodes[stack[--sp]!]!;
          if (qMaxX < n.minX || qMinX > n.maxX || qMaxY < n.minY || qMinY > n.maxY || qMaxZ < n.minZ || qMinZ > n.maxZ) {
            continue;
          }
          if (n.left >= 0) {
            stack[sp++] = n.left;
            stack[sp++] = n.right;
            continue;
          }
          for (let k = n.start; k < n.start + n.count; k++) {
            const p = prims[k]!;
            if (qMaxX < p.minX || qMinX > p.maxX || qMaxY < p.minY || qMinY > p.maxY || qMaxZ < p.minZ || qMinZ > p.maxZ) {
              continue;
            }
            let qx = 0, qy = 0, qz = 0;
            if (p.kind === 0) {
              // Exact closest point on OBB in local frame
              const rx = pos.x - p.cx, ry = py - p.cy, rz = pos.z - p.cz;
              const lx = Math.max(-p.hx, Math.min(p.hx, rx * p.ux + ry * p.uy + rz * p.uz));
              const ly = Math.max(-p.hy, Math.min(p.hy, rx * p.vx + ry * p.vy + rz * p.vz));
              const lz = Math.max(-p.hz, Math.min(p.hz, rx * p.wx + ry * p.wy + rz * p.wz));
              qx = p.cx + lx * p.ux + ly * p.vx + lz * p.wx;
              qy = p.cy + lx * p.uy + ly * p.vy + lz * p.wy;
              qz = p.cz + lx * p.uz + ly * p.vz + lz * p.wz;
            } else {
              closestPointOnTri(pos.x, py, pos.z, p.ax, p.ay, p.az, p.bx, p.by, p.bz, p.cx, p.cy, p.cz, closest);
              qx = closest[0]!; qy = closest[1]!; qz = closest[2]!;
            }
            const dx = pos.x - qx;
            const dy = py - qy;
            const dz = pos.z - qz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r2) continue;

            const hLen = Math.hypot(dx, dz);
            const dist = Math.sqrt(d2);
            const pen = radius - dist;
            if (hLen > 1e-5) {
              const scale = pen / hLen;
              totalPushX += dx * scale;
              totalPushZ += dz * scale;
              hits++;
            } else if (moveLen > 1e-5) {
              // Sphere center exactly on surface: push back along reverse travel direction
              totalPushX += ((oldX - pos.x) / moveLen) * pen;
              totalPushZ += ((oldZ - pos.z) / moveLen) * pen;
              hits++;
            }
          }
        }
      }

      if (hits === 0) break;
      // Average/clamp push per iteration for crisp, oscillation-free wall sliding
      const pushLen = Math.hypot(totalPushX, totalPushZ);
      const maxStep = radius * 0.85;
      const factor = pushLen > maxStep ? maxStep / pushLen : 1 / Math.max(1, hits * 0.5);
      pos.x += totalPushX * factor;
      pos.z += totalPushZ * factor;
    }

    // Safety guard: never allow acute wedge ejection beyond reasonable step envelope
    if (Math.hypot(pos.x - oldX, pos.z - oldZ) > Math.max(moveLen * 1.6, 0.35) + radius) {
      pos.x = oldX;
      pos.z = oldZ;
    }
  }

  /**
   * Raycast segment from (ox,oy,oz) to (ex,ey,ez) against the BVH.
   * Returns closest hit fraction t in [0, 1], or 1 if unobstructed.
   */
  raycastSegment(ox: number, oy: number, oz: number, ex: number, ey: number, ez: number): number {
    if (!this.enabled || this.nodes.length === 0) return 1;
    const dx = ex - ox, dy = ey - oy, dz = ez - oz;
    if (dx * dx + dy * dy + dz * dz < 1e-6) return 1;

    const nodes = this.nodes;
    const prims = this.prims;
    const stack = this.stack;
    let bestT = 1;
    let sp = 0;
    stack[sp++] = 0;

    while (sp > 0) {
      const n = nodes[stack[--sp]!]!;
      if (!segHitsAabb(ox, oy, oz, dx, dy, dz, bestT, n.minX, n.minY, n.minZ, n.maxX, n.maxY, n.maxZ)) continue;
      if (n.left >= 0) {
        stack[sp++] = n.left;
        stack[sp++] = n.right;
        continue;
      }
      for (let k = n.start; k < n.start + n.count; k++) {
        const p = prims[k]!;
        if (!segHitsAabb(ox, oy, oz, dx, dy, dz, bestT, p.minX, p.minY, p.minZ, p.maxX, p.maxY, p.maxZ)) continue;
        const t = p.kind === 0
          ? segHitsObb(ox, oy, oz, dx, dy, dz, bestT, p)
          : segHitsTri(ox, oy, oz, dx, dy, dz, bestT, p);
        if (t >= 0.04 && t < bestT) bestT = t;
      }
    }
    return bestT;
  }
}

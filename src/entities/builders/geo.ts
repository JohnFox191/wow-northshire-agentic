/**
 * Vertex-colour geometry merging for the character builders.
 *
 * Every NPC/mob is assembled from ~15 chunky primitives (boxes, low-poly spheres,
 * 6-sided cylinders). Merging them into ONE BufferGeometry with baked vertex colours
 * means one draw call and ONE shared material per character bulk — critical because
 * the whole build must hold ≥10 FPS in headless SwiftShader.
 */
import * as THREE from 'three';
import { vertexColorMaterial } from '../../ui/Runtime';

type RGB = { r: number; g: number; b: number };
const tmpColor: RGB = { r: 0, g: 0, b: 0 };

export interface AddOpts {
  x?: number; y?: number; z?: number;
  /** rotation, radians */
  rx?: number; ry?: number; rz?: number;
  /** uniform or per-axis scale */
  scale?: number; sx?: number; sy?: number; sz?: number;
  color: number;
  /** multiply the colour by this factor (cheap shading / dark cloth folds) */
  shade?: number;
}

const _mat = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _col = new THREE.Color();

/** Primitive cache — geometry shapes are reused across every character. */
const primCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = primCache.get(key);
  if (!g) { g = make(); primCache.set(key, g); }
  return g;
}

export const prim = {
  box(w: number, h: number, d: number): THREE.BufferGeometry {
    return cached(`box${w}_${h}_${d}`, () => new THREE.BoxGeometry(w, h, d).toNonIndexed());
  },
  sphere(r: number, ws = 7, hs = 5): THREE.BufferGeometry {
    return cached(`sph${r}_${ws}_${hs}`, () => new THREE.SphereGeometry(r, ws, hs).toNonIndexed());
  },
  cyl(rt: number, rb: number, h: number, seg = 7): THREE.BufferGeometry {
    return cached(`cyl${rt}_${rb}_${h}_${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed());
  },
  cone(r: number, h: number, seg = 6): THREE.BufferGeometry {
    return cached(`cone${r}_${h}_${seg}`, () => new THREE.ConeGeometry(r, h, seg).toNonIndexed());
  },
  /** capsule-ish: a cylinder with hemispherical ends faked by a squashed sphere */
  blob(r: number, sy = 1): THREE.BufferGeometry {
    return cached(`blob${r}_${sy}`, () => new THREE.SphereGeometry(r, 8, 6).toNonIndexed());
  },
  /**
   * Chamfered, tapered limb box — the house answer to "hard cube limbs". An 8-sided
   * prism whose top rect (wt×dt) and bottom rect (wb×db) differ, with every corner cut
   * by `cut` so a limb catches three lit facets instead of one flat cube face.
   * Deliberately capped-open (both ends disappear inside the neighbouring joint) so it
   * costs 16 tris, only 4 more than a box. Additive helper: no existing prim changes.
   */
  taper(wt: number, dt: number, wb: number, db: number, h: number, cut = 0.045): THREE.BufferGeometry {
    return cached(`tap${wt}_${dt}_${wb}_${db}_${h}_${cut}`, () => {
      const ring = (w: number, d: number): [number, number][] => {
        const a = w / 2, b = d / 2;
        const kx = Math.min(cut, a * 0.62), kz = Math.min(cut, b * 0.62);
        return [
          [a - kx, -b], [a, -b + kz], [a, b - kz], [a - kx, b],
          [-a + kx, b], [-a, b - kz], [-a, -b + kz], [-a + kx, -b],
        ];
      };
      const top = ring(wt, dt), bot = ring(wb, db);
      const pos: number[] = [];
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        const a = top[i], b = top[j], c = bot[j], d = bot[i];
        pos.push(a[0], h / 2, a[1], c[0], -h / 2, c[1], d[0], -h / 2, d[1]);
        pos.push(a[0], h / 2, a[1], b[0], h / 2, b[1], c[0], -h / 2, c[1]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      g.computeVertexNormals();          // non-indexed => per-face normals (flat, chunky)
      return g;
    });
  },
};

/** Accumulates transformed, vertex-coloured primitives and bakes one geometry. */
export class GeoMerge {
  private px: number[] = [];
  private nx: number[] = [];
  private cx: number[] = [];

  add(geo: THREE.BufferGeometry, o: AddOpts): this {
    const g = geo; // never mutated below — we transform into our own arrays
    const pattr = g.getAttribute('position') as THREE.BufferAttribute | undefined;
    const nattr = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!pattr) return this;

    _euler.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _quat.setFromEuler(_euler);
    _pos.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
    const s = o.scale ?? 1;
    _scl.set(o.sx ?? s, o.sy ?? s, o.sz ?? s);
    _mat.compose(_pos, _quat, _scl);

    _col.setHex(o.color, THREE.SRGBColorSpace);
    const sh = o.shade ?? 1;
    tmpColor.r = _col.r * sh; tmpColor.g = _col.g * sh; tmpColor.b = _col.b * sh;

    const n = pattr.count;
    for (let i = 0; i < n; i++) {
      _v0.fromBufferAttribute(pattr, i).applyMatrix4(_mat);
      this.px.push(_v0.x, _v0.y, _v0.z);
      if (nattr) {
        // normals: rotation+uniform scale only (our parts never shear)
        _v1.fromBufferAttribute(nattr, i).applyQuaternion(_quat).normalize();
        this.nx.push(_v1.x, _v1.y, _v1.z);
      } else {
        this.nx.push(0, 1, 0);
      }
      this.cx.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
    return this;
  }

  get vertexCount(): number { return this.px.length / 3; }

  /** Bakes the geometry. `pivot` shifts all vertices so the mesh's origin is there. */
  build(pivot?: [number, number, number]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const [ox, oy, oz] = pivot ?? [0, 0, 0];
    const pos = new Float32Array(this.px.length);
    for (let i = 0; i < this.px.length; i += 3) {
      pos[i] = this.px[i] - ox;
      pos[i + 1] = this.px[i + 1] - oy;
      pos[i + 2] = this.px[i + 2] - oz;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nx), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.cx), 3));
    g.computeBoundingSphere();
    return g;
  }
}

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();

/** One shared vertex-coloured Lambert for every character in the valley. */
export function charMaterial(): THREE.MeshLambertMaterial { return vertexColorMaterial(); }

/** Convenience: mesh from a merge, optionally offset by a pivot. */
export function meshFrom(merge: GeoMerge, pivot?: [number, number, number]): THREE.Mesh {
  const m = new THREE.Mesh(merge.build(pivot), charMaterial());
  if (pivot) m.position.set(pivot[0], pivot[1], pivot[2]);
  m.matrixAutoUpdate = true;
  return m;
}

export type RigKind = 'human' | 'kobold' | 'wolf';

/** Animatable handles returned by every builder. */
export interface Rig {
  kind: RigKind;
  root: THREE.Group;
  /** merged static body */
  body: THREE.Mesh;
  /** optional swinging parts (pivot already at the joint) */
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  /** quadruped leg pairs (front/back), pivot at the hip */
  legF?: THREE.Object3D;
  legB?: THREE.Object3D;
  tail?: THREE.Object3D;
  head?: THREE.Object3D;
  /** emissive candle (kobolds) — light handled by EnemySystem */
  candle?: THREE.Object3D;
  /** total height in metres, used for nameplate/label anchors */
  height: number;
}

/**
 * Part-animation driver (no bones): bob + lean while moving, arm swing, wolf gait,
 * attack arm raise, death collapse. Allocation-free.
 */
export function animateRig(
  rig: Rig, t: number, speed: number, phase: number,
  opt?: { attack?: number; dead?: number; flee?: boolean; gesture?: number },
): void {
  const moving = speed > 0.05;
  const freq = rig.kind === 'wolf' ? 7.5 : 6.2;
  const amp = moving ? Math.min(1, speed / 4) : 0.16;
  const s = Math.sin(t * freq + phase);
  const root = rig.root;

  if (opt?.dead !== undefined) {
    // collapse: fall over + sink slightly, no limb motion
    const d = Math.min(1, opt.dead);
    root.rotation.x = -1.45 * d;
    root.position.y -= 0;
    if (rig.armL) rig.armL.rotation.x = 0.6 * d;
    if (rig.armR) rig.armR.rotation.x = -0.5 * d;
    if (rig.legF) rig.legF.rotation.x = 0.55 * d;
    if (rig.legB) rig.legB.rotation.x = -0.35 * d;
    if (rig.tail) rig.tail.rotation.x = 0.4;
    return;
  }
  root.rotation.x = 0;

  const bob = moving ? Math.abs(Math.sin(t * freq + phase)) * 0.055 * amp : Math.sin(t * 1.6 + phase) * 0.012;
  rig.body.position.y = (rig.kind === 'wolf' ? 0 : 0) + bob;

  if (moving) root.rotation.z = Math.sin(t * freq * 0.5 + phase) * 0.045 * amp;
  else root.rotation.z = 0;

  if (rig.kind === 'wolf') {
    const g = opt?.flee ? 1.5 : 1;
    if (rig.legF) rig.legF.rotation.x = s * 0.62 * amp * g;
    if (rig.legB) rig.legB.rotation.x = -s * 0.62 * amp * g;
    if (rig.tail) {
      rig.tail.rotation.y = s * 0.24 * (moving ? 1 : 0.35);
      rig.tail.rotation.x = -0.25 - (moving ? 0.15 : 0) ;
    }
    if (rig.head) rig.head.rotation.x = -0.06 + s * 0.05 * amp;
    return;
  }

  // humanoid: arms swing (opposed), attack = right arm raises & slashes
  const atk = opt?.attack ?? 0;
  if (atk > 0) {
    const k = atk; // 0..1 through the swing
    const swing = k < 0.35 ? -(k / 0.35) * 1.9 : -1.9 + ((k - 0.35) / 0.65) * 2.8;
    if (rig.armR) rig.armR.rotation.x = swing;
    if (rig.armL) rig.armL.rotation.x = 0.35 * (1 - k);
    if (rig.head) rig.head.rotation.y = 0.12 * (1 - k);
  } else {
    if (rig.armR) rig.armR.rotation.x = -s * 0.52 * amp + (opt?.gesture ?? 0) * -0.7;
    if (rig.armL) rig.armL.rotation.x = s * 0.52 * amp;
    if (rig.head) {
      rig.head.rotation.x = Math.sin(t * 0.9 + phase) * 0.05;
      rig.head.rotation.y = Math.sin(t * 0.37 + phase * 1.7) * 0.16;
    }
  }
}

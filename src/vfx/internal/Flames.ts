/**
 * FlameField — torch / lantern / brazier billboards.
 *
 * All flames live in ONE InstancedMesh (1 draw call for up to 16 anchors). The flicker is
 * a 2-frame canvas flipbook advanced at 8 Hz through material.map.offset.x (so every flame
 * shares the same material and the same tiny texture) plus a per-flame sine on scale.
 *
 * Anchors are arbitrary Object3Ds (a gate post, a mine beam, a bell-tower bracket): each
 * frame we read anchor world position + a caller-supplied local offset, then billboard the
 * instance around Y toward the camera. Detaching compacts the arrays.
 */
import * as THREE from 'three';
import { flameTexture } from './Textures';

export interface FlameHandle {
  /** instance slot (-1 after detach) */
  readonly slot: number;
  detach(): void;
}

export interface FlameOptions {
  /** offset in the anchor's local space (metres) */
  offset?: THREE.Vector3;
  /** flame height in metres (width follows the art's aspect) */
  scale?: number;
  /** 0..1 randomness seed for the flicker phase */
  phase?: number;
}

const ART_ASPECT = 0.5; // 32 px wide x 64 px tall art (per frame: 32x64 -> half of the 64x64 atlas)

interface FlameSlot {
  anchor: THREE.Object3D;
  offset: THREE.Vector3;
  scale: number;
  phase: number;
}

export class FlameField {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private slots: FlameSlot[] = [];
  private mat: THREE.MeshBasicMaterial;
  private tex: THREE.Texture;
  private geo: THREE.PlaneGeometry;
  private frame = -1;
  /** scratch */
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(capacity = 16) {
    this.capacity = Math.max(1, capacity | 0);
    this.tex = flameTexture();
    this.tex.repeat.set(0.5, 1); // flipbook: each frame owns half the atlas
    this.geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    this.geo.translate(0, 0.5, 0); // grow upward from the instance origin
    this.mat = new THREE.MeshBasicMaterial({
      name: 'vfx.flame',
      map: this.tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.capacity);
    this.mesh.name = 'vfx.flames';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 6;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i++) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = 0;
  }

  get count(): number { return this.slots.length; }

  attach(anchor: THREE.Object3D, opts?: FlameOptions): FlameHandle {
    if (this.slots.length >= this.capacity) {
      // graceful overflow: reuse slot 0's matrix but hand back a no-op handle
      console.warn('[vfx] flame capacity reached — attach ignored');
      return { slot: -1, detach(): void { /* nothing */ } };
    }
    const slot: FlameSlot = {
      anchor,
      offset: opts?.offset ? opts.offset.clone() : new THREE.Vector3(0, 0, 0),
      scale: opts?.scale ?? 1.0,
      phase: opts?.phase ?? Math.random(),
    };
    this.slots.push(slot);
    this.mesh.count = this.slots.length;
    const self = this;
    // Slots are swap-compacted on detach, so the index is always resolved by record identity:
    // a handle can never orphan an instance.
    return {
      get slot(): number { return self.slots.indexOf(slot); },
      detach(): void {
        const at = self.slots.indexOf(slot);
        if (at < 0) return;
        const last = self.slots.pop();
        if (at < self.slots.length && last !== undefined) self.slots[at] = last;
        self.mesh.count = self.slots.length;
        if (self.slots.length === 0) self.mesh.visible = false;
      },
    };
  }

  update(dt: number, now: number, camera: THREE.Camera): void {
    void dt;
    const n = this.slots.length;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    // 8 Hz two-frame flipbook
    const f = Math.floor(now * 8) & 1;
    if (f !== this.frame) {
      this.frame = f;
      this.tex.offset.x = f * 0.5;
    }
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < n; i++) {
      const s = this.slots[i];
      this.v.copy(s.offset);
      s.anchor.localToWorld(this.v);
      const yaw = Math.atan2(cx - this.v.x, cz - this.v.z);
      this.q.setFromAxisAngle(this.up, yaw);
      const ph = s.phase * 6.2831;
      const fl = 1 + 0.13 * Math.sin(now * 7.3 + ph) + 0.07 * Math.sin(now * 13.9 + ph * 2.1);
      const h = s.scale * fl;
      this.s.set(h * ART_ASPECT, h, 1);
      this.m.compose(this.v, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.slots.length = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.slots.length = 0;
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

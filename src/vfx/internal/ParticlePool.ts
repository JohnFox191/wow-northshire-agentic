/**
 * ParticlePool — the ONE point-sprite system shared by every VFX emitter in src/vfx.
 *
 * Design notes (perf contract from the 3c brief):
 *  - a single THREE.Points + single BufferGeometry + single material  =>  exactly 1 draw call
 *    for sparks, dust, level-up sparkles, the quest spiral and the ambient pollen motes.
 *  - fixed capacity (default 220) with a free-list; nothing is ever allocated per frame and
 *    nothing is ever resized. Dead slots stay in the buffer with size/alpha 0 and are
 *    collapsed by the vertex shader, so no compaction pass is needed.
 *  - per-particle CPU state lives in flat Float32Arrays; only 4 typed attributes are
 *    re-uploaded per frame (~7 KB at 220 particles).
 *  - one tiny canvas sprite texture for all kinds (see Textures.sparkTexture).
 */
import * as THREE from 'three';

/** Particle categories — used for per-emitter budgets (sparks get 60 of the 220 slots). */
export const PK = {
  Spark: 0,
  Dust: 1,
  Rise: 2,
  Mote: 3,
} as const;
export type PKind = (typeof PK)[keyof typeof PK];
export const PK_COUNT = 4;

export interface ParticleSpawn {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** linear-space rgb (a THREE.Color works as-is) */
  r: number; g: number; b: number;
  /** metres at birth / at death */
  size: number; sizeEnd: number;
  /** seconds */
  life: number;
  /** m/s^2 applied to vy (negative = falls) */
  grav: number;
  /** per-second velocity damping coefficient */
  drag: number;
  /** fraction of lifetime spent fading in (0 = instantly bright) */
  fadeIn: number;
  /** hard floor: particle stops bouncing below this world Y (use -1e8 to disable) */
  floorY: number;
  kind: PKind;
}

const VERT = /* glsl */ `
attribute vec3 aPColor;
attribute float aPSize;
attribute float aPAlpha;
uniform float uPixel;
varying vec3 vC;
varying float vA;
void main() {
  vC = aPColor;
  vA = aPAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(0.08, -mv.z);
  gl_PointSize = clamp(aPSize * uPixel / d, 0.0, 72.0);
  gl_Position = projectionMatrix * mv;
  // fully dead / invisible sprites are pushed off-screen instead of rasterised
  if (aPAlpha <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec3 vC;
varying float vA;
void main() {
  float m = texture2D(uMap, gl_PointCoord).a;
  float a = m * vA;
  if (a <= 0.004) discard;
  gl_FragColor = vec4(vC, a);
  #include <colorspace_fragment>
}
`;

export class ParticlePool {
  readonly capacity: number;
  readonly points: THREE.Points;
  readonly uniforms: { uMap: { value: THREE.Texture }; uPixel: { value: number } };

  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private aPos: THREE.BufferAttribute;
  private aCol: THREE.BufferAttribute;
  private aSize: THREE.BufferAttribute;
  private aAlpha: THREE.BufferAttribute;

  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private a0: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private fade: Float32Array;
  private floor: Float32Array;
  private active: Uint8Array;
  private kind: Uint8Array;
  private free: Int32Array;
  private top: number;
  private live = 0;
  private counts = new Int32Array(PK_COUNT);

  constructor(capacity: number, map: THREE.Texture) {
    this.capacity = Math.max(16, capacity | 0);
    const n = this.capacity;

    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vz = new Float32Array(n);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.fade = new Float32Array(n);
    this.floor = new Float32Array(n);
    this.active = new Uint8Array(n);
    this.kind = new Uint8Array(n);
    this.free = new Int32Array(n);
    for (let i = 0; i < n; i++) this.free[i] = n - 1 - i; // pop order 0,1,2,...
    this.top = n;

    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const alpha = new Float32Array(n);

    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(pos, 3);
    this.aCol = new THREE.BufferAttribute(col, 3);
    this.aSize = new THREE.BufferAttribute(size, 1);
    this.aAlpha = new THREE.BufferAttribute(alpha, 1);
    for (const a of [this.aPos, this.aCol, this.aSize, this.aAlpha]) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.aPos);
    this.geo.setAttribute('aPColor', this.aCol);
    this.geo.setAttribute('aPSize', this.aSize);
    this.geo.setAttribute('aPAlpha', this.aAlpha);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.uniforms = { uMap: { value: map }, uPixel: { value: 700 } };
    this.mat = new THREE.ShaderMaterial({
      name: 'vfx.particles',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.name = 'vfx.particles';
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.visible = false;
    this.points.matrixAutoUpdate = false;
  }

  get aliveCount(): number { return this.live; }
  get freeSlots(): number { return this.top; }
  kindCount(k: PKind): number { return this.counts[k]; }
  isAlive(i: number): boolean { return i >= 0 && this.active[i] === 1; }

  /** Returns the slot index, or -1 when the pool is saturated (callers must tolerate that). */
  spawn(p: ParticleSpawn): number {
    if (this.top === 0) return -1;
    const i = this.free[--this.top];
    this.active[i] = 1;
    this.kind[i] = p.kind;
    this.counts[p.kind]++;
    this.live++;
    const P = this.aPos.array as Float32Array;
    P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
    const C = this.aCol.array as Float32Array;
    C[i * 3] = p.r; C[i * 3 + 1] = p.g; C[i * 3 + 2] = p.b;
    this.vx[i] = p.vx; this.vy[i] = p.vy; this.vz[i] = p.vz;
    this.life[i] = p.life; this.maxLife[i] = p.life;
    this.s0[i] = p.size; this.s1[i] = p.sizeEnd;
    this.a0[i] = 1;
    this.grav[i] = p.grav; this.drag[i] = p.drag;
    this.fade[i] = p.fadeIn > 0 ? Math.min(0.9, p.fadeIn) : 0.0001;
    this.floor[i] = p.floorY;
    const S = this.aSize.array as Float32Array;
    const A = this.aAlpha.array as Float32Array;
    S[i] = p.size; A[i] = 0;
    return i;
  }

  /** Kills a slot early (used when recycling the ambient mote slots). */
  kill(i: number): void {
    if (i < 0 || this.active[i] === 0) return;
    this.active[i] = 0;
    this.counts[this.kind[i]]--;
    this.live--;
    const A = this.aAlpha.array as Float32Array;
    const S = this.aSize.array as Float32Array;
    A[i] = 0; S[i] = 0;
    this.free[this.top++] = i;
  }

  /** pixelScale = drawingBufferHeight * 0.5 / tan(fov/2) — pass it in, we never read the camera. */
  update(dt: number, pixelScale: number): void {
    this.uniforms.uPixel.value = pixelScale;
    if (this.live === 0) {
      if (this.points.visible) this.points.visible = false;
      return;
    }
    const P = this.aPos.array as Float32Array;
    const S = this.aSize.array as Float32Array;
    const A = this.aAlpha.array as Float32Array;
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      let l = this.life[i] - dt;
      if (l <= 0) { this.kill(i); continue; }
      this.life[i] = l;
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      let vyv = this.vy[i] + this.grav[i] * dt;
      let vxv = this.vx[i];
      let vzv = this.vz[i];
      let f = 1 - this.drag[i] * dt;
      if (f < 0) f = 0;
      vxv *= f; vyv *= f; vzv *= f;
      x += vxv * dt; y += vyv * dt; z += vzv * dt;
      const fl = this.floor[i];
      if (fl > -1e7 && y < fl) {
        y = fl;
        vyv = -vyv * 0.32;
        vxv *= 0.55; vzv *= 0.55;
      }
      this.vx[i] = vxv; this.vy[i] = vyv; this.vz[i] = vzv;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      const ml = this.maxLife[i];
      const t = 1 - l / ml; // 0 -> birth, 1 -> death
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const fin = t / this.fade[i];
      A[i] = this.a0[i] * (fin < 1 ? fin : 1) * (1 - t);
    }
    this.aPos.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.points.visible = true;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i]) this.kill(i);
    }
    this.points.visible = false;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    const m = this.uniforms.uMap.value;
    if (m && m.dispose) m.dispose();
  }
}

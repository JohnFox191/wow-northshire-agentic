/**
 * GroundRing — expanding shockwave rings that lie ON the terrain.
 *
 * Why this is not an instanced decal (the shape `LevelUpFx` and `VfxSystem` use for their ring):
 * Northshire is full of slopes, and a ring built as one flat quad at the caster's `heightAt` floats
 * over the hill on its far side and buries itself in the one on its near side — the exact defect
 * class the round-3 review files against ground decals. So every vertex here is positioned from
 * `game.world.heightAt(x, z)` on every frame it is alive: the band conforms to the ground it is
 * running across, uphill and down, for its whole expansion.
 *
 * Cost is deliberately fixed and tiny: `slots` concurrent rings × `segs` angular steps × 3 radial
 * vertices, all in flat typed arrays rewritten in place. Expired slots collapse to a point
 * (zero-area triangles rasterise nothing) and the mesh hides itself when no ring is alive, so the
 * resting cost is zero draw calls. One mesh === one draw call for all rings at once.
 */
import * as THREE from 'three';

/** Radial fractions of the live radius: trailing inner edge, mid band, leading rim. */
const FR = [0.46, 0.78, 1.0];
/** Brightness weight per radial fraction — the rim carries the ring. */
const FA = [0.14, 0.52, 1.0];

export interface RingSpawn {
  /** ground centre */
  x: number; z: number;
  /** radius at birth and at death, metres */
  r0: number; r1: number;
  /** seconds */
  life: number;
  color: THREE.Color;
  baseAlpha?: number;
  /** radians of angular offset, so repeated rings do not share a seam */
  spin?: number;
  /** metres the band floats above the sampled ground (keep small — it is a ground effect) */
  lift?: number;
}

const VERT = /* glsl */ `
attribute float aA;      // per-vertex alpha, rewritten every frame
attribute float aU;      // radial fraction (0 inner, 1 rim): constant
attribute vec3 aColor;   // this ring's tint
varying float vA;
varying float vU;
varying vec2 vUvw;
varying vec3 vC;
void main() {
  vA = aA;
  vU = aU;
  vC = aColor;
  vUvw = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
varying float vA;
varying float vU;
varying vec2 vUvw;
varying vec3 vC;
void main() {
  // A touch of angular shimmer keeps a slow-expanding ring from reading as a flat sticker.
  float flick = 0.9 + 0.1 * sin(vUvw.x * 46.0 + uTime * 7.0);
  float a = vA * flick;
  if (a <= 0.006) discard;
  // The rim whitens whatever it carries: a gold shout rim goes white-hot, a dust ring goes pale.
  vec3 col = mix(vC, vec3(1.0, 0.97, 0.88), pow(vU, 3.0) * 0.8);
  gl_FragColor = vec4(col * (0.75 + 0.7 * vA), a);
  #include <colorspace_fragment>
}
`;

type HeightAt = (x: number, z: number) => number;

export class GroundRing {
  readonly mesh: THREE.Mesh;

  private readonly slots: number;
  private readonly segs: number;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly alpha: Float32Array;
  private readonly tint: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly tintAttr: THREE.BufferAttribute;

  // Per-slot state, flat on purpose: one object per spawn would allocate during a fight.
  private cx = new Float32Array(8);
  private cz = new Float32Array(8);
  private r0 = new Float32Array(8);
  private r1 = new Float32Array(8);
  private t0 = new Float32Array(8);
  private life = new Float32Array(8);
  private base = new Float32Array(8);
  private spin = new Float32Array(8);
  private lift = new Float32Array(8);
  private cr = new Float32Array(8);
  private cg = new Float32Array(8);
  private cb = new Float32Array(8);
  private live = new Uint8Array(8);
  private cursor = 0;
  private liveCount = 0;

  constructor(slots = 3, segs = 40) {
    this.slots = Math.min(8, Math.max(1, slots));
    this.segs = Math.max(8, segs);
    const verts = this.slots * this.segs * 3;

    this.pos = new Float32Array(verts * 3);
    this.alpha = new Float32Array(verts);
    this.tint = new Float32Array(verts * 3);
    const u = new Float32Array(verts);
    const uv = new Float32Array(verts * 2);
    for (let s = 0; s < this.slots; s++) {
      for (let i = 0; i < this.segs; i++) {
        for (let f = 0; f < 3; f++) {
          const v = (s * this.segs + i) * 3 + f;
          u[v] = FR[f];
          uv[v * 2] = i / this.segs;
          uv[v * 2 + 1] = FR[f];
        }
      }
    }

    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1);
    this.tintAttr = new THREE.BufferAttribute(this.tint, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.tintAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aA', this.alphaAttr);
    this.geo.setAttribute('aColor', this.tintAttr);
    this.geo.setAttribute('aU', new THREE.BufferAttribute(u, 1));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

    const idx = new Uint16Array(this.slots * this.segs * 2 * 6);
    let o = 0;
    for (let s = 0; s < this.slots; s++) {
      for (let i = 0; i < this.segs; i++) {
        const cur = i * 3;
        const nxt = ((i + 1) % this.segs) * 3;
        for (let f = 0; f < 2; f++) {
          const a = s * this.segs * 3 + cur + f;
          const b = s * this.segs * 3 + cur + f + 1;
          const c = s * this.segs * 3 + nxt + f + 1;
          const d = s * this.segs * 3 + nxt + f;
          idx[o++] = a; idx[o++] = b; idx[o++] = c;
          idx[o++] = a; idx[o++] = c; idx[o++] = d;
        }
      }
    }
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.mat = new THREE.ShaderMaterial({
      name: 'juice.groundRing',
      uniforms: { uTime: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'juice.groundRing';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    for (let s = 0; s < this.slots; s++) this.collapse(s);
  }

  get activeCount(): number { return this.liveCount; }

  /** Takes the next slot (round-robin: an older ring is cut short rather than queued). */
  spawn(r: RingSpawn, now: number): void {
    const s = this.cursor;
    this.cursor = (this.cursor + 1) % this.slots;
    if (!this.live[s]) this.liveCount++;
    this.live[s] = 1;
    this.cx[s] = r.x; this.cz[s] = r.z;
    this.r0[s] = Math.max(0.05, r.r0);
    this.r1[s] = Math.max(r.r0 + 0.2, r.r1);
    this.t0[s] = now;
    this.life[s] = Math.max(0.05, r.life);
    this.base[s] = r.baseAlpha ?? 0.85;
    this.spin[s] = r.spin ?? Math.random() * 6.2831;
    this.lift[s] = r.lift ?? 0.055;
    this.cr[s] = r.color.r; this.cg[s] = r.color.g; this.cb[s] = r.color.b;
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  /** Rewrites every live ring against the terrain. Called once per frame. */
  update(now: number, heightAt: HeightAt): void {
    this.mat.uniforms.uTime.value = now;
    let any = false;
    for (let s = 0; s < this.slots; s++) {
      if (!this.live[s]) continue;
      const age = now - this.t0[s];
      const life = this.life[s];
      if (age >= life) {
        this.live[s] = 0;
        this.liveCount--;
        this.collapse(s);
        continue;
      }
      any = true;
      const k = age / life;
      const ease = 1 - (1 - k) * (1 - k);              // fast out, easing to a stop
      const radius = this.r0[s] + (this.r1[s] - this.r0[s]) * ease;
      const fade = 1 - k;
      const ringA = this.base[s] * fade * (0.4 + 0.6 * fade);
      const cx = this.cx[s], cz = this.cz[s];
      const vb = s * this.segs * 3;
      for (let i = 0; i < this.segs; i++) {
        const th = this.spin[s] + (i / this.segs) * Math.PI * 2;
        const cth = Math.cos(th), sth = Math.sin(th);
        for (let f = 0; f < 3; f++) {
          const v = vb + i * 3 + f;
          const rad = FR[f] * radius;
          const x = cx + cth * rad;
          const z = cz + sth * rad;
          this.pos[v * 3] = x;
          this.pos[v * 3 + 1] = heightAt(x, z) + this.lift[s];
          this.pos[v * 3 + 2] = z;
          this.alpha[v] = ringA * FA[f];
          this.tint[v * 3] = this.cr[s];
          this.tint[v * 3 + 1] = this.cg[s];
          this.tint[v * 3 + 2] = this.cb[s];
        }
      }
    }
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.tintAttr.needsUpdate = true;
    this.mesh.visible = any;
  }

  clear(): void {
    for (let s = 0; s < this.slots; s++) { this.live[s] = 0; this.collapse(s); }
    this.liveCount = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }

  /** Zero-area geometry: an idle slot must cost nothing at the rasteriser on a SwiftShader box. */
  private collapse(s: number): void {
    const vb = s * this.segs * 3;
    for (let v = 0; v < this.segs * 3; v++) {
      const g = (vb + v) * 3;
      // every vertex of the slot on one point ⇒ zero-area triangles, so nothing rasterises
      this.pos[g] = 0; this.pos[g + 1] = -50; this.pos[g + 2] = 0;
      this.alpha[vb + v] = 0;
    }
  }
}

/**
 * Batch — a pooled, GPU-faded instance group for the flat/glowy quads that are NOT point
 * sprites (mob hit-flash, sword arc trail, kill stain decal).
 *
 * One Batch === one InstancedMesh === one draw call, no matter how many of its slots are
 * alive. Fade is evaluated in the vertex shader from (startTime, life) instanced attributes,
 * so spawning/aging costs zero CPU beyond the single matrix write at spawn time, and dead
 * slots are collapsed out of the clip volume rather than rasterised.
 *
 * Bodies of fragment shaders are supplied per effect and may use:
 *   vUv (vec2), vK (0..1 age), vAlpha (pre-windowed base alpha * fade-out), vColor (vec3),
 *   uTime (float) plus whatever extra uniforms the caller registers.
 */
import * as THREE from 'three';

export interface BatchOptions {
  capacity: number;
  /** unit-ish geometry, already oriented the way the effect wants it */
  geometry: THREE.BufferGeometry;
  /** main() body of the fragment shader */
  fragment: string;
  uniforms?: Record<string, THREE.IUniform>;
  blending?: THREE.Blending;
  depthTest?: boolean;
  depthWrite?: boolean;
  side?: THREE.Side;
  renderOrder?: number;
  polygonOffset?: number;
  name?: string;
}

const VERT = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aFade;   // x = start time, y = life (seconds)
attribute vec2 aParams; // x = base alpha, y = free knob
uniform float uTime;
varying vec2 vUv;
varying float vK;
varying float vAlpha;
varying vec3 vColor;
varying float vParam2;
void main() {
  vUv = uv;
  vColor = aColor;
  vParam2 = aParams.y;
  float age = uTime - aFade.x;
  float live = step(0.0, age) * step(age, aFade.y);
  vK = clamp(age / max(aFade.y, 0.0001), 0.0, 1.0);
  vAlpha = aParams.x * (1.0 - vK) * live;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  if (live < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
}
`;

/**
 * The mirror of VERT's varyings, prepended to every effect's fragment body. A raw
 * ShaderMaterial gets no automatic `..._pars_fragment` chunk, so a body that forgot these
 * fails to link on the real GPU while typechecking perfectly in TypeScript — which is exactly
 * what the SwiftShader probe in NOTES_INTEGRATION.md caught.
 */
const FRAG_PARS = /* glsl */ `
varying vec2 vUv;
varying float vK;
varying float vAlpha;
varying vec3 vColor;
varying float vParam2;
`;

export class Batch {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  readonly uniforms: Record<string, THREE.IUniform>;

  private mat: THREE.ShaderMaterial;
  private colAttr: THREE.InstancedBufferAttribute;
  private fadeAttr: THREE.InstancedBufferAttribute;
  private paramAttr: THREE.InstancedBufferAttribute;
  private cursor = 0;
  private fadeArr: Float32Array;
  private now = 0;
  private live = 0;
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(o: BatchOptions) {
    this.capacity = Math.max(1, o.capacity | 0);
    const n = this.capacity;
    const geo = o.geometry;
    this.fadeArr = new Float32Array(n * 2);
    this.colAttr = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.fadeAttr = new THREE.InstancedBufferAttribute(this.fadeArr, 2);
    this.paramAttr = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.fadeAttr.setUsage(THREE.DynamicDrawUsage);
    this.paramAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('aFade', this.fadeAttr);
    geo.setAttribute('aParams', this.paramAttr);

    this.uniforms = { uTime: { value: 0 }, ...(o.uniforms ?? {}) };
    this.mat = new THREE.ShaderMaterial({
      name: o.name ?? 'vfx.batch',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: `uniform float uTime;\n${FRAG_PARS}\n${o.fragment}`,
      transparent: true,
      depthTest: o.depthTest ?? true,
      depthWrite: o.depthWrite ?? false,
      blending: o.blending ?? THREE.AdditiveBlending,
      side: o.side ?? THREE.FrontSide,
      fog: false,
      polygonOffset: o.polygonOffset !== undefined,
      polygonOffsetFactor: o.polygonOffset ?? 0,
      polygonOffsetUnits: o.polygonOffset ?? 0,
    });

    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.name = (o.name ?? 'vfx.batch') + '.mesh';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = o.renderOrder ?? 7;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.zero);
    this.mesh.instanceMatrix.needsUpdate = true;
    // start every slot expired so nothing renders before its first spawn
    for (let i = 0; i < n; i++) this.fadeArr[i * 2] = -1e6;
    this.fadeAttr.needsUpdate = true;
  }

  /** Writes one slot (round-robin, oldest is silently recycled). Returns the slot index. */
  spawn(matrix: THREE.Matrix4, color: THREE.Color, start: number, life: number, baseAlpha = 1, knob = 0): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.mesh.setMatrixAt(i, matrix);
    const C = this.colAttr.array as Float32Array;
    C[i * 3] = color.r; C[i * 3 + 1] = color.g; C[i * 3 + 2] = color.b;
    this.fadeArr[i * 2] = start;
    this.fadeArr[i * 2 + 1] = life;
    const P = this.paramAttr.array as Float32Array;
    P[i * 2] = baseAlpha; P[i * 2 + 1] = knob;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.fadeAttr.needsUpdate = true;
    this.paramAttr.needsUpdate = true;
    return i;
  }

  /** Per-frame matrix overwrite (needed by camera-facing billboards). */
  setMatrix(slot: number, matrix: THREE.Matrix4): void {
    this.mesh.setMatrixAt(slot, matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Advances uTime and hides the whole draw call when nothing is alive. */
  update(now: number): void {
    this.now = now;
    this.uniforms.uTime.value = now;
    let live = 0;
    for (let i = 0; i < this.capacity; i++) {
      const age = now - this.fadeArr[i * 2];
      if (age >= 0 && age <= this.fadeArr[i * 2 + 1]) live++;
    }
    this.live = live;
    this.mesh.visible = live > 0;
  }

  get aliveCount(): number { return this.live; }
  get timeNow(): number { return this.now; }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) this.fadeArr[i * 2] = -1e6;
    this.fadeAttr.needsUpdate = true;
    this.mesh.visible = false;
    this.live = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    for (const key of Object.keys(this.uniforms)) {
      const v = this.uniforms[key].value;
      if (v && v.isTexture) v.dispose();
    }
  }
}

/** Flat-lying unit quad (u along local X, v along local Z) for ground decals / arc sweeps. */
export function flatQuad(w: number, d: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, d, 1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Upright unit quad facing +Z, centred at its own origin — for camera-facing billboards. */
export function upQuad(w: number, h: number): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(w, h, 1, 1);
}

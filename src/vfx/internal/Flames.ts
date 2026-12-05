/**
 * FlameField — torch / lantern / brazier billboards.
 *
 * All flames live in ONE InstancedMesh (1 draw call for up to 16 anchors). Animation is
 * fully GPU-side: a per-instance phase attribute drives a 3-frame canvas flipbook
 * (sampled via a per-vertex u offset — independent frame per torch), plus tip sway,
 * vertical flicker and brightness shimmer in the vertex/fragment shaders. Two flames
 * anchored side by side NEVER blink in lockstep, which the old shared material.offset.x
 * flipbook could not avoid. Zero per-frame uniforms beyond a single uTime float.
 *
 * Anchors are arbitrary Object3Ds (a gate post, a mine beam, a bell-tower bracket): each
 * frame we read anchor world position + a caller-supplied local offset, then billboard the
 * instance around Y toward the camera. Detaching swap-compacts the arrays AND the phase
 * attribute so a handle can never orphan an instance.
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

const ART_ASPECT = 0.5; // per-frame art is 32 px wide x 64 px tall (frames sit side-by-side)
const FRAMES = 3;

const VERT = /* glsl */ `
attribute vec2 aF;      // x = phase 0..1, y = tint 0..1 (per-instance personality)
uniform float uTime;
varying vec2 vUvv;
varying vec2 vFu;       // x = flipbook u slot, y = brightness shimmer
void main() {
  float ph = aF.x * 6.283185;
  vec3 p = position;    // geometry grows +y from its origin => y == "height along flame"
  // tip sway anchored at the base, two cheap sines (quadratic weight = no base wiggle)
  p.x += 0.09 * sin(uTime * 3.4 + ph) * p.y * p.y;
  p.x += 0.05 * sin(uTime * 6.1 + ph * 2.3) * p.y;
  p.y *= 1.0 + 0.12 * sin(uTime * 7.7 + ph * 1.7) + 0.06 * sin(uTime * 12.3 + ph);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vUvv = uv;
  // per-torch flipbook: independent frame rate + start frame per anchor
  float f = floor(mod(uTime * (6.5 + 3.0 * aF.y) + aF.x * 7.0, ${FRAMES}.0));
  vFu.x = f / ${FRAMES}.0;
  vFu.y = (0.84 + 0.16 * sin(uTime * 9.3 + ph * 2.9)) * (0.9 + 0.2 * aF.y);
}
`;

/**
 * vUvv/vFu must be re-declared for the fragment side — a raw ShaderMaterial gets no
 * automatic varying pars (the link-failure lesson that created __probe.ts).
 */
const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUvv;
varying vec2 vFu;
void main() {
  vec4 c = texture2D(uMap, vec2(vUvv.x / ${FRAMES}.0 + vFu.x, vUvv.y));
  // L4 critic: at 1280 presentation size the old raw alpha left the flames as pale
  // grains. x1.3 (clamped) deepens the silhouette without re-introducing the additive
  // white blowout — the palette itself no longer carries white.
  float a = min(1.0, c.a * vFu.y * 1.3);
  if (a <= 0.004) discard;
  gl_FragColor = vec4(c.rgb * vFu.y, a);
  #include <colorspace_fragment>
}
`;

interface FlameSlot {
  anchor: THREE.Object3D;
  offset: THREE.Vector3;
  scale: number;
  phase: number;
  tint: number;
}

export class FlameField {
  readonly mesh: THREE.InstancedMesh;
  readonly capacity: number;
  private slots: FlameSlot[] = [];
  private mat: THREE.ShaderMaterial;
  private tex: THREE.Texture;
  private geo: THREE.PlaneGeometry;
  private fAttr: THREE.InstancedBufferAttribute;
  private fArr: Float32Array;
  /** scratch */
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(capacity = 16) {
    this.capacity = Math.max(1, capacity | 0);
    this.tex = flameTexture();
    this.geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    this.geo.translate(0, 0.5, 0); // grow upward from the instance origin
    this.fArr = new Float32Array(this.capacity * 2);
    this.fAttr = new THREE.InstancedBufferAttribute(this.fArr, 2);
    this.fAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aF', this.fAttr);
    this.mat = new THREE.ShaderMaterial({
      name: 'vfx.flame',
      uniforms: { uMap: { value: this.tex }, uTime: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      // L4 critic round 3 root-cause: with AdditiveBlending, a saturated ORANGE flame over
      // the bright sky still clipped to white (sky G/B + flame G/B > 1). NormalBlending lets
      // the alpha do the coverage and the painted palette stay the color the player sees —
      // exactly "alpha falloff instead of additive blowout".
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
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
    const phase = opts?.phase ?? Math.random();
    const slot: FlameSlot = {
      anchor,
      offset: opts?.offset ? opts.offset.clone() : new THREE.Vector3(0, 0, 0),
      scale: opts?.scale ?? 1.0,
      phase,
      // deterministic per-flame personality so every torch has its own size/rate character
      tint: (phase * 7.31) % 1,
    };
    this.slots.push(slot);
    this.writeAttr();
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
        self.writeAttr();
        self.mesh.count = self.slots.length;
        if (self.slots.length === 0) self.mesh.visible = false;
      },
    };
  }

  /** Re-flatten the per-instance (phase, tint) attribute after a slot shuffle. */
  private writeAttr(): void {
    for (let i = 0; i < this.slots.length; i++) {
      this.fArr[i * 2] = this.slots[i].phase;
      this.fArr[i * 2 + 1] = this.slots[i].tint;
    }
    this.fAttr.needsUpdate = true;
  }

  update(dt: number, now: number, camera: THREE.Camera): void {
    void dt; // macro breathing reads wall-clock `now`; per-frame dt is not needed
    const n = this.slots.length;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    this.mat.uniforms.uTime.value = now;
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < n; i++) {
      const s = this.slots[i];
      this.v.copy(s.offset);
      s.anchor.localToWorld(this.v);
      const yaw = Math.atan2(cx - this.v.x, cz - this.v.z);
      this.q.setFromAxisAngle(this.up, yaw);
      // slow macro breathing only — the fast flicker lives in the shader
      const ph = s.phase * 6.2831;
      // floor at 1.05 m so a torch flame never collapses under ~12 px at 1280 presentation
      const h = Math.max(1.05, s.scale) * (0.96 + 0.05 * Math.sin(now * 1.9 + ph));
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

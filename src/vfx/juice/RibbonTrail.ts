/**
 * RibbonTrail — the BLADE'S OWN swept surface, not a decal pinned to the chest.
 *
 * The pre-lane swing effect (src/vfx/VfxSystem.ts `ARC_FRAG`) is one instanced crescent placed at
 * `player.position + facing`, i.e. a fixed shape that reads identically whether the arm is coiled
 * over the shoulder or finished low in front, and whose plane is invented rather than measured.
 * This is the thing the lane brief says to beat: every vertex here is a REAL sampled position of
 * the weapon (`findHeroSockets().handR` → grip + tip, world space) captured during the swing
 * animation, so the ribbon IS the path the blade took. It therefore reads correctly from any
 * camera angle — overhead, from behind, from the side — and it stays glued to the weapon when the
 * hero swings while moving, while charging, or mid-jump.
 *
 * Implementation: one `THREE.Mesh`, one material, a fixed-size vertex pool. Each sample is two
 * vertices (grip, tip) and consecutive samples form one quad, so the trail is a proper triangle
 * strip through 3D space rather than a billboard. Nothing allocates after construction: samples
 * live in flat Float32Arrays, the geometry is rewritten in place, and `setDrawRange` keeps dead
 * quads out of the pipeline entirely (not merely transparent). `visible` goes false the frame the
 * last sample expires, so a quiet valley pays zero draw calls for this file.
 */
import * as THREE from 'three';

/** Pooled samples. 26 quads is ~0.5 s of a swing at 60 fps plus the subdivision inserts. */
const MAX_SAMPLES = 26;

const VERT = /* glsl */ `
attribute float aA;   // per-sample brightness (age fade * crit hotness), written every frame
attribute float aU;   // 0 at the grip, 1 at the blade tip: constant, written once
varying float vA;
varying float vU;
void main() {
  vA = aA;
  vU = aU;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
varying float vA;
varying float vU;
void main() {
  // The blade's tip travels fastest, so that is where the trail is white-hot; the grip end stays
  // a faint warm smear so the ribbon reads as a blade path and not as a flag off the shoulder.
  float tip = pow(vU, 1.6);
  float a = vA * (0.26 + 0.74 * tip);
  if (a <= 0.008) discard;
  vec3 warm = vec3(0.95, 0.72, 0.36);
  vec3 hot = vec3(1.0, 0.99, 0.96);
  vec3 col = mix(warm, hot, tip);
  gl_FragColor = vec4(col * (0.9 + 1.15 * vA), a);
  #include <colorspace_fragment>
}
`;

/**
 * A fading ribbon through sampled weapon poses. `push()` from the swing sampler, `render()` once
 * per frame; the mesh hides itself when the window is empty.
 */
export class RibbonTrail {
  readonly mesh: THREE.Mesh;

  private pos: Float32Array;
  private alpha: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private alphaAttr: THREE.BufferAttribute;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;

  /** sample ring buffer, oldest at index 0 */
  private tx = new Float32Array(MAX_SAMPLES);
  private ty = new Float32Array(MAX_SAMPLES);
  private tz = new Float32Array(MAX_SAMPLES);
  private gx = new Float32Array(MAX_SAMPLES);
  private gy = new Float32Array(MAX_SAMPLES);
  private gz = new Float32Array(MAX_SAMPLES);
  private t0 = new Float32Array(MAX_SAMPLES);
  private n = 0;

  constructor() {
    this.pos = new Float32Array(MAX_SAMPLES * 2 * 3);
    this.alpha = new Float32Array(MAX_SAMPLES * 2);
    const u = new Float32Array(MAX_SAMPLES * 2);
    for (let i = 0; i < MAX_SAMPLES; i++) {
      u[i * 2] = 1;      // even vertex = the blade tip
      u[i * 2 + 1] = 0;  // odd vertex = the grip
    }
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aA', this.alphaAttr);
    this.geo.setAttribute('aU', new THREE.BufferAttribute(u, 1));

    const idx = new Uint16Array((MAX_SAMPLES - 1) * 6);
    for (let i = 0; i < MAX_SAMPLES - 1; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 3, d = i * 2 + 2;
      const o = i * 6;
      idx[o] = a; idx[o + 1] = b; idx[o + 2] = c;
      idx[o + 3] = a; idx[o + 4] = c; idx[o + 5] = d;
    }
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.geo.setDrawRange(0, 0);

    this.mat = new THREE.ShaderMaterial({
      name: 'juice.bladeTrail',
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'juice.bladeTrail';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
  }

  /** Samples held in world space, so the mesh never moves. */
  clear(): void { this.n = 0; }

  get samples(): number { return this.n; }

  /** Appends one weapon pose (world-space tip + grip at time `t`), evicting the oldest if full. */
  push(tipX: number, tipY: number, tipZ: number, gripX: number, gripY: number, gripZ: number, t: number): void {
    if (this.n >= MAX_SAMPLES) this.shift();
    const i = this.n;
    this.tx[i] = tipX; this.ty[i] = tipY; this.tz[i] = tipZ;
    this.gx[i] = gripX; this.gy[i] = gripY; this.gz[i] = gripZ;
    this.t0[i] = t;
    this.n++;
  }

  /**
   * Writes the live window into the geometry. `life` is the sample lifetime in seconds (scale it
   * by the frame-rate life scale, or a 4 fps client never sees the swing at all), `hot` is the
   * brightness multiplier (crits run hotter per the lane brief).
   */
  render(now: number, life: number, hot: number): void {
    this.prune(now, life);
    const n = this.n;
    if (n < 2) {
      this.mesh.visible = false;
      this.geo.setDrawRange(0, 0);
      return;
    }
    for (let i = 0; i < n; i++) {
      const o = i * 6;
      this.pos[o] = this.tx[i]; this.pos[o + 1] = this.ty[i]; this.pos[o + 2] = this.tz[i];
      this.pos[o + 3] = this.gx[i]; this.pos[o + 4] = this.gy[i]; this.pos[o + 5] = this.gz[i];
      const age = now - this.t0[i];
      let k = age / life;
      if (k < 0) k = 0; else if (k > 1) k = 1;
      const f = 1 - k;
      // The newest 70 ms gets a head boost: an arc whose leading edge is not the brightest part of
      // it reads as smoke, and smoke is not a weapon trail.
      const head = age < 0.07 ? 1.55 : 1;
      const a = hot * f * f * (0.55 + 0.45 * f) * head;
      this.alpha[i * 2] = a;
      this.alpha[i * 2 + 1] = a * 0.38;
    }
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.mesh.visible = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }

  // ------------------------------------------------------------ internals

  private prune(now: number, life: number): void {
    while (this.n > 0 && now - this.t0[0] > life) this.shift();
  }

  /** Drops the oldest sample. MAX_SAMPLES is tiny, so a copyWithin shift beats a ring index.
   *  Written out longhand on purpose: an array literal here would allocate inside update(). */
  private shift(): void {
    this.tx.copyWithin(0, 1, MAX_SAMPLES);
    this.ty.copyWithin(0, 1, MAX_SAMPLES);
    this.tz.copyWithin(0, 1, MAX_SAMPLES);
    this.gx.copyWithin(0, 1, MAX_SAMPLES);
    this.gy.copyWithin(0, 1, MAX_SAMPLES);
    this.gz.copyWithin(0, 1, MAX_SAMPLES);
    this.t0.copyWithin(0, 1, MAX_SAMPLES);
    this.n = Math.max(0, this.n - 1);
  }
}

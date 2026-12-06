/**
 * LevelUpFx — the classic golden level-up moment:
 *   1. an emissive additive cylinder from feet toward the sky (canvas gold gradient,
 *      silhouette-fresnel brightened, energy bands scrolling upward) that scale-pops in 300 ms
 *      then fades over 2 s;
 *   2. a flat, canvas-painted gold shockwave band expanding outward across the ground and
 *      thinning to nothing (2 triangles — a torus would inflate its tube with the scale);
 *   3. a brief golden point light (in the scene permanently so the light count never changes
 *      mid-session, but HIDDEN at rest: three.js compiles a light into every material on
 *      VISIBILITY, not brightness, so an intensity-0 visible light cost the whole scene —
 *      see the Abbey-pose census row in playtests/round3/combat-feel-abilities/README.md).
 *
 * The 40 rising sparkle points are NOT here: VfxSystem pushes them through the shared
 * particle pool so the whole game still draws points in one call.
 */
import * as THREE from 'three';
import { PAL } from '../../data/palette';
import { pillarGradientTexture, shockRingTexture } from './Textures';

const GROW = 0.3; // seconds: scale-up
const FADE = 2.0; // seconds: fade-out
const RING = 0.85; // seconds: shockwave
const LIGHT = 1.7; // seconds: golden light pulse
const HEIGHT = 14; // metres at full growth (19 saw the beam sawn off by the viewport)
const RING_MAX = 4.4; // metres to the bright band at full expansion (L4: shrink the floor pool)
const BAND_U = 0.8; // where the canvas band crest sits, as a fraction of the quad's half-extent
const PILLAR_MAX = GROW + FADE;
const TOTAL = Math.max(PILLAR_MAX, RING, LIGHT);

const VERT = /* glsl */ `
varying vec2 vUv;
varying float vFres;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vec3 v = normalize(-mv.xyz);
  vFres = 1.0 - abs(dot(n, v));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uAlpha;
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;
varying float vFres;
void main() {
  vec4 g = texture2D(uMap, vec2(0.5, vUv.y));
  // rising energy bands (procedural, cheap)
  float band = 0.72 + 0.28 * sin((vUv.y * 7.0 - uTime * 2.1) * 6.2831);
  // L4 critic: the additive pillar over sky clipped pale-white and the hard fresnel edge
  // read as a "glowing plastic tube". NormalBlending + a CENTER-BRIGHT, edge-lifted mask
  // (Classic beams are solid gold at the core with a soft halo, not rim-lit glass).
  float fres = 0.5 + 0.5 * pow(clamp(vFres, 0.0, 1.0), 2.2);
  vec3 col = mix(uColor, g.rgb, 0.55) * (0.62 + 0.38 * g.a);
  // REINHARD tone-map the per-face alpha: DoubleSide + additive means the two cylinder
  // faces sum at the core, and raw a~0.83/face summed past 1.5 -> a white screen-wide
  // blowout (L4 critic). a/(1+a) keeps the worst-case two-face sum at ~1.0 GOLD.
  float a = g.a * band * fres * uAlpha;
  a = a / (1.0 + a);
  if (a <= 0.004) discard;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

function easeOutCubic(t: number): number { return 1 - Math.pow(1 - t, 3); }

export class LevelUpFx {
  readonly group: THREE.Group;
  readonly light: THREE.PointLight;

  private pillar: THREE.Mesh;
  private pillarMat: THREE.ShaderMaterial;
  private pillarGeo: THREE.CylinderGeometry;
  private ring: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private ringGeo: THREE.PlaneGeometry;
  private grad: THREE.Texture;
  private ringGrad: THREE.Texture;
  private t = TOTAL + 1;
  private base = new THREE.Vector3();
  private col: THREE.Color;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'vfx.levelup';
    this.group.matrixAutoUpdate = false;

    this.col = new THREE.Color(PAL.questGold);
    this.grad = pillarGradientTexture();

    this.pillarGeo = new THREE.CylinderGeometry(0.5, 1.05, 1, 18, 1, true);
    this.pillarGeo.translate(0, 0.5, 0); // grow up from the instance origin (the feet)
    this.pillarMat = new THREE.ShaderMaterial({
      name: 'vfx.levelup.pillar',
      uniforms: {
        uMap: { value: this.grad },
        uAlpha: { value: 0 },
        uTime: { value: 0 },
        uColor: { value: this.col },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      // NormalBlending (see FRAG comment): additive over sky was the pale-white clip.
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.pillar = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    this.pillar.name = 'vfx.levelup.pillar';
    this.pillar.frustumCulled = false;
    this.pillar.renderOrder = 10;
    this.pillar.visible = false;

    this.ringGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    this.ringGeo.rotateX(-Math.PI / 2); // flat on the ground, centred on the caster
    this.ringGrad = shockRingTexture();
    this.ringMat = new THREE.MeshBasicMaterial({
      name: 'vfx.levelup.ring',
      map: this.ringGrad,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
    this.ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    this.ring.name = 'vfx.levelup.ring';
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 10;
    this.ring.visible = false;

    // Added once, animated in place — but INVISIBLE at rest. The scene light count still never
    // changes (the object stays in the graph); what changes is whether three.js compiles it into
    // every material's light loop, which it decides from visibility, not intensity.
    this.light = new THREE.PointLight(PAL.questGold, 0, 26, 1.7);
    this.light.name = 'vfx.levelup.light';
    this.light.castShadow = false;
    this.light.visible = false;

    this.group.add(this.pillar);
    this.group.add(this.ring);
  }

  /** Feets-level world position of the pillar + ring. */
  get anchor(): THREE.Vector3 { return this.base; }
  get active(): boolean { return this.t <= TOTAL; }
  get progress(): number { return this.active ? this.t / TOTAL : 1; }

  trigger(pos: THREE.Vector3, _now: number): void {
    this.base.copy(pos);
    this.t = 0;
    this.pillar.visible = true;
    this.ring.visible = true;
  }

  update(dt: number, now: number): void {
    this.pillarMat.uniforms.uTime.value = now;
    if (this.t > TOTAL) {
      if (this.light.intensity !== 0) this.light.intensity = 0;
      if (this.light.visible) this.light.visible = false;   // back out of every material's light loop
      if (this.pillar.visible) { this.pillar.visible = false; this.ring.visible = false; }
      return;
    }
    this.t += dt;
    const t = this.t;

    // pillar: 300 ms pop (height + width), then 2 s fade
    const g = Math.min(1, t / GROW);
    const h = HEIGHT * (0.12 + 0.88 * easeOutCubic(g));
    const w = 0.42 + 0.62 * easeOutCubic(g) - 0.35 * Math.min(1, Math.max(0, (t - GROW) / FADE));
    this.pillar.position.set(this.base.x, this.base.y + 0.06, this.base.z);
    this.pillar.scale.set(w, h, w);
    this.pillar.rotation.y = now * 0.9;
    const fade = t < GROW ? 1 : Math.max(0, 1 - (t - GROW) / FADE);
    // peak 1.0 with NormalBlending + Reinhard: a solid GOLD column at the feet (a≈0.38
    // per face worst case), feathering with height — the pillar must COVER the hero like
    // Classic's does, not ghost behind him.
    this.pillarMat.uniforms.uAlpha.value = fade * fade * (0.5 + 0.5 * g);
    this.pillar.visible = fade > 0.001;

    // shockwave ring: a flat, canvas-textured gold band expanding outward (2 triangles)
    const rk = Math.min(1, t / RING);
    if (rk < 1) {
      const r = 0.38 + (RING_MAX - 0.38) * easeOutCubic(rk); // metres out to the bright band
      const half = r / BAND_U; // the canvas band sits at 0.82 of the quad's half-extent
      this.ring.position.set(this.base.x, this.base.y + 0.055, this.base.z);
      this.ring.scale.set(half, 1, half);
      this.ringMat.opacity = Math.pow(1 - rk, 1.4) * 0.72;
      this.ring.visible = true;
    } else {
      this.ring.visible = false;
    }

    // golden light pulse at the chest — the only window in which this light is visible at all
    const lk = Math.min(1, t / LIGHT);
    this.light.position.set(this.base.x, this.base.y + 1.25, this.base.z);
    this.light.intensity = lk < 1 ? 21 * Math.pow(1 - lk, 1.8) * Math.min(1, t / 0.06) : 0;
    this.light.visible = lk < 1;
    if (t > TOTAL - dt) { this.light.intensity = 0; this.light.visible = false; }
  }

  clear(): void {
    this.t = TOTAL + 1;
    this.pillar.visible = false;
    this.ring.visible = false;
    this.light.intensity = 0;
    this.light.visible = false;
  }

  dispose(): void {
    this.pillarGeo.dispose();
    this.pillarMat.dispose();
    this.grad.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.ringGrad.dispose();
    this.group.clear();
  }
}

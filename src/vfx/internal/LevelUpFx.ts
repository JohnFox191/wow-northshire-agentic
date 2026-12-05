/**
 * LevelUpFx — the classic golden level-up moment:
 *   1. an emissive additive cylinder from feet toward the sky (canvas gold gradient,
 *      silhouette-fresnel brightened, energy bands scrolling upward) that scale-pops in 300 ms
 *      then fades over 2 s;
 *   2. a flat torus shockwave ring expanding outward and thinning to nothing;
 *   3. a brief golden point light (kept in the scene permanently at intensity 0 so the
 *      renderer's light count never changes -> no shader recompile hitch mid-fight).
 *
 * The 40 rising sparkle points are NOT here: VfxSystem pushes them through the shared
 * particle pool so the whole game still draws points in one call.
 */
import * as THREE from 'three';
import { PAL } from '../../data/palette';
import { pillarGradientTexture } from './Textures';

const GROW = 0.3; // seconds: scale-up
const FADE = 2.0; // seconds: fade-out
const RING = 0.9; // seconds: shockwave
const LIGHT = 1.7; // seconds: golden light pulse
const HEIGHT = 19; // metres at full growth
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
  // silhouette glow: the pillar reads brightest on its edges
  float fres = pow(clamp(vFres, 0.0, 1.0), 1.25) * 0.85 + 0.15;
  float a = g.a * band * fres * uAlpha;
  if (a <= 0.004) discard;
  vec3 col = mix(uColor, g.rgb, 0.55) * (0.85 + 0.6 * g.a);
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
  private ringGeo: THREE.TorusGeometry;
  private grad: THREE.Texture;
  private t = TOTAL + 1;
  private base = new THREE.Vector3();
  private col: THREE.Color;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'vfx.levelup';
    this.group.matrixAutoUpdate = false;

    this.col = new THREE.Color(PAL.questGold);
    this.grad = pillarGradientTexture();

    this.pillarGeo = new THREE.CylinderGeometry(0.62, 1.35, 1, 18, 1, true);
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
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.pillar = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    this.pillar.name = 'vfx.levelup.pillar';
    this.pillar.frustumCulled = false;
    this.pillar.renderOrder = 10;
    this.pillar.visible = false;

    this.ringGeo = new THREE.TorusGeometry(1, 0.075, 6, 44);
    this.ringMat = new THREE.MeshBasicMaterial({
      name: 'vfx.levelup.ring',
      color: this.col,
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
    this.ring.rotation.x = -Math.PI / 2; // flat on the ground
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 10;
    this.ring.visible = false;

    // permanent light, intensity animated. Never added/removed at runtime: changing the
    // scene light count forces every material in the game to recompile.
    this.light = new THREE.PointLight(PAL.questGold, 0, 26, 1.7);
    this.light.name = 'vfx.levelup.light';
    this.light.castShadow = false;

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
      if (this.pillar.visible) { this.pillar.visible = false; this.ring.visible = false; }
      return;
    }
    this.t += dt;
    const t = this.t;

    // pillar: 300 ms pop (height + width), then 2 s fade
    const g = Math.min(1, t / GROW);
    const h = HEIGHT * (0.12 + 0.88 * easeOutCubic(g));
    const w = 0.45 + 0.85 * easeOutCubic(g) - 0.35 * Math.min(1, Math.max(0, (t - GROW) / FADE));
    this.pillar.position.set(this.base.x, this.base.y + 0.06, this.base.z);
    this.pillar.scale.set(w, h, w);
    this.pillar.rotation.y = now * 0.9;
    const fade = t < GROW ? 1 : Math.max(0, 1 - (t - GROW) / FADE);
    this.pillarMat.uniforms.uAlpha.value = fade * fade * (0.35 + 0.65 * g);
    this.pillar.visible = fade > 0.001;

    // shockwave ring
    const rk = Math.min(1, t / RING);
    if (rk < 1) {
      const r = 0.55 + 9.2 * easeOutCubic(rk);
      this.ring.position.set(this.base.x, this.base.y + 0.14, this.base.z);
      this.ring.scale.set(r, r, Math.max(0.15, 1 - rk * 0.8));
      this.ringMat.opacity = Math.pow(1 - rk, 1.6) * 0.95;
      this.ring.visible = true;
    } else {
      this.ring.visible = false;
    }

    // golden light pulse at the chest
    const lk = Math.min(1, t / LIGHT);
    this.light.position.set(this.base.x, this.base.y + 1.25, this.base.z);
    this.light.intensity = lk < 1 ? 26 * Math.pow(1 - lk, 1.8) * Math.min(1, t / 0.06) : 0;
    if (t > TOTAL - dt) this.light.intensity = 0;
  }

  clear(): void {
    this.t = TOTAL + 1;
    this.pillar.visible = false;
    this.ring.visible = false;
    this.light.intensity = 0;
  }

  dispose(): void {
    this.pillarGeo.dispose();
    this.pillarMat.dispose();
    this.grad.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.group.clear();
  }
}

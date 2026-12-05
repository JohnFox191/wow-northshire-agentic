/**
 * TelegraphField — the "this kobold is about to hit you" read, drawn as ground + body glow.
 *
 * `mob.telegraph` (src/feel/contract.ts) fires exactly `windup` seconds before the blow lands, so
 * the layer has that whole window to say it. What it says, in the order a player reads it:
 *
 *  1. a wedge lying on the ground under the mob, in the mob's facing direction, that SHORTENS and
 *     BRIGHTENS as the wind-up runs out — the shrinking band is the timer, so the swing can be
 *     timed from the floor without ever looking at a UI element;
 *  2. a soft glow on the mob's own body that climbs with the same clock, because at a gameplay
 *     camera angle the ground band can sit behind the mob's legs while the glow never can.
 *
 * The wedge conforms to the terrain exactly like `GroundRing` (per-vertex `heightAt`), so on the
 * slopes of the Kobold Camp it hugs the ground instead of floating a flat quad above it.
 *
 * Pooling: `cap` slots, reused per mob id — a mob that re-arms gets its own slot back instead of
 * stacking a second wedge, and the slot is released on `mob.died` / `mob.respawned` so nothing can
 * outlive the mob it belongs to. All slots live in ONE mesh ⇒ ONE draw call for the whole field,
 * hidden when empty; the per-slot cost is ~26 vertices rewritten per frame while armed.
 *
 * What this file deliberately does NOT do: touch the mob's rig. `Enemy.ts` animates
 * `rig.root.rotation.z` for the walk lean and owns the death tilt, so a VFX layer writing the same
 * euler would be fighting the simulation for a transform. The "body lean" beat is therefore read
 * as light (the glow climbs and the wedge tightens), never as a mutation of the mob's skeleton.
 */
import * as THREE from 'three';
import type { MobHandle } from '../../state/types';

/** Cap on simultaneous telegraphs: a full pull of eight still costs one draw call. */
const CAP = 8;
/** Cross-sections along the wedge (so the band can bend over the terrain). */
const SEG = 10;
/** Vertices per slot: the wedge strip plus one camera-facing glow quad. */
const WEDGE_VERTS = (SEG + 1) * 2;
const SLOT_VERTS = WEDGE_VERTS + 4;

type HeightAt = (x: number, z: number) => number;

const VERT = /* glsl */ `
attribute float aA;     // per-vertex alpha, rewritten every frame
attribute float aMask;  // 1 = wedge (shaped from uv.y), 0 = body glow (radial blob)
attribute vec3 aColor;
varying float vA;
varying float vMask;
varying vec3 vC;
varying vec2 vUv2;
void main() {
  vA = aA;
  vMask = aMask;
  vC = aColor;
  vUv2 = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
varying float vA;
varying float vMask;
varying vec3 vC;
varying vec2 vUv2;
void main() {
  // Wedge: soft across the band (uv.y is 0/1 at the two edges), plus a hot rim on the leading
  // edge so the far end of the wedge reads as "the swing stops here".
  float across = abs(vUv2.y * 2.0 - 1.0);
  float band = 1.0 - smoothstep(0.45, 1.0, across);
  float rim = exp(-pow((vUv2.x - 0.94) * 13.0, 2.0)) * 0.8;
  float wedgeShape = band * (0.55 + 0.45 * vUv2.x) + rim * band;
  // Glow: a round falloff, no edges to see.
  float d = length(vUv2 - vec2(0.5)) * 2.0;
  float glowShape = 1.0 - smoothstep(0.25, 1.0, d);
  float shape = mix(glowShape, wedgeShape, vMask);
  float a = vA * shape;
  if (a <= 0.01) discard;
  // NORMAL blending, deliberately, unlike every other effect in this layer: an additive amber wedge
  // over bright cobblestone saturates to pale yellow (measured in my own frame), which reads as a
  // friendly pickup. Danger has to keep its hue on any ground, so it paints instead of glows.
  gl_FragColor = vec4(vC * 1.18, a);
  #include <colorspace_fragment>
}
`;

interface Slot {
  id: string;
  mob: MobHandle | null;
  t0: number;
  t1: number;
  windup: number;
  live: boolean;
}

export class TelegraphField {
  readonly mesh: THREE.Mesh;

  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly alpha: Float32Array;
  private readonly col: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly slots: Slot[] = [];

  // scratch — update() never allocates
  private _p = new THREE.Vector3();
  private _q = new THREE.Quaternion();
  private _f = new THREE.Vector3();
  private _c = new THREE.Color();

  constructor() {
    const verts = CAP * SLOT_VERTS;
    this.pos = new Float32Array(verts * 3);
    this.alpha = new Float32Array(verts);
    this.col = new Float32Array(verts * 3);
    const mask = new Float32Array(verts);
    const uv = new Float32Array(verts * 2);

    for (let s = 0; s < CAP; s++) {
      const vb = s * SLOT_VERTS;
      for (let i = 0; i <= SEG; i++) {
        for (let e = 0; e < 2; e++) {
          const v = vb + i * 2 + e;
          mask[v] = 1;
          uv[v * 2] = i / SEG;
          uv[v * 2 + 1] = e;      // 0 / 1 across the band
        }
      }
      const gu = vb + WEDGE_VERTS;
      for (let c = 0; c < 4; c++) {
        mask[gu + c] = 0;
        uv[(gu + c) * 2] = UV_CORNERS[c * 2];
        uv[(gu + c) * 2 + 1] = UV_CORNERS[c * 2 + 1];
      }
      this.slots.push({ id: '', mob: null, t0: 0, t1: 0, windup: 0, live: false });
    }

    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1);
    this.colAttr = new THREE.BufferAttribute(this.col, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aA', this.alphaAttr);
    this.geo.setAttribute('aColor', this.colAttr);
    this.geo.setAttribute('aMask', new THREE.BufferAttribute(mask, 1));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

    const idx = new Uint16Array(CAP * (SEG * 2 + 2) * 3);
    let o = 0;
    for (let s = 0; s < CAP; s++) {
      const vb = s * SLOT_VERTS;
      for (let i = 0; i < SEG; i++) {
        const a = vb + i * 2, b = a + 1, c = a + 3, d = a + 2;
        idx[o++] = a; idx[o++] = b; idx[o++] = c;
        idx[o++] = a; idx[o++] = c; idx[o++] = d;
      }
      const g = vb + WEDGE_VERTS;
      idx[o++] = g; idx[o++] = g + 1; idx[o++] = g + 2;
      idx[o++] = g; idx[o++] = g + 2; idx[o++] = g + 3;
    }
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.mat = new THREE.ShaderMaterial({
      name: 'juice.telegraph',
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'juice.telegraph';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    for (let s = 0; s < CAP; s++) this.collapse(s);
  }

  get armed(): number {
    let n = 0;
    for (let s = 0; s < CAP; s++) if (this.slots[s].live) n++;
    return n;
  }

  /**
   * Arms (or re-arms) the telegraph for `mob`. Re-arm reuses the mob's existing slot, which is why
   * a kobold line swinging every 1.6 s never grows a second wedge.
   */
  arm(mob: MobHandle, windup: number, now: number): void {
    if (!mob || windup <= 0) return;
    let slot: Slot | null = null;
    let free: Slot | null = null;
    let oldest: Slot | null = null;
    for (let s = 0; s < CAP; s++) {
      const c = this.slots[s];
      if (c.live && c.id === mob.id) { slot = c; break; }
      if (!c.live && !free) free = c;
      if (!oldest || c.t1 < oldest.t1) oldest = c;
    }
    const target = slot ?? free ?? oldest;
    if (!target) return;
    target.id = mob.id;
    target.mob = mob;
    target.windup = windup;
    target.t0 = now;
    target.t1 = now + windup;
    target.live = true;
  }

  /** Releases the slot(s) belonging to one mob id (death, respawn, evade). */
  drop(id: string): void {
    for (let s = 0; s < CAP; s++) {
      const c = this.slots[s];
      if (c.live && c.id === id) { c.live = false; c.mob = null; this.collapse(s); }
    }
  }

  clear(): void {
    for (let s = 0; s < CAP; s++) {
      const c = this.slots[s];
      c.live = false; c.mob = null; this.collapse(s);
    }
    this.mesh.visible = false;
  }

  /**
   * Rebuilds every armed slot. `camPos` is the live camera position — the body glow is a
   * camera-facing quad, and the wedge needs no camera at all because it lies on the ground.
   */
  update(now: number, heightAt: HeightAt, camPos: THREE.Vector3): void {
    let any = false;
    for (let s = 0; s < CAP; s++) {
      const c = this.slots[s];
      if (!c.live) continue;
      const mob = c.mob;
      if (!mob || !mob.alive || now > c.t1 + 0.05) {
        c.live = false; c.mob = null; this.collapse(s);
        continue;
      }
      const remain = Math.max(0, c.t1 - now);
      const prog = 1 - Math.min(1, remain / Math.max(0.05, c.windup));   // 0 → 1 as the blow nears
      const vb = s * SLOT_VERTS;

      mob.object3d.getWorldPosition(this._p);
      mob.object3d.getWorldQuaternion(this._q);
      this._f.set(0, 0, 1).applyQuaternion(this._q);
      let fx = this._f.x, fz = this._f.z;
      const l = Math.hypot(fx, fz);
      if (l < 1e-4) { fx = 0; fz = 1; } else { fx /= l; fz /= l; }
      // right-hand side of the facing direction, for the band's half width
      const rx = fz, rz = -fx;
      const mx = this._p.x, mz = this._p.z;

      // The timer: the wedge shortens toward the mob and gets brighter/narrower as it goes.
      const len = 1.75 * (1 - 0.46 * prog);
      const halfGrow = 0.55 * (1 - 0.22 * prog);
      const a0 = 0.22 + 0.52 * prog * prog;
      // RED-amber, not gold: the kobolds carry green candle light and the hero's own effects are
      // gold, so the one colour that must not borrow from either is the enemy's "about to hit".
      this._c.setRGB(0.95 + 0.05 * prog, 0.30 + 0.26 * prog, 0.08 + 0.08 * prog);

      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG;
        const along = u * len;
        const half = 0.10 + halfGrow * along;
        const cx = mx + fx * along;
        const cz = mz + fz * along;
        for (let e = 0; e < 2; e++) {
          const v = vb + i * 2 + e;
          const sgn = e === 0 ? -1 : 1;
          const x = cx + rx * half * sgn;
          const z = cz + rz * half * sgn;
          this.pos[v * 3] = x;
          this.pos[v * 3 + 1] = heightAt(x, z) + 0.05;
          this.pos[v * 3 + 2] = z;
          // brighter along the band, and the whole thing climbs with the wind-up clock
          this.alpha[v] = a0 * (0.35 + 0.65 * u);
          this.col[v * 3] = this._c.r; this.col[v * 3 + 1] = this._c.g; this.col[v * 3 + 2] = this._c.b;
        }
      }

      // Body glow: chest-height billboard, gold, climbing with the same clock.
      const g = vb + WEDGE_VERTS;
      const gy = heightAt(mx, mz) + 0.78;
      const size = 0.42 + 0.2 * prog;
      const cyaw = Math.atan2(camPos.x - mx, camPos.z - mz);
      const rX = Math.cos(cyaw), rZ = -Math.sin(cyaw);
      const GA = GLOW_OFFSETS;
      for (let ci = 0; ci < 4; ci++) {
        const v = g + ci;
        this.pos[v * 3] = mx + rX * GA[ci * 2] * size;
        this.pos[v * 3 + 1] = gy + GA[ci * 2 + 1] * size;
        this.pos[v * 3 + 2] = mz + rZ * GA[ci * 2] * size;
        this.alpha[v] = 0.20 + 0.42 * prog;
        this.col[v * 3] = 1.0; this.col[v * 3 + 1] = 0.44; this.col[v * 3 + 2] = 0.16;
      }
      any = true;
    }
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.mesh.visible = any;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }

  /** Frees a slot's pixels: every vertex on one point ⇒ zero-area triangles. */
  private collapse(s: number): void {
    const vb = s * SLOT_VERTS;
    for (let v = 0; v < SLOT_VERTS; v++) {
      const g = (vb + v) * 3;
      this.pos[g] = 0; this.pos[g + 1] = -50; this.pos[g + 2] = 0;
      this.alpha[vb + v] = 0;
    }
  }
}

/** uv of the four glow-quad corners, module scope so the constructor allocates nothing per slot. */
const UV_CORNERS = [0, 0, 1, 0, 1, 1, 0, 1];
/** The same four corners as signed (right, up) offsets — module scope for the same reason. */
const GLOW_OFFSETS = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);

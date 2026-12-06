/**
 * Ctx — what the world builders get from World: shared materials, the heightfield for
 * grounding props, and the small set of things World.update animates each frame
 * (banner waves, lantern flicker, drifting cloud cards).
 */
import * as THREE from 'three';
import type { Mats } from './Mats';
import { HeightField, riverDist } from './Terrain';

export interface Flicker { mat: THREE.Material & { opacity?: number; color?: THREE.Color }; base: number; spd: number; amp: number }

export class Ctx {
  mats!: Mats;
  hf!: HeightField;
  /** cloth planes that ripple in the wind */
  readonly banners: { mesh: THREE.Mesh; base: Float32Array; amp: number; spd: number; phase: number }[] = [];
  readonly flickers: Flicker[] = [];
  readonly clouds = new THREE.Group();
  readonly billboards: THREE.Object3D[] = [];
  time = 0;

  init(mats: Mats): void {
    this.mats = mats;
    this.hf = new HeightField();
  }

  /**
   * Optional built-surface override (World installs the abbey's terrace/interior floors
   * here), so a prop laid with ctx.y stands on the platform a building put there instead of
   * on the raw heightfield that runs underneath it.
   */
  surface: ((x: number, z: number) => number | null) | null = null;

  /** terrain height at a world position (props stand on this) */
  y(x: number, z: number): number {
    const g = this.hf.at(x, z);
    const s = this.surface ? this.surface(x, z) : null;
    return s !== null && s > g ? s : g;
  }
  /** ground inclination across x / z, so fences and trellises sit into the slope */
  pitch(x: number, z: number): number {
    const e = 1.4;
    return -Math.atan2(this.hf.at(x, z + e) - this.hf.at(x, z - e), 2 * e);
  }
  roll(x: number, z: number): number {
    const e = 1.4;
    return Math.atan2(this.hf.at(x + e, z) - this.hf.at(x - e, z), 2 * e);
  }
  nearRiver(x: number, z: number, pad = 4): boolean { return riverDist(x, z) < pad + 4; }

  /** remember a cloth plane so its vertices can be waved every frame */
  registerBanner(mesh: THREE.Mesh, amp = 0.11, spd = 1.6): void {
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      base[i * 3] = pos.getX(i); base[i * 3 + 1] = pos.getY(i); base[i * 3 + 2] = pos.getZ(i);
    }
    this.banners.push({ mesh, base, amp, spd, phase: (this.banners.length * 1.7) % 6.28 });
  }

  registerFlicker(mat: THREE.Material, base = 1, amp = 0.25, spd = 6.5): void {
    const m = mat as THREE.Material & { opacity?: number; color?: THREE.Color };
    if (!this.flickers.some((f) => f.mat === m)) this.flickers.push({ mat: m, base, amp, spd });
  }

  /**
   * Point lights that only matter when the hero is standing in the structure that owns them.
   * three.js sizes EVERY material's light loop by the number of lights VISIBLE in the scene, so a
   * lantern at a mine 100 m from the camera is still paid for at every pixel of Northshire — the
   * measured cost of four mine lanterns at the Abbey pose was +133.5 ms/frame at identical pixels
   * (playtests/round3/qa-fleet/loot3arm: B-vs-C at equal 0.92 Mpix, geometry ruled out at +1.7k
   * tris/+2 draws). A set therefore flips as ONE decision, because changing the light count makes
   * the next-drawn materials recompile: one hitch when the hero crosses the boundary, not four.
   */
  readonly lightSets: { lights: THREE.PointLight[]; x: number; z: number; r: number }[] = [];

  /** see `lightSets`: one anchor, one radius, all the lights in the set flip together */
  registerGatedLights(lights: THREE.PointLight[], x: number, z: number, r: number): void {
    if (lights.length) this.lightSets.push({ lights, x, z, r });
  }

  /**
   * Cost where the light is. Called by World.update with the hero's position every frame, OUTSIDE
   * the lowFx branch like the campfire pools (CampGlow gates its pools at 46 m) and the falls foam
   * already do — if this stopped running on low settings a player walking into the mine would find
   * their lanterns stuck off, which is a defect dressed as a saving.
   */
  gateLights(px: number, pz: number): void {
    for (const s of this.lightSets) {
      const near = Math.hypot(px - s.x, pz - s.z) < s.r;
      for (const l of s.lights) if (l.visible !== near) l.visible = near;
    }
  }

  /** advance cloth + flame animation (called by World.update) */
  animate(dt: number, now: number): void {
    this.time = now;
    for (const b of this.banners) {
      const pos = b.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const { base, amp, spd, phase } = b;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3]!, y = base[i * 3 + 1]!, z = base[i * 3 + 2]!;
        // the top edge is sewn to the rail, the hem flies free
        const free = Math.max(0, 0.5 - y) * 2;
        pos.setZ(i, z + Math.sin(now * spd + x * 2.6 + y * 1.7 + phase) * amp * (0.22 + free));
        pos.setX(i, x + Math.sin(now * spd * 0.7 + y * 2.1 + phase) * amp * 0.22 * free);
      }
      pos.needsUpdate = true;
      b.mesh.geometry.computeBoundingSphere();
    }
    for (const f of this.flickers) {
      const n = 0.6 + 0.4 * Math.sin(now * f.spd) * Math.sin(now * f.spd * 2.7 + 1.3);
      if (f.mat.opacity !== undefined) f.mat.opacity = f.base * (1 - f.amp + f.amp * n);
      void dt;
    }
    for (const b of this.billboards) b.rotation.y = 0; // (billboards stay axis-aligned: cheaper than lookAt)
  }
}

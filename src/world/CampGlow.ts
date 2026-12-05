/**
 * CampGlow — warm campfire LIGHT POOLS (W1, round 3: "warm campfire light pools at the
 * Kobold camp"). The camps had a 2.6 m additive glow quad for the flame and nothing else, so
 * at dusk the fire lit itself and the ground around it stayed daylit grey. This lays a
 * terrain-conforming additive ember pool on the earth under each fire/lantern and a soft
 * halo at the flame, both flickering off one clock.
 *
 * Cost: one 64×64 texture shared by every pool, N small meshes (N = 6), each with its own
 * tiny material so the flicker is independent of the shared `mats.glowWarm` material the
 * camp props already animate. Pools more than 46 m from the player are hidden, and the whole
 * group is `renderOrder`-sorted after the opaque world with depthWrite off, so nothing here
 * adds depth work and nothing it draws can occlude a real object.
 *
 * Positions are DERIVED from the same LANDMARKS offsets the camp builders use (Mine.ts puts
 * its campfire at mineEntrance + (1.5, 8.5) and its lantern posts at ±; Vineyard.ts puts the
 * shack campfire at garrickShack + (-3.2, 3.4)), so moving a camp moves its light. No mesh of
 * another lane is touched: this module only ADDS decals to the ground.
 */
import * as THREE from 'three';
import { LANDMARKS } from '../data/layout';
import { makeCanvas, rgba, toTex } from './ProceduralTextures';
import type { Ctx } from './Ctx';

export interface CampGlow {
  group: THREE.Group;
  /** flicker + distance gating. `now` is the same seconds clock World.update passes around. */
  animate: (dt: number, now: number, px: number, pz: number) => void;
  /** 0 = full day (pools read as a faint warm cast), 1 = night (pools are the light source). */
  setNight: (n: number) => void;
}

/** [x, z, radius, dayStrength, nightStrength, flicker phase, kind] */
type Pool = { x: number; z: number; r: number; day: number; night: number; ph: number; halo: boolean };

const mc = LANDMARKS.mineEntrance;
const vin = LANDMARKS.vineyard, sh = LANDMARKS.garrickShack;

const POOLS: readonly Pool[] = [
  // kobold camp at the mine: the campfire (Mine.ts: e + (1.5, 8.5)) + its two lantern posts
  { x: mc.x + 1.5, z: mc.z + 8.5, r: 4.6, day: 0.42, night: 0.95, ph: 0.0, halo: true },
  { x: mc.x - 3.4, z: mc.z - 1.5, r: 2.3, day: 0.16, night: 0.55, ph: 2.1, halo: true },
  { x: mc.x + 3.6, z: mc.z + 2.2, r: 2.3, day: 0.16, night: 0.55, ph: 4.4, halo: true },
  // the two vermin/worker camp packs on the mine road get a small hearth glow of their own
  { x: LANDMARKS.koboldCampA.x, z: LANDMARKS.koboldCampA.z, r: 3.2, day: 0.20, night: 0.7, ph: 1.3, halo: false },
  { x: LANDMARKS.koboldCampB.x, z: LANDMARKS.koboldCampB.z, r: 3.2, day: 0.20, night: 0.7, ph: 3.6, halo: false },
  // the Defias/vineyard campfire (Vineyard.ts: shack + (-3.2, 3.4))
  { x: sh.x - 3.2, z: sh.z + 3.4, r: 3.6, day: 0.24, night: 0.85, ph: 5.2, halo: true },
];
void vin;

/** one shared ember-pool texture: hot centre, quick falloff, a few warm embers. */
function poolTexture(): THREE.CanvasTexture {
  const k = makeCanvas(64);
  const { c, w, h } = k;
  c.clearRect(0, 0, w, h);
  const g = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
  g.addColorStop(0.00, rgba(0xffd9a0, 0.95));
  g.addColorStop(0.18, rgba(0xffb45e, 0.62));
  g.addColorStop(0.42, rgba(0xe8762a, 0.26));
  g.addColorStop(0.72, rgba(0x9c4a17, 0.08));
  g.addColorStop(1.00, rgba(0x401a06, 0));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // ember speckle so the pool is firelight on dirt, not a decal disc
  for (let i = 0; i < 46; i++) {
    const a = (i * 2.399) % 6.283, rr = (i % 9) / 9 * (w * 0.44);
    const x = w / 2 + Math.cos(a) * rr, y = h / 2 + Math.sin(a) * rr;
    c.fillStyle = rgba(i % 3 ? 0xffc879 : 0xff9a44, 0.14 + (i % 5) * 0.05);
    c.beginPath(); c.arc(x, y, 0.7 + (i % 4) * 0.5, 0, 7); c.fill();
  }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function buildCampGlow(ctx: Ctx): CampGlow {
  const group = new THREE.Group();
  group.name = 'campGlow';
  const tex = poolTexture();
  const hf = ctx.hf;

  type Item = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; p: Pool; base: number; halo: THREE.Mesh | null; hmat: THREE.MeshBasicMaterial | null };
  const items: Item[] = [];

  for (const p of POOLS) {
    // terrain-conforming patch: a 7×7 grid lifted onto the heightfield so the pool hugs the
    // ground it is lighting instead of floating over (or cutting into) a slope.
    const SEG = 7;
    const geo = new THREE.PlaneGeometry(p.r * 2, p.r * 2, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = p.x + pos.getX(i), z = p.z + pos.getZ(i);
      pos.setY(i, hf.at(x, z) - hf.at(p.x, p.z) + 0.07);
    }
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: 0xffb066, transparent: true, opacity: 0.3, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'campPool';
    mesh.position.set(p.x, hf.at(p.x, p.z), p.z);
    mesh.renderOrder = 4;
    group.add(mesh);

    let halo: THREE.Mesh | null = null;
    let hmat: THREE.MeshBasicMaterial | null = null;
    if (p.halo) {
      hmat = new THREE.MeshBasicMaterial({
        map: tex, color: 0xffc27a, transparent: true, opacity: 0.4, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
      });
      const s = p.r * 0.85;
      halo = new THREE.Mesh(new THREE.PlaneGeometry(s, s), hmat);
      halo.name = 'campHalo';
      // upright, facing roughly south (same axis-aligned convention as the camp quads)
      halo.position.set(p.x, hf.at(p.x, p.z) + s * 0.42, p.z);
      halo.renderOrder = 5;
      group.add(halo);
    }
    items.push({ mesh, mat, p, base: p.day, halo, hmat });
  }

  let night = 0.28;                        // shipped default is the golden-hour pose
  const target = (p: Pool) => p.day + (p.night - p.day) * night;

  return {
    group,
    setNight: (n: number) => {
      night = Math.max(0, Math.min(1, n));
      for (const it of items) it.base = target(it.p);
    },
    animate: (_dt: number, now: number, px: number, pz: number) => {
      for (const it of items) {
        const p = it.p;
        const near = Math.hypot(px - p.x, pz - p.z) < 46;
        if (it.mesh.visible !== near) it.mesh.visible = near;
        if (!near) continue;
        // two incommensurate sines: a fire, not a strobe
        const f = 0.82 + 0.12 * Math.sin(now * 7.3 + p.ph) + 0.06 * Math.sin(now * 3.1 + p.ph * 1.7);
        it.mat.opacity = it.base * f;
        it.mesh.scale.setScalar(0.97 + 0.05 * Math.sin(now * 2.2 + p.ph));
        if (it.halo && it.hmat) {
          it.hmat.opacity = (0.16 + (0.34 - 0.16) * night) * f;
          it.halo.scale.setScalar(0.94 + 0.1 * f);
        }
      }
    },
  };
}

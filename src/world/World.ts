import * as THREE from 'three';
import type { Game, System, Vec2 } from '../state/types';
import { PAL } from '../data/palette';
import { VALLEY, RIVER_PATH, RIVER_WIDTH } from '../data/layout';

/**
 * STUB (implementer 3a replaces internals, keeps public API):
 * World owns terrain, water, roads, sky, dressing + spatial queries.
 */
export class World implements System {
  name = 'world';
  game!: Game;
  scene = new THREE.Group();
  terrain!: THREE.Mesh;

  private heightMap: Float32Array | null = null; // 3a: baked heightfield samples
  private readonly resolution = 4; // metres per height sample

  init(game: Game): void {
    this.game = game;
    game.scene.add(this.scene);
    game.scene.fog = new THREE.FogExp2(PAL.fog, 0.0055);

    // placeholder flat ground (3a replaces with splatted heightfield)
    const g = new THREE.PlaneGeometry(VALLEY.extent, VALLEY.extent, 1, 1);
    g.rotateX(-Math.PI / 2);
    this.terrain = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: PAL.grassBase }));
    this.scene.add(this.terrain);

    const sun = new THREE.DirectionalLight(PAL.sunTint, 1.6);
    sun.position.set(-80, 90, -40);
    game.scene.add(sun);
    game.scene.add(new THREE.HemisphereLight(PAL.skyZenith, PAL.grassShadow, 0.75));

    const skyGeo = new THREE.SphereGeometry(320, 12, 8);
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ color: PAL.skyHorizon, side: THREE.BackSide, fog: false }));
    game.scene.add(sky);
  }

  update(_dt: number, _now: number): void { /* 3a: water scroll, wind, flags */ }

  // ---- spatial query API (frozen) ----
  heightAt(x: number, z: number): number {
    if (!this.heightMap) return 0;
    const s = this.resolution;
    const half = VALLEY.extent / 2;
    const ix = THREE.MathUtils.clamp(Math.round((x + half) / s), 0, Math.floor(VALLEY.extent / s));
    const iz = THREE.MathUtils.clamp(Math.round((z + half) / s), 0, Math.floor(VALLEY.extent / s));
    const w = Math.floor(VALLEY.extent / s) + 1;
    return this.heightMap[iz * w + ix] ?? 0;
  }

  isWalkable(x: number, z: number): boolean {
    const b = VALLEY.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    return this.distToRiver(x, z) > RIVER_WIDTH * 0.55; // no swimming in v1; use bridges
  }

  distToRiver(x: number, z: number): number {
    let best = Infinity;
    for (let i = 0; i < RIVER_PATH.length - 1; i++) {
      const [ax, az] = RIVER_PATH[i];
      const [bx, bz] = RIVER_PATH[i + 1];
      best = Math.min(best, distPointSeg(x, z, ax, az, bx, bz));
    }
    return best;
  }

  nearestRoad(x: number, z: number): { name: string; dist: number } | null {
    void x; void z; return null; // 3a
  }
}

export function distPointSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

export function vec(p: Vec2): THREE.Vector3 {
  return new THREE.Vector3(p.x, 0, p.z);
}

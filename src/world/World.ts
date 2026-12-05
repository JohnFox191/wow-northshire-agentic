/**
 * World — owns terrain, water, the abbey, the mine, the vineyards, all dressing and the sky,
 * and answers the frozen spatial queries (heightAt / isWalkable / distToRiver / nearestRoad).
 *
 * Budget rules that shaped it: one Lambert-class material set shared by every surface,
 * merged geometry (a whole building is a handful of draw calls), instancing for anything
 * that repeats, no shadow maps at all — sun-shape comes from baked terrain shading and
 * unlit glow quads, which is exactly how Classic sold it at 60 fps anyway.
 */
import * as THREE from 'three';
import type { Game, System, Vec2 } from '../state/types';
import { VALLEY, RIVER_PATH, ROADS, LANDMARKS } from '../data/layout';
import { buildMats, type Mats } from './Mats';
import { Ctx } from './Ctx';
import { HeightField, buildTerrain, bakeGroundMap, groundHeight, riverDist, riverHalf, nearestRoadInfo } from './Terrain';
import { buildRiver, waterY, bridgeDeckAt } from './River';
import { buildAbbey, abbeyFloor, abbeyRoomAt, abbeyWallAt } from './Abbey';
import { buildMine, tunnelFloor, mineRoomAt, mineCeilAt, mineHillAt } from './Mine';
import { buildVineyard, BARN_RECT, BARN_CLEAR } from './Vineyard';
import { buildDressing, type Dressing } from './Dressing';
import { buildSky, type Sky } from './Sky';

/** solid wall bands: buildings are solid, their interiors are not, doorways are gaps */
const WALLS: Array<[number, number, number, number]> = [
  // nave
  [-8.1, 8.1, -15.1, -13.9],
  [-8.1, -2.3, 17.9, 19.1], [2.3, 8.1, 17.9, 19.1],
  [-8.1, -6.9, -15.1, -7.7], [-8.1, -6.9, 1.7, 8.3], [-8.1, -6.9, 11.7, 19.1],
  [6.9, 8.1, -15.1, -7.7], [6.9, 8.1, 1.7, 19.1],
  // west transept
  [-16.6, -15.4, -7.9, -1.6], [-16.6, -15.4, 1.6, 1.9],
  [-16.6, 7, -7.9, -6.8], [-16.6, 7, 0.8, 1.9],
  // east transept
  [15.4, 16.6, -7.9, -1.6], [15.4, 16.6, 1.6, 1.9],
  [-7, 16.6, -7.9, -6.8], [-7, 16.6, 0.8, 1.9],
  // crossing piers
  [-4.5, -2.7, -6.3, -4.5], [2.7, 4.5, -6.3, -4.5], [-4.5, -2.7, 0.5, 2.3], [2.7, 4.5, 0.5, 2.3],
  // mine portal cheeks (walk in through the middle)
  [5.2, 7.0, -97.0, -95.4], [9.0, 10.8, -97.0, -95.4],
];

const NAV_STEP = 2;
const NAV_N = Math.ceil(VALLEY.extent / NAV_STEP) + 2;

export class World implements System {
  name = 'world';
  game!: Game;
  scene = new THREE.Group();
  terrain!: THREE.Mesh;

  ctx = new Ctx();
  mats!: Mats;
  hf!: HeightField;
  sky!: Sky;
  dressing!: Dressing;
  waterLevelY = waterY(RIVER_PATH[4]![0], RIVER_PATH[4]![1]);

  private nav!: Uint8Array;
  private riverTex: THREE.Texture | null = null;
  private veilTex: THREE.Texture | null = null;
  private foamMeshes: THREE.Object3D[] = [];
  private qualityCheck = 0;
  private buildMs = 0;
  /** last dressing density tier the scene-side applied (avoids redundant setTier calls) */
  private dressLevel: 0 | 1 | 2 = 0;

  // ---------------------------------------------------------------- lifecycle
  init(game: Game): void {
    this.game = game;
    const t0 = performance.now();
    this.mats = buildMats();
    this.ctx.init(this.mats);
    // buildings that lay their own floor tell ctx.y about it, so props sit on the platform
    this.ctx.surface = abbeyFloor;
    this.hf = this.ctx.hf;
    game.scene.add(this.scene);
    game.scene.fog = new THREE.FogExp2(0xd8cdb6, 0.0052);   // B4: warm sandy haze, not cool grey

    // ---- lights: warm low sun from the SW, cool sky fill, no shadow maps.
    // Rebalanced toward Classic's ambient-dominant look. With MeshLambertMaterial the
    // gl_FrontFacing correction makes every visible card face point AT the camera —
    // from a south approach they are all sun-averted, so ambient IS the foliage light.
    // Ambient + green ground bounce must therefore be strong enough to read green.
    // B4 (warm key / golden hour): the STRENGTHS above are kept (foliage depends on them),
    // only the COLOURS are shifted warm — the old near-white cool ambient (0xd6e2ee) and
    // grey-blue hemisphere/fog were washing the whole valley into flat grey-green. A warm
    // neutral ambient at the SAME 0.6 keeps the greens reading while lifting them out of
    // shadow-blue into golden daylight; the green ground bounce is preserved.
    const sun = new THREE.DirectionalLight(0xffe2b2, 1.42);
    sun.position.set(-95, 62, -84);
    sun.target.position.set(6, 0, 4);
    game.scene.add(sun, sun.target);
    game.scene.add(new THREE.HemisphereLight(0xc9c9cf, 0x6b713a, 0.82));
    game.scene.add(new THREE.AmbientLight(0xe9e0d2, 0.6));

    // ---- terrain
    const [ground, paved] = bakeGroundMap(this.hf);
    this.terrain = buildTerrain(ground, paved);
    this.scene.add(this.terrain);

    // ---- features
    const river = buildRiver(this.ctx, this.mats);
    this.scene.add(river.group);
    this.riverTex = river.waterTex;
    this.veilTex = river.veilTex;
    river.group.traverse((o) => { if (o.name === 'riverWater') this.waterLevelY = o.position.y; });
    river.group.traverse((o) => { if ((o as THREE.Mesh).material === this.mats.foam) this.foamMeshes.push(o); });

    this.scene.add(buildAbbey(this.ctx, this.mats));
    this.scene.add(buildMine(this.ctx, this.mats));
    const vin = buildVineyard(this.ctx, this.mats);
    this.scene.add(vin.group);
    // V0-04: the barn is a sealed shell (no interior content) — block its footprint so the
    // player and the follow-camera can never end up inside it, as they did in vp1_09.
    WALLS.push([BARN_RECT.x0, BARN_RECT.x1, BARN_RECT.z0, BARN_RECT.z1]);
    this.dressing = buildDressing(this.ctx, this.mats);
    this.scene.add(this.dressing.group);
    this.sky = buildSky(this.mats);
    this.scene.add(this.sky.group);
    this.scene.add(this.ctx.clouds);

    this.buildNav();

    // D10 perf: ?perf=1 forces a 0.85 render scale (Game.ts is frozen — hook lands here).
    if (new URLSearchParams(location.search).get('perf') === '1') {
      game.renderer.setPixelRatio(0.85);
      game.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
    // D10 perf: bake world-matrices once, then stop re-composing the static forest every
    // frame. Animated pieces (banners/veils/grass/flicker) move vertices, not matrices,
    // and anything that does set its own matrix still recomputes its own world matrix —
    // freezing the root only removes the per-frame full-subtree multiply.
    this.scene.updateMatrixWorld(true);
    this.scene.matrixWorldAutoUpdate = false;

    this.buildMs = performance.now() - t0;
    // eslint-disable-next-line no-console
    console.log(`[world] built in ${this.buildMs.toFixed(0)} ms · ${(this.game.renderer.info.render.triangles / 1000).toFixed(0)}k tris · vineyard barn clear of river by ${BARN_CLEAR.river} m / road by ${BARN_CLEAR.road} m`);
  }

  update(dt: number, now: number): void {
    // river scroll + sparkle
    if (this.riverTex) {
      this.riverTex.offset.y -= dt * 0.085;
      this.riverTex.offset.x = Math.sin(now * 0.25) * 0.012;
    }
    if (this.mats.foam.map) {
      this.mats.foam.map.offset.y -= dt * 0.55;
      this.mats.foam.map.offset.x = Math.sin(now * 1.7) * 0.03;
    }
    this.sky.drift(dt);
    // Sway/banner/flame animation is the governor's first thing to go: on lowFx we stop
    // advancing the shared wind uniform (GPU trig on every foliage vertex) AND skip the
    // per-frame banner vertex-waves + flicker (CPU, incl. a per-mesh computeBoundingSphere).
    // The scene simply holds its last pose — reads as a calm day, not a defect.
    if (!this.game.quality.lowFx) {
      this.ctx.animate(dt, now);
      this.dressing.windU.value = now;
    }

    // foam only shows near the falls
    const p = this.game.player?.position;
    const near = p ? Math.hypot(p.x - 31, p.z + 128) < 60 : false;
    for (const f of this.foamMeshes) f.visible = near;
    if (this.veilTex) this.veilTex.offset.y += dt * 0.9;   // the veils scroll DOWN-face

    // auto-quality governor: honour game.quality every 2 s (contract-visible fields only)
    this.qualityCheck -= dt;
    if (this.qualityCheck <= 0) {
      this.qualityCheck = 2;
      const on = this.game.quality.grass;
      if (this.dressing.grass.visible !== on) this.dressing.grass.visible = on;
      this.mats.mist.visible = !this.game.quality.lowFx;
      const t = this.game.quality.tier;
      const level: 0 | 1 | 2 = t === 'minimal' ? 2 : t === 'low' ? 1 : 0;
      if (level !== this.dressLevel) { this.dressLevel = level; this.dressing.setTier(level); }
    }
  }

  // ---------------------------------------------------------------- queries (frozen API)
  heightAt(x: number, z: number): number {
    const t = tunnelFloor(x, z);
    if (t !== null) return t;
    const g0 = this.hf ? this.hf.at(x, z) : groundHeight(x, z);
    // the abbey lays its own terrace + interior floors: the nave slab sits 0.8 m above the
    // heightfield, so without this the player is held INSIDE the great-hall floor (V0-02)
    const ab = abbeyFloor(x, z);
    if (ab !== null) return Math.max(ab, g0);
    const g = g0;
    const d = bridgeDeckAt(x, z);
    return d !== null && d + 0.05 > g ? d : g;
  }

  /**
   * D2 (DESIGN_DECISIONS): the river is WADE-able everywhere — inRiver answers true in the
   * channel (not over a bridge deck); PlayerAvatar multiplies speed by 0.55 while wading.
   */
  inRiver(x: number, z: number): boolean {
    if (bridgeDeckAt(x, z) !== null) return false;
    return riverDist(x, z) < riverHalf(z) + 0.35;
  }

  isWet(x: number, z: number, y: number): boolean { return this.inRiver(x, z) && y < waterY(x, z) + 0.25; }

  isWalkable(x: number, z: number): boolean {
    const b = VALLEY.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    const i = Math.floor((x + VALLEY.extent / 2 + NAV_STEP) / NAV_STEP);
    const j = Math.floor((z + VALLEY.extent / 2 + NAV_STEP) / NAV_STEP);
    if (i < 0 || j < 0 || i >= NAV_N || j >= NAV_N) return false;
    return this.nav[j * NAV_N + i] === 1;
  }

  distToRiver(x: number, z: number): number { return riverDist(x, z); }

  nearestRoad(x: number, z: number): { name: string; dist: number } | null {
    const r = nearestRoadInfo(x, z);
    if (r.idx < 0) return null;
    return { name: ROADS[r.idx]!.name, dist: Math.max(0, r.dist - r.width * 0.5) };
  }

  /** helpers a playtest harness / 3B can lean on */
  isOnRoad(x: number, z: number): boolean { const r = nearestRoadInfo(x, z); return r.dist < r.width * 0.5; }
  isIndoors(x: number, z: number): boolean { return tunnelFloor(x, z) !== null || abbeyRoomAt(x, 2, z) !== null; }

  // ---------------------------------------------------------------- camera containment (W1b)
  /**
   * Which interior volume (mine drift/chamber, abbey nave) contains the point — returns the
   * height of its floor, or null when the point is in open air. The follow camera reads this
   * through camAnchorFor so the mine walk-in route and the nave stay VISIBLE (the spring arm
   * otherwise pops out through the hill / a wall: V0-01/V0-02's playability half).
   */
  interiorAt(x: number, y: number, z: number): number | null {
    const m = mineRoomAt(x, y, z);
    if (m !== null) return m;
    return abbeyRoomAt(x, y, z);
  }

  /**
   * What kind of interior the follow-camera is standing in:
   * 0 = outdoors, 1 = tall room (nave / Laborer chamber), 2 = low room (mine drift).
   * The spring arm shortens + flattens in kind 2, moderately in kind 1 — with a 7 m / 20°
   * arm the drift's 2.65 m ceiling always rammed it and the containment march crammed the
   * view against the player's back.
   */
  interiorKindAt(x: number, y: number, z: number): number {
    if (mineRoomAt(x, y, z) !== null) return mineCeilAt(x, z) > 4 ? 1 : 2;
    return abbeyRoomAt(x, y, z) !== null ? 1 : 0;
  }

  /** March the follow-camera's spring arm from the player's eye toward the desired anchor and
   * stop just inside the first wall / solid rock / shell it reaches. Outdoors this returns the
   * plain anchor (the march only ever stops inside geometry), so normal framing is untouched.
   */
  camAnchorFor(px: number, py: number, pz: number, ax: number, ay: number, az: number): { x: number; y: number; z: number } {
    const STEPS = 22;
    const y0 = py + 1.0;
    let out = { x: px, y: Math.max(y0, (this.hf ? this.hf.at(px, pz) : 0) + 0.9), z: pz };
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS;
      const x = px + (ax - px) * t;
      const y = y0 + (ay - y0) * t;
      const z = pz + (az - pz) * t;
      const fl = this.interiorAt(x, y, z);
      if (fl !== null) { out = { x, y: Math.max(y, fl + 0.7), z }; continue; }
      if (mineHillAt(x, y, z) || abbeyWallAt(x, y, z)) break;
      const s = this.hf ? this.hf.at(x, z) : groundHeight(x, z);
      if (y < s - 0.25) break;
      out = { x, y, z };
    }
    return out;
  }

  spawnPoint(): { pos: Vec2; yaw: number } { return { pos: LANDMARKS.spawn.pos, yaw: LANDMARKS.spawn.yaw }; }
  get stats(): { buildMs: number; drawCalls: number; triangles: number } {
    const inf = this.game?.renderer.info;
    return { buildMs: this.buildMs, drawCalls: inf?.render.calls ?? 0, triangles: inf?.render.triangles ?? 0 };
  }

  // ---------------------------------------------------------------- nav grid
  private buildNav(): void {
    this.nav = new Uint8Array(NAV_N * NAV_N);
    for (let j = 0; j < NAV_N; j++) {
      const z = -VALLEY.extent / 2 - NAV_STEP + j * NAV_STEP;
      for (let i = 0; i < NAV_N; i++) {
        const x = -VALLEY.extent / 2 - NAV_STEP + i * NAV_STEP;
        this.nav[j * NAV_N + i] = this.cellWalkable(x, z) ? 1 : 0;
      }
    }
  }

  private cellWalkable(x: number, z: number): boolean {
    const b = VALLEY.bounds;
    if (x < b.minX + 1 || x > b.maxX - 1 || z < b.minZ + 1 || z > b.maxZ - 1) return false;
    // rim walls
    const out = Math.max(VALLEY.rim.n - z, x - VALLEY.rim.e, VALLEY.rim.w - x, z - VALLEY.rim.s);
    if (out > 34) return false;
    // tunnel and chamber are always walkable (interior)
    if (tunnelFloor(x, z) !== null) return true;
    // D2: the river no longer blocks — wading is allowed anywhere (bridges stay faster).
    // solid walls
    for (const [x0, x1, z0, z1] of WALLS) if (x > x0 && x < x1 && z > z0 && z < z1) return false;
    // cliffs
    const e = 1.2;
    const sx = this.hf.at(x + e, z) - this.hf.at(x - e, z);
    const sz = this.hf.at(x, z + e) - this.hf.at(x, z - e);
    if (Math.hypot(sx, sz) / (2 * e) > 0.95) return false;
    // abbey terrace: the platform is 42 × 46 at y 1.45 — walkable, but its drop-off is a step
    return true;
  }
}

export function distPointSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + t * dx, cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

export function vec(p: Vec2): THREE.Vector3 {
  return new THREE.Vector3(p.x, 0, p.z);
}

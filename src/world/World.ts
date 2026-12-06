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
import { PAL } from '../data/palette';
import { buildMats, type Mats } from './Mats';
import { Ctx } from './Ctx';
import { HeightField, buildTerrain, bakeGroundMap, groundHeight, riverDist, riverHalf, nearestRoadInfo } from './Terrain';
import { buildRiver, waterY, bridgeDeckAt } from './River';
import { buildAbbey, abbeyFloor, abbeyRoomAt, abbeyWallAt } from './Abbey';
import { buildMine, tunnelFloor, mineAirAt, mineRoomAt, mineCeilAt, mineHillAt } from './Mine';
import { buildVineyard, BARN_RECT, BARN_CLEAR } from './Vineyard';
import { buildDressing, type Dressing } from './Dressing';
import { DrawBudget, chunkMesh } from './DrawBudget';
import { buildSky, type Sky, type DayState } from './Sky';
import { buildCampGlow, type CampGlow } from './CampGlow';
import { MeshCollisionBVH, type MeshBvhStats } from './MeshCollisionBVH';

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
  // mine portal cheeks (walk in through the middle). Re-centred for the 2 m nav lattice: the
  // door is x 6.4..9.6 and a nav cell is judged at its up-left corner, so the old cheeks left
  // exactly ONE 2 m column ([8,10)) through the doorway, off-centre in a 3.2 m opening — the
  // stall on the threshold. These bands free the columns baked at x=6 and x=8 and still close
  // the timber at x≤4 and x≥10.
  [4.3, 5.6, -97.0, -95.4], [9.5, 10.9, -97.0, -95.4],
];

const NAV_STEP = 2;
const NAV_N = Math.ceil(VALLEY.extent / NAV_STEP) + 2;

// ---- B20 day/night scene-light keyframes. The goldenHour anchor is a SNAPSHOT of the shipped
// construction lights (taken in init), so setTimeOfDay(GOLDEN_T) is identity BY CONSTRUCTION,
// not by tuning. noon/night are hand-authored and only apply away from golden hour.
interface LightPose { sunP: THREE.Vector3; sunT: THREE.Vector3; sunC: number; sunI: number;
  hemiSky: number; hemiGround: number; hemiI: number; ambC: number; ambI: number; fogC: number; }
const NOON_POSE: LightPose = { sunP: new THREE.Vector3(40, 205, 62), sunT: new THREE.Vector3(0, 0, 0),
  sunC: 0xfff1cd, sunI: 1.98, hemiSky: 0xa9c6dc, hemiGround: 0x8a7638, hemiI: 0.70, ambC: 0xf5e9cf, ambI: 0.46, fogC: PAL.fog };
const NIGHT_POSE: LightPose = { sunP: new THREE.Vector3(-70, -140, -118), sunT: new THREE.Vector3(0, 0, 0),
  sunC: 0x2a3350, sunI: 0.12, hemiSky: 0x1e2740, hemiGround: 0x241a10, hemiI: 0.28, ambC: 0x2a3350, ambI: 0.2, fogC: 0x2a3040 };
export const GOLDEN_T = 0.22;
const _dp = new THREE.Vector3(); const _dt = new THREE.Vector3();
const hexMix = (a: number, b: number, k: number): number => {
  if (k <= 0) return a; if (k >= 1) return b;
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k);
  return (r << 16) | (g << 8) | bl;
};

export class World implements System {
  name = 'world';
  game!: Game;
  scene = new THREE.Group();
  terrain!: THREE.Object3D;

  ctx = new Ctx();
  mats!: Mats;
  hf!: HeightField;
  sky!: Sky;
  dressing!: Dressing;
  /** chunk/frustum/distance-LOD manager for terrain + dressing (see src/world/DrawBudget.ts) */
  drawBudget = new DrawBudget();
  waterLevelY = waterY(RIVER_PATH[4]![0], RIVER_PATH[4]![1]);

  private nav!: Uint8Array;
  /** QA R3 §2 camera/collision solids (fix-camera-collision-ui lane): outdoor sign boards
   *  and the terrace wall/parapet bands the spring arm must never fly through. Built once
   *  in init from the same constants the builders place the geometry with. */
  private camStops: Array<{ x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; board?: boolean }> = [];
  /** Fine-grained walk-solid bands (wall thickness, not nav-cell resolution): the player
   *  can no longer step inside the terrace garden walls / south parapet / gate posts. */
  private solidBands: Array<[number, number, number, number]> = [];
  private riverTex: THREE.Texture | null = null;
  private veilTex: THREE.Texture | null = null;
  private foamMeshes: THREE.Object3D[] = [];
  private qualityCheck = 0;
  private buildMs = 0;
  /** last dressing density tier the scene-side applied (avoids redundant setTier calls) */
  private dressLevel: 0 | 1 | 2 = 0;
  /** ?nodress seam (Round 2b): name tokens to hide + a deadline to keep re-applying while props
   *  load asynchronously. Empty/0 = seam inactive (default shipped path). */
  private hideTokens: string[] = [];
  private hideUntil = 0;
  /** B20: scene lights kept as fields so setTimeOfDay can pose them with the sky */
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private amb!: THREE.AmbientLight;
  /** B20: exact snapshot of the shipped (B4 golden-hour) scene lights, taken in init */
  private goldenPose!: LightPose;
  /** W1: warm campfire light pools (adds ground decals only; sees no other lane's meshes) */
  private campGlow!: CampGlow;
  /** Optional lightweight OBB/BVH mesh collision index (toggleable in Esc -> Options -> Graphics). */
  private meshBvh = new MeshCollisionBVH();
  private fogBaseDensity = 0.0044;

  get meshCollisionEnabled(): boolean { return this.meshBvh.enabled; }
  set meshCollisionEnabled(v: boolean) {
    this.meshBvh.enabled = v;
    if (v && this.game) this.meshBvh.forceRebuild(this.game.scene, this.scene);
  }
  meshBvhStats(): MeshBvhStats { return this.meshBvh.stats(); }
  resolveMeshCollision(oldX: number, oldZ: number, pos: THREE.Vector3, radius = 0.35): void {
    this.meshBvh.resolvePlayerMove(oldX, oldZ, pos, radius);
  }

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
    game.scene.fog = new THREE.FogExp2(PAL.fog, 0.0044);   // W1: warm sunlit haze, thinner than B4

    // ---- lights: warm high sun from the SW, clear-sky fill, no shadow maps.
    // Rebalanced toward Classic's ambient-dominant look. With MeshLambertMaterial the
    // gl_FrontFacing correction makes every visible card face point AT the camera —
    // from a south approach they are all sun-averted, so ambient IS the foliage light.
    // Ambient + green ground bounce must therefore be strong enough to read green.
    // B4 (warm key / golden hour): only the COLOURS moved, the STRENGTHS carried the greens.
    // W1 (round 3, "the valley reads overcast"): the key is lifted ~13° and the fill is no
    // longer a grey dome. hemi sky goes from neutral grey 0xc9c9cf to clear-sky blue, the
    // ground bounce goes from olive to dry warm earth (that bounce is what lights every
    // sun-averted leaf), and the ambient is warm at a slightly higher level. Fog is thinner
    // so the far ridges keep their colour instead of dissolving into milky grey.
    const sun = new THREE.DirectionalLight(0xffd9a2, 1.78);
    sun.position.set(-84, 99, 70);
    sun.target.position.set(6, 0, 4);
    game.scene.add(sun, sun.target);
    this.sun = sun;
    this.hemi = new THREE.HemisphereLight(0xa9c6dc, 0x8a7638, 0.70);
    game.scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xf5e9cf, 0.56);
    game.scene.add(this.amb);
    // B20: snapshot the shipped (B4 golden-hour) scene-light state. setTimeOfDay(GOLDEN_T)
    // reproduces these EXACT values, so calling it at golden hour is a pixel-equivalent no-op
    // by construction — the property the Director requires. If a future edit turns golden hour
    // into a hand-entered keyframe instead of this snapshot, the provability is lost.
    {
      const fog0 = game.scene.fog as THREE.FogExp2;
      this.goldenPose = {
        sunP: sun.position.clone(), sunT: sun.target.position.clone(),
        sunC: sun.color.getHex(), sunI: sun.intensity,
        hemiSky: this.hemi.color.getHex(), hemiGround: this.hemi.groundColor.getHex(), hemiI: this.hemi.intensity,
        ambC: this.amb.color.getHex(), ambI: this.amb.intensity, fogC: fog0.color.getHex(),
      };
    }

    // ---- terrain
    const [ground, paved] = bakeGroundMap(this.hf);
    const terrainMesh = buildTerrain(ground, paved);
    this.scene.add(terrainMesh);
    // DRAW BUDGET: the heightfield is ONE 400 × 400 m mesh with frustumCulled = false, so all
    // 28.8k of its triangles were submitted at every pose — including the part of the valley
    // behind the camera. Chunked into 55 m cells, three.js culls whole cells of it.
    this.terrain = chunkMesh(this.drawBudget, terrainMesh, { cell: 100 });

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
    this.dressing = buildDressing(this.ctx, this.mats, this.drawBudget);
    this.scene.add(this.dressing.group);
    this.sky = buildSky(this.mats);
    this.scene.add(this.sky.group);
    // W1: campfire light pools last, so they sit on top of the ground they light.
    this.campGlow = buildCampGlow(this.ctx);
    this.scene.add(this.campGlow.group);
    this.scene.add(this.ctx.clouds);

    this.buildNav();
    this.buildSolids();
    const gfxFx = (game as unknown as { fx?: { meshCollision?: boolean } }).fx;
    this.meshBvh.enabled = gfxFx?.meshCollision ?? true;

    // D10 perf: ?perf=1 forces a 0.85 render scale (Game.ts is frozen — hook lands here).
    if (new URLSearchParams(location.search).get('perf') === '1') {
      game.renderer.setPixelRatio(0.85);
      game.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
    // PERF SEAM (Round 2b kill-or-cure, Director msg_d623c4e): `?nodress=<name[,name…]>` hides any
    // scene object whose name matches a token (exact, or `<token>` / `<token>_<n>` prefix — Kit
    // names merged meshes `name_idx`, so `bankDressing` catches `bankDressing_0/1`, and `dressing`
    // hides the whole dressing Group subtree). `*` hides everything non-root. This is the
    // overdraw A/B lever: remove background/full-frame geometry by name at an IDENTICAL pose and
    // pixel budget and measure layers/px + lastFrameCalls + fps, to test whether the abbey's
    // 13.7 layers/px deficit is removable invisible dressing (→ honest pass) or irreducible hero
    // architecture + fill (→ resolution is the only lever and B1 ships documented NOT MET).
    // Default (no param) hides nothing — the shipped build is untouched. Applied for a few seconds
    // after init so asynchronously-added props (ModelLibrary) are also caught.
    const nodress = (new URLSearchParams(location.search).get('nodress') || '')
      .split(',').map((s) => s.trim()).filter(Boolean);
    (window as unknown as { __NODRESS?: string[] }).__NODRESS = nodress;   // harness proof of the toggle
    if (nodress.length) {
      this.hideTokens = nodress;
      this.hideUntil = performance.now() + 8000;
      // The chunk LOD re-asserts cell visibility every frame, so it must be told what the seam
      // hides — otherwise the ?nodress A/B lever measures nothing for chunked categories.
      this.drawBudget.suppress = (name) => this.matchesHide(name);
      this.drawBudget.suppressDirty = true;
      this.applyDressingRemoval();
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

    // PERF-3: expose the draw/triangle census ON WINDOW in the shipped build so every lane
    // (forma-forge prop budget, QA, harness) can attribute draw calls to the top-level scene
    // child that owns them, without injecting a script. On-demand only (no per-frame cost).
    // IMPORTANT: totalDraws/byTopLevel are SCENE-TOTAL (every mesh with a material, regardless of
    // frustum). The REAL per-frame cost the rasteriser pays is `info.calls` after a render (the
    // renderer.info.render snapshot); a hidden/off-screen mesh counts here but costs nothing live.
    (window as unknown as { __DRAW_BUDGET__?: () => unknown }).__DRAW_BUDGET__ = () => this.drawBudget.stats();
    (window as unknown as { __PERF_CENSUS__?: () => unknown }).__PERF_CENSUS__ = () => {
      const rows: Array<{ child: string; draws: number; tris: number; objects: number; instances: number }> = [];
      let tDraws = 0, tTris = 0, tObj = 0;
      for (const child of this.game.scene.children) {
        let draws = 0, tris = 0, objs = 0, inst = 0;
        child.traverse((o) => {
          objs++;
          const m = o as THREE.Object3D & {
            isMesh?: boolean; isInstancedMesh?: boolean; isPoints?: boolean; isLine?: boolean;
            count?: number; geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[];
          };
          const isM = m.isMesh === true || m.isInstancedMesh === true || m.isPoints === true || m.isLine === true;
          if (!isM || !m.visible) return;
          const cnt = m.isInstancedMesh ? (m.count ?? 1) : 1;
          const gp = m.geometry && m.geometry.getAttribute ? m.geometry.getAttribute('position') : null;
          const idx = m.geometry && m.geometry.getIndex ? m.geometry.getIndex() : null;
          tris += (idx ? idx.count / 3 : (gp ? gp.count / 3 : 0)) * cnt;
          draws += Array.isArray(m.material) ? m.material.length : 1; inst += cnt;
        });
        if (draws || tris) { rows.push({ child: child.name || child.type, draws, tris: Math.round(tris), objects: objs, instances: inst }); tDraws += draws; tTris += Math.round(tris); tObj += objs; }
      }
      rows.sort((a, b) => b.draws - a.draws);
      const info = this.game.renderer.info.render;
      // Labels per Director: *_SCENE_TOTAL is frustum-independent (structural bound); lastFrame* is
      // what the rasteriser actually paid on the previous render (the real per-frame cost). Call the
      // census right after a render so lastFrameCalls/lastFrameTris are meaningful.
      return {
        SCENE_TOTAL: { draws: tDraws, tris: tTris, objects: tObj, byTopLevel: rows },
        lastFrameCalls: info.calls, lastFrameTris: info.triangles,
        note: 'SCENE_TOTAL draws include off-frustum meshes; lastFrameCalls is the per-frame cost.',
      };
    };
  }

  /** Hide scene objects whose name matches a ?nodress token (exact, or `<token>`/`<token>_<n>`
   *  prefix, or `*`). Setting `.visible = false` on a Group prunes its whole subtree from render.
   *  Re-run by update() for a few seconds so async ModelLibrary props are also caught. On-demand/
   *  transient only — never a per-frame cost once the deadline passes. */
  /** Does a scene object name match a ?nodress token (exact, `<token>_…` / `<token>.…` prefix,
   *  or `*`)? Shared by the object-hiding pass and the DrawBudget suppression predicate so both
   *  agree on what the seam means. */
  private matchesHide(name: string): boolean {
    const tok = this.hideTokens;
    return tok.some((t) => t === '*' || name === t || name.startsWith(t + '_') || name.startsWith(t + '.'));
  }

  private applyDressingRemoval(): void {
    if (!this.hideTokens.length) return;
    this.game.scene.traverse((o) => {
      const nm = o.name;
      if (nm && this.matchesHide(nm)) o.visible = false;
    });
  }

  /** B20: pose the whole scene (sky dome, sun disc, directional/hemisphere/ambient, fog) to a
   *  time of day — t01 in [0,1] (0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset). Cheap,
   *  deterministic, and PUBLIC so the ui-vfx lane exposes `gm.setTimeOfDay` on top of it. Not
   *  called at boot, so the shipped default remains the fixed B4 golden-day pose. */
  setTimeOfDay(t01: number): DayState {
    const u = Math.max(0, Math.min(1, t01));
    const KEYS: Array<[number, LightPose]> = [[0, NIGHT_POSE], [GOLDEN_T, this.goldenPose], [0.5, NOON_POSE], [0.78, this.goldenPose], [1, NIGHT_POSE]];
    let A = KEYS[0]!, B = KEYS[KEYS.length - 1]!, f = 0;
    for (let i = 0; i < KEYS.length - 1; i++) {
      if (u >= KEYS[i]![0] && u <= KEYS[i + 1]![0]) { A = KEYS[i]!; B = KEYS[i + 1]!; f = (u - A[0]) / Math.max(1e-6, B[0] - A[0]); break; }
    }
    const P = A[1], Q = B[1];
    const lp = (a: number, b: number) => a + (b - a) * f;
    this.sun.position.copy(_dp.lerpVectors(P.sunP, Q.sunP, f));
    this.sun.target.position.copy(_dt.lerpVectors(P.sunT, Q.sunT, f));
    this.sun.target.updateMatrixWorld();
    this.sun.color.setHex(hexMix(P.sunC, Q.sunC, f));
    this.sun.intensity = lp(P.sunI, Q.sunI);
    this.hemi.color.setHex(hexMix(P.hemiSky, Q.hemiSky, f));
    this.hemi.groundColor.setHex(hexMix(P.hemiGround, Q.hemiGround, f));
    this.hemi.intensity = lp(P.hemiI, Q.hemiI);
    this.amb.color.setHex(hexMix(P.ambC, Q.ambC, f));
    this.amb.intensity = lp(P.ambI, Q.ambI);
    const fogColour = hexMix(P.fogC, Q.fogC, f);
    const fog = this.game.scene.fog as THREE.FogExp2 | null;
    if (fog && 'color' in fog) fog.color.setHex(fogColour);
    this.sky.setTimeOfDay(t01);
    const dir = _dp.copy(this.sun.position).sub(this.sun.target.position).normalize();
    // W1: campfire pools ramp with the sun. dir.y ≈ 0.96 at noon, 0.55 at the shipped golden
    // pose, ≈0.20 at the 19:36 dusk a playtest shoots, < 0 at night.
    if (this.campGlow) this.campGlow.setNight(Math.max(0, Math.min(1, (0.78 - dir.y) / 0.62)));
    return {
      sunDir: [dir.x, dir.y, dir.z],
      sunColour: this.sun.color.getHex(), sunIntensity: this.sun.intensity,
      ambientColour: this.amb.color.getHex(), ambientIntensity: this.amb.intensity,
      hemiSky: this.hemi.color.getHex(), hemiGround: this.hemi.groundColor.getHex(), hemiIntensity: this.hemi.intensity,
      fogColour,
    };
  }

  update(dt: number, now: number): void {
    // keep the ?nodress seam applied while props stream in asynchronously (bounded, transient)
    if (this.hideTokens.length && performance.now() < this.hideUntil) this.applyDressingRemoval();
    // Lazily keep OBB/BVH mesh collision synced as async Forma GLBs mount
    this.meshBvh.syncIfNeeded(this.game.scene, this.scene, dt);
    const fx = (this.game as unknown as {
      fx?: { grass?: boolean; sway?: boolean; fog?: boolean; campGlow?: boolean; waterRipples?: boolean };
      sway?: boolean;
    }).fx;
    // DRAW BUDGET: three.js already frustum-culls the chunked cells for free; this is the
    // distance half of the LOD (lean canopy/pine swap, far-cell suppression), ~300 cheap tests.
    this.drawBudget.update(this.game.camera);
    // river scroll + sparkle (B8)
    const waterOn = fx?.waterRipples ?? !this.game.quality.lowFx;
    if (this.riverTex && waterOn) {
      this.riverTex.offset.y -= dt * 0.1;
      this.riverTex.offset.x = Math.sin(now * 0.25) * 0.012;
      const wu = (this.mats.water.userData as {
        waterU?: { uRipOff: { value: THREE.Vector2 }; uGlintOff: { value: THREE.Vector2 } };
      }).waterU;
      if (wu) {
        wu.uRipOff.value.set((now * 0.04) % 1, -(now * 0.19) % 1);
        wu.uGlintOff.value.set(-(now * 0.055) % 1, (now * 0.13) % 1);
      }
    }
    if (this.mats.foam.map && waterOn) {
      this.mats.foam.map.offset.y -= dt * 0.8;
      this.mats.foam.map.offset.x = Math.sin(now * 2.1) * 0.05;
    }
    this.sky.drift(dt);
    // W1: campfire pools flicker and gate on distance
    const gp = this.game.player?.position;
    const glowOn = fx?.campGlow ?? !this.game.quality.lowFx;
    if (this.campGlow.group.visible !== glowOn) this.campGlow.group.visible = glowOn;
    if (glowOn) this.campGlow.animate(dt, now, gp ? gp.x : 0, gp ? gp.z : 0);
    this.ctx.gateLights(gp ? gp.x : 0, gp ? gp.z : 0);
    // Wind sway + banners (honours explicit FX toggle or quality tier)
    const swayOn = fx?.sway ?? !this.game.quality.lowFx;
    if (swayOn) {
      this.ctx.animate(dt, now);
      this.dressing.windU.value = now;
    }
    // Fog & waterfall mist toggle
    const fogOn = fx?.fog ?? !this.game.quality.lowFx;
    const fogObj = this.game.scene.fog as THREE.FogExp2 | null;
    if (fogObj && 'density' in fogObj) {
      const targetDensity = fogOn ? this.fogBaseDensity : 0;
      if (fogObj.density !== targetDensity) fogObj.density = targetDensity;
    }
    if (this.mats.mist.visible !== fogOn) this.mats.mist.visible = fogOn;

    // foam only shows near the falls
    const p = this.game.player?.position;
    const near = waterOn && (p ? Math.hypot(p.x - 31, p.z + 128) < 60 : false);
    for (const f of this.foamMeshes) f.visible = near;
    if (this.veilTex && waterOn) {
      this.veilTex.offset.y += dt * 1.1;   // the veils scroll DOWN-face
      const scr = this.veilTex.userData.scroll as { tex: THREE.Texture; spd: number; ring?: number }[] | undefined;
      if (scr) for (const s of scr) {
        if (s.ring) s.tex.offset.set(Math.sin(now * s.spd) * s.ring, Math.cos(now * s.spd * 0.87) * s.ring);
        else s.tex.offset.y += dt * s.spd;
      }
    }

    // Immediate grass toggle + periodic dressing tier check
    const grassOn = fx?.grass ?? this.game.quality.grass;
    if (this.dressing.grass.visible !== grassOn) this.dressing.grass.visible = grassOn;
    this.qualityCheck -= dt;
    if (this.qualityCheck <= 0) {
      this.qualityCheck = 1;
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
    // QA R3 §2 (B): the terrace garden walls / south parapet / gate posts are solid at
    // EXACT thickness — the 2 m nav grid cannot express a 0.7 m wall, so the player used
    // to walk chest-deep inside them. Fine band test in front of the coarse nav lookup.
    for (let i = 0; i < this.solidBands.length; i++) {
      const [x0, x1, z0, z1] = this.solidBands[i]!;
      if (x > x0 && x < x1 && z > z0 && z < z1) return false;
    }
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

  /** March the follow-camera's spring arm from the player's eye toward the desired anchor using
   *  coarse sampling + 6-step binary refinement (< 7 mm precision, no 0.45 m stepping) and
   *  consistent heightAt terrain checks. When OBB/BVH mesh collision is enabled, also clamps
   *  against solid world meshes (barns, transepts, Forma shacks). */
  camAnchorFor(px: number, py: number, pz: number, ax: number, ay: number, az: number): { x: number; y: number; z: number } {
    const STEPS = 22;
    const y0 = py + 1.35;
    const blockedAt = (t: number): boolean => {
      const x = px + (ax - px) * t;
      const y = y0 + (ay - y0) * t;
      const z = pz + (az - pz) * t;
      if (this.interiorAt(x, y, z) !== null) return false;
      const st = this.camStopAt(x, y, z);
      // Thin sign boards are already faded smoothly to glass by PlayerAvatar.updateBoardFade;
      // skipping board stops avoids the abrupt +2.4 m skyward "sign slam".
      if (st && !st.board) return true;
      if (mineHillAt(x, y, z) || abbeyWallAt(x, y, z)) return true;
      const s = this.heightAt(x, z);
      if (y < s + 0.15) return true;
      return false;
    };

    let lo = 0;
    let hit = false;
    let hi = 1;
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS;
      if (blockedAt(t)) { hi = t; hit = true; break; }
      lo = t;
    }
    let bestT = 1;
    if (hit) {
      for (let k = 0; k < 6; k++) {
        const mid = (lo + hi) * 0.5;
        if (blockedAt(mid)) hi = mid;
        else lo = mid;
      }
      bestT = lo;
    }
    if (this.meshBvh.enabled) {
      const bvhT = this.meshBvh.raycastSegment(px, y0, pz, ax, ay, az);
      if (bvhT < bestT) {
        const segLen = Math.hypot(ax - px, ay - y0, az - pz);
        const padT = segLen > 0.5 ? 0.28 / segLen : 0;
        bestT = Math.max(0.18, bvhT - padT);
      }
    }
    const rx = px + (ax - px) * bestT;
    let ry = y0 + (ay - y0) * bestT;
    const rz = pz + (az - pz) * bestT;
    const fl = this.interiorAt(rx, ry, rz);
    if (fl !== null) ry = Math.max(ry, fl + 0.7);
    return { x: rx, y: ry, z: rz };
  }

  /** The camera-stop box containing (x,y,z) with a small skin, or null. Linear scan —
   *  the table is a dozen boxes, ~22 march samples per frame. */
  private camStopAt(x: number, y: number, z: number): { y1: number; board?: boolean } | null {
    for (const b of this.camStops) {
      if (x > b.x0 - 0.18 && x < b.x1 + 0.18 && z > b.z0 - 0.18 && z < b.z1 + 0.18 &&
          y > b.y0 - 0.18 && y < b.y1 + 0.18) return b;
    }
    return null;
  }

  /** Un-trap the follow camera: if camPos ended up INSIDE a stop volume (a teleport, or the
   *  damped lerp crossing a thin board between frames), walk it back along the arm toward
   *  the player's eye to the first free point. Returns the input when already free. */
  camEscape(cx: number, cy: number, cz: number, px: number, py: number, pz: number): { x: number; y: number; z: number } {
    if (!this.camStopAt(cx, cy, cz)) return { x: cx, y: cy, z: cz };
    const y0 = py + 1.0;
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const x = cx + (px - cx) * t;
      const y = cy + (y0 - cy) * t;
      const z = cz + (pz - cz) * t;
      if (!this.camStopAt(x, y, z) && !abbeyWallAt(x, y, z)) return { x, y, z };
    }
    return { x: px, y: y0, z: pz };
  }

  /** Build the two solid tables from the SAME constants the builders use (Abbey gate is
   *  at ABBEY.gate = (0, 28); the terrace wall ring is at x ±21 / z −16 and 26, 0.7 m thick,
   *  the parapet band at z 25.6; dressing signposts and their post spacing are listed at
   *  Dressing.ts §signposts — positions copied with provenance, geometry NOT owned here). */
  private buildSolids(): void {
    const gy = this.hf ? this.hf.at(0, 28) : 0.6;           // the gate stands on raw heightfield
    const deck = 1.45;                                       // abbey terrace top (Abbey.ts FLOOR)
    const S = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, board = false) =>
      this.camStops.push({ x0, x1, y0, y1, z0, z1, board });
    const B = (x0: number, x1: number, z0: number, z1: number) => this.solidBands.push([x0, x1, z0, z1]);

    // ---- abbey gate: NORTHSHIRE board (re-proportioned onto the top lintel, 3.4 × 1.1),
    //      longitudinal rails, posts. Board = camera-lift stop; posts also block feet.
    S(-1.85, 1.85, gy + 4.05, gy + 5.35, 28.20, 28.62, true);
    for (const sx of [-1, 1]) {
      S(Math.min(sx * 1.5, sx * 2.35), Math.max(sx * 1.5, sx * 2.35), gy + 2.15, gy + 4.05, 24.2, 31.9);
      S(sx * 3.6 - 0.5, sx * 3.6 + 0.5, gy - 0.2, gy + 5.5, 27.55, 28.45);
      B(sx * 3.6 - 0.5, sx * 3.6 + 0.5, 27.55, 28.45);
    }
    // ---- terrace garden walls + piers (east/west x ±21, north z −16, south z 26 ring)
    for (const sx of [-1, 1]) {
      S(sx * 21 - 0.55, sx * 21 + 0.55, 0.9, deck + 2.75, -16.75, 26.75);
      B(sx * 21 - 0.85, sx * 21 + 0.85, -16.85, 26.85);
    }
    S(-21.85, 21.85, 0.9, deck + 2.75, -16.55, -15.65);
    B(-21.85, 21.85, -16.85, -15.35);
    // south: parapet (z 25.25–25.95) + wall (z 25.65–26.35) fuse into one solid except the
    // stair approach corridor |x| ≤ 4.3 (Abbey.ts now cuts the parapet there too)
    S(-21.85, -4.3, deck - 0.55, deck + 0.95, 25.05, 26.55);
    S(4.3, 21.85, deck - 0.55, deck + 0.95, 25.05, 26.55);
    B(-21.85, -4.3, 24.9, 26.7);
    B(4.3, 21.85, 24.9, 26.7);
    for (const sx of [-1, 1]) { // stair cheek walls
      S(sx * 6.9 - 0.45, sx * 6.9 + 0.45, 0.6, deck + 1.2, 26.05, 29.2);
      B(sx * 6.9 - 0.45, sx * 6.9 + 0.45, 26.05, 29.2);
    }

    // ---- dressing signposts (Dressing.ts §signposts): 2.9 × 1.2 boards between two posts
    for (const [sx3, sz3] of [[12, 34], [22, -4], [-4, -30], [-56, 38]] as const) {
      const y = this.hf ? this.hf.at(sx3, sz3) : 0;
      S(sx3 - 1.65, sx3 + 1.65, y + 1.55, y + 3.15, sz3 - 0.3, sz3 + 0.3, true);
    }
  }


  /** How much room the kind-2 spring arm has from (px,py,pz) along (dx,dy,dz) before it
   *  leaves the interior air the player stands in, or breaches the mine's actual ceiling
   *  (QA: Echo Ridge threshold — a fixed 3.9 m arm parked the camera OUTSIDE the portal
   *  for ~2 s at every walk-in, framed on porch timber). Returns the free length minus a
   *  0.5 m skin (never under 2.2 m — closer crowds the lens), or Infinity when the air runs past 14 m. */
  interiorArmLimit(px: number, py: number, pz: number, dx: number, dy: number, dz: number): number {
    if (this.interiorAt(px, py, pz) === null) return Infinity;
    const STEP = 0.25, N = 56;
    for (let i = 1; i <= N; i++) {
      const t = i * STEP;
      const x = px + dx * t, y = py + dy * t, z = pz + dz * t;
      const room = this.interiorAt(x, y, z);
      if (room === null) return Math.max(2.2, t - 0.5);
      const ceil = mineCeilAt(x, z);
      if (ceil > 0 && y > room + ceil - 0.45) return Math.max(2.2, t - 0.5);
    }
    return Infinity;
  }

  /** The air-ceiling the follow-camera must stay under inside the player's own interior
   *  volume (mine drift only — abbey rooms are kind 1 and have headroom to spare), or null. */
  interiorAirCeil(x: number, y: number, z: number): number | null {
    const f = this.interiorAt(x, y, z);
    if (f === null) return null;
    const ceil = mineCeilAt(x, z);
    return ceil > 0 ? f + ceil - 0.45 : null;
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
    // tunnel and chamber are always walkable (interior). Read off the AIR footprint, not
    // tunnelFloor(): tunnelFloor also answers in the NAV_SLACK margin around the drift (the
    // floor a player standing in a nav cell that only partly overlaps the drift is held at),
    // and baking the nav grid from THAT would let the walkable region chase the floor outward
    // one 2 m cell at a time.
    if (mineAirAt(x, z) !== null) return true;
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

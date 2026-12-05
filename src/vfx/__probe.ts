/**
 * __probe.ts — DEV-ONLY real-WebGL harness for src/vfx. **Nothing imports it**, so it stays out
 * of the production bundle (vite tree-shakes unreferenced modules), while `tsc --noEmit` still
 * typechecks it.
 *
 * Why it exists: `__selftest.ts` proves the CPU-side invariants, but a ShaderMaterial can be
 * perfectly type-correct and still fail to LINK on a real GPU (three does not auto-declare custom
 * varyings). That exact bug shipped once in this module. This probe builds its own canvas +
 * WebGLRenderer + scene, forces every vfx program to compile, and reports the GL errors.
 *
 * Run it inside any page (including the live game, it never touches the game's renderer):
 *
 *   const m = await import('/src/vfx/__probe.ts');
 *   window.__VFX_GL__ = m.runVfxGlProbe({ shots: true });
 *   console.table(window.__VFX_GL__.steps);
 *
 * ...or headless, bundled:
 *
 *   npx esbuild src/vfx/__probe.ts --bundle --format=esm --outfile=/tmp/probe.mjs
 *   # + a one-line html wrapper + chromium; the recipe is in NOTES_INTEGRATION.md §7
 */
import * as THREE from 'three';
import type { BusEvents, EventName, Game, MobHandle, MobKind } from '../state/types';
import { VfxSystem, type VfxDebug } from './VfxSystem';

type Handler<E extends EventName> = (p: BusEvents[E]) => void;

/** Stand-alone typed bus (the probe must not import core/EventBus — that would be coupling). */
class ProbeBus {
  private map = new Map<string, Set<Handler<EventName>>>();

  on<E extends EventName>(name: E, cb: Handler<E>): () => void {
    let set = this.map.get(name);
    if (!set) { set = new Set(); this.map.set(name, set); }
    set.add(cb as Handler<EventName>);
    return () => { set!.delete(cb as Handler<EventName>); };
  }

  emit<E extends EventName>(name: E, payload: BusEvents[E]): void {
    const set = this.map.get(name);
    if (!set) return;
    for (const cb of set) (cb as Handler<E>)(payload);
  }

  /** Fire a name that is not in the frozen contract yet (the contract-patch 'fx.shake'). */
  emitRaw(name: string, payload: unknown): void {
    this.emit(name as EventName, payload as never);
  }
}

export interface GlProbeOptions {
  width?: number;
  height?: number;
  /** capture a PNG data URL per step (only useful when driving it from CDP) */
  shots?: boolean;
  /** free the WebGL context at the end (default true — browsers cap live contexts) */
  releaseContext?: boolean;
}

export interface GlProbeStep {
  tag: string;
  sceneCalls: number;
  scenePoints: number;
  vfxCalls: number;
  vfx: VfxDebug;
}

export interface GlProbeResult {
  ok: boolean;
  gl: string;
  steps: GlProbeStep[];
  peakSceneCalls: number;
  /** vfx-attributed draw calls at their worst — the module budget is <= 8 */
  peakVfxCalls: number;
  programs: number;
  shaderErrors: string[];
  otherErrors: string[];
  images: Array<{ tag: string; png: string }>;
}

function makeMob(id: string, kind: MobKind, x: number, y: number, z: number): MobHandle {
  return {
    id, kind, name: id, level: 2, hp: 0, maxHp: 24,
    pos: new THREE.Vector3(x, y, z), object3d: new THREE.Object3D(),
    alive: false, targetable: true,
  };
}

/**
 * Builds an offscreen scene, drives every effect through the real bus, renders ~700 frames and
 * reports shader-link failures + true draw-call counts. Synchronous on purpose: every frame is
 * rendered before returning, so `toDataURL()` sees committed pixels.
 */
export function runVfxGlProbe(opts: GlProbeOptions = {}): GlProbeResult {
  const w = opts.width ?? 960;
  const h = opts.height ?? 540;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fb8d8);
  scene.fog = new THREE.FogExp2(0xbcd7e8, 0.009);
  const camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 400);
  camera.position.set(0, 2.7, 9.5);
  camera.lookAt(0, 1.3, 0);
  camera.updateMatrixWorld();

  scene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240, 1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x6f8a45 }),
  ));
  for (let i = 0; i < 5; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 1.1), new THREE.MeshLambertMaterial({ color: 0x8a744e }));
    post.position.set(-5 + i * 2.5, 1.2, -4.5);
    scene.add(post);
  }
  scene.add(new THREE.DirectionalLight(0xffedc4, 1.5));
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x405020, 0.7));

  const bus = new ProbeBus();
  const game = {
    bus, input: null, renderer, scene, camera,
    quality: { grass: true, fps: 60, lowFx: false },
    world: null, player: null, registerSystem(): void { /* the probe drives update() itself */ },
  } as unknown as Game;

  const vfx = new VfxSystem(game);
  vfx.init(game);
  // a PlayerAvatar stand-in (position + yaw only): without it onSwing() bails defensively and
  // the arc-trail program would never be compiled.
  (game as unknown as { player: unknown }).player = { position: new THREE.Vector3(0, 0, 3.4), yaw: Math.PI };

  // 5 anchors == the 5 posts above, ONE flame each. (The old rig left 2 posts dark, and
  // the L4 critic rightly read that as "flameless pillar".)
  const anchors = [-5, -2.5, 0, 2.5, 5].map((x) => {
    const o = new THREE.Object3D();
    o.position.set(x, 2.5, -4.5);
    scene.add(o);
    return o;
  });

  const steps: GlProbeStep[] = [];
  const images: Array<{ tag: string; png: string }> = [];
  const captured: string[] = [];
  const realError = console.error;
  console.error = (...a: unknown[]): void => { captured.push(a.map(String).join(' ')); realError(...a); };

  let t = 0;
  const frame = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      t += 1 / 60;
      vfx.update(1 / 60, t);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    }
  };
  const step = (tag: string, body: () => void, frames = 1): void => {
    body();
    frame(frames);
    const info = renderer.info;
    const dbg = vfx.debugInfo();
    steps.push({
      tag,
      sceneCalls: info.render.calls,
      scenePoints: info.render.points,
      vfxCalls: dbg.drawCalls,
      vfx: dbg,
    });
    if (opts.shots) images.push({ tag, png: canvas.toDataURL('image/png') });
  };

  step('boot', () => { /* warm up: compiles the pool + pollen */ }, 20);
  step('torches', () => {
    // one flame on EVERY post — L4 critic: "one of five test pillars has no flame at all"
    anchors.forEach((a, i) => vfx.attachFlame(a, { scale: 0.95, phase: i * 0.19 }));
  }, 8);
  step('swing-hit', () => {
    bus.emit('combat.swing', { source: 'player', hit: true, crit: false });
    bus.emit('combat.hit', { target: makeMob('kobold_vermin_1', 'kobold_vermin', 0, 0, 0), amount: 14, crit: false });
  }, 2);
  step('crit-overkill', () => {
    bus.emit('combat.swing', { source: 'player', hit: true, crit: true });
    bus.emit('combat.hit', { target: makeMob('kobold_vermin_1', 'kobold_vermin', 0.4, 0, 0.2), amount: 40, crit: true, overkill: true });
  }, 3);
  step('death-dust-decal', () => {
    const wolf = makeMob('timber_wolf_2', 'timber_wolf', 1.4, 0, 0.6);
    bus.emit('mob.died', { kind: 'timber_wolf', npcId: wolf.id, pos: wolf.pos.clone(), handle: wolf });
    bus.emit('mob.flee', { kind: 'kobold_worker' });
    vfx.dustPuff(new THREE.Vector3(-1.5, 0, 1.5), { count: 10, radius: 0.5 });
  }, 10);
  step('quest-spiral', () => { bus.emit('quest.accepted', { quest: 'a_threat_within' }); }, 36);
  step('levelup-pillar', () => { bus.emit('levelup', { level: 2 }); }, 10);
  step('levelup-ring', () => { /* continue the show */ }, 26);
  step('settled', () => { /* drain */ }, 240);
  step('fx.shake', () => { bus.emitRaw('fx.shake', { magnitude: 0.22 }); }, 2);
  step('worst-case', () => {
    for (let i = 0; i < 60; i++) {
      bus.emit('combat.hit', { target: makeMob('kobold_vermin_1', 'kobold_vermin', 0, 0, 0), amount: 9, crit: i % 3 === 0 });
      bus.emit('combat.swing', { source: 'player', hit: true, crit: false });
      if (i % 15 === 0) frame(1);
    }
    bus.emit('levelup', { level: 3 });
  }, 1);
  step('lowfx', () => {
    vfx.clearTransient();
    game.quality.lowFx = true;
    vfx.hitSpark(new THREE.Vector3(0, 1.2, 0), true);
  }, 30);
  step('disposed', () => { vfx.dispose(); }, 4);

  console.error = realError;
  const shaderErrors = captured.filter((e) => /Shader Error|WebGLProgram|ERROR: 0:|VALIDATE_STATUS/.test(e));
  const otherErrors = captured.filter((e) => !shaderErrors.includes(e) && !/favicon|404/.test(e));
  let peakSceneCalls = 0;
  let peakVfxCalls = 0;
  for (const s of steps) {
    peakSceneCalls = Math.max(peakSceneCalls, s.sceneCalls);
    peakVfxCalls = Math.max(peakVfxCalls, s.vfxCalls);
  }
  const glName = renderer.getContext() instanceof WebGL2RenderingContext ? 'webgl2' : 'webgl1';
  const programs = renderer.info.programs?.length ?? 0;
  renderer.dispose();
  if (opts.releaseContext !== false) renderer.forceContextLoss();

  return {
    ok: shaderErrors.length === 0 && otherErrors.length === 0 && peakVfxCalls <= 8,
    gl: glName,
    steps,
    peakSceneCalls,
    peakVfxCalls,
    programs,
    shaderErrors,
    otherErrors,
    images,
  };
}

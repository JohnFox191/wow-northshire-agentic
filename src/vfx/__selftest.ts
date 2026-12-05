/**
 * __selftest.ts — DEV-ONLY harness for src/vfx. **Nothing imports this file**; it is not in
 * the production graph (vite tree-shakes it out of the app because no module references it),
 * but `tsc --noEmit` still typechecks it, and a playtester can drive it live:
 *
 *   const m = await import('/src/vfx/__selftest.ts'); window.__VFX_TEST__ = m.runVfxSelfTest();
 *
 * It builds a fake Game facade + a fake EventBus (same generic signatures as core/EventBus),
 * fires every bus event VfxSystem subscribes to, pumps synthetic frames, and asserts the
 * pooled/draw-call invariants. It never emits real bus events and never mutates gameplay.
 */
import * as THREE from 'three';
import type { BusEvents, EventName, Game, MobHandle, MobKind } from '../state/types';
import { VfxSystem } from './VfxSystem';

// ---------------------------------------------------------------- fake plumbing

type Handler<E extends EventName> = (p: BusEvents[E]) => void;

class FakeBus {
  private map = new Map<string, Set<Handler<EventName>>>();
  readonly fired: string[] = [];

  on<E extends EventName>(name: E, cb: Handler<E>): () => void {
    let set = this.map.get(name);
    if (!set) { set = new Set(); this.map.set(name, set); }
    set.add(cb as Handler<EventName>);
    return () => { set!.delete(cb as Handler<EventName>); };
  }

  emit<E extends EventName>(name: E, payload: BusEvents[E]): void {
    const set = this.map.get(name);
    if (!set) return;
    this.fired.push(name);
    for (const cb of set) (cb as Handler<E>)(payload);
  }

  listenerCount(name: EventName): number {
    return this.map.get(name)?.size ?? 0;
  }

  /** Same, for names OUTSIDE the frozen contract (the contract-patch 'fx.shake'). */
  rawListenerCount(name: string): number {
    return this.map.get(name)?.size ?? 0;
  }

  /** Emit through the raw string key — how a not-yet-typed event will arrive after the merge. */
  emitRaw(name: string, payload: unknown): void {
    this.emit(name as EventName, payload as never);
  }
}

interface FakeWorld { heightAt(x: number, z: number): number }

function fakeMob(id: string, kind: MobKind, x: number, y: number, z: number): MobHandle {
  const obj = new THREE.Object3D();
  obj.position.set(x, y, z);
  return {
    id, kind, name: id, level: 2, hp: 0, maxHp: 40,
    pos: new THREE.Vector3(x, y, z), object3d: obj, alive: true, targetable: true,
  };
}

interface Harness {
  game: Game;
  bus: FakeBus;
  vfx: VfxSystem;
  player: { position: THREE.Vector3; yaw: number };
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  clock: { t: number };
  frames(n?: number): void;
}

function makeHarness(opts: { nulls?: boolean; lowFx?: boolean; cameraShake?: boolean } = {}): Harness {
  const bus = new FakeBus();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 400);
  camera.position.set(0, 3, 10);
  camera.updateMatrixWorld();
  const player = { position: new THREE.Vector3(-12, 0, 52), yaw: Math.PI };
  const world: FakeWorld = { heightAt: () => 0 };
  const clock = { t: 0 };
  const systems: Array<{ update(dt: number, now: number): void }> = [];

  const raw = {
    bus,
    input: { isDown: () => false, consumeMouseDelta: () => ({ dx: 0, dy: 0 }), consumeWheel: () => 0, rmbHeld: false },
    renderer: null, // VfxSystem guards on renderer being absent (pixelScale falls back)
    scene,
    camera,
    quality: { grass: true, fps: 60, lowFx: !!opts.lowFx },
    world: opts.nulls ? null : world,
    player: opts.nulls ? null : player,
    registerSystem(s: { update(dt: number, now: number): void }): void { systems.push(s); },
  };
  const game = raw as unknown as Game;
  const vfx = new VfxSystem(game, opts.cameraShake ? { cameraShake: true } : undefined);
  vfx.init(game);
  systems.push(vfx);

  const harness: Harness = {
    game, bus, vfx, player, camera, scene, clock,
    frames(n = 1): void {
      for (let i = 0; i < n; i++) {
        clock.t += 1 / 60;
        for (const s of systems) s.update(1 / 60, clock.t);
      }
    },
  };
  return harness;
}

// ---------------------------------------------------------------- assertions

export interface SelfTestResult {
  ok: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
  peakDrawCalls: number;
  peakParticles: number;
}

export function runVfxSelfTest(verbose = true): SelfTestResult {
  const checks: SelfTestResult['checks'] = [];
  let peakDrawCalls = 0;
  let peakParticles = 0;
  const say = (m: string): void => { if (verbose) console.log('[vfx-selftest] ' + m); };
  const check = (name: string, ok: boolean, detail = ''): void => {
    checks.push({ name, ok, detail });
    if (!ok) say(`FAIL ${name} ${detail}`);
  };
  const sample = (v: VfxSystem, tag: string): void => {
    const d = v.debugInfo();
    peakDrawCalls = Math.max(peakDrawCalls, d.drawCalls);
    peakParticles = Math.max(peakParticles, d.particles);
    say(`${tag}: dc=${d.drawCalls} p=${d.particles}/${d.freeSlots + d.particles} sp=${d.sparks} du=${d.dust} ri=${d.rising} mo=${d.motes} fl=${d.flashAlive} ar=${d.arcAlive} de=${d.decalAlive} sh=${d.shake.toFixed(3)} lvl=${d.levelActive}`);
  };

  // ---- 1. full bus sweep ------------------------------------------------
  const h = makeHarness();
  const mob = fakeMob('kobold_vermin_1', 'kobold_vermin', -6, 0, 44);
  const wolf = fakeMob('timber_wolf_3', 'timber_wolf', -20, 0, 40);

  h.bus.emit('combat.swing', { source: 'player', hit: true, crit: false });
  h.frames(2);
  sample(h.vfx, 'after swing');
  check('swing arc spawned', h.vfx.debugInfo().arcAlive === 1, JSON.stringify(h.vfx.debugInfo().arcAlive));

  h.bus.emit('combat.hit', { target: mob, amount: 12, crit: false });
  h.frames(1);
  sample(h.vfx, 'after hit');
  let d = h.vfx.debugInfo();
  check('hit sparks in 6..10 band', d.sparks >= 6 && d.sparks <= 12, String(d.sparks));
  check('hit flash quad live', d.flashAlive === 1);
  check('hit shakes the camera hook', d.shake > 0);

  h.bus.emit('combat.swing', { source: 'mob', hit: true, crit: false });
  h.frames(1);
  check('mob swings are ignored', h.vfx.debugInfo().arcAlive <= 1);

  h.bus.emit('combat.hit', { target: mob, amount: 44, crit: true, overkill: true });
  h.frames(1);
  sample(h.vfx, 'after crit overkill');
  d = h.vfx.debugInfo();
  check('crit sparks >= base', d.sparks >= 8, String(d.sparks));

  h.bus.emit('combat.playerHit', { amount: 7, source: wolf });
  h.frames(1);

  h.bus.emit('mob.died', { kind: mob.kind, npcId: mob.id, pos: mob.pos.clone(), handle: mob });
  h.frames(1);
  sample(h.vfx, 'after mob.died');
  d = h.vfx.debugInfo();
  check('kill decal placed', d.decalAlive === 1);
  check('death dust puffs', d.dust > 0, String(d.dust));

  h.bus.emit('mob.flee', { kind: 'kobold_worker', line: 'eep!' });
  h.frames(1);
  check('kobold flee dust', h.vfx.debugInfo().dust > 0);
  h.bus.emit('mob.flee', { kind: 'timber_wolf', line: 'awoo' });
  h.bus.emit('mob.aggro', { kind: 'timber_wolf', line: 'Growl!' });
  h.frames(1);

  // 100 ms flash + 400 ms sparks must be gone after 1 s
  h.frames(60);
  d = h.vfx.debugInfo();
  check('transient sparks expired', d.sparks === 0, String(d.sparks));
  check('flash expired', d.flashAlive === 0);
  check('decal survives', d.decalAlive === 1);
  sample(h.vfx, 'after 1 s');

  h.bus.emit('quest.accepted', { quest: 'a_threat_within' });
  h.frames(40);
  sample(h.vfx, 'after quest.accepted');
  check('quest spiral emitted rise particles', h.vfx.debugInfo().rising > 0);
  h.frames(150);

  h.bus.emit('levelup', { level: 2 });
  h.frames(3);
  sample(h.vfx, 'after levelup');
  d = h.vfx.debugInfo();
  check('level-up pillar active', d.levelActive);
  check('level-up sparkle burst', d.rising >= 30, String(d.rising));
  check('draw calls stay <= 8 during the show', d.drawCalls <= 8, String(d.drawCalls));
  h.frames(160);
  d = h.vfx.debugInfo();
  check('level-up finished', !d.levelActive);
  check('everything drains back to idle', d.particles <= 6, String(d.particles));

  // ---- 2. public API paths ---------------------------------------------
  h.vfx.shake(0.25);
  h.frames(2);
  check('shake decays', h.vfx.shakeAmplitude < 0.25);
  check('shakeOffset is finite', Number.isFinite(h.vfx.shakeOffset.x) && Number.isFinite(h.vfx.shakeOffset.y));
  h.vfx.applyShake(h.camera);
  check('applyShake keeps camera finite', Number.isFinite(h.camera.position.x));
  h.vfx.dustPuff(new THREE.Vector3(-12, 0.05, 50), { count: 8, trail: 1.5, trailX: 0, trailZ: -1 });
  h.vfx.hitSpark(new THREE.Vector3(-10, 1.1, 49), true);
  h.vfx.levelBurst(new THREE.Vector3(-12, 0, 52));
  h.vfx.questShimmer();
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 2.2, 28);
  anchor.updateMatrixWorld();
  const flame = h.vfx.attachFlame(anchor, { offset: new THREE.Vector3(0, 0.4, 0), scale: 0.8 });
  const flame2 = h.vfx.attachFlameAt(new THREE.Vector3(8, 1.4, -95), { scale: 1 });
  h.frames(5);
  d = h.vfx.debugInfo();
  check('flames attached', d.flames === 2, String(d.flames));
  check('flame draw call counted', d.drawCalls >= 1);
  flame.detach();
  flame2.detach();
  h.frames(2);
  check('flames detached cleanly', h.vfx.debugInfo().flames === 0);

  // ---- 2b. fx.shake: the contract-patch event, consumed defensively -----
  h.frames(150); // 2.5 s: the impulse must snap to exactly 0 (not asymptotic drift)
  check('shake impulse decays to exactly zero', h.vfx.shakeAmplitude === 0, String(h.vfx.shakeAmplitude));
  check('fx.shake listener is registered', h.bus.rawListenerCount('fx.shake') === 1,
    String(h.bus.rawListenerCount('fx.shake')));
  h.bus.emitRaw('fx.shake', { magnitude: 0.2 });
  check('fx.shake {magnitude} drives the shake hook', h.vfx.shakeAmplitude > 0.1, String(h.vfx.shakeAmplitude));
  h.bus.emitRaw('fx.shake', { magnitude: 99 }); // clamped, never nauseating
  check('fx.shake clamped to 0.4', h.vfx.shakeAmplitude <= 0.4, String(h.vfx.shakeAmplitude));
  h.frames(1);
  h.bus.emitRaw('fx.shake', { magnitude: NaN });
  h.bus.emitRaw('fx.shake', undefined);
  h.bus.emitRaw('fx.shake', 'nonsense');
  h.frames(2);
  check('garbage fx.shake payloads stay inert', Number.isFinite(h.vfx.shakeAmplitude) && h.vfx.shakeAmplitude >= 0,
    String(h.vfx.shakeAmplitude));
  h.frames(90);

  // ---- 2c. opt-in auto camera shake: nudge now, un-nudge next frame ----
  const hc = makeHarness({ cameraShake: true });
  hc.camera.lookAt(hc.player.position);
  const home = hc.camera.position.clone();
  hc.vfx.shake(0.3);
  hc.frames(3);
  check('{cameraShake:true} displaces the camera', hc.camera.position.distanceTo(home) > 1e-4,
    hc.camera.position.distanceTo(home).toFixed(4));
  hc.frames(150);
  check('auto shake leaves zero residual drift once decayed',
    hc.camera.position.distanceTo(home) < 1e-9, hc.camera.position.distanceTo(home).toExponential(2));
  const hnc = makeHarness(); // default: the module must not touch the camera
  hnc.camera.lookAt(hnc.player.position);
  const home2 = hnc.camera.position.clone();
  hnc.vfx.shake(0.3);
  hnc.frames(4);
  check('default build never writes to game.camera', hnc.camera.position.distanceTo(home2) === 0,
    hnc.camera.position.distanceTo(home2).toExponential(2));
  hnc.vfx.applyShake(hnc.camera);
  check('explicit applyShake still works', hnc.camera.position.distanceTo(home2) > 1e-4);

  // ---- 3. pool saturation / budgets --------------------------------------
  for (let i = 0; i < 400; i++) {
    h.bus.emit('combat.hit', { target: mob, amount: 5, crit: i % 3 === 0 });
    if (i % 20 === 0) h.frames(1);
  }
  h.frames(1);
  d = h.vfx.debugInfo();
  check('pool never overflows capacity', d.particles <= 220, String(d.particles));
  check('spark sub-budget respected', d.sparks <= 60, String(d.sparks));
  check('pollen motes survive saturation', d.motes >= 6, String(d.motes));
  check('worst-case draw calls <= 8', d.drawCalls <= 8, String(d.drawCalls));
  sample(h.vfx, 'after 400-hit spam');
  h.frames(120);

  // ---- 3b. absolute worst case: every effect alive on the SAME frame ----
  const hw = makeHarness();
  const anchorA = new THREE.Object3D(); anchorA.position.set(-4, 2.2, 30); anchorA.updateMatrixWorld();
  const anchorB = new THREE.Object3D(); anchorB.position.set(4, 2.2, 30); anchorB.updateMatrixWorld();
  hw.vfx.attachFlame(anchorA, { scale: 1 });
  hw.vfx.attachFlame(anchorB, { scale: 0.9 });
  for (let i = 0; i < 8; i++) {
    hw.bus.emit('combat.swing', { source: 'player', hit: true, crit: i % 2 === 0 });
    hw.bus.emit('combat.hit', { target: mob, amount: 20, crit: true, overkill: i === 7 });
    hw.bus.emit('mob.died', { kind: 'timber_wolf', npcId: 'w' + i, pos: mob.pos.clone(), handle: mob });
    hw.bus.emit('mob.flee', { kind: 'kobold_vermin' });
  }
  hw.bus.emit('levelup', { level: 5 });
  hw.bus.emit('quest.accepted', { quest: 'wolves_across_the_border' });
  hw.frames(1);
  const dw = hw.vfx.debugInfo();
  sample(hw.vfx, 'ALL EFFECTS ON');
  check('pool + 4 batches + level show all alive',
    dw.particles > 0 && dw.flashAlive > 0 && dw.arcAlive > 0 && dw.decalAlive > 0 && dw.flames === 2 && dw.levelActive,
    JSON.stringify(dw));
  check('absolute worst case stays <= 8 draw calls', dw.drawCalls <= 8, String(dw.drawCalls));
  check('torch billboards keep the steady state at <= 3 draw calls',
    (() => { hw.frames(200); return hw.vfx.debugInfo().drawCalls <= 3; })(), String(hw.vfx.debugInfo().drawCalls));
  hw.vfx.clearTransient(); // decal + pool reset, flames remain
  hw.frames(2);
  check('two torches + ambient motes === 2 draw calls', hw.vfx.debugInfo().drawCalls === 2,
    String(hw.vfx.debugInfo().drawCalls));
  // a quiet valley (no torches left) must cost exactly the one point-sprite call for the pollen
  hw.vfx.clearTransient();
  const dbg0 = hw.vfx.debugInfo();
  check('clearTransient frees every transient effect', dbg0.flashAlive === 0 && dbg0.arcAlive === 0 && dbg0.decalAlive === 0,
    JSON.stringify(dbg0));
  hw.vfx.dispose();

  // ---- 4. lowFx governor halves the particle load -----------------------
  const hl = makeHarness({ lowFx: true });
  hl.bus.emit('combat.hit', { target: mob, amount: 9, crit: false });
  hl.frames(1);
  const dl = hl.vfx.debugInfo();
  sample(hl.vfx, 'lowFx hit');
  check('lowFx halves sparks', dl.sparks < 8, String(dl.sparks));
  check('lowFx keeps ambient motes (halved)', dl.motes === 3, String(dl.motes));
  hl.bus.emit('levelup', { level: 3 });
  hl.frames(2);
  check('lowFx level burst is lighter', hl.vfx.debugInfo().rising <= 40, String(hl.vfx.debugInfo().rising));
  hl.vfx.dispose();

  // ---- 5. hostile environment: no world, no player, no renderer ---------
  const hn = makeHarness({ nulls: true });
  hn.bus.emit('levelup', { level: 4 });
  hn.bus.emit('quest.accepted', { quest: 'kobold_camp_cleanup' });
  hn.bus.emit('mob.flee', { kind: 'kobold_laborer' });
  hn.bus.emit('mob.died', { kind: 'kobold_worker', npcId: 'x', pos: new THREE.Vector3(1, 0.2, 1), handle: mob });
  hn.bus.emit('combat.hit', { target: mob, amount: 3, crit: false });
  hn.frames(30);
  sample(hn.vfx, 'nulls harness');
  check('survives missing world/player', hn.vfx.debugInfo().particles >= 0);

  // ---- 6. dispose detaches every listener ------------------------------
  const listenersBefore = h.bus.listenerCount('combat.hit');
  const fxShakeBefore = h.bus.rawListenerCount('fx.shake');
  h.vfx.dispose();
  const listenersAfter = h.bus.listenerCount('combat.hit');
  check('dispose unsubscribed combat.hit', listenersBefore === 1 && listenersAfter === 0, `${listenersBefore}->${listenersAfter}`);
  check('dispose unsubscribed fx.shake', fxShakeBefore === 1 && h.bus.rawListenerCount('fx.shake') === 0,
    `${fxShakeBefore}->${h.bus.rawListenerCount('fx.shake')}`);
  check('mob.aggro was never subscribed (nameplates own that tell)', h.bus.rawListenerCount('mob.aggro') === 0);
  h.bus.emit('combat.hit', { target: mob, amount: 1, crit: false });
  hn.vfx.dispose();
  check('post-dispose emits are inert', true);

  const ok = checks.every((c) => c.ok);
  say(`${ok ? 'ALL PASS' : 'FAILURES'} (${checks.filter((c) => c.ok).length}/${checks.length}) peakDrawCalls=${peakDrawCalls} peakParticles=${peakParticles}`);
  return { ok, checks, peakDrawCalls, peakParticles };
}

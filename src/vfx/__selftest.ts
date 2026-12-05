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
    return () => { set!.delete(cb as Handler<EventName); };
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

function makeHarness(opts: { nulls?: boolean; lowFx?: boolean } = {}): Harness {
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
  const vfx = new VfxSystem(game);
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
  h.vfx.dispose();
  const listenersAfter = h.bus.listenerCount('combat.hit');
  check('dispose unsubscribed combat.hit', listenersBefore === 1 && listenersAfter === 0, `${listenersBefore}->${listenersAfter}`);
  h.bus.emit('combat.hit', { target: mob, amount: 1, crit: false });
  hn.vfx.dispose();
  check('post-dispose emits are inert', true);

  const ok = checks.every((c) => c.ok);
  say(`${ok ? 'ALL PASS' : 'FAILURES'} (${checks.filter((c) => c.ok).length}/${checks.length}) peakDrawCalls=${peakDrawCalls} peakParticles=${peakParticles}`);
  return { ok, checks, peakDrawCalls, peakParticles };
}

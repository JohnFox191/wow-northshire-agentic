/**
 * Runtime service locator + shared helpers for the 3b gameplay track.
 *
 * WHY THIS FILE EXISTS: src/main.ts is FROZEN — it constructs every system with
 * `new X(game)` and never hands the instances to each other. Systems therefore
 * self-register here in their `init()` and look each other up lazily. Only
 * `src/ui/**` (this track's folder) knows about this, so the orchestrator can
 * delete it without touching the frozen contract.
 *
 * It also installs `window.__WOW_DEBUG__`, the playtest-inspection surface.
 */
import * as THREE from 'three';
import type { Game, MobHandle, NpcHandle, QualityTier } from '../state/types';
import type { NpcSystem } from '../entities/Npc';
// P1-2b (nodded by the Director, same additive family as HOOK-SNAP): the gear layer reports which kit
// assets it asked for and which ones did not arrive, so a harness row can distinguish "nothing missing"
// from "nothing asked" -- see docs/GAMEPLAY_AUDIT.md and src/entities/CharacterGear.ts.
import { missingGearAssets, requestedGearAssets } from '../entities/CharacterGear';
import type { EnemySystem, MobState } from '../entities/Enemy';
import type { CombatSystem } from '../combat/Combat';
import type { LootSystem } from '../combat/Loot';
import type { FloatingText } from '../combat/FloatingText';
import type { QuestSystem, MarkerInfo } from '../quests/QuestSystem';
import type { AudioEngine } from '../audio/AudioEngine';
import { installCharacterPanel } from './CharacterPanel';
import { ABILITIES } from '../combat/Combat';

export interface Runtime {
  game: Game | null;
  npc: NpcSystem | null;
  enemy: EnemySystem | null;
  combat: CombatSystem | null;
  loot: LootSystem | null;
  floaters: FloatingText | null;
  quests: QuestSystem | null;
  audio: AudioEngine | null;
  /** Every root Object3D that a world click/hover raycast may pick (userData.pick set). */
  pickables: THREE.Object3D[];
  phase: 'boot' | 'play' | 'endcard';
  uiHidden: boolean;
  /** NPC whose dialogue window is open (NPC turns to face you — Classic mannerliness). */
  openNpcId: string | null;
  /** true while a text entry (chat box) has focus — systems must ignore hotkeys */
  textFocus: boolean;
  /** Last throttled hover-raycast result, consumed by the tooltip. */
  hover: { type: 'npc' | 'mob' | 'crate'; id: string } | null;
}

/** The single shared registry instance. */
export const RT: Runtime = {
  game: null,
  npc: null,
  enemy: null,
  combat: null,
  loot: null,
  floaters: null,
  quests: null,
  audio: null,
  pickables: [],
  phase: 'boot',
  uiHidden: false,
  openNpcId: null,
  textFocus: false,
  hover: null,
};

export type PickKind = 'npc' | 'mob' | 'crate' | 'corpse';

/**
 * Marks an Object3D as world-clickable and adds it to the shared raycast set.
 * Writes BOTH userData shapes: our own `pick` and main.ts/World.ts's
 * `pickable = { kind, id }` contract, so the click router works after the 3a merge.
 */
export function registerPickable(obj: THREE.Object3D, kind?: PickKind, id?: string): void {
  if (kind && id) {
    obj.userData.pick = { type: kind === 'corpse' ? 'mob' : kind, id };
    obj.userData.pickable = { kind, id };
  }
  RT.pickables.push(obj);
}

/** Reads either userData shape off a picked object (or its parents). */
export function readPick(obj: THREE.Object3D | null): { kind: PickKind; id: string } | null {
  let o: THREE.Object3D | null = obj;
  while (o) {
    const a = o.userData.pick as { type?: string; id?: string } | undefined;
    if (a?.id) return { kind: (a.type as PickKind) ?? 'mob', id: a.id };
    const b = o.userData.pickable as { kind?: string; id?: string } | undefined;
    if (b?.id) return { kind: (b.kind as PickKind) ?? 'mob', id: b.id };
    o = o.parent;
  }
  return null;
}

// ---------------------------------------------------------------- math helpers

export function dist2D(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx, dz = az - bz;
  return Math.hypot(dx, dz);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Shortest signed angular difference b→a, in radians (-π..π). */
export function angleDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export interface ScreenPos { x: number; y: number; onScreen: boolean; depth: number }

const _v = new THREE.Vector3();

/** Project a world point to CSS pixels. Reuses one Vector3 — safe for hot loops. */
export function project(game: Game, x: number, y: number, z: number, out: ScreenPos): ScreenPos {
  _v.set(x, y, z).project(game.camera);
  out.x = (_v.x * 0.5 + 0.5) * window.innerWidth;
  out.y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
  out.depth = _v.z;
  out.onScreen = _v.z < 1 && _v.x > -1.35 && _v.x < 1.35 && _v.y > -1.35 && _v.y < 1.35;
  return out;
}

export function newScreenPos(): ScreenPos { return { x: 0, y: 0, onScreen: false, depth: 0 }; }

// ---------------------------------------------------------------- money / text

/** 1234 → "1 gold, 2 silver, 34 copper" style compact Classic money string. */
/** true when launched with ?headless=1 (automated playtests: skip audio + boot gate) */
export function isHeadless(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('headless') === '1';
  } catch {
    return false;
  }
}

export function fmtMoney(copper: number): string {
  const g = Math.floor(copper / 10000);
  const s = Math.floor((copper % 10000) / 100);
  const c = Math.floor(copper % 100);
  const parts: string[] = [];
  // deck CD1 P2: Classic writes money long-form and capitalised — "25 Silver 0 Copper."
  if (g) parts.push(`${g} Gold`);
  if (s) parts.push(`${s} Silver`);
  if (c || !parts.length) parts.push(`${c} Copper`);
  return parts.join(', ');
}

/** Silver-only shorthand used in the "You receive:" line. */
export function fmtSilver(copper: number): string {
  if (copper <= 0) return '0 Silver';
  if (copper < 100) return `${copper} Copper`;
  if (copper < 10000) return `${(copper / 100).toFixed(0)} Silver`;
  return `${(copper / 10000).toFixed(1)} Gold`;
}

/** Classic `<name>` / `<class>` / `<race>` template substitution. */
export function tmpl(text: string, name = 'Citizen', cls = 'Warrior', race = 'Human'): string {
  return text.replace(/<name>/g, name).replace(/<class>/g, cls).replace(/<race>/g, race);
}

export const PLAYER_NAME = 'Northshire Volunteer';

// ---------------------------------------------------------------- DOM helpers

export function el(tag: string, cls: string | undefined, parent?: HTMLElement, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

export function byId(id: string): HTMLElement | null {
  return document.getElementById(id);
}

/** Classic shows "?? " for mobs that outscaled the player by 3+. */
export function mobLevelPrefix(mobLevel: number, playerLevel: number): string {
  return mobLevel > playerLevel + 2 ? '?? ' : '';
}

/** Quality colour used for item names (Classic: poor grey/common white/uncommon green/rare blue). */
export const QUALITY_COLOR = ['#8a8a8a', '#ffffff', '#1eff00', '#40c0ff'];

// ---------------------------------------------------------------- debug surface

/**
 * B15: optional framing controls for `__WOW_DEBUG__.teleport`. Kept OPTIONAL so every
 * existing two-argument call (`teleport(x, z)`) keeps compiling and behaving exactly as
 * before — QA drivers depend on that signature.
 *   face — [x, z] world point to turn the camera toward (aimAt-equivalent yaw).
 *   seat — re-seat the spring camera's pitch + distance to a framed default so a
 *          teleport can no longer land looking at empty sky (the B15 residual of B2).
 */
export interface TeleportOpts { face?: [number, number]; seat?: boolean }

export interface DebugSnapshot {
  version: string;
  fps: number;
  phase: string;
  /** B20: the GM day/night clock (0–24). Defaults to 12 (noon). Stable key, additive. */
  /** The hour LAST POSED through `gm.setTimeOfDay`, initialised to noon — NOT a running clock.
   *  B20/B28 made the sky a *posed* state (`Sky.setTimeOfDay(t01)`), there is no self-advancing
   *  day cycle, so this value only moves when someone asks for it. A driver that reads the bare
   *  name `timeOfDay` and waits for it to advance will wait forever: one of my own probes
   *  reported a false "clock not advancing" CHECK exactly that way. Name ≠ semantics; if you need
   *  the real sky state, read pixels. */
  timeOfDay: number;
  /** B27: all four fields the __game.quality governor holds. `fps` is the GOVERNOR's own
   *  last sampled fps (Game.sampleFps), not a debug-side measurement — no debug-only rAF
   *  loop may exist, it would perturb what B1 measures. */
  quality: { grass: boolean; fps: number; tier: QualityTier; lowFx: boolean };
  player: {
    x: number; y: number; z: number; yaw: number; moving: boolean; anim: string;
    hp: number; hpMax: number; rage: number; level: number; xp: number; xpNext: number;
    dead: boolean;
  };
  camera: { x: number; y: number; z: number };
  combat: {
    autoAttack: boolean; fighting: boolean; gcd: number; charges: number; chargesMax: number; heroic: boolean;
    rageMax: number; swingIn: number; range: number;
  };
  target: { id: string; name: string; kind: string; hp: number; maxHp: number; x: number; z: number } | null;
  quests: { internal: string; title: string; status: string; objectives: string[] }[];
  npcs: { id: string; name: string; x: number; z: number; dist: number }[];
  // HOOK-SNAP (approved): maxHp + aggroed. "Has this mob already been damaged?" is the question that
  // separates leftover aggro from my own earlier attacks from a mob that engaged me unprompted, and
  // "why is it chasing" is the same question in another tense. Without maxHp a driver had to hardcode
  // 65 out of spawns.ts to answer it, which is exactly the coupling a debug seam exists to remove;
  // chain_probe.cjs (now tools/qa/) carried that hardcoded 65 and indoors_census.cjs showed why the
  // answer mattered (75 of 88 indoor mine points are walkable, so "indoors" is no excuse for a mob
  // stuck in a rock).
  mobs: { id: string; name: string; kind: string; level: number; hp: number; maxHp: number; aggroed: boolean; aggro: number; state: MobState; x: number; z: number; dist: number; alive: boolean;
    /** GATE-j: the designed pack this mob belongs to, or null for a body no rule links. The bounty camp
     *  and the wolves are the two pack camps in the valley, and whether a neighbour standing inside a
     *  camp's sight ring is a hazard or the design depends ENTIRELY on this field — without it a row that
     *  asks "is Garrick's camp being reinforced by strangers?" has to re-derive the answer from distances.
     *  The P1 spacing row's own comment has been asking for it since §11l. Additive, stable key. */
    packId: string | null;
    /** P1-FLAKE: where this mob was PLACED (its validated, clearance-slided home point), which is what
     *  respawn returns to (Enemy.ts:591-607). A spacing claim is about placement, so it has to be asked
     *  of the home point: a mob the player is dragging is in the wrong place CORRECTLY. */
    homeX: number; homeZ: number }[];
  markers: { npcId: string; kind: string }[];
  bag: { item: string; count: number }[];
  crates: { id: string; x: number; z: number; taken: boolean }[];
  money: number;
  // chargesMax is one field BEYOND the approved HOOK-SNAP spec, and is flagged as such in the report:
  // without it an oracle can assert "charges went up" but not "charges came back FULL", which is the
  // whole claim H-10 makes. Same additive family, same single mapping line, read from the ability table.
  // P1-2b: missingGearAssets is the nod; requestedGearAssets is one field further and is flagged as such in
  // docs/QA_HOOK_REQUESTS.md, because without a denominator "zero missing" is indistinguishable from
  // "the gear layer never ran" -- a row that cannot be made vacuous is not yet a row.
  stats: { kills: number; crits: number; damageDealt: number; damageTaken: number; questsDone: number; mobsAlive: number; spawnNudged: number; spawnSeparated: number; spawnCrowded: number; missingGearAssets: string[]; requestedGearAssets: string[] };
}

declare global {
  interface Window {
    __WOW_DEBUG__?: {
      state(): DebugSnapshot;
      player(): DebugSnapshot['player'];
      quests(): DebugSnapshot['quests'];
      mobs(): DebugSnapshot['mobs'];
      npcs(): DebugSnapshot['npcs'];
      teleport(x: number, z: number, opts?: TeleportOpts): void;
      /** B15: orbit the follow-camera onto a mob/npc (aimAt-equivalent + a framing re-seat). */
      frame(id: string): boolean;
      aimAt(x: number, z: number): void;
      screenPos(x: number, y: number, z: number): { x: number; y: number; inFront: boolean };
      enemyScreenPos(id: string): { x: number; y: number; inFront: boolean; name: string; alive: boolean } | null;
      npcScreenPos(id: string): { x: number; y: number; inFront: boolean } | null;
      nearestList(radius: number): { id: string; name: string; dist: number; kind: string }[];
      gm: {
        accept(internal: string): boolean;
        turnIn(internal: string, choice?: string): boolean;
        interactNpc(npcId: string): boolean;
        setHp(v: number): number;
        damagePlayer(v: number): number;
        addBag(itemId: string, n?: number): number;
        killAll(kind: string): number;
        aggroAll(kind?: string): number;
        /** B20: grant XP through the real CombatSystem.addXp path (returns the new level, 0 if unavailable). */
        grantXp(n: number): number;
        /** B20: drive the day/night clock (returns the applied, clamped 0–24 hour). */
        setTimeOfDay(h: number): number;
        /** HOOK-KEYS: ability keymap derived from the live `ABILITIES` table (see the impl). */
        keys(): { id: string; key: string; code: string; name: string }[];
      };
      /** B27-R: named sentinel ring — newest last, capped at 50; see GmSentinel. */
      sentinels: { ok: boolean; reason?: 'seam-missing' | 'seam-threw' | 'handled'; seam: string; fellBackTo?: string; ts: number }[];
    };
  }
}

/** Installs window.__WOW_DEBUG__ (merges with anything main.ts already exposed). */
/** project a world point to CSS pixels through the live camera */
function projectToScreen(x: number, y: number, z: number): { x: number; y: number; inFront: boolean } {
  const v = new THREE.Vector3(x, y, z);
  const cam = RT.game?.camera;
  if (!cam) return { x: 0, y: 0, inFront: false };
  v.project(cam);
  return {
    x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth),
    y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight),
    inFront: v.z < 1,
  };
}

// ---------------------------------------------------------------- GM day/night (B20)
//
// BASELINE_DIRECTOR_CHECK B20: there is NO day/night clock in the engine yet — Sky.ts is a
// static baked gradient dome (it takes no hour input) and Game.ts's `time` is elapsed-session
// seconds, NOT an hour-of-day. perf-render owns Sky.ts and is adding a PUBLIC `setTimeOfDay`
// there. Until that public setter exists, this GM command exposes only what is safe without
// touching World's private lights: it (a) calls a public `setTimeOfDay` on game / game.world
// when one is present (guarded — so it silently defers to perf-render once merged), and
// (b) drives a UI-layer night veil OWNED BY THIS LANE so the command visibly darkens the
// viewport for honest playtests today. Nothing in the shipped game path reads any of it.

/** The GM hour-of-day, 0–24, defaulted to noon. Read by buildSnapshot(). */
let gmHour = 12;
let nightVeil: HTMLElement | null = null;

/** 0 at high noon, 1 through the deep-night band (≈21:00–05:00). */
export function nightFactor(hour: number): number {
  // sun elevation proxy: 1 at 12–13h, 0 at 06h/18h, negative after dusk / before dawn.
  const elevation = Math.sin(((hour - 6) / 12) * Math.PI);
  return clamp((0.12 - elevation) / 0.6, 0, 1);
}

function ensureNightVeil(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (nightVeil && document.body.contains(nightVeil)) return nightVeil;
  const root = byId('ui-root');
  if (!root) return null;
  const v = document.createElement('div');
  v.id = 'gm-night-veil';
  // z-index:-1 inside #ui-root's stacking context → sits ABOVE the WebGL canvas (which is
  // under #ui-root entirely) but BELOW every HUD panel, so night dims the world, not the UI.
  v.setAttribute('style',
    'position:absolute;inset:0;pointer-events:none;z-index:-1;background:#0a1230;opacity:0;'
    + 'transition:opacity .6s ease;');
  root.insertBefore(v, root.firstChild);
  nightVeil = v;
  return v;
}

/**
 * Apply a GM hour (B20). Clamped to a sane 0–24 BEFORE anything downstream reads it — a GM
 * clock must never go negative: B19's negative `game.time` is what drove the Minimap/Hud
 * frame accumulators into debt and blanked the minimap disc (see report). This never writes
 * `game.time` (that is elapsed-session, not hour-of-day). Returns the applied, clamped hour.
 */
/**
 * B27-R (Director ruling): NAMED sentinels per gm seam. A primitive return (false/0) is
 * ambiguous between "seam missing", "seam broken" and "nobody looked", so every gm wrapper
 * also leaves a typed artifact here. The ring is exposed live as __WOW_DEBUG__.sentinels
 * (newest last, capped); primitive return contracts are unchanged for existing consumers.
 */
export interface GmSentinel { ok: boolean; reason?: 'seam-missing' | 'seam-threw' | 'handled'; seam: string; fellBackTo?: string; ts: number }
const GM_SENTINELS: GmSentinel[] = [];
function sentinel(entry: Omit<GmSentinel, 'ts'>): void {
  GM_SENTINELS.push({ ...entry, ts: Date.now() });
  if (GM_SENTINELS.length > 50) GM_SENTINELS.shift();
}

function setGmTimeOfDay(hourRaw: number): number {
  const h = clamp(Number.isFinite(hourRaw) ? hourRaw : 12, 0, 24);
  gmHour = h;
  // Prefer a real, PUBLIC engine day/night setter if perf-render has landed one (guarded —
  // do not reach into World's private lights). When it handles the hour, the UI veil steps
  // aside so the genuine relight is what a playtest sees.
  const g = RT.game as (Game & { setTimeOfDay?: (x: number) => void }) | null;
  const w = g?.world as ({ setTimeOfDay?: (x: number) => void } | null | undefined);
  // SMOKE-REGRESSION FIX (Director): B20's engine driver takes a NORMALISED t01 in [0,1]
  // (0/1 = night, 0.22/0.78 = golden hour, 0.5 = noon), while this GM wrapper's public contract is
  // an HOUR OF DAY in [0,24] — the UI veil's nightFactor() also works in hours. Forwarding the raw
  // hour meant World.setTimeOfDay clamped Math.min(1, u), so every hour >= 2 posed MIDNIGHT.
  // Convert once, here, at the unit boundary; the veil keeps taking hours.
  const hourNorm = ((h % 24) + 24) % 24;
  const t01 = hourNorm / 24;
  let seam: string | null = null;
  if (g && typeof g.setTimeOfDay === 'function') { g.setTimeOfDay(t01); seam = 'game.setTimeOfDay'; }
  else if (w && typeof w.setTimeOfDay === 'function') { w.setTimeOfDay(t01); seam = 'world.setTimeOfDay'; }
  const veil = ensureNightVeil();
  if (seam) sentinel({ ok: true, reason: 'handled', seam });
  else {
    sentinel({ ok: false, reason: 'seam-missing', seam: 'Sky.setTimeOfDay', fellBackTo: 'ui-veil' });
    if (veil) veil.style.opacity = (nightFactor(h) * 0.82).toFixed(3);
  }
  if (veil && seam) veil.style.opacity = '0';
  return h;
}

export function installDebugApi(game: Game): void {
  RT.game = game;
  if (typeof window === 'undefined') return;
  // B21: the read-only Character Panel self-installs from this already-live seam
  // (installDebugApi is called once from CombatSystem.init), so no edit to the frozen
  // main.ts is needed — it just needs its own window keydown listener.
  installCharacterPanel(game);
  const snap = (): DebugSnapshot => buildSnapshot(game);
  /**
   * B15 framing re-seat. Writes ONLY the avatar's own spring-camera fields (the same
   * mechanism the existing aimAt already uses via a structural cast — PlayerAvatar exposes
   * no public reseat/face API yet, see report) and lets PlayerAvatar's own spring swing the
   * camera there next frame, so this never fights an external camera.
   */
  const reseat = (opts?: TeleportOpts): void => {
    const p = game.player;
    if (!p || !opts) return;
    const cam = p as unknown as { camYaw: number; camPitch: number; camDist: number };
    if (opts.face) {
      const yaw = Math.atan2(opts.face[0] - p.position.x, opts.face[1] - p.position.z);
      cam.camYaw = yaw;
      p.yaw = yaw;
    }
    if (opts.seat) {
      // Classic over-the-shoulder framing: a modest downward pitch + comfortable distance
      // so the target lands mid-frame instead of the boot pitch/distance framing pure sky.
      cam.camPitch = 0.32;
      cam.camDist = 8.2;
    }
  };
  const mine = {
    state: snap,
    sentinels: GM_SENTINELS,
    player: () => snap().player,
    quests: () => snap().quests,
    mobs: () => snap().mobs,
    npcs: () => snap().npcs,
    teleport: (x: number, z: number, opts?: TeleportOpts) => {
      const p = game.player;
      if (!p) return;
      const h = game.world ? game.world.heightAt(x, z) : 0;
      p.position.set(x, h, z);
      p.object3d.position.copy(p.position);
      if (opts) reseat(opts);   // B15: optional framing; 2-arg calls are unchanged
    },
    /** B15: orbit the camera onto a mob/npc by id (aimAt-equivalent + framing re-seat). */
    frame: (id: string) => {
      const p = game.player;
      if (!p) return false;
      const mob = RT.enemy?.find(id);
      const npc = mob ? null : RT.npc?.byId(id);
      const pos = mob?.pos ?? npc?.pos;
      if (!pos) return false;
      reseat({ face: [pos.x, pos.z], seat: true });
      return true;
    },
    /** swing the follow-camera around until (x,z) is in front of it (playtests that
     *  need to click a world unit after a teleport — a human would just RMB-orbit). */
    aimAt: (x: number, z: number) => {
      const p = game.player;
      if (!p) return;
      const yaw = Math.atan2(x - p.position.x, z - p.position.z);
      (p as unknown as { camYaw: number }).camYaw = yaw;
      p.yaw = yaw;
    },
    /** world → screen pixels (for automated playtests that need to click a mob) */
    screenPos: (x: number, y: number, z: number) => projectToScreen(x, y, z),
    /**
     * Playtest-only state setters so a QA pass can isolate ONE late system (death/respawn,
     * the 8-kill objective, the level-up burst) without re-walking the whole chain for
     * ten minutes at SwiftShader frame rates. They only call the same public methods the
     * UI calls; nothing in the shipped game path reads them.
     */
    gm: {
      accept: (internal: string) => {
        if (!RT.quests) { sentinel({ ok: false, reason: 'seam-missing', seam: 'QuestSystem.accept' }); return false; }
        return RT.quests.accept(internal);
      },
      turnIn: (internal: string, choice?: string) => {
        if (!RT.quests) { sentinel({ ok: false, reason: 'seam-missing', seam: 'QuestSystem.turnIn' }); return false; }
        return RT.quests.turnIn(internal, choice);
      },
      /** remote-control the interact key's NPC pick (same public call the E key makes) */
      interactNpc: (npcId: string) => {
        if (!RT.npc) { sentinel({ ok: false, reason: 'seam-missing', seam: 'NpcSystem.interact' }); return false; }
        RT.npc.interact(npcId); return RT.openNpcId === npcId;
      },
      setHp: (v: number) => {
        const c = RT.combat;
        if (!c) { sentinel({ ok: false, reason: 'seam-missing', seam: 'CombatSystem.playerHp' }); return 0; }
        c.playerHp = Math.max(1, Math.min(c.playerHpMax, v));
        game.bus.emit('health.changed', { hp: Math.round(c.playerHp), max: c.playerHpMax });
        return Math.round(c.playerHp);
      },
      damagePlayer: (v: number) => {
        if (!RT.combat) { sentinel({ ok: false, reason: 'seam-missing', seam: 'CombatSystem.onPlayerHit' }); return 0; }
        // combat-feel lane (Director ruling, 2026-12-06): a debug hurt takes the SAME path a real
        // mob bite takes — Enemy.ts emits `combat.playerHit` and CombatSystem subscribes — instead of
        // calling the consumer directly. That makes the seam faithful to what a player sees: the HP
        // drop AND the red number, vignette flash, hit_taken grunt and blood puff, all from shipped
        // listeners. The direct `RT.combat.onPlayerHit(v)` call is REMOVED, not kept beside it: the
        // subscriber applies the damage, so doing both would take the hit twice.
        const src: MobHandle | undefined = RT.enemy?.mobs.find((m) => m.alive);
        game.bus.emit('combat.playerHit', { amount: v, source: src });
        return Math.round(RT.combat.playerHp);
      },
      addBag: (itemId: string, n = 1) => {
        if (!RT.loot) { sentinel({ ok: false, reason: 'seam-missing', seam: 'LootSystem.grant' }); return 0; }
        RT.loot.grant(itemId, n); return RT.loot.bag.length;
      },
      killAll: (kind: string) => {
        if (!RT.enemy) { sentinel({ ok: false, reason: 'seam-missing', seam: 'EnemySystem.kill' }); return 0; }
        let n = 0;
        for (const m of RT.enemy.mobs) {
          if (!m.alive || (kind && kind !== 'any' && m.kind !== kind)) continue;
          RT.enemy.kill(m, true); n++;
        }
        return n;
      },
      aggroAll: (kind?: string) => {
        if (!RT.enemy) { sentinel({ ok: false, reason: 'seam-missing', seam: 'EnemySystem.aggro' }); return 0; }
        let n = 0;
        for (const m of RT.enemy.mobs) {
          if (!m.alive || (kind && kind !== 'any' && m.kind !== kind)) continue;
          RT.enemy.aggro(m, false); n++;
        }
        return n;
      },
      /** B20: XP through the real public CombatSystem.addXp path (fires the level-up chain). */
      grantXp: (n: number) => {
        const c = RT.combat;
        if (!c || typeof c.addXp !== 'function') { sentinel({ ok: false, reason: 'seam-missing', seam: 'CombatSystem.addXp' }); return 0; }
        c.addXp(n);
        sentinel({ ok: true, reason: 'handled', seam: 'CombatSystem.addXp' });
        return c.level;
      },
      /** B20: drive the day/night clock (clamped 0–24). Returns the applied hour. */
      setTimeOfDay: (h: number) => setGmTimeOfDay(h),
      /**
       * lore-quests-npcs: coin for the vendor/trainer windows, through the same public field the
       * money label reads. Same justification as `setHp` two rows up — isolating the trade windows
       * should not cost a QA run ten minutes of kobold farming at SwiftShader frame rates, and the
       * window itself is still driven by real clicks.
       */
      money: (v: number) => {
        const l = RT.loot;
        if (!l) { sentinel({ ok: false, reason: 'seam-missing', seam: 'LootSystem.moneyCopper' }); return 0; }
        l.moneyCopper = Math.max(0, Math.round(v));
        l.refreshBag();           // repaints the money label, which is the only honest way to do this
        sentinel({ ok: true, reason: 'handled', seam: 'LootSystem.moneyCopper' });
        return l.moneyCopper;
      },
      /**
       * HOOK-KEYS - the shipped ability keymap read from the LIVE `ABILITIES` table, so a driver never
       * hard-codes `Digit3` again. `B36` (drivers stranded when the keymap moved) and `GAME-KEY1` (the
       * auto-attack toggle swallowed by the GCD) were both born from drivers guessing these codes.
       * Deliberately abilities-only: movement and panel keys are not defined in a single table under
       * `src/`, and hand-copying them here would create the second rig that disagrees with the first -
       * the failure mode this whole round has been eliminating.
       */
      keys: () => ABILITIES.map((a) => ({ id: a.id, key: a.key, code: a.code, name: a.name })),
    },    enemyScreenPos: (id: string) => {
      const m = RT.enemy?.find(id);
      if (!m) return null;
      // click anchor = torso centre, NOT the nameplate height: a wolf's back is ~0.6 m
      // high, so a flat +1.1 offset aimed every world-click over the wolves.
      const cy = m.stats.kind === 'wolf' ? 0.55 : m.stats.kind === 'kobold' ? 0.85 : 1.25;
      const p = projectToScreen(m.pos.x, m.pos.y + cy, m.pos.z);
      return { ...p, name: m.name, alive: m.alive };
    },
    npcScreenPos: (id: string) => {
      const n = RT.npc?.byId(id);
      if (!n) return null;
      return projectToScreen(n.pos.x, n.pos.y + 1.6, n.pos.z);
    },
    audio: () => RT.audio?.debugState() ?? null,
    nearestList: (radius: number) => {
      const p = game.player;
      if (!p) return [];
      const list: { id: string; name: string; dist: number; kind: string }[] = [];
      for (const n of RT.npc?.npcs ?? []) {
        const d = dist2D(p.position.x, p.position.z, n.pos.x, n.pos.z);
        if (d <= radius) list.push({ id: n.id, name: n.def.name, dist: +d.toFixed(1), kind: 'npc' });
      }
      for (const m of RT.enemy?.mobs ?? []) {
        const d = dist2D(p.position.x, p.position.z, m.pos.x, m.pos.z);
        if (d <= radius) list.push({ id: m.id, name: m.name, dist: +d.toFixed(1), kind: m.state });
      }
      for (const c of RT.loot?.crates ?? []) {
        if (!c.taken) {
          const d = dist2D(p.position.x, p.position.z, c.pos.x, c.pos.z);
          if (d <= radius) list.push({ id: c.id, name: 'Harvest Crate', dist: +d.toFixed(1), kind: 'crate' });
        }
      }
      return list.sort((a, b) => a.dist - b.dist);
    },
  };
  // merge, never clobber: main.ts (frozen, orchestrator-owned) may expose its own fields
  const prev = (window as unknown as { __WOW_DEBUG__?: Record<string, unknown> }).__WOW_DEBUG__ ?? {};
  (window as unknown as { __WOW_DEBUG__: unknown }).__WOW_DEBUG__ = Object.assign(prev, mine);
}

function buildSnapshot(game: Game): DebugSnapshot {
  const p = game.player;
  const c = RT.combat;
  const qs = RT.quests;
  const px = p?.position.x ?? 0, pz = p?.position.z ?? 0;
  const enemies = RT.enemy?.mobs ?? [];
  const out: DebugSnapshot = {
    // B11, properly this time: ONE source for the version string. This literal was hard-coded to
    // '0.1.0-gameplay-3b' and drifted from `window.__northshire.version` ('0.1.0-ci1', set in
    // main.ts), so the debug seam and the boot banner disagreed — and a reviewer who read the
    // *banner* concluded the defect was fixed while the *snapshot* still lied. A seam that reports
    // build identity must not own a private copy of it; the tree now has exactly one literal.
    version: (typeof window !== 'undefined'
      ? (window as unknown as { __northshire?: { version?: string } }).__northshire?.version
      : undefined) ?? '0.1.0',
    fps: game.quality.fps,
    phase: RT.phase,
    quality: { grass: game.quality.grass, fps: game.quality.fps, tier: game.quality.tier, lowFx: game.quality.lowFx },
    player: {
      x: +px.toFixed(2), y: +(p?.position.y ?? 0).toFixed(2), z: +pz.toFixed(2),
      yaw: +(p?.yaw ?? 0).toFixed(3), moving: !!p?.moving, anim: p?.animState ?? 'none',
      hp: c ? Math.round(c.playerHp) : 100, hpMax: c?.playerHpMax ?? 100,
      rage: c ? Math.round(c.playerRage) : 0,
      level: c?.level ?? 1, xp: c?.xp ?? 0, xpNext: c?.xpToNext ?? 400,
      dead: !!c?.playerDead,
    },
    camera: { x: +game.camera.position.x.toFixed(1), y: +game.camera.position.y.toFixed(1), z: +game.camera.position.z.toFixed(1) },
    combat: {
      autoAttack: !!c?.autoAttack, fighting: !!c?.fighting, gcd: +(c?.gcdRemaining ?? 0).toFixed(2),
      chargesMax: c?.chargesMax ?? 0,
      charges: c?.healingCharges ?? 0, heroic: !!c?.heroicReady, rageMax: c?.rageMax ?? 100,
      swingIn: +(c?.swingIn ?? 0).toFixed(2),
      range: c && c.target ? +dist2D(px, pz, c.target.pos.x, c.target.pos.z).toFixed(1) : -1,
    },
    target: c?.target ? {
      id: c.target.id, name: c.target.name, kind: c.target.kind, hp: Math.round(c.target.hp), maxHp: c.target.maxHp,
      x: +c.target.pos.x.toFixed(1), z: +c.target.pos.z.toFixed(1),
    } : null,
    quests: qs?.debugList().map((q) => ({ internal: q.internal, title: q.title, status: q.status, objectives: q.objectives })) ?? [],
    npcs: (RT.npc?.npcs ?? []).map((n: NpcHandle) => ({
      id: n.id, name: n.def.name, x: +n.pos.x.toFixed(1), z: +n.pos.z.toFixed(1),
      dist: +dist2D(px, pz, n.pos.x, n.pos.z).toFixed(1),
    })),
    mobs: enemies.map((m) => ({
      id: m.id, name: m.name, kind: m.kind, level: m.level, hp: Math.round(m.hp),
      maxHp: Math.round(m.maxHp), aggroed: !!m.aggroed,
      // P1 spacing needs the per-kind sight radius in the snapshot: without it a spacing row has to
      // hardcode 9 out of spawns.ts, which is the same coupling HOOK-SNAP was raised to remove
      aggro: m.stats?.aggro ?? 0, state: m.state,
      x: +m.pos.x.toFixed(1), z: +m.pos.z.toFixed(1), dist: +dist2D(px, pz, m.pos.x, m.pos.z).toFixed(1),
      alive: m.alive,
      packId: m.def?.packId ?? null,
      homeX: +(m.home?.x ?? m.pos.x).toFixed(1), homeZ: +(m.home?.z ?? m.pos.z).toFixed(1),
    })),
    markers: (qs?.markerList() ?? []).map((m: MarkerInfo) => ({ npcId: m.npcId, kind: m.kind })),
    bag: (RT.loot?.bag ?? []).map((b) => ({ item: b.item, count: b.count })),
    crates: (RT.loot?.crates ?? []).map((c) => ({
      id: c.id, x: +c.pos.x.toFixed(1), z: +c.pos.z.toFixed(1), taken: c.taken,
    })),
    money: RT.loot?.moneyCopper ?? 0,
    timeOfDay: gmHour,
    stats: { kills: c?.stats.kills ?? 0, crits: c?.stats.crits ?? 0, damageDealt: c?.stats.damageDealt ?? 0, damageTaken: c?.stats.damageTaken ?? 0, questsDone: qs?.doneCount() ?? 0, mobsAlive: enemies.filter((m) => m.alive).length, spawnNudged: RT.enemy?.spawnNudged ?? 0, spawnSeparated: RT.enemy?.spawnSeparated ?? 0,
    // P1 spacing: a crowding the world could not resolve is reported, never smoothed over
    spawnCrowded: RT.enemy?.spawnCrowded ?? 0, missingGearAssets: missingGearAssets(), requestedGearAssets: requestedGearAssets() },
  };
  return out;
}

/** Shared THREE material cache — one Lambert per colour keeps draw state cheap. */
const vertMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export function vertexColorMaterial(): THREE.MeshLambertMaterial { return vertMat; }

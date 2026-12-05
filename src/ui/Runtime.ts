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
import type { Game, NpcHandle } from '../state/types';
import type { NpcSystem } from '../entities/Npc';
import type { EnemySystem, MobState } from '../entities/Enemy';
import type { CombatSystem } from '../combat/Combat';
import type { LootSystem } from '../combat/Loot';
import type { FloatingText } from '../combat/FloatingText';
import type { QuestSystem, MarkerInfo } from '../quests/QuestSystem';
import type { AudioEngine } from '../audio/AudioEngine';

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

export interface DebugSnapshot {
  version: string;
  fps: number;
  phase: string;
  quality: { grass: boolean; lowFx: boolean };
  player: {
    x: number; y: number; z: number; yaw: number; moving: boolean; anim: string;
    hp: number; hpMax: number; rage: number; level: number; xp: number; xpNext: number;
    dead: boolean;
  };
  camera: { x: number; y: number; z: number };
  combat: {
    autoAttack: boolean; fighting: boolean; gcd: number; charges: number; heroic: boolean;
    rageMax: number; swingIn: number; range: number;
  };
  target: { id: string; name: string; kind: string; hp: number; maxHp: number; x: number; z: number } | null;
  quests: { internal: string; title: string; status: string; objectives: string[] }[];
  npcs: { id: string; name: string; x: number; z: number; dist: number }[];
  mobs: { id: string; name: string; kind: string; level: number; hp: number; state: MobState; x: number; z: number; dist: number; alive: boolean }[];
  markers: { npcId: string; kind: string }[];
  bag: { item: string; count: number }[];
  crates: { id: string; x: number; z: number; taken: boolean }[];
  money: number;
  stats: { kills: number; crits: number; damageDealt: number; damageTaken: number; questsDone: number; mobsAlive: number };
}

declare global {
  interface Window {
    __WOW_DEBUG__?: {
      state(): DebugSnapshot;
      player(): DebugSnapshot['player'];
      quests(): DebugSnapshot['quests'];
      mobs(): DebugSnapshot['mobs'];
      npcs(): DebugSnapshot['npcs'];
      teleport(x: number, z: number): void;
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
      };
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

export function installDebugApi(game: Game): void {
  RT.game = game;
  if (typeof window === 'undefined') return;
  const snap = (): DebugSnapshot => buildSnapshot(game);
  const mine = {
    state: snap,
    player: () => snap().player,
    quests: () => snap().quests,
    mobs: () => snap().mobs,
    npcs: () => snap().npcs,
    teleport: (x: number, z: number) => {
      const p = game.player;
      if (!p) return;
      const h = game.world ? game.world.heightAt(x, z) : 0;
      p.position.set(x, h, z);
      p.object3d.position.copy(p.position);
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
      accept: (internal: string) => RT.quests?.accept(internal) ?? false,
      turnIn: (internal: string, choice?: string) => RT.quests?.turnIn(internal, choice) ?? false,
      /** remote-control the interact key's NPC pick (same public call the E key makes) */
      interactNpc: (npcId: string) => { RT.npc?.interact(npcId); return RT.openNpcId === npcId; },
      setHp: (v: number) => {
        const c = RT.combat;
        if (!c) return 0;
        c.playerHp = Math.max(1, Math.min(c.playerHpMax, v));
        game.bus.emit('health.changed', { hp: Math.round(c.playerHp), max: c.playerHpMax });
        return Math.round(c.playerHp);
      },
      damagePlayer: (v: number) => { RT.combat?.onPlayerHit(v); return RT.combat ? Math.round(RT.combat.playerHp) : 0 },
      addBag: (itemId: string, n = 1) => { RT.loot?.grant(itemId, n); return RT.loot?.bag.length ?? 0 },
      killAll: (kind: string) => {
        let n = 0;
        for (const m of RT.enemy?.mobs ?? []) {
          if (!m.alive || (kind && kind !== 'any' && m.kind !== kind)) continue;
          RT.enemy?.kill(m, true); n++;
        }
        return n;
      },
      aggroAll: (kind?: string) => {
        let n = 0;
        for (const m of RT.enemy?.mobs ?? []) {
          if (!m.alive || (kind && kind !== 'any' && m.kind !== kind)) continue;
          RT.enemy?.aggro(m, false); n++;
        }
        return n;
      },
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
    version: '0.1.0-gameplay-3b',
    fps: game.quality.fps,
    phase: RT.phase,
    quality: { grass: game.quality.grass, lowFx: game.quality.lowFx },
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
      id: m.id, name: m.name, kind: m.kind, level: m.level, hp: Math.round(m.hp), state: m.state,
      x: +m.pos.x.toFixed(1), z: +m.pos.z.toFixed(1), dist: +dist2D(px, pz, m.pos.x, m.pos.z).toFixed(1),
      alive: m.alive,
    })),
    markers: (qs?.markerList() ?? []).map((m: MarkerInfo) => ({ npcId: m.npcId, kind: m.kind })),
    bag: (RT.loot?.bag ?? []).map((b) => ({ item: b.item, count: b.count })),
    crates: (RT.loot?.crates ?? []).map((c) => ({
      id: c.id, x: +c.pos.x.toFixed(1), z: +c.pos.z.toFixed(1), taken: c.taken,
    })),
    money: RT.loot?.moneyCopper ?? 0,
    stats: { kills: c?.stats.kills ?? 0, crits: c?.stats.crits ?? 0, damageDealt: c?.stats.damageDealt ?? 0, damageTaken: c?.stats.damageTaken ?? 0, questsDone: qs?.doneCount() ?? 0, mobsAlive: enemies.filter((m) => m.alive).length },
  };
  return out;
}

/** Shared THREE material cache — one Lambert per colour keeps draw state cheap. */
const vertMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export function vertexColorMaterial(): THREE.MeshLambertMaterial { return vertMat; }

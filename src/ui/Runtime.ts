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
  hover: null,
};

export function registerPickable(obj: THREE.Object3D): void {
  RT.pickables.push(obj);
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
export function fmtMoney(copper: number): string {
  const g = Math.floor(copper / 10000);
  const s = Math.floor((copper % 10000) / 100);
  const c = Math.floor(copper % 100);
  const parts: string[] = [];
  if (g) parts.push(`${g} gold`);
  if (s) parts.push(`${s} silver`);
  if (c || !parts.length) parts.push(`${c} copper`);
  return parts.join(', ');
}

/** Silver-only shorthand used in the "You receive:" line. */
export function fmtSilver(copper: number): string {
  if (copper <= 0) return '0 silver';
  if (copper < 100) return `${copper} copper`;
  if (copper < 10000) return `${(copper / 100).toFixed(0)} silver`;
  return `${(copper / 10000).toFixed(1)} gold`;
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
  target: { id: string; name: string; kind: string; hp: number; maxHp: number } | null;
  quests: { internal: string; title: string; status: string; objectives: string[] }[];
  npcs: { id: string; name: string; x: number; z: number; dist: number }[];
  mobs: { id: string; name: string; kind: string; level: number; hp: number; state: MobState; x: number; z: number; dist: number; alive: boolean }[];
  markers: { npcId: string; kind: string }[];
  bag: { item: string; count: number }[];
  money: number;
  stats: { kills: number; questsDone: number; mobsAlive: number };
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
      nearestList(radius: number): { id: string; name: string; dist: number; kind: string }[];
    };
  }
}

/** Installs window.__WOW_DEBUG__ (merges with anything main.ts already exposed). */
export function installDebugApi(game: Game): void {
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
    target: c?.target ? { id: c.target.id, name: c.target.name, kind: c.target.kind, hp: Math.round(c.target.hp), maxHp: c.target.maxHp } : null,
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
    money: RT.loot?.moneyCopper ?? 0,
    stats: { kills: c?.stats.kills ?? 0, questsDone: qs?.doneCount() ?? 0, mobsAlive: enemies.filter((m) => m.alive).length },
  };
  return out;
}

/** Shared THREE material cache — one Lambert per colour keeps draw state cheap. */
const vertMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export function vertexColorMaterial(): THREE.MeshLambertMaterial { return vertMat; }

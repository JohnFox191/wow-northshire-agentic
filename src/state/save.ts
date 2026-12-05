/**
 * SaveSystem — localStorage save/load for Northshire Valley (lane ui-vfx/B).
 *
 * PORT PROVENANCE: this is the stranded `feat/save-3f:src/core/SaveGame.ts` (1128 lines, itself a
 * modernisation of two salvage checkpoints) re-adapted to THIS branch's frozen contract. Integration
 * instructions, the main.ts block, and every contract gap found on the way are in
 * docs/SAVE_WIRING_REQUEST.md — read that file before reviewing this one.
 *
 * ZERO-COUPLING RULE: this file only touches the frozen `Game` facade (`game.bus`, `game.player`,
 * `game.world`) plus READ-ONLY data tables (quests/layout/xpCurve/items). It never imports another
 * system's class. Restore happens through *injected duck-typed hosts* (`injectCombat`,
 * `injectQuests`) that main.ts wires at boot with small adapters over the Combat/Loot/Quest public
 * APIs — the same pattern the playtest `gm` setters in src/ui/Runtime.ts use. `makeCombatSaveHost`
 * below builds that adapter here so main.ts stays 6 lines and imports nothing from combat.
 *
 * Design:
 *   capture  — bus counters (xp/level/health/quest/loot/money/kill) + throttled position
 *   persist  — 15 s autosave + 300 ms burst debounce + lifecycle flushes (level-up,
 *              quest turn-in, death/release, pagehide), quota-safe
 *   restore  — never blind: `pending()` exposes the data, `applyNow()` is the explicit
 *              lever (validates walkability, pushes state into injected hosts).
 *              The SavePrompt card is what pulls that lever (docs/SAVE_WIRING_REQUEST.md §2);
 *              `?nosave=1` (ignoreExisting) makes playtests boot deterministically fresh.
 *   explicit — the Esc-menu 'Save Game' button emits the sanctioned 'save.request'
 *              extension (declared below); this system writes and echoes 'Save done.'
 *   wipe     — `wipe()`
 *
 * Safe by default: if nothing wires it up it simply records and never throws; if localStorage is
 * unavailable (private mode, blocked storage, headless file://) it degrades to in-memory only and
 * says so once in chat. A corrupt or wrong-version blob is never applied: bad JSON is dropped, a
 * foreign `v` is left for a future migrator — either way the session boots fresh instead of
 * crashing. Every host seam is optional: a host that lacks `setXpAndLevel` or `forceStatus` degrades
 * with a recorded warning (and one chat notice) instead of pretending the restore happened.
 */
import type { Game, QuestStatus, System } from './types';
import { QUEST_BY_ID } from '../data/quests';
import { ITEMS } from '../data/items';
import { LANDMARKS, VALLEY } from '../data/layout';
import { MAX_LEVEL, XP_TO_NEXT } from '../data/xpCurve';

// SANCTIONED CONTRACT EXTENSION (src/state/types.ts header, lines 19-23 — the escape hatch).
// ONE row, lowercase.dotted, declared in ONE file only, and flagged for the orchestrator in
// docs/SAVE_WIRING_REQUEST.md §5.4 so it can be folded into BusEvents at the next contract pass:
//   'save.request' — the Esc-menu Save Game button (ui/Hud.ts) asks the save system to write right
//   now. The reply is the ordinary frozen 'chat' echo ('Save done.'), so no 'save.done' row is
//   needed. (The stranded branch declared this row with the path '../state/types'; from src/state/
//   the augmentation path is './types' — that one token is the whole port's typing delta upstream.)
declare module './types' {
  interface BusEvents {
    'save.request': { source: 'menu' | 'hotkey' | 'debug' };
  }
}

// ------------------------------------------------------------------- schema

export const SAVE_KEY = 'northshire.save.v1';
export const SAVE_VERSION = 1;

export interface SaveBagEntry { item: string; count: number; }
export interface SaveQuestEntry { quest: string; progress: Record<string, number>; }
/**
 * Ground-plane position, exactly two numbers as specced: `x` = world +X (east),
 * `y` = world +Z (south). Height is deliberately NOT stored — terrain gets rebuilt between code
 * drops, so Y is always re-derived from `world.heightAt()` at apply time.
 */
export interface SavePos { x: number; y: number; yaw: number; }

/** The on-disk shape. `v` gates any future migration; unknown/extra keys are dropped on read. */
export interface SaveData {
  v: 1;
  level: number;
  /**
   * XP *inside* the current level — the same quantity as `CombatSystem.xp` (3b), which `addXp`
   * resets on every level-up. NOT cumulative lifetime XP: see `normalizeXp`.
   */
  xp: number;
  hp?: number;
  pos: SavePos;
  completed: string[];
  active: SaveQuestEntry[];
  bag: SaveBagEntry[];
  money: number;
  kills: Record<string, number>;
  playtime: number;
  savedAt: number;
}

export interface SaveOptions {
  key?: string;
  /** full-state write interval (ms). Default 15000. */
  autosaveMs?: number;
  /** min interval between position samples (ms). Default 2000. */
  posMs?: number;
  /** trailing burst debounce (ms). Default 300. */
  debounceMs?: number;
  /** soft serialized cap before bag detail is shed (bytes). Default 61440. */
  maxBytes?: number;
  /**
   * auto-run applyNow() during init(). Default FALSE — restoring is an explicit decision, and
   * src/ui/SavePrompt.ts is the thing that asks the player to make it.
   */
  autoApply?: boolean;
  /**
   * ?nosave=1 — pretend nothing is on disk AND refuse to write: no storage read, no adopt, no chat
   * notice, no resume card, and `write()` never touches localStorage (docs/SAVE_WIRING_REQUEST.md
   * §4.1 — the QA fleet's repeatable-fresh-boot contract). Memory still tracks the session.
   */
  ignoreExisting?: boolean;
  /** install window.__northshireSave. Default true (no-op outside a browser). */
  debugHandle?: boolean;
}

/**
 * B27-R (Director ruling, docs/HUD_VFX_AUDIT.md §4a) applied to the save lever: a primitive
 * return or a silent skip is ambiguous between "seam missing", "seam broken" and "nobody looked",
 * so every seam outcome also leaves a typed artifact. This is deliberately a LOCAL copy of
 * Runtime.ts's GmSentinel shape (same field names, same reason union) — save.ts must not import
 * the UI layer, and QA reads both rings with the same code. Ring: newest last, capped at 50.
 */
export interface SaveSentinel {
  ok: boolean;
  reason?: 'seam-missing' | 'seam-threw' | 'handled';
  seam: string;
  fellBackTo?: string;
  ts: number;
}

/** What the LAST applyNow() actually managed to restore — never inferred, always measured. */
export interface SaveRestoreReport {
  /** stacks in the save as it was read */
  bagEntries: number;
  /** stacks handed to the host's setBag (== bagEntries - droppedEntries) */
  bagRestored: number;
  /** the capacity the clamp used (host-reported, else MAX_BAG_ENTRIES) */
  bagClampedTo: number;
  droppedEntries: number;
  /** what fell on the floor, e.g. ['layered_tunic×1'] — empty when nothing was dropped */
  dropped: string[];
  /** 'host' = the host told us, 'ceiling' = we fell back to the storage safety ceiling */
  capacitySource: 'host' | 'ceiling';
  /** which seams ran, which were missing, which threw (names, for one-line greps) */
  seams: { xp: string; hp: string; money: string; bag: string; quests: string };
  at: number;
}

export interface SavePeek {
  has: boolean;
  applied: boolean;
  /**
   * THE QA PROOF (docs/SAVE_WIRING_REQUEST.md §4.1): true iff this system was constructed with
   * `ignoreExisting` (i.e. the page carries ?nosave=1) — meaning it never read and never adopted any
   * stored character. Always a boolean, never undefined, so a playtest can assert on it.
   */
  ignored: boolean;
  /** how many times THIS system called localStorage.getItem on its key (0 under ?nosave=1) */
  reads: number;
  /** how many setItem attempts THIS system has made */
  writes: number;
  storage: 'ok' | 'unavailable' | 'failing';
  bytes: number;
  dirtyMs: number;
  sinceSaveMs: number;
  autosaveMs: number;
  playtimeSec: number;
  hostCombat: boolean;
  hostQuests: boolean;
  /** true once a host proved it can actually take forced quest state (enables drift reconciliation). */
  hostQuestAuthoritative: boolean;
  warnings: string[];
  /** B27-R ring, newest last (cap 50) */
  sentinels: SaveSentinel[];
  /** the last applyNow() outcome, or null before the first restore attempt */
  lastRestore: SaveRestoreReport | null;
  data: SaveData | null;
}

export interface NorthshireSaveDebug {
  peek(): SavePeek;
  /** the one-line QA oracle: was ?nosave=1 in force for this session? always a boolean. */
  ignored(): boolean;
  wipe(): boolean;
  /** reserved word as a property name is legal ES5+; this is the debug export lever. */
  export(): string;
  /** force a write right now and return the serialized payload */
  save(): string;
  /** force a restore from whatever is pending */
  apply(): boolean;
  /** is there a save on disk (or seen) that has not been wiped this session? */
  has(): boolean;
  /** clone of what applyNow() would restore right now, or null */
  pending(): SaveData | null;
  /** plant duck-typed hosts from the console/CDP: __northshireSave.setHosts(combat, quests) */
  setHosts(combat: CombatSaveHost | null, quests: QuestSaveHost | null): boolean;
  system: SaveSystem;
}

// ------------------------------------------------------- duck-typed hosts
// The orchestrator may pass ANY object with these members; every member is optional and missing
// ones degrade gracefully (recorded in peek().warnings, and announced once in chat).

/** Combat/Loot-side host (CombatSystem + LootSystem, or an adapter over both). */
export interface CombatSaveHost {
  // --- restore setters (all optional; preferred first) ---
  /** absolute hydrate — no level-up FX, no double counting. Best implementation. */
  setXpAndLevel?(xp: number, level: number): void;
  /** optional: rebuild the max hit points for a hydrated level (see hpMaxForLevel). */
  setHpMax?(max: number): void;
  setLevel?(level: number): void;
  /** additive XP grant (skeleton name is `addXp`). Fires host side FX during restore. */
  grantXp?(amount: number): void;
  addXp?(amount: number): void;
  setHp?(hp: number): void;
  setMoney?(copper: number): void;
  setBag?(bag: SaveBagEntry[]): void;
  /**
   * How many bag stacks the CHARACTER actually owns (LootSystem renders BAG_SLOTS = 6 cells).
   * THE B25-CLASS FIX: save.ts used to slice at its own MAX_BAG_ENTRIES = 64, a storage safety
   * ceiling that has nothing to do with the bag the player can see — 9 saved stacks would have
   * silently walked in and 3 of them would simply not exist in the Bag window. When a host reports
   * a capacity we clamp to THAT and say so out loud; when none is published yet we clamp at the
   * ceiling and record `capacitySource: 'ceiling'` so a reviewer can see the fallback fired.
   * docs/SAVE_WIRING_REQUEST.md §5.5 asks Loot.ts to export the real number.
   */
  bagCapacity?: number;
  /** preferred over the field when the host has to compute it (LootSystem today has neither). */
  getBagCapacity?(): number | undefined;
  // --- live getters read at flush time (host state beats our counters) ---
  getMoney?(): number;
  getBag?(): readonly SaveBagEntry[];
  // --- plain public fields read at flush time (frozen Combat/Loot API) ---
  level?: number;
  xp?: number;
  playerHp?: number;
  moneyCopper?: number;
  bag?: readonly { item: string; count: number }[];
}

/** Quest-side host (QuestSystem, or an adapter). */
export interface QuestSaveHost {
  /** the ONE documented way to plant quest state on restore (Core-style backdoor). */
  forceStatus?(internal: string, status: QuestStatus): void;
  setStatus?(internal: string, status: QuestStatus): void;
  /** optional: plant counter progress so the tracker shows 6/8 instead of 0/8. */
  seedProgress?(internal: string, progress: Record<string, number>): void;
  setProgress?(internal: string, progress: Record<string, number>): void;
  // --- live readers used for drift reconciliation ---
  status?(internal: string): QuestStatus | 'locked' | undefined;
  activeList?(): { internal: string }[];
}

// ---------------------------------------------------------------- constants

const MAX_QUEST_IDS = 64;
const MAX_BAG_ENTRIES = 64;
const MAX_KILL_KEYS = 64;
const MAX_BAG_ENTRIES_SLIM = 24;

/**
 * Mirror of the private `HP_PER_LEVEL` in src/combat/Combat.ts (line 58: `const HP_PER_LEVEL = 22`,
 * `playerHpMax = 100` at level 1). The stranded branch's main.ts wiring imported it, but that export
 * never landed on this branch — so instead of asking for a core edit, the save system owns the mirror
 * and exports `hpMaxForLevel()`. If 3b ever changes the growth, change SAVE_HP_PER_LEVEL to match;
 * tools/save_selftest.cjs asserts the table. docs/SAVE_WIRING_REQUEST.md §6.2.
 */
export const SAVE_HP_BASE = 100;
export const SAVE_HP_PER_LEVEL = 22;
export const hpMaxForLevel = (level: number): number =>
  SAVE_HP_BASE + (Math.max(1, Math.min(LEVEL_CAP, Math.round(level) || 1)) - 1) * SAVE_HP_PER_LEVEL;

// ------------------------------------------------------------------ helpers

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const num = (v: unknown, fallback: number, min = -Infinity, max = Infinity): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

// --------------------------------------------------------------------- xp curve
// Single source of truth = src/data/xpCurve.ts — the very table CombatSystem (3b) reads through its
// duck-typed xpForLevel(). In this game `xp` is ALWAYS progress *within* a level.

/** XP required to leave `level` (Infinity past the top of the curve). */
export const xpNeedAt = (level: number): number => XP_TO_NEXT[level - 1] ?? Infinity;

/** Top playable level this build supports (self-adapts if the orchestrator grows the curve). */
export const LEVEL_CAP = Math.max(1, MAX_LEVEL | 0);

/** Anything above twice the biggest curve step cannot be meaningful IN-LEVEL xp: reject it. */
export const XP_CAP = XP_TO_NEXT.reduce((m, v) => (v > m ? v : m), 400) * 2;

/**
 * Applies the same conversion CombatSystem.addXp does: spend whole levels off an in-level xp total
 * and return the resulting (level, xp) pair. Pure + exported for the node logic test.
 *
 * Required because 'xp.gained' fires BEFORE the host subtracts the levels it is about to grant: the
 * payload's `total` is pre-conversion and its `level` is the level being left.
 */
export const normalizeXp = (level: number, xp: number): { level: number; xp: number } => {
  let lv = Math.min(LEVEL_CAP, Math.max(1, Math.round(level) || 1));
  let x = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  while (lv < LEVEL_CAP) {
    const need = xpNeedAt(lv);
    if (!Number.isFinite(need) || need <= 0 || x < need) break;
    x -= need;
    lv += 1;
  }
  const top = xpNeedAt(LEVEL_CAP);
  if (lv >= LEVEL_CAP && Number.isFinite(top)) x = Math.min(x, top); // 3b clamps xp at MAX_LEVEL
  return { level: lv, xp: x };
};

/**
 * Re-expresses an IN-LEVEL xp total as if the character were on `toLevel` instead of `fromLevel`:
 * moving down adds back the steps spent since, moving up subtracts them (so it can never invent
 * progress). Pure, exported for the node logic test.
 */
export const shiftXpToLevel = (fromLevel: number, toLevel: number, xp: number): number => {
  let x = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  const lo = Math.min(fromLevel, toLevel);
  const hi = Math.max(fromLevel, toLevel);
  for (let lv = lo; lv < hi; lv++) x += fromLevel > toLevel ? xpNeedAt(lv) : -xpNeedAt(lv);
  return Math.max(0, x);
};

/** Human label for a bag stack in warnings: `layered_tunic×1`. */
const bagLabel = (b: SaveBagEntry): string => `${b.item}\u00d7${b.count}`;

/**
 * Trims a bag list to `capacity` WITHOUT silently choosing favourites: quest items are kept first
 * (a save that loses 'Garrick\'s Head' costs the player a retry of the whole bounty chain, while a
 * lost tunic costs nothing), then the rest in save order. The caller warns about every drop.
 */
function keepWithinCapacity(bag: SaveBagEntry[], capacity: number): SaveBagEntry[] {
  if (bag.length <= capacity) return bag;
  const rank = (b: SaveBagEntry): number => (ITEMS[b.item]?.questItem ? 0 : 1);
  const order = bag.map((b, i) => ({ b, i })).sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i);
  return order.slice(0, Math.max(0, capacity)).sort((x, y) => x.i - y.i).map((o) => o.b);
}

const safeId = (v: unknown, max = 64): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s.length || s.length > max) return null;
  return s;
};

const strList = (v: unknown, cap: number): string[] => {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of v) {
    const s = safeId(e);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= cap) break;
  }
  return out;
};

/** Tolerant bag reader: accepts `[{item:'x',count:2}]`, `[{item:{id:'x'},count:2}]`, or `['x']`. */
const readBag = (v: unknown, cap = MAX_BAG_ENTRIES): SaveBagEntry[] => {
  if (!Array.isArray(v)) return [];
  const counts = new Map<string, number>();
  for (const e of v) {
    if (typeof e === 'string') {
      const id = safeId(e);
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
      continue;
    }
    if (!e || typeof e !== 'object') continue;
    const rec = e as Record<string, unknown>;
    let id = safeId(rec.item) ?? safeId((rec.item as { id?: unknown } | undefined)?.id) ?? safeId(rec.id);
    if (!id) id = safeId(rec.name);
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + clampInt(rec.count, 1, 9_999_999, 1));
  }
  const out: SaveBagEntry[] = [];
  for (const [item, count] of counts) { out.push({ item, count }); if (out.length >= cap) break; }
  return out;
};

const readProgress = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  let n = 0;
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const key = safeId(k);
    if (!key || n >= 24) continue;
    out[key] = clampInt(val, 0, 99_999, 0);
    n++;
  }
  return out;
};

const readKills = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  let n = 0;
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const key = safeId(k, 40);
    if (!key || n >= MAX_KILL_KEYS) continue;
    out[key] = clampInt(val, 0, 9_999_999, 0);
    n++;
  }
  return out;
};

/** Full validation + repair of anything that came out of localStorage. Never throws. */
export const validateSave = (raw: unknown): SaveData | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== SAVE_VERSION) return null; // v mismatch → left alone for a future migrator

  const p = (r.pos ?? {}) as Record<string, unknown>;
  const bounds = VALLEY.bounds;
  const data: SaveData = {
    v: SAVE_VERSION,
    level: clampInt(r.level, 1, LEVEL_CAP, 1),
    xp: clampInt(r.xp, 0, XP_CAP, 0),
    pos: {
      x: num(p.x, LANDMARKS.spawn.pos.x, bounds.minX - 40, bounds.maxX + 40),
      y: num(p.y, LANDMARKS.spawn.pos.z, bounds.minZ - 40, bounds.maxZ + 40),
      yaw: num(p.yaw, LANDMARKS.spawn.yaw, -1e4, 1e4),
    },
    completed: strList(r.completed, MAX_QUEST_IDS),
    active: [],
    bag: readBag(r.bag),
    money: clampInt(r.money, 0, 99_999_999, 0),
    kills: readKills(r.kills),
    playtime: clampInt(r.playtime, 0, 9_999_999, 0),
    savedAt: clampInt(r.savedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
  if (Number.isFinite(num(r.hp, NaN))) data.hp = clampInt(r.hp, 0, 100_000, 0);

  if (Array.isArray(r.active)) {
    const seen = new Set<string>();
    for (const e of r.active) {
      if (!e || typeof e !== 'object') continue;
      const rec = e as Record<string, unknown>;
      const quest = safeId(rec.quest) ?? safeId(rec.internal);
      if (!quest || seen.has(quest)) continue;
      seen.add(quest);
      data.active.push({ quest, progress: readProgress(rec.progress) });
      if (data.active.length >= MAX_QUEST_IDS) break;
    }
  }
  return data;
};

/** Parse a raw JSON string (the shape stored under SAVE_KEY) into a validated SaveData. */
export const parseSaveData = (raw: string | null | undefined): SaveData | null => {
  if (!raw) return null;
  try { return validateSave(JSON.parse(raw)); } catch { return null; }
};

// ------------------------------------------------------------------ storage
// Free functions first: src/ui/SavePrompt.ts must be able to ask "is there a character to resume?"
// with no Game facade and no SaveSystem instance (it is the only thing that decides whether to put a
// card on screen at all). The class keeps its own state machine around the same three primitives
// because it also has to degrade + announce, not merely fail.

const storageNow = (): Storage | null => {
  try {
    const s = typeof globalThis !== 'undefined'
      ? (globalThis as unknown as { localStorage?: Storage }).localStorage
      : undefined;
    if (!s || typeof s.getItem !== 'function' || typeof s.setItem !== 'function') return null;
    return s;
  } catch { return null; }
};

/** Raw blob read (never validated, never throws). Returns null when storage is unavailable. */
export const readSaveBlob = (key: string = SAVE_KEY): string | null => {
  const s = storageNow();
  if (!s) return null;
  try { return s.getItem(key); } catch { return null; }
};

/** The validated save on disk, or null. This is what the resume card reads. */
export const readSaveHeader = (key: string = SAVE_KEY): SaveData | null =>
  parseSaveData(readSaveBlob(key));

export const hasSaveBlob = (key: string = SAVE_KEY): boolean => readSaveHeader(key) !== null;

/** Remove the save from storage. True when the remove call went through. */
export const deleteSaveBlob = (key: string = SAVE_KEY): boolean => {
  const s = storageNow();
  if (!s) return false;
  try { s.removeItem(key); return true; } catch { return false; }
};

// ------------------------------------------------------------ host factory
// The adapter main.ts would otherwise hand-write. Structural (not class) types, so it accepts the
// real CombatSystem / LootSystem instances without this file importing them.

/** The writable public subset of CombatSystem the save restore needs. */
export interface CombatHostLike {
  level: number; xp: number; playerHp: number; playerHpMax: number;
}
/** The writable public subset of LootSystem the save restore needs. */
export interface LootHostLike {
  bag: { item: string; count: number }[];
  moneyCopper: number;
  /** every form is optional: makeCombatSaveHost reads the first one that exists (see §5.5). */
  bagCapacity?: number;
  bagSlots?: number;
  BAG_SLOTS?: number;
}

/**
 * Builds the Combat+Loot host over PUBLIC fields only (no HP_PER_LEVEL import, no ITEMS import in
 * main.ts, nothing private). Field writes are what the playtest `gm` setters in src/ui/Runtime.ts
 * already do, so this is the same idiom the repo sanctions — see docs/SAVE_WIRING_REQUEST.md §5.1.
 */
export function makeCombatSaveHost(
  combat: CombatHostLike,
  loot: LootHostLike,
  /** B25: `{ bagCapacity: BAG_CAPACITY }` is now the caller's job - `Loot.ts` exports the constant and
   *  `Hud.ts` renders from the same one, so capacity has exactly one owner (§5.5 resolved). */
  opts?: { bagCapacity?: number },
): CombatSaveHost {
  return {
    setXpAndLevel(xp: number, level: number) {
      combat.level = Math.max(1, Math.min(LEVEL_CAP, Math.round(level) || 1));
      combat.xp = Math.max(0, Math.round(xp) || 0);
      // rebuild max hp with the same growth the host's own level-up path uses (see SAVE_HP_PER_LEVEL)
      combat.playerHpMax = hpMaxForLevel(combat.level);
      combat.playerHp = combat.playerHpMax; // a later setHp may cut it; never restore into death
    },
    setHpMax(max: number) { combat.playerHpMax = Math.max(1, Math.round(max) || 1); },
    setLevel(level: number) { combat.level = Math.max(1, Math.min(LEVEL_CAP, Math.round(level) || 1)); },
    setHp(hp: number) { combat.playerHp = Math.max(1, Math.min(combat.playerHpMax, Math.round(hp) || 1)); },
    setMoney(copper: number) { loot.moneyCopper = Math.max(0, Math.round(copper) || 0); },
    setBag(bag: SaveBagEntry[]) {
      // only KNOWN item ids get in: a hand-edited blob cannot hand the bag painter garbage
      loot.bag = bag.filter((b) => !!ITEMS[b.item]).map((b) => ({ item: b.item, count: Math.max(1, b.count) }));
    },
    // the ONE place that maps "whatever the loot lane publishes today" onto the save host.
    // Nothing is public on LootSystem right now (BAG_SLOTS is a private const), so this returns
    // undefined and applyCombat falls back to the storage ceiling WITH a recorded source. The
    // moment `bagCapacity` / `bagSlots` / `BAG_SLOTS` becomes a public member — or the caller
    // passes opts.bagCapacity — the clamp follows the real bag with no change here.
    getBagCapacity() {
      if (typeof opts?.bagCapacity === 'number') return opts.bagCapacity;
      const anyLoot = loot as { bagCapacity?: number; bagSlots?: number; BAG_SLOTS?: number };
      return anyLoot.bagCapacity ?? anyLoot.bagSlots ?? anyLoot.BAG_SLOTS;
    },
    // live reads at flush time — the hosts always beat the bus counters
    get level() { return combat.level; },
    get xp() { return combat.xp; },
    get playerHp() { return combat.playerHp; },
    get moneyCopper() { return loot.moneyCopper; },
    get bag() { return loot.bag; },
  };
}

// --------------------------------------------------------------------- clock

const nowMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const encoder: TextEncoder | null = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const byteLen = (s: string): number => (encoder ? encoder.encode(s).length : s.length);

const inBrowser = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

// =================================================================== system

export class SaveSystem implements System {
  readonly name = 'save';

  private game: Game;
  private readonly key: string;
  private readonly autosaveMs: number;
  private readonly posMs: number;
  private readonly debounceMs: number;
  private readonly maxBytes: number;
  private readonly autoApply: boolean;
  private readonly ignoreExisting: boolean;
  private readonly wantDebug: boolean;

  /** live working snapshot — handlers mutate it, write() serializes it. */
  private data: SaveData;

  private pendingData: SaveData | null = null;
  private applied = false;

  private combat: CombatSaveHost | null = null;
  private quests: QuestSaveHost | null = null;
  private questHostOk = false;
  private warnings: string[] = [];

  private storageState: 'ok' | 'unavailable' | 'failing' = 'ok';
  private writeFailures = 0;
  private warnedStorage = false;
  private warnedXpCurve = false;
  private warnedQuestSeam = false;   // docs/SAVE_WIRING_REQUEST.md §6.1: no forceStatus on this branch
  /** B27-R ring (newest last, cap 50) + the measured outcome of the last restore. */
  private sentinelRing: SaveSentinel[] = [];
  private restoreReport: SaveRestoreReport | null = null;
  private readNotified = false;      // bad-blob chat notices (corrupt/version) are once-per-boot

  private dirtySince = 0;      // perf ms of first unsaved change (0 = clean)
  private lastWrite = 0;       // perf ms of last successful write
  private lastPosSample = 0;   // perf ms of last snapshot position copy
  private lastMove = { x: LANDMARKS.spawn.pos.x, z: LANDMARKS.spawn.pos.z, yaw: LANDMARKS.spawn.yaw };

  private bagCounts = new Map<string, number>();
  private lastBytes = 0;
  private lastMoveSeen = 0;    // perf ms of the latest player.moved payload
  private readCount = 0;       // getItem calls by THIS system (the ?nosave=1 proof, §4.1)
  private writeCount = 0;      // setItem attempts by THIS system

  private unsubs: (() => void)[] = [];
  private lifecycle: Array<[string, () => void]> = [];
  private installedHandle = false;
  private installedWowLever = false;

  constructor(game: Game, opts: SaveOptions = {}) {
    this.game = game;
    this.key = opts.key ?? SAVE_KEY;
    this.autosaveMs = Math.max(2000, opts.autosaveMs ?? 15_000);
    this.posMs = Math.max(100, opts.posMs ?? 2000);
    this.debounceMs = Math.max(0, opts.debounceMs ?? 300);
    this.maxBytes = Math.max(2048, opts.maxBytes ?? 60 * 1024);
    this.autoApply = opts.autoApply ?? false;
    this.ignoreExisting = opts.ignoreExisting ?? false;
    this.wantDebug = opts.debugHandle ?? true;
    this.data = this.fresh();
  }

  // ------------------------------------------------------------------ life

  init(game: Game): void {
    this.game = game;
    const t = nowMs();
    this.lastWrite = t;
    this.lastPosSample = t;

    // 1. read whatever is on disk (purely read-only; nothing is applied to the world here).
    //    ?nosave=1 skips the read ENTIRELY: no adopt, no 'Save data found' echo — the playtest fleet
    //    needs a session that is bit-for-bit fresh even when a real save sits in storage.
    const found = this.ignoreExisting ? null : this.readSave();
    if (found) {
      this.pendingData = found;
      // Adopt the loaded state as our working snapshot WITHOUT touching the player or any system.
      // This is the anti-clobber guard: if the player never answers the resume card, the 15 s
      // autosave would otherwise overwrite a Level-5 save with the Level-1 state of the new session.
      // Hostile drift self-corrects as soon as the real systems emit xp.gained / quest.* /
      // loot.acquired for this session.
      this.adopt(found);
      this.say(this.autoApply
        ? `Save data found — Level ${found.level}, ${found.completed.length} quest(s) done. Restoring…`
        : `Save data found — Level ${found.level}, ${found.completed.length} quest(s) done, ${found.bag.length} bag slot(s).`);
    }

    // 2. capture — every subscription is a cheap counter update, no allocation
    const bus = game.bus;
    this.unsubs.push(
      bus.on('xp.gained', (p) => {
        // IN-LEVEL xp (SaveData.xp): the payload's `total` is what the host holds BEFORE it spends
        // whole levels, and its `level` is the level being left. So run the payload through the same
        // conversion the host is about to apply, never a plain max().
        const lvl = clampInt(p?.level, 1, LEVEL_CAP, this.data.level);
        if (lvl < this.data.level) return; // stale payload belonging to a lower level
        const n = normalizeXp(lvl, clampInt(p?.total, 0, XP_CAP, this.data.xp));
        this.data.level = n.level;
        this.data.xp = n.xp;
        this.markDirty();
      }),
      bus.on('levelup', (p) => {
        const lvl = clampInt(p?.level, 1, LEVEL_CAP, this.data.level);
        if (lvl > this.data.level) {
          // The event outran our curve conversion (a level-up that fired without an xp.gained, or a
          // curve whose shape 3b duck-types differently). Trust the event for LEVEL and floor xp to
          // 0: guessing progress upwards could grant a free level on restore, and syncFromHosts()
          // re-reads the true value off an injected combat host anyway.
          this.data.level = lvl;
          this.data.xp = 0;
          if (!this.warnedXpCurve) {
            this.warnedXpCurve = true;
            this.warn(`level ${lvl} outran the xp conversion — xp floored to 0 until the host reports it`);
          }
        }
        this.markDirty();
        this.write('levelup'); // a level-up is a moment worth losing 0.1 ms on
      }),
      bus.on('health.changed', (p) => {
        this.data.hp = clampInt(p?.hp, 0, 100_000, this.data.hp ?? 0);
        // hp drifts constantly; do NOT mark dirty for it — the 15 s autosave carries it.
        // hp ≤ 0 IS the death moment on today's bus: the merged CombatSystem.die() emits
        // health.changed + chat but has not adopted the 3H 'player.died' row yet (drift report §6.4),
        // so the death flush keys off the hp value. The typed 'player.died' subscription below stays
        // (harmless double-write now; the moment whoever owns die()-side events adopts the row it
        // becomes the primary path).
        if ((p?.hp ?? 1) <= 0) this.write('death');
      }),
      bus.on('quest.accepted', (p) => {
        const q = safeId(p?.quest);
        if (!q) return;
        this.dropCompleted(q);
        if (!this.activeEntry(q)) this.data.active.push({ quest: q, progress: {} });
        this.markDirty();
      }),
      bus.on('quest.progress', (p) => {
        const q = safeId(p?.quest);
        const c = safeId(p?.counter, 40);
        if (!q || !c) return;
        let e = this.activeEntry(q);
        if (!e) { e = { quest: q, progress: {} }; this.data.active.push(e); }
        e.progress[c] = clampInt(p?.have, 0, 99_999, 0);
        this.markDirty();
      }),
      bus.on('quest.completable', (p) => {
        const q = safeId(p?.quest);
        if (!q) return;
        if (!this.activeEntry(q)) this.data.active.push({ quest: q, progress: {} });
        this.markDirty();
      }),
      bus.on('quest.turnedIn', (p) => {
        const q = safeId(p?.quest);
        if (!q) return;
        this.dropActive(q);
        if (!this.data.completed.includes(q)) this.data.completed.push(q);
        if (this.data.completed.length > MAX_QUEST_IDS) this.data.completed.splice(0, this.data.completed.length - MAX_QUEST_IDS);
        this.markDirty();
        this.write('turnin'); // a turn-in is a moment worth losing 0.1 ms on
      }),
      bus.on('loot.acquired', (p) => {
        const id = safeId(p?.item?.id) ?? safeId(p?.item?.name);
        if (!id) return;
        const n = clampInt(p?.count, 1, 999_999, 1);
        this.bagCounts.set(id, (this.bagCounts.get(id) ?? 0) + n);
        this.syncBagField();
        this.markDirty();
      }),
      bus.on('money.gained', (p) => {
        this.data.money = clampInt(this.data.money + num(p?.copper, 0, -9_999_999, 9_999_999), 0, 99_999_999, this.data.money);
        this.markDirty();
      }),
      bus.on('mob.died', (p) => {
        const k = safeId(p?.kind, 40);
        if (!k) return;
        this.data.kills[k] = clampInt((this.data.kills[k] ?? 0) + 1, 0, 9_999_999, 0);
        this.markDirty();
      }),
      bus.on('player.moved', (p) => {
        // hot path: three numeric field writes, then a throttled snapshot sample.
        // P2-2: p.pos IS the live player Vector3 (contract patch 3H) — only numbers are copied out of
        // it here, the reference is never kept, so a borrowed payload cannot corrupt us.
        const pos = p?.pos;
        if (!pos) return;
        if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return;
        this.lastMove.x = pos.x;
        this.lastMove.z = pos.z;
        this.lastMove.yaw = Number.isFinite(p.yaw) ? p.yaw : this.lastMove.yaw;
        this.lastMoveSeen = nowMs();
        this.samplePosition(false);
      }),
      bus.on('game.phase', (p) => {
        // the end card / "Report to Goldshire" moment must survive even if the tab dies next frame
        if (p?.phase === 'endcard') this.write('endcard');
      }),
      bus.on('death.released', () => {
        this.samplePosition(true);
        this.write('respawn');
      }),
      // CONTRACT PATCH 3H rows. DRIFT REPORT §6.4: the current CombatSystem does not emit these yet
      // (its die()/release() predate the patch); 'player.died' here is the forward-compatible hook —
      // death persistence keys off health.changed hp≤0 above and 'death.released' below, which the
      // merged Combat DOES emit.
      bus.on('player.died', () => {
        this.data.hp = 0;    // restoring a corpse-side save comes back at 1 hp, never dead
        this.write('death'); // dying is a moment worth persisting immediately
      }),
      bus.on('player.alive', () => {
        // Graveyard resurrection: re-home the stored position onto the released spot. Marked dirty
        // instead of written — 'death.released' fires in the same frame and already wrote.
        this.samplePosition(true);
        this.markDirty();
      }),
      // save/B extension (see the declare-module at the top): the Esc-menu 'Save Game' button.
      bus.on('save.request', (p) => this.saveNow(p?.source ?? 'menu')),
    );

    // 3. lifecycle flushes (pagehide covers mobile Safari; visibilitychange covers tab switch)
    if (inBrowser()) {
      const onHide = () => { if (document.visibilityState !== 'visible') this.write('hidden'); };
      const onPage = () => this.write('pagehide');
      const onStorage = (e: StorageEvent) => {
        if (e.key !== this.key && e.key !== null) return;
        const other = this.readSave();
        if (other && other.savedAt >= (this.pendingData?.savedAt ?? 0)) this.pendingData = other; // mirror only, never auto-apply
      };
      const binds: Array<[string, EventListener]> = [
        ['visibilitychange', onHide as EventListener],
        ['pagehide', onPage as EventListener],
        ['beforeunload', onPage as EventListener],
        ['storage', onStorage as EventListener],
      ];
      for (const [ev, fn] of binds) {
        window.addEventListener(ev, fn);
        this.lifecycle.push([ev, () => window.removeEventListener(ev, fn)]);
      }
    }

    // 4. optional dev handle
    if (this.wantDebug && inBrowser()) this.installDebugHandle();

    if (this.autoApply) this.applyNow();
  }

  update(dt: number, now: number): void {
    void now;
    // PORT FIX (tools/save_selftest.cjs A9): the stranded file wrote
    //   Math.round(playtime + dt * 10) / 10
    // which rounds the WHOLE expression — 2.5 s ticked 0 → 2.5 → 2.8 → 2.8 forever, i.e. playtime
    // saturated at ~3 s instead of accumulating. The intended formula is one decimal of (sum).
    this.data.playtime = Math.round((this.data.playtime + Math.max(0, Math.min(dt, 5))) * 10) / 10;
    const t = nowMs();

    if (this.dirtySince && t - this.dirtySince >= this.debounceMs) {
      this.write('debounce');
      return;
    }
    if (t - this.lastWrite >= this.autosaveMs) this.write('autosave');
    // keep the peeked position fresh even between writes (throttled to posMs)
    if (this.lastMoveSeen && t - this.lastPosSample >= this.posMs) this.samplePosition(false);
  }

  /** Optional hygiene: Game has no unregisterSystem, but tests/headless runs can tear down. */
  dispose(): void {
    for (const off of this.unsubs.splice(0).reverse()) { try { off(); } catch { /* noop */ } }
    for (const [, off] of this.lifecycle.splice(0)) { try { off(); } catch { /* noop */ } }
    if (this.installedHandle && inBrowser()) {
      try { delete (window as unknown as Record<string, unknown>).__northshireSave; } catch { /* noop */ }
      this.installedHandle = false;
    }
    if (this.installedWowLever && inBrowser()) {
      // hand the playtest surface back exactly as we found it (a re-boot re-installs both levers)
      try {
        const w = window as unknown as { __WOW_DEBUG__?: Record<string, unknown> };
        if (w.__WOW_DEBUG__) { delete w.__WOW_DEBUG__.save; delete w.__WOW_DEBUG__.saveIgnored; }
      } catch { /* noop */ }
      this.installedWowLever = false;
    }
  }

  // -------------------------------------------------------------- public API

  /** The save that was found at init (or the newest one seen since), never auto-applied. */
  pending(): SaveData | null {
    return this.pendingData;
  }

  hasSave(): boolean {
    return this.pendingData !== null;
  }

  /** Live in-memory snapshot (clone). Cheap. */
  current(): SaveData {
    return JSON.parse(JSON.stringify(this.snapshot())) as SaveData;
  }

  injectCombat(host: CombatSaveHost | null): void {
    this.combat = host;
  }

  injectQuests(host: QuestSaveHost | null): void {
    this.quests = host;
    this.questHostOk = false;
  }

  /**
   * The explicit restore lever. Applies pending data: teleport (walkability-checked), combat state,
   * quest state. Emits ONLY frozen events, and only two of them:
   *   'quest.marker.refresh' (idempotent recompute of !/? icons) and
   *   'chat' (system notice).
   * It deliberately does NOT emit xp.gained / loot.acquired / quest.accepted, because those are
   * *transactional* events that hosts add to their state — re-emitting saved totals would
   * double-grant. Host hydration goes through the injected setters instead.
   */
  applyNow(opts: { teleport?: boolean; announce?: boolean; force?: boolean } = {}): boolean {
    this.restoreReport = null;   // a fresh attempt: peek().lastRestore must describe THIS one
    const data = this.pendingData ?? this.readSave();
    if (!data) {
      this.warn('applyNow: no save data present');
      return false;
    }
    if (this.applied && !opts.force) {
      this.warn('applyNow: already applied this session (use {force:true} to re-apply)');
      return false;
    }
    this.applied = true;

    // --- position: validated, never blind ---
    if (opts.teleport !== false) this.applyPosition(data.pos);

    // --- combat / inventory / currency ---
    this.applyCombat(data);

    // --- quests: completed first so `requires` gates open, then active ---
    const host = this.quests;
    const setter = host?.forceStatus ?? host?.setStatus;
    if (!setter) {
      this.seamGap('seam-missing', 'QuestSystem.forceStatus',
        'quests not restored: host has no forceStatus(internal, status) — docs/SAVE_WIRING_REQUEST.md §5.2',
        `${data.completed.length} completed / ${data.active.length} active quest(s) kept in the save only`);
      if (!this.warnedQuestSeam) {
        this.warnedQuestSeam = true;
        this.say('Your quests could not be restored in this build — your level, purse and position were.');
      }
    } else {
      for (const q of data.completed) this.forceQuestStatus(q, 'done');
      for (const a of data.active) {
        this.forceQuestStatus(a.quest, this.deriveStatus(a));
        const seed = host?.seedProgress ?? host?.setProgress;
        if (seed && Object.keys(a.progress).length) {
          try { seed.call(host, a.quest, { ...a.progress }); }
          catch (e) { this.seamGap('seam-threw', 'QuestSystem.seedProgress', `seedProgress(${a.quest}) threw: ${String(e)}`); }
        }
      }
    }

    // adopt the save as our working state so the next autosave round-trips identically
    this.adopt(data);

    if (opts.announce) {
      // opt-in only: lets QuestLog/HUD refresh through the frozen contract, at the cost of
      // QuestSystem seeing a second 'accept' for an already-known quest.
      for (const a of data.active) this.game.bus.emit('quest.accepted', { quest: a.quest });
    }
    this.game.bus.emit('quest.marker.refresh', undefined);
    this.say(`Progress restored — Level ${data.level}, ${data.completed.length} quest(s) completed.`);
    this.lastWrite = nowMs();
    this.dirtySince = 0;
    return true;
  }

  /** Delete the save and forget everything (fresh-session state continues in memory). */
  wipe(persist = false): void {
    this.restoreReport = null;
    this.storage()?.removeItem(this.key);
    this.pendingData = null;
    this.applied = false;
    this.bagCounts.clear();
    this.data = this.fresh();
    this.syncBagField();
    this.dirtySince = 0;
    this.lastBytes = 0;
    if (persist) this.write('wipe');
    this.say('Save data cleared. A new adventure begins.');
  }

  /** Pretty JSON of the live snapshot (debug / save-file download hook for a later round). */
  exportJSON(): string {
    return JSON.stringify(this.snapshot(), null, 2);
  }

  /**
   * The explicit lever behind the Esc-menu 'Save Game' button ('save.request').
   * Writes through the same quota-safe path as the autosave and answers with the classic-style chat
   * echo. Returns whether the blob actually landed in storage.
   */
  saveNow(source: 'menu' | 'hotkey' | 'debug' = 'menu'): boolean {
    if (this.ignoreExisting) {
      // honest reply instead of a fake 'Save done.' — see the §4.1 isolation contract
      this.say('Saving is switched off for this session (?nosave=1).');
      return false;
    }
    const ok = this.write(`explicit:${source}`);
    this.say(ok ? 'Save done.' : 'Save failed — your progress is kept in memory only.');
    return ok;
  }

  peek(): SavePeek {
    const t = nowMs();
    return {
      has: this.pendingData !== null,
      applied: this.applied,
      ignored: this.ignoreExisting,
      reads: this.readCount,
      writes: this.writeCount,
      storage: this.storageState,
      bytes: this.lastBytes,
      dirtyMs: this.dirtySince ? Math.round(t - this.dirtySince) : 0,
      sinceSaveMs: Math.round(t - this.lastWrite),
      autosaveMs: this.autosaveMs,
      playtimeSec: this.data.playtime,
      hostCombat: this.combat !== null,
      hostQuests: this.quests !== null,
      hostQuestAuthoritative: this.questHostOk,
      warnings: this.warnings.slice(-12),
      sentinels: this.sentinelRing.slice(-50),
      lastRestore: this.restoreReport ? { ...this.restoreReport, dropped: [...this.restoreReport.dropped], seams: { ...this.restoreReport.seams } } : null,
      data: this.current(),
    };
  }

  // ---------------------------------------------------------------- internals

  private fresh(): SaveData {
    return {
      v: SAVE_VERSION,
      level: 1,
      xp: 0,
      hp: 100,
      pos: { x: LANDMARKS.spawn.pos.x, y: LANDMARKS.spawn.pos.z, yaw: LANDMARKS.spawn.yaw },
      completed: [],
      active: [],
      bag: [],
      money: 0,
      kills: {},
      playtime: 0,
      savedAt: 0,
    };
  }

  private snapshot(): SaveData {
    this.samplePosition(false);
    return this.data;
  }

  private adopt(data: SaveData): void {
    const fresh = this.fresh();
    this.data = {
      ...fresh,
      level: data.level,
      xp: data.xp,
      hp: data.hp,
      pos: { ...data.pos },
      completed: [...data.completed],
      active: data.active.map((a) => ({ quest: a.quest, progress: { ...a.progress } })),
      bag: data.bag.map((b) => ({ ...b })),
      money: data.money,
      kills: { ...data.kills },
      playtime: data.playtime,
      savedAt: data.savedAt,
    };
    this.bagCounts = new Map();
    for (const b of data.bag) this.bagCounts.set(b.item, b.count);
    this.syncBagField();
  }

  private activeEntry(q: string): SaveQuestEntry | undefined {
    return this.data.active.find((a) => a.quest === q);
  }

  private dropActive(q: string): void {
    const i = this.data.active.findIndex((a) => a.quest === q);
    if (i >= 0) this.data.active.splice(i, 1);
  }

  private dropCompleted(q: string): void {
    const i = this.data.completed.indexOf(q);
    if (i >= 0) this.data.completed.splice(i, 1);
  }

  private syncBagField(): void {
    // cap live bag so a pathological loot storm can never blow the quota by itself
    const entries = [...this.bagCounts.entries()].filter(([, n]) => n > 0);
    const kept = entries.length > MAX_BAG_ENTRIES ? entries.slice(entries.length - MAX_BAG_ENTRIES) : entries;
    this.data.bag = kept.map(([item, count]) => ({ item, count: clampInt(count, 1, 9_999_999, 1) }));
  }

  private markDirty(): void {
    if (!this.dirtySince) this.dirtySince = nowMs();
  }

  private samplePosition(force: boolean): void {
    const t = nowMs();
    if (!force && t - this.lastPosSample < this.posMs) return;
    this.lastPosSample = t;
    // SavePos.y is the world +Z (south) ground coordinate — see SavePos docs
    this.data.pos.x = Math.round(this.lastMove.x * 100) / 100;
    this.data.pos.y = Math.round(this.lastMove.z * 100) / 100;
    this.data.pos.yaw = Math.round(this.lastMove.yaw * 1000) / 1000;
  }

  /** Host state always beats our counters: things change without events (vendor spend, death). */
  private syncFromHosts(): void {
    const c = this.combat;
    if (c) {
      // LEVEL and IN-LEVEL XP are a PAIR and are read together — and only from a host that is at
      // least as high as what we recorded: a combat host that has not been hydrated yet is behind us,
      // and its xp belongs to a different level. hp/money/bag may legitimately fall (damage, vendor
      // spend, loot consumed) so those take the host's value verbatim.
      const hostLevel = typeof c.level === 'number' && Number.isFinite(c.level) ? clampInt(c.level, 1, LEVEL_CAP, 0) : 0;
      if (hostLevel >= this.data.level) {
        const rawXp = typeof c.xp === 'number' && Number.isFinite(c.xp)
          ? clampInt(c.xp, 0, XP_CAP, 0)
          : shiftXpToLevel(this.data.level, hostLevel, this.data.xp);
        const n = normalizeXp(hostLevel, rawXp);
        this.data.level = n.level;
        this.data.xp = n.xp;
      }
      if (typeof c.playerHp === 'number' && Number.isFinite(c.playerHp) && c.playerHp >= 0) this.data.hp = clampInt(c.playerHp, 0, 100_000, 0);
      const money = typeof c.getMoney === 'function' ? c.getMoney() : c.moneyCopper;
      if (typeof money === 'number' && Number.isFinite(money) && money >= 0) this.data.money = clampInt(money, 0, 99_999_999, this.data.money);
      const bag = typeof c.getBag === 'function' ? c.getBag() : c.bag;
      if (Array.isArray(bag)) {
        const cleaned = readBag(bag);
        this.bagCounts = new Map(cleaned.map((e) => [e.item, e.count]));
        this.syncBagField();
      }
    }
    const q = this.quests;
    if (q && this.questHostOk) {
      // Drift reconciliation is only trusted once forceStatus has actually worked at least once —
      // otherwise a quest host that never received our state would report everything 'locked' and we
      // would erase the restored chain.
      if (typeof q.status === 'function') {
        for (const a of [...this.data.active]) {
          const st = q.status(a.quest);
          if (st === 'done') { this.dropActive(a.quest); if (!this.data.completed.includes(a.quest)) this.data.completed.push(a.quest); }
          else if (st === 'available' || st === 'locked') this.dropActive(a.quest);
        }
      }
      if (typeof q.activeList === 'function') {
        try {
          const live = new Set(q.activeList().map((a) => a.internal));
          if (live.size) for (const a of [...this.data.active]) if (!live.has(a.quest)) this.dropActive(a.quest);
        } catch (e) { this.warn(`activeList() threw: ${String(e)}`); }
      }
    }
  }

  // -------------------------------------------------------------- storage IO

  private storage(): Storage | null {
    if (this.storageState === 'unavailable') return null;
    const s = storageNow();
    if (!s) {
      this.storageState = 'unavailable';
      this.fail('localStorage unavailable — running in-memory only');
      return null;
    }
    return s;
  }

  private readSave(): SaveData | null {
    const s = this.storage();
    if (!s) return null;
    let raw: string | null = null;
    this.readCount++;   // counted so peek().reads === 0 is a positive proof nothing was read (§4.1)
    try { raw = s.getItem(this.key); }
    catch (e) { this.storageState = 'failing'; this.fail(`localStorage read failed: ${String(e)}`); return null; }
    if (!raw) return null;
    try {
      const parsed = validateSave(JSON.parse(raw));
      if (!parsed) {
        this.warn('save data failed validation — ignoring (bad version or shape)');
        // the player's old progress is being left on the shelf — say it out loud, ONCE
        if (!this.readNotified) {
          this.readNotified = true;
          this.say('Existing save data failed validation (version or shape) — ignoring it.');
        }
        return null;
      }
      this.lastBytes = byteLen(raw);
      return parsed;
    } catch (e) {
      this.warn('save data is not valid JSON — dropping the damaged blob');
      // unreadable disk data is destroyed to protect the next write: the player hears it, ONCE
      if (!this.readNotified) {
        this.readNotified = true;
        this.say('Existing save data was unreadable (not valid JSON) — starting fresh.');
      }
      try { s.removeItem(this.key); } catch { /* ignore */ }
      void e;
      return null;
    }
  }

  private write(reason: string): boolean {
    void reason;
    const t = nowMs();
    if (this.ignoreExisting) {
      // ?nosave=1 isolates the session COMPLETELY (docs/SAVE_WIRING_REQUEST.md §4.1): the QA fleet
      // has to be able to prove a run neither saw the stored character nor left one behind for the
      // next run. Memory keeps ticking, storage is never touched, and peek().writes stays 0.
      this.dirtySince = 0;
      this.lastWrite = t;
      return false;
    }
    this.syncFromHosts();
    this.samplePosition(true);
    this.data.savedAt = Date.now();
    const s = this.storage();
    if (!s) { this.dirtySince = 0; this.lastWrite = t; return false; }

    let payload = this.data;
    let str = JSON.stringify(payload);
    this.lastBytes = byteLen(str);
    if (this.lastBytes > this.maxBytes) {
      payload = this.slim(payload);
      str = JSON.stringify(payload);
      this.lastBytes = byteLen(str);
      this.warn(`save exceeded ${this.maxBytes} B — shed bag detail (${this.lastBytes} B now)`);
    }
    try {
      this.writeCount++;   // attempted writes are counted too: a failing storage still shows up
      s.setItem(this.key, str);
      this.lastWrite = t;
      this.dirtySince = 0;
      this.writeFailures = 0;
      if (this.storageState !== 'ok') this.storageState = 'ok';
      return true;
    } catch (e) {
      this.writeFailures++;
      this.storageState = 'failing';
      this.dirtySince = 0; // never let a failing write spin the debounce every frame
      this.lastWrite = t;   // back off to the next autosave tick
      if (this.writeFailures >= 5) { // hard-fail: stop touching storage for this session
        this.storageState = 'unavailable';
        this.fail(`storage writes keep failing (${this.writeFailures}×) — autosave disabled for this session`);
      }
      const name = (e as { name?: string } | null)?.name ?? '';
      if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
        // someone else filled the origin's quota — shrink hard once, then give up quietly
        const mini = this.slim(this.data, true);
        try { s.setItem(this.key, JSON.stringify(mini)); this.warn('quota: wrote bag-less mini save'); return true; }
        catch { this.fail('quota exceeded — autosave paused, progress is in memory only'); return false; }
      } else if (this.writeFailures === 1) {
        this.warn(`localStorage write failed: ${String(e)}`);
      }
      return false;
    }
  }

  /** Progressive quota shedding; the last resort drops bag detail entirely. */
  private slim(src: SaveData, extreme = false): SaveData {
    const out: SaveData = { ...src, pos: { ...src.pos }, completed: [...src.completed], kills: { ...src.kills } };
    const cap = extreme ? 0 : MAX_BAG_ENTRIES_SLIM;
    out.bag = cap === 0 ? [] : src.bag.slice(-cap).map((b) => ({ item: b.item, count: clampInt(b.count, 1, 999, b.count) }));
    if (extreme) {
      out.kills = {};
      out.active = src.active.map((a) => ({ quest: a.quest, progress: {} }));
      out.completed = src.completed.slice(-32);
      delete out.hp;
    } else {
      const ks = Object.entries(src.kills).sort((a, b) => b[1] - a[1]).slice(0, 16);
      out.kills = Object.fromEntries(ks);
    }
    return out;
  }

  // -------------------------------------------------------------- applying

  /** Walkability-checked teleport. Falls back to the Abbey spawn if the saved spot is gone. */
  private applyPosition(pos: SavePos): void {
    const player = this.game.player;
    if (!player) { this.warn('no player on Game facade — position not restored'); return; }
    const world = this.game.world;
    let x = pos.x;
    let z = pos.y; // SavePos.y === world +Z (south)
    if (world && typeof world.isWalkable === 'function' && !world.isWalkable(x, z)) {
      this.warn(`saved position (${x.toFixed(1)}, ${z.toFixed(1)}) is unwalkable in this world build — using the Abbey spawn instead`);
      x = LANDMARKS.spawn.pos.x;
      z = LANDMARKS.spawn.pos.z;
    }
    const y = world && typeof world.heightAt === 'function' ? world.heightAt(x, z) : 0;
    player.position.set(x, y, z);
    if (Number.isFinite(pos.yaw)) player.yaw = pos.yaw;
    // PORT FIX (tools/save_selftest.cjs B19): samplePosition() copies from `lastMove`, which a
    // restored session has not fed yet (player.moved only starts again next frame). Without seeding
    // it, the very next write — a pagehide a second after clicking Resume, or the autosave tick —
    // overwrote the restored position with the spawn point the new session started from.
    this.lastMove.x = x;
    this.lastMove.z = z;
    if (Number.isFinite(pos.yaw)) this.lastMove.yaw = pos.yaw;
    this.lastMoveSeen = nowMs();
    this.samplePosition(true);
    // PlayerAvatar re-emits player.moved on its next frame, so camera/minimap/HUD re-sync for free.
  }

  private applyCombat(data: SaveData): void {
    const c = this.combat;
    if (!c) {
      this.warn('combat host not injected — level/xp/hp/money/bag not hydrated');
      this.seamGap('seam-missing', 'SaveSystem.injectCombat', 'no combat host at all — nothing hydrated', 'memory only');
      this.restoreReport = {
        bagEntries: data.bag.length, bagRestored: 0, bagClampedTo: 0, droppedEntries: data.bag.length,
        dropped: data.bag.map(bagLabel), capacitySource: 'ceiling',
        seams: { xp: 'missing', hp: 'missing', money: 'missing', bag: 'missing', quests: this.questSeamName() },
        at: Date.now(),
      };
      return;
    }
    const seams: SaveRestoreReport['seams'] = {
      xp: typeof c.setXpAndLevel === 'function' ? 'setXpAndLevel' : (c.grantXp ?? c.addXp) ? 'addXp' : 'missing',
      hp: typeof c.setHp === 'function' ? 'setHp' : 'missing',
      money: typeof c.setMoney === 'function' ? 'setMoney' : 'missing',
      bag: typeof c.setBag === 'function' ? 'setBag' : 'missing',
      quests: this.questSeamName(),
    };
    if (typeof c.setXpAndLevel === 'function') {
      try { c.setXpAndLevel(data.xp, data.level); this.sentry({ ok: true, reason: 'handled', seam: 'CombatSaveHost.setXpAndLevel' }); }
      catch (e) { this.seamGap('seam-threw', 'CombatSaveHost.setXpAndLevel', `setXpAndLevel threw: ${String(e)}`); }
    } else {
      if (typeof c.setLevel === 'function') { try { c.setLevel(data.level); } catch (e) { this.warn(`setLevel threw: ${String(e)}`); } }
      const grant = c.grantXp ?? c.addXp;
      if (grant && data.xp > 0) {
        try { grant.call(c, data.xp); } catch (e) { this.warn(`grantXp threw: ${String(e)}`); }
        this.warn('used additive grantXp for restore (host lacks setXpAndLevel) — level-up FX may replay');
      } else if (!grant) {
        this.warn('combat host has no grantXp/setXpAndLevel — xp not restored');
      }
    }
    // a host that can rebuild max hp gets the level-appropriate value BEFORE the current hp
    if (typeof c.setHpMax === 'function') { try { c.setHpMax(hpMaxForLevel(data.level)); } catch (e) { this.warn(`setHpMax threw: ${String(e)}`); } }
    if (typeof c.setHp === 'function' && data.hp !== undefined) {
      try { c.setHp(Math.max(1, data.hp)); } catch (e) { this.seamGap('seam-threw', 'CombatSaveHost.setHp', `setHp threw: ${String(e)}`); } // never restore into death
    } else if (data.hp !== undefined) {
      this.seamGap('seam-missing', 'CombatSaveHost.setHp', 'hp not restored: host has no setHp seam', 'whatever hp the host booted with');
    }
    if (typeof c.setMoney === 'function') {
      try { c.setMoney(data.money); } catch (e) { this.seamGap('seam-threw', 'CombatSaveHost.setMoney', `setMoney threw: ${String(e)}`); }
    } else {
      this.seamGap('seam-missing', 'CombatSaveHost.setMoney', `money not restored: host has no setMoney seam (${data.money} copper on the save)`, 'in-memory purse only');
    }

    // ── bag: clamp against the CAPACITY THE HOST REPORTS, never a silent slice (B25-class fix).
    const cap = this.bagCapacity();
    const kept = keepWithinCapacity(data.bag, cap.n);
    const droppedBags = data.bag.filter((b) => !kept.includes(b));
    const dropped = droppedBags.length;
    if (dropped > 0) {
      const names = droppedBags.map(bagLabel);
      this.warn(`bag restored: ${data.bag.length} entries clamped to ${cap.n} (capacity) — dropped ${dropped}: ${names.join(', ')} [capacitySource=${cap.source}]`);
      this.say(`Your bags hold ${cap.n} stacks — ${dropped} item${dropped === 1 ? '' : 's'} from your save could not fit and were left behind.`);
      this.sentry({ ok: false, reason: 'handled', seam: 'CombatSaveHost.setBag', fellBackTo: `clamped to ${cap.n} (${cap.source})` });
    }
    if (cap.source === 'ceiling') {
      // the host never told us how big the bag is: say which ceiling we used, so a reviewer can
      // tell "no clamp needed" apart from "clamped against a number that is not the real bag"
      this.sentry({ ok: true, reason: 'handled', seam: 'CombatSaveHost.bagCapacity', fellBackTo: `MAX_BAG_ENTRIES=${MAX_BAG_ENTRIES} storage ceiling (host publishes no capacity — docs/SAVE_WIRING_REQUEST.md §5.5)` });
    }
    if (typeof c.setBag === 'function') {
      try { c.setBag(kept.map((b) => ({ ...b }))); this.sentry({ ok: true, reason: 'handled', seam: 'CombatSaveHost.setBag' }); }
      catch (e) { this.seamGap('seam-threw', 'CombatSaveHost.setBag', `setBag threw: ${String(e)}`, `${kept.length} stack(s) not delivered`); }
    } else {
      this.seamGap('seam-missing', 'CombatSaveHost.setBag', `bag not restored: host has no setBag seam — ${kept.length} saved stack(s) stayed on the shelf`, 'in-memory snapshot only');
    }
    this.restoreReport = {
      bagEntries: data.bag.length, bagRestored: kept.length, bagClampedTo: cap.n,
      droppedEntries: dropped, dropped: droppedBags.map(bagLabel),
      capacitySource: cap.source, seams, at: Date.now(),
    };
  }

  /** Host-reported bag capacity when it publishes one, else the storage safety ceiling. */
  private bagCapacity(): { n: number; source: 'host' | 'ceiling' } {
    const c = this.combat;
    const raw = typeof c?.getBagCapacity === 'function' ? c.getBagCapacity() : c?.bagCapacity;
    const n = typeof raw === 'number' && Number.isFinite(raw) ? clampInt(raw, 1, MAX_BAG_ENTRIES, 0) : 0;
    return n > 0 ? { n, source: 'host' } : { n: MAX_BAG_ENTRIES, source: 'ceiling' };
  }

  /** Name of the quest hydration seam actually in use (or 'missing' — §5.2 is not merged yet). */
  private questSeamName(): string {
    const q = this.quests;
    return q?.forceStatus ? 'forceStatus' : q?.setStatus ? 'setStatus' : 'missing';
  }

  private forceQuestStatus(internal: string, status: QuestStatus): void {
    const host = this.quests;
    const setter = host?.forceStatus ?? host?.setStatus;
    if (!host || !setter) return;
    try { setter.call(host, internal, status); this.questHostOk = true; }
    catch (e) { this.seamGap('seam-threw', 'QuestSystem.forceStatus', `forceStatus(${internal},${status}) threw: ${String(e)}`); }
  }

  /**
   * A save stores raw counters; whether the quest is 'active' or ready to hand in is re-derived from
   * the (frozen) quest definitions at restore time, so a quest whose objectives were already finished
   * comes back as 'completable' rather than unfinished.
   */
  private deriveStatus(entry: SaveQuestEntry): QuestStatus {
    const def = QUEST_BY_ID[entry.quest];
    if (!def || !def.objectives.length) return 'active';
    for (const o of def.objectives) {
      const have = entry.progress[o.counter];
      if (have === undefined || have < o.need) return 'active';
    }
    return 'completable';
  }

  // ------------------------------------------------------------------ misc

  /** B27-R: record a named artifact. Cheap, capped, never throws. */
  private sentry(entry: Omit<SaveSentinel, 'ts'>): void {
    this.sentinelRing.push({ ...entry, ts: Date.now() });
    if (this.sentinelRing.length > 50) this.sentinelRing.shift();
  }

  /**
   * A seam we expected but did not get (or that threw): warn LOUDLY, name the seam, record the
   * sentinel, and say what we fell back to. This is the fix for the B25-class silence where a
   * missing `setBag` was indistinguishable from a bag that restored fine.
   */
  private seamGap(reason: 'seam-missing' | 'seam-threw', seam: string, detail: string, fellBackTo?: string): void {
    this.warn(`${detail}${fellBackTo ? ` (falling back to ${fellBackTo})` : ''}`);
    this.sentry({ ok: false, reason, seam, fellBackTo });
  }

  private warn(msg: string): void {
    this.warnings.push(msg);
    if (this.warnings.length > 48) this.warnings.splice(0, this.warnings.length - 48);
    console.warn(`[save] ${msg}`);
  }

  /** A warning serious enough to tell the player — but only ever once per session. */
  private fail(msg: string): void {
    this.warn(msg);
    if (this.warnedStorage) return;
    this.warnedStorage = true;
    this.say(`${msg} (this session will not persist)`);
  }

  private say(text: string): void {
    try { this.game?.bus?.emit('chat', { channel: 'system', text }); } catch { /* bus not up yet */ }
  }

  private installDebugHandle(): void {
    if (this.installedHandle) return;
    const handle: NorthshireSaveDebug = {
      peek: () => this.peek(),
      ignored: () => this.ignoreExisting,
      wipe: () => { this.wipe(); return true; },
      export: () => this.exportJSON(),
      save: () => (this.write('dev') ? JSON.stringify(this.data) : ''),
      apply: () => this.applyNow({ force: true }),
      has: () => this.pendingData !== null,
      pending: () => (this.pendingData ? (JSON.parse(JSON.stringify(this.pendingData)) as SaveData) : null),
      setHosts: (combat, quests) => {
        this.injectCombat(combat);
        this.injectQuests(quests);
        return true;
      },
      system: this,
    };
    try {
      (window as unknown as { __northshireSave: NorthshireSaveDebug }).__northshireSave = handle;
      this.installedHandle = true;
    } catch { /* sealed window in a test harness */ }
    // Merge the save levers into the playtest surface window.__WOW_DEBUG__ (that object documents
    // itself as merge-friendly, and src/ui/Runtime.ts installs it long before this runs — SaveSystem
    // is the LAST registered system). tools/daytona scenarios scan __WOW_DEBUG__ for /^save/i
    // function names, so the fleet's explicit-save probe now hits the real write path instead of
    // waiting for a 15 s autosave tick. Returns the serialized payload string, like handle.save().
    // The QA fleet's "is this really a fresh boot?" oracle hangs off the SAME name (docs §4.1):
    //   __WOW_DEBUG__.save.peek().ignored  === true  ⟺ this page carried ?nosave=1
    //   __WOW_DEBUG__.saveIgnored          === the same boolean as a plain field (never undefined)
    // `peek()` is attached to the function object — functions are objects, and this keeps the
    // function callable exactly as the scenario scanner expects.
    try {
      const w = window as unknown as { __WOW_DEBUG__?: Record<string, unknown> };
      if (w.__WOW_DEBUG__ && typeof w.__WOW_DEBUG__ === 'object' && w.__WOW_DEBUG__.save === undefined) {
        const lever = (() => (this.saveNow('debug') ? JSON.stringify(this.data) : '')) as
          (() => string) & { peek(): SavePeek; ignored(): boolean };
        lever.peek = () => this.peek();
        lever.ignored = () => this.ignoreExisting;
        w.__WOW_DEBUG__.save = lever;
        w.__WOW_DEBUG__.saveIgnored = this.ignoreExisting;
        this.installedWowLever = true;
      }
    } catch { /* sealed window */ }
  }
}

declare global {
  interface Window { __northshireSave?: NorthshireSaveDebug; }
}

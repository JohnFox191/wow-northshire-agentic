/**
 * GearSystem — the equip MODEL: what is worn, what it is worth, and the two seams in Combat that
 * make the number real. Owned by the gear-progression lane worker; nothing outside src/gear/**.
 *
 * WHY A WRAPPER INSTEAD OF AN EDIT: ability and item NUMBERS belong to the gameplay-data lane
 * (`src/data/items.ts`, `src/combat/Combat.ts` are read-only here). So the bonus a weapon grants is
 * (a) DERIVED from the item's own `equip.stats` string by a parser in this file — `'DPS 4.8'` is a
 * number the data lane already published, I only decide how a worn weapon turns it into damage —
 * and (b) added by wrapping `swingDamage` / `onPlayerHit` ON THE LIVE INSTANCE. A class method read
 * through `this` hits an own property first, so Combat's own auto-attack and its
 * `combat.playerHit` bus handler both route through here without either file changing. Both wrappers
 * are idempotent (a `__gearWrap` marker, because FeelHost can re-init a layer in a hot-reloaded tab)
 * and neither persists HP: save/load writes `combat.playerHp` itself, and my contribution is a rate,
 * never an absolute.
 *
 * THE BAG IS NOT MINE, AND NOTHING IN IT IS TAKEN WITHOUT A CLICK. Items arrive through
 * `LootSystem.grant` and stay exactly where they landed; the only way anything gets worn is
 * `equip()`, which the HUD's right-click on a bag cell calls.
 *
 * TWO THINGS THIS LAYER USED TO DO AND NO LONGER DOES, both killed by `tools/gameplay_smoke.cjs`
 * running the SAME build with the layer on and off:
 *   1. AUTO-EQUIP on `loot.acquired`. Nine bag-contract rows broke (`loot lands in the bag or purse`
 *      read `bag: []`; `the bag really fills to its six general slots` found 3 of 6; B35's `a chosen
 *      turn-in reward lands in a FULL bag` watched its reward get WORN instead of banked; the emptied
 *      bag then cascaded into the corpse / crate / kills-tracked rows).
 *   2. A CHAT HINT on that same event, one line per item id. Even that much chat is a shared surface:
 *      `crate E answers with lore flavour` greps the tail and my lines were shoving its line out.
 * The loop is right-click only, and the affordance that replaces both is `.bag-slot.gearable` —
 * a class this file adds to every equippable cell (see `syncBagHints`) and my ui.css hunk draws. Inside the bag I only move entries in
 * the already-public `loot.bag` array (Classic semantics: the worn item leaves the bag, the item it
 * replaced goes back) and let Loot's own 0.2 s refresh and the HUD's bag bar repaint themselves.
 * `setBag` on a save restore REPLACES that array, which is exactly why nothing here caches it.
 *
 * WORN GEAR SURVIVES A RELOAD, because the host save schema only serialises the bag: an equipped
 * item is in neither place after a load, so the hero would visually lose his sword. This file keeps
 * a tiny ledger of its own (`northshire.gear.v1`) and re-wears it at init — but ONLY while a save
 * blob exists and `?nosave=1` is off, so a genuinely fresh character never inherits a stranger's kit.
 */
import type { Game, ItemDef } from '../state/types';
import type { FeelDebug } from '../feel/FeelHost';
import { ITEMS, item as itemDef } from '../data/items';
import { RT } from '../ui/Runtime';
import { hasSaveBlob } from '../state/save';
import { Wearer } from './Wearer';
import { visualFor, type EquipSlot } from './GearModels';

const LEDGER_KEY = 'northshire.gear.v1';
/** Classic-ish armour curve, ours to own: 40 armor ≈ 40 % of an incoming blow at this level band. */
const ARMOR_K = 60;
const MAX_ARMOR_REDUCTION = 0.5;

/** `equip.stats` strings the data lane ships: 'DPS 5.3', '+6 Armor', '+2 Stamina'. */
const DPS_RE = /dps\s*([0-9]+(?:\.[0-9]+)?)/i;
const ARMOR_RE = /\+\s*([0-9]+)\s*armor/i;
/** Heavier shapes land harder per swing — the only judgement call in the derivation. */
const WEIGHT: Record<string, number> = { dagger: -1, hammer2h: 1, hammer: 1 };

export interface GearNumbers {
  damageBonus: number;
  armor: number;
  armorReduction: number;
  /** live swing damage (lowest of 8 samples, so the number a player is shown is the floor they get) */
  swing: number;
}

/** The surface playtests and the text layer read: `window.__game.__gear`. */
export interface GearApi {
  equip(key: string): boolean;
  equipped(): Record<string, string | null>;
  numbers(): GearNumbers;
  /** how many wearable meshes are attached to the hero right now (≤ 5) */
  visuals(): string[];
  wearables(): number;
  eat(): number;
  /** the layer's own per-frame body, exactly as FeelHost drives it (timed by the cost probe) */
  update(dt: number): void;
  clearLedger(): void;
}

/** Items are keyed by id, but the HUD's bag bar stamps `data-item` with the item's NAME. */
export function resolveItem(key: string): ItemDef | null {
  const direct = ITEMS[key];
  if (direct) return direct;
  const lower = key.trim().toLowerCase();
  if (!lower) return null;
  for (const id in ITEMS) if (ITEMS[id].name.toLowerCase() === lower) return ITEMS[id];
  return null;
}

export class GearSystem {
  readonly numbers: GearNumbers = { damageBonus: 0, armor: 0, armorReduction: 0, swing: 9 };
  private db: FeelDebug | null = null;
  private wearer: Wearer;
  private slots = new Map<EquipSlot, string>();
  private unsubs: Array<() => void> = [];
  private hintT = 0;
  private bagWatched = false;
  private gestureName = '';
  private gestureAt = -1e4;
  private combatWrapped = false;

  constructor(private game: Game, wearer: Wearer, db: FeelDebug | null) {
    this.wearer = wearer;
    this.db = db;
  }

  init(): void {
    this.installStatWrappers();
    this.restoreLedger();
    this.recompute();

    // A paint-only listener: the tick class and nothing else (see `syncBagHints`). It does not touch
    // the bag, the state, or the chat log. (A previous draft auto-equipped on this event and then
    // printed a hint on it; both are gone — the class header records which gameplay_smoke rows each
    // one broke.) It is not sufficient on its own: the HUD replaces the cells after this fires, so
    // the real mechanism is the observer below.
    this.unsubs.push(this.game.bus.on('loot.acquired', () => this.syncBagHints()));
    this.watchBag();

    // Right-click (and the pointerdown that precedes its context menu) on a filled bag cell.
    // Delegated on `document`, so src/ui/Hud.ts never changes and never needs to know we exist.
    document.addEventListener('contextmenu', this.onContext, false);
    document.addEventListener('pointerdown', this.onPointer, false);

    (this.game as unknown as { __gear?: GearApi }).__gear = {
      equip: (key: string) => this.equip(key),
      equipped: () => {
        const out: Record<string, string | null> = {};
        for (const s of ALL_SLOTS) out[s] = this.slots.get(s) ?? null;
        return out;
      },
      numbers: () => ({ ...this.numbers }),
      visuals: () => this.wearer.visualNames(),
      wearables: () => this.wearer.visualNames().length,
      eat: () => this.eat(),
      // The frame body itself, published so a harness can time the layer's real per-frame work
      // instead of guessing at it. FeelHost calls this same method every frame.
      update: (dt: number) => this.update(dt),
      clearLedger: () => { try { localStorage.removeItem(LEDGER_KEY); } catch { /* storage off */ } },
    };
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    document.removeEventListener('contextmenu', this.onContext, false);
    document.removeEventListener('pointerdown', this.onPointer, false);
  }

  update(dt: number): void {
    this.wearer.update(dt);
    // The observer is the mechanism; this slow clock is the retry for a bag bar that did not exist
    // when init ran, and for a host with no MutationObserver.
    this.hintT -= dt;
    if (this.hintT <= 0) { this.hintT = 0.4; this.watchBag(); this.syncBagHints(); }
  }

  // ------------------------------------------------------------ the equip loop

  /** `key` is an item id OR the name the bag bar prints. Returns true when something was worn. */
  equip(key: string, opts?: { fromLedger?: boolean; silent?: boolean }): boolean {
    const def = resolveItem(key);
    const combat = RT.combat;
    if (!def || !def.equip || !combat) {
      if (!opts?.silent) {
        this.game.bus.emit('chat', { channel: 'system', text: def ? `You cannot wear ${def.name}.` : 'You no longer have that.' });
        this.game.bus.emit('sfx', { name: 'error' });
      }
      return false;
    }
    const slot = def.equip.slot;
    if (this.slots.get(slot) === def.id) return true;                 // already wearing exactly this
    if (!this.bagTake(def.id) && !opts?.fromLedger) {
      if (!opts?.silent) {
        this.game.bus.emit('chat', { channel: 'system', text: `You are not carrying ${def.name}.` });
        this.game.bus.emit('sfx', { name: 'error' });
      }
      return false;
    }

    const before = { ...this.numbers };
    const previous = this.slots.get(slot) ?? null;
    this.slots.set(slot, def.id);
    if (previous) this.bagGive(previous);                             // Classic: it goes back in the bag
    this.recompute();

    // what the hero actually grew (for a soft armour slot that is the best piece worn, not the one
    // the player just clicked), with the item's own shape as the last resort if the rig is not up yet
    const visual = this.wearer.wear(slot, def) ?? visualFor(def) ?? 'gear';
    this.saveLedger();

    const dBonus = this.numbers.damageBonus - before.damageBonus;
    const dArmor = this.numbers.armor - before.armor;
    this.game.bus.emit('chat', { channel: 'system', text: `You equip ${def.name}.` });
    if (dBonus > 0 || dArmor > 0) {
      const parts: string[] = [];
      if (dBonus > 0) parts.push(`+${dBonus} swing damage`);
      if (dArmor > 0) parts.push(`+${dArmor} armour (${Math.round(this.numbers.armorReduction * 100)}% of a blow)`);
      this.game.bus.emit('chat', { channel: 'combat', text: parts.join(', ') + '.' });
    }
    // audio lane owns the sound; metal rings, cloth/leather rustles. Both are real cue names.
    this.game.bus.emit('sfx', { name: visual === 'cloak' || visual === 'plate' ? 'bag_rustle' : 'clang' });
    this.game.bus.emit('gear.equipped', {
      itemId: def.id, name: def.name, slot, visual,
      damageBonus: this.numbers.damageBonus, armor: this.numbers.armor, swingDamage: this.numbers.swing,
    });
    if (this.db) this.db.equips++;
    return true;
  }

  /**
   * A drop lands. Classic's answer is: it stays in the bag and the player decides.
   *
   * THIS USED TO AUTO-EQUIP, and that was a bug, not a feature. `tools/gameplay_smoke.cjs` owns the
   * bag contract, and auto-equip broke nine of its rows on this lane's build while the SAME build at
   * `?gear=off` passed them: `loot lands in the bag or purse` read `bag: []`, `the bag really fills
   * to its six general slots` found 3 of 6, B35's `a chosen turn-in reward lands in a FULL bag`
   * watched its reward get worn instead of banked, and the emptied bag then cascaded into the corpse
   * / crate / kills-tracked rows. The cap rows failed because the layer kept freeing slots.
   * So the equip loop is RIGHT-CLICK ONLY — which is also precisely what QA round 3 asked for: a
   * loop the PLAYER can reach, not a cutscene.
   *
   * WHAT IS LEFT IS ONE LINE, EVER. A teaching line per item id was still chat SPAM (the smoke suite
   * greps the chat tail for other lanes' lines, and mine were pushing them out of the window), so the
   * layer says one sentence the first time any wearable lands and then shuts up for the session.
   * The permanent affordance is visual, not verbal: the green tick in `syncBagHints`.
   */
  // ------------------------------------------------------------ derived numbers (no data edits)

  /** Sums the worn items' own `equip.stats` strings into damage + armour. */
  recompute(): void {
    let bonus = 0;
    let armor = 0;
    for (const id of this.slots.values()) {
      const def = itemDef(id);
      const stats = def.equip?.stats ?? '';
      const dps = DPS_RE.exec(stats);
      if (dps) bonus += Math.round(parseFloat(dps[1]) * 0.4);
      bonus += WEIGHT[def.icon] ?? 0;
      const ar = ARMOR_RE.exec(stats);
      if (ar) armor += parseInt(ar[1], 10);
    }
    this.numbers.damageBonus = Math.max(0, bonus);
    this.numbers.armor = armor;
    this.numbers.armorReduction = Math.min(MAX_ARMOR_REDUCTION, armor / (armor + ARMOR_K));
    this.numbers.swing = this.measuredSwing();
  }

  /** Lowest of 8 live samples: Combat's swing has ±5 of noise, and a floor is what a claim needs. */
  measuredSwing(): number {
    const c = RT.combat;
    if (!c) return 0;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 8; i++) {
      const v = c.swingDamage();
      if (v < best) best = v;
    }
    return Math.round(best);
  }

  /**
   * Installs the two wrappers ONCE. `swingDamage` is added to AFTER the original — the base roll
   * stays the combat lane's to change — and `onPlayerHit` is SCALED before the original sees it,
   * so rage-from-damage, the log line and the death check all still agree with the HP that lands.
   */
  private installStatWrappers(): void {
    const combat = RT.combat;
    if (!combat || this.combatWrapped) return;
    const holder = combat as unknown as Record<string, unknown>;

    const cur = holder.swingDamage as { __gearWrap?: boolean } | undefined;
    if (!cur?.__gearWrap) {
      const orig = combat.swingDamage.bind(combat);
      const wrapped = (): number => orig() + this.numbers.damageBonus;
      (wrapped as unknown as { __gearWrap: boolean }).__gearWrap = true;
      combat.swingDamage = wrapped;
    }

    const taken = holder.onPlayerHit as { __gearWrap?: boolean } | undefined;
    if (!taken?.__gearWrap) {
      const orig = combat.onPlayerHit.bind(combat);
      const wrapped = (amount: number): void => {
        const keep = 1 - this.numbers.armorReduction;
        orig(amount * keep);
      };
      (wrapped as unknown as { __gearWrap: boolean }).__gearWrap = true;
      combat.onPlayerHit = wrapped;
    }
    this.combatWrapped = true;
  }

  // ------------------------------------------------------------ out-of-combat meal (see Regen.ts)

  /** Handled by the regen layer; exposed so a playtest can force the buff. Returns HP actually gained. */
  eat(): number { return this.regen?.feed() ?? 0; }
  /** wired by GearVisuals so `eat()` has somewhere to go without a circular import */
  regen: { feed(): number } | null = null;

  // ------------------------------------------------------------ the bag (Loot's array, our moves)

  private bagTake(itemId: string): boolean {
    const bag = RT.loot?.bag;
    if (!bag) return false;
    for (let i = 0; i < bag.length; i++) {
      const slot = bag[i];
      if (slot.item !== itemId) continue;
      slot.count -= 1;
      if (slot.count <= 0) bag.splice(i, 1);
      return true;
    }
    return false;
  }

  private bagGive(itemId: string): void {
    const loot = RT.loot;
    if (!loot) return;
    const stack = loot.bag.find((b) => b.item === itemId);
    if (stack) stack.count += 1;
    else loot.bag.push({ item: itemId, count: 1 });                  // the bag pane grows; Hud follows
  }

  /** A small gold tick on every cell that right-clicks onto something — the affordance QA asked for. */
  /**
   * The tick is the ONLY discoverability this layer has left (auto-equip is gone), so it has to be
   * on the cell the moment the cell exists. A 2.5 Hz clock cannot promise that: `Hud.renderBagSlots`
   * wipes and rebuilds the cells on its own cadence and `slot.className = 'bag-slot filled'`
   * (Hud.ts:382) erases a class this layer added, so polling applied a tick that was thrown away more
   * often than it was drawn — measured, only 1 of 6 cells ever showed it.
   *
   * So the bag bar tells us when it changed. Scoped to `#bag-bar` (not `#ui-root`), because the chat
   * log and the floaters mutate constantly and this callback must stay rare. `attributes` is in the
   * filter because a className write is not a childList mutation; that also means our own toggle
   * re-enters this callback once, which is why `syncBagHints` only ever writes when the state
   * actually differs — the second pass emits nothing and the loop closes itself.
   */
  private watchBag(): void {
    if (this.bagWatched || !window.MutationObserver) return;
    const bar = document.getElementById('bag-bar');
    if (!bar) return;                       // no bar yet: update() retries on its slow clock
    this.bagWatched = true;
    const obs = new MutationObserver(() => this.syncBagHints());
    obs.observe(bar, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'data-item'] });
    this.unsubs.push(() => { obs.disconnect(); this.bagWatched = false; });
    this.syncBagHints();
  }

  private syncBagHints(): void {
    const cells = document.querySelectorAll<HTMLElement>('.bag-slot[data-item], .bag-cell[data-item]');
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const def = resolveItem(cell.dataset.item || '');
      const on = !!def?.equip;
      if (cell.classList.contains('gearable') !== on) cell.classList.toggle('gearable', on);
    }
  }

  // ------------------------------------------------------------ input

  private slotTarget(target: EventTarget | null): HTMLElement | null {
    const el = target as HTMLElement | null;
    if (!el || typeof el.closest !== 'function') return null;
    const cell = el.closest<HTMLElement>('.bag-slot[data-item], .bag-cell[data-item]');
    if (!cell) return null;
    return (cell.dataset.item || '').length ? cell : null;
  }

  /** A right-click fires pointerdown AND contextmenu: the second one inside 0.5 s is the same gesture. */
  private handleGesture(target: EventTarget | null, when: number): boolean {
    const cell = this.slotTarget(target);
    if (!cell) return false;
    const name = cell.dataset.item || '';
    if (this.gestureName === name && when - this.gestureAt < 500) return true;
    this.gestureName = name;
    this.gestureAt = when;
    this.equip(name);
    return true;
  }

  private onContext = (e: MouseEvent): void => {
    if (this.handleGesture(e.target, e.timeStamp)) e.preventDefault();
  };

  private onPointer = (e: PointerEvent): void => {
    if (e.button !== 2) return;
    if (this.handleGesture(e.target, e.timeStamp)) e.preventDefault();
  };

  // ------------------------------------------------------------ the worn-gear ledger (see file header)

  private saveLedger(): void {
    try {
      const out: Record<string, string> = {};
      for (const [slot, id] of this.slots) out[slot] = id;
      localStorage.setItem(LEDGER_KEY, JSON.stringify(out));
    } catch { /* storage disabled (private mode, --nosave box): gear just will not survive a reload */ }
  }

  private restoreLedger(): void {
    let raw: string | null = null;
    try {
      const nosave = new URLSearchParams(location.search).get('nosave') === '1';
      if (nosave) { localStorage.removeItem(LEDGER_KEY); return; }
      // No save blob ⇒ this is not a run being continued, so yesterday's kit is not tonight's.
      if (!hasSaveBlob()) { localStorage.removeItem(LEDGER_KEY); return; }
      raw = localStorage.getItem(LEDGER_KEY);
    } catch { return; }
    if (!raw) return;
    let parsed: Record<string, unknown> | null = null;
    try { parsed = JSON.parse(raw) as Record<string, unknown>; } catch { parsed = null; }
    if (!parsed) return;
    for (const key of Object.keys(parsed)) {
      const id = parsed[key];
      if (typeof id !== 'string' || !ITEMS[id]?.equip) continue;
      this.slots.set(key as EquipSlot, id);
      this.bagTake(id);                                               // a bag copy is spent, not duplicated
      this.wearer.wear(key as EquipSlot, itemDef(id));
    }
    this.wearer.applyNow();
  }
}

const ALL_SLOTS: EquipSlot[] = [
  'head', 'neck', 'back', 'chest', 'waist', 'legs', 'feet', 'hands', 'mainhand', 'offhand',
];

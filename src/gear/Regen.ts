/**
 * Regen — the out-of-combat meal, and the warm feedback that was missing from a bandage.
 *
 * WHAT A LEVEL-1 WARRIOR ACTUALLY LACKS (docs/QA_ROUND3_FEEDBACK.md §4 + the survivability audit):
 * between fights there is no recovery loop at all, so every pull starts further behind than the
 * last and the honest play is to never take a hit. Classic's answer is boring and good: you sit and
 * EAT, health comes back slowly, and the buff row says why. So leaving combat opens a short SATED
 * window of small ticks, and the bandage path (which already emits `player.healed`) gets the same
 * warm shimmer plus the green number the text layer draws from that event.
 *
 * WHY NO BAG ITEM: `src/data/items.ts` belongs to the gameplay-data lane and the bag painter falls
 * back to a nameless `generic` tile for anything it has never heard of — a ration registered only at
 * runtime would show the player their own internal id. `FIELD_RATION` is therefore the label of a
 * BUFF (this module's own constant), not a fake stackable item. Adding a real food item is a one-line
 * data edit the data lane can make; when it lands, `feed()` is already the code path that consumes it.
 *
 * HP: `CombatSystem` is the game's only HP writer, but `playerHp` is a public field the save restore
 * and the playtest `gm.setHp` seam both write, and there is no heal seam on the frozen contract — so
 * the tick writes the field through `RT.combat` and re-emits `health.changed`, exactly like `gm.setHp`
 * does. Nothing here is ever persisted: the buff is a RATE, so a save/load that restores HP restores
 * the truth, and a re-apply cannot double-count it.
 */
import type { Game } from '../state/types';
import { RT, byId, el } from '../ui/Runtime';

/** This module's own constant — the meal's identity, deliberately NOT registered in ITEMS. */
export const FIELD_RATION = {
  id: 'field_ration',
  name: 'Soldier\'s Field Ration',
  line: 'You sit down and eat a soldier\'s field ration.',
  tip: 'Sated: health trickles back while you are out of combat.',
} as const;

/** seconds of recovery after leaving combat */
const WINDOW_S = 6;
/** a tick every half second, like a Classic regeneration beat */
const TICK_S = 0.5;
/** 2 % of max health per tick + 1, so a 100 HP recruit recovers ~18 across the window */
const TICK_FRACTION = 0.02;
/** only bother feeding someone who is actually hurt */
const HURT_BELOW = 0.98;
/** `feed()`'s instant bite, on top of the window it opens */
const BITE_FRACTION = 0.08;

export class Regen {
  private game: Game;
  private windowT = 0;
  private tickT = 0;
  private pulseT = 0;
  private shown = false;
  private dom: HTMLElement | null = null;
  private unsubs: Array<() => void> = [];

  constructor(game: Game) { this.game = game; }

  init(): void {
    const root = byId('ui-root');
    if (root) {
      this.dom = byId('gear-sated');
      if (!this.dom) {
        this.dom = el('div', 'gear-sated', root);
        this.dom.id = 'gear-sated';
        this.dom.title = FIELD_RATION.tip;
      }
    }
    const b = this.game.bus;
    this.unsubs.push(
      b.on('combat.fight', (p) => { if (!p.inCombat) this.afterFight(); }),
      // a bandage (Combat's healing_aid) already emits this: the shimmer is the missing warmth
      b.on('player.healed', () => { this.pulseT = 1.4; this.sync(); }),
    );
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.dom?.remove();
    this.dom = null;
  }

  update(dt: number): void {
    // 'player.died' is a contract row nothing emits (docs/AUDIT_AUDIO.md), so death is polled —
    // one boolean read, and the meal stops the frame the warrior does.
    if (RT.combat?.playerDead) {
      if (this.windowT > 0 || this.pulseT > 0) { this.windowT = 0; this.pulseT = 0; this.sync(); }
      return;
    }
    if (this.pulseT > 0) this.pulseT = Math.max(0, this.pulseT - dt);
    if (this.windowT <= 0) { this.sync(); return; }
    this.windowT -= dt;
    this.tickT -= dt;
    if (this.tickT <= 0) {
      this.tickT = TICK_S;
      this.heal(RT.combat?.playerHpMax ?? 100, TICK_FRACTION, false);
    }
    this.sync();
  }

  /** Eating on purpose (the `__gear.eat()` seam, and the path a real food item would take). */
  feed(): number {
    const c = RT.combat;
    if (!c || c.playerDead) return 0;
    this.windowT = WINDOW_S;
    this.tickT = TICK_S;
    const got = this.heal(c.playerHpMax, BITE_FRACTION, true);
    this.game.bus.emit('chat', { channel: 'system', text: FIELD_RATION.line });
    this.game.bus.emit('sfx', { name: 'heal' });
    this.sync();
    return got;
  }

  /** true while the Sated buff is running (playtest inspection). */
  get sated(): boolean { return this.windowT > 0; }

  // ------------------------------------------------------------ internals

  /** Leaving a fight is the cue to eat: only if the warrior is actually hurt. */
  private afterFight(): void {
    const c = RT.combat;
    if (!c || c.playerDead) return;
    if (c.playerHp > c.playerHpMax * HURT_BELOW) return;
    if (this.windowT > 0) return;
    this.windowT = WINDOW_S;
    this.tickT = TICK_S;
    this.game.bus.emit('chat', { channel: 'system', text: FIELD_RATION.line });
    this.game.bus.emit('sfx', { name: 'heal' });
    this.sync();
  }

  /** Adds up to `fraction` of max health. Returns what actually went in (never overheals). */
  private heal(max: number, fraction: number, announce: boolean): number {
    const c = RT.combat;
    if (!c || c.playerDead) return 0;
    const room = c.playerHpMax - c.playerHp;
    if (room <= 0.5) { this.windowT = 0; return 0; }      // full: the meal is finished
    const amount = Math.min(room, Math.max(1, max * fraction));
    c.playerHp = c.playerHp + amount;
    this.game.bus.emit('health.changed', { hp: Math.round(c.playerHp), max: c.playerHpMax });
    // the text layer owns the floating number; this event is the ONLY honest heal signal on the bus
    this.game.bus.emit('player.healed', { amount: Math.round(amount) });
    if (announce) this.pulseT = 1.6;
    this.sync();
    return Math.round(amount);
  }

  /** One class write per change: no per-frame DOM traffic, no style writes while steady. */
  private sync(): void {
    const on = this.windowT > 0 || this.pulseT > 0;
    if (on === this.shown) return;
    this.shown = on;
    this.dom?.classList.toggle('on', on);
  }
}

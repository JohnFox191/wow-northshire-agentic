/**
 * CombatText — LANE CHILD `combat-feedback-numbers` owns this file (and src/combat/FloatingText.ts,
 * the pooled DOM renderer it drives).
 *
 * This is the ONLY writer of combat feedback numbers. Enemy.ts and Combat.ts no longer spawn their
 * own damage text; they emit `combat.hit`, `combat.playerHit`, `player.healed`. This layer turns
 * those events into pooled floaters with Classic-flavoured variety:
 *
 *  · player damage — white-cream, sized to the number (a 4 and a 40 must not look the same);
 *  · crits        — bigger, gold (vfx.css), a short punch + a slight tilt + a faint '!' (::after);
 *  · overkill     — the reward moment for a big hit on a dying mob: heavier hue, a scale pop,
 *                   the biggest size. `overkill` is measured against the HP that existed BEFORE
 *                   the hit (Enemy.ts), so a one-shot kill is a real category, not a guess;
 *  · taken        — red, on the player's own head, slightly smaller;
 *  · healing      — green with a '+', drifting slower, never confusable with damage.
 *
 * taken and heal are anchored to the LIVE hero head, not a frozen world point: if he is ever out of
 * frame (the camera framed on a mob in a corner, or he is just off the edge) the number clamps to the
 * nearest visible edge — and parks just above the crosshair if he is behind the camera — instead of
 * silently disappearing. Mob damage and XP are anchored to the mob/corpse and still disappear when
 * that mob is off-screen, which is correct: you should not see a number for a fight you can't see.
 *
 * MERGE NOTE (lane orchestrator, resolving 86c2b55 onto lane head 4dec7c7): the child wrote
 * "XP is deliberately NOT drawn here, Enemy.kill still spawns it" — true at its base, but the
 * lane's floater port had already deleted that spawn, so taking the child's file as-is would have
 * dropped the `+N XP` over the corpse. The lane head therefore draws XP here too, from the same
 * corpse anchor and the same kind main used. What stays true is the reason for the rule: this file
 * draws a number exactly once, so levelup / gear.equipped feedback stays with LevelUpFx and the
 * gear layer instead of being duplicated here.
 *
 * Anti-strobe: plain swings + Rend DoT ticks share one key per target and are BATCHED into a
 * single rising number per ~0.55 SIM-second window (the sum of the real damage applied in that
 * window — never a fabricated number). Crits, overkills and damage-taken are discrete and always
 * draw immediately, so a reward beat is never swallowed by a batch.
 *
 * Audio: every combat moment already emits an existing `sfx` name upstream (Combat swings/crits,
 * Enemy deaths, LevelUpFx fanfare, AudioEngine's swing-driven flesh impact). The ONLY silent beat
 * is an overkill from a hit that was NOT a crit (a big normal hit or a DoT tick finishing a mob —
 * no swing whoosh carries it). For exactly that case this layer emits the existing `swing_crit`
 * so the one-shot lands with a punch. It plays nothing itself and invents no name.
 */
import type { Game } from '../state/types';
import type { FeelDebug } from '../feel/FeelHost';
import type { MobHandle } from '../state/types';
import type { Mob } from '../entities/Enemy';
import { anchorY } from '../entities/Enemy';
import type { FloaterKind } from '../combat/FloatingText';
import { RT } from '../ui/Runtime';
import { FEEL } from '../feel/contract';

/** SIM seconds a batched plain-damage number holds before the next window may open. Under the
 *  2.0 s swing cadence a lone swing is always its own number; only multi-tick bursts merge. */
const BATCH_CD = 0.55;
// Hero-anchored number heights (metres above the feet). taken/heal are passed through to the
// renderer as `anchorHead` so they ride the LIVE hero and clamp into frame if he is ever off screen
// (see FloatingText.anchorToScreen); the value only sets where the number sits on/over his head.
const TAKEN_HEAD = 2.1;
const HEAL_HEAD = 2.3;

interface Acc {
  active: boolean;
  key: string;
  x: number; y: number; z: number;
  val: number;
  gate: number;
  hasNew: boolean;
}

const ACC_POOL = 24;

export class CombatText {
  readonly name = 'text';
  private db: FeelDebug | null = null;
  private game: Game | null = null;
  private unsubs: Array<() => void> = [];
  private acc: Acc[] = [];
  private on = true;
  /** last player-killed mob, copied out of `mob.died` (see onXp). */
  private lastDeath = { x: 0, y: 0, z: 0, wolf: false, t: -10 };

  attachDebug(d: FeelDebug): void { this.db = d; }

  init(game: Game): void {
    this.game = game;
    void this.db;
    for (let i = 0; i < ACC_POOL; i++) this.acc.push({ active: false, key: '', x: 0, y: 0, z: 0, val: 0, gate: 0, hasNew: false });
    // `?text=off` — the honest "before" of one build: subscribe to nothing, draw nothing.
    if (FEEL.text === 'off') { this.on = false; return; }

    const b = game.bus;
    this.unsubs.push(
      b.on('combat.hit', (p) => this.onHit(p.target, p.amount, p.crit, !!p.overkill)),
      b.on('combat.playerHit', (p) => this.onTaken(p.amount)),
      b.on('player.healed', (p) => this.onHeal(p.amount)),
      // XP: mob.died and xp.gained are separate events that always arrive back to back (addXp runs
      // right after the kill), so the death is remembered briefly to put the number over the corpse
      // like main did. `pos` aliases the live mob rig, so the numbers are copied, never stored.
      b.on('mob.died', (p) => {
        this.lastDeath.x = p.pos.x; this.lastDeath.y = p.pos.y; this.lastDeath.z = p.pos.z;
        this.lastDeath.wolf = p.kind.includes('wolf');
        this.lastDeath.t = game.time;
      }),
      b.on('xp.gained', (p) => this.onXp(p.amount)),
    );
  }

  /** A death this fresh gets its XP over the corpse; a late/other source gets it over the hero. */
  private onXp(amount: number): void {
    const g = this.game;
    if (!g || amount <= 0) return;
    const rounded = Math.round(amount);
    if (g.time - this.lastDeath.t < 0.5) {
      const base = this.lastDeath.wolf ? 0.9 : 1.6;
      this.spawnRaw(`+${rounded} XP`, this.lastDeath.x, this.lastDeath.y + base + 0.4, this.lastDeath.z, 'xp', `xp:${rounded}`);
      return;
    }
    const p = g.player;
    if (p) this.spawnRaw(`+${rounded} XP`, p.position.x, p.position.y + 2.4, p.position.z, 'xp', 'p:xp');
  }

  /** Text the layer prints verbatim (the '+N XP' string), bypassing the magnitude sizer on purpose:
   *  main's XP floater is deliberately small and carries no tilt. */
  private spawnRaw(text: string, x: number, y: number, z: number, kind: FloaterKind, key: string): void {
    const ok = RT.floaters?.spawn(text, { x, y, z }, kind, { key }) ?? false;
    if (ok && this.db) this.db.popups++;
  }

  update(dt: number, _now: number): void {
    if (!this.on) return;
    for (const a of this.acc) {
      if (!a.active) continue;
      if (a.gate > 0) {
        a.gate -= dt;
        if (a.gate <= 0) {
          if (a.hasNew) { this.paint(a.key, a.x, a.y, a.z, a.val, 'player', false); a.val = 0; a.hasNew = false; a.gate = BATCH_CD; }
          else a.active = false; // nothing pending, window closed: release the accumulator
        }
      }
    }
  }

  // -------------------------------------------------------------- mob damage

  private onHit(target: MobHandle | null, amount: number, crit: boolean, overkill: boolean): void {
    if (!this.game || !target || amount <= 0) return;
    const x = target.pos.x, y = target.pos.y + anchorY(target as Mob), z = target.pos.z;

    // A crit or an overkill is a discrete reward beat: always draw it immediately on its own key,
    // with the scale pop. It never rides a batch, so a reward moment is never swallowed.
    if (crit || overkill) {
      const kind: FloaterKind = overkill ? 'overkill' : 'crit';
      this.paint(`hit:${target.id}`, x, y, z, amount, kind, true);
      // The one genuinely-silent beat: an overkill that was NOT itself a crit (Combat emitted at
      // most a plain 'swing'). Give the one-shot the existing crit accent. Never a new name.
      if (overkill && !crit) this.game?.bus.emit('sfx', { name: 'swing_crit' });
      return;
    }

    // Plain swings + DoT ticks: batch into one rising number per target to stop the strobe. The
    // accumulator always sums the real damage; a draw commits that sum (val resets to 0), so a
    // flushed number is the sum of ticks SINCE the last draw — never a re-count of an earlier one.
    const a = this.ensure(`hit:${target.id}`, x, y, z);
    a.val += amount;
    if (a.gate > 0) { a.hasNew = true; return; }
    this.paint(a.key, a.x, a.y, a.z, a.val, 'player', false);
    a.val = 0; a.hasNew = false; a.gate = BATCH_CD;
  }

  // -------------------------------------------------------------- on the player

  private onTaken(amount: number): void {
    const p = this.game?.player;
    if (!p || amount <= 0) return;
    this.paint('p:taken', p.position.x, p.position.y + TAKEN_HEAD, p.position.z, amount, 'taken', false, TAKEN_HEAD);
  }

  private onHeal(amount: number): void {
    const p = this.game?.player;
    if (!p || amount <= 0) return;
    this.paint('p:heal', p.position.x, p.position.y + HEAL_HEAD, p.position.z, amount, 'heal', false, HEAL_HEAD);
  }

  // -------------------------------------------------------------- paint

  /** The one place a damage/heal number becomes a floater. Pops are per-kind, the '+' is heal-only,
   *  the tilt is deterministic (a lean, never a per-hit random strobe), and the counter only moves
   *  when a node was actually drawn on-screen. `head` > 0 marks a hero-anchored number (taken/heal)
   *  so the renderer keeps it on screen; mob damage passes 0 and disappears with the mob. */
  private paint(key: string, x: number, y: number, z: number, val: number, kind: FloaterKind, pop: boolean, head = 0): void {
    const rounded = Math.max(1, Math.round(val));
    const text = kind === 'heal' ? `+${rounded}` : `${rounded}`;
    let tilt = 0;
    if (kind === 'overkill') tilt = -6;
    else if (kind === 'crit') tilt = 4;
    else if (kind === 'taken') tilt = 3;
    const ok = RT.floaters?.spawn(text, { x, y, z }, kind, {
      key,
      size: sizeFor(rounded, kind),
      color: kind === 'player' ? '#f4ecd6' : undefined,
      tilt,
      pop,
      slow: kind === 'heal',
      dy: stackDy(kind),
      anchorHead: head,
    }) ?? false;
    if (ok && this.db) {
      this.db.popups++;
      // Counts what was PAINTED gold, so it stays 0 under `?text=off` and matches the `.floater.crit`
      // DOM class exactly: a crit that also overkilled paints as 'overkill' and counts as one, not here.
      if (kind === 'crit') this.db.crits++;
    }
  }

  // -------------------------------------------------------------- accumulators

  private ensure(key: string, x: number, y: number, z: number): Acc {
    let free: Acc | null = null;
    for (const a of this.acc) {
      if (a.active) { if (a.key === key) { a.x = x; a.y = y; a.z = z; return a; } }
      else if (!free) free = a;
    }
    const a = free ?? this.acc[0]; // never exhausted in practice; drop the oldest if it is
    a.active = true; a.key = key; a.x = x; a.y = y; a.z = z; a.val = 0; a.gate = 0; a.hasNew = false;
    return a;
  }
}

/** Size the number to its magnitude so a 4 and a 40 are visually distinct, then add per-kind
 *  weight: overkill is the biggest, crit next, damage-taken deliberately a touch smaller. */
function sizeFor(v: number, kind: FloaterKind): number {
  const base = v < 10 ? 15 : v < 100 ? 18 : v < 1000 ? 21 : 24;
  if (kind === 'overkill') return base + 8;
  if (kind === 'crit') return base + 4;
  if (kind === 'taken') return base - 3;
  return base;
}

/** Screen-space lift so different kinds on one target stack vertically instead of overlapping. */
function stackDy(kind: FloaterKind): number {
  if (kind === 'overkill') return -34;
  if (kind === 'crit') return -17;
  return 0;
}

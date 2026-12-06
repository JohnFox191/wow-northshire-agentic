import type { Game, System } from '../state/types';
import { RT, el, byId, project, newScreenPos, type ScreenPos } from '../ui/Runtime';

interface Slot { node: HTMLElement; life: number; sx: number; sy: number; used: boolean; key: string }

const POOL = 40;
/**
 * LIFE is in SIM seconds (the dt this gets is the dt-clamped sim clock from System.update —
 * what the player experiences). The swing cadence it must stay under is 2.0 SIM seconds.
 * The old CSS rise was a 1.35 s WALL-clock animation; on a dt-clamped host those two clocks
 * diverge (~1.2–3× on load), the number finished its rise in wall time while the slot stayed
 * alive in sim time, and every hit on a target spawned ANOTHER overlapping number. One clock
 * now, sim, driving everything below.
 */
const LIFE = 1.35;      // SIM seconds a floater lives (rise + fade complete exactly at expiry)
const RISE_FROM = 6;    // px, sim-driven travel (was the float-up keyframe's endpoints)
const RISE_TO = -46;    // px
const FADE_IN = 0.18;   // fraction of SIM life faded in (was the keyframe's 18% of wall time)
const POP = 0.18;       // SIM seconds of crit scale punch (was a 0.18 s WALL-clock crit-pop)
const KEY_CELL = 3;     // metres; target-identity proxy until callers pass an explicit key

/**
 * FloatingText — 40 pooled DOM nodes, keyed by target+kind.
 *
 * Slot identity: a floater's key is `${key ?? kind + '@' + quantized world cell}`; the next
 * damage event with the same key REUSES the live slot (text replaced, rise restarts) instead
 * of round-robining onto a slot still on screen. Hits on one target therefore draw ONE
 * rising number per kind, which is what makes combat text readable under burst damage.
 *
 * Clock discipline: every number here is SIM time. The rise/fade/punch are computed in
 * update() from sim life, so a floater can no longer outlive (or die inside) its own
 * animation — the animation IS its sim lifetime. There is deliberately no CSS animation on
 * .floater (see vfx.css); only left/top are written once per spawn (layout) and
 * transform/opacity per frame (compositor-only, no layout).
 */
export class FloatingText implements System {
  name = 'floaters';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private slots: Slot[] = [];
  private pos: ScreenPos = newScreenPos();

  init(game: Game): void {
    this.game = game;
    RT.floaters = this;
    const host = byId('floaters');
    if (!host) return;
    for (let i = 0; i < POOL; i++) {
      const node = el('div', 'floater', host);
      node.style.display = 'none';
      this.slots.push({ node, life: 0, sx: 0, sy: 0, used: false, key: '' });
    }
  }

  /**
   * @param key optional target identity (e.g. a mob id). Without it the target is derived from
   *   a KEY_CELL-metre world cell, which keeps one moving target on one slot and splits
   *   genuinely different ones. kind is always part of the key (a crit never erases a hit).
   */
  spawn(text: string, worldPos: { x: number; y: number; z: number }, kind: 'player' | 'crit' | 'taken' | 'xp' | 'miss', key?: string): void {
    if (!this.game || RT.uiHidden) return;
    const game = this.game;
    project(game, worldPos.x, worldPos.y, worldPos.z, this.pos);
    if (!this.pos.onScreen) return;

    const k = `${key ?? `${kind}@${Math.round(worldPos.x / KEY_CELL)},${Math.round(worldPos.z / KEY_CELL)}`}`;
    // reuse the live slot for this target+kind: replace text, restart the rise
    let slot: Slot | null = null;
    for (const s of this.slots) if (s.used && s.key === k) { slot = s; break; }
    if (!slot) {
      for (const s of this.slots) if (!s.used) { slot = s; break; }
    }
    if (!slot) {
      // pool saturated: steal the slot closest to expiry, never a fresher one
      for (const s of this.slots) if (!slot || s.life < slot.life) slot = s;
    }
    if (!slot) return; // POOL === 0 only; with POOL >= 1 one of the scans above always resolves

    // jitter so adjacent numbers stay readable
    const jx = (Math.random() - 0.5) * 26;
    const jy = (Math.random() - 0.5) * 12;
    slot.node.className = `floater ${kind}`;
    slot.node.textContent = text;
    slot.key = k;
    slot.sx = this.pos.x + jx;
    slot.sy = this.pos.y + jy;
    slot.life = LIFE;
    slot.used = true;
    slot.node.style.display = 'block';
    slot.node.style.left = `${slot.sx}px`;
    slot.node.style.top = `${slot.sy}px`;
    this.render(slot, LIFE);
  }

  update(dt: number, _now: number): void {
    for (const s of this.slots) {
      if (!s.used) continue;
      s.life -= dt; // SIM seconds
      if (s.life <= 0) {
        s.used = false;
        s.key = '';
        s.node.style.display = 'none';
      } else {
        this.render(s, s.life);
      }
    }
  }

  /** Sim life remaining -> compositor-only properties. p: 0 (spawn) → 1 (expiry), SIM clock. */
  private render(s: Slot, life: number): void {
    const p = 1 - life / LIFE;
    const eased = 1 - (1 - p) * (1 - p); // ease-out like the old keyframe curve
    const y = RISE_FROM + (RISE_TO - RISE_FROM) * eased;
    const opacity = p < FADE_IN ? p / FADE_IN : 1 - (p - FADE_IN) / (1 - FADE_IN);
    let transform = `translate(-50%, -50%) translateY(${y.toFixed(1)}px)`;
    if (s.node.classList.contains('crit')) {
      const age = LIFE - life; // SIM seconds since this crit spawned
      if (age < POP) transform += ` scale(${(1 + 0.65 * (1 - age / POP)).toFixed(3)})`;
    }
    s.node.style.transform = transform;
    s.node.style.opacity = opacity.toFixed(3);
  }
}

import type { Game, System } from '../state/types';
import { RT, el, byId, project, newScreenPos, type ScreenPos } from '../ui/Runtime';
import { FEEL } from '../feel/contract';

/** Every value a combat number can be drawn as. `overkill` and `heal` are new to the
 *  combat-feel lane; `player`/`crit`/`taken`/`xp`/`miss` are the frozen names Enemy.ts and the
 *  VFX skin (vfx.css) already know. Widening here stays assignable to the frozen `FloatersView`
 *  (a function that accepts MORE kinds is assignable to one that requires FEWER). */
export type FloaterKind = 'player' | 'crit' | 'overkill' | 'taken' | 'heal' | 'xp' | 'miss';

export interface SpawnOpts {
  /** target identity (a mob id, or 'p' for the player); always namespaced with the kind */
  key?: string;
  /** CSS font-size in px the text layer already scaled to the number's magnitude */
  size?: number;
  /** inline colour override (only the cream `player` number needs one — vfx.css loads after
   *  ui.css, so a stylesheet colour for `.floater.player` would lose the cascade) */
  color?: string;
  /** degrees of screen tilt for the crit/overkill/taken punch (0 = upright) */
  tilt?: number;
  /** brief scale pop on spawn (crit + overkill) */
  pop?: boolean;
  /** slower, shorter rise (heal) */
  slow?: boolean;
  /** screen-space px to lift the anchor so kinds stack vertically instead of overwriting */
  dy?: number;
  /** Anchor to the LIVE hero head (this many metres above the feet) and keep the number inside the
   *  frame. Used by `taken`/`heal`: a number a warrior can't see is not feedback. When the head
   *  projects off-screen the point clamps to the frame edge; behind the camera it falls back to a
   *  point near the crosshair. Omit (0) for a world point (a mob head, a corpse) → drop if off-screen,
   *  which is correct for damage on a mob you genuinely cannot see. */
  anchorHead?: number;
}

/** Where a live slot reads its screen position from. */
const ANCHOR_SCREEN = 0; // fixed projected screen point (a mob's head, a corpse): drop if off-screen
const ANCHOR_HEAD = 1; // hero-anchored taken/heal: re-projected to the live head, clamped into frame
const FRAME_INSET = 56; // px margin kept clear of the frame edge when a number is clamped
const CENTER_DY = 64; // px above centre for the behind-the-camera crosshair fallback

interface Slot {
  node: HTMLElement;
  life: number;
  life0: number;   // this slot's full sim lifetime (heal lives longer)
  sx: number;
  sy: number;
  used: boolean;
  key: string;
  riseTo: number;  // px of travel for THIS slot (heal drifts less)
  pop: boolean;
  tilt: number;
  anchor: number;  // ANCHOR_SCREEN (fixed) | ANCHOR_HEAD (re-project the live hero head, clamped)
  head: number;    // metres above the hero's feet an ANCHOR_HEAD slot projects (2.1 / 2.3)
  jx: number;      // stable per-slot jitter (captured at spawn) so a followed number never strobes
  jy: number;
}

const POOL = 40;
/**
 * LIFE is in SIM seconds (the dt this gets is the dt-clamped sim clock from System.update —
 * what the player experiences). The swing cadence it must stay under is 2.0 SIM seconds.
 * The old CSS rise was a 1.35 s WALL-clock animation; on a dt-clamped host those two clocks
 * diverge (~1.2–3× on load), the number finished its rise in wall time while the slot stayed
 * alive in sim time, and every hit on a target spawned ANOTHER overlapping number. One clock
 * now, sim, driving everything below.
 */
const LIFE = 1.35;       // SIM seconds a normal floater lives (rise + fade complete at expiry)
const LIFE_SLOW = 1.95;  // SIM seconds a heal lives (green drifts slower, reads as positive)
const RISE_FROM = 6;     // px, sim-driven travel start
const RISE_TO = -46;     // px, normal rise
const RISE_TO_SLOW = -30;// px, heal rise (gentler — a healing number shouldn't fly)
const FADE_IN = 0.18;    // fraction of SIM life faded in
const POP = 0.2;         // SIM seconds of crit/overkill scale punch
const KEY_CELL = 3;      // metres; target-identity proxy when no explicit key is passed

/**
 * FloatingText — 40 pooled DOM nodes, keyed by target+kind. This is the DOM ENGINE the combat
 * text layer (src/ui/combatText.ts) drives; Enemy.ts still calls spawn() directly for the `+XP`
 * over a corpse.
 *
 * Slot identity: a floater's key is `${key ?? kind@worldCell}:${kind}`. The kind is ALWAYS part of
 * the key now, so a crit, a normal hit and an overkill on the SAME mob each get their own slot
 * and stack vertically instead of erasing one another. The next event with the same key REUSES
 * the live slot (the text layer decides whether that means "replace and restart" or "grow the
 * same rising number") instead of round-robining onto a slot still on screen — one rising number
 * per kind per target, which is what keeps combat text readable under burst + DoT damage.
 *
 * Idle nodes carry class `f-slot` (NOT `.floater`), so `#floaters .floater` counts only LIVE
 * numbers: the pool is a truthful "is anything on screen right now" probe that returns to 0
 * shortly after the last hit, instead of always reading 40.
 *
 * Clock discipline: every number here is SIM time. The rise/fade/punch are computed in update()
 * from sim life, so a floater can never outlive (or die inside) its own animation. Only
 * left/top/className/font-size are written at spawn (one layout pass); transform/opacity are the
 * only per-frame writes (compositor-only, no layout). There is deliberately no CSS animation on
 * .floater.
 */
export class FloatingText implements System {
  name = 'floaters';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private slots: Slot[] = [];
  private pos: ScreenPos = newScreenPos();
  /** `?text=off` disables the whole text layer at init: no pool, so no number is ever drawn —
   *  including the XP one (Enemy's RT.floaters call can't find a slot). One honest build. */
  private enabled = true;

  init(game: Game): void {
    this.game = game;
    RT.floaters = this;
    this.enabled = FEEL.text !== 'off';
    const host = byId('floaters');
    if (!host || !this.enabled) return;
    for (let i = 0; i < POOL; i++) {
      const node = el('div', 'f-slot', host);
      node.style.display = 'none';
      this.slots.push({ node, life: 0, life0: LIFE, sx: 0, sy: 0, used: false, key: '', riseTo: RISE_TO, pop: false, tilt: 0, anchor: ANCHOR_SCREEN, head: 0, jx: 0, jy: 0 });
    }
  }

  /**
   * @param kind which combat number this is (drives colour/size class + rise behaviour)
   * @param opts optional target key + pre-scaled size/tilt/pop from the text layer
   * @returns true when a node was actually drawn (on-screen + a slot resolved), false otherwise —
   *   so the caller's counter reflects numbers the player really saw, never a rejected spawn.
   */
  spawn(text: string, worldPos: { x: number; y: number; z: number }, kind: FloaterKind, opts?: SpawnOpts): boolean {
    if (!this.game || !this.enabled || RT.uiHidden || this.slots.length === 0) return false;
    const game = this.game;
    const head = opts?.anchorHead ?? 0;

    if (head <= 0) {
      // A world point (a mob's head, a corpse): if it projects outside the frame there is genuinely
      // nothing there to annotate, so drop it — a number floating at the screen edge over empty
      // forest would be worse than none. This is the path mob damage and XP take.
      project(game, worldPos.x, worldPos.y, worldPos.z, this.pos);
      if (!this.pos.onScreen) return false;
    }

    const cell = `${Math.round(worldPos.x / KEY_CELL)},${Math.round(worldPos.z / KEY_CELL)}`;
    // kind is ALWAYS part of the key: crit/player/overkill on one mob never share a slot.
    const k = `${opts?.key ?? `${kind}@${cell}`}:${kind}`;

    // reuse the live slot for this target+kind
    let slot: Slot | null = null;
    for (const s of this.slots) if (s.used && s.key === k) { slot = s; break; }
    // else take a free one
    if (!slot) for (const s of this.slots) if (!s.used) { slot = s; break; }
    // else steal the slot closest to expiry, never a fresher one
    if (!slot) for (const s of this.slots) if (!slot || s.life < slot.life) slot = s;
    if (!slot) return false; // POOL === 0 only; guarded by the slots.length check above

    const slow = !!opts?.slow;
    // jitter so adjacent numbers stay readable, plus the text layer's vertical stack offset
    const jx = (Math.random() - 0.5) * 26;
    const jy = (Math.random() - 0.5) * 12 + (opts?.dy ?? 0);

    slot.node.className = `floater ${kind}`;
    slot.node.textContent = text;
    // Only the text layer scales sizes (per magnitude). Without an explicit size — e.g. Enemy's
    // plain `spawn(text, pos, 'xp')` — leave the stylesheet (vfx.css) in charge of the font-size.
    if (opts?.size) slot.node.style.fontSize = `${opts.size}px`;
    else slot.node.style.removeProperty('fontSize');
    if (opts?.color) slot.node.style.color = opts.color;
    else slot.node.style.removeProperty('color');
    slot.key = k;
    slot.anchor = head > 0 ? ANCHOR_HEAD : ANCHOR_SCREEN;
    slot.head = head;
    slot.jx = jx;
    slot.jy = jy;
    slot.life0 = slow ? LIFE_SLOW : LIFE;
    slot.life = slot.life0;
    slot.riseTo = slow ? RISE_TO_SLOW : RISE_TO;
    slot.pop = !!opts?.pop;
    slot.tilt = opts?.tilt ?? 0;
    slot.used = true;
    slot.node.style.display = 'block';
    // A world point bakes its projected position once (it never moves); a hero-anchored number is
    // positioned by anchorToScreen() from the live hero, which also seeds its first frame.
    if (head > 0) this.anchorToScreen(slot);
    else { slot.sx = this.pos.x + jx; slot.sy = this.pos.y + jy; }
    slot.node.style.left = `${slot.sx}px`;
    slot.node.style.top = `${slot.sy}px`;
    this.render(slot);
    return true;
  }

  /**
   * Resolve where a slot sits in CSS pixels for this frame.
   *  · ANCHOR_SCREEN — the point captured at spawn (a mob head / corpse); fixed, never moves.
   *  · ANCHOR_HEAD — the live hero head. When it is in frame the number sits on it like main's; when
   *    the hero is out of frame it clamps to the nearest visible edge (so a bite in a corner still
   *    prints a red number), and behind the camera it parks just above the crosshair. A number a
   *    player cannot see is not feedback — this is the fix.
   */
  private anchorToScreen(s: Slot): void {
    if (s.anchor !== ANCHOR_HEAD) return; // ANCHOR_SCREEN: sx/sy already set
    const pl = this.game?.player;
    if (!pl) return;
    project(this.game, pl.position.x, pl.position.y + s.head, pl.position.z, this.pos);
    const w = window.innerWidth, h = window.innerHeight;
    if (this.pos.onScreen) {
      s.sx = this.pos.x + s.jx;
      s.sy = this.pos.y + s.jy;
    } else if (this.pos.depth < 1) {
      // in front of the camera but off to a side/above: clamp into the visible frame
      s.sx = Math.min(Math.max(this.pos.x, FRAME_INSET), w - FRAME_INSET);
      s.sy = Math.min(Math.max(this.pos.y, FRAME_INSET), h - FRAME_INSET);
    } else {
      // behind the camera: the projection is meaningless, so pin it near the crosshair
      s.sx = w * 0.5 + s.jx;
      s.sy = h * 0.5 - CENTER_DY + s.jy;
    }
  }

  update(dt: number, _now: number): void {
    for (const s of this.slots) {
      if (!s.used) continue;
      s.life -= dt; // SIM seconds
      if (s.life <= 0) {
        s.used = false;
        s.key = '';
        s.node.className = 'f-slot';
        s.node.style.display = 'none';
      } else {
        // Hero-anchored numbers (taken/heal) re-project to the live hero each frame so they ride the
        // head when it is in frame and hug the nearest edge when it is not. This is the ONLY slot kind
        // that touches left/top after spawn, and only when the point actually moved (>0.5 px) — the
        // mob-damage / crit / XP hot path stays purely transform/opacity.
        if (s.anchor === ANCHOR_HEAD) {
          const px = s.sx, py = s.sy;
          this.anchorToScreen(s);
          if (Math.abs(s.sx - px) > 0.5 || Math.abs(s.sy - py) > 0.5) {
            s.node.style.left = `${s.sx}px`;
            s.node.style.top = `${s.sy}px`;
          }
        }
        this.render(s);
      }
    }
  }

  /** Sim life remaining -> compositor-only properties. p: 0 (spawn) → 1 (expiry), SIM clock. */
  private render(s: Slot): void {
    const p = 1 - s.life / s.life0;
    const eased = 1 - (1 - p) * (1 - p); // ease-out like the original keyframe curve
    const y = RISE_FROM + (s.riseTo - RISE_FROM) * eased;
    const opacity = p < FADE_IN ? p / FADE_IN : 1 - (p - FADE_IN) / (1 - FADE_IN);
    let transform = `translate(-50%, -50%) translateY(${y.toFixed(1)}px)`;
    if (s.tilt) transform += ` rotate(${s.tilt.toFixed(1)}deg)`;
    if (s.pop) {
      const age = s.life0 - s.life; // SIM seconds since spawn
      if (age < POP) transform += ` scale(${(1 + 0.7 * (1 - age / POP)).toFixed(3)})`;
    }
    s.node.style.transform = transform;
    s.node.style.opacity = opacity.toFixed(3);
  }
}

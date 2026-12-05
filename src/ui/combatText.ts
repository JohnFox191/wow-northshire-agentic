/**
 * CombatText — LANE CHILD `combat-feedback-numbers` owns this file (and src/combat/FloatingText.ts,
 * the pooled DOM renderer it drives).
 *
 * Skeleton mounts, does nothing, is boot-safe. Replace the body; keep the shape FeelHost drives.
 *
 * Rules the child must keep:
 *  · this layer is the ONLY writer of floating text now — src/combat/Enemy.ts and
 *    src/combat/Combat.ts no longer call RT.floaters directly, they emit `combat.hit`,
 *    `combat.playerHit`, `mob.died`, `gear.equipped`;
 *  · pool discipline: DOM nodes are created once in init() and reused — no per-hit allocation, and
 *    never more than the pool;
 *  · audio belongs to the audio lane: emit `sfx` names on the existing bus, play nothing yourself;
 *  · append any new CSS to the END of src/ui.css (a one-hunk edit is what keeps the ui lane
 *    mergeable), and keep the existing `.floater` classes working.
 */
import type { Game } from '../state/types';
import type { FeelDebug } from '../feel/FeelHost';

export class CombatText {
  readonly name = 'text';
  private db: FeelDebug | null = null;

  attachDebug(d: FeelDebug): void { this.db = d; }

  init(_game: Game): void {
    void this.db;
  }

  update(_dt: number, _now: number): void {}
}

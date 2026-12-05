/**
 * CombatJuice — LANE CHILD `combat-vfx-juice` owns this file and everything under src/vfx/juice/.
 *
 * The skeleton is the lane orchestrator's: it mounts, allocates nothing and draws nothing, so the
 * lane is buildable and boot-safe before the child's first merge. Replace the body, keep the
 * `name` / `attachDebug` / `init` / `update` shape — src/feel/FeelHost.ts drives it.
 *
 * Rules the child must keep (docs/QA_ROUND3_FEEDBACK.md + lane brief):
 *  · read `game.bus`, never emit anything except `fx.punch` / `fx.hitstop` (src/feel/contract.ts);
 *  · never write `game.camera.position` or `game.player.position` — the camera lane owns both;
 *  · allocation-free `update()`, pooled geometry, and honour `game.quality.lowFx`.
 */
import type { Game } from '../../state/types';
import type { FeelDebug } from '../../feel/FeelHost';

export class CombatJuice {
  readonly name = 'juice';
  private db: FeelDebug | null = null;

  attachDebug(d: FeelDebug): void { this.db = d; }

  init(_game: Game): void {
    void this.db;
  }

  update(_dt: number, _now: number): void {}
}

/**
 * GearVisuals — the combat-feel lane's wearable-gear layer, and the player's progression made
 * visible: right-click a bag cell, the hero's silhouette changes THIS second, the swing number moves,
 * and the upgrade is announced. (docs/QA_ROUND3_FEEDBACK.md P1 §4: "player reads as a stiff box".)
 *
 * Four modules, one mount point, because FeelHost drives exactly one object per layer:
 *   · `Wearer`       — meshes on the hero's sockets (src/feel/rigSockets.ts), ≤ 5 draw calls total;
 *   · `GearSystem`   — the equip model, the bag moves, and the `swingDamage`/`onPlayerHit` wrappers;
 *   · `TargetAssist` — Tab that walks a pack, and a hero who squares up to what he picked;
 *   · `Regen`        — the out-of-combat meal (Sated ticks + the warm shimmer).
 *
 * `?gear=off` is the honest A/B seam FEEL already parses: init returns BEFORE any listener, any
 * wrapper, or any mesh exists, so the before shot and the after shot come out of one artifact — the
 * same bundle, the same pose, one query string apart. `attachDebug` still runs, so `__feel.equips`
 * exists in both arms and reads 0 on the disabled one.
 */
import type { Game } from '../state/types';
import { FEEL } from '../feel/contract';
import { RT } from '../ui/Runtime';
import type { FeelDebug } from '../feel/FeelHost';
import { Wearer } from './Wearer';
import { GearSystem } from './GearSystem';
import { TargetAssist } from './TargetAssist';
import { Regen } from './Regen';

/** How translucent the gear goes with a dead hero (the body itself fades to nothing). */
const DEATH_ALPHA = 0.3;

export class GearVisuals {
  readonly name = 'gear';
  private db: FeelDebug | null = null;
  private wearer: Wearer | null = null;
  private system: GearSystem | null = null;
  private assist: TargetAssist | null = null;
  private regen: Regen | null = null;
  private dead = false;

  attachDebug(d: FeelDebug): void { this.db = d; }

  init(game: Game): void {
    this.system = null;
    if (FEEL.gear === 'off') return;                 // the whole layer, at init, from one flag

    const wearer = new Wearer(game);
    this.wearer = wearer;
    const system = new GearSystem(game, wearer, this.db);
    system.init();
    const assist = new TargetAssist(game);
    assist.init();
    const regen = new Regen(game);
    regen.init();
    system.regen = regen;                            // __gear.eat() → the meal, through one seam
    this.system = system;
    this.assist = assist;
    this.regen = regen;
  }

  update(dt: number, _now: number): void {
    this.system?.update(dt);
    this.assist?.update(dt);
    this.regen?.update(dt);
    // `player.died`/`player.alive` are contract rows with no emit site, so the corpse check is a
    // poll of one boolean and the material is touched only on the flip.
    const dead = !!RT.combat?.playerDead;
    if (dead !== this.dead) {
      this.dead = dead;
      this.wearer?.setAlpha(dead ? DEATH_ALPHA : 1);
    }
  }

  dispose(): void {
    this.system?.dispose();
    this.regen?.dispose();
    this.system = null;
    this.assist = null;
    this.regen = null;
    this.wearer = null;
  }
}

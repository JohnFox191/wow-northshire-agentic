/**
 * CombatText — the lane layer that owns floating combat text.
 *
 * THIS VERSION IS THE PORT (lane orchestrator, merge gate from the qa-review head @ dc9f439):
 * main drew numbers from four direct `RT.floaters.spawn` call sites — mob damage (Enemy.damage),
 * the `+N XP` death floater (Enemy.kill), damage taken (Combat.onPlayerHit) and the bandage heal
 * (Combat.healing_aid). This file reproduces all four from the bus instead, with the same text,
 * the same anchors and the same kinds, so the lane's output is >= main's before the lane's own
 * variety work lands on top. The four call sites are gone from Enemy/Combat; this is the only
 * writer of floating text now, which is the property that makes crit/overkill/heal styling a
 * one-file change instead of a hunt through four systems.
 *
 * The layer child (`combat-feedback-numbers`) owns this file and src/combat/FloatingText.ts and
 * extends from here — variety, sizing, layout — without re-adding any spawn site elsewhere.
 *
 * Clock discipline belongs to FloatingText (sim seconds, keyed slots, compositor-only writes);
 * this file only decides WHAT gets printed, WHERE and in WHAT kind. `?text=off` prints nothing,
 * which is how the lane's before/after evidence comes out of one build.
 */
import type { Game, System } from '../state/types';
import type { FeelDebug } from '../feel/FeelHost';
import { FEEL } from '../feel/contract';
import { anchorY, type Mob } from '../entities/Enemy';

export class CombatText implements System {
  readonly name = 'text';
  private game: Game | null = null;
  private db: FeelDebug | null = null;
  private unsubs: Array<() => void> = [];
  private on = FEEL.text !== 'off';

  /** mob.died and xp.gained are separate events that always arrive back to back; the XP number
   *  belongs over the corpse, so the death is remembered for one short window. */
  private lastDeath = { id: '', x: 0, y: 0, z: 0, wolf: false, t: -10 };

  attachDebug(d: FeelDebug): void { this.db = d; }

  init(game: Game): void {
    this.game = game;
    if (!this.on) return;                        // evidence seam: the pre-lane look, same artifact
    const b = game.bus;
    this.unsubs.push(
      b.on('combat.hit', (p) => {
        const t = p.target;
        if (!t) return;
        this.spawn(String(Math.round(p.amount)), t.pos.x, t.pos.y + anchorY(t as Mob), t.pos.z,
          p.crit ? 'crit' : 'player');
      }),
      b.on('combat.playerHit', (p) => {
        const pl = game.player;
        if (!pl) return;
        this.spawn(String(Math.round(p.amount)), pl.position.x, pl.position.y + 2.1, pl.position.z, 'taken');
      }),
      b.on('player.healed', (p) => {
        const pl = game.player;
        if (!pl) return;
        // main printed the bandage as a gold '+30'; this prints the amount actually absorbed.
        this.spawn(`+${Math.round(p.amount)}`, pl.position.x, pl.position.y + 2.3, pl.position.z, 'xp');
      }),
      b.on('mob.died', (p) => {
        this.lastDeath.id = p.npcId;
        this.lastDeath.x = p.pos.x; this.lastDeath.y = p.pos.y; this.lastDeath.z = p.pos.z;
        this.lastDeath.wolf = p.kind.includes('wolf');
        this.lastDeath.t = game.time;
      }),
      b.on('xp.gained', (p) => {
        if (p.amount <= 0) return;
        const fresh = game.time - this.lastDeath.t < 0.5;
        if (fresh) {
          const base = this.lastDeath.wolf ? 0.9 : 1.6;
          this.spawn(`+${Math.round(p.amount)} XP`, this.lastDeath.x, this.lastDeath.y + base + 0.4, this.lastDeath.z, 'xp');
        } else {
          const pl = game.player;
          if (pl) this.spawn(`+${Math.round(p.amount)} XP`, pl.position.x, pl.position.y + 2.4, pl.position.z, 'xp');
        }
      }),
    );
  }

  /** The pool is a registered system and can be absent for a frame at boot; every path is optional. */
  private spawn(text: string, x: number, y: number, z: number, kind: 'player' | 'crit' | 'taken' | 'xp'): void {
    const g = this.game;
    if (!g || !this.on) return;
    g.floaters?.spawn(text, { x, y, z }, kind);
    if (this.db) this.db.popups++;
  }

  update(_dt: number, _now: number): void {}

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }
}

/**
 * TargetAssist — Tab that walks a pack instead of ping-ponging, and a hero who turns to face what
 * he just selected. Wraps `CombatSystem.cycleTarget` / `setTarget` ON THE INSTANCE; it never edits
 * Combat, never raycasts the world, and never writes the camera.
 *
 * THE PING-PONG: `EnemiesView.candidates()` re-sorts by DISTANCE every call, and in a melee pack
 * distances trade places on every frame — so "next target" can be the mob you were just on, and Tab
 * feels broken in exactly the fight where targeting matters. The fix is an ORDER this file owns:
 * candidates come back cone-filtered and distance-sorted (the view cone bias is the enemy lane's and
 * stays), then they are re-ordered by where they sat in LAST cycle's ring, with newcomers appended
 * by distance. The ring is therefore stable across frames, so Tab advances one mob at a time and
 * wraps around the pack. The first pick (nothing selected) is still simply the nearest thing in view.
 *
 * THE TURN: Classic's warrior squares up to what he is fighting. The ease runs only while the player
 * is NOT steering (moving means WASD owns `yaw`, or the assist would fight the strafe), covers the
 * shorter way round, and lands in FACE_ASSIST_S seconds — long enough to read as a turn, short
 * enough that it never feels like input lag.
 */
import type { Game } from '../state/types';
import type { Mob } from '../entities/Enemy';
import { RT } from '../ui/Runtime';

/** seconds for the hero to square up to a freshly selected target */
const FACE_ASSIST_S = 0.15;
/** matches Combat's own Tab range, so the two selectors agree on who is even pickable */
const CYCLE_RANGE = 30;

export class TargetAssist {
  private game: Game;
  /** stable cycle ring: mob ids in the order Tab walks them */
  private ring: string[] = [];
  private ease = { active: false, from: 0, delta: 0, t: 0 };
  private cycles = 0;

  constructor(game: Game) { this.game = game; }

  init(): void {
    const combat = RT.combat;
    if (!combat) return;
    const holder = combat as unknown as Record<string, unknown>;

    const cur = holder.cycleTarget as { __gearWrap?: boolean } | undefined;
    if (!cur?.__gearWrap) {
      const fallback = combat.cycleTarget.bind(combat);
      const wrapped = (): void => { this.cycles++; if (!this.cycleStable()) fallback(); };
      (wrapped as unknown as { __gearWrap: boolean }).__gearWrap = true;
      combat.cycleTarget = wrapped;
    }

    const set = holder.setTarget as { __gearWrap?: boolean } | undefined;
    if (!set?.__gearWrap) {
      const orig = combat.setTarget.bind(combat);
      const wrapped = (mob: Mob | null): void => {
        orig(mob);
        if (mob) this.beginFace(mob);
      };
      (wrapped as unknown as { __gearWrap: boolean }).__gearWrap = true;
      combat.setTarget = wrapped;
    }
  }

  /** How many Tab presses this layer has served (playtest assertion). */
  get cyclesSeen(): number { return this.cycles; }

  update(dt: number): void {
    if (!this.ease.active) return;
    const p = this.game.player;
    // WASD steering owns yaw while it lasts — the assist yields instead of fighting it
    if (!p || p.moving || p.animState === 'dead') { this.ease.active = false; return; }
    this.ease.t += dt;
    const k = Math.min(1, this.ease.t / FACE_ASSIST_S);
    const eased = 1 - (1 - k) * (1 - k);                  // ease-out so the turn settles instead of snapping
    p.yaw = this.ease.from + this.ease.delta * eased;
    if (k >= 1) this.ease.active = false;
  }

  // ------------------------------------------------------------ selection order

  /** True when this layer made the choice; false = fall through to Combat's own path. */
  private cycleStable(): boolean {
    const p = this.game.player;
    const enemies = RT.enemy;
    const combat = RT.combat;
    if (!p || !enemies || !combat) return false;
    const cands = enemies.candidates(p.position.x, p.position.z, this.camYaw(), CYCLE_RANGE);
    if (!cands.length) return false;                      // empty world: let Combat clear the target

    const px = p.position.x, pz = p.position.z;
    const ring = this.ring;
    const sorted = cands.slice().sort((a, b) => {
      const ia = ring.indexOf(a.id), ib = ring.indexOf(b.id);
      if (ia < 0 && ib < 0) return near2(a, px, pz) - near2(b, px, pz);   // both new: nearest first
      if (ia < 0) return 1;                               // a newcomer walks in last
      if (ib < 0) return -1;
      return ia - ib;                                     // both known: last cycle's ring decides
    });
    this.ring = sorted.map((m) => m.id);

    const current = combat.target;
    const idx = current ? this.ring.indexOf(current.id) : -1;
    const next = idx < 0 ? sorted[0] : sorted[(idx + 1) % sorted.length];
    if (next && next !== current) { combat.setTarget(next); return true; }
    return false;
  }

  private camYaw(): number {
    const p = this.game.player, c = this.game.camera;
    if (!p || !c) return 0;
    return Math.atan2(p.position.x - c.position.x, p.position.z - c.position.z);
  }

  // ------------------------------------------------------------ the turn

  private beginFace(mob: Mob): void {
    const p = this.game.player;
    if (!p || p.animState === 'dead') return;
    const want = Math.atan2(mob.pos.x - p.position.x, mob.pos.z - p.position.z);
    const delta = shortest(p.yaw, want);
    if (Math.abs(delta) < 0.02) return;                   // already squared up: nothing to animate
    this.ease.from = p.yaw;
    this.ease.delta = delta;
    this.ease.t = 0;
    this.ease.active = true;
  }
}

/** signed shortest angle from `from` to `to`, radians — allocation-free. */
function shortest(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function near2(m: Mob, x: number, z: number): number {
  const dx = m.pos.x - x, dz = m.pos.z - z;
  return dx * dx + dz * dz;
}

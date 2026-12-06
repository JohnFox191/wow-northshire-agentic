/**
 * TrainingDummy — ATTACKABLE training dummies for the Abbey hall-of-arms yard (family
 * `abbey-yard`, lane world-landmarks-forma). Implements the CONTRACT'S "Training-dummy
 * combat seam" (docs/LANDMARKS_FORMA_CONTRACT.md §"Training-dummy combat seam") exactly.
 *
 * HOW IT WORKS (all code stays in this file — nothing edits Enemy/main):
 *  1. Load `training_dummy.glb` via ModelLibrary.place(merge) and wrap it as a Rig
 *     ({ kind:'human', root: obj as Group, body: <first Mesh>, height: 2.0 }).
 *  2. Build a full Mob record. `stats.kind` is 'humanoid' (floater/nameplate height), but
 *     `def.kind` is 'defias_thug' — DELIBERATE: QuestSystem bumps `kill:<def.kind>` on every
 *     death, and NO quest counts `kill:defias_thug` (the Defias quest counts the
 *     red_burlap_bandana LOOT counter). So dummy kills advance no quest. hp 42, dmg [0,0],
 *     swingTime 999 (never swings), xp 0, speeds 0, aggro 0, assistRadius 0, leash 999,
 *     aggression 'defensive', copper [0,0], drops []. Never give it xp or drops.
 *  3. `registerPickable(root, 'mob', id)` then `RT.enemy!.mobs.push(mob)` — click/Tab
 *     targeting and auto-attack all read from there. CombatSystem swings deal damage via
 *     EnemySystem.damage(), which already spawns the white combat floater and emits
 *     `combat.hit` — that event is the wobble driver.
 *  4. Wobble: one tiny System registered AFTER EnemySystem (so its update runs last and its
 *     `root.rotation.z` wins the frame) decay-oscillates rotation.z about 0 for each live
 *     dummy. On `combat.hit` for a dummy we add an impulse. We SKIP entirely while the dummy
 *     is dead so the EnemySystem death collapse plays untouched.
 *  5. Death/respawn are the shipped EnemySystem behaviours: at 0 hp the collapse animates,
 *     the corpse persists CORPSE_SECONDS (25 s) then vanishes, and it respawns after
 *     max(12, def.respawn) = 12 s.
 *
 * Known accepted warts (do not chase): a `+0 XP` floater on death, a possible minimap dot,
 * and a silent `mob.aggro` fire. None of those advance XP, quests, or the death of a player
 * (dmg [0,0]).
 */
import * as THREE from 'three';
import type { Game, System, SpawnDef } from '../../state/types';
import type { Mob } from '../../entities/Enemy';
import type { MobStats } from '../../data/spawns';
import { ModelLibrary } from '../../models/ModelLibrary';
import { RT, registerPickable } from '../../ui/Runtime';
import type { Rig } from '../../entities/builders/geo';

const DUMMY_URL = '/models/landmarks/abbey-yard/training_dummy.glb';

/**
 * Hall-of-arms yard: the east courtyard, immediately south of the east transept
 * (the great hall) and Llane's porch. All three sit on the abbey terrace (ctx.y = 1.45),
 * south of the transept solid band (z > 1.8) and east of the nave (x > 8.5), so they are
 * open ground — never inside a building. Front faces the plaza (-X, rotY -PI/2).
 */
const DUMMY_SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [13, 5, -1.5708],
  [14.5, 7, -1.5708],
  [13.5, 9, -1.5708],
];

interface Wobble { mob: Mob; root: THREE.Object3D; imp: number; t: number }
const wobbles: Wobble[] = [];
let installed = false;

/** The dummy's bestiary stats — a training target: it takes hits, never fights back, never rewards. */
function dummyStats(): MobStats {
  return {
    name: 'Training Dummy', level: 1, hp: 42, dmg: [0, 0], swingTime: 999, xp: 0,
    wanderSpeed: 0, chaseSpeed: 0, fleeSpeed: 0, aggro: 0, assistRadius: 0, leash: 999,
    aggression: 'defensive', copper: [0, 0], drops: [], kind: 'humanoid',
  };
}

/**
 * A tiny System registered during buildAbbeyYard (AFTER game.start(), so its init runs
 * immediately and it is appended AFTER EnemySystem → its update runs last every frame).
 * It decay-oscillates each live dummy's root.rotation.z about 0. EnemySystem's own update
 * zeroes rotation.z for a non-moving mob earlier in the same frame; we win because we run
 * after it (the contract's stated seam). While a dummy is dead we touch nothing, so the
 * EnemySystem collapse animation shows.
 */
class WobbleSystem implements System {
  name = 'training-dummy-wobble';
  update(dt: number): void {
    for (const w of wobbles) {
      if (!w.mob.alive) continue;
      w.imp *= Math.pow(0.14, dt);              // quick exponential decay of the hit impulse
      w.t += dt;
      const amp = Math.min(0.46, w.imp);
      if (amp < 0.0015) { w.root.rotation.z = 0; continue; }
      w.root.rotation.z = Math.sin(w.t * 24) * amp;   // stiff spring-ish wobble, settling to 0
    }
  }
}

function makeMob(obj: THREE.Object3D, id: string, x: number, z: number): Mob {
  let body: THREE.Mesh | null = null;
  obj.traverse((o) => { if (!body && (o as THREE.Mesh).isMesh) body = o as THREE.Mesh; });
  const rig: Rig = { kind: 'human', root: obj as THREE.Group, body: body as unknown as THREE.Mesh, height: 2.0 };
  const stats = dummyStats();
  // defias_thug on purpose: QuestSystem counts kills by def.kind, and no quest counts this one.
  const def: SpawnDef = { kind: 'defias_thug', count: 1, center: { x, z }, radius: 0, respawn: 12 };
  const mob: Mob = {
    id, kind: 'defias_thug', name: stats.name, level: stats.level,
    hp: stats.hp, maxHp: stats.hp, pos: obj.position.clone(), object3d: obj,
    alive: true, targetable: true,
    tell: 0, tellArmed: false,
    stats, rig, def,
    home: obj.position.clone(),
    state: 'idle', stateT: 0, speed: 0, swingT: stats.swingTime,
    attackAnim: 0, aggroed: false, stunT: 0, fearT: 0,
    dotDmg: 0, dotT: 0, dotLeft: 0,
    deathT: 0, corpseT: 0, respawnT: 0, safeT: 0,
    phase: 0,
    wander: obj.position.clone(),
    drops: [], copper: 0, looted: false, vanished: false,
    candleLight: null, hitFlash: 0,
  };
  return mob;
}

/**
 * Spawn the training dummies. MUST be called after game.start() (World + EnemySystem exist;
 * RT.enemy is set in EnemySystem.init during start()). Safe to call once; the wobble System
 * and the combat.hit listener are installed exactly once regardless of how many dummies load.
 */
export function spawnTrainingDummies(game: Game): void {
  const world = game.world;
  if (!world || !RT.enemy) return;

  if (!installed) {
    installed = true;
    game.registerSystem(new WobbleSystem());
    game.bus.on('combat.hit', (p) => {
      const id = p.target ? (p.target as Mob).id : null;
      if (!id) return;
      const w = wobbles.find((x) => x.mob.id === id);
      if (w) { w.imp += 0.24 + Math.min(0.5, p.amount / 60); w.t = 0; }
    });
  }

  DUMMY_SPOTS.forEach(([x, z, rotY], i) => {
    const y = world.ctx.y(x, z);              // terrace top (1.45) — honours the built surface
    void ModelLibrary.place(DUMMY_URL, new THREE.Vector3(x, y, z), rotY, 1, undefined, { merge: true })
      .then((obj) => {
        if (!obj || !RT.enemy) return;        // a missing .glb simply means no dummy
        const id = `training_dummy_abbey_${i + 1}`;
        obj.name = 'Training Dummy';
        game.scene.add(obj);
        const mob = makeMob(obj, id, x, z);
        registerPickable(obj, 'mob', id);
        RT.enemy.mobs.push(mob);
        wobbles.push({ mob, root: obj, imp: 0, t: 0 });
      });
  });
}

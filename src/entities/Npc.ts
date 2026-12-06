import * as THREE from 'three';
import type { Game, NpcDef, NpcHandle, System, Vec2 } from '../state/types';
import { NPCS, NPC_PATROLS, NPC_PETS, NPC_PROPS } from '../data/npcs';
import { buildHuman, humanStyle } from './builders/Human';
import { equipHuman, gearForNpc } from './CharacterGear';
import { buildWolf, type WolfRig } from './builders/Wolf';
import { buildProp } from './builders/Props';
import { animateRig, type Rig } from './builders/geo';
import { PLAYER_NAME, RT, dist2D, registerPickable, tmpl } from '../ui/Runtime';

/** Ambient chatter: how close the recruit must be to overhear, and how long a mutter may be. */
const CHATTER_RANGE = 14;
const CHATTER_MAX_LEN = 120;

interface NpcRuntime extends NpcHandle {
  rig: Rig;
  def: NpcDef;
  baseYaw: number;
  patrol: Vec2[] | null;
  legIdx: number;
  legT: number;
  phase: number;
  gestureIn: number;
  gestureT: number;
  lying: boolean;
  home: THREE.Vector3;
  /** index of the last gossip line this NPC said out loud (so it never repeats back-to-back) */
  lastGossip: number;
}

interface PetRuntime {
  id: string; name: string; rig: WolfRig; pos: THREE.Vector3; home: THREE.Vector3;
  phase: number; wanderT: number; target: THREE.Vector3;
}

/**
 * NpcSystem — spawns the lore §4 roster as interactable low-poly humanoids.
 *  · models from the shared builders, per-NPC colour styling
 *  · idle breathing, occasional gesture (wave/preach), guard patrol loops, wounded lying down
 *  · left-click pick → bus `interact.npc` (Dialogue reacts); NPC turns to face you while open
 *  · exposes npcs[] / byId() for markers, minimap, tooltips and the playtest debug API
 */
export class NpcSystem implements System {
  name = 'npcs';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  npcs: NpcRuntime[] = [];
  pets: PetRuntime[] = [];
  private scene = new THREE.Group();
  private propGroup = new THREE.Group();
  /** Ambient chatter clock + the last voice, so two neighbours never answer each other. */
  private chatterT = 6;
  private lastSpeaker = -1;

  init(game: Game): void {
    this.game = game;
    RT.npc = this;
    game.scene.add(this.scene);
    game.scene.add(this.propGroup);

    let seed = 0;
    for (const def of NPCS) {
      this.spawnNpc(def, seed++);
    }
    for (const pet of NPC_PETS) this.spawnPet(pet.id, pet.name, pet.pos, pet.facing);
    for (const p of NPC_PROPS) this.spawnProp(p);
  }

  private ground(x: number, z: number): number {
    return this.game.world ? this.game.world.heightAt(x, z) : 0;
  }

  private spawnNpc(def: NpcDef, seed: number): void {
    const style = humanStyle(def.model ?? 'human_m', seed);
    if (def.role === 'traveler') style.scale = 0.84;          // Falkhaan is a dwarf
    if (def.role === 'marshal' || def.role === 'trainer_war') style.scale = 1.04;
    if (def.role === 'guard') style.scale = 1.02;
    const rig = buildHuman(style);
    // Forma silhouette gear (QA round 3 #4): the marshal's mail pauldrons, the deputy's crested
    // helm and spear, the Defias bandana-and-hood. Additive and fail-open — see CharacterGear.
    equipHuman(rig, gearForNpc(def));
    const lying = def.role === 'wounded';
    rig.root.position.set(def.pos.x, this.ground(def.pos.x, def.pos.z), def.pos.z);
    const yaw = def.facing ?? 0;
    rig.root.rotation.y = yaw;
    if (lying) {
      rig.root.rotation.x = -1.42;
      rig.root.position.y += 0.05;
    }
    this.scene.add(rig.root);
    registerPickable(rig.root, 'npc', def.id);

    this.npcs.push({
      id: def.id, def, rig,
      pos: rig.root.position.clone(),
      object3d: rig.root,
      baseYaw: yaw,
      patrol: NPC_PATROLS[def.id] ?? null,
      legIdx: 0, legT: 0,
      phase: (seed * 1.7) % 6.28,
      gestureIn: 4 + (seed % 7) * 1.4,
      gestureT: 0,
      lying,
      home: rig.root.position.clone(),
      lastGossip: -1,
    });
  }

  private spawnPet(id: string, name: string, pos: Vec2, facing: number): void {
    const rig = buildWolf('pet');
    rig.root.position.set(pos.x, this.ground(pos.x, pos.z), pos.z);
    rig.root.rotation.y = facing;
    this.scene.add(rig.root);
    this.pets.push({
      id, name, rig,
      pos: rig.root.position.clone(),
      home: rig.root.position.clone(),
      phase: Math.random() * 6.28,
      wanderT: 2 + Math.random() * 6,
      target: rig.root.position.clone(),
    });
  }

  private spawnProp(p: { kind: 'wagon' | 'pelt_rack' | 'bench' | 'headstone' | 'picket'; pos: Vec2; facing?: number }): void {
    const m = buildProp(p.kind);
    m.position.set(p.pos.x, this.ground(p.pos.x, p.pos.z), p.pos.z);
    if (p.facing !== undefined) m.rotation.y = p.facing;
    this.propGroup.add(m);
  }

  update(dt: number, now: number): void {
    const player = this.game.player;
    if (!player) return;
    const px = player.position.x, pz = player.position.z;

    for (const n of this.npcs) {
      const root = n.rig.root;
      let speed = 0;

      if (n.patrol && n.patrol.length > 1) {
        // waypoint lerp patrol at militia pace
        const wp = n.patrol[(n.legIdx + 1) % n.patrol.length];
        const dx = wp.x - root.position.x, dz = wp.z - root.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.4) {
          n.legIdx = (n.legIdx + 1) % n.patrol.length;
          n.legT = 0;
        } else {
          const sp = 1.9;
          const step = Math.min(sp * dt, d);
          const nx = root.position.x + (dx / d) * step;
          const nz = root.position.z + (dz / d) * step;
          if (!this.game.world || this.game.world.isWalkable(nx, nz)) {
            root.position.x = nx; root.position.z = nz;
            speed = sp;
          }
          const want = Math.atan2(dx, dz);
          root.rotation.y = approachAngle(root.rotation.y, want, dt * 2.4);
        }
        root.position.y = this.ground(root.position.x, root.position.z) + (n.lying ? 0.05 : 0);
        n.pos.copy(root.position);
      } else if (RT.openNpcId === n.id) {
        // in conversation: face the recruit
        const want = Math.atan2(px - root.position.x, pz - root.position.z);
        root.rotation.y = approachAngle(root.rotation.y, want, dt * 4);
      }

      // occasional gesture (wave / preach / scratch head), Classic NPC idle spice
      if (n.gestureT > 0) {
        n.gestureT -= dt;
      } else {
        n.gestureIn -= dt;
        if (n.gestureIn <= 0 && !n.lying && RT.openNpcId !== n.id) {
          n.gestureT = 1.1 + Math.random() * 0.7;
          n.gestureIn = 9 + Math.random() * 12;
        }
      }
      const gest = n.gestureT > 0 ? Math.sin((1 - Math.max(0, n.gestureT) / 1.6) * Math.PI) : 0;

      if (n.lying) {
        // wounded: shallow breathing only
        const b = 1 + Math.sin(now * 1.3 + n.phase) * 0.012;
        n.rig.body.scale.set(1, b, 1);
        continue;
      }
      animateRig(n.rig, now, speed, n.phase, { gesture: gest });
    }

    // hunter pets: idle + tiny wander
    for (const p of this.pets) {
      p.wanderT -= dt;
      if (p.wanderT <= 0) {
        p.wanderT = 4 + Math.random() * 8;
        const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 2.5;
        p.target.set(p.home.x + Math.cos(a) * r, 0, p.home.z + Math.sin(a) * r);
      }
      const dx = p.target.x - p.rig.root.position.x, dz = p.target.z - p.rig.root.position.z;
      const d = Math.hypot(dx, dz);
      let sp = 0;
      if (d > 0.3) {
        const step = Math.min(1.4 * dt, d);
        p.rig.root.position.x += (dx / d) * step;
        p.rig.root.position.z += (dz / d) * step;
        p.rig.root.rotation.y = approachAngle(p.rig.root.rotation.y, Math.atan2(dx, dz), dt * 3);
        sp = 1.4;
      }
      p.rig.root.position.y = this.ground(p.rig.root.position.x, p.rig.root.position.z);
      animateRig(p.rig, now, sp, p.phase);
    }

    this.updateChatter(dt, px, pz);
  }

  /**
   * LIGHT NPC LIFE — Classic's Valley is never silent. Every so often one nearby resident mutters
   * a line it already owns (`NpcDef.gossip`, lore §4) into the `say` channel. Three rules, all of
   * them the reason previous attempts read as noise rather than as life:
   *   · only within CHATTER_RANGE of the recruit — nobody shouts across the Valley;
   *   · ONE voice per 7–13 s, and never the same neighbour twice running;
   *   · never while a dialogue window is open or the player is typing in chat — an NPC talks over
   *     the world, never over the person talking to it.
   * The mutter is the line's first sentence when the full quote is long, so Willem's paragraph
   * stays in his dialogue window instead of scrolling past as a shout.
   */
  private updateChatter(dt: number, px: number, pz: number): void {
    this.chatterT -= dt;
    if (this.chatterT > 0) return;
    if (RT.openNpcId !== null || RT.textFocus) { this.chatterT = 1.5; return; }   // not over a conversation

    const near: number[] = [];
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (!n.def.gossip?.length) continue;
      if (dist2D(px, pz, n.pos.x, n.pos.z) > CHATTER_RANGE) continue;
      near.push(i);
    }
    if (!near.length) { this.chatterT = 1; return; }        // re-check soon, the player may be walking in

    let pick = near[(Math.random() * near.length) | 0];
    if (pick === this.lastSpeaker && near.length > 1) pick = near[(near.indexOf(pick) + 1) % near.length];
    const n = this.npcs[pick];
    const lines = n.def.gossip!;
    let li = (Math.random() * lines.length) | 0;
    if (li === n.lastGossip && lines.length > 1) li = (li + 1) % lines.length;
    n.lastGossip = li;

    const text = tmpl(chatterLine(lines[li]), PLAYER_NAME, 'Warrior', 'Human');
    this.game.bus.emit('chat', { channel: 'say', text: `${n.def.name} says: \u201c${text}\u201d` });
    if (!n.lying) n.gestureT = Math.max(n.gestureT, 0.8);   // a hand goes up with the words
    this.lastSpeaker = pick;
    this.chatterT = 7 + Math.random() * 6;
  }

  // ---------------------------------------------------------------- queries

  byId(id: string): NpcHandle | undefined { return this.npcs.find((n) => n.id === id); }

  /** nearest NPC to a point, within radius (used by the E/F interact key). */
  /** nearest NPC to a point, within radius (fallback for callers without a facing). */
  nearest(x: number, z: number, radius = 4.5): NpcRuntime | null {
    let best: NpcRuntime | null = null, bd = radius;
    for (const n of this.npcs) {
      const d = dist2D(x, z, n.pos.x, n.pos.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /**
   * Which NPC the interact key (E/F) should act on. Pure "nearest" is wrong in this
   * valley: Stormwind Infantry patrol right past Deputy Willem's gate post, so a
   * recruit walking up the road to answer the call had the quest swallowed by a guard
   * who happened to be one metre nearer. Classic's Interact resolves to the unit you
   * are FACING (and a quest-bearing NPC wins ties), so score by view direction first,
   * then a small bonus for having a quest to offer or turn in, then distance.
   */
  interactTarget(x: number, z: number, facing: number, radius = 4.5): NpcRuntime | null {
    const fx = Math.sin(facing), fz = Math.cos(facing);
    let best: NpcRuntime | null = null, bestScore = Infinity;
    for (const n of this.npcs) {
      const dx = n.pos.x - x, dz = n.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius) continue;
      const dot = d > 0.01 ? (dx / d) * fx + (dz / d) * fz : 1;
      const facingCost = dot > 0.55 ? 0 : dot > 0 ? 2.5 : 8;      // ahead / on the flank / behind
      const quest = RT.quests?.markerList().some((m) => m.npcId === n.id) ? 1.2 : 0;
      const score = facingCost + d - quest;
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best;
  }

  /** Talk to / interact with an NPC: emits `interact.npc`; Dialogue + QuestSystem respond. */
  interact(npcId: string): void {
    const n = this.npcs.find((x) => x.id === npcId);
    if (!n) return;
    RT.openNpcId = npcId;
    this.game.bus.emit('interact.npc', { npcId });
  }

  /** Green "Talk to" wording for the cursor tooltip (all in-valley NPCs are friendly). */
  static tooltipFor(def: NpcDef): { line: string; cls: string } {
    return { line: `Talk to ${def.name}`, cls: 'interact' };
  }
}

/** Shortest-arc angle step, allocation-free. */
export function approachAngle(current: number, target: number, maxStep: number): number {  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= maxStep) return target;
  return current + Math.sign(d) * maxStep;
}

/**
 * A mutter, not a lecture: ambient chatter uses the whole gossip line when it is short enough to
 * be said in one breath, otherwise its first sentence. Lore §4's verbatim quotes are long by
 * design (they are dialogue-window text); quoting them in full every nine seconds is the defect.
 */
export function chatterLine(line: string): string {
  if (line.length <= CHATTER_MAX_LEN) return line;
  const head = line.slice(0, CHATTER_MAX_LEN);
  let stop = -1;
  for (const mark of ['. ', '? ', '! ']) stop = Math.max(stop, head.lastIndexOf(mark));
  if (stop <= 0) return `${head.trim()}\u2026`;
  return head.slice(0, stop + 1).trim();
}

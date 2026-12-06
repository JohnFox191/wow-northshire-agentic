import * as THREE from 'three';
import type { Game, MobHandle, MobKind, System } from '../state/types';
import type { Mob } from '../entities/Enemy';
import * as xpMod from '../data/xpCurve';
import { LANDMARKS } from '../data/layout';
import { RT, clamp, dist2D, installDebugApi, readPick } from '../ui/Runtime';
import { HITSTOP_SCALE, HITSTOP_SECONDS } from '../feel/contract';
import { LOOT_REACH } from './Loot';

export interface AbilityDef {
  key: string;          // hotkey label
  code: string;         // KeyboardEvent.code
  id: string;
  name: string;
  icon: string;
  rage: number;
  cd: number;
  desc: string;
  maxCharges?: number;
}

/**
 * Plan §4 hotbar, bottom row left→right. Warrior of the Northshire militia.
 *
 * B14 (docs/GAMEPLAY_AUDIT.md §1): this array's order *is* the number-row binding — `useAbility`
 * keys are scanned from it and `Hud.ts` labels slot n positionally — so when row 1 was the
 * auto-attack toggle, the most natural keypress in a fight switched the player's own damage OFF
 * (auto-attack ships ON), and the toggle's 1 s cooldown swallowed the corrective re-press.
 * Measured: 3 swings in 62 s, target frozen at 30/65 hp. Charge now leads the bar the way a
 * Classic warrior's does and the toggle is parked on 6. Six rows are kept because the HUD and
 * tools/gameplay_smoke.cjs:241 both assert a six-slot bar; the ui lane may later move the toggle
 * to the general bar (QA_HOOK_REQUESTS H-1/H-2), which frees slot 6.
 */
export const ABILITIES: AbilityDef[] = [
  { key: '1', code: 'Digit1', id: 'charge', name: 'Charge', icon: 'charge', rage: 20, cd: 10, desc: 'Leap to an enemy up to 18 yards away and stun it for 1.5 sec. Requires 20 Rage.' },
  { key: '2', code: 'Digit2', id: 'heroic_strike', name: 'Heroic Strike', icon: 'heroic', rage: 10, cd: 0.8, desc: 'Next melee attack causes an additional 6 damage.' },
  { key: '3', code: 'Digit3', id: 'intimidating_shout', name: 'Intimidating Shout', icon: 'shout', rage: 30, cd: 30, desc: 'Cry out, frightening all enemies within 8 yards for 3 sec.' },
  { key: '4', code: 'Digit4', id: 'rend', name: 'Rend', icon: 'rend', rage: 8, cd: 6, desc: 'Wound the target, causing 3 damage every 1 sec for 5 sec.' },
  { key: '5', code: 'Digit5', id: 'healing_aid', name: 'Bandage', icon: 'aid', rage: 0, cd: 12, desc: 'Bandage your wounds for 30 health. Two uses before you must resupply.', maxCharges: 2 },
  { key: '6', code: 'Digit6', id: 'auto_attack', name: 'Auto-Attack', icon: 'autoattack', rage: 0, cd: 0, desc: 'Toggle auto-attack on your current target.' },
];

/**
 * H-10. The ONE place bandage capacity is read: the ability table row itself.
 *
 * Before this, `2` was written in two places (the field initialiser and release()) and nowhere else, so the
 * only resupply in the game was dying — while the shipped copy of the ability promises "Two uses before you
 * must resupply". Measured on the shipped path with no debug XP (docs/GAMEPLAY_AUDIT.md §11i): the Level-1
 * approach to Kobold Camp Cleanup takes 174-285 damage against 100 + 2x36 = 172 effective HP, and 5 of 5 runs
 * died before Level 2; the camp itself, entered with full charges, is survivable 3 of 3 with zero deaths and
 * 3 of 3 turn-ins. So the fiction and the economy disagreed, and the approach was the lethal half.
 */
export function bandageCapacity(): number {
  const d = ABILITIES.find((a) => a.id === 'healing_aid');
  return d?.maxCharges ?? 1;
}

export interface AbilityState {
  def: AbilityDef;
  cdRemaining: number;
  cdTotal: number;
  charges: number;
  usable: boolean;
  reason: string;      // why it is greyed out
  active: boolean;     // toggles on (auto-attack) / buff pending (heroic)
}

/**
 * xpCurve.ts is orchestrator-owned and has been mid-rename (XP_TO_NEXT/XP_CURVE,
 * MAX_LEVEL/MAX_PLAYER_LEVEL, xpForLevel()). Read whatever shape exists so this track
 * never blocks on a data-module rename; fall back to the Classic L1-6 curve.
 */
const xpModAny = xpMod as unknown as Record<string, unknown>;
const XP_TABLE: number[] = (xpModAny.XP_TO_NEXT as number[] | undefined)
  ?? (xpModAny.XP_CURVE as number[] | undefined)
  ?? [400, 750, 1100, 1400, 1950, 2650];
const MAX_LEVEL: number = (xpModAny.MAX_LEVEL as number | undefined)
  ?? (xpModAny.MAX_PLAYER_LEVEL as number | undefined) ?? 6;
function xpForLevel(level: number): number {
  const fn = xpModAny.xpForLevel;
  if (typeof fn === 'function') return (fn as (l: number) => number)(level);
  return XP_TABLE[level - 1] ?? Infinity;
}

const TMP = new THREE.Vector3();
const HP_PER_LEVEL = 22;
const SWING_TIME = 2.0;
const GCD = 1.5;
const AUTO_RANGE = 5;
const RAGE_MAX = 100;
/**
 * B38 pick volumes. A corpse is a flat, thin, merged mesh, so the old 0.85 m sphere centred 0.35 m
 * above the ground was smaller than the silhouette the player was aiming at, and the hero's own
 * 0.65 m torso sphere outranked it from directly behind. Corpses now get a body-size volume, the
 * hero is only consulted when nothing else answered, and the corpse's own reach limit is the loot
 * range, so a click can never resolve to a corpse the hero cannot actually reach and stay silent.
 */
const CORPSE_PICK_R = 1.15;
const SELF_PICK_R2 = 0.42;
/** how far away a corpse can still be *seen* by a click, so an unreachable one can say so (m) */
const FAR_CORPSE_SEE = 24;
/** click and `E` share the exact same reach, straight from the loot system (B38) */
const E_LOOT_RANGE = LOOT_REACH;
const LOOT_RANGE = LOOT_REACH;

/** combat-feel lane: reach in METRES of each cast's visual (0 = single target, no ground burst).
 *  A visual radius only — it changes no gameplay range, which stays in the numbers above. */
const ABILITY_FX_RADIUS: Record<string, number> = { intimidating_shout: 8, charge: 3 };

/** scratch for the 'ability.cast' payload (borrowed for the frame, contract note P2-2). */
const CAST_POS = new THREE.Vector3();

/**
 * CombatSystem — Classic cadence melee: targeting (Tab / click / right-click-attack),
 * 2 s auto-attacks with crits, rage economy, six abilities on a shared 1.5 s GCD,
 * player damage + death/release, XP curve and level-ups.
 */
export class CombatSystem implements System {
  name = 'combat';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  playerHp = 100; playerHpMax = 100;
  playerRage = 0; rageMax = RAGE_MAX;
  level = 1; xp = 0;
  target: Mob | null = null;
  playerDead = false;
  autoAttack = true;
  heroicReady = false;
  healingCharges = bandageCapacity();   // H-10: read from the table, not a second copy of the number
  stats = { kills: 0, damageDealt: 0, damageTaken: 0, crits: 0 };

  /**
   * lore-quests-npcs TRADE SEAMS (additive, default-off — the shipped behaviour is unchanged until
   * src/ui/VendorTrainer.ts writes to them). Two are the seams the vendor window needs because the
   * frozen CombatView has no heal and the loot lane owns the bag: `heal()`/`wellFed()` for eating a
   * Hard Bread, and `abilityRankBonus` for the ranks Llane Beshere sells (each entry is a FLAT
   * bonus on one ability, `?? 0` at every read site, so an untrained player reads rank 1 exactly
   * as before).
   */
  abilityRankBonus: Record<string, number> = {};
  private wellFedRate = 0;
  private wellFedT = 0;

  private cds: Record<string, number> = {};
  private cdsMax: Record<string, number> = {};
  private gcd = 0;
  private swingT = 0;
  private rageDecayT = 0;
  private combatT = 0;
  private inCombat = false;
  private deathPos = new THREE.Vector3();
  private charge = { active: false, t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), mob: null as Mob | null };
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private hoverT = 0;
  private uiT = 0;

  init(game: Game): void {
    this.game = game;
    RT.combat = this;
    installDebugApi(game);
    for (const a of ABILITIES) { this.cds[a.id] = 0; this.cdsMax[a.id] = a.cd; }

    game.bus.on('combat.playerHit', (p) => this.onPlayerHit(p.amount));
    // H-10: returning to a hub to hand in work resupplies the Bandage — the hub loop the copy promises
    // (kill -> return -> turn in -> resupply -> next quest). The event already exists; nothing is emitted
    // here, on purpose (see refillBandages).
    game.bus.on('quest.turnedIn', () => this.refillBandages());
    game.bus.on('mob.died', () => {
      const t = this.target;
      if (t && !t.alive) this.clearTarget();
    });

    const cv = game.renderer.domElement;
    cv.addEventListener('mousedown', this.onDown);
    window.addEventListener('mousemove', this.onMove);
    cv.addEventListener('click', this.onLeftClick);
    cv.addEventListener('auxclick', this.onRightClick);
  }

  update(dt: number, now: number): void {
    const game = this.game;
    const player = game.player;
    if (!player) return;

    // --- timers ---
    this.gcd = Math.max(0, this.gcd - dt);
    for (const a of ABILITIES) this.cds[a.id] = Math.max(0, this.cds[a.id] - dt);
    if (this.combatT > 0) {
      this.combatT -= dt;
      if (this.combatT <= 0 && !this.playerDead) this.setCombat(false);
    }

    if (this.playerDead) {
      // frozen: the corpse does not walk anywhere (3A's PlayerAvatar ignores nothing)
      player.position.copy(this.deathPos);
      player.object3d.position.copy(this.deathPos);
      this.consumeInputIgnoringMovement();
      return;
    }

    // Classic "Well Fed" (lore-quests-npcs trade seam): food/drink trickles health for its duration
    // whether or not the player is in combat, which is why eating in a fight is still worth a GCD.
    if (this.wellFedT > 0) {
      this.wellFedT -= dt;
      if (this.playerHp < this.playerHpMax) {
        this.playerHp = Math.min(this.playerHpMax, this.playerHp + this.wellFedRate * dt);
        this.emitHealth();
      }
      if (this.wellFedT <= 0) this.wellFedRate = 0;
    }

    // out-of-combat regen + rage decay (Classic: HP ×4 after 5 s, rage bleeds away)
    if (!this.inCombat) {
      if (this.playerHp < this.playerHpMax) {
        this.playerHp = Math.min(this.playerHpMax, this.playerHp + (this.playerHpMax * 0.02 + 1.2) * dt);
        this.emitHealth();
      }
      this.rageDecayT += dt;
      if (this.rageDecayT >= 5 && this.playerRage > 0) {
        this.rageDecayT = 0;
        this.setRage(this.playerRage - 20);
      }
    } else {
      this.rageDecayT = 0;
    }

    this.handleKeys();
    this.handleClicks();
    this.updateCharge(dt);
    this.updateFollow(dt);
    this.updateAutoAttack(dt);
    this.hoverT -= dt;
    if (this.hoverT <= 0) { this.hoverT = 0.125; this.hoverPick(); }

    this.uiT -= dt;
    if (this.uiT <= 0) {
      this.uiT = 0.1;
      this.emitHealth();
      game.bus.emit('rage.changed', { rage: Math.round(this.playerRage), max: this.rageMax });
    }
    void now;
  }

  // ---------------------------------------------------------------- input

  private consumeInputIgnoringMovement(): void {
    // drain our queue so queued clicks don't fire after release
    this.ownClicks.length = 0;
    this.game.input.consumeClicks();
  }

  /**
   * Our own canvas click queue. Input.consumeClicks() is a single-shot array and the
   * player controller (3A) also drains it for click-to-move, so targeting listens to the
   * canvas directly instead of stealing someone else's events.
   */
  private ownClicks: { button: 0 | 2; x: number; y: number }[] = [];
  /** B38: a press is judged by how far the pointer TRAVELLED while held, never by displacement. */
  private downInfo = new Map<number, { x: number; y: number; travel: number }>();
  private onDown = (e: MouseEvent): void => {
    this.downInfo.set(e.button, { x: e.clientX, y: e.clientY, travel: 0 });
  };
  private onMove = (e: MouseEvent): void => {
    for (const d of this.downInfo.values()) {
      d.travel += Math.hypot(e.clientX - d.x, e.clientY - d.y);
      d.x = e.clientX; d.y = e.clientY;
    }
  };

  /**
   * A right-button DRAG *is* the camera orbit (PlayerAvatar reads the same mouse motion),
   * so it must not also register as right-click-attack: otherwise every orbit in the kobold
   * camp selects — and with auto-attack on, chases — whatever the swing passed over, and
   * the recruit never gets to finish a fight. Only a press-and-release that stayed put is
   * a click.
   *
   * B38 (docs/QA_ROUND3_FEEDBACK.md §1, measured in playtests/round3/fix-loot-quests-mine/): the
   * old test ALSO dropped any press held longer than 900 ms, and measured DISPLACEMENT rather than
   * travel — so a hand that drifted out and back counted as a drag. Both are gone: only accumulated
   * travel decides, the left button gets a looser bound because it cannot orbit the camera at all,
   * and a click whose press is missing is allowed rather than silently eaten.
   */
  private isCleanClick(e: MouseEvent): boolean {
    const d = this.downInfo.get(e.button);
    this.downInfo.delete(e.button);
    if (!d) return true;                                  // synthetic click with no press: allow
    return d.travel <= (e.button === 2 ? 12 : 24);
  }

  private onLeftClick = (e: MouseEvent): void => {
    if (e.button === 0 && this.isCleanClick(e)) this.ownClicks.push({ button: 0, x: e.clientX, y: e.clientY });
  };
  private onRightClick = (e: MouseEvent): void => {
    if (e.button === 2 && this.isCleanClick(e)) this.ownClicks.push({ button: 2, x: e.clientX, y: e.clientY });
  };

  private handleKeys(): void {
    const inp = this.game.input;
    if (RT.phase !== 'play') return;
    if (inp.pressed('Tab', 'combat')) { this.cycleTarget(); return; }
    for (const a of ABILITIES) {
      if (inp.pressed(a.code, 'combat')) { this.useAbility(a.id); break; }
    }
    if (inp.pressed('KeyE', 'combat') || inp.pressed('KeyF', 'combat')) this.interactNearest();
  }

  /**
   * B38: the corpse the player last pointed at, so `E` behaves the way Classic does — click to
   * pick the corpse you want, press E to open it. Cleared as soon as it is out of reach, looted,
   * or gone. (A targeted corpse counts too: see interactNearest.)
   */
  private corpseFocus: Mob | null = null;

  private interactNearest(): void {
    const p = this.game.player;
    if (!p) return;
    const near = (m: Mob | null | undefined): m is Mob =>
      !!m && !m.alive && !m.vanished && dist2D(p.position.x, p.position.z, m.pos.x, m.pos.z) <= E_LOOT_RANGE;

    // 1. Classic interacts with WHAT YOU SELECTED first: a targeted (or last-clicked) corpse opens.
    if (near(this.target)) { RT.loot?.openLoot(this.target); return; }
    if (near(this.corpseFocus)) { RT.loot?.openLoot(this.corpseFocus); return; }
    this.corpseFocus = null;

    // 2. Milly's harvest crates keep first claim on E when no corpse is selected (they are the
    //    only way to satisfy that objective), then an unlooted corpse, then a spoken-for corpse.
    const crate = RT.loot?.nearestCrate(p.position.x, p.position.z, 3.4);
    const corpse = this.corpseNear(E_LOOT_RANGE, false) ?? this.corpseNear(E_LOOT_RANGE, true);
    if (crate && (!corpse || dist2D(p.position.x, p.position.z, crate.pos.x, crate.pos.z) <= dist2D(p.position.x, p.position.z, corpse.pos.x, corpse.pos.z))) {
      RT.loot?.harvestCrate(crate); return;
    }
    if (corpse) { RT.loot?.openLoot(corpse); return; }   // an empty one says so (Loot.openLoot)
    // facing-aware: answering a quest call must not be stolen by a guard on patrol
    const npc = RT.npc?.interactTarget(p.position.x, p.position.z, p.yaw, 4.5);
    if (npc) RT.npc?.interact(npc.id);
  }

  /**
   * Nearest present corpse within r. `RT.enemy.nearestCorpse` skips looted ones, which is right for
   * "is there anything to loot" but wrong for the key: a looted corpse still has to ANSWER, so this
   * looks at every present corpse and lets LootSystem decide what to say (B38, no silent E).
   */
  private corpseNear(r: number, includeLooted: boolean): Mob | null {
    const p = this.game.player;
    if (!p) return null;
    let best: Mob | null = null, bd = r;
    for (const m of RT.enemy?.mobs ?? []) {
      if (m.alive || m.vanished) continue;
      if (!includeLooted && m.looted) continue;
      const d = dist2D(p.position.x, p.position.z, m.pos.x, m.pos.z);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  private handleClicks(): void {
    const game = this.game;
    if (!this.ownClicks.length) return;
    const clicks = this.ownClicks;
    this.ownClicks = [];
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    for (const click of clicks) {
      if (RT.phase !== 'play' || this.playerDead) continue;
      const hit = this.pick((click.x / w) * 2 - 1, -((click.y / h) * 2 - 1));
      if (!hit) {
        if (click.button === 0) this.clearTarget();
        continue;
      }
      if (hit.type === 'self') {
        // Clicking your own body is the Bandage cast. useAbility() itself refuses out loud
        // ("No uses left"), so this branch can no longer be the silent one it used to be.
        this.useAbility('healing_aid');
        continue;
      }
      if (hit.type === 'npc') {
        RT.npc?.interact(hit.id);
      } else if (hit.type === 'mob') {
        const m = RT.enemy?.find(hit.id);
        if (!m) continue;
        if (click.button === 0) this.setTarget(m);
        else { this.setTarget(m); this.autoAttack = true; this.emitSfx('target_lock'); }
      } else if (hit.type === 'corpse') {
        // B38: every corpse click answers. Either the window opens, or the corpse says it is empty,
        // or the hero says he is too far away — never a click that evaporates.
        const m = RT.enemy?.find(hit.id);
        if (!m || m.alive || m.vanished) {
          game.bus.emit('chat', { channel: 'system', text: 'That corpse is gone.' });
          continue;
        }
        if (hit.dist > LOOT_RANGE) {
          game.bus.emit('chat', { channel: 'system', text: 'You are too far away.' });
          continue;
        }
        this.corpseFocus = m;
        this.game.bus.emit('interact.focus', { kind: 'corpse', id: m.id });
        RT.loot?.openLoot(m);
      } else if (hit.type === 'crate') {
        const c = RT.loot?.crateById(hit.id);
        if (c) {
          const p = game.player;
          if (p && dist2D(p.position.x, p.position.z, c.pos.x, c.pos.z) < 4.5) RT.loot?.harvestCrate(c);
          else game.bus.emit('chat', { channel: 'system', text: 'You are too far away.' });
        }
      }
    }
  }

  /**
   * The click router, B38 rewrite.
   *
   * The shipped version answered a click in this order: (1) the hero's own torso sphere, radius
   * ≈0.65 m, tested against the ray and returned the moment it touched — (2) the first pickable mesh
   * the ray actually hit — (3) only if NOTHING was hit, a forgiving body sphere. Step (1) is the bug:
   * the hero stands between his own camera and everything he is clicking at, so any click aimed at
   * the ground just past his feet — i.e. a corpse at loot range, seen from a third-person camera —
   * resolved to `self`. That cast a Bandage twice (the only self-cast) and then, with the charges
   * gone, returned `self` into a branch that did nothing at all. Measured on f181f65: 16/16 clicks on
   * a corpse 2.9 m away were silent, 2 of them while bandaging (corpse_clicks_before.json).
   *
   * So now: every candidate is collected with its depth, the nearest REAL object wins, and `self` is
   * the last resort it should always have been. Corpses also get a genuinely generous volume — they
   * are flat, their merged geometry is thin, and the old 0.85 m sphere centred 0.35 m off the ground
   * was smaller than the thing it was supposed to represent.
   */
  private pick(nx: number, ny: number): { type: 'npc' | 'mob' | 'corpse' | 'crate' | 'self'; id: string; dist: number } | null {
    const game = this.game;
    const p = game.player;
    this.ndc.set(nx, ny);
    this.ray.setFromCamera(this.ndc, game.camera);
    const ray = this.ray.ray;
    const hits = this.ray.intersectObjects(RT.pickables, true);
    const px = p?.position.x ?? 0, pz = p?.position.z ?? 0;

    type Cand = { type: 'npc' | 'mob' | 'corpse' | 'crate'; id: string; t: number; dist: number };
    const cand: Cand[] = [];
    /** accept a click that lands within r metres of the point (x, y+chest, z) */
    const near = (x: number, y: number, z: number, chest: number, r: number,
      type: Cand['type'], id: string, maxDist = 70): void => {
      TMP.set(x, y + chest, z);
      if (ray.distanceSqToPoint(TMP) > r * r) return;
      const t = ray.direction.dot(TMP.sub(ray.origin));
      if (t <= 0) return;
      const dist = Math.hypot(x - px, z - pz);
      if (dist > maxDist) return;
      cand.push({ type, id, t, dist });
    };

    // 1. geometry the ray genuinely hit — nearest wins, and it also sets how far a near-miss may reach
    let limit = 70;
    for (const h of hits) {
      const g = readPick(h.object);
      if (!g) continue;
      limit = h.distance;
      if (g.kind === 'mob') {
        const m = RT.enemy?.find(g.id);
        if (!m || m.vanished) break;
        cand.push({
          type: m.alive ? 'mob' : 'corpse', id: g.id, t: h.distance,
          dist: dist2D(m.pos.x, m.pos.z, px, pz),
        });
      } else if (g.kind === 'npc' || g.kind === 'crate') {
        const o = g.kind === 'npc' ? RT.npc?.byId(g.id) : RT.loot?.crateById(g.id);
        if (!o) break;
        cand.push({ type: g.kind, id: g.id, t: h.distance, dist: dist2D(o.pos.x, o.pos.z, px, pz) });
      }
      break;                                    // the nearest pickable mesh is what the player saw
    }

    // 2. forgiving body volumes, always offered (the old code only fell back to these on a clean miss)
    for (const m of RT.enemy?.mobs ?? []) {
      if (m.vanished) continue;
      if (m.alive) {
        near(m.pos.x, m.pos.y, m.pos.z, 0.85, m.kind.includes('kobold') ? 0.85 : 1.05, 'mob', m.id);
      } else {
        // a corpse lies flat: pick it as the VOLUME it occupies, not as a 0.35 m pebble. The reach
        // limit is applied below, not here, so a corpse the player aimed at but cannot yet reach
        // still answers ("You are too far away.") instead of leaving the click to the hero's own
        // torso sphere — which is what made those clicks look dead.
        near(m.pos.x, m.pos.y, m.pos.z, 0.45, CORPSE_PICK_R, 'corpse', m.id, FAR_CORPSE_SEE);
      }
    }
    for (const n of RT.npc?.npcs ?? []) near(n.pos.x, n.pos.y, n.pos.z, 1.1, 1.0, 'npc', n.id);
    for (const c of RT.loot?.crates ?? []) {
      if (c.taken) continue;
      near(c.pos.x, c.pos.y, c.pos.z, 0.5, 0.8, 'crate', c.id);
    }
    // Corpses beyond loot reach are not selectable, but they are not nothing either: keeping the
    // nearest one lets the click say "You are too far away." instead of bandaging the hero.
    const inReach = cand.filter((c) => c.type !== 'corpse' || c.dist <= LOOT_RANGE);
    const farCorpse = cand
      .filter((c) => c.type === 'corpse' && c.dist > LOOT_RANGE)
      .sort((a, b) => a.t - b.t)[0];

    if (inReach.length) {
      // keep a real mesh hit ahead of a near-miss on something further along the same ray
      const reached = inReach.filter((c) => c.t <= limit + 0.001);
      const pool = reached.length ? reached : inReach.slice().sort((a, b) => a.t - b.t).slice(0, 1);
      pool.sort((a, b) => a.t - b.t);
      const best = pool[0];
      // A live mob standing over a corpse is the nearer object and takes the click; that is Classic,
      // and the click is answered (it targets and swings), not swallowed.
      return { type: best.type, id: best.id, dist: best.dist };
    }
    if (farCorpse) return { type: 'corpse', id: farCorpse.id, dist: farCorpse.dist };

    // 3. nothing interactable: only now is the hero's own body a target (Bandage on self-click)
    if (p) {
      TMP.copy(p.position); TMP.y += 0.95;
      if (ray.distanceSqToPoint(TMP) < SELF_PICK_R2) {
        const t = ray.direction.dot(TMP.sub(ray.origin));
        if (t > 0) return { type: 'self', id: 'player', dist: 0 };
      }
    }
    return null;
  }

  private hoverPick(): void {
    const game = this.game;
    if (RT.phase !== 'play') { RT.hover = null; return; }
    // the cursor is over a HUD panel (bag pane, loot window, chat …) — no world tooltip
    const over = document.elementFromPoint(
      (game.input.mouseNDC.x * 0.5 + 0.5) * window.innerWidth,
      (-game.input.mouseNDC.y * 0.5 + 0.5) * window.innerHeight);
    if (over && over !== game.renderer.domElement) { RT.hover = null; return; }
    const h = this.pick(game.input.mouseNDC.x, game.input.mouseNDC.y);
    RT.hover = h && h.type !== 'self' && h.type !== 'corpse' ? { type: h.type, id: h.id }
      : h && h.type === 'corpse' ? { type: 'mob', id: h.id } : null;
  }

  // ---------------------------------------------------------------- targeting

  /** camera-space forward yaw, derived from the live camera (no 3A internals needed) */
  private camYaw(): number {
    const p = this.game.player, c = this.game.camera;
    if (!p) return 0;
    return Math.atan2(p.position.x - c.position.x, p.position.z - c.position.z);
  }

  cycleTarget(): void {
    const p = this.game.player;
    if (!p || !RT.enemy) return;
    const list = RT.enemy.candidates(p.position.x, p.position.z, this.camYaw(), 30);
    if (!list.length) { this.clearTarget(); return; }
    const idx = this.target ? list.findIndex((m) => m === this.target) : -1;
    const next = list[(idx + 1) % list.length];
    this.setTarget(next);
  }

  setTarget(mob: Mob | null): void {
    if (this.target === mob) return;
    this.target = mob;
    this.swingT = 0;
    this.game.bus.emit('target.changed', { mob: mob as MobHandle | null });
    if (mob) this.setCombat(true, 6);
  }

  clearTarget(): void {
    if (!this.target) return;
    this.target = null;
    this.game.bus.emit('target.changed', { mob: null });
  }

  // ---------------------------------------------------------------- auto attack

  /**
   * Classic's AutoInteractFollow: with a live target selected and Auto-Attack on, the
   * warrior walks to stay in melee range unless the player is steering with WASD.
   * Without this the whole L1-5 melee loop breaks the moment a kobold decides to run
   * ("Yiieeeee! Me run!") — a stationary player can never finish it, and the wolves'
   * kiting makes the same dead end. Runs at player run-speed past 9 m, walks the
   * last stretch, and respects the world's walkability like the player controller does.
   */
  private followActive = false;

  private updateFollow(dt: number): void {
    const p = this.game.player;
    const t = this.target;
    let stepped = false;
    if (p && t && t.alive && this.autoAttack && !this.charge.active) {
      const inp = this.game.input;
      const steering = inp.isDown('KeyW') || inp.isDown('KeyA') || inp.isDown('KeyS') || inp.isDown('KeyD');
      if (!steering) {
        const dx = t.pos.x - p.position.x, dz = t.pos.z - p.position.z;
        const d = Math.hypot(dx, dz);
        if (d <= 30 && d > AUTO_RANGE * 0.86) {
          // C-02 / B12 (docs/GAMEPLAY_AUDIT.md §1): this is the last stretch of the chase, and
          // 3.2 m/s lost every race it ever ran — it is slower than the player's own walk speed
          // (PlayerAvatar WALK_SPEED 5.2) and slower than every fleeSpeed in the bestiary
          // (4.6-5.6), so the tail of every kobold fight (flee at <=22 % HP) was a chase that
          // could not close: measured 15.2 s of a 32.1 s fight, and 14.1 vs 8.1 game-s for the
          // same kobold with and without the chase. If the runner reaches `leash` it evades and
          // heals to FULL, refunding every swing landed. Classic's AutoInteractFollow runs;
          // it does not tiptoe. 5.8 is above the fastest fleeSpeed in data/spawns.ts.
          const speed = d > 9 ? 6.5 : 5.8;
          const step = Math.min(speed * dt, d - AUTO_RANGE * 0.7);
          if (step > 0) {
            const w = this.game.world;
            const nx = p.position.x + (dx / d) * step;
            const nz = p.position.z + (dz / d) * step;
            p.yaw = Math.atan2(dx, dz);
            if (!w || w.isWalkable(nx, nz)) {
              p.position.set(nx, w ? w.heightAt(nx, nz) : p.position.y, nz);
            } else {
              // river / ridge in the way: slide sideways, same trick the mob AI uses
              const sx = p.position.x + (dz / d) * step, sz = p.position.z - (dx / d) * step;
              if (w.isWalkable(sx, sz)) p.position.set(sx, w.heightAt(sx, sz), sz);
            }
            p.object3d.position.copy(p.position);
            p.object3d.rotation.y = p.yaw;
            stepped = true;
          }
        }
      }
    }
    if (stepped) {
      p!.moving = true;
      p!.animState = 'run';
    } else if (this.followActive && p && !p.moving) {
      p.animState = 'idle';
    }
    this.followActive = stepped;
  }

  /** One-hander white damage: 9-13 at L1 up to 24-28 at L6 (Classic's STR gains + reward gear). */
  swingDamage(): number { return 9 + (this.level - 1) * 3 + Math.floor(Math.random() * 5); }

  /** seconds until the next auto swing lands (HUD swing timer + playtest inspection) */
  get swingIn(): number { return Math.max(0, this.swingT); }

  private updateAutoAttack(dt: number): void {
    const p = this.game.player;
    const t = this.target;
    if (!p) return;
    if (!t || !t.alive) return;
    const d = dist2D(p.position.x, p.position.z, t.pos.x, t.pos.z);
    if (!this.autoAttack || d > AUTO_RANGE) return;
    this.setCombat(true, 6);
    this.swingT -= dt;
    if (this.swingT > 0) return;
    this.swingT = SWING_TIME;
    const crit = Math.random() < 0.05;
    let dmg = this.swingDamage();                          // 9-13 at L1, grows with level
    if (this.heroicReady) { dmg += 6 + this.level + (this.abilityRankBonus.heroic_strike ?? 0); this.heroicReady = false; }
    if (crit) { dmg *= 2; this.stats.crits++; }
    // T-D3 / T-F8 (ui-vfx hud-panels lane, CROSS_FILE_DIFFS.md §2): the swing number belongs in
    // the chat log as well as the world floater — Classic's combat log narrates every hit, and
    // Chat.ts already bolds any line containing "crit". Emitting from the player-damage path is
    // the only place that knows source, target and crit together.
    this.game.bus.emit('chat', {
      channel: 'combat',
      text: crit ? `You crit ${t.name} for ${Math.round(dmg)}.` : `You hit ${t.name} for ${Math.round(dmg)}.`,
    });
    (p as unknown as { playAttackAnim?: () => void }).playAttackAnim?.();
    this.game.bus.emit('combat.swing', { source: 'player', hit: true, crit });
    this.emitSfx(crit ? 'swing_crit' : 'swing');
    RT.enemy?.damage(t, dmg, crit, true);
    if (crit) {
      // combat-feel lane: the two things a number in the log cannot give a hit — the screen kicks
      // (FeelHost clamps every axis to ±2°, rotation only, so it can never fight the camera-
      // collision lane) and the sim clock stutters for 75 ms. Both are requests on the bus; the
      // lane's host owns the budget, and Game.requestHitStop owns the slow-frame refusal.
      const side = Math.random() < 0.5 ? -1 : 1;
      this.game.bus.emit('fx.punch', { pitch: 1.4, yaw: 0.4 * side, roll: 0.8 * side });
      this.game.bus.emit('fx.hitstop', { seconds: HITSTOP_SECONDS, scale: HITSTOP_SCALE });
    }
    this.stats.damageDealt += dmg;
    this.setRage(this.playerRage + 7);
  }

  /** Combat is the single writer of player HP. */
  onPlayerHit(amount: number): void {
    if (this.playerDead) return;
    const before = this.playerHp / this.playerHpMax;
    this.playerHp = Math.max(0, this.playerHp - amount);
    this.stats.damageTaken += amount;
    this.setCombat(true, 7);
    const after = this.playerHp / this.playerHpMax;
    // Classic rage: +5 per 10 % health lost
    const stepsBefore = Math.floor((1 - before) * 10);
    const stepsAfter = Math.floor((1 - after) * 10);
    if (stepsAfter > stepsBefore) this.setRage(this.playerRage + 5 * (stepsAfter - stepsBefore));
    // FLOATER PORT (merge gate, qa-review @ dc9f439): main drew the red 'taken' number from here;
    // src/ui/combatText.ts draws it now from this same `combat.playerHit` event, so there is
    // exactly one writer of floating text and one number per hit.
    this.emitHealth();
    this.emitSfx('hit_taken');
    if (this.playerHp <= 0) this.die();
  }

  private die(): void {
    if (this.playerDead) return;
    this.playerDead = true;
    const p = this.game.player;
    if (p) {
      this.deathPos.copy(p.position);
      p.animState = 'dead';
    }
    this.clearTarget();
    this.setRage(0);
    this.setCombat(false);
    this.game.bus.emit('health.changed', { hp: 0, max: this.playerHpMax });
    this.game.bus.emit('chat', { channel: 'system', text: 'You have died.' });
    this.emitSfx('death');
  }

  /** Release Spirit — respawn at the Abbey gate (no durability shame spiral at L1-5). */
  release(): void {
    if (!this.playerDead) return;
    const p = this.game.player;
    this.playerDead = false;
    this.playerHp = this.playerHpMax;
    this.playerRage = 0;
    this.healingCharges = bandageCapacity();   // H-10: death-refill stays (it is free), now table-derived
    if (p) {
      const r = (p as unknown as { respawn?: () => void }).respawn;
      if (r) r.call(p);
      else {
        p.position.set(LANDMARKS.spawn.pos.x, 0, LANDMARKS.spawn.pos.z);
        if (this.game.world) p.position.y = this.game.world.heightAt(p.position.x, p.position.z);
        p.object3d.position.copy(p.position);
        p.animState = 'idle';
      }
    }
    this.game.bus.emit('death.released', undefined);
    this.game.bus.emit('chat', { channel: 'system', text: 'The Light returns you to the abbey gate.' });
    this.emitHealth();
    this.emitSfx('levelup_soft');
  }

  // ---------------------------------------------------------------- abilities

  abilityStates(): AbilityState[] {
    const out: AbilityState[] = [];
    for (const def of ABILITIES) {
      const cdRemaining = this.cds[def.id];
      let usable = true, reason = '';
      // GAME-KEY1: the GCD gates ability SPENDS. `auto_attack` spends nothing — it flips a
      // preference and emits no swing — so gating it here reproduced the exact B14 failure mode
      // ("the corrective re-press is swallowed, so a QA run ends up with zero damage for the rest
      // of the fight") through a different door. B14 removed the per-ability cooldown
      // (`cds[id] = 1`) and I stopped there; the global one kept swallowing the re-press for up to
      // 1.5 s. Measured, not theorised: a second Digit6 press 400 ms after the first was rejected
      // with `gcd = 0.97` still running (tools/gameplay_smoke.cjs keybind oracle, first run after
      // it shipped). `Hud.ts:260` greys the slot off this same flag, so the button also stopped
      // lying about itself.
      if (this.gcd > 0.02 && def.id !== 'auto_attack') { usable = false; reason = 'Global Cooldown'; }
      else if (cdRemaining > 0) { usable = false; reason = `${cdRemaining.toFixed(1)} sec`; }
      else if (this.playerRage < def.rage) { usable = false; reason = 'Not enough Rage'; }
      else if (def.maxCharges && this.healingCharges <= 0) { usable = false; reason = 'No uses left'; }
      else if (def.id === 'charge' && !this.canCharge()) { usable = false; reason = 'No target in range'; }
      else if (def.id === 'rend' && !this.canReachTarget()) { usable = false; reason = 'Target too far'; }
      out.push({
        def, cdRemaining, cdTotal: this.cdsMax[def.id], charges: this.healingCharges, usable, reason,
        active: def.id === 'auto_attack' ? this.autoAttack : def.id === 'heroic_strike' ? this.heroicReady : false,
      });
    }
    return out;
  }

  get gcdRemaining(): number { return this.gcd; }

  /**
   * lore-quests-npcs VENDOR SEAM — eating/drinking. The frozen CombatView has no heal, and writing
   * `playerHp` from another system behind 3A's back is exactly what the contract's view layer
   * exists to stop, so the food rule lives here next to the Bandage it imitates. Returns the HP
   * actually restored (0 when dead or already full), so the caller can float the honest number.
   */
  heal(amount: number): number {
    if (this.playerDead || !Number.isFinite(amount) || amount <= 0) return 0;
    const before = this.playerHp;
    this.playerHp = Math.min(this.playerHpMax, this.playerHp + amount);
    const gained = Math.round(this.playerHp - before);
    if (gained > 0) { this.emitHealth(); this.emitSfx('heal'); }
    return gained;
  }

  /** Classic "Well Fed": a steady heal-over-time from food or drink. Overlapping takes the better. */
  wellFed(hpPerSec: number, seconds: number): void {
    if (!Number.isFinite(hpPerSec) || hpPerSec <= 0 || !Number.isFinite(seconds) || seconds <= 0) return;
    this.wellFedRate = Math.max(this.wellFedRate, hpPerSec);
    this.wellFedT = Math.max(this.wellFedT, seconds);
  }

  private canReachTarget(): boolean {
    const p = this.game.player, t = this.target;
    if (!p || !t || !t.alive) return false;
    return dist2D(p.position.x, p.position.z, t.pos.x, t.pos.z) <= AUTO_RANGE + 1;
  }

  private canCharge(): boolean {
    const p = this.game.player, t = this.target;
    if (!p || !t || !t.alive) return false;
    const d = dist2D(p.position.x, p.position.z, t.pos.x, t.pos.z);
    return d > AUTO_RANGE * 0.8 && d <= 18;
  }

  useAbility(id: string): boolean {
    const def = ABILITIES.find((a) => a.id === id);
    if (!def || this.playerDead || RT.phase !== 'play') return false;
    // An on/off SWITCH is not an ability: it has no cooldown, no cost, and no target requirement,
    // so it must not be gated by the usable test below. That gate made the corrective re-press
    // after an accidental 'off' do nothing until the GCD expired — measured on main by the 3b
    // smoke (GAME-KEY1: press 1 turned auto-attack off, press 2 left it off with gcd 1.5 live),
    // and it is the same B14 failure class one notch earlier: a stray keypress stopping a fight.
    if (id === 'auto_attack') {
      this.autoAttack = !this.autoAttack;
      this.game.bus.emit('chat', { channel: 'combat', text: this.autoAttack ? 'Auto-attack on.' : 'Auto-attack off.' });
      return true;
    }
    const state = this.abilityStates().find((s) => s.def.id === id);
    if (!state) return false;
    if (!state.usable) {
      // Classic stays quiet on cooldowns ("3.1 sec" is a tooltip, not a chat message)
      if (state.reason && !/^\d/.test(state.reason) && state.reason !== 'Global Cooldown') {
        this.game.bus.emit('chat', { channel: 'system', text: state.reason });
      }
      this.emitSfx('error');
      return false;
    }

    switch (id) {
      case 'charge': {
        const t = this.target!;
        const p = this.game.player!;
        const dx = p.position.x - t.pos.x, dz = p.position.z - t.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        this.charge.active = true;
        this.charge.t = 0;
        this.charge.from.copy(p.position);
        this.charge.to.set(t.pos.x + (dx / d) * 1.9, p.position.y, t.pos.z + (dz / d) * 1.9);
        this.charge.mob = t;
        this.setRage(this.playerRage - def.rage);
        this.cds[id] = def.cd;
        this.emitSfx('charge');
        // combat-feel lane: the rush trail is drawn along the real leap path, so the VFX layer gets
        // the SAME from/to the mover interpolates on — never a guess. Both vectors are this system's
        // own stable scratch (borrowed for the frame, contract P2-2: clone before storing).
        this.game.bus.emit('charge.begin', { from: this.charge.from, to: this.charge.to, mob: t });
        break;
      }
      case 'heroic_strike': {
        this.heroicReady = true;
        this.setRage(this.playerRage - def.rage);
        this.cds[id] = def.cd;
        this.emitSfx('swing');
        break;
      }
      case 'intimidating_shout': {
        const p = this.game.player!;
        const n = RT.enemy?.fearNear(p.position.x, p.position.z, 8, 3) ?? 0;
        this.setRage(this.playerRage - def.rage);
        this.cds[id] = def.cd;
        this.game.bus.emit('chat', { channel: 'combat', text: n ? `You frighten ${n} ${n === 1 ? 'enemy' : 'enemies'}.` : 'You shout, but no enemy cowers.' });
        break;
      }
      case 'rend': {
        const t = this.target!;
        // + abilityRankBonus.rend is the trained rank (lore-quests-npcs trade seam); 0 = rank 1
        t.dotDmg = 3 + (this.abilityRankBonus.rend ?? 0);
        t.dotT = 1; t.dotLeft = Math.max(t.dotLeft, 5);
        this.setRage(this.playerRage - def.rage);
        this.cds[id] = def.cd;
        this.emitSfx('rend');
        this.game.bus.emit('chat', { channel: 'combat', text: `Rend applied to ${t.name}.` });
        break;
      }
      case 'healing_aid': {
        if (this.healingCharges <= 0) return false;
        this.healingCharges -= 1;
        // Rank-bonus amount from main (trainer ranks must show in the heal) computed as the
        // lane's `healed` = amount ACTUALLY absorbed (a bandage on a nearly-full warrior heals
        // less than it says) — both intents of the merge live in this one pair of lines.
        const healed = Math.min(this.playerHpMax - this.playerHp, 30 + this.level * 6 + (this.abilityRankBonus.healing_aid ?? 0));
        this.playerHp = Math.min(this.playerHpMax, this.playerHp + 30 + this.level * 6 + (this.abilityRankBonus.healing_aid ?? 0));
        this.emitHealth();
        this.cds[id] = def.cd;
        this.emitSfx('heal');
        // combat-feel lane: the number and the shimmer are the text/VFX layers'. `healed` is the
        // amount actually absorbed (a bandage on a nearly-full warrior heals less than it says),
        // which is the honest number to print.
        if (healed > 0.5) this.game.bus.emit('player.healed', { amount: Math.round(healed) });
        break;
      }
    }
    // combat-feel lane: ONE broadcast per cast that actually fired. VFX must never re-derive
    // "did it go off" from rage maths — every early return above means it did not. `pos` is the
    // caster's chest (borrowed for the frame); `radius` is the effect's reach in metres.
    const caster = this.game.player;
    if (caster && id !== 'auto_attack') {
      CAST_POS.copy(caster.position);
      CAST_POS.y += 1.15;
      this.game.bus.emit('ability.cast', {
        id, name: def.name, pos: CAST_POS, radius: ABILITY_FX_RADIUS[id] ?? 0,
      });
    }
    this.gcd = GCD;
    return true;
  }

  private updateCharge(dt: number): void {
    if (!this.charge.active) return;
    const p = this.game.player;
    if (!p) { this.charge.active = false; return; }
    this.charge.t += dt / 0.32;
    const k = Math.min(1, this.charge.t);
    const e = k * k * (3 - 2 * k);
    p.position.lerpVectors(this.charge.from, this.charge.to, e);
    if (this.game.world) p.position.y = this.game.world.heightAt(p.position.x, p.position.z);
    p.object3d.position.copy(p.position);
    if (k >= 1) {
      this.charge.active = false;
      const m = this.charge.mob;
      this.charge.mob = null;
      if (m && m.alive) {
        RT.enemy?.stun(m, 1.5);
        RT.enemy?.damage(m, 4, false, true);
        this.setRage(this.playerRage + 10);
        const p2 = this.game.player;
        if (p2) p2.yaw = Math.atan2(m.pos.x - p2.position.x, m.pos.z - p2.position.z);
      }
      // combat-feel lane: a leap has a LANDING. `charge.done` is a frozen-contract row this build
      // never emitted, and the landing asks the vfx lane's own shake for 0.14 m plus a 1.2° kick.
      this.game.bus.emit('charge.done', { reached: !!(m && m.alive) });
      this.game.bus.emit('fx.shake', { magnitude: 0.14, reason: 'charge' });
      this.game.bus.emit('fx.punch', { pitch: 1.2, yaw: 0, roll: 0 });
    }
  }

  // ---------------------------------------------------------------- xp / level

  addXp(amount: number): void {
    if (amount <= 0) return;
    this.xp += amount;
    this.game.bus.emit('xp.gained', { amount, total: this.xp, level: this.level });
    let leveled = false;
    while (this.level < MAX_LEVEL) {
      const need = xpForLevel(this.level);
      if (this.xp < need) break;
      this.xp -= need;
      this.level += 1;
      this.playerHpMax += HP_PER_LEVEL;
      this.playerHp = this.playerHpMax;
      leveled = true;
      this.game.bus.emit('levelup', { level: this.level });
      this.game.bus.emit('chat', { channel: 'system', text: `You are now level ${this.level}.` });
    }
    if (this.level >= MAX_LEVEL) this.xp = Math.min(this.xp, xpForLevel(MAX_LEVEL));
    if (leveled) this.emitHealth();
    // H-10 extension: a level-up resupplies too. This is the one that converts "the camp is survivable with
    // full charges" into the actual L1->L2 flow, because the level-up lands on the way to the camp.
    if (leveled) this.refillBandages();
  }

  get xpToNext(): number { return xpForLevel(Math.min(this.level, MAX_LEVEL)); }

  /** HOOK-SNAP: the capacity the debug snapshot reports, so a QA row can assert "refilled to full". */
  get chargesMax(): number { return bandageCapacity(); }

  /**
   * H-10 — the resupply itself. Deliberately silent: no chat line and no sfx, because the fleet's chat
   * assertions read fixed expectations (C-10 replaced DOM text reads with assertChatCounts) and a fix to
   * the healing economy must not move a chat row to pass.
   */
  private refillBandages(): boolean {
    const cap = bandageCapacity();
    if (this.healingCharges === cap) return false;
    this.healingCharges = cap;
    this.emitHealth();
    return true;
  }

  get xpProgress(): number { return clamp(this.xp / this.xpToNext, 0, 1); }

  noteKill(kind: MobKind): void {
    this.stats.kills += 1;
    void kind;
  }

  // ---------------------------------------------------------------- misc

  private setCombat(on: boolean, hold = 6): void {
    if (on) {
      this.combatT = Math.max(this.combatT, hold);
      if (!this.inCombat) {
        this.inCombat = true;
        this.game.bus.emit('combat.fight', { inCombat: true });
      }
    } else if (this.inCombat) {
      this.inCombat = false;
      this.game.bus.emit('combat.fight', { inCombat: false });
    }
  }

  get fighting(): boolean { return this.inCombat; }

  private setRage(v: number): void {
    this.playerRage = clamp(v, 0, this.rageMax);
    this.game.bus.emit('rage.changed', { rage: Math.round(this.playerRage), max: this.rageMax });
  }

  private emitHealth(): void {
    this.game.bus.emit('health.changed', { hp: Math.round(this.playerHp), max: this.playerHpMax });
  }

  private emitSfx(name: string): void {
    this.game.bus.emit('sfx', { name });
  }
}

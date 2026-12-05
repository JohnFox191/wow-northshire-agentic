/**
 * Wearer — puts the wearables ON the live hero rig and keeps them there.
 *
 * Everything hangs off `findHeroSockets(game.player.object3d)` (src/feel/rigSockets.ts, the lane's
 * ONE resolver): parenting means a sword sweeps with the swing and a shield comes up with the
 * block, with no per-frame bookkeeping at all. Nothing here writes the body — the resolver adds
 * empty Groups, this file adds its own meshes to them, and the art lane's node is only ever
 * toggled `visible` (the hero's built-in war hammer steps aside while a main-hand weapon is worn).
 *
 * Draw-call budget: five meshes maximum (weapon / shield / plate / helm / cloak), each a single
 * merged geometry on the ONE gear material. A cloak costs zero when the rig already owns one —
 * the hero's cape is merely re-tinted, which is also the cheapest way to own a `back` item at all.
 *
 * The sockets resolve one frame after the avatar exists, so `wear()` before that only records the
 * intent (`dirty`); `update()` attaches as soon as the rig shows up. `update()` allocates nothing.
 */
import * as THREE from 'three';
import type { Game, ItemDef } from '../state/types';
import { findHeroSockets, type HeroSockets } from '../feel/rigSockets';
import {
  buildWearable, poseWearable, setGearOpacity, tryShipped, visualFor,
  type EquipSlot, type WearableVisual, GEAR_GLB,
} from './GearModels';
import { PAL } from '../data/palette';

/** The five visual groups. The soft armour slots (waist/legs/feet/hands/chest) fold into 'plate'. */
type Group = 'mainhand' | 'offhand' | 'plate' | 'helm' | 'cloak';
const GROUPS: Group[] = ['mainhand', 'offhand', 'plate', 'helm', 'cloak'];

const SOFT_SLOTS: EquipSlot[] = ['chest', 'waist', 'legs', 'feet', 'hands'];

/** Per-cloak colour (the hero's own cape is re-tinted, never replaced). */
const CLOAK_TINT: Record<string, number> = {
  ensign_cloak: PAL.stormwindBlue,
  wine_stained_cloak: 0x7a2f3a,
};

/**
 * How many armour pieces turn a recruit into an armed man. See groupDef('helm'): the shipped data
 * has no `head` item, so the kit's helmet rides the armour count until the data lane ships one.
 */
const FULL_KIT_TIER = 3;

export class Wearer {
  private game: Game;
  private sockets: HeroSockets | null = null;
  private worn = new Map<EquipSlot, ItemDef>();
  /** anchor Group per visual group (a Group costs no draw call and lets a shipped .glb share the pose) */
  private anchors = new Map<Group, THREE.Object3D>();
  private built = new Map<Group, string>();          // signature of what each anchor currently holds
  private dirty = true;
  private retryT = 0;
  private heroCapeMat: THREE.MeshLambertMaterial | null = null;
  private capeBase = new THREE.Color();
  private capeTinted = false;
  private capeTries = 0;

  constructor(game: Game) { this.game = game; }

  /**
   * Records what is worn and rebuilds the affected visual group. Returns what that group NOW shows,
   * which for a soft armour slot is the best piece worn — so the caller can put an honest word in
   * the `gear.equipped` payload instead of guessing from the item it was handed.
   */
  wear(slot: EquipSlot, def: ItemDef | null): WearableVisual | null {
    if (def) this.worn.set(slot, def); else this.worn.delete(slot);
    this.dirty = true;
    this.applyNow();
    const group = this.groupOf(slot);
    const driver = this.groupDef(group);
    return driver ? this.visualOf(group, driver) : null;
  }

  /** Attach (or re-attach) everything. False = the rig is not up yet, try again next tick. */
  applyNow(): boolean {
    const s = this.sockets ?? this.resolve();
    if (!s) return false;
    this.sockets = s;
    for (const g of GROUPS) this.buildGroup(g, s);
    this.syncHeroWeapon(s);
    this.syncCape();
    this.dirty = false;
    return true;
  }

  /** Retry until the hero exists; idle (no allocation, no traversal) once everything is attached. */
  update(dt: number): void {
    if (!this.dirty) return;
    this.retryT -= dt;
    if (this.retryT <= 0) { this.retryT = 0.25; this.applyNow(); }
  }

  /** Death/respawn: the gear ghosts with its owner (one material, so one write). */
  setAlpha(alpha: number): void { setGearOpacity(alpha); }

  /** Which of the five visual groups are on the hero right now (evidence + `__gear.wearables()`). */
  visualNames(): string[] {
    const out: string[] = [];
    for (const g of GROUPS) {
      const a = this.anchors.get(g);
      if (a && a.children.length > 0) out.push(g);
      else if (g === 'cloak' && this.capeTinted) out.push('cloak');   // a tinted cape is still a cloak
    }
    return out;
  }

  // ------------------------------------------------------------ internals

  private resolve(): HeroSockets | null {
    const p = this.game.player;
    const outer = p ? (p as unknown as { object3d?: THREE.Object3D }).object3d : null;
    const s = findHeroSockets(outer);
    if (s && !this.heroCapeMat && this.capeTries++ < 4) this.heroCapeMat = findHeroCape(s.root);
    return s;
  }

  private groupOf(slot: EquipSlot): Group {
    if (slot === 'mainhand') return 'mainhand';
    if (slot === 'offhand') return 'offhand';
    if (slot === 'head') return 'helm';
    if (slot === 'back') return 'cloak';
    return 'plate';
  }

  /** The item that drives a visual group: for 'plate', the best-quality armour piece worn. */
  private groupDef(group: Group): ItemDef | null {
    if (group === 'mainhand') return this.worn.get('mainhand') ?? null;
    if (group === 'offhand') return this.worn.get('offhand') ?? null;
    if (group === 'cloak') return this.worn.get('back') ?? null;
    if (group === 'helm') {
      const head = this.worn.get('head');
      if (head) return head;
      // NO `head` equip item exists in src/data/items.ts (the data lane owns that file — requested
      // in the lane report), so a third piece of issued armour completes the kit: that is the only
      // player-reachable way to put the QA complaint's "pauldrons/helm" silhouette on screen today.
      // The day a head item is registered, it wins outright and this branch stops firing.
      return this.armourTier() >= FULL_KIT_TIER ? this.groupDef('plate') : null;
    }
    let best: ItemDef | null = null;
    for (const s of SOFT_SLOTS) {
      const d = this.worn.get(s);
      if (d && (!best || d.quality > best.quality)) best = d;
    }
    return best;
  }

  private armourTier(): number {
    let n = 0;
    for (const s of SOFT_SLOTS) if (this.worn.has(s)) n++;
    return n;
  }

  private buildGroup(group: Group, s: HeroSockets): void {
    const def = this.groupDef(group);
    const visual = def ? this.visualOf(group, def) : null;
    // a soft-slot change re-tiers the plate/helm even when the driving item did not change
    const sig = def && visual
      ? `${visual}:${def.id}:${def.quality}:${group === 'plate' || group === 'helm' ? this.armourTier() : 0}`
      : '';
    if (this.built.get(group) === sig) return;

    const anchor = this.anchor(group, s);
    clearAnchor(anchor);
    this.built.set(group, sig);
    if (!def || !visual) return;
    // a cloak on a hero who already owns a cape is a COLOUR, not a sixth mesh
    if (group === 'cloak' && this.heroCapeMat) return;

    const mesh = buildWearable(visual, def, this.armourTier());
    if (!mesh) return;
    poseWearable(visual, mesh);
    mesh.userData.gearOwned = true;
    mesh.userData.gearMesh = true;                    // ours ⇒ ours to dispose (see clearAnchor)
    anchor.add(mesh);
    this.maybeSwapShipped(def, mesh);
  }

  /** 'helm' is the one group whose shape is not read off the item (see groupDef's full-kit rule). */
  private visualOf(group: Group, def: ItemDef): WearableVisual | null {
    return group === 'helm' ? 'helm' : visualFor(def);
  }

  /**
   * Optional shipped-art override: if the art lane has published a `.glb` for THIS item id the probe
   * lands and the procedural stand-in is replaced in place. A miss (every miss, today) keeps the
   * fallback and prints nothing.
   */
  private maybeSwapShipped(def: ItemDef, mesh: THREE.Mesh): void {
    const url = GEAR_GLB[def.id];
    if (!url) return;
    const parent = mesh.parent;
    void tryShipped(url).then((obj) => {
      if (!obj || !parent) return;
      parent.remove(mesh);
      disposeOwned(mesh);
      obj.rotation.set(0, 0, 0);
      obj.userData.gearOwned = true;
      parent.add(obj);
    });
  }

  private anchor(group: Group, s: HeroSockets): THREE.Object3D {
    const existing = this.anchors.get(group);
    if (existing && existing.parent) return existing;
    const host = new THREE.Group();
    host.name = `gearAnchor:${group}`;
    host.userData.gearOwned = true;
    switch (group) {
      case 'mainhand': s.handR.add(host); break;
      case 'offhand': s.handL.add(host); break;
      case 'helm': host.position.copy(s.headLocal); s.head.add(host); break;
      case 'cloak': host.position.copy(s.backLocal); s.back.add(host); break;
      default: host.position.copy(s.chestLocal); s.chest.add(host); break;
    }
    this.anchors.set(group, host);
    return host;
  }

  /** Steps the hero's built-in war hammer (a NON-owned child of the handR socket) aside. */
  private syncHeroWeapon(s: HeroSockets): void {
    const show = !this.worn.has('mainhand');
    for (const child of s.handR.children) {
      if (child.userData.gearOwned === true) continue;
      if (child.visible !== show) child.visible = show;
    }
  }

  /** Re-tint the hero's own cloak instead of adding a sixth mesh. */
  private syncCape(): void {
    const mat = this.heroCapeMat;
    if (!mat) return;
    const cloak = this.worn.get('back');
    if (cloak) {
      if (!this.capeTinted) { this.capeBase.copy(mat.color); this.capeTinted = true; }
      // the cape won: anything the procedural stand-in had put up comes down (no doubled cloak)
      const anchor = this.anchors.get('cloak');
      if (anchor && anchor.children.length) { clearAnchor(anchor); this.built.set('cloak', ''); }
      mat.color.setHex(CLOAK_TINT[cloak.id] ?? (cloak.quality >= 2 ? PAL.stormwindBlue : PAL.stoneMid));
    } else if (this.capeTinted) {
      mat.color.copy(this.capeBase);
      this.capeTinted = false;
    }
  }
}

/**
 * The shipped hero cloak is a double-sided, flat-coloured Lambert plane (buildHero's own capeMat,
 * created per hero and never shared with an NPC). Shape-matched once, from inside the hero root
 * only — never a scene-wide traversal, and the only mutation is a colour.
 */
function findHeroCape(root: THREE.Object3D): THREE.MeshLambertMaterial | null {
  let found: THREE.MeshLambertMaterial | null = null;
  root.traverse((o) => {
    if (found) return;
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshLambertMaterial | null;
    if (!mat || !mat.isMeshLambertMaterial) return;
    if (mat.vertexColors) return;                     // every body part is vertex-coloured
    if (mat.side !== THREE.DoubleSide) return;        // the cape is the only double-sided part
    found = mat;
  });
  return found;
}

function clearAnchor(anchor: THREE.Object3D): void {
  for (let i = anchor.children.length - 1; i >= 0; i--) {
    const child = anchor.children[i];
    anchor.remove(child);
    disposeOwned(child);
  }
}

/**
 * Geometry a procedural wearable baked is ours to free; a cloned `.glb` SHARES its template's
 * buffers (ModelLibrary's clone-many rule), so disposing one would blank every prop that uses it.
 */
function disposeOwned(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.userData.gearMesh === true && m.geometry) m.geometry.dispose();
  });
}

import * as THREE from 'three';
import type { Game, System } from '../state/types';
import type { Mob, MobDropStack } from '../entities/Enemy';
import { ITEMS, item as itemDef } from '../data/items';
import { HARVEST_SPOTS, VINEYARD_BARRELS } from '../data/harvestCrates';
import { buildCrate, buildBarrel } from '../entities/builders/Wolf';
import { RT, dist2D, el, byId, registerPickable, fmtMoney } from '../ui/Runtime';
import { iconURL, qualityBorder } from '../ui/icons';

export interface Crate {
  id: string;
  pos: THREE.Vector3;
  object3d: THREE.Group;
  taken: boolean;
  respawnT: number;
  /** what harvesting yields + which quest counter it feeds (data/harvestCrates.ts owns the table) */
  item?: string;
  /** present-tense affordance label for the tooltip/interact line */
  label?: string;
  /** what the node says when no active quest wants it (never a silent click) */
  flavour?: string;
  /** seconds until the node refills (0 = the LootSystem default) */
  respawn?: number;
}

/**
 * THE bag capacity. B25: three modules carried their own number for this — Loot enforced 6,
 * `src/ui/Hud.ts:162` drew six hardcoded cells, and `src/state/save.ts` caps restored entries at
 * `MAX_BAG_ENTRIES = 64` without validating against what the live bag can actually hold, so a
 * restore can hand the game a bag the loot system refuses to carry. Everyone should read this
 * number instead: `setBag` must clamp to it and the HUD should build this many cells. Quest items
 * are exempt, because grant() treats them as Classic's separate quest bag.
 */
export const BAG_SLOTS = 6;
/**
 * Name the ui-vfx-contract lane consumes (`Hud` renders this many cells, `save.ts` clamps a
 * restore against it and warns `clamped/dropped`). Kept as an explicit alias rather than a rename
 * so this file's internal arithmetic and their import both read naturally.
 */
export const BAG_CAPACITY = BAG_SLOTS;

/**
 * How far the hero can reach a corpse with a click or `E` (B38: one number, used by both paths).
 * Classic's client interact distance is 5 yards, ~4.6 m, so that is the line. Two measurements set
 * it rather than taste: on the pre-fix build a corpse at 4.5 m OPENED with no message of any kind
 * (corpse_clicks_before_fair.json, midrange-far rows — the click path had no reach test at all), so
 * a reach that refused 4.5 m would be shipping a rule stricter than the game being imitated; and a
 * click further out than this must answer with the words "You are too far away." rather than the
 * silence that started this ticket. There is no [V] line in the lore table for interact distance, so
 * the yard figure is stated as canon recall, and the number stays a deliberate design choice.
 */
export const LOOT_REACH = 4.6;
/** a loitable corpse shows its glimmer this far away, so the player can see what is worth walking to */
export const SPARKLE_RANGE = 16;

/**
 * LootSystem — corpse loot windows, quest-item routing, money, the bag (B),
 * and the eight Milly's Harvest crates in the Northshire Vineyards.
 */
export class LootSystem implements System {
  name = 'loot';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  bag: { item: string; count: number }[] = [];
  moneyCopper = 0;
  crates: Crate[] = [];
  bagOpen = false;

  private scene = new THREE.Group();
  private lootWin!: HTMLElement;
  private lootMob: Mob | null = null;
  private bagPane!: HTMLElement;
  private refreshT = 0;

  /**
   * B38 (docs/QA_ROUND3_FEEDBACK.md §1): "there is no visual tell that a corpse can be looted".
   * Every unlooted corpse that still carries something gets a small spinning gold glimmer over it
   * while the hero is within SPARKLE_RANGE, so the player knows where to walk and what to click
   * before the click even happens. Once it is emptied the glimmer goes away with it.
   */
  private sparkles = new Map<string, THREE.Mesh>();
  private sparkleGeo = new THREE.OctahedronGeometry(1, 0);
  private sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xffe08a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  private sparkleT = 0;

  init(game: Game): void {
    this.game = game;
    RT.loot = this;
    game.scene.add(this.scene);

    this.buildCrates();
    this.buildPanels();

    game.bus.on('money.gained', (p) => {
      this.moneyCopper += p.copper;
      game.bus.emit('chat', { channel: 'loot', text: `You receive ${fmtMoney(p.copper)}.` });
    });
    game.bus.on('mob.died', () => {
      const m = this.lootMob;
      if (m && (!m.alive || m.looted || m.vanished)) this.closeLoot();
    });
  }

  update(dt: number, _now: number): void {
    this.updateSparkles(dt);
    // crate respawn timers (nodes are renewable so the objective is never lost)
    for (const c of this.crates) {
      if (!c.taken) continue;
      c.respawnT -= dt;
      if (c.respawnT <= 0) {
        c.taken = false;
        c.object3d.visible = true;
      }
    }
    this.refreshT -= dt;
    if (this.refreshT <= 0) {
      this.refreshT = 0.2;
      this.refreshBag();
    }
    if (this.game.input.pressed('KeyB', 'loot')) this.toggleBag();
  }

  // ---------------------------------------------------------------- crates

  private buildCrates(): void {
    // Placement is DATA (src/data/harvestCrates.ts, lore-quests-npcs lane) so the vineyard's crate
    // row can move without editing this file, which the loot lane owns. The barrels are scenery and
    // stay here: they are not interactable and nobody's objective depends on them.
    for (const spot of HARVEST_SPOTS) {
      const { x, z } = spot.pos;
      const y = this.game.world ? this.game.world.heightAt(x, z) : 0;
      const g = buildCrate(spot.open ?? true);
      g.position.set(x, y, z);
      g.rotation.y = spot.rotation ?? (HARVEST_SPOTS.indexOf(spot) * 0.7) % 6.28;
      const id = spot.id;
      this.scene.add(g);
      registerPickable(g, 'crate', id);
      this.crates.push({
        id, pos: g.position.clone(), object3d: g, taken: false, respawnT: 0,
        item: spot.item, label: spot.label, flavour: spot.flavour, respawn: spot.respawn,
      });
    }
    // flavour barrels so the crate row reads as a vineyard harvest
    for (const b of VINEYARD_BARRELS) {
      const m = buildBarrel();
      m.position.set(b.x, this.game.world ? this.game.world.heightAt(b.x, b.z) : 0, b.z);
      this.scene.add(m);
    }
  }

  /** evidence seam (used by tools/r3loot_clicks.cjs): which corpses are glowing right now */
  loitableCorpses(): string[] { return Array.from(this.sparkles.keys()); }

  /** one spinning gold glimmer per loitable corpse near the hero, retired the moment it is empty */
  private updateSparkles(dt: number): void {
    this.sparkleT += dt;
    const p = this.game.player;
    const live = new Set<string>();
    if (p) {
      for (const m of RT.enemy?.mobs ?? []) {
        if (m.alive || m.vanished || m.looted) continue;
        if (m.copper <= 0 && m.drops.length === 0) continue;
        if (dist2D(p.position.x, p.position.z, m.pos.x, m.pos.z) > SPARKLE_RANGE) continue;
        live.add(m.id);
        let s = this.sparkles.get(m.id);
        if (!s) {
          s = new THREE.Mesh(this.sparkleGeo, this.sparkleMat);
          this.scene.add(s);
          this.sparkles.set(m.id, s);
        }
        const bob = Math.sin(this.sparkleT * 2.3 + m.pos.x * 0.7) * 0.1;
        s.position.set(m.pos.x, m.pos.y + 1.0 + bob, m.pos.z);
        s.rotation.y += dt * 2.1;
        s.rotation.x = 0.45;
        s.scale.setScalar(0.17 + 0.025 * Math.sin(this.sparkleT * 3.4 + m.pos.z));
      }
    }
    for (const [id, s] of this.sparkles) {
      if (live.has(id)) continue;
      this.scene.remove(s);
      this.sparkles.delete(id);
    }
  }

  crateById(id: string): Crate | undefined { return this.crates.find((c) => c.id === id); }

  nearestCrate(x: number, z: number, r: number): Crate | null {
    let best: Crate | null = null, bd = r;
    for (const c of this.crates) {
      if (c.taken) continue;
      const d = dist2D(x, z, c.pos.x, c.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** E / click on a harvest crate. Only counts while the quest that wants this yield is active. */
  harvestCrate(c: Crate): void {
    if (c.taken) return;
    const quests = RT.quests;
    const itemId = c.item ?? 'millys_harvest';
    const wants = quests ? quests.counterActive(`loot:${itemId}`) : true;
    if (!wants) {
      this.game.bus.emit('chat', {
        channel: 'system',
        text: c.flavour ?? `${c.label ?? 'A crate'} — nothing here is wanted yet.`,
      });
      this.game.bus.emit('sfx', { name: 'error' });
      return;
    }
    c.taken = true;
    c.respawnT = c.respawn ?? 20;
    c.object3d.visible = false;
    this.game.bus.emit('sfx', { name: 'bag_rustle' });
    this.grant(itemId, 1);
  }

  // ---------------------------------------------------------------- corpse loot

  openLoot(m: Mob): void {
    // B38: an unanswerable click is the defect, so every path out of here speaks. "Empty." in the
    // loot channel was easy to miss against combat spam; this is a sentence in the system channel.
    const say = (text: string) => {
      this.game.bus.emit('chat', { channel: 'system', text });
      this.game.bus.emit('sfx', { name: 'error' });
    };
    if (m.vanished) { say('That corpse is gone.'); return; }
    // One reach test for every path out of here. It used to be written twice — once inside the
    // already-looted branch, once below — which is the sort of duplication that ends with one branch
    // honouring the 5-yard line and the other not.
    const p = this.game.player;
    if (p && dist2D(p.position.x, p.position.z, m.pos.x, m.pos.z) > LOOT_REACH) {
      say('You are too far away.');
      return;
    }
    // ALREADY LOOTED: answer with the sentence, no window. (The wording is unchanged on purpose —
    // the QA closure register classifies this exact string as an ANSWERED press.)
    if (m.looted) {
      say(`The corpse of ${m.name} is empty.`);
      return;
    }
    // UNLOOTED BUT ROLLED NOTHING: open the window, which has an 'Empty.' frame for exactly this
    // case (see the `if (!row.children.length)` below). My first pass here collapsed "you have not
    // looted it yet" with "you already did" and answered with a sentence instead of showing the
    // frame, which made an interaction the player can act on look like a non-interaction: the
    // shipped smoke's "E on a corpse opens the loot window" check failed on any mob that rolled
    // zero copper and zero drops, and a corpse that has never been opened is precisely the case
    // where the player needs to SEE the empty frame to know the loot is not hiding behind a tile.
    // A press on a body you can reach is never answered with a shrug.
    this.lootMob = m;
    const win = this.lootWin;
    win.innerHTML = '';
    el('div', 'loot-title', win, m.name); // deck CD1 P3: Classic loot header is the mob name alone, no 'Loot:' prefix
    const row = el('div', 'loot-row', win);
    if (m.copper > 0) {
      const tile = el('button', 'loot-tile', row);
      tile.style.backgroundImage = `url(${iconURL('coin', 40)})`;
      tile.innerHTML = `<span>${fmtMoney(m.copper)}</span>`;
      tile.title = `${fmtMoney(m.copper)}`;
      tile.addEventListener('click', () => {
        this.game.bus.emit('money.gained', { copper: m.copper });
        this.game.bus.emit('sfx', { name: 'coins' });
        m.copper = 0;
        this.game.bus.emit('sfx', { name: 'loot_pickup' });
        this.refreshLootWindow();
      });
    }
    for (const d of m.drops) {
      const def = itemDef(d.item);
      const tile = el('button', 'loot-tile', row);
      tile.style.backgroundImage = `url(${iconURL(def.icon, 40)})`;
      tile.style.borderColor = qualityBorder(def.quality);
      tile.innerHTML = `<span>${def.name}${d.count > 1 ? ` ×${d.count}` : ''}</span>`;
      tile.title = def.desc ?? def.name;
      tile.addEventListener('click', () => {
        this.grant(d.item, d.count);
        m.drops = m.drops.filter((x) => x !== d);
        this.game.bus.emit('sfx', { name: 'loot_pickup' });
        this.refreshLootWindow();
      });
    }
    if (!row.children.length) el('div', 'loot-empty', win, 'Empty.');
    const close = el('button', 'loot-close clickable', win, '✕');
    close.addEventListener('click', () => this.closeLoot());
    win.classList.remove('hidden');
    this.game.bus.emit('sfx', { name: 'window_open' });
  }

  private refreshLootWindow(): void {
    const m = this.lootMob;
    if (!m) return;
    if (m.copper <= 0 && m.drops.length === 0) { this.closeLoot(); return; }
    this.openLoot(m);
  }

  /** Is the loot window up? (the Escape owner asks; nothing else could tell without the DOM) */
  get lootOpen(): boolean { return this.lootMob !== null; }

  closeLoot(): void {
    if (this.lootMob) {
      // whatever the player did not click is marked taken (Classic "looted" flag)
      RT.enemy?.markLooted(this.lootMob);
      this.lootMob = null;
    }
    this.lootWin.classList.add('hidden');
  }

  /** unlooted corpses never take quest items with them (plan §12: no dead objectives) */
  autoCollectQuestItems(m: Mob): void {
    let any = false;
    const stranded: MobDropStack[] = [];
    for (const d of m.drops) {
      const def = ITEMS[d.item];
      if (!def?.questItem) continue;
      // grant() now reports the truth, so anything that genuinely could not be carried stays on
      // the corpse for a re-loot instead of being deleted from existence (GAME-1)
      if (this.grant(d.item, d.count) >= d.count) any = true;
      else stranded.push(d);
    }
    if (any || stranded.length) {
      m.drops = m.drops.filter((d) => !ITEMS[d.item]?.questItem || stranded.includes(d));
    }
    if (any) this.game.bus.emit('chat', { channel: 'loot', text: 'Your quest items are secured from the corpse.' });
  }

  // ---------------------------------------------------------------- bag / money

  /**
   * Put items in the bag. Returns how many actually arrived (GAME-1, docs/GAMEPLAY_AUDIT.md §3):
   * callers that strip drops off a corpse must not do it for items that never landed.
   *
   * Three rules the old version got wrong. (1) A `questItem` can never be refused — Classic keeps
   * quest items in their own bag, and a refused Tough Wolf Meat or Red Burlap Bandana silently
   * un-completes a counted objective. (2) A stack overflow spills into the next free slot instead
   * of being truncated, and `loot.acquired` carries the count actually received, so a quest
   * counter can never advance on items the player never got. (3) B35: a **turn-in reward** can
   * never be refused either — pass `{ reward: true }`.
   *
   * Why (3) is separate from (1): `equip` exists only in the tooltip (`Hud.ts:395-396`), so there
   * is no equip sink and every gear reward is a permanent bag resident. Six choose-one reward
   * quests therefore fill all six general slots with no loot picked up at all, which put the
   * seventh item — `northshire_barrel`, an auto-extra with no `questItem` flag — into the
   * announced-then-destroyed path. Classic never destroys something the player selected in a
   * dialog they completed a quest for, so rewards get the same exemption the quest bag has, while
   * vendor trash stays honestly capped at six. Only `QuestSystem`'s reward sites set the flag;
   * loot, crates and `gm.addBag` cannot claim it.
   */
  grant(itemId: string, count: number, opts?: { reward?: boolean }): number {
    const def = itemDef(itemId);
    // Math.max(1, …) is load-bearing: the loop below advances by `min(stackMax, left)` per turn,
    // so a stack size of 0 in the data would spin forever instead of granting nothing.
    const stackMax = Math.max(1, def.stack ?? 1);
    const exempt = def.questItem === true || opts?.reward === true;   // quest bag + chosen rewards
    let left = Math.max(0, Math.round(count));
    while (left > 0) {
      const room = this.bag.find((b) => b.item === itemId && b.count < stackMax);
      if (room) {
        const take = Math.min(stackMax - room.count, left);
        room.count += take;
        left -= take;
        continue;
      }
      if (this.bag.length >= BAG_SLOTS && !exempt) break;   // quest bags and rewards are not full
      const take = Math.min(stackMax, left);
      this.bag.push({ item: itemId, count: take });
      left -= take;
    }
    const granted = Math.round(count) - left;
    if (granted > 0) {
      this.game.bus.emit('loot.acquired', { item: def, count: granted });
      this.game.bus.emit('chat', { channel: 'loot', text: `You receive loot: ${def.name}.` });
    }
    if (left > 0) {
      // the loss is announced, never silent
      this.game.bus.emit('chat', { channel: 'system', text: `Your bags are full. ${left} × ${def.name} could not be carried.` });
    }
    if (granted > 0 || left > 0) this.refreshBag();
    return granted;
  }

  toggleBag(): void {
    this.bagOpen = !this.bagOpen;
    this.bagPane.classList.toggle('hidden', !this.bagOpen);
    this.game.bus.emit('ui.toggle', { panel: 'bag', open: this.bagOpen });
    this.game.bus.emit('sfx', { name: this.bagOpen ? 'bag_open' : 'window_close' });
  }

  private buildPanels(): void {
    const root = byId('ui-root');
    if (!root) return;
    this.lootWin = el('div', 'panel loot-window hidden', root);
    this.lootWin.id = 'loot-window';
    this.bagPane = el('div', 'panel bag-pane hidden', root);
    this.bagPane.id = 'bag-pane';
    this.bagPane.innerHTML = `<div class="pane-title">Bag</div><div class="bag-grid" id="bag-grid"></div>`;
    this.refreshBag();
  }

  /** Bag + money repaint. Public (not private) because the trade windows and the debug coin seam
   *  both mutate `moneyCopper` through LootSystem's own methods and need the label to follow at once. */
  refreshBag(): void {
    const grid = byId('bag-grid');
    if (!grid) return;
    grid.innerHTML = '';
    // The pane is ours, so it shows everything the player really is carrying: quest items are
    // exempt from BAG_SLOTS (see grant) and a pane that hid them would be a second lie on top of
    // the first. The bottom bag BAR with its fixed six cells belongs to src/ui/Hud.ts — that one
    // is hook request H-4 in docs/QA_HOOK_REQUESTS.md.
    const cells = Math.max(BAG_SLOTS, this.bag.length);
    for (let i = 0; i < cells; i++) {
      const slot = this.bag[i];
      const cell = el('div', slot ? 'bag-cell filled' : 'bag-cell', grid);
      if (!slot) continue;
      const def = itemDef(slot.item);
      cell.style.backgroundImage = `url(${iconURL(def.icon, 40)})`;
      cell.style.borderColor = qualityBorder(def.quality);
      cell.title = `${def.name}${def.desc ? `\n${def.desc}` : ''}`;
      if (slot.count > 1) el('span', 'bag-count', cell, String(slot.count));
    }
    // There is deliberately no purse write here: the money HUD is #bag-bar .money and Hud.update()
    // repaints it every frame from loot.moneyCopper (Hud.ts:366 -> :387), which is why a gold change
    // through the loot path has always looked correct. The `byId('money-display')` write that used to
    // sit on these two lines named a node that has never existed in the DOM — a silent no-op, now
    // deleted rather than left for the next reader to trust. (qa-fleet found it, their own L2 check
    // proved it dead, and the Director routed the correction to me before I spent a commit on it.)
  }

  bagIconKeys(): { icon: string; count: number; quality: number; name: string }[] {
    return this.bag.map((b) => {
      const def = itemDef(b.item);
      return { icon: def.icon, count: b.count, quality: def.quality, name: def.name };
    });
  }

  /**
   * lore-quests-npcs VENDOR SEAM — the coin sink the buy pane needs. `moneyCopper` is public but
   * dropping it from outside this class would leave the money label lying until the next bag
   * refresh, so the window pays through here. Returns false (and pays nothing) when the purse is
   * short, which is the whole of the "not enough money" rule.
   */
  spendCopper(amount: number): boolean {
    const cost = Math.round(amount);
    if (!Number.isFinite(cost) || cost <= 0 || this.moneyCopper < cost) return false;
    this.moneyCopper -= cost;
    this.refreshBag();
    return true;
  }

  /**
   * lore-quests-npcs VENDOR SEAM — take stacks back out of the bag for a sale. Returns how many
   * were actually handed over (0 when the player is not carrying the item). Whether an item may be
   * sold at all is the window's rule, not the bag's: quest items are refused in src/ui/VendorTrainer.
   */
  takeFromBag(itemId: string, count = 1): number {
    let want = Math.max(0, Math.round(count));
    let taken = 0;
    for (let i = this.bag.length - 1; i >= 0 && want > 0; i--) {
      const slot = this.bag[i];
      if (slot.item !== itemId) continue;
      const take = Math.min(slot.count, want);
      slot.count -= take;
      want -= take;
      taken += take;
      if (slot.count <= 0) this.bag.splice(i, 1);
    }
    if (taken > 0) this.refreshBag();
    return taken;
  }
}

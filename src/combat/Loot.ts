import * as THREE from 'three';
import type { Game, System } from '../state/types';
import type { Mob } from '../entities/Enemy';
import { ITEMS, item as itemDef } from '../data/items';
import { LANDMARKS } from '../data/layout';
import { buildCrate, buildBarrel } from '../entities/builders/Wolf';
import { RT, dist2D, el, byId, registerPickable, fmtMoney } from '../ui/Runtime';
import { iconURL, qualityBorder } from '../ui/icons';

export interface Crate {
  id: string;
  pos: THREE.Vector3;
  object3d: THREE.Group;
  taken: boolean;
  respawnT: number;
}

const BAG_SLOTS = 6;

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
    if (this.game.input.pressed('KeyB')) this.toggleBag();
  }

  // ---------------------------------------------------------------- crates

  private buildCrates(): void {
    const v = LANDMARKS.vineyard;
    // 5 trellis rows (plan §2) — crates tucked along the rows, y from world.heightAt
    const spots: [number, number][] = [
      [v.x - 9, v.z - 5], [v.x - 3, v.z - 6], [v.x + 4, v.z - 4], [v.x + 10, v.z - 1],
      [v.x - 8, v.z + 3], [v.x - 1, v.z + 5], [v.x + 6, v.z + 6], [v.x + 12, v.z + 8],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [x, z] = spots[i];
      const y = this.game.world ? this.game.world.heightAt(x, z) : 0;
      const g = buildCrate(true);
      g.position.set(x, y, z);
      g.rotation.y = (i * 0.7) % 6.28;
      const id = `crate_${i + 1}`;
      this.scene.add(g);
      registerPickable(g, 'crate', id);
      this.crates.push({ id, pos: g.position.clone(), object3d: g, taken: false, respawnT: 0 });
    }
    // flavour barrels so the crate row reads as a vineyard harvest
    for (const [bx, bz] of [[v.x - 12, v.z + 1], [v.x + 14, v.z + 3], [v.x + 1, v.z - 10]] as [number, number][]) {
      const b = buildBarrel();
      b.position.set(bx, this.game.world ? this.game.world.heightAt(bx, bz) : 0, bz);
      this.scene.add(b);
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

  /** E / click on a harvest crate. Only counts while Milly's Harvest is active. */
  harvestCrate(c: Crate): void {
    if (c.taken) return;
    const quests = RT.quests;
    const wants = quests ? quests.counterActive('loot:millys_harvest') : true;
    if (!wants) {
      this.game.bus.emit('chat', { channel: 'system', text: 'A crate of Milly Osworth\'s grapes — she will want these back.' });
      this.game.bus.emit('sfx', { name: 'error' });
      return;
    }
    c.taken = true;
    c.respawnT = 20;
    c.object3d.visible = false;
    this.game.bus.emit('sfx', { name: 'bag_rustle' });
    this.grant('millys_harvest', 1);
  }

  // ---------------------------------------------------------------- corpse loot

  openLoot(m: Mob): void {
    if (m.vanished || (m.looted && m.copper <= 0 && m.drops.length === 0)) {
      this.game.bus.emit('chat', { channel: 'loot', text: 'Empty.' });
      return;
    }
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
    for (const d of m.drops) {
      const def = ITEMS[d.item];
      if (def?.questItem) { this.grant(d.item, d.count); any = true; }
    }
    m.drops = m.drops.filter((d) => !ITEMS[d.item]?.questItem);
    if (any) this.game.bus.emit('chat', { channel: 'loot', text: 'Your quest items are secured from the corpse.' });
  }

  // ---------------------------------------------------------------- bag / money

  grant(itemId: string, count: number): void {
    const def = itemDef(itemId);
    const slot = this.bag.find((b) => b.item === itemId);
    const stackMax = def.stack ?? 1;
    if (slot) {
      slot.count = Math.min(stackMax, slot.count + count);
    } else {
      if (this.bag.length >= BAG_SLOTS) {
        this.game.bus.emit('chat', { channel: 'system', text: 'Your bags are full.' });
        return;
      }
      this.bag.push({ item: itemId, count: Math.min(stackMax, count) });
    }
    this.game.bus.emit('loot.acquired', { item: def, count });
    this.game.bus.emit('chat', { channel: 'loot', text: `You receive loot: ${def.name}.` });
    this.refreshBag();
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

  private refreshBag(): void {
    const grid = byId('bag-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (let i = 0; i < BAG_SLOTS; i++) {
      const slot = this.bag[i];
      const cell = el('div', slot ? 'bag-cell filled' : 'bag-cell', grid);
      if (!slot) continue;
      const def = itemDef(slot.item);
      cell.style.backgroundImage = `url(${iconURL(def.icon, 40)})`;
      cell.style.borderColor = qualityBorder(def.quality);
      cell.title = `${def.name}${def.desc ? `\n${def.desc}` : ''}`;
      if (slot.count > 1) el('span', 'bag-count', cell, String(slot.count));
    }
    const money = byId('money-display');
    if (money) money.textContent = fmtMoney(this.moneyCopper);
  }

  bagIconKeys(): { icon: string; count: number; quality: number; name: string }[] {
    return this.bag.map((b) => {
      const def = itemDef(b.item);
      return { icon: def.icon, count: b.count, quality: def.quality, name: def.name };
    });
  }
}

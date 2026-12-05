import type { Game, System } from '../state/types';
import { RT, byId, el, fmtMoney, dist2D } from './Runtime';
import { iconURL, qualityBorder } from './icons';
import { item as itemDef } from '../data/items';
import {
  consumableFor, consumableIds, isTrainer, isVendor, trainingPlanFor, vendorStockFor,
  type TrainerRank,
} from '../content/vendorApi';

/**
 * THE TRADE WINDOWS — Brother Danil's wagon and Llane Beshere's training yard (lore-quests-npcs lane).
 *
 * Classic splits an NPC interaction in two: the gossip/quest frame (`src/ui/Dialogue.ts`, the ui
 * lane's file) and the merchant or training window on top of it. This file owns the second one. It
 * opens alongside the dialogue for any NPC registered in `src/content/vendorApi.ts`, so a Level-1
 * volunteer gets what the Valley promised in lore §4: buy provisions, sell the junk the mobs drop
 * for copper, pay the warrior trainer for the next rank of an ability.
 *
 * Coin and bag mutations go through the two seams LootSystem exposes (`spendCopper`, `takeFromBag`)
 * plus `grant()` — never by reaching into `bag`/`moneyCopper` from out here, and never by emitting
 * `money.gained` for a SALE, because LootSystem's own listener for that event credits the purse.
 *
 * The stylesheet is injected from here rather than appended to src/ui.css or src/ui/hud2.css: both
 * belong to the ui-hud/collision lane this round, and a window that owns its own CSS cannot collide.
 */
const CLOSE_DISTANCE = 16;

const CSS = `
#trade-window { z-index: 27; }
#trade-window .trade-body { overflow-y: auto; padding: 7px 9px 9px; font-size: 12.5px; }
#trade-window .trade-h {
  margin: 8px 0 4px; font-size: 11px; letter-spacing: .12em; text-transform: uppercase;
  color: #6b5326; border-bottom: 1px solid rgba(107, 83, 38, .45); padding-bottom: 2px;
}
#trade-window .trade-h:first-child { margin-top: 0; }
#trade-window .trade-empty { color: #6f6047; font-style: italic; padding: 2px 2px 4px; }
#trade-window .trade-row {
  display: flex; align-items: center; gap: 7px; width: 100%; text-align: left; cursor: pointer;
  background: rgba(255, 248, 220, .34); border: 1px solid rgba(107, 83, 38, .35); border-radius: 3px;
  padding: 3px 6px; margin: 0 0 3px; font-family: inherit; color: #3a2c16;
}
#trade-window .trade-row:hover { background: rgba(255, 236, 178, .72); border-color: #7a6124; }
#trade-window .trade-row.poor { opacity: .62; }
#trade-window .trade-row.owned { opacity: .8; cursor: default; background: rgba(238, 232, 210, .3); }
#trade-window .trade-icon { width: 30px; height: 30px; flex: 0 0 30px; background-size: contain; }
#trade-window .trade-txt { flex: 1 1 auto; min-width: 0; }
#trade-window .trade-name { font-weight: bold; color: #33260f; }
#trade-window .trade-eff { font-size: 11px; color: #5b4a25; }
#trade-window .trade-cost { flex: 0 0 auto; font-size: 11.5px; color: #4a3a12; white-space: nowrap; }
#trade-window .trade-req { flex: 0 0 auto; font-size: 10.5px; color: #8c2f22; white-space: nowrap; }
#trade-window .trade-purse { font-size: 13px; color: #2f2408; }
#provisions-tray { z-index: 20; }
#provisions-tray .bag-cell { cursor: pointer; }
`;

export class TradeUi implements System {
  name = 'trade';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private npcId: string | null = null;
  private mode: 'vendor' | 'trainer' | null = null;
  private win!: HTMLElement;
  private winTitle!: HTMLElement;
  private winBody!: HTMLElement;
  private tray!: HTMLElement;
  private traySig = '';
  /** trained rows keyed `${npcId}:${ability}#${rank}` — in-session (a page reload re-buys, see report) */
  private trained = new Set<string>();

  init(game: Game): void {
    this.game = game;
    const root = byId('ui-root');
    if (!root) return;

    if (!byId('trade-style')) {
      const style = el('style', undefined, document.head);
      style.id = 'trade-style';
      style.textContent = CSS;
    }

    this.win = el('div', 'panel trade-window hidden', root);
    this.win.id = 'trade-window';
    Object.assign(this.win.style, {
      position: 'absolute', right: '16px', top: '82px', width: '356px',
      maxHeight: '60vh', display: 'flex', flexDirection: 'column',
    } as Partial<CSSStyleDeclaration>);
    this.winTitle = el('div', 'pane-title', this.win, 'Merchant');
    const x = el('button', 'pane-close clickable', this.win, '✕');
    x.addEventListener('click', () => this.close());
    this.winBody = el('div', 'trade-body', this.win);

    this.tray = el('div', 'provisions-tray hidden', root);
    this.tray.id = 'provisions-tray';
    Object.assign(this.tray.style, {
      position: 'absolute', left: '12px', bottom: '86px', display: 'flex', gap: '3px', padding: '3px',
      borderRadius: '4px', background: 'rgba(20, 18, 14, .72)', border: '1px solid #000',
    } as Partial<CSSStyleDeclaration>);

    game.bus.on('interact.npc', (p) => this.open(p.npcId));
    game.bus.on('loot.acquired', () => this.renderTray());
    game.bus.on('quest.turnedIn', () => this.renderTray());
    game.bus.on('levelup', () => { if (this.isOpen && this.mode === 'trainer') this.render(); });
  }

  update(_dt: number, _now: number): void {
    this.renderTray();
    // The window repaints itself when the bag or the purse moves. Without this the Sell pane is a
    // photograph: loot something while you are standing at the wagon and the row you need to sell
    // never appears (found by the lane's own Daytona evidence run — the sell rows were empty after
    // gm.addBag, so a player with a fresh Candle-Singed Pelt had nothing to click).
    if (this.npcId) this.followInventory();
    if (!this.npcId || !this.game.input) return;
    if (this.game.input.pressed('Escape')) { this.close(); return; }
    const npc = RT.npc?.byId(this.npcId);
    const p = this.game.player;
    if (npc && p && dist2D(npc.pos.x, npc.pos.z, p.position.x, p.position.z) > CLOSE_DISTANCE) this.close();
  }

  /** Cheap signature of everything the open pane prints; a change re-renders it. */
  private invSig = '';
  private followInventory(): void {
    const loot = RT.loot;
    const c = RT.combat;
    if (!loot) return;
    const sig = `${loot.moneyCopper}|${c?.level ?? 0}|` + loot.bag.map((b) => `${b.item}:${b.count}`).join(',');
    if (sig === this.invSig) return;
    this.invSig = sig;
    this.render();
  }

  get isOpen(): boolean { return this.npcId !== null; }

  /** Classic opens the merchant/trainer frame ON TOP of the gossip frame, not instead of it. */
  open(npcId: string): void {
    if (!isVendor(npcId) && !isTrainer(npcId)) return;   // plain gossip NPC — Dialogue owns that alone
    this.npcId = npcId;
    this.mode = isVendor(npcId) ? 'vendor' : 'trainer';
    this.winTitle.textContent = this.mode === 'vendor' ? 'Merchant' : 'Training';
    this.win.classList.remove('hidden');
    this.render();
    this.game.bus.emit('sfx', { name: 'window_open' });
  }

  close(): void {
    if (!this.npcId) return;
    this.npcId = null;
    this.mode = null;
    this.win.classList.add('hidden');
    this.game.bus.emit('sfx', { name: 'window_close' });
  }

  private render(): void {
    if (!this.npcId || !this.mode) return;
    this.winBody.innerHTML = '';
    if (this.mode === 'vendor') this.renderVendor(this.npcId);
    else this.renderTrainer(this.npcId);
  }

  // ---------------------------------------------------------------- the wagon

  private renderVendor(npcId: string): void {
    const loot = RT.loot;
    if (!loot) return;

    el('div', 'trade-h', this.winBody, 'Buy');
    const stock = vendorStockFor(npcId);
    if (!stock.length) el('div', 'trade-empty', this.winBody, 'The wagon is bare.');
    for (const offer of stock) {
      const def = itemDef(offer.item);
      const afford = loot.moneyCopper >= offer.cost;
      const row = el('button', `trade-row clickable${afford ? '' : ' poor'}`, this.winBody);
      this.iconCell(row, def.icon, def.quality);
      el('span', 'trade-txt', row, def.name);
      el('span', 'trade-cost', row, fmtMoney(offer.cost));
      row.title = afford ? `${def.name} — ${fmtMoney(offer.cost)}${def.desc ? `\n${def.desc}` : ''}`
        : `You need ${fmtMoney(offer.cost)} for ${def.name}.`;
      row.addEventListener('click', () => this.buy(offer.item, offer.cost));
    }

    el('div', 'trade-h', this.winBody, 'Sell');
    const sellable = loot.bag.filter((s) => !itemDef(s.item).questItem && (itemDef(s.item).value ?? 0) > 0);
    if (!sellable.length) el('div', 'trade-empty', this.winBody, 'Nothing in your bags is worth selling.');
    for (const slot of sellable) {
      const def = itemDef(slot.item);
      const price = def.value ?? 0;
      const row = el('button', 'trade-row clickable', this.winBody);
      this.iconCell(row, def.icon, def.quality);
      el('span', 'trade-txt', row, `${def.name}${slot.count > 1 ? ` ×${slot.count}` : ''}`);
      el('span', 'trade-cost', row, fmtMoney(price));
      row.title = `Sell ${def.name} for ${fmtMoney(price)}.`;
      row.addEventListener('click', () => this.sell(slot.item, price));
    }

    el('div', 'trade-h', this.winBody, 'Your purse');
    el('div', 'trade-purse', this.winBody, fmtMoney(loot.moneyCopper));
  }

  private iconCell(parent: HTMLElement, icon: string, quality: number): void {
    const cell = el('div', 'bag-cell trade-icon', parent);
    cell.style.backgroundImage = `url(${iconURL(icon, 32)})`;
    cell.style.borderColor = qualityBorder(quality);
  }

  private buy(itemId: string, cost: number): void {
    const loot = RT.loot;
    if (!loot) return;
    const def = itemDef(itemId);
    if (!loot.spendCopper(cost)) { this.refuse(`You don't have enough money for ${def.name}.`); this.render(); return; }
    if (!loot.grant(itemId, 1)) {
      loot.moneyCopper += cost;          // the purchase is off, so the coin goes straight back
      loot.refreshBag();
      this.refuse('Your bags are full.');
      this.render();
      return;
    }
    this.game.bus.emit('sfx', { name: 'coins' });
    this.render();
    this.renderTray();
  }

  private sell(itemId: string, price: number): void {
    const loot = RT.loot;
    if (!loot) return;
    const def = itemDef(itemId);
    if (def.questItem) { this.refuse('That belongs in your quest pack.'); return; }
    if (!loot.takeFromBag(itemId, 1)) { this.refuse('You are not carrying that.'); return; }
    // money.gained is the ONE credit path: LootSystem's own listener adds the coin and prints it,
    // so adding moneyCopper here as well would pay every sale twice.
    this.game.bus.emit('money.gained', { copper: price });
    this.game.bus.emit('sfx', { name: 'coins' });
    this.render();
    this.renderTray();
  }

  // ---------------------------------------------------------------- the yard

  private renderTrainer(npcId: string): void {
    const c = RT.combat;
    if (!c) return;
    const rows = trainingPlanFor(npcId);
    if (!rows.length) { el('div', 'trade-empty', this.winBody, 'This trainer has nothing left to teach you.'); return; }
    el('div', 'trade-h', this.winBody, `Training — level ${c.level}`);
    for (const row of rows) {
      const key = this.rankKey(npcId, row);
      const owned = this.trained.has(key);
      const leveled = c.level >= row.level;
      const afford = (RT.loot?.moneyCopper ?? 0) >= row.cost;
      const rowEl = el('button', `trade-row${owned ? ' owned' : ' clickable'}${leveled && afford || owned ? '' : ' poor'}`, this.winBody);
      this.iconCell(rowEl, this.iconForRow(row.ability), 2);
      const txt = el('span', 'trade-txt', rowEl, '');
      el('div', 'trade-name', txt, `${this.abilityName(row.ability)} — Rank ${row.rank}`);
      el('div', 'trade-eff', txt, row.effect);
      el('span', 'trade-cost', rowEl, owned ? 'Known' : fmtMoney(row.cost));
      if (!owned && !leveled) el('span', 'trade-req', rowEl, `Lv ${row.level}`);
      rowEl.title = owned ? 'You already know this rank.'
        : `Train for ${fmtMoney(row.cost)}${leveled ? '' : ` — requires level ${row.level}`}.`;
      if (!owned) rowEl.addEventListener('click', () => this.train(npcId, row));
    }
  }

  private train(npcId: string, row: TrainerRank): void {
    const c = RT.combat;
    const loot = RT.loot;
    if (!c || !loot) return;
    const key = this.rankKey(npcId, row);
    if (this.trained.has(key)) return;
    if (c.level < row.level) { this.refuse(`You must be level ${row.level} to learn that.`); return; }
    if (!loot.spendCopper(row.cost)) { this.refuse("You don't have enough money for that training."); return; }
    this.trained.add(key);
    c.abilityRankBonus[row.ability] = (c.abilityRankBonus[row.ability] ?? 0) + (row.bonus ?? 0);
    this.game.bus.emit('chat', { channel: 'quest', text: `You have learned ${this.abilityName(row.ability)}, Rank ${row.rank}.` });
    this.game.bus.emit('sfx', { name: 'levelup_soft' });
    this.render();
  }

  private rankKey(npcId: string, row: TrainerRank): string { return `${npcId}:${row.ability}#${row.rank}`; }

  private abilityName(id: string): string {
    return RT.combat?.abilityStates().find((s) => s.def.id === id)?.def.name ?? id;
  }

  private iconForRow(ability: string): string {
    return RT.combat?.abilityStates().find((s) => s.def.id === ability)?.def.icon ?? 'aid';
  }

  // ---------------------------------------------------------------- provisions

  /**
   * The little tray of food and drink the player is carrying: click to consume (Classic's
   * right-click equivalent, and the only affordance a headless driver can click too).
   */
  renderTray(): void {
    const loot = RT.loot;
    if (!this.tray || !loot) return;
    const held = consumableIds()
      .map((id) => ({ id, n: loot.bag.filter((b) => b.item === id).reduce((k, b) => k + b.count, 0) }))
      .filter((h) => h.n > 0);
    const sig = held.map((h) => `${h.id}=${h.n}`).join('|');
    if (sig === this.traySig) return;
    this.traySig = sig;
    this.tray.innerHTML = '';
    this.tray.classList.toggle('hidden', held.length === 0);
    for (const h of held) {
      const def = itemDef(h.id);
      const cell = el('button', 'bag-cell clickable', this.tray);
      cell.style.backgroundImage = `url(${iconURL(def.icon, 32)})`;
      cell.style.borderColor = qualityBorder(def.quality);
      cell.title = `${def.name} — click to consume`;
      if (h.n > 1) el('span', 'bag-count', cell, String(h.n));
      cell.addEventListener('click', () => this.consume(h.id));
    }
  }

  /** Eat or drink one: the instant heal plus the Classic Well Fed trickle, straight out of the bag. */
  consume(itemId: string): void {
    const loot = RT.loot;
    const c = RT.combat;
    const fx = consumableFor(itemId);
    if (!loot || !c || !fx) return;
    const def = itemDef(itemId);
    if (!loot.takeFromBag(itemId, 1)) { this.refuse(`You are not carrying any ${def.name}.`); return; }
    const instant = c.heal(fx.heal);
    c.wellFed(fx.hpPerSec, fx.seconds);
    this.game.bus.emit('chat', {
      channel: 'loot',
      text: `You consume ${def.name}${instant > 0 ? ` and recover ${instant} health.` : '.'}`,
    });
    this.game.bus.emit('sfx', { name: 'heal' });
    const p = this.game.player;
    if (p) RT.floaters?.spawn(`+${Math.max(1, Math.round(fx.hpPerSec * fx.seconds))}`, { x: p.position.x, y: p.position.y + 2.3, z: p.position.z }, 'xp');
    this.renderTray();
    if (this.isOpen) this.render();
  }

  private refuse(text: string): void {
    // 'system' is the only channel a refused purchase belongs in: quieter notice channels are the
    // ui lane's routing decision (docs/QA_ROUND3_FEEDBACK.md §6), not this window's.
    this.game.bus.emit('chat', { channel: 'system', text });
    this.game.bus.emit('sfx', { name: 'error' });
  }
}

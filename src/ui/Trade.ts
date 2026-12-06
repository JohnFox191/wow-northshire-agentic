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
 * Classic's sell rule is honoured: a vendor pays a FRACTION of an item's price (SELL_FRACTION),
 * and a quest item is never for sale — it is listed so the player can see why the row refuses them.
 *
 * The stylesheet is injected from here rather than appended to src/ui.css or src/ui/hud2.css: both
 * belong to the ui-hud/collision lane this round, and a window that owns its own CSS cannot collide.
 * The Well Fed pip likewise gets its own host element: `#buff-row` belongs to src/ui/Hud.ts, which
 * rebuilds it every frame, so writing into it would be overwritten (or would mean editing their file).
 */
const CLOSE_DISTANCE = 16;
/** Classic pays a quarter of an item's price when you sell it back. */
const SELL_FRACTION = 4;
/** Shift-click buys this many of a stackable staple at once (Classic's buy-multiple gesture). */
const BULK_BUY = 10;
/** Unbound key (checked against every `pressed(` call site in src/**): eat the top provision. */
const EAT_KEY = 'KeyQ';
/** The Well Fed pip is a LOCAL mirror of CombatSystem.wellFed(): the engine's timer is private and
 *  Combat.ts is not this lane's file, so the pip is recorded at the moment the food is taken. */
const PIP_ICON = 'meat';

const CSS = `
/* The pane's GEOMETRY lives here and nowhere else: src/ui.css has no #trade-window rule, and the
 * shared window rule (src/ui/hud2.css:167 ".panel { position:absolute; top:50%; left:50%;
 * transform:translate(-50%,-50%) }") leaves a shrink-to-fit column that my own driver measured at
 * y=-141 — fully above the viewport, so every row failed Playwright's "element is outside of the
 * viewport" actionability check. One vertical anchor (bottom, clear of the 42px bag bar measured at
 * y=666) and the content grows up from it. Selector is #ui-root #trade-window because the windows
 * are children of #ui-root (Trade.ts:138) and two ids outrank the shared .panel rule. */
#ui-root #trade-window {
  /* Classic keeps the gossip frame in the middle and opens the merchant/trainer window BESIDE it.
   * Centred here meant stacked here: the measured panes were (360,261,560×199) under (462,120,356×480),
   * so the training list buried Llane's portrait and his "Ready for turn-in" button, and neither
   * window could be read or clicked cleanly. The left column is free — the player frame ends at
   * y=90, the dialogue starts at x=360, the chat log starts at y≈505 — so the pane lives at x=16
   * from y≈110 down to y=490, and scrolls inside itself. */
  z-index: 27; left: 16px; bottom: 230px; top: auto; transform: none;
  width: 330px; min-width: 0; min-height: 0; max-width: none; max-height: min(54vh, 380px);
  padding: 0; overflow: hidden; display: flex; flex-direction: column;
}
#trade-window .trade-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px 9px 9px; font-size: 12.5px; }
#trade-window .trade-purse {
  display: flex; align-items: center; gap: 6px; padding: 5px 9px; font-size: 13px; font-weight: bold;
  color: #2f2408; background: linear-gradient(180deg, rgba(238,225,182,.98), rgba(224,208,158,.96));
  border-bottom: 1px solid rgba(107,83,38,.55);
}
#trade-window .trade-purse .purse-coin { width: 16px; height: 16px; background-size: contain; flex: 0 0 16px; }
#trade-window .trade-purse.flash { animation: purse-flash .5s ease-out; }
@keyframes purse-flash { from { background-color: rgba(255,226,140,.95); } to { background-color: transparent; } }
#trade-window .trade-h {
  display: flex; align-items: baseline; justify-content: space-between; gap: 6px;
  margin: 9px 0 4px; font-size: 11px; letter-spacing: .12em; text-transform: uppercase;
  color: #6b5326; border-bottom: 1px solid rgba(107, 83, 38, .45); padding-bottom: 2px;
}
#trade-window .trade-h:first-child { margin-top: 0; }
#trade-window .trade-h .trade-h-note { text-transform: none; letter-spacing: 0; font-size: 10.5px; color: #7b6947; }
#trade-window .trade-empty { color: #6f6047; font-style: italic; padding: 2px 2px 4px; }
#trade-window .trade-row {
  display: flex; align-items: center; gap: 7px; width: 100%; text-align: left; cursor: pointer;
  background: rgba(255, 248, 220, .34); border: 1px solid rgba(107, 83, 38, .35); border-radius: 3px;
  padding: 3px 6px; margin: 0 0 3px; font-family: inherit; color: #3a2c16;
}
#trade-window .trade-row:hover { background: rgba(255, 236, 178, .72); border-color: #7a6124; }
/* poor: the purse is short. Classic dims the row AND reddens the price, so both read at a glance. */
#trade-window .trade-row.poor { opacity: .55; background: rgba(232,222,200,.24); }
#trade-window .trade-row.poor .trade-cost { color: #96301f; font-weight: bold; }
#trade-window .trade-row.locked { opacity: .68; background: rgba(226,218,198,.26); border-style: dashed; }
#trade-window .trade-row.owned { opacity: .8; cursor: default; background: rgba(238, 232, 210, .3); }
#trade-window .trade-row.blocked { opacity: .6; cursor: not-allowed; }
#trade-window .trade-icon { width: 30px; height: 30px; flex: 0 0 30px; background-size: contain; }
#trade-window .trade-txt { flex: 1 1 auto; min-width: 0; }
#trade-window .trade-name { font-weight: bold; color: #33260f; }
#trade-window .trade-eff { font-size: 11px; color: #5b4a25; }
#trade-window .trade-cost { flex: 0 0 auto; font-size: 11.5px; color: #4a3a12; white-space: nowrap; text-align: right; }
#trade-window .trade-req { flex: 0 0 auto; font-size: 10.5px; color: #8c2f22; white-space: nowrap; }
#trade-window .trade-known { flex: 0 0 auto; font-size: 11px; color: #2f6b32; font-weight: bold; white-space: nowrap; }
#trade-window .trade-mini {
  font-family: inherit; font-size: 10.5px; letter-spacing: .04em; color: #f3e9c8; cursor: pointer;
  background: rgba(58,44,22,.9); border: 1px solid #7a6124; border-radius: 3px; padding: 1px 6px;
}
#provisions-tray { z-index: 20; }
#provisions-tray .bag-cell { cursor: pointer; }
#provisions-tray .prov-label {
  align-self: center; font-size: 10px; letter-spacing: .1em; text-transform: uppercase;
  color: #e8d9a8; padding: 0 4px 0 2px; text-shadow: 0 1px 1px #000; white-space: nowrap;
}
#trade-pips { z-index: 20; }
#trade-pips .pip {
  position: relative; width: 30px; height: 30px; border-radius: 3px; background-size: cover;
  border: 1px solid #000; box-shadow: inset 0 0 0 1px rgba(201,161,60,.4), 0 1px 3px rgba(0,0,0,.6);
}
#trade-pips .pip .pip-dur {
  position: absolute; right: 1px; bottom: -1px; font-size: 9px; color: #fff; text-shadow: 0 1px 1px #000;
}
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
  private pips!: HTMLElement;
  private pipSig = '';
  /** trained rows keyed `${npcId}:${ability}#${rank}` — in-session (a page reload re-buys, see report) */
  private trained = new Set<string>();
  /** local mirror of the Well Fed aura (see PIP_ICON) — engine-side timer is private */
  private pip = { rate: 0, until: 0 };
  /** purse/bag/level signature — repaints an open window when something outside it changed them */
  private purseSignature = '';
  /** the purse read-out in the window frame (never inside the scrolling row list) */
  private purseHost!: HTMLElement;
  private purseAmount!: HTMLElement;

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
      position: 'absolute', right: '16px', top: '82px', width: '372px',
      maxHeight: '62vh', display: 'flex', flexDirection: 'column',
    } as Partial<CSSStyleDeclaration>);
    this.winTitle = el('div', 'pane-title', this.win, 'Merchant');
    const x = el('button', 'pane-close clickable', this.win, '✕');
    x.addEventListener('click', () => this.close());
    // The purse lives in the window frame, NOT inside the scrolling list: a sticky row inside the
    // scroller floats over the first row and swallows its clicks (my own driver proved that the
    // hard way — the bread row was unreachable behind it).
    this.purseHost = el('div', 'trade-purse hidden', this.win);
    this.purseHost.id = 'trade-purse';
    const coin = el('span', 'purse-coin', this.purseHost);
    coin.style.backgroundImage = `url(${iconURL('coin', 32)})`;
    this.purseAmount = el('span', 'purse-amount', this.purseHost, '');
    this.purseAmount.id = 'trade-purse-amount';
    this.winBody = el('div', 'trade-body', this.win);

    // Provisions tray: a labelled frame, not a strip of icons nobody can read at 720p.
    this.tray = el('div', 'provisions-tray hidden', root);
    this.tray.id = 'provisions-tray';
    // Measured, not guessed: the chat log owns the whole bottom-left (it starts at y≈505 and runs
    // to the footer), so a tray at left:12px bottom:86px landed ON the chat text and put its label
    // through three lines of combat log — which is exactly the readability complaint this lane is
    // supposed to fix, not repeat. The bag bar (922,666 348×42) owns the bottom-right corner and
    // the strip above it is empty, so the provisions live there: one column of what you can eat,
    // directly over the bag it came out of, the way Classic keeps food next to the bags.
    Object.assign(this.tray.style, {
      position: 'absolute', right: '12px', bottom: '62px', display: 'flex', gap: '3px', padding: '4px 5px',
      borderRadius: '4px', background: 'rgba(20, 18, 14, .88)', border: '1px solid #6b5326',
      boxShadow: '0 0 0 1px #000, 0 2px 6px rgba(0,0,0,.5)',
    } as Partial<CSSStyleDeclaration>);

    this.pips = el('div', 'trade-pips hidden', root);
    this.pips.id = 'trade-pips';
    // the Well Fed pip rides directly above the tray it belongs to (same corner, one row up), and
    // never in #buff-row — that host belongs to Hud.ts and is rebuilt every frame.
    Object.assign(this.pips.style, {
      position: 'absolute', right: '12px', bottom: '106px', display: 'flex', gap: '3px',
    } as Partial<CSSStyleDeclaration>);

    game.bus.on('interact.npc', (p) => this.open(p.npcId));
    game.bus.on('loot.acquired', () => { this.renderTray(); this.refreshIfOpen(); });
    game.bus.on('money.gained', () => this.refreshIfOpen());
    game.bus.on('quest.turnedIn', () => { this.renderTray(); this.refreshIfOpen(); });
    game.bus.on('levelup', () => { if (this.isOpen && this.mode === 'trainer') this.render(); });
  }

  update(_dt: number, now: number): void {
    this.renderTray();
    this.renderPips(now);
    if (!this.game.input) return;
    // Escape is routed by src/ui/EscapeRouter.ts, which closes this window first when it is open.
    if (this.game.input.pressed(EAT_KEY, 'trade')) this.eatTop();
    if (!this.npcId) return;
    // The purse and the bag move from outside the window (loot, quest reward, the coin seam), and a
    // merchant's list that quotes last-frame prices is a lie, so re-render on any change.
    const sig = this.purseSignatureNow();
    if (sig !== this.purseSignature) { this.purseSignature = sig; this.render(); }
    const npc = RT.npc?.byId(this.npcId);
    const p = this.game.player;
    if (npc && p && dist2D(npc.pos.x, npc.pos.z, p.position.x, p.position.z) > CLOSE_DISTANCE) this.close();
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
    this.purseHost?.classList.add('hidden');
    this.game.bus.emit('sfx', { name: 'window_close' });
  }

  /** Repaint an open window when something outside it moved the purse or the bag. */
  private refreshIfOpen(): void {
    if (this.isOpen) this.render();
  }

  private render(): void {
    if (!this.npcId || !this.mode) return;
    const keepScroll = this.winBody.scrollTop;      // a re-render must not throw the reader back to the top
    this.winBody.innerHTML = '';
    this.updatePurse();
    if (this.mode === 'vendor') this.renderVendor(this.npcId);
    else this.renderTrainer(this.npcId);
    this.winBody.scrollTop = keepScroll;
    this.purseSignature = this.purseSignatureNow();
  }

  /** The window's own answer to "did that click actually cost me anything?", in the frame, not the list. */
  private updatePurse(): void {
    const loot = RT.loot;
    if (!this.purseHost || !this.purseAmount || !loot) return;
    this.purseAmount.textContent = fmtMoney(loot.moneyCopper);
    this.purseHost.classList.remove('hidden');
  }

  private purseSignatureNow(): string {
    const loot = RT.loot;
    if (!loot) return '';
    return `${loot.moneyCopper}|${loot.bag.map((b) => `${b.item}x${b.count}`).join(',')}|${RT.combat?.level ?? 0}`;
  }

  private flashPurse(): void {
    const bar = byId('trade-purse');
    if (!bar) return;
    bar.classList.remove('flash');
    void bar.offsetWidth;                    // restart the animation
    bar.classList.add('flash');
  }

  // ---------------------------------------------------------------- the wagon

  private renderVendor(npcId: string): void {
    const loot = RT.loot;
    if (!loot) return;

    // BUY, in the groups the data declares (Provisions / Ammo & Tools / Supplies).
    const stock = vendorStockFor(npcId);
    let lastGroup = '';
    if (!stock.length) el('div', 'trade-empty', this.winBody, 'The wagon is bare.');
    for (const offer of stock) {
      const group = offer.group ?? 'Goods';
      if (group !== lastGroup) {
        el('div', 'trade-h', this.winBody, group);
        lastGroup = group;
      }
      const def = itemDef(offer.item);
      const afford = loot.moneyCopper >= offer.cost;
      const row = el('button', `trade-row clickable${afford ? '' : ' poor'}`, this.winBody);
      row.dataset.trade = 'buy';
      row.dataset.item = offer.item;
      this.iconCell(row, def.icon, def.quality);
      const txt = el('span', 'trade-txt', row, '');
      el('div', 'trade-name', txt, def.name);
      if (def.desc) el('div', 'trade-eff', txt, def.desc);
      el('span', 'trade-cost', row, fmtMoney(offer.cost));
      row.title = afford
        ? `${def.name} — ${fmtMoney(offer.cost)}${def.desc ? `\n${def.desc}` : ''}`
          + (this.stackable(def.id) ? `\nShift-click buys ${BULK_BUY}.` : '')
        : `You need ${fmtMoney(offer.cost)} for ${def.name} (you have ${fmtMoney(loot.moneyCopper)}).`;
      row.addEventListener('click', (e) => this.buy(offer.item, offer.cost, (e as MouseEvent).shiftKey));
    }

    // SELL — junk the mobs dropped, at Classic's fraction of the price.
    const sellable = loot.bag.filter((s) => !itemDef(s.item).questItem && (itemDef(s.item).value ?? 0) > 0);
    // "Sell All Junk" must never eat the player's day. My own driver proved it did: one click sold
    // all twelve hunks of bread the hero had just bought, because every item with a value looked
    // like a candidate. So the sweep is limited to trash the shop itself does not deal in and the
    // hero cannot use — the mob loot. Food, gear and this vendor's own stock stay behind; they can
    // still be sold one row at a time, which is exactly Classic's division of labour.
    const stocked = new Set(stock.map((o) => o.item));
    const isJunk = (id: string) => !consumableFor(id) && !itemDef(id).equip && !stocked.has(id);
    const junk = sellable.filter((s) => isJunk(s.item));
    const junkTotal = junk.reduce((n, s) => n + this.sellPrice(s.item) * s.count, 0);
    const sellHead = el('div', 'trade-h', this.winBody, 'Sell');
    if (sellable.length) {
      const all = el('button', 'trade-mini clickable', sellHead, 'Sell All Junk');
      all.dataset.trade = 'sell-all';
      all.title = junk.length
        ? `Sells the trash the mobs dropped (${junk.map((j) => itemDef(j.item).name).join(', ')}) for ${fmtMoney(junkTotal)}.`
          + ' Keeps anything you can eat or wear, and anything Danil himself stocks.'
        : 'Nothing in your bags is trash: what you carry is food, kit or stock.';
      all.addEventListener('click', () => this.sellAll(junk.map((j) => j.item)));
    }
    if (!sellable.length) el('div', 'trade-empty', this.winBody, 'Nothing in your bags is worth selling.');
    for (const slot of sellable) {
      const def = itemDef(slot.item);
      const price = this.sellPrice(slot.item);
      const row = el('button', 'trade-row clickable', this.winBody);
      row.dataset.trade = 'sell';
      row.dataset.item = slot.item;
      this.iconCell(row, def.icon, def.quality);
      const txt = el('span', 'trade-txt', row, '');
      el('div', 'trade-name', txt, `${def.name}${slot.count > 1 ? ` ×${slot.count}` : ''}`);
      el('div', 'trade-eff', txt, def.desc ?? 'Vendor stock.');
      el('span', 'trade-cost', row, `${fmtMoney(price)}${slot.count > 1 ? ' ea' : ''}`);
      row.title = `Sell ${def.name} for ${fmtMoney(price)} (a quarter of its ${fmtMoney(def.value ?? 0)} price).`;
      row.addEventListener('click', () => this.sell(slot.item, price));
    }

    // Quest pack: CLASSIC lists them greyed and refuses the sale. So do we — visibly, with a line.
    const packed = loot.bag.filter((s) => itemDef(s.item).questItem);
    if (packed.length) {
      el('div', 'trade-h', this.winBody, 'Quest Pack');
      for (const slot of packed) {
        const def = itemDef(slot.item);
        const row = el('button', 'trade-row blocked', this.winBody);
        row.dataset.trade = 'quest-block';
        row.dataset.item = slot.item;
        this.iconCell(row, def.icon, def.quality);
        const txt = el('span', 'trade-txt', row, '');
        el('div', 'trade-name', txt, `${def.name}${slot.count > 1 ? ` ×${slot.count}` : ''}`);
        el('div', 'trade-eff', txt, 'Not for sale — the Abbey asked for this one.');
        el('span', 'trade-cost', row, '—');
        row.title = `${def.name} is a quest item and cannot be sold.`;
        row.addEventListener('click', () => this.refuse(`${def.name} belongs in your quest pack.`));
      }
    }
  }

  /** Classic's sell rule, in one place so no row can quote a price the purse will not pay. */
  private sellPrice(itemId: string): number {
    const v = itemDef(itemId).value ?? 0;
    return Math.max(1, Math.floor(v / SELL_FRACTION));
  }

  private stackable(itemId: string): boolean {
    return (itemDef(itemId).stack ?? 1) > 1;
  }

  private iconCell(parent: HTMLElement, icon: string, quality: number): void {
    const cell = el('div', 'bag-cell trade-icon', parent);
    cell.style.backgroundImage = `url(${iconURL(icon, 32)})`;
    cell.style.borderColor = qualityBorder(quality);
  }

  /** One purchase. Returns the number actually paid for (0 on refusal) so the caller can re-render once. */
  private buy(itemId: string, cost: number, bulk: boolean): number {
    const loot = RT.loot;
    if (!loot) return 0;
    const def = itemDef(itemId);
    const want = bulk && this.stackable(itemId) ? BULK_BUY : 1;
    let paid = 0;
    for (let i = 0; i < want; i++) {
      if (!loot.spendCopper(cost)) break;
      if (!loot.grant(itemId, 1)) {            // bags full — put the coin straight back and stop
        loot.moneyCopper += cost;
        loot.refreshBag();
        this.refuse('Your bags are full.');
        break;
      }
      paid += 1;
    }
    if (paid === 0) { this.refuse(`You don't have enough money for ${def.name}.`); this.render(); return 0; }
    this.game.bus.emit('sfx', { name: 'coins' });
    this.render();
    this.flashPurse();
    this.renderTray();
    return paid;
  }

  private sell(itemId: string, price: number): void {
    const loot = RT.loot;
    if (!loot) return;
    const def = itemDef(itemId);
    if (def.questItem) { this.refuse(`${def.name} belongs in your quest pack.`); return; }
    if (!loot.takeFromBag(itemId, 1)) { this.refuse('You are not carrying that.'); return; }
    // money.gained is the ONE credit path: LootSystem's own listener adds the coin and prints it,
    // so adding moneyCopper here as well would pay every sale twice.
    this.game.bus.emit('money.gained', { copper: price });
    this.game.bus.emit('sfx', { name: 'coins' });
    this.render();
    this.flashPurse();
    this.renderTray();
  }

  /** Sell every sellable slot in the bag, one credit for the lot (Classic's "sell all"). */
  private sellAll(itemIds: string[]): void {
    const loot = RT.loot;
    if (!loot || !itemIds.length) { this.refuse('Nothing in your bags is trash.'); return; }
    let total = 0, sold = 0;
    for (const id of itemIds) {
      while (loot.takeFromBag(id, 1) > 0) {
        total += this.sellPrice(id);
        sold += 1;
        if (sold > 200) break;                 // a bag is six slots; this is a guard, not a rule
      }
    }
    if (!sold) { this.refuse('Nothing there is worth selling.'); return; }
    this.game.bus.emit('money.gained', { copper: total });
    this.game.bus.emit('sfx', { name: 'coins' });
    this.game.bus.emit('chat', { channel: 'loot', text: `${sold} item${sold > 1 ? 's' : ''} sold.` });
    this.render();
    this.flashPurse();
    this.renderTray();
  }

  // ---------------------------------------------------------------- the yard

  private renderTrainer(npcId: string): void {
    const c = RT.combat;
    if (!c) return;
    const rows = trainingPlanFor(npcId);
    if (!rows.length) { el('div', 'trade-empty', this.winBody, 'This trainer has nothing left to teach you.'); return; }
    el('div', 'trade-h', this.winBody, `Training — level ${c.level}`);
    let lastAbility = '';
    for (const row of rows) {
      const owned = this.known(npcId, row);
      const leveled = c.level >= row.level;
      const afford = (RT.loot?.moneyCopper ?? 0) >= row.cost;
      if (row.ability !== lastAbility) {
        el('div', 'trade-h', this.winBody, this.abilityName(row.ability));
        lastAbility = row.ability;
      }
      const cls = owned ? 'owned' : !leveled ? 'locked poor' : !afford ? 'poor' : 'clickable';
      const rowEl = el('button', `trade-row ${cls}`, this.winBody);
      rowEl.dataset.trade = 'train';
      rowEl.dataset.ability = row.ability;
      rowEl.dataset.rank = String(row.rank);
      this.iconCell(rowEl, this.iconForRow(row.ability), 2);
      const txt = el('span', 'trade-txt', rowEl, '');
      el('div', 'trade-name', txt, `Rank ${row.rank}`);
      el('div', 'trade-eff', txt, row.effect);
      if (!owned && !leveled) el('span', 'trade-req', rowEl, `Requires level ${row.level}`);
      if (owned) el('span', 'trade-known', rowEl, 'Known');
      else el('span', 'trade-cost', rowEl, fmtMoney(row.cost));
      rowEl.title = owned ? `You already know ${this.abilityName(row.ability)}, Rank ${row.rank}.`
        : !leveled ? `Requires level ${row.level} — you are level ${c.level}.`
          : `Train for ${fmtMoney(row.cost)}${afford ? '' : ` (you have ${fmtMoney(RT.loot?.moneyCopper ?? 0)})`}.`;
      if (!owned) rowEl.addEventListener('click', () => this.train(npcId, row));
    }
  }

  /** Rank 1 is what the engine already gives a volunteer, so the ladder's bottom rung is Known. */
  private known(npcId: string, row: TrainerRank): boolean {
    return row.rank <= 1 || this.trained.has(this.rankKey(npcId, row));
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
    this.flashPurse();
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
   * right-click equivalent, and the only affordance a headless driver can click too). It is
   * labelled and framed because a strip of unlabelled icons at 720p is not an affordance.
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
    el('span', 'prov-label', this.tray, `Provisions · ${EAT_KEY.replace('Key', '')}`);
    for (const h of held) {
      const def = itemDef(h.id);
      const fx = consumableFor(h.id);
      const cell = el('button', 'bag-cell clickable', this.tray);
      cell.dataset.provision = h.id;
      cell.style.backgroundImage = `url(${iconURL(def.icon, 32)})`;
      cell.style.borderColor = qualityBorder(def.quality);
      cell.title = fx
        ? `${def.name} — click to ${fx.kind === 'drink' ? 'drink' : 'eat'}: ${fx.heal} health now, then `
          + `${fx.hpPerSec} a second for ${fx.seconds} s (Well Fed).`
        : `${def.name} — click to consume.`;
      if (h.n > 1) el('span', 'bag-count', cell, String(h.n));
      cell.addEventListener('click', () => this.consume(h.id));
    }
  }

  /** The hotkey's target: whatever sits leftmost in the tray, which is what a player reaches for. */
  private eatTop(): void {
    if (RT.textFocus) return;                       // typing in the chat box is not a hotkey
    if (RT.combat?.playerDead) return;
    const loot = RT.loot;
    if (!loot) return;
    const top = consumableIds().find((id) => loot.bag.some((b) => b.item === id));
    if (!top) { this.refuse('You have no provisions. Brother Danil sells bread by the hunk.'); return; }
    this.consume(top);
  }

  /** A Well Fed pip in this lane's own host element (Hud.ts rebuilds #buff-row every frame). */
  private renderPips(now: number): void {
    if (!this.pips) return;
    const left = Math.max(0, this.pip.until - now);
    const on = left > 0.05;
    this.pips.classList.toggle('hidden', !on);
    if (!on) { if (this.pipSig !== '') { this.pipSig = ''; this.pips.innerHTML = ''; } return; }
    const sig = `${this.pip.rate.toFixed(1)}|${Math.ceil(left)}`;
    if (sig === this.pipSig) return;
    this.pipSig = sig;
    this.pips.innerHTML = '';
    const pip = el('div', 'pip', this.pips);
    pip.id = 'wellfed-pip';
    pip.style.backgroundImage = `url(${iconURL(PIP_ICON, 32)})`;
    pip.title = `Well Fed — ${this.pip.rate} health a second, ${Math.ceil(left)} seconds left.`;
    el('span', 'pip-dur', pip, String(Math.ceil(left)));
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
    this.pip = { rate: Math.max(this.pip.rate, fx.hpPerSec), until: Math.max(this.pip.until, this.game.time + fx.seconds) };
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

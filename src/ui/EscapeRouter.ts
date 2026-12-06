import type { Game, System } from '../state/types';
import type { Hud } from './Hud';
import type { TradeUi } from './Trade';
import type { Dialogue } from './Dialogue';
import type { QuestLog } from './QuestLog';
import type { BigMap } from './BigMap';
import type { LootSystem } from '../combat/Loot';

/** One dismissible window: "is it up?" and "put it away", nothing else. */
export interface Pane {
  readonly name: string;
  isOpen(): boolean;
  close(): void;
}

/**
 * THE owner of Escape.
 *
 * The keyboard contract (src/core/Input.ts, CONTRACT PATCH 3H / AUDIT_CONTRACT P0-2) allows exactly
 * one consumer to take a shared key destructively. Escape had six interested parties and no owner:
 * `Hud.update` (registered first) took it untagged, so `Trade`'s correctly-tagged read, `Dialogue`'s
 * untagged read, and the bag / quest log / map never saw the key — measured on main, one Escape with
 * any window open opened the Options menu ON TOP of it and left the window behind, which is why a
 * player cannot dismiss a merchant window with Escape at all.
 *
 * So the key gets one reader here, and this reader decides policy instead of racing:
 *  1. `peekPressed` — non-destructive — so the decision is made before anybody acts;
 *  2. the TOPMOST open window closes (the order below is the z-order policy, stated in one place);
 *  3. with nothing open, Escape keeps its shipped behaviour of toggling the Options menu;
 *  4. the press is then consumed destructively, so a pane that later grows its own Escape read
 *     cannot double-act on a key that has already been spent.
 *
 * Registered ahead of every UI system in src/main.ts for the same reason.
 */
export class EscapeRouter implements System {
  readonly name = 'escape-router';

  /** Most modal first. A pane the player is transacting with beats a pane they are reading. */
  private readonly panes: readonly Pane[];

  constructor(private readonly game: Game, handles: {
    hud: Hud; trade: TradeUi; dialogue: Dialogue; questLog: QuestLog; bigMap: BigMap; loot: LootSystem;
  }) {
    const { hud, trade, dialogue, questLog, bigMap, loot } = handles;
    this.panes = [
      { name: 'trade', isOpen: () => trade.isOpen, close: () => trade.close() },
      { name: 'dialogue', isOpen: () => dialogue.isOpen, close: () => dialogue.close() },
      { name: 'loot', isOpen: () => loot.lootOpen, close: () => loot.closeLoot() },
      { name: 'questlog', isOpen: () => questLog.open, close: () => questLog.setOpen(false) },
      { name: 'bigmap', isOpen: () => bigMap.open, close: () => bigMap.setOpen(false) },
      { name: 'bag', isOpen: () => loot.bagOpen, close: () => loot.toggleBag() },
    ];
    this.hud = hud;
  }

  private readonly hud: Hud;

  update(): void {
    const inp = this.game.input;
    if (!inp.peekPressed('Escape')) return;
    const top = this.panes.find((p) => p.isOpen());
    inp.pressed('Escape');                       // spent: one key, one action, one owner
    if (top) top.close();
    else this.hud.toggleMenu();
  }
}

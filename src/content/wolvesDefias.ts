import { registerLoreChain } from './registry';

/**
 * CHAIN: Eagan Peltskinner → Wolves Across the Border · Brotherhood of Thieves → Bounty on
 * Garrick Padfoot (docs/LORE_AND_REFERENCES.md §5, quest ids 5261 / 33 / 18 / 6).
 *
 * OWNED BY the lore-quests-npcs L3 worker `quest-wolves-defias`. Nothing outside this file
 * (and playtests/round3/quest-wolves-defias/) is yours to edit; the quests already shipped in
 * data/quests.ts, so what lands here is ADDITIVE content: extra wolf packs west of the Abbey,
 * the Defias gang around the vineyard shack, any new item/spawn/patrol you need.
 */
registerLoreChain({
  key: 'wolves-defias',
});

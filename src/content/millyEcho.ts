import { registerLoreChain } from './registry';

/**
 * CHAIN: Investigate Echo Ridge → Skirmish at Echo Ridge (ids 15 / 21) and the vineyard side of
 * Milly Osworth → Milly's Harvest (ids 3903 / 3904). Canon: docs/LORE_AND_REFERENCES.md §5.
 *
 * OWNED BY the lore-quests-npcs L3 worker `quest-milly-echo`. Your files are this one plus
 * src/data/harvestCrates.ts (grape-crate placement) and playtests/round3/quest-milly-echo/.
 * The mine's world/collision code belongs to the fix-loot-quests-mine lane this round — you make
 * the CHAIN playable and readable, not the cave geometry.
 */
registerLoreChain({
  key: 'milly-echo',
});

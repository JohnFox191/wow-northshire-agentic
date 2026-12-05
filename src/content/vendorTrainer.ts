import type { ItemDef } from '../state/types';
import { registerLoreChain } from './registry';
import { registerConsumable, registerTrainingPlan, registerVendorStock } from './vendorApi';

/**
 * CHAIN: the Abbey's trade line — Brother Danil's general-goods wagon and Llane Beshere's
 * warrior training (docs/LORE_AND_REFERENCES.md §4: Danil "spring water, rations, reagents";
 * Llane "Simple Letter (L3, 130 XP)" + warrior training).
 *
 * OWNED BY the lore-quests-npcs L3 worker `npcs-vendor-trainer`, together with src/ui/VendorTrainer.ts
 * and src/entities/Npc.ts. What is registered here is DATA: what the wagons carry and what the
 * trainer sells. The panels read it through src/content/vendorApi.ts.
 *
 * Baseline already wired so the build is never without a vendor: two Classic staples and one
 * rank-2 warrior training. Extend freely — do not move the registration calls elsewhere.
 */
const PROVISIONS: Record<string, ItemDef> = {
  refreshing_spring_water: {
    id: 'refreshing_spring_water',
    name: 'Refreshing Spring Water',
    icon: 'potion',
    quality: 1,
    stack: 5,
    value: 10,
    desc: 'Drawn from the Northshire well. Restores health over a few moments after drinking.',
  },
  hard_bread: {
    id: 'hard_bread',
    name: 'Hard Bread',
    icon: 'meat',
    quality: 1,
    stack: 5,
    value: 14,
    desc: 'The abbey loaf. Keeps for a season and settles a soldier\'s stomach.',
  },
};

registerLoreChain({
  key: 'vendor-trainer',
  items: PROVISIONS,
});

// Brother Danil's wagon, west courtyard (lore §4 — general goods).
registerVendorStock('danil', [
  { item: 'hard_bread', cost: 14, group: 'Provisions' },
  { item: 'refreshing_spring_water', cost: 10, group: 'Provisions' },
]);

// What eating or drinking them does. Classic's food/drink are a small instant plus the
// Well Fed trickle; these are the Level-1 staples, so both are tuned under one Bandage.
registerConsumable('hard_bread', { kind: 'food', heal: 6, hpPerSec: 1.6, seconds: 12 });
registerConsumable('refreshing_spring_water', { kind: 'drink', heal: 4, hpPerSec: 1.2, seconds: 10 });

// Llane Beshere, hall-of-arms porch (lore §4 — warrior trainer). Rank 1 is what every
// volunteer already knows; these rows are the paid upgrades, gated by level like Classic.
registerTrainingPlan('llane', [
  { ability: 'healing_aid', rank: 2, level: 2, cost: 150, effect: 'Bandage heals an extra 12 health.', bonus: 12 },
  { ability: 'rend', rank: 2, level: 3, cost: 250, effect: 'Rend bleeds for 5 damage per second.', bonus: 2 },
  { ability: 'heroic_strike', rank: 2, level: 4, cost: 400, effect: 'Heroic Strike adds an extra 3 damage.', bonus: 3 },
]);

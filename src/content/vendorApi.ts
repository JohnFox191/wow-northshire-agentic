/**
 * VENDOR / TRAINER DATA CONTRACT (lore-quests-npcs lane, frozen seam).
 *
 * `src/content/vendorTrainer.ts` REGISTERS stock and training rows here; `src/ui/VendorTrainer.ts`
 * RENDERS them. Keeping the two sides behind these two maps is what lets the vendor window exist
 * without either file editing src/combat/Loot.ts (the loot lane's) or src/ui/Hud.ts (the ui lane's):
 * the panel talks to `RT.loot.spendCopper()` / `RT.loot.takeFromBag()` / `RT.loot.grant()`, which
 * are the only bag-and-coin mutations this lane is allowed to ask for.
 *
 * Money is copper integers, as everywhere in this build (`fmtMoney` formats it as g/s/c).
 * Classic rules the panel follows: an item's `value` is its BUY price; selling pays a quarter.
 */
export interface VendorOffer {
  /** item id (must exist in data/items.ts or in this lane's chain `items`) */
  item: string;
  /** buy price in copper */
  cost: number;
  /** 'food' | 'drink' | 'gear' | 'reagent' — drives the section header in the window */
  group?: string;
}

const STOCK: Record<string, VendorOffer[]> = {};

export function registerVendorStock(npcId: string, offers: VendorOffer[]): void {
  STOCK[npcId] = [...(STOCK[npcId] ?? []), ...offers];
}

export function vendorStockFor(npcId: string): VendorOffer[] {
  return STOCK[npcId] ?? [];
}

export function isVendor(npcId: string): boolean {
  return (STOCK[npcId]?.length ?? 0) > 0;
}

/** What eating or drinking an item actually does (Classic food/drink = heal over time + a small instant). */
export interface ConsumableEffect {
  kind: 'food' | 'drink';
  /** instant health restored on the first tick */
  heal: number;
  /** health per second for `seconds` — the Classic "Well Fed" aura */
  hpPerSec: number;
  seconds: number;
}

const CONSUMABLES: Record<string, ConsumableEffect> = {};

export function registerConsumable(itemId: string, effect: ConsumableEffect): void {
  CONSUMABLES[itemId] = effect;
}

export function consumableFor(itemId: string): ConsumableEffect | undefined {
  return CONSUMABLES[itemId];
}

/** Every registered consumable id, in registration order (the provisions tray iterates this). */
export function consumableIds(): string[] {
  return Object.keys(CONSUMABLES);
}

/** One trainable rank of one ability. */
export interface TrainerRank {
  /** AbilityDef.id from src/combat/Combat.ts (charge / heroic_strike / intimidating_shout / rend / healing_aid) */
  ability: string;
  /** rank shown in the window, 1 = what the player already knows */
  rank: number;
  /** minimum player level (Classic: you cannot train a rank you are too low to know) */
  level: number;
  /** training cost in copper */
  cost: number;
  /** what the rank changes, in the player's words — it appears on the row */
  effect: string;
  /** flat bonus handed to CombatSystem.abilityRankBonus[ability] (damage / extra bandages) */
  bonus?: number;
}

const PLANS: Record<string, TrainerRank[]> = {};

export function registerTrainingPlan(npcId: string, rows: TrainerRank[]): void {
  PLANS[npcId] = [...(PLANS[npcId] ?? []), ...rows];
}

export function trainingPlanFor(npcId: string): TrainerRank[] {
  return PLANS[npcId] ?? [];
}

export function isTrainer(npcId: string): boolean {
  return (PLANS[npcId]?.length ?? 0) > 0;
}

import type { ItemDef, QuestDef, Vec2 } from '../state/types';
import { registerLoreChain } from './registry';
import { registerConsumable, registerTrainingPlan, registerVendorStock } from './vendorApi';

/**
 * CHAIN: the Abbey's trade line — Brother Danil's general-goods wagon and Llane Beshere's
 * warrior training (docs/LORE_AND_REFERENCES.md §4: Danil "spring water, rations, reagents";
 * Llane "Simple Letter (L3, 130 XP)" + warrior training).
 *
 * OWNED BY the lore-quests-npcs L3 worker `npcs-vendor-trainer`, together with src/ui/Trade.ts
 * and src/entities/Npc.ts. What is registered here is DATA: what the wagon carries, what eating
 * it does, what the trainer sells, and the one quest that gives the walk to the yard a reason.
 * The panels read it through src/content/vendorApi.ts; nothing here edits Loot.ts or Hud.ts.
 *
 * CANON (wow.fandom.com, classic-era): Brother Danil (NPC 152) sells Refreshing Spring Water 25c,
 * Tough Hunk of Bread 25c, Small Brown Pouch 5s, and — Classic-only — Rough Arrow 10c, Light Shot
 * 10c, Small Throwing Knife 16c, Crude Throwing Axe 16c. `Simple Letter (quest)` is id 3100,
 * level 3, 130 XP, +75 Stormwind, Marshal McBride → Llane Beshere. Prices below are those numbers
 * in copper (1 silver = 100c). Only the training ladder is NOT a wiki number: Classic sells those
 * ranks for silver we cannot earn in a five-level valley, so the ladder keeps Classic's LEVEL gates
 * where the engine has a rank to sell (Heroic Strike rank 2 at level 4) and prices the rest in the
 * copper the mobs actually drop (kobolds 6-10c, workers 9-15c, Defias 25-48c).
 */

// ------------------------------------------------------------------ the wagon's stock

const GOODS: Record<string, ItemDef> = {
  refreshing_spring_water: {
    id: 'refreshing_spring_water',
    name: 'Refreshing Spring Water',
    icon: 'potion',
    quality: 1,
    stack: 20,
    value: 25,
    // Canon: wiki item 159 restores 180 MANA over 18 s. The Valley has no mana pool (a warrior
    // fights on rage), so the drink does what every consumable does here: a small restorative and
    // the Classic Well Fed trickle. The desc says exactly that instead of inventing a mana line.
    desc: 'Drawn cold from the Northshire well. Quenches a soldier\'s thirst and leaves you Well Fed.',
  },
  tough_hunk_of_bread: {
    id: 'tough_hunk_of_bread',
    name: 'Tough Hunk of Bread',
    icon: 'meat',
    quality: 1,
    stack: 20,
    value: 25,
    desc: 'The abbey loaf, cut thick. Keeps for a season and settles a soldier\'s stomach.',
  },
  small_brown_pouch: {
    id: 'small_brown_pouch',
    name: 'Small Brown Pouch',
    icon: 'generic',
    quality: 1,
    stack: 1,
    value: 500,
    desc: 'Brother Danil\'s dearest item and the one nobody in Northshire can wear. Sturdy leather.',
  },
  rough_arrow: {
    id: 'rough_arrow',
    name: 'Rough Arrow',
    icon: 'generic',
    quality: 1,
    stack: 20,
    value: 10,
    desc: 'Fletched by the abbey\'s own hand. For the bow you have not bought yet.',
  },
  light_shot: {
    id: 'light_shot',
    name: 'Light Shot',
    icon: 'generic',
    quality: 1,
    stack: 20,
    value: 10,
    desc: 'Lead shot for a slinger\'s gun. Danil keeps it for the hunters who pass through.',
  },
  small_throwing_knife: {
    id: 'small_throwing_knife',
    name: 'Small Throwing Knife',
    icon: 'dagger',
    quality: 1,
    stack: 20,
    value: 16,
    desc: 'Balanced, cheap, and good for one throw before you are out of breath.',
  },
  crude_throwing_axe: {
    id: 'crude_throwing_axe',
    name: 'Crude Throwing Axe',
    icon: 'hammer2h',
    quality: 1,
    stack: 5,
    value: 16,
    desc: 'A woodcutter\'s axe whetted to a throwing edge. Crude, as labelled.',
  },
};

// ------------------------------------------------------------------ the letter that starts the trip

const SIMPLE_LETTER: QuestDef = {
  id: 3100, internal: 'simple_letter', title: 'Simple Letter', minLevel: 3,
  // wiki: start Marshal McBride, end Llane Beshere, levelreq 3. The classic offer text is the
  // PRE-4.0.3 wording ("kobold camps"), which is the version this valley is modelled on.
  giver: 'mcbride', turnIn: 'llane', requires: ['kobold_camp_cleanup'], requiresLevel: 3,
  objectives: [{ counter: 'interact:llane', text: 'See Llane Beshere about the letter', need: 1 }],
  xp: 130, rewardMoney: 0,   // [V] wiki Questbox: experience 130, reputation +75 Stormwind, no copper
  offerText:
    'I was asked to bring this to your attention as soon as you returned from dealing with the '
    + 'kobold camps, <name>. It appears to be a letter sealed with the insignia of Llane, our local '
    + 'warrior trainer. I wouldn\'t hesitate to read it before you go about any other business here '
    + 'in the Abbey.',
  goalText: 'Read the Simple Letter and speak to Llane Beshere in Northshire Abbey.',
  completionText:
    'Get yourself squared away, learn the layout of the land, and come back to me whenever you need '
    + 'training. I\'ll be here night or day.\n\nThe Knights of the Silver Hand have done well in '
    + 'making this place fairly safe, but as you meet the other citizens, I think you\'ll find they '
    + 'all have problems they could use some help with--help a <class> can give them. Good luck.',
};

// ------------------------------------------------------------------ the valley's militia (ambient life)

/** A Northshire infantryman on the west courtyard beat: past the wagons, back along the nave wall. */
const GUARD_VENDORS: Vec2[] = [
  { x: -12, z: 3 }, { x: -12, z: 14 }, { x: -15.5, z: 14 }, { x: -15.5, z: 3 },
];
/** The Goldshire road south of the gate — the beat Willem wishes he were still walking. */
const GUARD_SOUTH_ROAD: Vec2[] = [
  { x: 1, z: 34 }, { x: -1, z: 50 }, { x: 3, z: 64 }, { x: 6, z: 50 },
];
/** The east road toward the river bridge, past Llane's yard. */
const GUARD_EAST_ROAD: Vec2[] = [
  { x: 12, z: 9 }, { x: 24, z: 5 }, { x: 34, z: 1 },
];

registerLoreChain({
  key: 'vendor-trainer',
  items: GOODS,
  quests: [SIMPLE_LETTER],
  // McBride's roster row and Llane's turn-in row (markers themselves derive from QUESTS).
  npcQuests: {
    mcbride: { offers: ['simple_letter'] },
    llane: { turnIns: ['simple_letter'] },
  },
  npcs: [
    {
      id: 'guard_vendors', name: 'Stormwind Infantry', role: 'guard',
      pos: { x: -12, z: 3 }, facing: Math.PI / 2,
      gossip: ['Danil gives out the bread and charges you for it. There is a lesson in that somewhere.'],
      model: 'guard',
    },
    {
      id: 'guard_road', name: 'Stormwind Infantry', role: 'guard',
      pos: { x: 1, z: 34 }, facing: Math.PI,
      gossip: ['Road south\'s open as far as the bridge. Past it, mind the wolves on the Kings Highway.'],
      model: 'guard',
    },
    {
      id: 'guard_east', name: 'Stormwind Infantry', role: 'guard',
      pos: { x: 12, z: 9 }, facing: Math.PI / 2,
      gossip: ['Beshere\'s yard is up the road. Mind the practice dummy — he makes you pay for what you break.'],
      model: 'guard',
    },
  ],
  patrols: {
    guard_vendors: GUARD_VENDORS,
    guard_road: GUARD_SOUTH_ROAD,
    guard_east: GUARD_EAST_ROAD,
  },
});

// Danil's wagon, west courtyard (lore §4 — general goods). Prices are the wiki's, in copper.
registerVendorStock('danil', [
  { item: 'tough_hunk_of_bread', cost: GOODS.tough_hunk_of_bread.value!, group: 'Provisions' },
  { item: 'refreshing_spring_water', cost: GOODS.refreshing_spring_water.value!, group: 'Provisions' },
  { item: 'small_throwing_knife', cost: GOODS.small_throwing_knife.value!, group: 'Ammo & Tools' },
  { item: 'crude_throwing_axe', cost: GOODS.crude_throwing_axe.value!, group: 'Ammo & Tools' },
  { item: 'rough_arrow', cost: GOODS.rough_arrow.value!, group: 'Ammo & Tools' },
  { item: 'light_shot', cost: GOODS.light_shot.value!, group: 'Ammo & Tools' },
  { item: 'small_brown_pouch', cost: GOODS.small_brown_pouch.value!, group: 'Supplies' },
]);

/**
 * What eating or drinking them does. Classic food/drink are a small instant plus the Well Fed
 * trickle; wiki item 159 is a MANA drink and this hero has no mana pool, so both of Danil's
 * staples give the health trickle instead. The scale is set by the engine, not by taste: a Level-3
 * warrior's pool is 144 and out-of-combat regen is (maxHp × 0.02 + 1.2) ≈ 4.1 health a second, so
 * a ration that trickles slower than plain regeneration is never worth buying. The hunk of bread
 * therefore out-heals regen outright (5 a second on top of it) and the drink roughly matches it:
 * a hunk is ~95 health of recovery for 25 copper — cheaper than a Bandage, and it is food.
 */
registerConsumable('tough_hunk_of_bread', { kind: 'food', heal: 20, hpPerSec: 5, seconds: 15 });
registerConsumable('refreshing_spring_water', { kind: 'drink', heal: 12, hpPerSec: 3.5, seconds: 12 });

/**
 * Llane Beshere, hall-of-arms porch (lore §4 — warrior trainer). Rank 1 is what every volunteer
 * already knows — those rows are registered so the window shows a LADDER with "Known" on the
 * bottom rung, exactly like Classic's trainer list, instead of a list of things to buy.
 *
 * Rank 1 effects below are the shipped engine numbers, read at their three sites in Combat.ts
 * (heroic swing bonus, Rend's per-second tick, Bandage's heal), so nothing on a row is a promise
 * the code does not keep. Every purchasable rank is a FLAT bonus handed to
 * CombatSystem.abilityRankBonus[ability] — which is only read for these three abilities, which is
 * why there is no "Charge rank 2" row: the engine has no place to spend that bonus honestly.
 */
registerTrainingPlan('llane', [
  { ability: 'healing_aid', rank: 1, level: 1, cost: 0, effect: 'Bandage closes your wounds for 30 health, plus 6 per level.' },
  { ability: 'healing_aid', rank: 2, level: 2, cost: 100, effect: 'Bandage 12 deeper than Rank 1.', bonus: 12 },
  { ability: 'healing_aid', rank: 3, level: 4, cost: 300, effect: 'Bandage 10 deeper again — 22 over Rank 1.', bonus: 10 },
  { ability: 'rend', rank: 1, level: 1, cost: 0, effect: 'Rend bleeds for 3 damage a second, 5 seconds.' },
  { ability: 'rend', rank: 2, level: 3, cost: 150, effect: 'Rend bleeds 2 harder per second — 5 a second.', bonus: 2 },
  { ability: 'rend', rank: 3, level: 5, cost: 500, effect: 'Rend bleeds 2 harder per second again — 7 a second.', bonus: 2 },
  { ability: 'heroic_strike', rank: 1, level: 1, cost: 0, effect: 'Heroic Strike adds 6 damage, plus 1 per level.' },
  // [V] Classic gates Heroic Strike rank 2 at level 4 — the one gate in this ladder the wiki states.
  { ability: 'heroic_strike', rank: 2, level: 4, cost: 350, effect: 'Heroic Strike 3 over Rank 1\'s bonus.', bonus: 3 },
  { ability: 'heroic_strike', rank: 3, level: 5, cost: 650, effect: 'Heroic Strike 3 more again — 6 over Rank 1.', bonus: 3 },
]);

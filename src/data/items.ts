import type { ItemDef } from '../state/types';

/** Seed item registry (loot + quest + reward items, per lore §5/§6). Implementer 3b may extend. */
export const ITEMS: Record<string, ItemDef> = {
  tough_wolf_meat: { id: 'tough_wolf_meat', name: 'Tough Wolf Meat', icon: 'meat', quality: 1, stack: 20, questItem: true, desc: 'The meat of a timber or young wolf. Eagan Peltskinner is hungry for it.' },
  red_burlap_bandana: { id: 'red_burlap_bandana', name: 'Red Burlap Bandana', icon: 'bandana', quality: 1, stack: 20, questItem: true, desc: 'The calling card of the Defias Brotherhood.' },
  garricks_head: { id: 'garricks_head', name: "Garrick's Head", icon: 'head', quality: 2, questItem: true, desc: 'The bounty is yours to claim.' },
  small_wooden_hammer: { id: 'small_wooden_hammer', name: 'Small Wooden Hammer', icon: 'hammer', quality: 1, stack: 5, value: 30, desc: 'A kobold tool. Still has some use.' },
  millys_harvest: { id: 'millys_harvest', name: "Crate of Milly's Harvest", icon: 'crate', quality: 1, stack: 20, questItem: true, desc: 'A crate of Northshire grapes.' },
  // GV-LORE FIX-11: the grape_manifest quest counter is `deliver:grape_manifest`, but no item was
  // ever registered, so the objective/reward row rendered an unnamed `generic` tile in the log.
  grape_manifest: { id: 'grape_manifest', name: 'Grape Manifest', icon: 'scroll', quality: 1, stack: 1, questItem: true, desc: 'Milly\'s tithe of the vintage, for Brother Neals.' },
  kobold_scalp: { id: 'kobold_scalp', name: 'Candle-Singed Pelt', icon: 'pelt', quality: 1, stack: 10, value: 8, desc: 'Proof of kobold cleansing.' },

  outfitters_belt: { id: 'outfitters_belt', name: "Outfitter's Belt", icon: 'belt', quality: 2, equip: { slot: 'waist', stats: '+2 Stamina' } },
  outfitters_boots: { id: 'outfitters_boots', name: "Outfitter's Boots", icon: 'boots', quality: 2, equip: { slot: 'feet', stats: '+2 Agility' } },
  outfitters_gloves: { id: 'outfitters_gloves', name: "Outfitter's Gloves", icon: 'gloves', quality: 2, equip: { slot: 'hands', stats: '+2 Strength' } },
  soft_fur_lined_shoes: { id: 'soft_fur_lined_shoes', name: 'Soft Fur-Lined Shoes', icon: 'boots', quality: 2, equip: { slot: 'feet', stats: '+5 Armor' } },
  wolfskin_bracers: { id: 'wolfskin_bracers', name: 'Wolfskin Bracers', icon: 'bracer', quality: 2, equip: { slot: 'hands', stats: '+4 Armor' } },
  militia_dagger: { id: 'militia_dagger', name: 'Militia Dagger', icon: 'dagger', quality: 2, equip: { slot: 'mainhand', stats: 'DPS 4.1' } },
  militia_hammer: { id: 'militia_hammer', name: 'Militia Hammer', icon: 'hammer2h', quality: 2, equip: { slot: 'mainhand', stats: 'DPS 5.3' } },
  militia_shortsword: { id: 'militia_shortsword', name: 'Militia Shortsword', icon: 'sword', quality: 2, equip: { slot: 'mainhand', stats: 'DPS 4.8' } },
  militia_warhammer: { id: 'militia_warhammer', name: 'Militia Warhammer', icon: 'hammer2h', quality: 2, equip: { slot: 'mainhand', stats: 'DPS 5.6' } },
  militia_quarterstaff: { id: 'militia_quarterstaff', name: 'Militia Quarterstaff', icon: 'staff', quality: 2, equip: { slot: 'mainhand', stats: 'DPS 5.0' } },
  tapered_pants: { id: 'tapered_pants', name: 'Tapered Pants', icon: 'pants', quality: 2, equip: { slot: 'legs', stats: '+4 Armor' } },
  layered_tunic: { id: 'layered_tunic', name: 'Layered Tunic', icon: 'tunic', quality: 2, equip: { slot: 'chest', stats: '+6 Armor' } },
  ensign_cloak: { id: 'ensign_cloak', name: 'Ensign Cloak', icon: 'cloak', quality: 2, equip: { slot: 'back', stats: '+3 Stamina' } },
  latched_belt: { id: 'latched_belt', name: 'Latched Belt', icon: 'belt', quality: 2, equip: { slot: 'waist', stats: '+3 Stamina' } },
  wine_stained_cloak: { id: 'wine_stained_cloak', name: 'Wine-Stained Cloak', icon: 'cloak', quality: 2, equip: { slot: 'back', stats: '+2 Agility' } },
  pikeman_shield: { id: 'pikeman_shield', name: 'Pikeman Shield', icon: 'shield', quality: 2, equip: { slot: 'offhand', stats: '+40 Armor' } },
  pikeman_trousers: { id: 'pikeman_trousers', name: 'Pikeman Trousers', icon: 'pants', quality: 2, equip: { slot: 'legs', stats: '+1 Stamina' } },
  goldshire_jacket: { id: 'goldshire_jacket', name: 'Goldshire Heavy Jacket', icon: 'tunic', quality: 2, equip: { slot: 'chest', stats: '+2 Agility' } },
  // GV-LORE FIX-8/FIX-9: longstockings are leg wear (icon+slot were Feet), and the Report-choice
  // armours in Classic are Uncommon, not Rare — the blue border made it read as a tier above the
  // other four picks in the same dialogue row.
  deputies_chainmail: { id: 'deputies_chainmail', name: "Deputy's Chainmail", icon: 'tunic', quality: 2, equip: { slot: 'chest', stats: '+4 Armor' } },
  innkeepers_longstockings: { id: 'innkeepers_longstockings', name: "Innkeeper's Longstockings", icon: 'pants', quality: 2, equip: { slot: 'legs', stats: '+2 Spirit' } },
  northshire_barrel: { id: 'northshire_barrel', name: 'Northshire Barrel', icon: 'barrel', quality: 1, value: 100, desc: 'A tiny keg of Northshire brew. A souvenir.' },
};

export function item(id: string): ItemDef {
  return ITEMS[id] ?? { id, name: id, icon: 'generic', quality: 1 };
}

import type { ItemDef, QuestDef } from '../state/types';
import { ITEMS } from './items';

/**
 * THE QUEST CHAIN — docs/LORE_AND_REFERENCES.md §5 (Classic 1.12, all "removed in 4.0.3a",
 * which makes that table our authoritative target). Real Classic quest IDs, levels, XP,
 * kill/loot counts (8 / 10 / 8 / 8 per §10 myth corrections) and verbatim quest text.
 *
 * Text provenance is tagged per quest:
 *   [V] = verbatim from lore §5 / §4 cache quotes
 *   [A] = authored to Classic style where the reference bible did not quote the string
 *
 * Counter-key grammar (see state/types QuestObjective): kill:<mobKind> · loot:<itemId> ·
 * interact:<npcId> · deliver:<itemId> · travel:<landmark>.
 */
const it = (id: string): ItemDef => ITEMS[id];

export const QUESTS: QuestDef[] = [
  {
    id: 783, internal: 'a_threat_within', title: 'A Threat Within', minLevel: 1,
    giver: 'willem', turnIn: 'mcbride',
    objectives: [{ counter: 'interact:mcbride', text: 'Speak with Marshal McBride', need: 1 }],
    xp: 40, rewardMoney: 0,
    // [V] Willem's offer, lore §5
    offerText:
      'I hope you strapped your belt on tight, young <class>, because there is work to do here in Northshire. And I don\'t mean farming. The Stormwind guards are hard pressed to keep the peace here, with so many of us in distant lands and so many threats pressing close. And so we\'re enlisting the aid of anyone willing to defend their home. And their alliance. If you\'re here to answer the call, then speak with my superior, Marshal McBride. He\'s inside the abbey behind me.',
    goalText: 'Speak with Marshal McBride at Northshire Abbey.',
    // [V] McBride's completion, lore §5
    completionText:
      'Ah, good. Another volunteer. We\'re getting a lot of you these days. I hope it\'s enough. The <race> lands are threatened from without, and so many of our forces have been marshaled abroad. This, in turn, leaves room for corrupt and lawless groups to thrive within our borders. It is a many-fronted battle we wage, <name>. Gird yourself for a long campaign.',
  },
  {
    id: 7, internal: 'kobold_camp_cleanup', title: 'Kobold Camp Cleanup', minLevel: 2,
    giver: 'mcbride', turnIn: 'mcbride', requires: ['a_threat_within'], requiresLevel: 2,
    objectives: [{ counter: 'kill:kobold_vermin', text: 'Kobold Vermin slain', need: 8 }],
    xp: 170, rewardMoney: 25,
    // [V] lore §5
    offerText:
      'Your first task is one of cleansing, <name>. A clan of kobolds have infested the woods to the north. Go there and fight the kobold vermin you find. Reduce their numbers so that we may one day drive them from Northshire.',
    goalText: 'Kill 8 Kobold Vermin in the woods north of the abbey.',
    progressText: 'Kobold Vermin slain: ',
    // [V] lore §5
    completionText:
      // [V] canonical completion, final sentence restored (GV-LORE FIX-1: the shipped line
      // stopped one sentence short of the quest-page text).
      'Well done, citizen. Those kobolds are thieves and cowards, but in large numbers they pose a threat to us. And the humans of Stormwind do not need another threat. For defeating them, you have my gratitude.',
  },
  {
    id: 15, internal: 'investigate_echo_ridge', title: 'Investigate Echo Ridge', minLevel: 3,
    giver: 'mcbride', turnIn: 'mcbride', requires: ['kobold_camp_cleanup'], requiresLevel: 3,
    objectives: [{ counter: 'kill:kobold_worker', text: 'Kobold Workers slain', need: 10 }],
    xp: 250, rewardMoney: 40,
    // [A]
    offerText:
      'The vermin are only the beginning. Word from the woods is that the kobolds have taken Echo Ridge Mine, and the miners who worked there have been driven off or worse. Go north to the mine and slay the kobold workers camped about its portals. When ten of them have fallen, come back to me.',
    goalText: 'Slay 10 Kobold Workers at Echo Ridge Mine.',
    progressText: 'Kobold Workers slain: ',
    // [V] lore §5
    completionText:
      // [V] canonical completion with the follow-on invitation restored (GV-LORE FIX-2: the
      // quest page continues into the Echo Ridge callback, which is exactly our Skirmish hook).
      'I don\'t like hearing of all these kobolds in our mine. No good can come of this. Here, take this as payment, and when you\'re ready, speak to me again. I would like you to go back to the mines one more time...',
  },
  {
    id: 21, internal: 'skirmish_at_echo_ridge', title: 'Skirmish at Echo Ridge', minLevel: 5,
    giver: 'mcbride', turnIn: 'mcbride', requires: ['investigate_echo_ridge'], requiresLevel: 5,
    objectives: [{ counter: 'kill:kobold_laborer', text: 'Kobold Laborers slain', need: 8 }],
    xp: 450, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    rewardChoices: [it('outfitters_belt'), it('outfitters_boots'), it('outfitters_gloves')],
    // [A]
    offerText:
      'The kobolds dig deeper every day. It is the laborers that fill the mine — the workers merely carry what the laborers cut. Take the fight into Echo Ridge itself and kill 8 kobold laborers. Clear that mountain, <name>, and Northshire breathes easier.',
    goalText: 'Kill 8 Kobold Laborers inside Echo Ridge Mine.',
    progressText: 'Kobold Laborers slain: ',
    // [A]
    completionText:
      'So the mine is ours again, in all but name. You have earned your steel, citizen — take this from the abbey stores and use it well.',
  },
  {
    id: 5261, internal: 'eagan_peltskinner', title: 'Eagan Peltskinner', minLevel: 2,
    giver: 'willem', turnIn: 'eagan', requires: ['a_threat_within'], requiresLevel: 2,
    objectives: [{ counter: 'interact:eagan', text: 'Speak with Eagan Peltskinner', need: 1 }],
    xp: 85, rewardMoney: 0,
    // [A] using Willem\'s canonical direction from lore §5 ("around the side of the abbey, to the left")
    offerText:
      'Eagan Peltskinner is our man for the wolves. He keeps the timber wolves and young wolves from overrunning the Northshire countryside, and he is one set of hands short. Find him around the side of the abbey, to the left.',
    goalText: 'Speak with Eagan Peltskinner, north of Northshire Abbey.',
    // [A]
    completionText:
      'Willem sent you, did he? Good. Then you can be trusted with real work instead of running errands for the militia.',
  },
  {
    id: 33, internal: 'wolves_across_the_border', title: 'Wolves Across the Border', minLevel: 2,
    giver: 'eagan', turnIn: 'eagan', requires: ['eagan_peltskinner'], requiresLevel: 2,
    objectives: [{ counter: 'loot:tough_wolf_meat', text: 'Tough Wolf Meat', need: 8 }],
    xp: 170, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    rewardChoices: [it('soft_fur_lined_shoes'), it('wolfskin_bracers')],
    // [V] lore §5
    offerText:
      'I hate those nasty timber wolves! But I sure like eating wolf steaks... Bring me tough wolf meat and I will exchange it for something you\'ll find useful. Tough wolf meat is gathered from hunting the timber wolves and young wolves wandering the Northshire countryside.',
    goalText: 'Bring 8 pieces of Tough Wolf Meat to Eagan Peltskinner.',
    progressText: 'Tough Wolf Meat: ',
    // [V] lore §5
    completionText:
      'You\'ve been busy! I can\'t wait to cook up that wolf meat... I have some things here you might want - take your pick!',
  },
  {
    id: 18, internal: 'brotherhood_of_thieves', title: 'Brotherhood of Thieves', minLevel: 4,
    giver: 'willem', turnIn: 'willem', requires: ['a_threat_within'], requiresLevel: 4,
    objectives: [{ counter: 'loot:red_burlap_bandana', text: 'Red Burlap Bandana', need: 8 }],
    xp: 360, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    rewardChoices: [
      it('militia_dagger'), it('militia_hammer'), it('militia_shortsword'),
      it('militia_warhammer'), it('militia_quarterstaff'),
    ],
    // [V] lore §5
    offerText:
      'Recently, a new group of thieves has been hanging around Northshire. They call themselves the Defias Brotherhood, and have been seen across the river to the east. I don\'t know what they\'re up to, but I\'m sure it\'s not good! Bring me the bandanas they wear, and I\'ll reward you with a weapon.',
    goalText: 'Bring 8 Red Burlap Bandanas to Deputy Willem.',
    progressText: 'Red Burlap Bandana: ',
    // [V] canonical completion (GV-LORE-2 F6: was authored [A]; the quest page has Willem's line)
    completionText:
      'Back with some bandanas, I see. The Stormwind Army appreciates your help.',
  },
  {
    id: 6, internal: 'bounty_garrick_padfoot', title: 'Bounty on Garrick Padfoot', minLevel: 5,
    giver: 'willem', turnIn: 'willem', requires: ['brotherhood_of_thieves'], requiresLevel: 5,
    objectives: [{ counter: 'loot:garricks_head', text: 'Garrick\'s Head', need: 1 }],
    xp: 340, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    rewardChoices: [it('tapered_pants'), it('layered_tunic'), it('ensign_cloak')],
    // [V] lore §5
    offerText:
      'Garrick Padfoot - a cutthroat who\'s plagued our farmers and merchants for weeks - was seen at a shack near the vineyards, which lies east of the Abbey and across the bridge. Bring me the villain\'s head, and earn his bounty! But be wary, <name>. Garrick has gathered a gang of thugs around him. He will not be an easy man to reach.',
    goalText: 'Slay Garrick Padfoot and bring his head to Deputy Willem.',
    // [V] canonical completion (GV-LORE-2 F6: was authored [A])
    completionText:
      'Hah - you caught him! You\'ve done Elwynn a great service, and earned a nice bounty!',
  },
  {
    id: 3903, internal: 'milly_osworth', title: 'Milly Osworth', minLevel: 4,
    // GV-LORE-2 F1: Classic gates the vineyard line on Brotherhood of Thieves (bible §5 chain map
    // draws Milly as a branch OFF the Defias line, not off A Threat Within). A quest of level 4 is
    // takeable at 3, which is what requiresLevel encodes here.
    giver: 'willem', turnIn: 'milly', requires: ['brotherhood_of_thieves'], requiresLevel: 3,
    objectives: [{ counter: 'interact:milly', text: 'Speak with Milly Osworth', need: 1 }],
    xp: 35, rewardMoney: 0,
    // [A] (Willem sends you to his vineyard friend; Milly\'s own reply is [V] gossip)
    offerText:
      'Milly Osworth grows the grapes that make Northshire\'s name, but her vineyards lie across the river — and there are thieves about out there. She has a problem, and my hands are tied to this gate. Go and see to her, will you? Her wagon is by the horse pickets, northeast of the abbey.',
    goalText: 'Speak with Milly Osworth at her wagon.',
    // [V] Milly\'s cache quote, lore §4
    completionText:
      // [V] canonical Milly line, request sentence restored (GV-LORE FIX-4 — without it the
      // "speak with Milly" objective ends on a statement instead of her asking for help).
      'Oh, Deputy Willem told you to speak with me? He\'s a brave man and always willing to help, but his duties keep him stuck at Northshire Abbey and I\'m afraid the problem I have today is beyond him. Perhaps you can help me?',
  },
  {
    id: 3904, internal: 'millys_harvest', title: 'Milly\'s Harvest', minLevel: 4,
    giver: 'milly', turnIn: 'milly', requires: ['milly_osworth'], requiresLevel: 4,
    objectives: [{ counter: 'loot:millys_harvest', text: 'Crate of Milly\'s Harvest', need: 8 }],
    xp: 180, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    // [V] lore §5
    offerText:
      // [V] full canonical offer (GV-LORE FIX-3): the shipped version carried the lore cache's
      // literal "…" elisions, so the quest log rendered a description trailing off mid-thought.
      'A gang of brigands, the Defias, moved into the Northshire Vineyards while I was harvesting! I reported it to the Northshire guards and they assured me they\'d take care of things, but... I\'m afraid for my crop of grapes! If the Defias don\'t steal them then I fear our guards will trample them when they chase away the thugs. Please, you must help me! I gathered most of my grapes into buckets, but I left them in the vineyards to the southeast. Bring me those crates! Save my harvest!',
    goalText: 'Bring 8 crates of Milly\'s Harvest back to Milly Osworth.',
    progressText: 'Crate of Milly\'s Harvest: ',
    // [A]
    completionText:
      'Oh, my harvest! Safe, all of it! I don\'t know how to thank you, <name>. Now the manifest must go to my supplier in the abbey before the tithe men come...',
  },
  {
    id: 3905, internal: 'grape_manifest', title: 'Grape Manifest', minLevel: 4,
    giver: 'milly', turnIn: 'neals', requires: ['millys_harvest'], requiresLevel: 4,
    objectives: [{ counter: 'deliver:grape_manifest', text: 'Deliver the Grape Manifest to Brother Neals', need: 1 }],
    xp: 360, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    rewardChoices: [it('latched_belt'), it('wine_stained_cloak')],
    // [A]
    offerText:
      'Would you help me one last time, <name>? This is the grape manifest for the abbey\'s cellar — the tithe of the vintage. Brother Neals keeps the storerooms, and he is not easy to reach: he is up in the bell tower. Take the manifest to him, and my debt to you is beyond counting.',
    goalText: 'Deliver the Grape Manifest to Brother Neals at the bell tower.',
    // [V] Brother Neals, lore §4
    completionText:
      // [V] full canonical completion (GV-LORE FIX-5): same cache-elision problem as FIX-3 —
      // the shipped string rendered "…" where Neals has three more sentences.
      'Let\'s see here... Oh my! Milly\'s grapes have been saved! When she told me that brigands overran her vineyards I nearly despaired, but my faith in the Light did not waver! And through your bravery, we now have grapes for more wine! May the Light bless you, <name>, and keep you safe!',
  },
  {
    id: 54, internal: 'report_to_goldshire', title: 'Report to Goldshire', minLevel: 5,
    giver: 'mcbride', turnIn: 'self', requires: ['a_threat_within'], requiresLevel: 5,
    objectives: [{ counter: 'travel:south_gate', text: 'Carry Marshal McBride\'s Documents to Goldshire', need: 1 }],
    xp: 230, rewardMoney: 0, // [A] XP-only on the Classic quest page; shipped copper was unconfirmed (FIX-14/F10)
    rewardChoices: [
      it('pikeman_shield'), it('pikeman_trousers'), it('goldshire_jacket'),
      it('deputies_chainmail'), it('innkeepers_longstockings'),
    ],
    // [A]
    offerText:
      'You have done more in this valley than most volunteers manage in a season, <name>. Marshal Dughan commands the garrison at Goldshire, south down the post road, past the guarded gate and over the bridge. Carry my documents to him — he will want to hear of the kobolds, the wolves, and these so-called Defias. Go on now. The valley is safer for your staying in it.',
    goalText: 'Carry Marshal McBride\'s Documents south past the gates to Goldshire.',
    // [V] first sentence is the cache canon say-line from Report_to_Goldshire.txt:
    // "You are dismissed, <name>." (deck CD1 P1-1) — rest [A], auto-completes at the
    // south gate trigger (turnIn: 'self'), so Dughan's send-off reads as the delivery's coda.
    completionText:
      'You are dismissed, <name>. The documents are delivered. Northshire Valley is secured, and Goldshire has word of every threat in it. Marshal Dughan sends his thanks — and his warning that your work in Elwynn is only beginning.',
  },
];

/** Stable lookup by internal id. */
export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.internal, q]));

/**
 * Extra gates the frozen QuestDef contract cannot express (no "any-of" field).
 * report_to_goldshire needs any TWO finished branch lines, per the §5 chain map.
 */
export const QUEST_ANY_OF: Record<string, { ids: string[]; min: number }> = {
  report_to_goldshire: {
    ids: ['skirmish_at_echo_ridge', 'wolves_across_the_border', 'brotherhood_of_thieves', 'grape_manifest', 'bounty_garrick_padfoot'],
    min: 2,
  },
};

/**
 * Fixed extra rewards that ride along with ANY reward choice — the frozen QuestDef
 * contract has no field for them (bible §5 Report row: "…or Innkeeper's Longstockings
 * + Northshire Barrel", i.e. the barrel is the quest's automatic keep, not a pick).
 */
export const QUEST_AUTO_EXTRA: Record<string, string[]> = {
  report_to_goldshire: ['northshire_barrel'],
};

/** Quest text templates that mention the turn-in NPC by name (marker wording). */
export function questById(questId: number): QuestDef | undefined {
  return QUESTS.find((q) => q.id === questId);
}

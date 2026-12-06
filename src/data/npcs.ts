import type { NpcDef, Vec2 } from '../state/types';
import { ABBEY, LANDMARKS } from './layout';

/**
 * Trainer posts that predate LANDMARKS entries (deck CD1 P2 hygiene): one named source
 * of truth inside the NPC data so props/pets derive from it instead of repeating magic
 * numbers. Values are the previously-shipped (plausible) conversions of wiki coords:
 * Anetta 49.8/39.6 library wing, Ashley ~50.5/41 east of the abbey by the horse pickets.
 */
const ANETTA_POST: Vec2 = { x: 7.5, z: 3 };
const ASHLEY_POST: Vec2 = { x: 24, z: -12 };

/**
 * IN-VALLEY NPC ROSTER — lore §4 (Classic 1.12). Positions are hand-authored metres in the
 * valley's play space, only *approximately* derived from the wiki's Elwynn map percentages
 * through data/layout.ts (GV-LORE FIX-13: the previous comment claimed a conversion precision
 * the data does not have — abbey-interior/trainer posts in particular were placed for gameplay
 * flow and sightlines, and land up to ~10 m off a literal percentage projection).
 *
 * Gossip strings tagged [V] are verbatim from the lore cache (§4); [A] is authored flavor
 * in the same register for NPCs the bible lists without a quote.
 *
 * Quest markers are derived from `quests` / `turnIns` by QuestSystem — keep those in sync
 * with data/quests.ts givers/turn-ins.
 */
export const NPCS: NpcDef[] = [
  {
    id: 'willem', name: 'Deputy Willem', role: 'deputy',
    pos: { x: ABBEY.gate.x + 2.5, z: ABBEY.gate.z - 3 }, facing: 0, // faces the arriving recruit on the road
    quests: ['a_threat_within', 'eagan_peltskinner', 'brotherhood_of_thieves', 'milly_osworth', 'bounty_garrick_padfoot'],
    turnIns: ['brotherhood_of_thieves', 'bounty_garrick_padfoot'],
    gossip: [
      // [V]
      'Hello there, <class>. Normally I\'d be out on the beat looking after the folk of Stormwind, but a lot of the Stormwind guards are fighting in other lands. So here I am, deputized and offering bounties when I\'d rather be on patrol...',
    ],
    model: 'human_m_blue',
  },
  {
    // deck CD1 P2: 'Military Quartermaster' is not in lore §4 ("commands abbey garrison") —
    // no def.title, so Dialogue falls back to the role title 'Marshal of the Elwynn Brigade',
    // consistent with his 'Marshal' rank everywhere else.
    id: 'mcbride', name: 'Marshal McBride', role: 'marshal',
    pos: { x: ABBEY.northDoor.x + 3, z: ABBEY.northDoor.z + 2 }, facing: 0,
    quests: ['kobold_camp_cleanup', 'investigate_echo_ridge', 'skirmish_at_echo_ridge', 'report_to_goldshire'],
    turnIns: ['a_threat_within', 'kobold_camp_cleanup', 'investigate_echo_ridge', 'skirmish_at_echo_ridge'],
    gossip: [
      // [V]
      'Ah, good. Another volunteer. We\'re getting a lot of you these days. I hope it\'s enough.',
    ],
    model: 'human_m_mail',
  },
  {
    id: 'eagan', name: 'Eagan Peltskinner', role: 'pelter',
    pos: { x: LANDMARKS.eagan.x, z: LANDMARKS.eagan.z }, facing: 0.7,
    quests: ['wolves_across_the_border'],
    turnIns: ['eagan_peltskinner', 'wolves_across_the_border'],
    gossip: [
      // [V]
      'I hate those nasty timber wolves! But I sure like eating wolf steaks...',
    ],
    model: 'human_m_brown',
  },
  {
    id: 'milly', name: 'Milly Osworth', role: 'farmer',
    pos: { x: LANDMARKS.millyWagon.x, z: LANDMARKS.millyWagon.z }, facing: Math.PI * 0.85,
    quests: ['millys_harvest', 'grape_manifest'],
    turnIns: ['milly_osworth', 'millys_harvest'],
    gossip: [
      // [V]
      // [V] canonical Milly line — kept byte-identical to quests.ts milly_osworth.completionText
      // so her greeting and the quest completion cannot drift apart.
      'Oh, Deputy Willem told you to speak with me? He\'s a brave man and always willing to help, but his duties keep him stuck at Northshire Abbey and I\'m afraid the problem I have today is beyond him. Perhaps you can help me?',
    ],
    model: 'human_f',
  },
  {
    id: 'neals', name: 'Brother Neals', title: 'Storeroom Keeper', role: 'monk',
    pos: { x: ABBEY.bellTowerBase.x, z: ABBEY.bellTowerBase.z + 2.5 }, facing: 0,
    turnIns: ['grape_manifest'],
    gossip: [
      // [V]
      'Let\'s see here... Oh my! Milly\'s grapes have been saved! ... May the Light bless you, <name>, and keep you safe!',
      // [A] authored as Neals' in-voice paraphrase of the wiki *Brother Neals* bell-tower
      // directions — that quote is narrator voice, not a spoken line (deck CD1 P1-4 retag).
      'The storeroom is up the stair, child — second room on the right, but turn left before you enter and climb. The bell is at the top, and so am I.',
    ],
    model: 'monk',
  },
  {
    id: 'sammuel', name: 'Brother Sammuel', title: 'Paladin Trainer', role: 'trainer_pal',
    pos: { x: ABBEY.northDoor.x - 3.5, z: ABBEY.northDoor.z - 1 }, facing: 0,
    gossip: ['I teach the basics of how to wield the powers of the Light. Stand straight when you pray, and swing straight when you fight.'],
    model: 'human_m_blue',
  },
  {
    id: 'khelden', name: 'Khelden Bremen', title: 'Mage Trainer', role: 'flavor',
    pos: { x: ABBEY.northDoor.x - 5.5, z: ABBEY.northDoor.z + 2 }, facing: 0.3, // QA R3 §2: old pos sat inside the (now-solid) north wall band
    gossip: ['Frost is a patient teacher. Fire is a faster one. Neither cares whether you were listening.'],
    model: 'human_m_robe',
  },
  {
    id: 'jorik', name: 'Jorik Kerridan', title: 'Rogue Trainer', role: 'flavor',
    pos: { x: ABBEY.northDoor.x - 8.5, z: ABBEY.northDoor.z - 1 }, facing: 0.6,
    gossip: ['Don\'t look at me like that, friend. I only sell the knives; it\'s what you do with them that matters.'],
    model: 'human_m',
  },
  {
    id: 'anetta', name: 'Priestess Anetta', title: 'Priest Trainer', role: 'trainer_pri',
    pos: { x: ANETTA_POST.x, z: ANETTA_POST.z }, facing: -0.8,
    gossip: ['The Light\'s light is the only salve for these wounds. Hold still, now — the trainees will not mend themselves.'],
    model: 'human_f_robe',
  },
  {
    id: 'llane', name: 'Llane Beshere', title: 'Warrior Trainer', role: 'trainer_war',
    pos: { x: LANDMARKS.llanePorch.x, z: LANDMARKS.llanePorch.z }, facing: Math.PI,
    gossip: [
      // [V]
      'Ah, you got my letter, <name>... good. There\'s been an influx of warriors in Elwynn recently--which is good for Stormwind, but bad for the orcs in the area.',
    ],
    model: 'human_m_mail',
  },
  {
    id: 'ashley', name: 'Ashley Blank', title: 'Hunter Trainer', role: 'trainer_hun',
    pos: { x: ASHLEY_POST.x, z: ASHLEY_POST.z }, facing: Math.PI * 0.75,
    gossip: [
      // [V] (Trading Card quote, lore §4)
      'Remember that, above all else, your mission cannot be completed if you fall.',
    ],
    model: 'human_f',
  },
  {
    id: 'danil', name: 'Brother Danil', title: 'General Goods', role: 'vendor',
    pos: { x: LANDMARKS.vendorsW.x - 2, z: LANDMARKS.vendorsW.z - 2 }, facing: Math.PI / 2,
    gossip: ['Spring water, crisp loaves, and rations for the road — free for the taking, friend. The abbey keeps a full wagon.'],
    model: 'monk',
  },
  {
    id: 'dermot', name: 'Dermot Johns', title: 'Cloth & Leather', role: 'vendor',
    pos: { x: LANDMARKS.vendorsW.x, z: LANDMARKS.vendorsW.z + 1.5 }, facing: Math.PI / 2,
    gossip: ['Fine leathers and linens, at fine prices. And I mend what you tear — mind you, what you tear most is my patience.'],
    model: 'human_m',
  },
  {
    id: 'janos', name: 'Janos Hammerknuckle', title: 'Weaponsmith', role: 'vendor',
    pos: { x: LANDMARKS.vendorsW.x + 2, z: LANDMARKS.vendorsW.z + 4 }, facing: Math.PI / 2,
    gossip: ['Bastard swords, broad axes, maces of a quality you\'ll not find in Goldshire. Try not to dull them on kobold heads.'],
    model: 'human_m_brown',
  },
  {
    id: 'godric', name: 'Godric Rothgar', title: 'Armorer', role: 'vendor',
    pos: { x: LANDMARKS.vendorsW.x - 1.5, z: LANDMARKS.vendorsW.z + 5.5 }, facing: Math.PI / 2,
    gossip: ['Small shields, tarnished chain, whatever steel I have left. Buy it before the militia conscripts my whole stock.'],
    model: 'human_m_mail',
  },
  {
    id: 'drusilla', name: 'Drusilla La Salle', title: 'Warlock Trainer', role: 'warlock',
    pos: { x: ABBEY.graveyard.x - 1.5, z: ABBEY.graveyard.z + 1 }, facing: 2.6,
    gossip: ['Power is a bargain, <name>. Most folk only read half the contract. I intend to teach you to read all of it.'],
    model: 'human_f_robe',
  },
  {
    id: 'dane', name: 'Dane Winslow', title: 'Demon Trainer', role: 'demon',
    pos: { x: ABBEY.graveyard.x + 2, z: ABBEY.graveyard.z + 2.5 }, facing: 2.2,
    gossip: ['Keep your imp fed and it keeps you company. Neglect it, and it keeps your furniture company instead.'],
    model: 'human_m_brown',
  },
  {
    id: 'falkhaan', name: 'Falkhaan Isenstrider', title: 'Traveler', role: 'traveler',
    pos: { x: LANDMARKS.falkhaan.x, z: LANDMARKS.falkhaan.z }, facing: Math.PI * 0.9,
    gossip: [
      // [V] first sentence verbatim from Rest_and_Relaxation.txt (deck CD1 P3: the shipped
      // 'Aye, ' lead-in broke the verbatim quote and is dropped).
      // [A] second sentence authored Farley flavour — the wiki has no second line.
      'There is no finer place to get rest and relaxation than at the Lion\'s Pride Inn! Innkeeper Farley keeps the fires bright in Goldshire, he does.',
    ],
    model: 'human_m_brown',
  },
  // --- crowd dressing: the abbey's wounded (lore §3 — Anetta heals them along the walls) ---
  {
    // -7,15 sits in the nave-wall nav cell: `world.isWalkable(-7,15)` is false on f658ba7 and was false
    // before the bands too (reported by fix-camera-collision-ui, confirmed by spawn_band_audit.cjs, which
    // asks the shipped seam rather than re-deriving the bands). The audit's own nudge search says the
    // nearest accepted point is 1.0 m east, so that is where he stands now: same spot in the courtyard,
    // one metre off the wall, still inside the trainee group at (-9,5)/(6.5,16).
    id: 'trainee1', name: 'Wounded Trainee', role: 'wounded', pos: { x: -6, z: 15 }, facing: 0,
    gossip: ['They were in the cellar... kobolds in the walls, they were. I only remember the candles.'], model: 'wounded',
  },
  {
    id: 'trainee2', name: 'Wounded Trainee', role: 'wounded', pos: { x: 6.5, z: 16 }, facing: 0,
    gossip: ['Priestess Anetta says I may walk again once the Light finishes with me.'], model: 'wounded',
  },
  {
    id: 'trainee3', name: 'Wounded Trainee', role: 'wounded', pos: { x: -9, z: 5 }, facing: 1.4,
    gossip: ['Marshal McBride put a spear in my hand and a mission in my head. Only one of them came back.'], model: 'wounded',
  },
  // --- Stormwind Infantry: friendly patrol (plan §5 — "they never lose", sells safety) ---
  {
    id: 'guard_gate', name: 'Stormwind Infantry', role: 'guard', pos: { x: -3, z: 31 }, facing: 0,
    gossip: ['Evenin\', citizen. Stick close to the abbey and the valley will keep you. Stray north, and mind your steel.'],
    model: 'guard',
  },
  {
    id: 'guard_plaza', name: 'Stormwind Infantry', role: 'guard', pos: { x: 6, z: 21 }, facing: 1.5,
    gossip: ['Half the garrison\'s abroad and the other half is me. Don\'t make it a third.'],
    model: 'guard',
  },
  {
    id: 'guard_sgate1', name: 'Stormwind Infantry', role: 'guard', pos: { x: -1.5, z: 103 }, facing: Math.PI,
    gossip: ['South gate\'s open, but the road past the bridge is Elwynn proper. Wolves on the Kings Highway, they say.'],
    model: 'guard',
  },
  {
    id: 'guard_sgate2', name: 'Stormwind Infantry', role: 'guard', pos: { x: 5.5, z: 103 }, facing: Math.PI,
    gossip: ['Deputy Willem sends you to Goldshire? Then you\'re cleared through. Go on, citizen.'],
    model: 'guard',
  },
];

/** Guard patrol loops (2+ waypoints, lerped by NpcSystem). Keyed by NpcDef.id. */
export const NPC_PATROLS: Record<string, Vec2[]> = {
  guard_gate: [{ x: -3, z: 31 }, { x: 4, z: 32 }],
  guard_plaza: [{ x: 6, z: 21 }, { x: -6, z: 22 }],
  guard_sgate1: [{ x: -1.5, z: 103 }, { x: -1.5, z: 106 }],
  guard_sgate2: [{ x: 5.5, z: 103 }, { x: 5.5, z: 106 }],
};

/** Ashley Blank's hunter pets (lore §4: Adele, Wilson, Yelper) — wolf model at 0.6 scale. */
export const NPC_PETS: { id: string; name: string; owner: string; pos: Vec2; facing: number }[] = [
  { id: 'adele', name: 'Adele', owner: 'ashley', pos: { x: ASHLEY_POST.x + 1.6, z: ASHLEY_POST.z + 1.6 }, facing: 2.4 },
  // Wilson: lore §4 third pet, missing from the shipped roster (deck CD1 P2) — settles between his siblings
  { id: 'wilson', name: 'Wilson', owner: 'ashley', pos: { x: ASHLEY_POST.x + 0.2, z: ASHLEY_POST.z + 2.3 }, facing: 1.3 },
  { id: 'yelper', name: 'Yelper', owner: 'ashley', pos: { x: ASHLEY_POST.x - 1.7, z: ASHLEY_POST.z + 1.9 }, facing: 0.6 },
];

/**
 * Small static dressing around NPCs so the valley reads correctly even while the world
 * build (3A) is still flat: vendor wagons, pelt rack, rest bench, headstones.
 */
export const NPC_PROPS: { id: string; kind: 'wagon' | 'pelt_rack' | 'bench' | 'headstone' | 'picket'; pos: Vec2; facing?: number }[] = [
  { id: 'wagon_danil', kind: 'wagon', pos: { x: LANDMARKS.vendorsW.x - 4.5, z: LANDMARKS.vendorsW.z - 2 }, facing: 0.2 },
  { id: 'wagon_dermot', kind: 'wagon', pos: { x: LANDMARKS.vendorsW.x - 4, z: LANDMARKS.vendorsW.z + 2 }, facing: 0.1 },
  { id: 'wagon_godric', kind: 'wagon', pos: { x: LANDMARKS.vendorsW.x - 4.5, z: LANDMARKS.vendorsW.z + 6 }, facing: -0.15 },
  { id: 'wagon_milly', kind: 'wagon', pos: { x: LANDMARKS.millyWagon.x + 2.6, z: LANDMARKS.millyWagon.z - 1.5 }, facing: 0.5 },
  { id: 'pelt_rack', kind: 'pelt_rack', pos: { x: LANDMARKS.eagan.x - 2.4, z: LANDMARKS.eagan.z - 1.5 }, facing: 0.4 },
  { id: 'bench_falkhaan', kind: 'bench', pos: { x: LANDMARKS.falkhaan.x + 1.6, z: LANDMARKS.falkhaan.z + 0.5 }, facing: Math.PI * 0.9 },
  { id: 'headstone1', kind: 'headstone', pos: { x: ABBEY.graveyard.x + 1, z: ABBEY.graveyard.z - 2 } },
  { id: 'headstone2', kind: 'headstone', pos: { x: ABBEY.graveyard.x + 4, z: ABBEY.graveyard.z - 1 }, facing: 0.3 },
  { id: 'headstone3', kind: 'headstone', pos: { x: ABBEY.graveyard.x + 2.5, z: ABBEY.graveyard.z + 4 }, facing: -0.2 },
  { id: 'pickets1', kind: 'picket', pos: { x: LANDMARKS.millyWagon.x - 3, z: LANDMARKS.millyWagon.z + 4 } },
  { id: 'pickets2', kind: 'picket', pos: { x: LANDMARKS.millyWagon.x + 5, z: LANDMARKS.millyWagon.z + 5 } },
];

/** Convenience re-exports so NPCs can be authored near layout constants. */
export { LANDMARKS };

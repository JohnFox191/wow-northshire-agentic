'use strict';
/**
 * layout.cjs — READ-ONLY mirror of the coordinate bible in src/data/layout.ts
 * (docs/LORE_AND_REFERENCES.md §2 / GAME_DESIGN_AND_PLAN.md §2), plus the TEST_PLAN §E quest
 * table and the input map (design §3) that the scripted driver needs.
 *
 * The harness is a black-box driver: it must be able to aim at lore landmarks even when the
 * running build exposes no NPC/mob introspection. Wherever the live build DOES expose positions
 * (probe.snapshot → npcs/mobs) those numbers always win; these are the scripted fallback waypoints
 * and the shot list.
 * Convention: metres, +X east, +Z south, origin = Abbey centre (0,0) = Abbey nave centre.
 */
const WORLD = {
  spawn: { x: -12, z: 52, yaw: Math.PI },
  gate: { x: 0, z: 28 }, // Willem at the wooden post-rail gateway
  plaza: { x: 0, z: 20 }, // cobble plaza in front of the abbey steps
  abbeyCenter: { x: 0, z: 0 },
  northDoor: { x: 0, z: -14 }, // Marshal McBride under the north doorway
  bellTower: { x: 4, z: -4 }, // Brother Neals stair landing
  graveyard: { x: 12, z: 13 },
  eagan: { x: -12, z: -26 }, // N side of the abbey, pelt rack
  millyWagon: { x: 20, z: -18 },
  vendorsW: { x: -16, z: 6 },
  llanePorch: { x: 10, z: -6 },
  falkhaan: { x: -34, z: 74 },
  riverBridgeE: { x: 40, z: -6 }, // stone arch on the east road
  eastBlockade: { x: 118, z: -6 },
  defias: { x: 70, z: 46 }, // Defias camp, east of the river
  vineyard: { x: 78, z: 52 }, // 5 trellis rows + red barn (crates side)
  vineyardCrates: { x: 78, z: 52 },
  garrickShack: { x: 112, z: 60 },
  koboldCampA: { x: -14, z: -72 }, // TEST_PLAN S2 camp
  koboldCampB: { x: 30, z: -78 },
  koboldVerminObjective: { x: 2, z: -50 },
  wolves1: { x: -44, z: -55 },
  wolves2: { x: 38, z: -42 },
  mineEntrance: { x: 8, z: -95 }, // Echo Ridge Mine timbered portal
  mineInterior: { x: 8, z: -125 },
  farmPlots: { x: -72, z: 42 },
  southBridge: { x: 16, z: 86 },
  southGate: { x: 2, z: 104 }, // Report to Goldshire trigger
};

/** River polyline + width (walkability oracle: the stub build blocks swimming). */
const RIVER_PATH = [
  [30, -140], [33, -110], [36, -75], [40, -40], [42, -12], [45, 18], [50, 44],
  [44, 66], [30, 80], [16, 90], [8, 120], [6, 160],
];
const RIVER_WIDTH = 9;

/** Quest-giver / turn-in ids the acceptance walkthrough needs (data/npcs.ts minimum). */
const NPC_IDS = {
  willem: ['willem', 'deputy_willem', 'deputywillem'],
  mcbride: ['mcbride', 'marshal_mcbride', 'marshalmcbride'],
  eagan: ['eagan', 'eagan_peltskinner'],
  milly: ['milly', 'milly_osworth'],
  neals: ['neals', 'brother_neals'],
  fally: ['fally', 'fally_rubber'],
};

const NPC_NAME_RX = {
  willem: /willem/i,
  mcbride: /mcbride/i,
  eagan: /pelt|eagan/i,
  milly: /milly/i,
  neals: /neals/i,
};

/** Lore key lines the harness looks for in dialogue/chat (docs/LORE_AND_REFERENCES.md §5). */
const LINES = {
  willemOffer: /strapped your belt on tight/i,
  mcbrideTurnIn: /Another volunteer/i,
  koboldAggro: /no take candle/i,
  koboldFlee: /Yiieeeee|me run/i,
  nealsTurnIn: /Light bless/i,
  endCard: /Goldshire awaits/i,
};

/** Internal quest ids (data/quests.ts contract) — used for LABELLING only (T-E1: never hardcode). */
const QUESTS = {
  aThreatWithin: 'a_threat_within',
  koboldCampCleanup: 'kobold_camp_cleanup',
  investigateEchoRidge: 'investigate_echo_ridge',
  skirmishEchoRidge: 'skirmish_at_echo_ridge',
  eaganPeltskinner: 'eagan_peltskinner',
  wolvesAcrossBorder: 'wolves_across_the_border',
  brotherhoodOfThieves: 'brotherhood_of_thieves',
  bountyGarrick: 'bounty_on_garrick_padfoot',
  millyOsworth: 'milly_osworth',
  millysHarvest: 'millys_harvest',
  grapeManifest: 'grape_manifest',
  reportToGoldshire: 'report_to_goldshire',
};
const ALL_QUEST_IDS = Object.values(QUESTS);

/**
 * TEST_PLAN §E rows — reference table for reporting (classicId, giver, counter, need, turnIn, xp,
 * severity). The harness resolves ids from live `quest.accepted` payloads; this table only labels
 * what it saw and decides which rows must pass this round.
 */
const QUEST_TABLE = [
  { n: 1, title: 'A Threat Within', classicId: 783, internal: QUESTS.aThreatWithin, giver: 'willem', counter: /interact:mcbride|turnin:mcbride/, need: 1, turnIn: 'mcbride', xp: 40, sev: 'P0', round1: true },
  { n: 2, title: 'Kobold Camp Cleanup', classicId: 7, internal: QUESTS.koboldCampCleanup, giver: 'mcbride', counter: /kill:kobold_vermin/, need: 8, turnIn: 'mcbride', xp: 170, sev: 'P0', round1: true },
  { n: 3, title: 'Investigate Echo Ridge', classicId: 15, internal: QUESTS.investigateEchoRidge, giver: 'mcbride', counter: /kill:kobold_worker/, need: 10, turnIn: 'mcbride', xp: 250, sev: 'P1', round1: 'attempt' },
  { n: 4, title: 'Skirmish at Echo Ridge', classicId: 21, internal: QUESTS.skirmishEchoRidge, giver: 'mcbride', counter: /kill:kobold_laborer/, need: 8, turnIn: 'mcbride', xp: 450, sev: 'P2', requiresLevel: 5 },
  { n: 5, title: 'Eagan Peltskinner', classicId: 5261, internal: QUESTS.eaganPeltskinner, giver: 'willem', counter: /interact:eagan/, need: 1, turnIn: 'eagan', xp: 85, sev: 'P1', round1: 'attempt' },
  { n: 6, title: 'Wolves Across the Border', classicId: 33, internal: QUESTS.wolvesAcrossBorder, giver: 'eagan', counter: /loot:tough_wolf_meat/, need: 8, turnIn: 'eagan', xp: 170, sev: 'P1', round1: 'attempt' },
  { n: 7, title: 'Brotherhood of Thieves', classicId: 18, internal: QUESTS.brotherhoodOfThieves, giver: 'willem', counter: /loot:red_burlap_bandana/, need: 8, turnIn: 'willem', xp: 360, sev: 'P2', requiresLevel: 4 },
  { n: 8, title: 'Bounty on Garrick Padfoot', classicId: 6, internal: QUESTS.bountyGarrick, giver: 'willem', counter: /kill:garrick_padfoot|loot:garricks_head/, need: 1, turnIn: 'willem', xp: 340, sev: 'P2', requiresLevel: 5 },
  { n: 9, title: 'Milly Osworth', classicId: 3903, internal: QUESTS.millyOsworth, giver: 'willem', counter: /interact:milly/, need: 1, turnIn: 'milly', xp: 35, sev: 'P2', requiresLevel: 4 },
  { n: 10, title: "Milly's Harvest", classicId: 3904, internal: QUESTS.millysHarvest, giver: 'milly', counter: /loot:.*harvest.*|interact:.*crate/, need: 8, turnIn: 'milly', xp: 180, sev: 'P2', requiresLevel: 4 },
  { n: 11, title: 'Grape Manifest', classicId: 3905, internal: QUESTS.grapeManifest, giver: 'milly', counter: /deliver:grape_manifest|interact:neals/, need: 1, turnIn: 'neals', xp: 360, sev: 'P2', requiresLevel: 4 },
  { n: 12, title: 'Report to Goldshire', classicId: 54, internal: QUESTS.reportToGoldshire, giver: 'mcbride', counter: /travel:south_gate/, need: 1, turnIn: 'self', xp: 230, sev: 'P2', requiresLevel: 5 },
];

/** Input map (GAME_DESIGN_AND_PLAN §3): the only keys the driver ever presses. */
const KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', run: 'ShiftLeft', jump: 'Space',
  target: 'Tab', attack: 'Digit1', ability2: 'Digit2', ability3: 'Digit3', ability4: 'Digit4',
  ability5: 'Digit5', ability6: 'Digit6',
  questLog: 'KeyL', map: 'KeyM', bag: 'KeyB', uiToggle: 'KeyH', interact: 'KeyE', interactAlt: 'KeyF',
};

/** Named evidence shots required by the plan (§B/§C artifact column). */
const SHOTS = {
  spawn: '01_spawn.jpg',
  abbeyFacade: '02_abbey_facade.jpg',
  dialogueWillem: '03_dialogue_willem.jpg',
  mcbrideTurnin: '03b_mcbride_turnin.jpg',
  questLog: '04_quest_log.jpg',
  combat: '05_combat_kobold.jpg',
  levelup: '06_levelup.jpg',
  minimap: '07_minimap_hud.jpg',
  riverEast: '08_valley_river_east.jpg',
  vineyards: '09_vineyards_defias.jpg',
  endcard: '10_endcard_gate.jpg',
  mine: '11_mine_entrance.jpg',
  heroVista: '00_hero_vista_abbey_plaza.jpg',
  b2SignPose: '12_b2_sign_pose.jpg',
  mineAlive: '14_b3_mine_entrance_alive.jpg',
  mineChamber: '15_mine_chamber.jpg',
};

/**
 * Scripted "guaranteed travel" recipes: if closed-loop steering cannot converge (no player
 * position exported, movement broken), the harness still drives real keystrokes so the video shows
 * genuine travel. Keys are held together for `ms`.
 */
const TRAVEL = {
  toWillem: [{ keys: ['ShiftLeft', 'KeyW'], ms: 5200 }],
  toMcbride: [
    { keys: ['ShiftLeft', 'KeyW'], ms: 6000 },
    { keys: ['ShiftLeft', 'KeyW'], ms: 7000 },
  ],
  northKobolds: [
    { keys: ['ShiftLeft', 'KeyW'], ms: 9000 },
    { keys: ['ShiftLeft', 'KeyW'], ms: 9000 },
    { keys: ['ShiftLeft', 'KeyW'], ms: 9000 },
    { keys: ['KeyW'], ms: 4000 },
  ],
  eastBridge: [
    { keys: ['ShiftLeft', 'KeyD'], ms: 7000 },
    { keys: ['ShiftLeft', 'KeyW'], ms: 4000 },
    { keys: ['ShiftLeft', 'KeyD'], ms: 9000 },
  ],
  south: [{ keys: ['ShiftLeft', 'KeyS'], ms: 9000 }],
};

module.exports = { WORLD, RIVER_PATH, RIVER_WIDTH, NPC_IDS, NPC_NAME_RX, LINES, QUESTS, ALL_QUEST_IDS, QUEST_TABLE, KEYS, SHOTS, TRAVEL };

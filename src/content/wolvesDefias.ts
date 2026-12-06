import { registerLoreChain } from './registry';
import { LANDMARKS, OBJECTIVE_POINTS } from '../data/layout';

/**
 * CHAIN: Eagan Peltskinner → Wolves Across the Border · Brotherhood of Thieves → Bounty on
 * Garrick Padfoot (docs/LORE_AND_REFERENCES.md §5, quest ids 5261 / 33 / 18 / 6).
 *
 * OWNED BY the lore-quests-npcs L3 worker `quest-wolves-defias`. Nothing outside this file
 * (and playtests/round3/quest-wolves-defias/) is mine to edit. Both quests already ship in
 * data/quests.ts with canonical text, so everything landing here is ADDITIVE POPULATION:
 * the wolf packs the Level-2 hunt needs, and the gang the Level-5 bounty text promises.
 *
 * CANON (verified 2026-12-06 against the classic-era wiki through the MediaWiki API):
 *  · wowpedia.fandom.com/wiki/Wolves_Across_the_Border — quest 33, level 2, levelreq 1,
 *    previous=Eagan Peltskinner, 8× Tough Wolf Meat, 170 XP, +250 Stormwind, reward
 *    Soft Fur-Lined Shoes OR Wolfskin Bracers, and the objective source is verbatim
 *    "the timber wolves and young wolves wandering the Northshire countryside".
 *  · wowpedia.fandom.com/wiki/Young_Wolf — "just outside the gate to Northshire Valley …
 *    often travel alongside a [partner]. These … pairs are linked; if one is attacked, the
 *    other will aggro as well, no matter the distance between them." → SpawnDef.packId.
 *  · wowpedia.fandom.com/wiki/Garrick_Padfoot — L5 Warrior, "had gathered a gang of Defias
 *    thugs to take over the vineyards", "was accompanied by a single Defias Thug", and a
 *    Battered Chest could sometimes be found at the side of his shack (it is: the mesh exists
 *    at src/world/Vineyard.ts, it just has no interact handler — that is the loot lane's).
 *  · wowpedia.fandom.com/wiki/Defias_Thug — "They overran the Northshire Vineyards", L3-4,
 *    hostile in Classic. So the camp is not one clump at the barn; it is the lane up to it.
 *  · wowpedia.fandom.com/wiki/Eagan_Peltskinner_(quest) — quest 5261, level 2 / levelreq 1,
 *    objective "Speak with Eagan Peltskinner", `next = Wolves Across the Border`. That handshake
 *    is exactly what data/quests.ts:93 hangs the wolf quest on (`requires: ['eagan_peltskinner']`),
 *    so a player who never took 5261 from Willem gets an empty panel at Eagan — the driver walks
 *    it (step 2b) and README.md records the probe that proved it.
 *  · wowpedia.fandom.com/wiki/Brotherhood_of_Thieves (id 18, levelreq 1) and
 *    /wiki/Bounty_on_Garrick_Padfoot (id 6, levelreq 2) — both handed in to Deputy Willem ("Bring
 *    8 Red Burlap Bandanas to Deputy Willem outside the Northshire Abbey"; "Kill Garrick Padfoot
 *    and bring his head to Deputy Willem"), which is how data/quests.ts already has them.
 *
 * ── WHY THESE WOLF SPOTS (mission item 1: one sweep, no ambush on the spawn road) ──────────
 * The objective is `loot:tough_wolf_meat × 8` and every wolf drops exactly one (MOB_STATS
 * drops chance 1), so the quest needs EIGHT kills and the shipped pool was six, in three pairs
 * at wolfSpot1 (-44,-55) / wolfSpot2 (38,-42) and two loose pack-centres — i.e. the western
 * half of the valley, where the tracker arrow points (OBJECTIVE_POINTS.wolves = -30,-48, the
 * same point Minimap.ts:45 draws the arrow to), held ZERO wolves. A Level 2 recruit walked
 * ~90 m west for nothing and then waited on 25 s respawn cycles. Three new LINKED PAIRS (never
 * a bigger linked pack: `Enemy.aggro()` answers a shared packId at any distance, so a 4-wolf
 * pack is a level-1 death sentence — the rule data/spawns.ts already states):
 *   wolfArrow (-30,-48)  sits ON the tracker arrow, 9 m roam. Two bodies, ~5 m apart.
 *   wolfFarm  (-60,24)   the farm road (ROADS.farmW runs -30,30 → -58,38 → -72,42); the pair's
 *                        homes are 12.5 m / 18.9 m clear of the nearest road EDGE — visible from
 *                        the track, not standing in it.
 *   wolfGate  (-44,12)   canon "just outside the gate", on the abbey's WEST flank: 46 m / 50 m
 *                        from the Abbey gate and 17 m / 17 m clear of any road, so a recruit
 *                        walking in from the south never has a wolf in front of the gate.
 * Wolves are `defensive` (MOB_STATS.aggro 0 — they only answer the first blow), so "away from
 * the gate" is about the walk not being blocked, not about an unprovoked attack.
 * Result: NINE wolves stand inside the western arc the arrow points to — 3 shared (wolfSpot1's
 * two + one at -56,-45) plus my six at (-30,-45)→(-60,23)→(-43,12) — so eight meat is ONE
 * sweep of the ground the quest actually sends you across, with respawns as slack rather than
 * a waiting room. (Shared-data finding, not mine to change: data/spawns.ts:63 splits the
 * wolfSpot1 pair into wolfA = timber+young but wolfC/wolfD are singletons of mixed kind, so the
 * shipped "pairs" are not all canon timber+young pairs; every pair added here is one of each.)
 *
 * ── WHY THIS GANG (mission item 2: the entourage, and it must stay beatable) ───────────────
 * Willem's bounty text is canonical and it promises a GANG ("Garrick has gathered a gang of
 * thugs around him"); the shipped camp was Garrick + one thug standing alone at the door. Home
 * positions come from Enemy.spawnMob (count 1 ⇒ home = center + (cos 0.13·cx, sin 0.13·cx)), so
 * every row here is a single mob with a small roam radius and the camp can be laid out on purpose:
 *   the pair at the door, packId 'garrick': the shipped thug at (105.5,63.9) west of the door and
 *       Garrick at (111.6,60.9) — they answer each other at any distance, which is exactly what
 *       the wiki says of him: "Garrick was accompanied by a single Defias Thug".
 *   lane picket, NO packId, (99.0,47.2) r3 — 19 m down the vineyard lane, 6.8 m off its
 *       centreline: the body a player sees first coming from the bridge.
 *   east picket, NO packId, (125.2,71.4) r3 — the lookout on the far side of the shack.
 *       Both pickets stay ≥ 14 m from the fight at the door even at the edge of their roam
 *       circle (outside the Defias 9 m sight-aggro plus the player's own movement), so the camp
 *       reads as four bodies and still dies in pieces: picket, picket, then Garrick and his one
 *       linked thug. That is the fight order the quest text describes ("not an easy man to
 *       reach"). `placement_math.cjs` recomputes those clearances off the shipped tables.
 * WHY THE LINKED PACK STAYS AT ONE THUG (measured, not guessed — this is the difference between
 * a gang and a dead quest). Live probe playtests/round3/quest-wolves-defias/probe/, Level 5,
 * real clicks + real ability keys, no gm assistance in the fight itself: Garrick + his linked
 * thug took a volunteer from 178/188 to 68/188 hp in 10.4 s of game clock (110 damage = 10.6 dps
 * incoming, the player dealt ~16 dps) — WINNABLE. Adding a SECOND packId thug raises incoming to
 * 15.2 dps against a 430 hp pool: 430/16 = 27 s × 15.2 = 410 damage taken against 308 effective
 * hp (188 + two Bandages) ⇒ the bounty becomes uncompletable at its own level, and a third thug
 * (20 dps, 550 hp) is not a fight at all. `node playtests/round3/quest-wolves-defias/placement_math.cjs`
 * re-runs that arithmetic off the shipped MOB_STATS. So the entourage is grown sideways (the
 * canon "gang", pullable one at a time) instead of stacked into the linked pack.
 * Side effect worth having: the two pickets lift the Red Burlap Bandana pool from 6 to 8, so
 * Brotherhood of Thieves (8 bandanas, drops chance 1) is satisfied by the wave that exists at
 * boot instead of boot wave + a 30 s respawn wait — the same rule GAMEPLAY_AUDIT §2 applied to
 * the kobold camps.
 */
registerLoreChain({
  key: 'wolves-defias',

  spawns: [
    // ── the pack the tracker arrow points at (OBJECTIVE_POINTS.wolves)
    { kind: 'timber_wolf', count: 1, center: { x: OBJECTIVE_POINTS.wolves.x, z: OBJECTIVE_POINTS.wolves.z + 2 }, radius: 9, packId: 'wolfArrow', respawn: 25 },
    { kind: 'young_wolf', count: 1, center: { x: OBJECTIVE_POINTS.wolves.x + 4, z: OBJECTIVE_POINTS.wolves.z - 2 }, radius: 9, packId: 'wolfArrow', respawn: 25 },
    // ── the farm road pair (canon: wolves wander the countryside, not just the north woods)
    { kind: 'timber_wolf', count: 1, center: { x: -60, z: 24 }, radius: 10, packId: 'wolfFarm', respawn: 25 },
    { kind: 'young_wolf', count: 1, center: { x: -66, z: 19 }, radius: 10, packId: 'wolfFarm', respawn: 25 },
    // ── "just outside the gate" pair on the abbey's west flank, 44 m off the spawn road
    { kind: 'timber_wolf', count: 1, center: { x: -44, z: 12 }, radius: 8, packId: 'wolfGate', respawn: 25 },
    { kind: 'young_wolf', count: 1, center: { x: -49, z: 15 }, radius: 8, packId: 'wolfGate', respawn: 25 },

    // ── Garrick's gang: the wiki's "single Defias Thug" at his side stays the only linked pair
    //    (see the survivability block above); the REST of the gang are the two pickets below.
    // ── lane picket: first body a player meets coming from the bridge, pullable alone
    { kind: 'defias_thug', count: 1, center: { x: LANDMARKS.garrickShack.x - 14, z: LANDMARKS.garrickShack.z - 13 }, radius: 3, respawn: 30 },
    // ── east lookout on the far side of the shack, outside the door fight's 9 m sight-aggro
    { kind: 'defias_thug', count: 1, center: { x: LANDMARKS.garrickShack.x + 14, z: LANDMARKS.garrickShack.z + 12 }, radius: 3, respawn: 30 },
  ],
});

import { registerLoreChain } from './registry';

/**
 * CHAIN: Investigate Echo Ridge → Skirmish at Echo Ridge (ids 15 / 21) and the vineyard side of
 * Milly Osworth → Milly's Harvest → Grape Manifest (ids 3903 / 3904 / 3905). Canon:
 * docs/LORE_AND_REFERENCES.md §5, verified against warcraft.wiki.gg (Classic-only pages, all
 * "Removed patch 4.0.3a"): 3904 wants 8 crates / 180 XP / +75 Stormwind and hands off to 3905,
 * whose objective line is "Grape Manifest (provided)"; 15 wants 10 Kobold Workers / 250 XP / 40c;
 * 21 wants 8 Kobold Laborers / 450 XP and pays the Outfitter belt/boots/gloves choice.
 *
 * OWNED BY the lore-quests-npcs L3 worker `quest-milly-echo`. The files are this one plus
 * src/data/harvestCrates.ts (grape-crate placement) and playtests/round3/quest-milly-echo/.
 * The mine's world/collision code belongs to the fix-loot-quests-mine lane this round — this chain
 * makes the CHAIN playable and readable, not the cave geometry.
 */

/**
 * The last ground this chain places on: the open apron 6 m south of the timbered portal. The
 * solid portal wall band is z -97…-95.4 (World.ts WALLS) with the passage between x 7.0 and 9.0,
 * and everything north of it — the drift, its floors and lanterns — is fix-loot-quests-mine's
 * round-3 work, not this chain's. Measured with the shipped heightAt: (8,-89) is y -0.43 at
 * |∇h| 0.089, i.e. standing ground on the mine lane (ROADS.mineN ends at 8,-90), while (8,-91)
 * already sits on the cut's slope (|∇h| 0.278). EnemySystem puts a pack's homes inside
 * radius × 0.55 × 1.1 ≈ 3.6 m of this centre, so no kobold is placed past the threshold.
 */
const MINE_PORTAL = { x: 8, z: -89 };

registerLoreChain({
  key: 'milly-echo',

  // 3905's objective renders "Grape Manifest (provided)" on the wiki: the manifest is not something
  // the player loots, it is what Milly hands over once her harvest is safe. Nothing in the shipped
  // data ever granted `grape_manifest` (it exists in ITEMS purely so the tracker tile is named), so
  // the hand-off rode on nothing. The manifest now rides Milly's Harvest turn-in as the automatic
  // extra QuestSystem already supports — the same seam that gives the Northshire Barrel with Report
  // to Goldshire — and `deliver:grape_manifest` fires when the player then speaks to Brother Neals.
  autoRewards: { millys_harvest: ['grape_manifest'] },

  // Quest 15 says it out loud: "A group of kobold workers has camped near the Echo Ridge Mine to
  // the north… Go to the mine and remove them. We know there are at least 10." Before this, every
  // worker lived at koboldCampA (-14,-72) / koboldCampB (30,-78) — 20-30 m SOUTH of the portal the
  // tracker arrow points at (LANDMARKS.echoRidge = 8,-95) — so the arrow delivered the player to an
  // empty mine mouth with 10 kills still owed 25 m behind them. Four workers now camp at the portal
  // itself (outside the timbered entrance, which is another lane's geometry), which is both what the
  // quest text promises and what makes the objective findable: counted Kobold Worker population
  // 10 → 14 against an objective of 10, and the labourers inside stay untouched.
  spawns: [
    { kind: 'kobold_worker', count: 4, center: MINE_PORTAL, radius: 7, respawn: 20 },
  ],
});

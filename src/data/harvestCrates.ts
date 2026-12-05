import type { Vec2 } from '../state/types';
import { LANDMARKS, ROADS } from './layout';

/**
 * HARVEST NODE PLACEMENT — the interactable grape crates of Milly's Harvest (lore §5, quest 3904).
 *
 * OWNED BY THE lore-quests-npcs LANE (L3 worker quest-milly-echo). LootSystem (src/combat/Loot.ts)
 * builds and harvests these; it no longer hard-codes the positions, so content work can move, add
 * or remove crates without editing the loot lane's interaction code.
 *
 * `item` is what the node yields and therefore which quest counter it feeds
 * (`loot:<item>`); `respawn` is seconds until the node is refilled, because a harvest
 * objective must never become unfinishable through player eagerness.
 *
 * ── WHY THE PLACEMENT IS EXPRESSED IN ROW-LOCAL COORDINATES ──────────────────────────────
 * Round 3 QA ("crates are impossible to find / sunk in a trellis", docs/QA_ROUND3_FEEDBACK.md §1)
 * was right, and the measurement is in playtests/round3/quest-milly-echo/crate_geometry.json:
 * the previous table was 8 WORLD-AXIS offsets from LANDMARKS.vineyard, but src/world/Vineyard.ts
 * builds the vines as a ROTATED block — 5 rows of ROW_LEN m at ROW_PITCH m, run parallel to the
 * vineyard lane and pushed ROW_OFF m off it. Measured against that block the old table was
 * 0-for-8 clean: crates 1-4 sat 12–15 m NORTH of the vines, outside the fence and off the
 * objective marker, and crates 5-8 sat ON a row centreline (dRow 0.04–0.53 m inside a canopy
 * band that spans ±0.72 m of the line) — i.e. buried in the grape cards, one of them 2.26 m from
 * a Vineyard.ts scenery crate that uses the same plank skin.
 *
 * So every crate here is placed in the vines' OWN frame (`along` = with the rows, `perp` = across
 * them) and converted with the same rotation Vineyard.ts uses. The three places a crate reads as a
 * crate instead of as trellis clutter are the two headland strips (|perp| 5.8, between the outer
 * rows and the fence: open ground, no canopy overhead, in the player's path from the lane gate)
 * and the end headlands (|along| > ROW_LEN/2, past the last post). Nothing goes inside the canopy
 * band, and nothing goes within 2.5 m of a scenery crate.
 * `playtests/round3/quest-milly-echo/measure_crates.mjs` re-measures this file against the shipped
 * Terrain maths and fails loudly if Vineyard.ts's constants move.
 */
export interface HarvestSpot {
  id: string;
  pos: Vec2;
  /** item id granted by this node (must exist in data/items.ts or a content chain's `items`) */
  item: string;
  respawn?: number;
  /** short present-tense label for the interact affordance, e.g. 'Grape crate' */
  label?: string;
  /** the line this node answers with when nothing wants its yield — Classic never drops a click
   *  silently, and `tools/gameplay_smoke.cjs` asserts the Milly flavour specifically. */
  flavour?: string;
  /** true when the model should read as OPEN (the vintage is already in the crate) */
  open?: boolean;
  /** yaw in radians; omitted = the staggered per-index rotation LootSystem applies */
  rotation?: number;
}

// ── the trellis block, mirroring src/world/Vineyard.ts (read-only: the world lane owns that file)
const ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3, ROW_OFF = 9.6;
const V = LANDMARKS.vineyard;

/** rows run parallel to the vineyard lane — identical derivation to Vineyard.ts's roadYaw() */
const R = ROADS.find((x) => x.name === 'vineyard') ?? ROADS[0]!;
const RP = R.pts;
const RA = RP[Math.max(0, RP.length - 3)]!, RB = RP[RP.length - 1]!;
const ROW_YAW = Math.atan2(RB[1] - RA[1], RB[0] - RA[0]);
const C = Math.cos(ROW_YAW), S = Math.sin(ROW_YAW);
/** centre of the row block, pushed off the lane exactly as Vineyard.ts pushes it */
const BX = V.x - S * ROW_OFF, BZ = V.z + C * ROW_OFF;

/** (along, perp) in the vines' frame → world metres. `perp` < 0 is the lane/gate side. */
const at = (along: number, perp: number): Vec2 => ({
  x: +(BX + along * C - perp * S).toFixed(2),
  z: +(BZ + along * S + perp * C).toFixed(2),
});

/** Metres from a row centreline at which a crate body stops overlapping the canopy cards:
 *  the cards are 1.45 m cross-cards (±0.72) and the crate body is ±0.35. */
const AISLE_CLEAR = 1.2;
/** the open strip between the outermost row (|perp| = 4.6) and the fence (|perp| = 6.67) */
const HEADLAND = (ROWS - 1) / 2 * ROW_PITCH + AISLE_CLEAR;   // 5.8
/** past the last post at either end of the rows (fence stands at |along| = 21) */
const END_HEADLAND = ROW_LEN / 2 + 1.5;                      // 18.5

/** Milly's own line, quoted by every crate of her vintage (lore §4/§5, quest 3904). */
const MILLY_FLAVOUR = 'A crate of Milly Osworth\'s grapes — she will want these back.';

/** refill time: one harvest cycle is 12 s, so no order of clicking can strand the objective */
const RESPAWN = 12;

/**
 * The eight crates of Milly's Harvest, as Milly left them: three stacked down the lane-side
 * headland where the gate gap lets the cart in, two waiting at the mouth of the rows at the far
 * (barn) end, three along the far headland on the way back — a loop, not a hunt. Nearest-neighbour
 * spacing 4.6–8.0 m (measured), every one on flat ground (|∇h| ≤ 0.017, walkable limit 0.95),
 * every one outside the canopy band and ≥ 3.6 m from a scenery crate of the same plank skin.
 *
 * `open: true` is not decoration: LootSystem hands that flag to buildCrate(), which adds the
 * gold ground ring (RingGeometry Ø1.44, unfogged) — the only harvestable cue that exists without
 * editing the loot or ui lanes, and the reason each crate is set explicitly rather than defaulting.
 * `rotation` squares each crate to the rows it sleeps beside instead of LootSystem's index spin.
 */
const MILLY_CRATES: Array<{ id: string; along: number; perp: number }> = [
  // lane-side headland, east from the gate gap — the first three a volunteer sees
  { id: 'crate_1', along: -10.0, perp: -HEADLAND },
  { id: 'crate_2', along: -2.0, perp: -HEADLAND },
  { id: 'crate_3', along: 6.0, perp: -HEADLAND },
  // the barn end: at the mouths of the aisles, past the last post
  { id: 'crate_4', along: END_HEADLAND, perp: -ROW_PITCH },
  { id: 'crate_5', along: END_HEADLAND, perp: ROW_PITCH },
  // the far headland, walked back west
  { id: 'crate_6', along: 6.0, perp: HEADLAND },
  { id: 'crate_7', along: -2.0, perp: HEADLAND },
  { id: 'crate_8', along: -10.0, perp: HEADLAND },
];

export const HARVEST_SPOTS: HarvestSpot[] = MILLY_CRATES.map((c, i) => ({
  id: c.id, pos: at(c.along, c.perp),
  item: 'millys_harvest', label: 'Crate of grapes', flavour: MILLY_FLAVOUR,
  respawn: RESPAWN, open: true,
  // square to the rows with a hand-placed tilt so the row of crates is not one mirror image
  rotation: +(ROW_YAW + (i % 3 - 1) * 0.22).toFixed(3),
}));

/**
 * Flavour barrels near the crate row — scenery, never interactable. Kept OUTSIDE the fence on the
 * lane side (flat, y ≈ 0) so they read as "awaiting the cart" and, unlike the previous table, not
 * 1.5 m from a harvest crate: an identical-toned object 1.5 m from the thing you are hunting for
 * is exactly how a crate stops being findable.
 */
export const VINEYARD_BARRELS: Vec2[] = [
  at(-11.5, -8.6),   // by the gate gap, first thing seen from the lane
  at(14.3, -9.9),    // down the lane toward the barn
  at(9.0, 8.2),      // south side, behind the rows
];

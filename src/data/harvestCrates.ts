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
 * them) and converted with the same rotation Vineyard.ts uses. What the live 1280×720 frames then
 * settled is that a crate does NOT survive being merely "not inside a row": inside the block a
 * 0.6 m crate is read against a wall of grape cards and the fence rail crosses it from the lane
 * (measured: 19 px body, 34 px cue ring at 8 m of player distance — see telemetry.json in this
 * folder). Crates therefore live on the HARVEST APRON (|perp| 7.2: flat, off the lane's painted
 * bed, 4.0 m clear of the nearest canopy line, and directly on the player's walking line from the
 * bridge) plus the two row mouths at the barn end. Nothing goes inside a canopy band, nothing goes
 * within 2.5 m of a scenery crate, nothing goes in the lane's bed.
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
// Vineyard.ts builds ROWS = 5 rows at ROW_PITCH spacing, ROW_LEN long, pushed ROW_OFF off the lane.
const ROW_LEN = 34, ROW_PITCH = 2.3, ROW_OFF = 9.6;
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

/** past the last post at either end of the rows (fence stands at |along| = 21) */
const END_HEADLAND = ROW_LEN / 2 + 1.5;                      // 18.5
/**
 * THE HARVEST APRON — the strip between the trellis fence (|perp| 6.67) and the vineyard lane.
 * Measured with the shipped Terrain maths (playtests/round3/quest-milly-echo/crate_geometry.json):
 * at |perp| 7.2 the ground is flat (|∇h| ≤ 0.018, the walkability limit is 0.95), it clears the
 * lane's painted bed (roadClear +0.04 m) and it is 4.0 m clear of the nearest canopy line.
 * This is where the crates live, because the live 1280×720 frames say the alternative does not
 * work: a crate INSIDE the rows is a 0.6 m object read against a wall of grape cards, and from the
 * lane the fence rail crosses it (see playtests/round3/quest-milly-echo/*.jpg + the measured
 * 19 px body / 34 px cue ring at 8 m in telemetry.json). A farmer leaves the crates on the apron
 * for the cart, and that is also the only place the player's own walking line passes them.
 */
const APRON = 7.2;

/** Milly's own line, quoted by every crate of her vintage (lore §4/§5, quest 3904). */
const MILLY_FLAVOUR = 'A crate of Milly Osworth\'s grapes — she will want these back.';

/** refill time: one harvest cycle is 12 s, so no order of clicking can strand the objective */
const RESPAWN = 12;

/**
 * The eight crates of Milly's Harvest, as she left them for the cart: three stacked down the
 * harvest apron on the lane side (the walking line from the bridge), two at the mouths of the rows
 * at the barn end, three back down the apron on the far side. A loop, not a hunt: measured
 * nearest-neighbour 4.6–7.0 m, every crate flat ground (|∇h| ≤ 0.018), every crate ≥ 5.0 m from a
 * Vineyard.ts scenery crate that wears the same plank skin, and no crate in the lane's bed or
 * inside a canopy band.
 *
 * `open: true` is not decoration: LootSystem hands that flag to buildCrate(), which adds the
 * gold ground ring (RingGeometry Ø1.44, unfogged) — the only harvestable cue that exists without
 * editing the loot or ui lanes, and the reason each crate is set explicitly rather than defaulting.
 * `rotation` squares each crate to the rows it sleeps beside instead of LootSystem's index spin.
 */
const MILLY_CRATES: Array<{ id: string; along: number; perp: number }> = [
  // lane-side apron, east from the gate gap — the first three a volunteer walking the lane sees.
  // `perp` steps in by 0.15 m each because the lane curves toward the vines going east: these three
  // values are the ones that hold `roadClear` (distance past the painted bed) at +0.24…0.52 m.
  { id: 'crate_1', along: -10.0, perp: -7.05 },
  { id: 'crate_2', along: -3.0, perp: -7.0 },
  { id: 'crate_3', along: 4.0, perp: -6.9 },
  // the barn end: at the mouths of the rows, past the last post, inside the fence
  { id: 'crate_4', along: END_HEADLAND, perp: -ROW_PITCH },
  { id: 'crate_5', along: END_HEADLAND, perp: ROW_PITCH },
  // the far apron, walked back west toward the abbey road
  { id: 'crate_6', along: 4.0, perp: APRON },
  { id: 'crate_7', along: -3.0, perp: APRON },
  { id: 'crate_8', along: -10.0, perp: APRON },
];

export const HARVEST_SPOTS: HarvestSpot[] = MILLY_CRATES.map((c, i) => ({
  id: c.id, pos: at(c.along, c.perp),
  item: 'millys_harvest', label: 'Crate of grapes', flavour: MILLY_FLAVOUR,
  respawn: RESPAWN, open: true,
  // square to the rows with a hand-placed tilt so the row of crates is not one mirror image
  rotation: +(ROW_YAW + (i % 3 - 1) * 0.22).toFixed(3),
}));

/**
 * Flavour barrels on the harvest apron — scenery, never interactable. Placed at the two ends of the
 * crate run (so they frame it rather than crowd it: ≥ 5 m from every harvest crate, measured) and on
 * the same flat apron strip, not in the lane's painted bed — the previous table had one barrel
 * 1.5 m from a harvest crate and both lane-side barrels standing in the road.
 */
export const VINEYARD_BARRELS: Vec2[] = [
  at(-13.5, -7.05),  // west end of the apron, first thing seen walking up from the bridge
  at(11.5, -6.9),    // east end of the apron, on the way to the barn
  at(9.0, 8.2),      // south side, behind the rows
];

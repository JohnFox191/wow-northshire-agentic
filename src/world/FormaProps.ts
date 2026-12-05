/**
 * FormaProps — additive, self-contained placement of the shipped Forma `.glb` dressing props.
 *
 * `buildFormaProps(game)` returns a THREE.Group named 'formaProps' SYNCHRONOUSLY (null only if
 * called before `game.world` exists); the individual instances fill in asynchronously as
 * ModelLibrary resolves each url, so a missing `.glb` simply never appears — never a boot gate.
 *
 * GROUNDING: outdoor props sample `game.world.ctx.y(x, z)` (which already honours any building
 * surface). Abbey interior / terrace props instead use the EXPLICIT authored heights below —
 * they mirror `src/world/Abbey.ts` `FLOOR` (the terrace the whole complex stands on) and the
 * nave flagstone slab `FLOOR + 0.12`. They are duplicated deliberately: Abbey's internals are
 * not exported, and an authored constant is the right source for a fitted interior prop (the raw
 * heightfield under the abbey is ~0.9 m and would sink it).
 *
 * TIER AWARENESS (perf lane — SwiftShader ≥10 fps gate): each instance carries a `minTier`
 * ('minimal' = always, 'low' = full+low, 'full' = full only). Placement is gated on the tier AT
 * BOOT (boot cost = what the pacing verdict was measured on); `game.bus.on('quality.tier')` then
 * (a) toggles `.visible` of already-placed instances on any change and (b) on a tier UPGRADE
 * lazily places the rows the new tier unlocks, exactly once each (B41v6). The old premise —
 * "the governor only steps down, so skipping a load is free headroom" — died with B17's two-way
 * hysteresis; with boot-at-low it silently cost every machine that earned `full` its 18 full-tier
 * props (measured 80/15 vs 98/19). Nothing is ever un-placed or reloaded.
 *
 * CALL ORDER — READ THIS BEFORE MOVING THE CALL SITE. `buildFormaProps(game)` MUST be called
 * AFTER `game.start()`, not before, and the reason is not visible from this file: `World` is
 * itself a registered system, and `World.init()` — which runs `ctx.init(mats)` and creates the
 * `HeightField` that `Ctx.y(x, z)` reads — only executes inside `start()`. Called earlier, the
 * outdoor grounding path throws on `this.hf.at()`, `window.__game` is never assigned, and the page
 * is a black screen. That happened: the placement doc specified an anchor before `game.start()`
 * and it was merged, `npx tsc --noEmit` returned 0 and `vite build` was green, so only a boot
 * probe caught it. See the P0 post-mortem in `docs/BASELINE_DIRECTOR_CHECK.md` and the matching
 * comment at `src/main.ts`. **A seam that reads terrain must be called after the terrain exists;
 * no type system can see that, so no build gate will.**
 */
import * as THREE from 'three';
import type { Game, QualityTier } from '../state/types';
import { LANDMARKS } from '../data/layout';
import { ModelLibrary } from '../models/ModelLibrary';

/** Mirror of Abbey.ts FLOOR (terrace-top) + the nave interior slab top (FLOOR + 0.12 = 1.57). */
const TERRACE_TOP = 1.45;
const NAVE_FLOOR = 1.57;

/** Quality ordering, lowest = cheapest = fewest props. An instance shows when the current tier
 *  ranks at or above its minTier. */
const TIER_RANK: Record<QualityTier, number> = { minimal: 0, low: 1, full: 2 };
const shownAt = (minTier: QualityTier, tier: QualityTier): boolean => TIER_RANK[tier] >= TIER_RANK[minTier];

/** One placement: world x/z, facing rotY (0 = front faces south/+Z per the asset contract), the
 *  ground height ('ground' = sample ctx.y, else an explicit abbey constant), the tier gate, and a
 *  one-line lore anchor that also becomes the object's debug name. */
interface PropSpec {
  url: string;
  x: number;
  z: number;
  rotY: number;
  y: number | 'ground';
  /** Extra vertical offset after grounding (e.g. sink a wide flat base into road camber). */
  yOff?: number;
  minTier: QualityTier;
  tag: string;
}

// Named-landmark anchors (src/data/layout.ts — the coordinate bible) so offsets read as lore,
// not magic numbers. Metres, +X east / +Z south, origin = Abbey centre.
const F = LANDMARKS.farmPlots;   // west farmstead cluster
const M = LANDMARKS.mineEntrance; // Echo Ridge Mine portal
const V = LANDMARKS.vineyard;     // SE vineyard rows
const G = LANDMARKS.garrickShack; // Garrick's hut E of the vineyards
const E = LANDMARKS.eastBlockade; // felled logs closing the Eastvale road
const RB = LANDMARKS.riverBridgeE; // stone arch on the east road over the river

/** THE PLACEMENT TABLE — see docs/FORMA_PLACEMENT.md for per-row rationale and the tier cut table. */
const PROP_TABLE: readonly PropSpec[] = [
  // ---- Northshire Abbey (interior floor 1.57 / terrace 1.45), liturgy axis runs N–S ----
  { url: 'abbey_pew_row',      x: 6.1,  z: 5.0,   rotY: -1.5708, y: NAVE_FLOOR,  minTier: 'minimal', tag: 'abbey nave monks’ stalls (E run)' },
  { url: 'abbey_pew_row',      x: 6.1,  z: -4.2,  rotY: -1.5708, y: NAVE_FLOOR,  minTier: 'low',     tag: 'abbey nave monks’ stalls (E run N)' },
  { url: 'abbey_pew_row',      x: -6.0, z: -4.2,  rotY: 1.5708,  y: NAVE_FLOOR,  minTier: 'low',     tag: 'abbey nave monks’ stalls (W run)' },
  { url: 'abbey_altar',        x: 11.5, z: -3.0,  rotY: -1.5708, y: NAVE_FLOOR,  minTier: 'minimal', tag: 'abbey altar, chancel end of the liturgy axis' },
  { url: 'abbey_candelabra',   x: 5.9,  z: -10.5, rotY: -1.5708, y: NAVE_FLOOR,  minTier: 'full',    tag: 'abbey standing candle stand by the north nave wall' },
  { url: 'abbey_candelabra',   x: 1.6,  z: -17.0, rotY: 0,       y: TERRACE_TOP, minTier: 'low',     tag: 'processional candelabra on the terrace by ABBEY.northDoor (0,-14)' },
  // ---- Westbrook farm plots (west farm road) — village well, harvest, livestock ----
  { url: 'northshire_well',    x: F.x + 6.0,   z: F.z + 4.0,  rotY: 0.7854, y: 'ground', minTier: 'minimal', tag: 'farmstead village well beside the plots (-72,42)' },
  { url: 'northshire_haybail', x: F.x + 2.0,   z: F.z - 6.0,  rotY: 0.4,    y: 'ground', minTier: 'low',     tag: 'harvest hay bail at the west farm plots' },
  { url: 'northshire_haybail', x: F.x + 8.5,   z: F.z + 0.5,  rotY: 1.9,    y: 'ground', minTier: 'full',    tag: 'second hay bail stacked by the yard' },
  { url: 'northshire_trough',  x: F.x + 4.5,   z: F.z + 6.5,  rotY: 3.1416, y: 'ground', minTier: 'low',     tag: 'livestock water trough beside the farm yard' },
  // ---- East road / Eastvale blockade — felled timber closing the road ----
  { url: 'eastvale_log_pile',  x: E.x - 11.0,  z: E.z + 8.0,  rotY: 0,      y: 'ground', minTier: 'low',     tag: 'felled logs beside the Eastvale road — `eastBlockade` (118,-6); moved (112,-1.5)→(107,2): road shoulder measures 40 cm relief vs 104 cm at the old spot (lead HeightField probe)' },
  { url: 'eastvale_log_pile',  x: RB.x - 4.5,  z: RB.z - 6.0, rotY: -0.5,   y: 'ground', minTier: 'full',    tag: 'timber pile by the east river crossing (riverBridgeE 40,-6)' },
  // ---- Echo Ridge Mine (north mine road) — winding gear and spoil ----
  { url: 'mine_lift_frame',    x: M.x + 7.0,   z: M.z - 1.5,  rotY: -1.5708, y: 'ground', minTier: 'minimal', tag: 'winding/lift frame beside the mine portal (mineEntrance 8,-95)' },
  { url: 'mine_debris',        x: M.x - 13.5,  z: M.z - 3.5,  rotY: 2.66,    y: 'ground', minTier: 'minimal', tag: 'spoil/timber debris from the mine mouth' },
  // ---- Defias bandit camps (vineyards SE, Garrick’s shack E) ----
  { url: 'defias_camp',        x: V.x + 12.0,  z: V.z - 8.0,  rotY: -0.6,    y: 'ground', minTier: 'minimal', tag: 'Defias camp in the vineyards (quest defias 70,46 / vineyard 78,52)' },
  { url: 'defias_camp',        x: G.x - 6.5,   z: G.z + 4.5,  rotY: 2.6,     y: 'ground', minTier: 'full',    tag: 'Defias lookout pack by Garrick’s shack (112,60)' },
  // ---- Kobold camps on the north mine road — use the landmark anchors directly ----
  { url: 'kobold_camp_pack',   x: LANDMARKS.koboldCampA.x, z: LANDMARKS.koboldCampA.z, rotY: 1.5708,  y: 'ground', minTier: 'minimal', tag: 'kobold vermin camp A on the mine road (-14,-72)' },
  { url: 'kobold_camp_pack',   x: LANDMARKS.koboldCampB.x, z: LANDMARKS.koboldCampB.z, rotY: -1.5708, y: 'ground', minTier: 'low',     tag: 'kobold labourer camp B (30,-78)' },
  // ---- Goldshire road south — waygate marker mid-tangent bridge→gate ----
  { url: 'waygate_arch',       x: (LANDMARKS.sRoadSouthBridge.x + LANDMARKS.southGate.x) / 2 + 3, z: (LANDMARKS.sRoadSouthBridge.z + LANDMARKS.southGate.z) / 2 - 4, rotY: -0.661, y: 'ground', minTier: 'minimal', tag: 'waygate straddling the Goldshire road at (12,91) — rotY snapped to the exact mainS chord bearing atan2(-14,18) = -0.661 of segment (14,86)→(2,104); mesh-triangle occupancy verified the opening void |x|<2.1 walks along local +Z, so the portal lies square on the road tangent. Moved from (8,95): 113 cm heightfield relief buried its 7.1 m base there vs 35 cm here (L3G relief audit + lead HeightField probe)' },
];

/** A placed (or in-flight) instance plus the tier it needs, so the governor can hide it later. */
interface Placed {
  obj: THREE.Object3D | null;
  minTier: QualityTier;
}

/**
 * Build the Forma dressing props group. Call AFTER `game.world` is initialised (World.init has
 * run, so terrain/abbey surfaces exist and ctx.y answers correctly). Returns synchronously;
 * instances populate asynchronously via ModelLibrary. Null ONLY when `game.world` is null.
 */
export function buildFormaProps(game: Game): THREE.Group | null {
  // BOOT SAFETY (Director): this module's own contract says a missing prop beats a black
  // screen, but the previous version threw from Ctx.y when called before World.init() had
  // created the HeightField, which killed boot outright. Refuse-and-warn instead, so a wrong
  // call site degrades to 'props absent' rather than 'game absent'.
  const w = game.world as unknown as ({ ctx?: { hf?: unknown } } | null);
  if (!w || !w.ctx || !w.ctx.hf) {
    console.warn('[forma] world not initialised (ctx.hf absent) - skipping prop placement');
    return null;
  }

  const world = game.world;
  if (!world) return null; // must run after world init — nothing to ground props against yet

  const group = new THREE.Group();
  group.name = 'formaProps';
  const placed: Placed[] = [];

  // PERF SEAM (Round 2b, deliverable 5): `?noforms=1` places ZERO Forma props so the harness can
  // measure the props' real per-frame cost by diffing `lastFrameCalls` with the seam off/on at an
  // identical pose. It returns the SAME empty, named group (so the scene child still exists and
  // `__PERF_CENSUS__` shows formaProps = 0 draws) and publishes the flag on `window` for the
  // harness to PROVE the toggle actually took effect. No shipped URL sets it; default = props on.
  const noforms = ['1', 'true', 'yes'].includes((new URLSearchParams(location.search).get('noforms') || '').toLowerCase());
  (window as unknown as { __FORMA_NOFORMS?: boolean }).__FORMA_NOFORMS = noforms;
  if (noforms) {
    // eslint-disable-next-line no-console
    console.log('[forma] ?noforms=1 — prop placement disabled (perf seam: props off)');
    return group;
  }

  // B41v6 (Director placement question, answered): placement is gated on the tier AT BOOT for the
  // boot cost, and lazily EXTENDED to exactly once per row when a tier PROMOTION unlocks it.
  // The old premise — "the governor only steps down, so an unplaced prop can never become wanted"
  // — died with B17's two-way hysteresis and became a permanent loss with B41v5's boot-at-low: a
  // machine that earned `full` never created the 18 full-tier abbey props (80/15 vs 98/19 meshes,
  // measured). Boot placement is left byte-identical (that is the pacing substrate the MET verdict
  // was measured on); promotion pays its ~18 async loads only on the machine that climbed, seconds
  // after it proved it could afford them.
  const done: (Placed | null)[] = PROP_TABLE.map(() => null);
  const place = (i: number): void => {
    if (done[i]) return;
    const spec = PROP_TABLE[i];
    const { x, z } = spec;
    const y = (spec.y === 'ground' ? world.ctx.y(x, z) : spec.y) + (spec.yOff ?? 0);
    const rec: Placed = { obj: null, minTier: spec.minTier };
    done[i] = rec;
    placed.push(rec);

    // Async fill-in — a missing .glb resolves null and the prop simply never appears.
    // merge:true places from the per-material merged template: the multi-part packs
    // (kobold_camp_pack 89 pre-merge draws, defias_camp 29, mine_lift_frame 24) collapse to
    // their material counts — SwiftShader is draw-bound (L3G census: 373 → 107 full-tier),
    // and single-draw props pay nothing for the option.
    void ModelLibrary.place(`/models/${spec.url}.glb`, new THREE.Vector3(x, y, z), spec.rotY, 1, undefined, { merge: true }).then((obj) => {
      if (!obj) return;
      obj.name = spec.tag;
      // Honour the tier as it is NOW: the governor may have stepped down (or up) mid-load.
      obj.visible = shownAt(spec.minTier, game.quality.tier);
      group.add(obj);
      rec.obj = obj;
    });
  };

  const bootRank = TIER_RANK[game.quality.tier];
  PROP_TABLE.forEach((spec, i) => { if (TIER_RANK[spec.minTier] <= bootRank) place(i); });

  // Governor tier change: hide what is now above the tier (never un-place), and on an UPGRADE
  // lazily place the rows the new tier unlocks — the Abbey gets its full-tier dressing back the
  // moment the session earns the tier it was authored for.
  let lastRank = bootRank;
  game.bus.on('quality.tier', (p) => {
    const rank = TIER_RANK[p.tier];
    for (const h of placed) {
      if (h.obj) h.obj.visible = shownAt(h.minTier, p.tier);
    }
    if (rank > lastRank) PROP_TABLE.forEach((spec, i) => { if (TIER_RANK[spec.minTier] <= rank) place(i); });
    lastRank = Math.max(lastRank, rank);   // unlock is monotonic: place once, forever known
  });

  return group;
}

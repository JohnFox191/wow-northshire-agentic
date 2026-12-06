/**
 * PropTable — SHARED placement infrastructure for the round-3 landmark packs
 * (`src/world/landmarks/*`). This file is owned by the world-landmarks-forma LANE
 * ORCHESTRATOR and is FROZEN for the L3 family workers: they fill their own
 * PROP_TABLE rows in their own pack file and never edit this one.
 *
 * The contract is deliberately the same one `src/world/FormaProps.ts` established,
 * because that is the seam the perf lane measures and the culling lane indexes:
 *
 *  - ASYNC FILL-IN: `makeLandmarkPack` returns a THREE.Group synchronously; each
 *    instance appears via ModelLibrary when the `.glb` resolves. A missing asset
 *    simply never appears — never a boot gate, never a throw.
 *  - GROUNDING: `y:'ground'` samples `world.ctx.y(x, z)` (terrain height + any
 *    built surface the Abbey installed). Props are NEVER floated: no y guessed
 *    constants outside this path except an authored abbey-interior height.
 *  - TIER GATE: every row carries a minTier ('minimal' always / 'low' full+low /
 *    'full' full-only). Boot places what the boot tier affords; `quality.tier`
 *    then toggles visibility and lazily (once) places rows a promotion unlocks.
 *    This is what lets the governor drop the packs on a slow machine — the pack
 *    rides the SAME tier toggle as the shipped Forma dressing.
 *  - PERF TAGS: every placed instance carries
 *    `userData.landmark = { pack, tag, minTier }` so the dressing/culling census
 *    (`__PERF_CENSUS__`, draw audits) can attribute and distance-cull these
 *    groups exactly like the `formaProps` group.
 *
 * URL CONTRACT: a row's `url` is the bare file name; the pack lands at
 * `/models/landmarks/<family>/<url>.glb` (family = the pack's family string).
 */
import * as THREE from 'three';
import type { Game, QualityTier } from '../../state/types';
import { ModelLibrary } from '../../models/ModelLibrary';

/** One placement — identical semantics to FormaProps' PropSpec (round-3 lane twin). */
export interface LandmarkSpec {
  /** file name under /models/landmarks/<family>/ (no extension) */
  url: string;
  /** world metres, +X east / +Z south, origin = Abbey centre (layout.ts bible) */
  x: number;
  z: number;
  /** facing, 0 = front faces south (+Z) per the asset contract */
  rotY: number;
  /** 'ground' = sample ctx.y (terrain + built surfaces); a number is an authored height */
  y: number | 'ground';
  /** extra vertical offset after grounding (sink a wide flat base into road camber etc.) */
  yOff?: number;
  /** tier at which this row first shows: 'minimal' always, 'low' full+low, 'full' full-only */
  minTier: QualityTier;
  /** one-line lore anchor; becomes the object's debug name */
  tag: string;
  /** full path override (e.g. '/models/mine_cart.glb') for reusing a shipped asset
   *  that predates the landmarks/ tree; wins over the family-composed url */
  absUrl?: string;
}

const TIER_RANK: Record<QualityTier, number> = { minimal: 0, low: 1, full: 2 };
const shownAt = (minTier: QualityTier, tier: QualityTier): boolean =>
  TIER_RANK[tier] >= TIER_RANK[minTier];

interface Placed { obj: THREE.Object3D | null; minTier: QualityTier }

/**
 * Build a placement function for one family pack. Returns `(game) => Group | null`
 * with the exact FormaProps call contract: MUST be called AFTER `game.start()`
 * (World.init creates the HeightField ctx.y reads — see FormaProps.ts P0 note);
 * refuses with a warn + null if the world is not initialised; returns synchronously.
 */
export function makeLandmarkPack(
  family: string,
  specs: readonly LandmarkSpec[],
): (game: Game) => THREE.Group | null {
  return (game: Game): THREE.Group | null => {
    const w = game.world as unknown as ({ ctx?: { hf?: unknown } } | null);
    if (!w || !w.ctx || !w.ctx.hf) {
      // eslint-disable-next-line no-console
      console.warn(`[landmarks:${family}] world not initialised (ctx.hf absent) - skipping placement`);
      return null;
    }
    const world = game.world;
    if (!world) return null;

    const group = new THREE.Group();
    group.name = `landmark-${family}`;
    const placed: Placed[] = [];

    const done: (Placed | null)[] = specs.map(() => null);
    const place = (i: number): void => {
      if (done[i]) return;
      const spec = specs[i];
      const { x, z } = spec;
      const y = (spec.y === 'ground' ? world.ctx.y(x, z) : spec.y) + (spec.yOff ?? 0);
      const rec: Placed = { obj: null, minTier: spec.minTier };
      done[i] = rec;
      placed.push(rec);

      // merge:true: per-material merged template — SwiftShader is draw-bound, same rule
      // that collapsed the shipped packs (kobold_camp 89 -> 8 draws). Missing .glb -> null
      // -> the row silently never appears. Never rejects.
      const url = spec.absUrl ?? `/models/landmarks/${family}/${spec.url}.glb`;
      void ModelLibrary.place(url, new THREE.Vector3(x, y, z), spec.rotY, 1, undefined, { merge: true })
        .then((obj) => {
          if (!obj) return;
          obj.name = spec.tag;
          obj.userData.landmark = { pack: family, tag: spec.tag, minTier: spec.minTier };
          // TRAP for visibility probes: hiding via this ROOT .visible leaves every child
          // mesh answering visible===true — probe ancestor-effectively, see qa_fleet/probes.cjs.
          obj.visible = shownAt(spec.minTier, game.quality.tier);
          group.add(obj);
          rec.obj = obj;
        });
    };

    const bootRank = TIER_RANK[game.quality.tier];
    specs.forEach((spec, i) => { if (TIER_RANK[spec.minTier] <= bootRank) place(i); });

    // Governor tier change: hide what rose above the tier (never un-place); on an
    // UPGRADE lazily place newly unlocked rows exactly once (B41v6 monotonic unlock).
    let lastRank = bootRank;
    game.bus.on('quality.tier', (p) => {
      const rank = TIER_RANK[p.tier];
      for (const h of placed) if (h.obj) h.obj.visible = shownAt(h.minTier, p.tier);
      if (rank > lastRank) specs.forEach((spec, i) => { if (TIER_RANK[spec.minTier] <= rank) place(i); });
      lastRank = Math.max(lastRank, rank);
    });

    return group;
  };
}

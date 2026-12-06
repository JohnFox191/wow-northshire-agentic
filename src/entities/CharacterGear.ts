/**
 * CharacterGear — who wears what.
 *
 * The Forma character kits (docs/FORMA_LANE_NPC.md) are the silhouette layer on top of the
 * procedural humanoid rigs: a marshal is not just "human_m_mail with different colours" any more,
 * he is mail pauldrons + a crested helm + a militia spear. This file is the ONLY place that
 * decides which unit wears which piece and where it mounts, so the mount numbers can be read and
 * argued about in one screen instead of scattered through three systems.
 *
 * MOUNT NUMBERS, cross-checked against src/entities/builders/Human.ts (which is where the rig
 * geometry is authored):
 *   head centre        y = 1.67   (the merged body's skull sphere; NPCs do not animate a head
 *                                  group, so headgear hangs off the rig root)
 *   waist / belt line  y = 0.965
 *   arm pivot          (±0.27, 1.44, 0) — a child of `rig.armL/armR` is in pivot-local space,
 *                      i.e. body coordinates MINUS the pivot, so a pauldron authored around its
 *                      own shoulder joint hangs at the arm group's origin and swings with it.
 *   right hand         (0.28, 0.90, 0.10) body-space → (0.01, -0.54, 0.10) armR-local
 *
 * Everything here is additive and fails open: an asset that is not on the server leaves the
 * procedural body untouched, so a dropped `.glb` is a plainer NPC, never a naked one and never a
 * boot failure.
 */
import * as THREE from 'three';
import { mountForma, formaKit } from './FormaCharacters';
import type { Rig } from './builders/geo';
import type { KoboldRig } from './builders/Kobold';
import type { MobKind, NpcDef } from '../state/types';

const M = (name: string) => `/models/${name}.glb`;

/**
 * P1-2b — a character kit that did not load is LOUD, because since P1-2 silent degradation is a real
 * visual defect rather than a cosmetic one.
 *
 * Before P1-2 (`abd1a97`) a Defias thug carried a procedural bandana baked into `buildHuman`, so a
 * missing `defias_bandana_hood.glb` cost the player one accessory. P1-2 correctly removed that
 * procedural bandana — the Forma hood IS the canonical silhouette cue now — which means the same
 * missing asset now leaves a completely plain head. The fail-open contract still holds (a dropped
 * `.glb` must never break the boot), but "never break the boot" was being read as "say nothing", and
 * the only thing the game said was one `console.warn` per url from `ModelLibrary` (:156-160), which no
 * harness row can see because the suite's error row counts console ERRORS. A degraded NPC that passes
 * every gate is the bug.
 *
 * Why the check is a promise and not a null test: `mountForma` cannot fail at call time — it returns a
 * synchronously-constructed `THREE.Group` and only fills it if the kit resolves
 * (`FormaCharacters.ts:211` returns early on a miss), so an empty group is indistinguishable at the
 * call site. Re-calling `formaKit(url, opts)` therefore costs nothing and observes the truth exactly:
 * it memoises on url + recolor + hide (`FormaCharacters.ts:115-121`) and hands back the SAME
 * in-flight promise the mount is waiting on. No timer, no settle-window guess, no second fetch, and
 * `ModelLibrary` is not modified.
 */
const gearMissing = new Set<string>();
const gearRequested = new Set<string>();
/** urls a gear mount asked for and the asset layer could not deliver (sorted, deduplicated) */
export function missingGearAssets(): string[] { return [...gearMissing].sort(); }
/** every gear url this module has ever asked for, so a harness can tell "nothing missing" from "nothing asked" */
export function requestedGearAssets(): string[] { return [...gearRequested].sort(); }

function mountGear(root: Parameters<typeof mountForma>[0], url: string, opts: Parameters<typeof mountForma>[2] = {}): THREE.Group {
  // the ONE real mountForma call; every other mount in this file goes through this wrapper. (My first
  // pass turned this line into a recursive call to mountGear by a blanket string replace -- the same
  // "silent no-op / intent-as-fact" class this repo keeps catching -- and tsc:7022 named it exactly.)
  const g = mountForma(root, url, opts);
  gearRequested.add(url);
  void formaKit(url, opts).then((kit) => {
    if (kit || gearMissing.has(url)) return;
    gearMissing.add(url);
    // One console.error per url, and deliberately an ERROR: the fleet's "zero console errors" row is
    // supposed to go red when an NPC is standing about half-dressed. The fail-open behaviour is
    // unchanged -- the rig still renders, the game still boots -- only the silence is removed.
    console.error(`[gear] character kit asset did not load: ${url} -- the unit that wears it is rendering without it. `
      + `Since P1-2 the Forma kit is the canonical cue (the procedural bandana was removed from buildHuman), `
      + `so this is a visible regression, not a cosmetic miss. Procedural fallback still applies, by design.`);
  });
  return g;
}

const HEAD_Y = 1.67;
const WAIST_Y = 0.965;

export interface GearSpec {
  /** Stormwind militia helm; `crest` recolours its crest material (0xc9a13c gold, 0xa83232 red) */
  helm?: { crest?: number };
  /** mail/plate pauldrons on both shoulders */
  pauldron?: boolean;
  /** militia spear in the right hand */
  spear?: boolean;
  /** leather belt + shoulder baldric; `buckle` recolours the buckle/gold bit */
  baldric?: { buckle?: number };
  /** Defias blood-red bandana + burlap hood */
  bandanaHood?: boolean;
}

/**
 * Put the gear on a humanoid rig. `rig.armL/armR` are the swinging arm pivots; head gear hangs
 * off the root because the procedural humanoid has no head joint. Every `pos` is the crafter's
 * shipped datum (docs/FORMA_LANE_NPC.md), not a guess, and every mount is scale 1.0 because the
 * assets were authored at the rig's own decimetres.
 */
export function equipHuman(rig: Rig, spec: GearSpec): void {
  const root = rig.root;
  if (spec.helm) {
    // datum = the bowl rim that rests on the skull; a 0.30 m head (buildHuman's skull sphere is
    // r 0.14 at y 1.67 with the hair cap over it) sits inside the 0.38 bowl
    mountGear(root, M('npc_militia_helm'), {
      pos: [0, HEAD_Y + 0.02, 0],
      recolor: spec.helm.crest === undefined ? undefined : { helm_crest: spec.helm.crest },
      name: 'gear_helm',
    });
  }
  if (spec.baldric) {
    mountGear(root, M('npc_belt_baldric'), {
      pos: [0, WAIST_Y, 0],
      recolor: spec.baldric.buckle === undefined ? undefined : { belt_gold: spec.baldric.buckle },
      name: 'gear_baldric',
    });
  }
  if (spec.bandanaHood) {
    // datum = the crown line: the mask hangs to -0.13 (over the chin), the hood cowl to +0.37
    mountGear(root, M('defias_bandana_hood_SABOTAGED_FOR_P1_2b'), { pos: [0, HEAD_Y - 0.06, 0], name: 'gear_bandana' });
  }
  if (spec.pauldron && rig.armL && rig.armR) {
    // datum is the shoulder joint, which IS the pivot these meshes sit on; the bowl is symmetric
    // in x (±0.205 measured) so the same mesh serves both shoulders, lifted 1 cm to overlap the
    // torso's shoulder cap instead of leaving a seam
    mountGear(rig.armL, M('npc_pauldron'), { pos: [0, 0.01, 0], name: 'gear_pauldron_L' });
    mountGear(rig.armR, M('npc_pauldron'), { pos: [0, 0.01, 0], name: 'gear_pauldron_R' });
  }
  if (spec.spear && rig.armR) {
    mountGear(rig.armR, M('npc_spear'), { pos: [0.01, -0.54, 0.1], rotX: -0.05, name: 'gear_spear' });
  }
}

/** The kobold candle-helmet: replaces the procedural hide cap + green flame blob when it lands. */
export function equipKobold(rig: KoboldRig): void {
  const flame = rig.candle.getObjectByName('flame');
  mountGear(rig.root, M('kobold_candle_crown'), {
    // datum = the rim that grips the skull: the hide cap it replaces centred at y 1.08, the
    // asset's rim drops 0.169 below the mount to wrap the head sphere (r 0.17 at y 0.9)
    pos: [0, 1.08, 0], name: 'gear_crown',
    hideOnLoad: rig.candle.getObjectByName('candle_prop'),
    // the shipped crown carries its own emissive flame, so the old green blob goes with the cap —
    // but the candle GROUP stays in the graph: EnemySystem hangs its three pooled point lights on
    // it, and it reads flameAnchor to put that light where the flame actually is now.
    onMount: () => {
      if (flame) flame.visible = false;
      rig.candle.userData.flameAnchor = [0, 1.4, 0];
    },
  });
}

/** Per-NPC gear, by roster id first (the two named officers the QA pass called out), then by
 *  model class so every guard in the valley gets the same treatment without a roster edit. */
export function gearForNpc(def: NpcDef): GearSpec {
  switch (def.id) {
    case 'willem':
      // the deputy at the gate: leather + spear + a red-crested helm he is clearly too young for
      return { helm: { crest: 0xa83232 }, spear: true, baldric: { buckle: 0xc9a13c } };
    case 'mcbride':
      // the marshal: the only man in the valley with gold trim on his helm and mail on both shoulders
      return { helm: { crest: 0xf0c860 }, pauldron: true, spear: true, baldric: { buckle: 0xf0c860 } };
    default:
      break;
  }
  switch (def.model) {
    case 'guard':
      // guards already wear a readable procedural helm + blue cape (humanStyle 'guard'), so they
      // get mail on the shoulders only — two helms on one head is worse than one
      return { pauldron: true };
    case 'human_m_mail':
      return { pauldron: true, spear: true, baldric: { buckle: 0xc9a13c } };
    default:
      return {};
  }
}

/** Per-mob gear (the bestiary half of QA finding #4: kobolds with candles, Defias with bandanas). */
export function gearForMob(kind: MobKind): GearSpec {
  switch (kind) {
    case 'defias_thug':
    case 'garrick_padfoot':
      return { bandanaHood: true };
    default:
      return {};
  }
}

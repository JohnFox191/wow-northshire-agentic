/**
 * GearModels — procedural low-poly wearables for the hero, in the house style.
 *
 * HOUSE DISCIPLINE (same as builders/Human.ts, which this file must never edit): every wearable is
 * assembled from `prim.*` chamfered/tapered primitives through `GeoMerge` and baked into ONE mesh,
 * drawn with ONE gear-local vertex-coloured Lambert. All wearables together cost ≤ 5 draw calls
 * (weapon, shield, plate, helm, cloak) — the layer's whole budget.
 *
 * CONVENTIONS each builder keeps, so the socket's own transform is the only placement data:
 *  · WEAPON  — origin in the fist, blade/haft running +Y (exactly like the hero's own hammer group,
 *              which is the node `findHeroSockets()` hands back as `handR`);
 *  · SHIELD  — origin at the boss, face normal +Z (forward), plate in the X/Y plane;
 *  · PLATE   — origin at the chest front plane, running ±Y and buried −Z into the torso;
 *  · HELM    — origin at the crown, dome above / nasal forward;
 *  · CLOAK   — origin at the shoulder line, hem running −Y and −Z.
 *
 * QUALITY HAS TO READ (QA round 3 §4 "the player must look like they get better"):
 *  common = bare steel, uncommon = gold trim, rare = a blown-out (emissive) edge. The emissive is
 *  free: `GeoMerge.add({shade})` multiplies the VERTEX colour, so a rim authored at shade 2.6+ burns
 *  past white under the same shared Lambert — no second material, no extra draw call.
 *
 * SHIPPED ART WINS (docs/QA_ROUND3_FEEDBACK.md §4): when the art lane exports a real `.glb` for an
 * item id, adding one line to `GEAR_GLB` is all it takes — `attachShipped` HEAD-probes the url once,
 * and on a hit replaces the procedural stand-in through ModelLibrary. A 404 is the normal state
 * today and is silent: the fallback stays, nothing throws, nothing warns.
 */
import * as THREE from 'three';
import { GeoMerge, charMaterial, prim } from '../entities/builders/geo';
import { PAL } from '../data/palette';
import { ModelLibrary, resolveAssetUrl } from '../models/ModelLibrary';
import type { ItemDef } from '../state/types';

export type EquipSlot = NonNullable<ItemDef['equip']>['slot'];
/** what the visual layer actually hung on the hero, for the `gear.equipped` payload + chat line. */
export type WearableVisual = 'sword' | 'dagger' | 'hammer' | 'staff' | 'shield' | 'plate' | 'helm' | 'cloak';

const STEEL = PAL.stoneLight, STEEL_DK = PAL.stoneMid, GOLD = PAL.goldTrim, GOLD_HI = PAL.stormwindGold;
const BLUE = PAL.stormwindBlue, BLUE_DK = 0x24407f, LEATHER = 0x6b4a2a, LEATHER_DK = 0x3a2a18;
const WOOD = PAL.bark;

/** Emissive blow-out multiplier for a rare item's edge band (vertex colour × 2.8 → past white). */
const EMIT = 2.8;

interface Trim { color: number; hi: number; emit: number }
/** quality 1 common · 2 uncommon (gold trim) · 3 rare (emissive edge). */
export function trimFor(quality: number): Trim {
  if (quality >= 3) return { color: GOLD, hi: GOLD_HI, emit: EMIT };
  if (quality >= 2) return { color: GOLD, hi: GOLD_HI, emit: 1 };
  return { color: STEEL_DK, hi: STEEL, emit: 1 };
}

// ---------------------------------------------------------------- material (ONE for all gear)

let gearMat: THREE.MeshLambertMaterial | null = null;
/**
 * A CLONE of the shared character Lambert, not the shared instance: PlayerAvatar fades only its own
 * hero-local material on death, so gear sharing it would either never fade (shared) or make every
 * NPC in the valley translucent (mutating the shared one). One clone = one material for five meshes.
 */
export function gearMaterial(): THREE.MeshLambertMaterial {
  if (!gearMat) { gearMat = charMaterial().clone(); gearMat.name = 'gear'; }
  return gearMat;
}

/** Death fade: the gear ghosting with its owner (one material, so one write). */
export function setGearOpacity(alpha: number): void {
  const m = gearMaterial();
  const want = alpha < 0.999;
  m.opacity = alpha;
  // flipping `transparent` changes the program three picked at first compile — it needs the re-upload
  if (m.transparent !== want) { m.transparent = want; m.needsUpdate = true; }
}

function meshOf(g: GeoMerge): THREE.Mesh {
  return new THREE.Mesh(g.build(), gearMaterial());
}

// ---------------------------------------------------------------- main-hand weapons

/** One-hander: leather grip, crossguard, tapered blade with a fuller, pyramid point. */
function buildSword(quality: number, long: boolean): THREE.Mesh {
  const t = trimFor(quality);
  const m = new GeoMerge();
  const len = long ? 0.78 : 0.6;
  m.add(prim.taper(0.052, 0.052, 0.062, 0.062, 0.17, 0.02), { y: 0.015, color: LEATHER_DK });        // grip
  m.add(prim.box(0.06, 0.03, 0.06), { y: 0.115, color: t.color });                                   // grip collar
  m.add(prim.box(0.21, 0.045, 0.055), { y: 0.145, color: t.color, shade: 0.94 });                   // crossguard
  m.add(prim.sphere(0.038, 6, 4), { y: 0.185, color: t.hi, shade: t.emit });                         // pommel-ish jewel
  m.add(prim.taper(0.075, 0.028, 0.058, 0.022, len, 0.02), { y: 0.165 + len / 2, color: STEEL, shade: 1.06 });
  m.add(prim.box(0.02, len * 0.9, 0.03), { y: 0.17 + len / 2, color: STEEL_DK, shade: 0.9 });        // fuller
  m.add(prim.cone(0.05, 0.12, 4), { y: 0.175 + len + 0.05, color: STEEL, shade: 1.12 });             // point
  if (t.emit > 1) {
    // rare: the two cutting edges burn
    for (const sx of [-1, 1]) {
      m.add(prim.box(0.014, len * 0.86, 0.012), { x: 0.033 * sx, y: 0.18 + len / 2, color: GOLD_HI, shade: EMIT });
    }
  }
  return meshOf(m);
}

/** Dagger: short wide blade, no crossguard flourish — reads fast and cheap next to the sword. */
function buildDagger(quality: number): THREE.Mesh {
  const t = trimFor(quality);
  const m = new GeoMerge();
  m.add(prim.taper(0.048, 0.048, 0.056, 0.056, 0.13, 0.018), { y: 0.01, color: LEATHER });
  m.add(prim.box(0.13, 0.035, 0.045), { y: 0.09, color: t.color });
  m.add(prim.taper(0.062, 0.024, 0.045, 0.018, 0.34, 0.016), { y: 0.28, color: STEEL, shade: 1.08 });
  m.add(prim.cone(0.04, 0.09, 4), { y: 0.49, color: STEEL, shade: 1.14 });
  if (t.emit > 1) m.add(prim.box(0.07, 0.3, 0.01), { y: 0.28, color: GOLD_HI, shade: EMIT });
  return meshOf(m);
}

/** Two-handed hammer: haft, gold collar, chunky double-face head (the hero's own, gilded up). */
function buildHammer(quality: number): THREE.Mesh {
  const t = trimFor(quality);
  const m = new GeoMerge();
  m.add(prim.taper(0.048, 0.048, 0.056, 0.056, 0.66, 0.018), { y: 0.24, color: WOOD });
  m.add(prim.box(0.055, 0.05, 0.055), { y: 0.06, color: LEATHER_DK });
  m.add(prim.box(0.095, 0.07, 0.095), { y: 0.55, color: t.color, shade: 0.98 });                     // collar
  m.add(prim.box(0.28, 0.24, 0.2), { y: 0.7, color: STEEL, shade: 1.08 });                            // head
  m.add(prim.box(0.32, 0.15, 0.12), { y: 0.7, color: STEEL_DK, shade: 0.84 });                        // dark faces
  for (const sx of [-1, 1]) m.add(prim.box(0.03, 0.2, 0.16), { x: 0.15 * sx, y: 0.7, color: STEEL, shade: 1.12 });
  if (t.emit > 1) m.add(prim.box(0.3, 0.045, 0.21), { y: 0.82, color: GOLD_HI, shade: EMIT });
  else m.add(prim.box(0.3, 0.035, 0.21), { y: 0.82, color: t.color, shade: 0.96 });
  return meshOf(m);
}

/** Quarterstaff: shaft with a leather wrap and a gold-shod butt + head. */
function buildStaff(quality: number): THREE.Mesh {
  const t = trimFor(quality);
  const m = new GeoMerge();
  m.add(prim.taper(0.04, 0.04, 0.046, 0.046, 1.22, 0.014), { y: 0.52, color: WOOD });
  m.add(prim.box(0.055, 0.2, 0.055), { y: 0.1, color: LEATHER_DK });                                 // wrap
  m.add(prim.cyl(0.045, 0.05, 0.09, 6), { y: -0.08, color: t.color });                               // ferrule
  m.add(prim.cyl(0.05, 0.045, 0.1, 6), { y: 1.16, color: t.color });                                 // top ferrule
  m.add(prim.sphere(0.062, 6, 4), { y: 1.25, color: t.hi, shade: t.emit > 1 ? EMIT : 1.05 });        // shod knob
  return meshOf(m);
}

/** Stormwind shield: kite plate, gold rim, boss + the house device. Sized and hung so it breaks the
 *  torso silhouette from BEHIND as much as it shows its face from the front (QA §4). */
function buildShield(quality: number): THREE.Mesh {
  const t = trimFor(quality);
  const m = new GeoMerge();
  m.add(prim.taper(0.48, 0.085, 0.34, 0.06, 0.5, 0.075), { y: 0.08, z: -0.01, color: BLUE });          // upper plate
  m.add(prim.taper(0.34, 0.06, 0.13, 0.05, 0.3, 0.055), { y: -0.32, z: -0.01, color: BLUE, shade: 0.92 }); // point
  m.add(prim.box(0.5, 0.055, 0.065), { y: 0.34, z: 0.012, color: t.color });                             // top rim
  m.add(prim.box(0.055, 0.56, 0.055), { x: 0.215, y: 0.03, z: 0.005, color: t.color, shade: 0.96 });
  m.add(prim.box(0.055, 0.56, 0.055), { x: -0.215, y: 0.03, z: 0.005, color: t.color, shade: 0.96 });
  m.add(prim.sphere(0.08, 7, 5), { y: 0.08, z: 0.055, color: STEEL, shade: 1.1 });                        // boss
  m.add(prim.box(0.06, 0.06, 0.03), { y: 0.08, z: 0.115, rz: Math.PI / 4, color: t.hi, shade: t.emit > 1 ? EMIT : 1.1 });
  m.add(prim.box(0.17, 0.05, 0.03), { y: -0.05, z: 0.105, color: t.hi, shade: 1.08 });                    // device bar
  m.add(prim.box(0.05, 0.17, 0.03), { y: 0.19, z: 0.105, color: t.hi, shade: 1.08 });                     // device upright
  m.add(prim.box(0.22, 0.075, 0.05), { y: 0.02, z: -0.085, color: LEATHER });                             // grip strap
  m.add(prim.box(0.06, 0.3, 0.05), { y: 0.02, z: -0.095, color: LEATHER_DK });                            // arm strap
  return meshOf(m);
}

// ---------------------------------------------------------------- armour

/**
 * Breastplate + gorget + belt plate + three tassets, merged into ONE mesh and parented to the
 * torso. Soft slots (waist/legs/feet/hands) do NOT add meshes — they step this piece's trim tier,
 * which is the "colour+trim swap" half of the brief and keeps the layer inside its draw budget.
 */
function buildPlate(quality: number, tier: number): THREE.Mesh {
  const t = trimFor(Math.max(quality, tier >= 3 ? 2 : 1));
  const m = new GeoMerge();
  m.add(prim.taper(0.42, 0.24, 0.36, 0.21, 0.36, 0.07), { y: 0.01, z: -0.05, color: STEEL, shade: 1.02 });
  m.add(prim.taper(0.36, 0.2, 0.44, 0.25, 0.1, 0.05), { y: 0.22, z: -0.04, color: STEEL_DK, shade: 1.06 }); // gorget
  m.add(prim.taper(0.4, 0.22, 0.44, 0.24, 0.12, 0.06), { y: -0.24, z: -0.04, color: STEEL_DK, shade: 0.94 }); // faulds
  m.add(prim.box(0.46, 0.075, 0.07), { y: -0.32, z: 0.0, color: t.color, shade: 0.96 });               // belt plate
  for (const tx of [-0.15, 0, 0.15]) {
    m.add(prim.taper(0.11, 0.05, 0.09, 0.04, 0.2, 0.02), { x: tx, y: -0.45, z: 0.02, color: BLUE_DK, shade: 1.02 });
  }
  // front trim: the gold read at 12 m
  m.add(prim.box(0.035, 0.34, 0.02), { x: 0.13, y: 0.01, z: 0.075, color: t.color });
  m.add(prim.box(0.035, 0.34, 0.02), { x: -0.13, y: 0.01, z: 0.075, color: t.color });
  m.add(prim.box(0.3, 0.035, 0.02), { y: 0.14, z: 0.078, color: t.color });
  m.add(prim.box(0.09, 0.09, 0.02), { y: 0.04, z: 0.08, rz: Math.PI / 4, color: t.hi, shade: t.emit > 1 ? EMIT : 1.1 });
  if (t.emit > 1) {
    m.add(prim.box(0.38, 0.03, 0.03), { y: 0.27, z: 0.04, color: GOLD_HI, shade: EMIT });              // rare edge
    for (const sx of [-1, 1]) m.add(prim.box(0.02, 0.3, 0.02), { x: 0.185 * sx, y: 0.02, z: 0.06, color: GOLD_HI, shade: EMIT });
  }
  // tier 2+ (more armour pieces worn) grows a pair of shoulder cops over the hero's own pauldrons
  if (tier >= 2) {
    for (const sx of [-1, 1]) {
      m.add(prim.taper(0.2, 0.22, 0.24, 0.26, 0.11, 0.06), { x: 0.24 * sx, y: 0.22, z: -0.02, color: STEEL, shade: sx > 0 ? 1.08 : 0.96 });
      m.add(prim.box(0.23, 0.03, 0.24), { x: 0.24 * sx, y: 0.15, color: t.color, shade: 0.94 });
    }
  }
  return meshOf(m);
}

/** Sallet-ish helm: dome, cheek plates, nasal, neck roll, gold crest fin. */
function buildHelm(quality: number): THREE.Mesh {
  const t = trimFor(quality);
  const m = new GeoMerge();
  m.add(prim.sphere(0.185, 8, 5), { y: 0.02, sy: 0.82, color: STEEL_DK, shade: 1.04 });
  m.add(prim.box(0.075, 0.14, 0.05), { y: -0.06, z: 0.165, color: STEEL, shade: 1.08 });              // nasal
  for (const sx of [-1, 1]) m.add(prim.taper(0.08, 0.1, 0.07, 0.09, 0.14, 0.03), { x: 0.14 * sx, y: -0.04, z: 0.06, color: STEEL, shade: 0.96 });
  m.add(prim.box(0.26, 0.075, 0.11), { y: -0.1, z: -0.1, color: STEEL_DK, shade: 0.9 });              // neck roll
  m.add(prim.box(0.24, 0.035, 0.2), { y: 0.15, z: -0.01, color: t.color, shade: 0.98 });              // brow band
  m.add(prim.taper(0.045, 0.16, 0.05, 0.2, 0.14, 0.02), { y: 0.2, color: t.hi, shade: t.emit > 1 ? EMIT : 1.08 }); // crest
  return meshOf(m);
}

/**
 * A cloak with a shape: gold clasp, a hem that flaps wider than the shoulders, four scallops. It is longer and
 * wider than the hero's own flat plane so it HIDES that plane instead of competing with it — the
 * slab on his back is a big part of why QA round 3 said "stiff box from behind". The plane is still
 * re-tinted to match, so no colour seam shows at the hem.
 */
function buildCloak(quality: number): THREE.Mesh {
  const m = new GeoMerge();
  const t = trimFor(quality);
  m.add(prim.box(0.5, 0.1, 0.055), { y: 0.0, z: -0.02, color: t.color, shade: 0.98 });                 // clasp band
  m.add(prim.sphere(0.05, 6, 4), { y: 0.0, z: 0.02, color: t.hi, shade: 1.1 });                        // clasp boss
  m.add(prim.taper(0.52, 0.06, 0.68, 0.075, 1.06, 0.06), { y: -0.58, z: -0.06, color: BLUE_DK, shade: 0.99 });
  m.add(prim.box(0.62, 0.05, 0.02), { y: -1.06, z: -0.05, color: t.color, shade: 0.9 });               // hem trim
  for (const tx of [-0.22, -0.075, 0.075, 0.22]) {
    m.add(prim.cone(0.075, 0.14, 3), { x: tx, y: -1.15, z: -0.05, rx: Math.PI, color: BLUE_DK, shade: 0.88 });
  }
  return meshOf(m);
}

// ---------------------------------------------------------------- the one entry point

/** Maps an item onto the wearable the layer actually hangs on a socket. */
export function visualFor(def: ItemDef): WearableVisual | null {
  const slot = def.equip?.slot;
  if (!slot) return null;
  if (slot === 'mainhand') {
    const icon = def.icon;
    if (icon === 'dagger') return 'dagger';
    if (icon === 'hammer2h' || icon === 'hammer') return 'hammer';
    if (icon === 'staff') return 'staff';
    return 'sword';
  }
  if (slot === 'offhand') return 'shield';
  if (slot === 'chest' || slot === 'waist' || slot === 'legs' || slot === 'feet' || slot === 'hands') return 'plate';
  if (slot === 'head') return 'helm';
  if (slot === 'back') return 'cloak';
  return null;
}

/** Builds (but does not parent) the mesh for one item. `tier` = armour pieces worn (plate grows cops). */
export function buildWearable(visual: WearableVisual, def: ItemDef, tier: number): THREE.Mesh | null {
  const q = def.quality;
  switch (visual) {
    case 'sword': return buildSword(q, false);
    case 'dagger': return buildDagger(q);
    case 'hammer': return buildHammer(q);
    case 'staff': return buildStaff(q);
    case 'shield': return buildShield(q);
    case 'plate': return buildPlate(q, tier);
    case 'helm': return buildHelm(q);
    case 'cloak': return buildCloak(q);
    default: return null;
  }
}

/** Authored pose per wearable, in its socket's own space (position = where the socket's offset sits). */
export function poseWearable(visual: WearableVisual, mesh: THREE.Mesh): void {
  mesh.rotation.set(0, 0, 0);
  if (visual === 'shield') {
    // hung at belt height, out off the left arm and canted ~25° so the face reads from the front and
    // the rim reads from behind — flat-forward, it disappears behind the torso at gameplay distance
    mesh.rotation.set(0.14, -0.44, 0.16);
    mesh.position.set(-0.05, 0.16, 0.1);
  } else if (visual === 'cloak') {
    mesh.rotation.set(0.06, 0, 0);                    // a hair of lean-away-from-the-spine
    mesh.position.set(0, 0.04, 0);
  } else if (visual === 'plate') mesh.position.set(0, 0, 0);
  else if (visual === 'helm') mesh.position.set(0, 0.06, 0);
  else mesh.position.set(0, 0, 0);                   // weapons run +Y out of the fist, like the hero's hammer
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.name = `gear:${visual}`;
  mesh.userData.gearOwned = true;                    // marks OUR children inside a shared socket group
}

// ---------------------------------------------------------------- shipped-art override hook

/**
 * item id → shipped `.glb`. EMPTY today: the art lane owns `public/models/**`, and nothing there is
 * a weapon. Adding `militia_shortsword: '/models/gear/militia_shortsword.glb'` is the whole
 * integration — `tryShipped` probes it once per url and never asks again.
 */
export const GEAR_GLB: Record<string, string> = {};

const probed = new Map<string, Promise<THREE.Object3D | null>>();

/**
 * One HEAD probe per url, cached forever. A miss resolves to null WITHOUT a console line (a 404 is a
 * normal answer today), so the before/after evidence never carries a warning it has to explain.
 */
export function tryShipped(url: string): Promise<THREE.Object3D | null> {
  let hit = probed.get(url);
  if (!hit) {
    hit = (async (): Promise<THREE.Object3D | null> => {
      try {
        const r = await fetch(resolveAssetUrl(url), { method: 'HEAD' });
        if (!r.ok) return null;
        const lib = ModelLibrary as unknown as {
          place?: (u: string, p: THREE.Vector3, ry: number, s?: number, remap?: (m: THREE.Material) => THREE.Material) => Promise<THREE.Object3D | null>;
        };
        if (typeof lib.place !== 'function') return null;
        const obj = await lib.place(url, new THREE.Vector3(0, 0, 0), 0, 1, () => gearMaterial());
        return obj;
      } catch { return null; }
    })();
    probed.set(url, hit);
  }
  return hit;
}

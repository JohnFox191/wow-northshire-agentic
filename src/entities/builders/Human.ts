/**
 * Shared low-poly humanoid builder (lore §7 silhouette-first, §3 human = 1.9 m).
 * One merged vertex-coloured bulk + two swinging arm parts = 3 draw calls per person.
 *
 * The bottom of this file also owns `buildHero()` — the PLAYER avatar (B10): the same
 * merge-into-a-few-draw-calls discipline as every other character here, plus the
 * Stormwind blue-and-gold cloth ladder of lore §7/§8 (tabard, gold trim, belt, pauldrons,
 * bracers, boots, scabbard) instead of the old flat-red stack of raw cubes.
 */
import * as THREE from 'three';
import { GeoMerge, charMaterial, meshFrom, prim, type Rig } from './geo';
import { PAL } from '../../data/palette';
import type { NpcDef } from '../../state/types';

export type WeaponKind = 'none' | 'sword' | 'sword2h' | 'club' | 'dagger' | 'staff' | 'pick' | 'shovel' | 'bow' | 'lantern';

export interface HumanOpts {
  skin?: number;
  hair?: number;
  shirt?: number;
  pants?: number;
  boots?: number;
  /** long robe skirt (priests/mages) — replaces visible legs */
  robe?: number;
  cape?: number;
  mail?: boolean;
  /** red burlap bandana over the lower face + headband (Defias look) */
  bandana?: number;
  hood?: number;
  weapon?: WeaponKind;
  /** overall scale (Garrick 1.06, women 0.95) */
  scale?: number;
  bald?: boolean;
  /** vendor pouch / farmer apron block */
  apron?: number;
  helm?: number;
  belt?: number;
  /** hair on the face — brown beard block for militia/marshals */
  beard?: number;
}

const SKIN = 0xd9a066, SKIN_FAIR = 0xe8bc8a, HAIR_BROWN = 0x5a3a22, HAIR_BLONDE = 0xc2a15a,
  HAIR_BLACK = 0x2a2118, STEEL = 0xbcc2c8, LEATHER = 0x6b4a2a, BELT = 0x3a2c1a;

function addWeapon(arm: GeoMerge, kind: WeaponKind, side: 1 | -1): void {
  // Author around the right hand at (0.28, 0.92, 0.06) — merged into the arm mesh.
  const hx = 0.28, hy = 0.9, hz = 0.1;
  switch (kind) {
    case 'sword':
    case 'sword2h': {
      const len = kind === 'sword2h' ? 0.95 : 0.66;
      arm.add(prim.box(0.055, 0.14, 0.055), { x: hx, y: hy - 0.02, z: hz, color: LEATHER });
      arm.add(prim.box(0.17, 0.045, 0.05), { x: hx, y: hy + 0.06, z: hz, color: 0xc9a13c });
      arm.add(prim.box(0.07, len, 0.022), { x: hx, y: hy + 0.1 + len / 2, z: hz, color: STEEL, shade: 1.05 });
      arm.add(prim.cone(0.045, 0.1, 4), { x: hx, y: hy + 0.12 + len, z: hz, color: STEEL });
      break;
    }
    case 'dagger':
      arm.add(prim.box(0.04, 0.1, 0.04), { x: hx, y: hy - 0.02, z: hz, color: LEATHER });
      arm.add(prim.box(0.05, 0.3, 0.018), { x: hx, y: hy + 0.18, z: hz + 0.01, color: STEEL });
      break;
    case 'club':
      arm.add(prim.cyl(0.045, 0.07, 0.62, 6), { x: hx, y: hy + 0.3, z: hz, color: 0x6b5138 });
      arm.add(prim.sphere(0.08, 6, 4), { x: hx, y: hy + 0.6, z: hz, color: 0x7a5a33 });
      break;
    case 'staff':
      arm.add(prim.cyl(0.035, 0.035, 1.5, 6), { x: hx, y: hy + 0.62, z: hz, color: 0x7a5a33 });
      arm.add(prim.sphere(0.06, 6, 4), { x: hx, y: hy + 1.4, z: hz, color: 0xc9a13c });
      break;
    case 'pick':
      arm.add(prim.cyl(0.03, 0.035, 0.8, 6), { x: hx, y: hy + 0.38, z: hz, rx: 0.25, color: 0x6b5138 });
      arm.add(prim.box(0.34, 0.06, 0.06), { x: hx, y: hy + 0.78, z: hz + 0.06, ry: 0.5, color: 0x8e959f });
      break;
    case 'shovel':
      arm.add(prim.cyl(0.028, 0.028, 0.95, 6), { x: hx, y: hy + 0.45, z: hz, color: 0x7a5a33 });
      arm.add(prim.box(0.14, 0.2, 0.03), { x: hx, y: hy + 0.98, z: hz, color: 0x8e959f });
      break;
    case 'bow':
      arm.add(prim.cyl(0.03, 0.03, 0.9, 6), { x: hx + 0.02 * side, y: hy + 0.4, z: hz + 0.06, rx: 0.12, color: 0x6b5138 });
      break;
    case 'lantern':
      arm.add(prim.box(0.11, 0.14, 0.11), { x: hx, y: hy + 0.16, z: hz + 0.04, color: 0x5a340b });
      arm.add(prim.box(0.07, 0.09, 0.07), { x: hx, y: hy + 0.16, z: hz + 0.04, color: 0xffd100, shade: 1.4 });
      break;
    case 'none':
    default:
      break;
  }
}

/** Builds a humanoid rig. `opts` fully drives the silhouette + colours. */
export function buildHuman(opts: HumanOpts = {}): Rig {
  const o: HumanOpts & { skin: number; hair: number; shirt: number; pants: number; boots: number; weapon: WeaponKind } = {
    skin: SKIN, hair: HAIR_BLACK, shirt: 0x6e6a5f, pants: 0x40382c, boots: LEATHER, weapon: 'none',
  };
  Object.assign(o, opts);

  const body = new GeoMerge();
  const robe = o.robe;
  // --- legs / boots ---
  if (!robe) {
    for (const sx of [-1, 1]) {
      body.add(prim.box(0.17, 0.8, 0.2), { x: 0.115 * sx, y: 0.45, color: o.pants });
      body.add(prim.box(0.19, 0.17, 0.3), { x: 0.115 * sx, y: 0.085, z: 0.035, color: o.boots });
    }
  } else {
    body.add(prim.cyl(0.24, 0.4, 0.92, 8), { y: 0.47, color: robe, shade: 0.92 });
    body.add(prim.box(0.34, 0.1, 0.28), { y: 0.06, color: robe, shade: 0.7 });
  }
  // --- torso ---
  body.add(prim.box(0.44, 0.2, 0.27), { y: 0.93, color: o.pants, shade: 0.9 });
  body.add(prim.box(0.43, 0.56, 0.27), { y: 1.22, color: o.mail ? 0x7d848c : o.shirt });
  if (o.mail) {
    body.add(prim.box(0.46, 0.24, 0.3), { y: 1.4, color: 0x9aa1a8, shade: 1.08 });
    body.add(prim.sphere(0.13, 6, 4), { x: 0.26, y: 1.45, color: 0x8e959f });
    body.add(prim.sphere(0.13, 6, 4), { x: -0.26, y: 1.45, color: 0x8e959f });
    body.add(prim.box(0.05, 0.1, 0.06), { x: 0.12, y: 1.52, z: -0.14, color: 0xc9a13c });
  }
  if (o.apron !== undefined) {
    body.add(prim.box(0.34, 0.5, 0.06), { y: 1.1, z: 0.15, color: o.apron });
    body.add(prim.box(0.3, 0.06, 0.05), { y: 1.42, z: 0.14, color: o.apron, shade: 0.85 });
  }
  body.add(prim.box(0.46, 0.09, 0.29), { y: 0.965, color: o.belt ?? BELT });
  body.add(prim.box(0.08, 0.07, 0.04), { y: 0.965, z: 0.155, color: 0xc9a13c });
  if (o.cape !== undefined) {
    body.add(prim.box(0.46, 0.86, 0.04), { y: 1.18, z: -0.17, color: o.cape, shade: 0.9 });
    body.add(prim.box(0.4, 0.1, 0.05), { y: 1.5, z: -0.15, color: o.cape });
  }
  // --- head ---
  body.add(prim.cyl(0.07, 0.075, 0.09, 6), { y: 1.53, color: o.skin, shade: 0.85 });
  body.add(prim.sphere(0.14, 8, 6), { y: 1.67, sy: 1.12, color: o.skin });
  body.add(prim.box(0.05, 0.05, 0.05), { y: 1.65, z: 0.135, color: o.skin, shade: 0.9 });
  // eyes (+Z is forward)
  for (const sx of [-1, 1]) {
    body.add(prim.box(0.035, 0.03, 0.02), { x: 0.052 * sx, y: 1.69, z: 0.126, color: 0x1b1b22 });
  }
  if (!o.bald && !o.helm) {
    body.add(prim.sphere(0.148, 8, 5), { y: 1.715, sy: 0.7, color: o.hair });
    body.add(prim.box(0.26, 0.16, 0.09), { y: 1.66, z: -0.11, color: o.hair, shade: 0.9 });
  }
  if (o.beard !== undefined) {
    body.add(prim.box(0.16, 0.12, 0.06), { y: 1.585, z: 0.115, color: o.beard, shade: 0.95 });
  }
  if (o.bandana !== undefined) {
    body.add(prim.box(0.2, 0.13, 0.11), { y: 1.6, z: 0.075, color: o.bandana });
    body.add(prim.box(0.3, 0.06, 0.24), { y: 1.73, color: o.bandana, shade: 0.92 });
    body.add(prim.box(0.12, 0.14, 0.05), { y: 1.53, z: -0.12, color: o.bandana, shade: 0.8 });
  }
  if (o.hood !== undefined) {
    body.add(prim.cone(0.21, 0.34, 7), { y: 1.79, z: -0.03, color: o.hood, shade: 0.95 });
    body.add(prim.box(0.3, 0.1, 0.1), { y: 1.66, z: -0.16, color: o.hood, shade: 0.8 });
  }
  if (o.helm !== undefined) {
    body.add(prim.sphere(0.165, 8, 5), { y: 1.7, sy: 0.85, color: o.helm });
    body.add(prim.box(0.05, 0.2, 0.06), { y: 1.84, color: 0xc9a13c });
    body.add(prim.box(0.06, 0.16, 0.05), { y: 1.68, z: 0.15, color: o.helm, shade: 0.7 });
  }

  const bodyMesh = meshFrom(body);

  // --- arms (pivot at the shoulder so they can swing) ---
  const mkArm = (side: 1 | -1, withWeapon: WeaponKind): THREE.Object3D => {
    const arm = new GeoMerge();
    const px = 0.27 * side;
    arm.add(prim.box(0.13, 0.5, 0.14), { x: px, y: 1.19, color: o.mail ? 0x8e959f : o.shirt, shade: side === 1 ? 1 : 0.94 });
    arm.add(prim.sphere(0.075, 6, 4), { x: px, y: 0.92, z: 0.01, color: o.skin });
    if (o.mail) arm.add(prim.sphere(0.1, 6, 4), { x: px, y: 1.42, color: 0x9aa1a8 });
    if (withWeapon !== 'none') addWeapon(arm, withWeapon, side);
    const pivot: [number, number, number] = [px, 1.44, 0];
    return meshFrom(arm, pivot);
  };
  const w = o.weapon ?? 'none';
  const armR = mkArm(1, w === 'bow' ? 'none' : w);
  const armL = mkArm(-1, w === 'bow' ? 'bow' : 'none');

  const root = new THREE.Group();
  root.add(bodyMesh, armL, armR);
  const k = o.scale ?? 1;
  root.scale.setScalar(k);
  return { kind: 'human', root, body: bodyMesh, armL, armR, height: 1.85 * k };
}

/** Per-NpcDef.model styling — colour language from lore §7 (militia red/blue, monk dun, mail steel). */
export function humanStyle(model: NpcDef['model'], seed = 0): HumanOpts {
  switch (model) {
    case 'human_m_mail':
      return { skin: SKIN, hair: HAIR_BROWN, shirt: 0x6b4a2a, pants: 0x40382c, mail: true, weapon: 'sword', belt: 0x2f2418, beard: HAIR_BROWN };
    case 'human_m_blue':
      return { skin: SKIN_FAIR, hair: HAIR_BLACK, shirt: 0x2f4e9c, pants: 0x33302a, cape: 0x2a5fcc, weapon: 'sword', belt: 0x241c12, beard: 0x3a2a18 };
    case 'human_m_robe':
      return { skin: SKIN_FAIR, hair: HAIR_BLONDE, shirt: 0x8a8577, robe: 0x6e6a5f, boots: 0x4a3a26, weapon: 'staff' };
    case 'human_m_brown':
      return { skin: SKIN, hair: HAIR_BROWN, shirt: 0x7a5a33, pants: 0x4a3a26, boots: 0x4a3a26, apron: 0x8a744e, weapon: 'none' };
    case 'human_f':
      return { skin: SKIN_FAIR, hair: HAIR_BROWN, shirt: 0x8c5a5a, pants: 0x4a3a26, boots: 0x5a340b, scale: 0.95 };
    case 'human_f_robe':
      return { skin: SKIN_FAIR, hair: HAIR_BLACK, shirt: 0x8a8577, robe: 0x7a6f8c, scale: 0.95, hood: 0x5a4a6a, weapon: 'staff' };
    case 'monk':
      return { skin: SKIN, hair: HAIR_BLACK, shirt: 0x6e6a5f, robe: 0x6e6a5f, boots: 0x4a3a26, bald: true, weapon: 'none', belt: 0x5a4a2a };
    case 'guard':
      return { skin: SKIN, hair: HAIR_BLACK, shirt: 0x2f4e9c, pants: 0x2d3440, mail: true, cape: 0x2a5fcc, helm: 0x8e959f, weapon: 'sword', belt: 0x241c12 };
    case 'wounded':
      return { skin: SKIN_FAIR, hair: HAIR_BROWN, shirt: 0x9a9080, pants: 0x4a4238, boots: 0x4a3a26, scale: 0.98 };
    case 'human_m':
    default: {
      const shirts = [0x6e6a5f, 0x7a5a33, 0x556b4a, 0x7a4a3a];
      return { skin: SKIN, hair: seed % 2 ? HAIR_BROWN : HAIR_BLACK, shirt: shirts[seed % shirts.length], pants: 0x40382c, boots: LEATHER };
    }
  }
}

/** Hip height of the player rig, metres — PlayerAvatar's bob and the leg/torso pivots ride on this. */
export const HERO_HIP_Y = 0.9;


// ---------------------------------------------------------------- the hero (B10)

/**
 * The PLAYER avatar, rebuilt for director finding B10 ("crude flat-red blocky figure, no
 * tabard detail, hard cube limbs, lower fidelity than the world"). Same house discipline as
 * Kobold/Wolf: 8 merged parts, 554 triangles, ONE hero-local vertex-coloured Lambert (so
 * PlayerAvatar's death fade never touches the material every NPC shares) plus the cloak's
 * own double-sided cloth.
 *
 * Silhouette first (lore §7): a Northshire militia volunteer in Stormwind blue and gold —
 * `PAL.stormwindBlue` tabard with `PAL.goldTrim` (#c9a13c) trim and the house device over a
 * blue tunic, mail shoulder yoke, steel pauldrons with gold rims, leather bracers, knee-high
 * boots, brass belt buckle, a scabbard off the left hip and a deep blue cloak. Every limb is
 * a `prim.taper` chamfered loft or a bevelled box — no raw cubes — and the colours step as a
 * cloth ladder (dark hose → mid blue tunic → bright tabard → gold → skin at the top), which
 * is what keeps a chunky figure legible at 30 m.
 *
 * The rig handles PlayerAvatar already animates are unchanged: torso/head/armL/armR/legL/
 * legR/cape/hammer, each pivoted at its joint, authored in that joint's local space.
 */
export interface HeroRig {
  kind: 'hero';
  root: THREE.Group;
  torso: THREE.Group; head: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  cape: THREE.Mesh; hammer: THREE.Group;
  /** every mesh of the hero — PlayerAvatar fades these on death */
  meshes: THREE.Mesh[];
  /** hero-local material (clone of the shared character Lambert) */
  material: THREE.MeshLambertMaterial;
  height: number;
}

const HERO_CLOTH = 0x2f4e9c;      // tunic body (PAL.bannerBlue, mid value)
const HERO_CLOTH_HI = 0x3d63bb;   // lit sleeve/chest panels
const HERO_TABARD = 0x2a5fcc;     // PAL.stormwindBlue — the tabard over the mail
const HERO_CAPE = 0x24407f;       // deep blue cloak behind everything
const HERO_TROUSER = 0x3b3a45;    // dark blue-grey hose
const HERO_LEATHER = 0x6b4a2a;
const HERO_LEATHER_DK = 0x3a2a18;

export function buildHero(): HeroRig {
  const gold = PAL.goldTrim, goldHi = PAL.stormwindGold, steel = PAL.stoneMid, steelHi = PAL.stoneLight;
  const skin = PAL.skin, hair = 0x2a1d12, eye = 0x201812;

  // ONE material for the whole hero: cheap state changes, and a death fade that stays local
  const material = charMaterial().clone();
  material.name = 'hero';
  const meshes: THREE.Mesh[] = [];
  const mk = (m: GeoMerge, parent: THREE.Object3D): THREE.Mesh => {
    const mesh = new THREE.Mesh(m.build(), material);
    parent.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  const root = new THREE.Group();

  // ---------------------------------------------------------------- legs (pivot at the hip)
  const legOf = (sx: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(0.115 * sx, HERO_HIP_Y, 0);
    const m = new GeoMerge();
    m.add(prim.taper(0.185, 0.195, 0.16, 0.17, 0.46, 0.05), { y: -0.23, color: HERO_TROUSER });    // thigh
    m.add(prim.taper(0.16, 0.17, 0.135, 0.15, 0.52, 0.04), { y: -0.62, color: HERO_LEATHER });      // knee-high boot
    m.add(prim.box(0.165, 0.13, 0.29), { y: -0.855, z: 0.05, color: HERO_LEATHER_DK, shade: 1.12 }); // boot + toe
    mk(m, g);
    root.add(g);
    return g;
  };
  const legL = legOf(-1);
  const legR = legOf(1);

  // ---------------------------------------------------------------- torso + hips (pivot at the hip)
  const torso = new THREE.Group();
  torso.position.set(0, HERO_HIP_Y, 0);
  root.add(torso);
  {
    const m = new GeoMerge();
    m.add(prim.box(0.4, 0.22, 0.27), { y: 0.1, color: HERO_TROUSER, shade: 0.92 });            // hips
    m.add(prim.box(0.44, 0.1, 0.29), { y: 0.22, color: HERO_LEATHER_DK });                     // leather belt
    m.add(prim.box(0.1, 0.08, 0.035), { y: 0.22, z: 0.155, color: goldHi });                   // brass buckle
    // chest: chamfered + tapered (shoulders wider than the waist) — not a raw cube
    m.add(prim.taper(0.4, 0.27, 0.46, 0.29, 0.42, 0.07), { y: 0.47, color: HERO_CLOTH });
    m.add(prim.taper(0.44, 0.28, 0.5, 0.3, 0.12, 0.06), { y: 0.68, color: steel, shade: 0.95 }); // mail yoke
    // the tabard: bright Stormwind blue over the mail, gold-trimmed, with the house device
    m.add(prim.box(0.28, 0.44, 0.05), { y: 0.46, z: 0.147, color: HERO_TABARD });
    m.add(prim.box(0.24, 0.3, 0.05), { y: 0.16, z: 0.148, color: HERO_TABARD, shade: 0.94 });  // skirt below the belt
    m.add(prim.box(0.035, 0.42, 0.02), { x: 0.145, y: 0.46, z: 0.17, color: gold });            // gold trim, left
    m.add(prim.box(0.035, 0.42, 0.02), { x: -0.145, y: 0.46, z: 0.17, color: gold });           // gold trim, right
    m.add(prim.box(0.3, 0.035, 0.02), { y: 0.26, z: 0.17, color: gold });                      // cross bar
    m.add(prim.box(0.105, 0.105, 0.025), { y: 0.55, z: 0.172, rz: Math.PI / 4, color: goldHi });                   // Stormwind device
    m.add(prim.box(0.36, 0.5, 0.03), { y: 0.44, z: -0.155, color: HERO_CAPE });                 // cloak underlay
    // scabbard hanging back off the left hip
    m.add(prim.box(0.075, 0.46, 0.075), { x: -0.2, y: -0.06, z: -0.02, rx: -0.34, color: HERO_LEATHER_DK });
    mk(m, torso);
  }

  // ---------------------------------------------------------------- head (pivot at the neck)
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);
  {
    const m = new GeoMerge();
    m.add(prim.box(0.15, 0.11, 0.15), { y: -0.02, color: skin, shade: 0.86 });                  // neck
    m.add(prim.taper(0.24, 0.24, 0.28, 0.27, 0.2, 0.06), { y: 0.13, color: skin });             // face, narrow at the chin
    m.add(prim.box(0.26, 0.12, 0.25), { y: 0.26, color: skin, shade: 1.04 });                   // skull
    m.add(prim.box(0.05, 0.06, 0.05), { y: 0.16, z: 0.14, color: skin, shade: 1.12 });          // nose
    m.add(prim.box(0.05, 0.042, 0.03), { x: 0.058, y: 0.2, z: 0.136, color: eye });           // eyes
    m.add(prim.box(0.05, 0.042, 0.03), { x: -0.058, y: 0.2, z: 0.136, color: eye });
    m.add(prim.box(0.26, 0.11, 0.26), { y: 0.335, color: hair });                               // hair cap
    m.add(prim.box(0.24, 0.16, 0.07), { y: 0.26, z: -0.112, color: hair, shade: 0.92 });        // nape
    m.add(prim.box(0.23, 0.06, 0.05), { y: 0.3, z: 0.116, color: hair, shade: 1.15 });          // fringe
    mk(m, head);
  }

  // ---------------------------------------------------------------- arms (pivot at the shoulder)
  const armOf = (sx: number, withHammer: boolean): { g: THREE.Group; hammer: THREE.Group } => {
    const g = new THREE.Group();
    g.position.set(0.28 * sx, 0.55, 0);
    const m = new GeoMerge();
    // pauldron: chamfered slab + gold rim — the Stormwind read at 30 m
    m.add(prim.taper(0.2, 0.21, 0.26, 0.27, 0.12, 0.06), { x: 0.02 * sx, y: 0.03, color: steel, shade: sx > 0 ? 1.05 : 0.95 });
    m.add(prim.box(0.25, 0.035, 0.26), { x: 0.02 * sx, y: -0.045, color: gold, shade: 0.95 });
    m.add(prim.taper(0.15, 0.16, 0.125, 0.135, 0.36, 0.045), { y: -0.25, color: HERO_CLOTH_HI, shade: sx > 0 ? 1 : 0.92 }); // sleeve
    m.add(prim.box(0.135, 0.24, 0.145), { y: -0.55, color: HERO_LEATHER });                     // bracer
    m.add(prim.box(0.12, 0.15, 0.13), { y: -0.71, color: skin, shade: 0.96 });                  // gauntlet/fist
    mk(m, g);
    torso.add(g);

    // war hammer in the right hand: haft + steel collar + block head, pivot in the fist.
    // Offset out and forward of the arm so the weapon breaks the silhouette from the front
    // (dead-centre on the arm, the head vanished behind the bicep at gameplay distance).
    const hammer = new THREE.Group();
    hammer.position.set(0.06 * sx, -0.66, 0.13);
    hammer.rotation.x = -0.12;
    hammer.rotation.y = -0.18 * sx;
    g.add(hammer);
    if (withHammer) {
      const h = new GeoMerge();
      h.add(prim.taper(0.05, 0.05, 0.055, 0.055, 0.78, 0.018), { y: 0.14, color: PAL.bark });   // haft
      h.add(prim.box(0.09, 0.07, 0.09), { y: 0.44, color: steel, shade: 1.1 });                 // collar
      h.add(prim.box(0.26, 0.22, 0.2), { y: 0.58, color: steelHi });                             // head
      h.add(prim.box(0.3, 0.15, 0.12), { y: 0.58, color: steel, shade: 0.82 });                 // head, dark faces
      mk(h, hammer);
    }
    return { g, hammer };
  };
  const armL = armOf(-1, false).g;
  const right = armOf(1, true);
  const armR = right.g;
  const hammer = right.hammer;

  // ---------------------------------------------------------------- cloak (streamed by speed)
  const capeGeo = new THREE.PlaneGeometry(0.56, 0.92, 2, 4);
  const capeMat = new THREE.MeshLambertMaterial({ color: HERO_CAPE, side: THREE.DoubleSide });
  const cape = new THREE.Mesh(capeGeo, capeMat);
  cape.position.set(0, 0.1, -0.19);
  cape.rotation.x = 0.07;
  torso.add(cape);
  meshes.push(cape);

  return {
    kind: 'hero', root, torso, head, armL, armR, legL, legR, cape, hammer,
    meshes, material, height: 1.86,
  };
}

/**
 * Shared low-poly humanoid builder (lore §7 silhouette-first, §3 human = 1.9 m).
 * One merged vertex-coloured bulk + two swinging arm parts = 3 draw calls per person.
 */
import * as THREE from 'three';
import { GeoMerge, meshFrom, prim, type Rig } from './geo';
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

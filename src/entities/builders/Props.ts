/**
 * NPC-adjacent static dressing (vendor wagons, pelt rack, rest bench, headstones, horse
 * pickets). Deliberately self-contained so the courtyard reads correctly even while the
 * world build is still a flat plane.
 */
import * as THREE from 'three';
import { GeoMerge, meshFrom, prim } from './geo';

export type PropKind = 'wagon' | 'pelt_rack' | 'bench' | 'headstone' | 'picket';

export function buildProp(kind: PropKind): THREE.Mesh {
  const g = new GeoMerge();
  switch (kind) {
    case 'wagon': {
      // canvas-top peddler wagon (lore §3: vendor wagons line the west courtyard)
      g.add(prim.box(2.6, 0.3, 1.5), { y: 0.62, color: 0x7a5a33 });
      g.add(prim.box(2.6, 0.5, 0.12), { y: 0.95, z: 0.7, color: 0x6b5138 });
      g.add(prim.box(2.6, 0.5, 0.12), { y: 0.95, z: -0.7, color: 0x6b5138 });
      g.add(prim.box(0.12, 0.6, 1.5), { y: 1.0, x: 1.25, color: 0x6b5138 });
      g.add(prim.box(0.12, 0.6, 1.5), { y: 1.0, x: -1.25, color: 0x6b5138 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(prim.cyl(0.42, 0.42, 0.14, 8), { x: 1.1 * sx, y: 0.42, z: 0.62 * sz, rz: Math.PI / 2, color: 0x5a340b });
      }
      // canvas canopy
      g.add(prim.box(2.9, 0.1, 1.8), { y: 1.95, color: 0xd8cfae, shade: 1.0 });
      g.add(prim.box(2.5, 0.35, 1.5), { y: 1.75, color: 0xe4dcbe, shade: 0.94 });
      for (const sx of [-1, 1]) g.add(prim.cyl(0.05, 0.05, 1.1, 5), { x: 1.15 * sx, y: 1.4, z: 0.75, color: 0x5a340b });
      // goods
      g.add(prim.box(0.5, 0.28, 0.5), { x: -0.6, y: 0.9, color: 0x8a744e });
      g.add(prim.cyl(0.2, 0.2, 0.4, 7), { x: 0.5, y: 0.95, color: 0x9a7b4a });
      break;
    }
    case 'pelt_rack': {
      g.add(prim.cyl(0.07, 0.07, 1.7, 5), { x: -0.7, y: 0.85, color: 0x6b5138 });
      g.add(prim.cyl(0.07, 0.07, 1.7, 5), { x: 0.7, y: 0.85, color: 0x6b5138 });
      g.add(prim.cyl(0.06, 0.06, 1.6, 5), { y: 1.6, rz: Math.PI / 2, color: 0x6b5138 });
      g.add(prim.box(1.2, 0.9, 0.06), { y: 1.05, color: 0x8b8e93, shade: 0.9 });   // scraped pelt
      g.add(prim.box(0.5, 0.7, 0.05), { x: -0.85, y: 1.1, color: 0x6e5738 });       // hanging pelt
      g.add(prim.box(0.45, 0.6, 0.05), { x: 0.9, y: 1.15, color: 0x8a6f4d });
      break;
    }
    case 'bench': {
      g.add(prim.box(1.9, 0.12, 0.55), { y: 0.5, color: 0x7a5a33 });
      g.add(prim.box(1.9, 0.5, 0.1), { y: 0.85, z: -0.24, rx: -0.12, color: 0x7a5a33 });
      for (const sx of [-1, 1]) {
        g.add(prim.box(0.12, 0.5, 0.5), { x: 0.82 * sx, y: 0.25, color: 0x5a340b });
      }
      break;
    }
    case 'headstone': {
      g.add(prim.box(0.55, 0.85, 0.16), { y: 0.42, color: 0x8e959f, ry: 0.2 });
      g.add(prim.sphere(0.28, 6, 4), { y: 0.8, sx: 1, sy: 0.55, sz: 0.3, color: 0x9aa1a8 });
      g.add(prim.box(0.09, 0.34, 0.05), { y: 0.62, z: 0.09, color: 0x6b7178 });
      g.add(prim.box(0.24, 0.08, 0.05), { y: 0.7, z: 0.09, color: 0x6b7178 });
      break;
    }
    case 'picket': {
      for (let i = 0; i < 4; i++) {
        g.add(prim.box(0.14, 1.1, 0.14), { x: i * 1.2 - 1.8, y: 0.55, color: 0x7a5a33 });
      }
      g.add(prim.box(5.2, 0.11, 0.1), { y: 0.85, color: 0x6b5138 });
      g.add(prim.box(5.2, 0.11, 0.1), { y: 0.5, color: 0x6b5138 });
      break;
    }
  }
  return meshFrom(g);
}

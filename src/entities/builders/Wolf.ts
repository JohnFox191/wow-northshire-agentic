/**
 * Wolf builder — lore §6 + timber_wolf.jpg: lean low-slung grey quadruped, dark spiky
 * mane, lighter legs, black paws, bushy tail, big head with pointed ears and red maw.
 * Front/back leg pairs are merged meshes pivoted at the hips for a cheap sine gait.
 */
import * as THREE from 'three';
import { GeoMerge, meshFrom, prim, type Rig } from './geo';

export type WolfVariant = 'timber' | 'young' | 'mangy' | 'pet';

export interface WolfRig extends Rig {
  kind: 'wolf';
  legF: THREE.Object3D;
  legB: THREE.Object3D;
  tail: THREE.Object3D;
  head: THREE.Object3D;
}

export function buildWolf(variant: WolfVariant = 'timber'): WolfRig {
  const young = variant === 'young';
  const pet = variant === 'pet';
  const scale = pet ? 0.6 : young ? 0.82 : variant === 'mangy' ? 1.1 : 1;

  const coat = pet ? 0xc2a15a : variant === 'mangy' ? 0x7a7468 : young ? 0xa7a49a : 0x8b8e93;
  const mane = pet ? 0xa8874a : variant === 'mangy' ? 0x5a554c : 0x4a4f4a;
  const belly = pet ? 0xd8c49a : 0xbdbdb6;
  const paw = 0x2a2a2a;

  // ---- trunk bulk (skull forward = +Z) ----
  const trunk = new GeoMerge();
  trunk.add(prim.sphere(0.28, 8, 6), { y: 0.62, z: -0.1, sx: 0.95, sy: 0.85, sz: 1.5, color: coat });
  trunk.add(prim.sphere(0.24, 8, 6), { y: 0.66, z: 0.28, sx: 0.85, sy: 0.8, sz: 1.1, color: coat, shade: 1.06 });
  trunk.add(prim.box(0.34, 0.16, 0.6), { y: 0.5, z: 0.05, color: belly, shade: 0.95 });   // belly
  trunk.add(prim.sphere(0.2, 7, 5), { y: 0.6, z: -0.5, sx: 0.9, sy: 0.9, sz: 0.8, color: coat, shade: 0.94 }); // haunches
  // spiky mane along the neck/back (the classic WoW wolf silhouette)
  for (let i = 0; i < 5; i++) {
    trunk.add(prim.cone(0.07, 0.19, 4), { y: 0.83 - i * 0.035, z: 0.3 - i * 0.19, rx: -0.5 - i * 0.06, color: mane });
  }

  // ---- head (pivot at the neck so it can nod) ----
  const head = new GeoMerge();
  const hp: [number, number, number] = [0, 0.78, 0.52];
  head.add(prim.sphere(0.17, 8, 6), { y: 0.78, z: 0.52, sx: 1, sy: 0.95, sz: 1.15, color: coat });
  head.add(prim.cone(0.1, 0.3, 6), { y: 0.72, z: 0.72, rx: 1.35, color: coat, shade: 0.96 });   // muzzle
  head.add(prim.box(0.16, 0.07, 0.14), { y: 0.66, z: 0.72, color: 0x7a2a2a });                   // open red maw
  head.add(prim.box(0.05, 0.04, 0.05), { y: 0.75, z: 0.86, color: 0x1a1a1a });                   // nose
  for (const sx of [-1, 1]) {
    head.add(prim.cone(0.07, 0.19, 4), { x: 0.1 * sx, y: 0.94, z: 0.47, rx: -0.15, color: mane }); // ears
    head.add(prim.box(0.045, 0.035, 0.03), { x: 0.085 * sx, y: 0.81, z: 0.66, color: 0xffd100 }); // eyes
  }
  const headMesh = meshFrom(head, hp);

  // ---- tail (pivot at the rump) ----
  const tail = new GeoMerge();
  const tp: [number, number, number] = [0, 0.7, -0.62];
  tail.add(prim.cyl(0.05, 0.1, 0.5, 6), { y: 0.56, z: -0.85, rx: 0.95, color: coat, shade: 0.92 });
  tail.add(prim.sphere(0.09, 6, 5), { y: 0.42, z: -1.06, color: mane });
  const tailMesh = meshFrom(tail, tp);

  // ---- legs: front pair & rear pair, each merged with a hip pivot ----
  const mkLegs = (front: boolean): THREE.Object3D => {
    const legs = new GeoMerge();
    const z = front ? 0.32 : -0.42;
    const upper = front ? 0.12 : 0.13;
    for (const sx of [-1, 1]) {
      const x = (front ? 0.14 : 0.16) * sx;
      const py = front ? 0.62 : 0.6;
      legs.add(prim.box(upper, 0.36, upper + 0.02), { x, y: py - 0.18, z, color: coat, shade: 0.94 });
      legs.add(prim.box(0.1, 0.26, 0.11), { x, y: py - 0.44, z: z + (front ? 0.04 : -0.03), color: coat, shade: 0.86 });
      legs.add(prim.box(0.13, 0.09, 0.2), { x, y: 0.05, z: z + (front ? 0.08 : -0.02), color: paw });
    }
    return meshFrom(legs, [0, front ? 0.62 : 0.6, z]);
  };
  const legF = mkLegs(true);
  const legB = mkLegs(false);

  const root = new THREE.Group();
  root.add(meshFrom(trunk), headMesh, tailMesh, legF, legB);
  root.scale.setScalar(scale);
  return { kind: 'wolf', root, body: root.children[0] as THREE.Mesh, head: headMesh, tail: tailMesh, legF, legB, height: 0.95 * scale };
}

/** Harvest crate + a small glowing highlight ring — LootSystem's Milly's Harvest nodes. */
export function buildCrate(withGlow: boolean): THREE.Group {
  const g = new THREE.Group();
  const m = new GeoMerge();
  m.add(prim.box(0.6, 0.44, 0.5), { y: 0.22, color: 0x8a744e });
  m.add(prim.box(0.64, 0.07, 0.54), { y: 0.4, color: 0x6b5138 });
  m.add(prim.box(0.64, 0.06, 0.54), { y: 0.06, color: 0x6b5138 });
  m.add(prim.box(0.2, 0.1, 0.06), { y: 0.3, z: 0.26, color: 0x6e6a5f });   // stamped label
  m.add(prim.sphere(0.09, 6, 5), { y: 0.46, z: 0.1, color: 0x6a3a6a });     // grapes spilling
  const mesh = meshFrom(m);
  g.add(mesh);
  if (withGlow) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.72, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd100, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.name = 'glow';
    g.add(ring);
  }
  return g;
}

/** Simple wooden barrel — vineyard dressing for the crate area. */
export function buildBarrel(): THREE.Mesh {
  const m = new GeoMerge();
  m.add(prim.cyl(0.3, 0.3, 0.7, 8), { y: 0.35, color: 0x6b5138 });
  m.add(prim.cyl(0.33, 0.33, 0.06, 8), { y: 0.2, color: 0x5a340b });
  m.add(prim.cyl(0.33, 0.33, 0.06, 8), { y: 0.5, color: 0x5a340b });
  return meshFrom(m);
}

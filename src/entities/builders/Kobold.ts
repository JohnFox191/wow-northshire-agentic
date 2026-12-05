/**
 * Kobold builder — lore §6: squat 1.1 m pig-snouted humanoid, mangy brown fur, rag
 * loincloth, huge ears and THE silhouette cue: a candle lantern strapped to its head.
 * Vermin / Worker (leather apron + pick) / Laborer (apron + hammer, slightly bigger).
 */
import * as THREE from 'three';
import { GeoMerge, meshFrom, prim, type Rig } from './geo';

export type KoboldVariant = 'vermin' | 'worker' | 'laborer';

const FUR = 0x8a6f4d, FUR_DARK = 0x6b5138, SNOUT = 0xc98a7a, RAG = 0xa89b7a, WRAP = 0xa83232;

export interface KoboldRig extends Rig {
  kind: 'kobold';
  /** emissive candle head — EnemySystem attaches up to 3 flickering point lights */
  candle: THREE.Object3D;
}

export function buildKobold(variant: KoboldVariant = 'vermin'): KoboldRig {
  const s = variant === 'vermin' ? 1 : variant === 'worker' ? 1.12 : 1.2;
  const body = new GeoMerge();

  // legs (digitigrade, big feet)
  for (const sx of [-1, 1]) {
    body.add(prim.box(0.12, 0.3, 0.14), { x: 0.1 * sx, y: 0.28, color: FUR_DARK });
    body.add(prim.box(0.16, 0.1, 0.26), { x: 0.11 * sx, y: 0.06, z: 0.05, color: FUR });
    // red wrist/shin wraps (kobold_vermin.jpg)
    body.add(prim.box(0.13, 0.07, 0.15), { x: 0.1 * sx, y: 0.4, color: WRAP, shade: 0.9 });
  }
  // hunched torso
  body.add(prim.sphere(0.24, 8, 6), { y: 0.62, z: 0.02, sx: 1.05, sy: 0.92, color: FUR });
  body.add(prim.box(0.3, 0.2, 0.2), { y: 0.72, z: 0.1, color: FUR, shade: 1.06 });
  // rag loincloth / beard tuft
  body.add(prim.box(0.26, 0.26, 0.06), { y: 0.42, z: 0.14, color: RAG, shade: 0.95 });
  body.add(prim.box(0.2, 0.14, 0.05), { y: 0.5, z: 0.16, color: RAG });
  // spine ridge
  for (let i = 0; i < 3; i++) body.add(prim.cone(0.045, 0.1, 4), { y: 0.55 + i * 0.11, z: -0.19, rx: -0.4, color: FUR_DARK });

  // head: pig snout + huge ears
  body.add(prim.sphere(0.17, 8, 6), { y: 0.9, z: 0.03, color: FUR });
  body.add(prim.cone(0.09, 0.22, 6), { y: 0.86, z: 0.19, rx: 1.5, color: SNOUT });   // pig snout
  body.add(prim.box(0.06, 0.04, 0.04), { y: 0.88, z: 0.28, color: 0x4a2a2a });        // nose ring / snout tip
  for (const sx of [-1, 1]) {
    body.add(prim.box(0.045, 0.035, 0.02), { x: 0.06 * sx, y: 0.95, z: 0.17, color: 0xffd100 }); // beady eyes
    body.add(prim.sphere(0.09, 6, 4), { x: 0.18 * sx, y: 0.94, z: -0.01, sx: 0.4, sy: 1.2, sz: 0.9, color: SNOUT, shade: 0.92 }); // big ears
  }

  const bodyMesh = meshFrom(body);

  // candle-helmet: the fallback rig (a hide cap + a stub on the crown). The shipped Forma
  // `kobold_candle_crown.glb` replaces both the cap and the flame at load time — see
  // CharacterGear.equipKobold, which hides 'candle_prop' and the flame mesh once the asset's
  // geometry has actually landed. They are separate meshes (not merged into the body) precisely
  // so that swap is possible.
  const candle = new THREE.Group();
  candle.name = 'kobold_candle';
  const prop = new GeoMerge();
  prop.add(prim.box(0.2, 0.13, 0.2), { y: 1.08, z: 0.0, color: 0x6b5138 });
  prop.add(prim.box(0.22, 0.03, 0.22), { y: 1.16, color: 0x5a340b });
  prop.add(prim.cyl(0.018, 0.018, 0.12, 5), { y: 1.03, z: 0.11, color: 0x8a744e });
  const propMesh = meshFrom(prop);
  propMesh.name = 'candle_prop';
  candle.add(propMesh);

  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0x9dff6a, fog: false }),
  );
  flame.name = 'flame';
  flame.position.set(0, 1.12, 0.11);
  candle.add(flame);

  // arms with tiny dagger / tools
  const mkArm = (side: 1 | -1, tool: 'dagger' | 'pick' | 'hammer' | 'none'): THREE.Object3D => {
    const arm = new GeoMerge();
    const px = 0.2 * side;
    arm.add(prim.box(0.09, 0.36, 0.1), { x: px, y: 0.6, color: FUR, shade: side === 1 ? 1 : 0.94 });
    arm.add(prim.box(0.1, 0.06, 0.11), { x: px, y: 0.48, color: WRAP, shade: 0.85 });
    arm.add(prim.sphere(0.055, 6, 4), { x: px, y: 0.36, color: FUR_DARK });
    if (tool === 'dagger') {
      arm.add(prim.box(0.03, 0.06, 0.03), { x: px, y: 0.34, z: 0.06, color: 0x5a340b });
      arm.add(prim.box(0.035, 0.22, 0.015), { x: px, y: 0.47, z: 0.06, color: 0xbcc2c8 });
    } else if (tool === 'pick') {
      arm.add(prim.cyl(0.022, 0.026, 0.5, 5), { x: px, y: 0.58, z: 0.05, rx: 0.3, color: 0x6b5138 });
      arm.add(prim.box(0.22, 0.04, 0.04), { x: px, y: 0.8, z: 0.13, ry: 0.5, color: 0x8e959f });
    } else {
      arm.add(prim.cyl(0.022, 0.022, 0.4, 5), { x: px, y: 0.54, z: 0.05, color: 0x7a5a33 });
      arm.add(prim.box(0.1, 0.12, 0.05), { x: px, y: 0.76, z: 0.05, color: 0x8e959f });
    }
    return meshFrom(arm, [px, 0.78, 0]);
  };
  const tool = variant === 'vermin' ? 'dagger' : variant === 'worker' ? 'pick' : 'hammer';
  const armR = mkArm(1, tool);
  const armL = mkArm(-1, variant === 'vermin' ? 'none' : tool);

  // worker/laborer leather apron
  if (variant !== 'vermin') {
    const ap = new GeoMerge();
    ap.add(prim.box(0.26, 0.34, 0.05), { y: 0.6, z: 0.17, color: 0x8a744e, shade: 0.9 });
    const apMesh = meshFrom(ap);
    bodyMesh.add(apMesh);
  }

  const root = new THREE.Group();
  root.add(bodyMesh, armL, armR, candle);
  root.scale.setScalar(s);
  return { kind: 'kobold', root, body: bodyMesh, armL, armR, candle, head: candle, height: 1.2 * s };
}

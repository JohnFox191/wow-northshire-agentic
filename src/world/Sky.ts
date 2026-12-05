/**
 * Sky — one gradient dome, a low sun haze in the southwest, and two slow cloud-card
 * layers. Fog is FogExp2 in PAL.fog, matched to the dome's horizon band, which is what
 * makes the far ridges dissolve like Classic's draw-distance fog.
 *
 * PERF (baseline census B1: "sky ≈ 21 draws/frame — every cloud card is its own draw"):
 * the 20 cards used to be 20 `Mesh`es against one material, i.e. 20 draws. They are ONE
 * `InstancedMesh` now — a single draw for the whole overcast, one cloud program — and the
 * two counter-drifting layers live in the instance matrices: `drift(dt)` premultiplies each
 * card's frozen base matrix by its layer's Y-rotation, which is exactly what the two parent
 * `Group.rotation.y` values used to do. 20 matrix writes + a 1.2 kB upload per frame is
 * free next to 19 saved draw calls on a software rasteriser.
 *
 * Nothing about the look moves: same card geometry, same `cloudCard` material, same 20
 * positions/scales/rotations, same angular speeds and signs. Cloud order inside the merged
 * draw is no longer back-to-front per card, but every card is the same near-white puff at
 * α 0.55 with `depthWrite:false`, so the composite is a soft overcast either way.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { uni } from './Kit';
import { makeCanvas, css, rgba, mulberry32, blobWrap, toTex } from './ProceduralTextures';
import type { Mats } from './Mats';

export interface Sky { group: THREE.Group; drift: (dt: number) => void }

/** cloud layers: card count + angular drift speed (rad/s), exactly as the two Groups did */
const CLOUD_LAYERS: ReadonlyArray<{ n: number; spd: number }> = [
  { n: 12, spd: 0.0035 },
  { n: 8, spd: -0.0016 },
];

export function buildSky(mats: Mats): Sky {
  const g = new THREE.Group();
  g.name = 'sky';

  // vertical gradient dome with a warm horizon band (canvas 32 × 256, vertex-coloured
  // would cost an attribute; a 8 kB texture is cheaper and softer)
  const k = makeCanvas(32, 256);
  const c = k.c;
  const grad = c.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, css(PAL.stormwindBlue));
  grad.addColorStop(0.18, css(PAL.skyZenith));
  grad.addColorStop(0.45, css(mix(PAL.skyZenith, PAL.skyHorizon, 0.7)));
  grad.addColorStop(0.72, css(PAL.skyHorizon));
  grad.addColorStop(0.86, css(mix(PAL.skyHorizon, PAL.sunTint, 0.55)));
  grad.addColorStop(1.0, css(mix(PAL.skyHorizon, PAL.stoneShadow, 0.35)));
  c.fillStyle = grad;
  c.fillRect(0, 0, 32, 256);
  const tex = toTex(k.canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 18, 14),
    uni('skyDome', { map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  dome.name = 'skyDome';
  g.add(dome);

  // sun haze low in the southwest (matches the directional light direction)
  const sunDir = new THREE.Vector3(-0.62, 0.26, -0.55).normalize();
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({
    map: mats.sun.map ?? null, color: 0xfff0cf, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false, opacity: 0.9,
  }));
  sun.position.copy(sunDir).multiplyScalar(240);
  sun.scale.setScalar(120);
  g.add(sun);
  // broad bloom just above the horizon in the same direction
  const bloom = new THREE.Sprite(new THREE.SpriteMaterial({
    map: mats.sun.map ?? null, color: 0xffd9a8, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false, opacity: 0.45,
  }));
  bloom.position.copy(sunDir).multiplyScalar(235).setY(26);
  bloom.scale.set(300, 180, 1);
  g.add(bloom);

  // ---- cloud cards: two counter-drifting layers of stretched puffs, ONE draw call
  const cloudTex = makeCanvas(128);
  const cc = cloudTex.c;
  cc.clearRect(0, 0, 128, 128);
  const R = mulberry32(77);
  for (let i = 0; i < 16; i++) blobWrap(cc, 64 + (R() - 0.5) * 70, 64 + (R() - 0.5) * 46, 14 + R() * 26, rgba(0xffffff, 0.5 + R() * 0.4), 128, 128);
  const ct = toTex(cloudTex.canvas);
  ct.wrapS = ct.wrapT = THREE.ClampToEdgeWrapping;
  const cloudMat = uni('cloudCard', { map: ct, color: 0xf7fbff, transparent: true, opacity: 0.55, depthWrite: false, fog: false });

  // every card keeps the transform it had as its own Mesh (position on a ring, a stretched
  // quad tilted almost flat, yawed outward) — only the container changes.
  const total = CLOUD_LAYERS.reduce((n, l) => n + l.n, 0);
  const base: THREE.Matrix4[] = [];
  const layerOf: number[] = [];
  const p = new THREE.Vector3(), s = new THREE.Vector3();
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  CLOUD_LAYERS.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) {
      const ang = (i / L.n) * Math.PI * 2 + li * 0.7;
      const rr = 150 + li * 60 + (i % 3) * 22;
      p.set(Math.cos(ang) * rr, 70 + li * 34 + (i % 4) * 9, Math.sin(ang) * rr);
      e.set(-Math.PI / 2 + 0.12, 0, ang);          // Object3D default 'XYZ', as before
      q.setFromEuler(e);
      s.set(60 + (i % 5) * 26, 16 + (i % 3) * 8, 1);
      base.push(new THREE.Matrix4().compose(p, q, s));
      layerOf.push(li);
    }
  });
  const card = new THREE.PlaneGeometry(1, 1);
  const clouds = new THREE.InstancedMesh(card, cloudMat, total);
  clouds.name = 'cloudCards';
  // one merged ring spanning r ≈ 68…336 m: culling it by its (tiny) card bounds would make
  // the overcast vanish, and per-card culling is what produced the variable draw count.
  clouds.frustumCulled = false;
  for (let i = 0; i < total; i++) clouds.setMatrixAt(i, base[i]!);
  clouds.instanceMatrix.needsUpdate = true;
  g.add(clouds);

  let t = 0;
  const spin = [new THREE.Matrix4(), new THREE.Matrix4()];
  const m = new THREE.Matrix4();
  return {
    group: g,
    drift: (dt: number) => {
      t += dt;
      spin[0]!.makeRotationY(t * CLOUD_LAYERS[0]!.spd);
      spin[1]!.makeRotationY(t * CLOUD_LAYERS[1]!.spd);
      for (let i = 0; i < total; i++) {
        m.copy(spin[layerOf[i]!]!).multiply(base[i]!);   // parent rotation ∘ card transform
        clouds.setMatrixAt(i, m);
      }
      clouds.instanceMatrix.needsUpdate = true;
    },
  };
}

function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

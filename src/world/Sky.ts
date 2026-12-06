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

export interface DayState {
  sunDir: [number, number, number];   // unit vector, world space (x,y,z), y = elevation
  sunColour: number;                   // sRGB hex
  sunIntensity: number;
  ambientColour: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColour: number;
}
export interface Sky {
  group: THREE.Group;
  drift: (dt: number) => void;
  /** B20: pose the sky + sun to a time of day. t01 in [0,1] (0 = midnight, 0.25 sunrise,
   *  0.5 noon, 0.75 sunset). Deterministic + cheap: retints one dome texture, moves/tints two
   *  sprites + the cloud material. Nothing calls this by default, so the shipped default stays
   *  the fixed B4 golden-day pose. Scene LIGHTS (directional/hemi/ambient/fog) are posed by
   *  World.setTimeOfDay, which snapshots its own construction lights so golden hour is a
   *  provable no-op — Sky only owns the visual dome/sun/bloom/cloud. */
  setTimeOfDay: (t01: number) => void;
}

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
  grad.addColorStop(0.0, css(mix(PAL.stormwindBlue, PAL.skyZenith, 0.45)));
  grad.addColorStop(0.18, css(PAL.skyZenith));
  grad.addColorStop(0.45, css(mix(PAL.skyZenith, PAL.skyHorizon, 0.72)));
  grad.addColorStop(0.72, css(PAL.skyHorizon));
  grad.addColorStop(0.86, css(mix(PAL.skyHorizon, PAL.sunTint, 0.62)));
  grad.addColorStop(1.0, css(mix(PAL.skyHorizon, PAL.stoneShadow, 0.22)));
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

  // sun haze in the south-west, matching the directional light (World.ts construction sun)
  const sunDir = new THREE.Vector3(-0.60, 0.40, 0.44).normalize();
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
  // B34: blobWrap TILES its blobs across the borders, so the puff filled the quad right to its
  // rectangular edge → a stretched near-flat card, seen from below against the sky, foreshortened
  // into a mottled grey RECTANGLE (upper-left at the east-bridge pose). Multiply the alpha by a
  // radial vignette so every card fades to fully transparent at its border: a soft oval puff at
  // any orientation/stretch. Zero new draws (same InstancedMesh + material).
  cc.globalCompositeOperation = 'destination-in';
  const vg = cc.createRadialGradient(64, 64, 0, 64, 64, 64);
  vg.addColorStop(0, 'rgba(255,255,255,1)');
  vg.addColorStop(0.6, 'rgba(255,255,255,0.82)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  cc.fillStyle = vg; cc.fillRect(0, 0, 128, 128);
  cc.globalCompositeOperation = 'source-over';
  const ct = toTex(cloudTex.canvas);
  ct.wrapS = ct.wrapT = THREE.ClampToEdgeWrapping;
  // W1: the overcast read. 20 near-white cards at α 0.55 over the whole sky ring were
  // flattening the dome into one pale sheet; α 0.44 with a warm tint leaves puffs that read
  // as fair-weather cloud against a blue sky instead of a ceiling.
  const cloudMat = uni('cloudCard', { map: ct, color: 0xfffaf0, transparent: true, opacity: 0.44, depthWrite: false, fog: false });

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

  // ---- B20: named day/night poses. goldenHour is SNAPSHOTTED from the shipped construction
  // state (B4 warm key), so setTimeOfDay(GOLDEN_T) is a pixel-equivalent no-op by construction.
  const GOLDEN_T = 0.22;
  const gold = {
    sunP: sun.position.clone(), sunC: (sun.material as THREE.SpriteMaterial).color.getHex(), sunO: (sun.material as THREE.SpriteMaterial).opacity,
    bloomP: bloom.position.clone(), bloomC: (bloom.material as THREE.SpriteMaterial).color.getHex(), bloomO: (bloom.material as THREE.SpriteMaterial).opacity,
    domeTint: 0xffffff, cloudC: cloudMat.color.getHex(),
  };
  const noon = {
    sunP: new THREE.Vector3(40, 216, 64), sunC: 0xfff6e2, sunO: 1.0, bloomP: new THREE.Vector3(36, 205, 58), bloomC: 0xffeccf, bloomO: 0.3,
    domeTint: 0xe3f0ff, cloudC: 0xffffff,
  };
  const night = {
    sunP: new THREE.Vector3(-72, -144, -120), sunC: 0x30405f, sunO: 0.0, bloomP: new THREE.Vector3(-70, -140, -118), bloomC: 0x30405f, bloomO: 0.0,
    domeTint: 0x2a3550, cloudC: 0x2a3450,
  };
  const KEYS: Array<[number, typeof gold]> = [[0, night], [GOLDEN_T, gold], [0.5, noon], [0.78, gold], [1, night]];

  let t = 0;
  const spin = [new THREE.Matrix4(), new THREE.Matrix4()];
  const m = new THREE.Matrix4();
  const vTmp = new THREE.Vector3();

  return {
    group: g,
    setTimeOfDay: (t01: number) => {
      const u = Math.max(0, Math.min(1, t01));
      let A = KEYS[0]!, B = KEYS[KEYS.length - 1]!, f = 0;
      for (let i = 0; i < KEYS.length - 1; i++) {
        if (u >= KEYS[i]![0] && u <= KEYS[i + 1]![0]) { A = KEYS[i]!; B = KEYS[i + 1]!; f = (u - A[0]) / Math.max(1e-6, B[0] - A[0]); break; }
      }
      const P = A[1], Q = B[1];
      const cmix = (a: number, b: number, k: number) => (k <= 0 ? a : k >= 1 ? b : mix(a, b, k));   // exact at endpoints
      const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

      sun.position.copy(vTmp.lerpVectors(P.sunP, Q.sunP, f));
      (sun.material as THREE.SpriteMaterial).color.setHex(cmix(P.sunC, Q.sunC, f));
      (sun.material as THREE.SpriteMaterial).opacity = lerp(P.sunO, Q.sunO, f);
      bloom.position.copy(vTmp.lerpVectors(P.bloomP, Q.bloomP, f));
      (bloom.material as THREE.SpriteMaterial).color.setHex(cmix(P.bloomC, Q.bloomC, f));
      (bloom.material as THREE.SpriteMaterial).opacity = lerp(P.bloomO, Q.bloomO, f);
      (dome.material as THREE.MeshBasicMaterial).color.setHex(cmix(P.domeTint, Q.domeTint, f));
      cloudMat.color.setHex(cmix(P.cloudC, Q.cloudC, f));
    },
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

/**
 * Sky — one gradient dome, a low sun haze in the southwest, and two slow cloud-card
 * layers. Fog is FogExp2 in PAL.fog, matched to the dome's horizon band, which is what
 * makes the far ridges dissolve like Classic's draw-distance fog.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { uni } from './Kit';
import { makeCanvas, css, rgba, mulberry32, blobWrap, toTex } from './ProceduralTextures';
import type { Mats } from './Mats';

export interface Sky { group: THREE.Group; drift: (dt: number) => void }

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

  // ---- cloud cards: two layers of stretched puffs, very slow. PERF(B1): each layer is
  // now ONE InstancedMesh (was 12 + 8 separate Meshes = 20 draws) — identical geometry,
  // material and per-card transform, but one draw per layer. drift() rotates the two
  // instanced meshes exactly as the two layer Groups used to, so the parallax is unchanged.
  const cloudTex = makeCanvas(128);
  const cc = cloudTex.c;
  cc.clearRect(0, 0, 128, 128);
  const R = mulberry32(77);
  for (let i = 0; i < 16; i++) blobWrap(cc, 64 + (R() - 0.5) * 70, 64 + (R() - 0.5) * 46, 14 + R() * 26, rgba(0xffffff, 0.5 + R() * 0.4), 128, 128);
  const ct = toTex(cloudTex.canvas);
  ct.wrapS = ct.wrapT = THREE.ClampToEdgeWrapping;
  const cloudMat = uni('cloudCard', { map: ct, color: 0xf7fbff, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
  const layers: THREE.InstancedMesh[] = [];
  const cm = new THREE.Matrix4(); const cq = new THREE.Quaternion(); const ce = new THREE.Euler(); const cv = new THREE.Vector3(); const cs = new THREE.Vector3();
  for (let L = 0; L < 2; L++) {
    const n = L === 0 ? 12 : 8;
    const geo = new THREE.PlaneGeometry(1, 1);
    const inst = new THREE.InstancedMesh(geo, cloudMat, n);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + L * 0.7;
      const rr = 150 + L * 60 + (i % 3) * 22;
      ce.set(-Math.PI / 2 + 0.12, 0, ang);            // matches the old rotation.x / rotation.z
      cq.setFromEuler(ce);
      cm.compose(cv.set(Math.cos(ang) * rr, 70 + L * 34 + (i % 4) * 9, Math.sin(ang) * rr), cq,
        cs.set(60 + (i % 5) * 26, 16 + (i % 3) * 8, 1));
      inst.setMatrixAt(i, cm);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;                       // huge sky shell, always "in view" like before
    inst.renderOrder = 0;
    g.add(inst);
    layers.push(inst);
  }
  let t = 0;
  return {
    group: g,
    drift: (dt: number) => {
      t += dt;
      layers[0]!.rotation.y = t * 0.0035;
      layers[1]!.rotation.y = -t * 0.0016;
    },
  };
}

function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

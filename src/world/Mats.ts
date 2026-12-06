/**
 * Mats — the whole world shares ~20 materials. Every opaque surface is textured from the
 * one 16-tile atlas with per-face UVs scaled by world metres, so masonry, timber, bark and
 * hay all bind the same program and can be merged into a handful of draw calls.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';
import { lam, uni } from './Kit';
import { atlasTexture, cardTexture, roofTexture, bannerTexture, roseWindowTexture, lancetTexture,
  glowTexture, sunTexture, puffTexture, plankTexture, hayTexture, soilTexture, waterTexture,
  foamTexture, bridgePlankTexture, signTexture, grapeTexture, digDecalTexture,
  rippleDetailTexture, sunGlintTexture } from './ProceduralTextures';

export interface Mats {
  atlas: THREE.MeshLambertMaterial;
  atlasDark: THREE.MeshLambertMaterial;
  foliage: THREE.MeshLambertMaterial;
  pine: THREE.MeshLambertMaterial;
  bush: THREE.MeshLambertMaterial;
  grass: THREE.MeshLambertMaterial;
  reed: THREE.MeshLambertMaterial;
  grape: THREE.MeshLambertMaterial;
  roof: THREE.MeshLambertMaterial;
  plank: THREE.MeshLambertMaterial;
  plankDark: THREE.MeshLambertMaterial;
  hay: THREE.MeshLambertMaterial;
  soil: THREE.MeshLambertMaterial;
  bridge: THREE.MeshLambertMaterial;
  water: THREE.MeshPhongMaterial;
  foam: THREE.MeshBasicMaterial;
  mist: THREE.MeshBasicMaterial;
  glowWarm: THREE.MeshBasicMaterial;
  glowCold: THREE.MeshBasicMaterial;
  rose: THREE.MeshBasicMaterial;
  banner: THREE.MeshLambertMaterial;
  sign: (lines: string[], arrow?: boolean) => THREE.MeshBasicMaterial;
  decal: THREE.MeshLambertMaterial;
  silhouette: THREE.MeshBasicMaterial;
  sun: THREE.MeshBasicMaterial;
  cloud: THREE.MeshBasicMaterial;
  sunTint: number;
  atlasTex: THREE.Texture;
  roofTex: THREE.Texture;
}

export function buildMats(): Mats {
  const atlas = atlasTexture();
  const roof = roofTexture();
  const out: Mats = {
    atlas: lam('atlas', { map: atlas }),
    atlasDark: lam('atlasDark', { map: atlas, color: 0x8f97a0 }),
    // Card materials carry a small green EMISSIVE floor: sun-averted faces otherwise get
    // zero direct light (Lambert saturates) and collapse to black under SwiftShader skies.
    foliage: lam('foliage', { map: cardTexture('leaf'), alphaTest: 0.42, side: THREE.DoubleSide, emissive: 0x243a18 }),
    pine: lam('pineCard', { map: cardTexture('pine'), alphaTest: 0.42, side: THREE.DoubleSide, emissive: 0x182a18 }),
    bush: lam('bushCard', { map: cardTexture('bush'), alphaTest: 0.42, side: THREE.DoubleSide, emissive: 0x20331a }),
    grass: lam('grassCard', { map: cardTexture('grassFlowers'), alphaTest: 0.4, side: THREE.DoubleSide, color: 0xdfe8cf, emissive: 0x1b2a12 }),
    reed: lam('reedCard', { map: cardTexture('reed'), alphaTest: 0.4, side: THREE.DoubleSide, color: 0xbdc98f }),
    grape: lam('grapeCard', { map: grapeTexture(), alphaTest: 0.35, side: THREE.DoubleSide }),
    roof: lam('roof', { map: roof.tex }),
    plank: lam('plank', { map: plankTexture(), transparent: false }),
    plankDark: lam('plankDark', { map: plankTexture(PAL.woodDark, 0x33210c, 13) }),
    hay: lam('hay', { map: hayTexture() }),
    soil: lam('soilT', { map: soilTexture() }),
    // D1: bridges are timber, not masonry — deck planks in the Elwynn trio
    bridge: lam('bridge', { map: bridgePlankTexture() }),
    // B8 (QA round3): sunlit azure water. Phong base = honest sun specular on moving water;
    // the shader patch adds a second finer ripple layer scrolling at its own rate/angle and an
    // additive sun-glint sparkle through a view-angle fresnel mask. Textures stay azure, not white.
    water: buildWaterMat(),
    foam: uni('foam', { map: foamTexture(), color: 0xeef8ff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
    // D4: waterfall mist is a thin veil — canon caps it at α ≤ 0.15
    mist: uni('mist', { map: puffTexture(), color: 0xe8f2e6, transparent: true, opacity: 0.14, depthWrite: false }),
    glowWarm: uni('glowWarm', { map: glowTexture(), color: 0xffc069, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    glowCold: uni('glowCold', { map: glowTexture(), color: 0x9ec8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    rose: uni('rose', { map: roseWindowTexture(), color: 0xffffff }),
    banner: lam('banner', { map: bannerTexture(), side: THREE.DoubleSide }),
    // B2 fix (Director): the gate/board parchment map is near-white, so any sign that fills
    // the frame blows out to a white plane. Multiply by a warm tan so it reads as aged
    // parchment timber in sunlight instead of a blown highlight. Ivory text stays legible.
    sign: (lines: string[], arrow = false) => uni('sign' + lines.join('|') + arrow, { map: signTexture(lines, arrow), color: 0xcbb48a }),
    decal: lam('decal', { map: digDecalTexture(), transparent: true, depthWrite: false, polygonOffset: true } as object) as THREE.MeshLambertMaterial,
    silhouette: uni('silhouette', { color: 0x6f8ea8, fog: true }),
    sun: uni('sun', { map: sunTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    cloud: uni('cloud', { map: puffTexture(1.4, 31), color: 0xfbfdff, transparent: true, opacity: 0.75, depthWrite: false, fog: false }),
    sunTint: PAL.sunTint,
    atlasTex: atlas,
    roofTex: roof.tex,
  };
  return out;
}

/** Convenience: lancet window material (a few variants, cached). */
const lancets: THREE.MeshBasicMaterial[] = [];
export function lancetMat(i = 0): THREE.MeshBasicMaterial {
  if (!lancets[i]) lancets[i] = uni('lancet' + i, { map: lancetTexture(1 + i * 7) });
  return lancets[i]!;
}

/**
 * B8 (QA round3): the river water material. MeshPhong gives an honest sun specular that
 * moves with camera + sun; the map_fragment patch multiplies a SECOND finer ripple detail
 * map (uRipple, its own scroll offset — two-layer drift), and emissivemap_fragment adds a
 * sparse sun-glint sparkle (uGlint) masked by a fresnel-ish view-angle term so the sheen
 * tracks the camera without the river becoming a white mirror. Animated offsets live in
 * material.userData.waterU and are advanced by World.update's river block.
 */
function buildWaterMat(): THREE.MeshPhongMaterial {
  const m = new THREE.MeshPhongMaterial({
    map: waterTexture(), color: 0x9dc6dd, transparent: true, opacity: 0.9,
    depthWrite: false, side: THREE.DoubleSide, shininess: 26, specular: 0x86bdd8,
  });
  const waterU = {
    uRipple: { value: rippleDetailTexture() },
    uGlint: { value: sunGlintTexture() },
    uRipOff: { value: new THREE.Vector2(0, 0) },
    uGlintOff: { value: new THREE.Vector2(0, 0) },
  };
  m.userData.waterU = waterU;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterU);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uRipple;\nuniform sampler2D uGlint;\nuniform vec2 uRipOff;\nuniform vec2 uGlintOff;')
      .replace('#include <map_fragment>', `
        vec4 wcol = texture2D( map, vMapUv );
        // finer ripple detail scrolled at its own rate/angle (uRipOff) — the two-layer drift
        float rip = texture2D( uRipple, vMapUv * vec2( 2.35, 1.7 ) + uRipOff ).r;
        diffuseColor *= vec4( wcol.rgb * ( 0.78 + rip * 0.46 ), wcol.a );
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        // fake sun glint: sparse sparkle texture masked by a fresnel-ish view term
        float wFres = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );
        float wGlint = texture2D( uGlint, vMapUv * vec2( 3.2, 2.1 ) + uGlintOff ).r;
        // W1 merge tuning: from the bank the river is seen at a grazing angle, so a raw fresnel
        // mask saturates the whole surface and the azure washes to white under the lifted sun.
        // The glint now rides a lower ceiling so it stays a sparkle on water, not a coat of paint.
        totalEmissiveRadiance += vec3( 0.26, 0.40, 0.52 ) * wGlint * ( 0.10 + 0.52 * wFres * wFres );
      `);
  };
  m.customProgramCacheKey = () => 'northshire-water';
  return m;
}

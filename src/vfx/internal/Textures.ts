/**
 * Procedural VFX textures — every pixel is painted on a tiny <canvas> at init, so the game
 * has zero external asset links. Sizes are deliberately tiny (32-64 px) because these are
 * additive glow masks; SwiftShader barely notices them.
 *
 * Owned by implementer 3c (src/vfx/**). Read-only for everyone else.
 */
import * as THREE from 'three';

/** Deterministic PRNG so every run paints byte-identical textures (reviewers can diff frames). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type C2D = CanvasRenderingContext2D;

function ctx2d(w: number, h: number): { c: HTMLCanvasElement; g: C2D } | null {
  if (typeof document === 'undefined') return null; // SSR / node safety: callers fall back
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  return { c, g };
}

function fallback(name: string): THREE.Texture {
  const data = new Uint8Array([255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  t.name = `vfxFallback_${name}`;
  t.needsUpdate = true;
  return t;
}

function finish(c: HTMLCanvasElement, name: string, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.name = `vfx_${name}`;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/**
 * Soft dot with a 4-point star cross — the single sprite for the whole particle pool
 * (sparks, dust, pollen, quest spiral). Keeping ONE texture is what lets the pool be
 * a single THREE.Points / single draw call.
 */
export function sparkTexture(): THREE.Texture {
  const k = ctx2d(32, 32);
  if (!k) return fallback('spark');
  const { c, g } = k;
  const S = 32;
  g.clearRect(0, 0, S, S);
  // round core
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0.0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.22, 'rgba(255,255,255,0.72)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  // star cross (additive so it only brightens)
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(i === 0 ? 0 : Math.PI / 2);
    const lg = g.createLinearGradient(0, 0, S / 2 - 1, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0.85)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = lg;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(S / 2 - 1, 0);
    g.stroke();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-(S / 2 - 1), 0);
    g.stroke();
    g.restore();
  }
  return finish(c, 'spark');
}

/**
 * Irregular gray splat used for the 'kill stain' ground decal. Only the alpha channel is
 * used as coverage; the tint comes from the batch's per-instance colour.
 */
export function stainTexture(): THREE.Texture {
  const k = ctx2d(64, 64);
  if (!k) return fallback('stain');
  const { c, g } = k;
  const S = 64;
  const rnd = mulberry32(0x5eed17);
  g.clearRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 15;
    const cx = S / 2 + Math.cos(a) * d;
    const cy = S / 2 + Math.sin(a) * d;
    const r = 9 + rnd() * 13;
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    const al = 0.05 + rnd() * 0.09;
    grd.addColorStop(0, `rgba(255,255,255,${al.toFixed(3)})`);
    grd.addColorStop(0.65, `rgba(255,255,255,${(al * 0.55).toFixed(3)})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  // dark speckles: punch a few soft holes so the stain reads as soil, not a flat blob
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 10; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 16;
    const cx = S / 2 + Math.cos(a) * d;
    const cy = S / 2 + Math.sin(a) * d;
    const r = 1.5 + rnd() * 3.5;
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    grd.addColorStop(0, 'rgba(0,0,0,0.75)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  // vignette so the rim never shows a hard square edge
  g.globalCompositeOperation = 'destination-out';
  const vg = g.createRadialGradient(S / 2, S / 2, S * 0.30, S / 2, S / 2, S * 0.5);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = vg;
  g.fillRect(0, 0, S, S);
  return finish(c, 'stain', false);
}

/**
 * Vertical gold gradient for the level-up pillar (8 x 128): white-hot at the feet, gold in
 * the middle, amber and transparent at the top. Only .a/.rgb along V are read; the shader
 * scrolls a cheap sine band over it so the energy reads as rising.
 */
export function pillarGradientTexture(): THREE.Texture {
  const k = ctx2d(8, 128);
  if (!k) return fallback('pillar');
  const { c, g } = k;
  g.clearRect(0, 0, 8, 128);
  const grd = g.createLinearGradient(0, 128, 0, 0); // bottom -> top
  // L4 critic round 2: with the shader now Reinhard-mapping alpha per face, the TEXTURE
  // still must not ask for white. Core stops stay GOLD (b <= ~104) with alpha ~0.6 max,
  // so the two-face sum reads as a golden column, never a screen-wide white clip.
  grd.addColorStop(0.0, 'rgba(255,214,104,0.62)');
  grd.addColorStop(0.06, 'rgba(255,200,76,0.56)');
  grd.addColorStop(0.14, 'rgba(255,190,52,0.48)');
  grd.addColorStop(0.4, 'rgba(255,178,38,0.3)');
  grd.addColorStop(0.72, 'rgba(252,162,26,0.12)');
  grd.addColorStop(1.0, 'rgba(248,150,18,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 8, 128);
  // faint horizontal energy striations
  g.globalCompositeOperation = 'lighter';
  for (let y = 0; y < 128; y += 9) {
    g.fillStyle = `rgba(255,236,170,${(0.05 + 0.05 * Math.sin(y * 0.7)).toFixed(3)})`;
    g.fillRect(0, y, 8, 3);
  }
  return finish(c, 'pillar');
}

/**
 * Soft golden shockwave band for the level-up ring (64 x 64, alpha-only usage). Mapped planar
 * onto a flat RingGeometry, so the radial gradient reads as a ground ring; the shader-free
 * MeshBasicMaterial keeps it to two triangles instead of a 500-tri torus whose tube would
 * inflate with the scale.
 */
export function shockRingTexture(): THREE.Texture {
  const k = ctx2d(64, 64);
  if (!k) return fallback('shockring');
  const { c, g } = k;
  const S = 64;
  const rnd = mulberry32(0x1e7a1e);
  g.clearRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2;
  g.globalCompositeOperation = 'lighter';
  // Radial band: transparent centre, faint inner glow, bright crest at 0.8 of the half-extent,
  // feathered to nothing at the quad edge. (r0 must stay < r1 — canvas gradients with an
  // inverted radius fill the disc instead of the ring.)
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, S * 0.5);
  grd.addColorStop(0.0, 'rgba(255,222,96,0.14)');  // base flare: the ground under the caster glows
  grd.addColorStop(0.3, 'rgba(255,214,80,0.12)');
  grd.addColorStop(0.52, 'rgba(255,214,80,0.09)');
  grd.addColorStop(0.68, 'rgba(255,228,120,0.4)');
  grd.addColorStop(0.8, 'rgba(255,236,150,0.72)');
  grd.addColorStop(0.9, 'rgba(255,210,70,0.3)');
  grd.addColorStop(1.0, 'rgba(255,190,50,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(cx, cy, S * 0.5, 0, Math.PI * 2);
  g.fill();
  // eight soft spokes so the ring has a bit of Stormwind "sunburst" character
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.19;
    const lg = g.createLinearGradient(cx, cy, cx + Math.cos(a) * S * 0.5, cy + Math.sin(a) * S * 0.5);
    lg.addColorStop(0, 'rgba(255,240,190,0)');
    lg.addColorStop(0.72, 'rgba(255,240,190,0.5)');
    lg.addColorStop(1, 'rgba(255,220,120,0)');
    g.strokeStyle = lg;
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * S * 0.3, cy + Math.sin(a) * S * 0.3);
    g.lineTo(cx + Math.cos(a) * S * 0.49, cy + Math.sin(a) * S * 0.49);
    g.stroke();
  }
  // grain so it never looks like a vector sticker
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const r = S * (0.24 + rnd() * 0.25);
    g.fillStyle = `rgba(255,${230 + Math.floor(rnd() * 25)},180,${(0.04 + rnd() * 0.06).toFixed(3)})`;
    g.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.6, 1.6);
  }
  return finish(c, 'shockring');
}

/** Draws one flame frame (teardrop) into g, bottom-anchored at (cx, baseY). */
function flameFrame(g: C2D, cx: number, baseY: number, w: number, h: number, wob: number): void {
  // L4 critic round 3: the flipbook READ white because these three teardrops were painted
  // with the canvas 'lighter' (additive) operation — bot alphas 0.5+0.78+0.5 plus near-full
  // RGB summed to solid white INSIDE THE TEXTURE before the GPU ever saw it. Painting
  // 'source-over' (stacked opaque teardrops, inner layers drawn over outer) gives the real
  // Classic color story: deep orange base -> amber body -> golden tips, and the silhouette
  // keeps legible edges instead of a blended candle-grain blob.
  const layers: Array<{ s: number; top: string; mid: string; bot: string; a: number }> = [
    { s: 1.0, top: 'rgba(255,92,10,0.0)', mid: 'rgba(255,96,14,0.52)', bot: 'rgba(255,112,18,0.82)', a: 1 },
    { s: 0.66, top: 'rgba(255,150,30,0.0)', mid: 'rgba(255,158,38,0.8)', bot: 'rgba(255,168,46,0.92)', a: 1 },
    { s: 0.34, top: 'rgba(255,206,92,0.0)', mid: 'rgba(255,199,82,0.8)', bot: 'rgba(255,192,68,0.9)', a: 1 },
  ];
  for (const L of layers) {
    const lw = w * L.s;
    const lh = h * (L.s * 0.65 + 0.35);
    const grd = g.createLinearGradient(0, baseY, 0, baseY - lh);
    grd.addColorStop(0, L.bot);
    grd.addColorStop(0.55, L.mid);
    grd.addColorStop(1, L.top);
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(cx - lw * 0.5, baseY);
    g.bezierCurveTo(
      cx - lw * 0.66, baseY - lh * 0.42,
      cx - lw * 0.26 + wob, baseY - lh * 0.74,
      cx + wob * 0.7, baseY - lh,
    );
    g.bezierCurveTo(
      cx + lw * 0.26 + wob, baseY - lh * 0.7,
      cx + lw * 0.66, baseY - lh * 0.42,
      cx + lw * 0.5, baseY,
    );
    g.quadraticCurveTo(cx, baseY + lw * 0.22, cx - lw * 0.5, baseY);
    g.closePath();
    g.fill();
  }
}

/**
 * Torch/lantern flame flipbook: 3 frames side-by-side in one 96x64 canvas (still one
 * tiny texture — SwiftShader barely notices). Frame i occupies u [i/3, (i+1)/3); the
 * FlameField shader picks the slot per-instance so adjacent torches animate out of sync.
 */
export function flameTexture(): THREE.Texture {
  const k = ctx2d(96, 64);
  if (!k) return fallback('flame');
  const { c, g } = k;
  g.clearRect(0, 0, 96, 64);
  // 'source-over' on purpose — see flameFrame(): 'lighter' here additively stacked the
  // three teardrop layers into a solid-white core before any GPU blending existed.
  g.globalCompositeOperation = 'source-over';
  const frames = [
    { cx: 16, w: 19, h: 50, wob: 2.4 },  // A: tall, leaning right
    { cx: 48, w: 17, h: 44, wob: -3.2 }, // B: shorter, leaning left -> visible flicker
    { cx: 80, w: 18.5, h: 47, wob: 1.2 },// C: mid, near-vertical cusp
  ];
  for (const [i, f] of frames.entries()) {
    g.save();
    g.beginPath();
    g.rect(i * 32, 0, 32, 64);
    g.clip();
    flameFrame(g, f.cx, 58, f.w, f.h, f.wob);
    g.restore();
  }
  return finish(c, 'flame');
}

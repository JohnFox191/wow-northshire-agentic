/**
 * Internal 2D painting kit for the procedural art module (src/art).
 *
 * Zero dependencies. Everything is painted into a plain 2D canvas context
 * using a **fixed design space of 0..100 units** (see {@link UNITS}), so the
 * same painting code renders a 36 px action-bar slot or a 400 px inspection
 * canvas without touching a single coordinate.
 *
 * Style mandate (art direction, lore §7/§8):
 *  - hand-painted, chunky, 3–4 tonal steps per object (use {@link ramp})
 *  - hard shadow bottom-right, single glint stroke top-left
 *  - no modern glossy gradients — shading is *shaped blobs*, not gradients
 */

export type Ctx = CanvasRenderingContext2D;
/** A path definition. Calling it only builds the path (so it can be filled *and* stroked, or used as a clip). */
export type Shape = (c: Ctx) => void;
export type Pt = [number, number];

/** Design space edge length in units. */
export const UNITS = 100;

// ------------------------------------------------------------------ colour

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function hexToRgb(hex: string): [number, number, number] {
  let s = hex.replace('#', '').trim();
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const n = parseInt(s, 16);
  if (!Number.isFinite(n)) return [255, 0, 255]; // loud magenta = bad colour literal
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('');
}

/** Linear blend between two hex colours (t = 0 → a, 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return rgbToHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k);
}

/** Shade a colour: `amt > 0` lightens toward warm white, `amt < 0` darkens toward cool black. */
export function sh(c: string, amt: number): string {
  return amt >= 0 ? mixHex(c, '#fff2d8', amt) : mixHex(c, '#0a0a12', -amt);
}

export function rgba(c: string, a: number): string {
  const [r, g, b] = hexToRgb(c);
  return `rgba(${r},${g},${b},${a})`;
}

/** The 4–5 tonal steps every painted object is built from. */
export interface Ramp {
  /** deep shadow */
  d: string;
  /** mid tone (the mass) */
  m: string;
  /** lit tone */
  l: string;
  /** highlight / glint */
  h: string;
  /** outline (near black, tinted) */
  o: string;
}

export function ramp(base: string): Ramp {
  return { d: sh(base, -0.42), m: base, l: sh(base, 0.26), h: sh(base, 0.62), o: sh(base, -0.78) };
}

// ------------------------------------------------------------------ canvas

export interface Layer {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: Ctx;
}

/** OffscreenCanvas is much cheaper than a DOM canvas for the throw-away layers. */
function rawCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(canvas: HTMLCanvasElement | OffscreenCanvas): Ctx {
  const c = (canvas as HTMLCanvasElement).getContext('2d', { alpha: true }) as Ctx | null;
  if (!c) throw new Error('[art] 2d context unavailable');
  return c;
}

/** A real (DOM) canvas — used for every publicly returned icon. */
export function newCanvas(size: number): HTMLCanvasElement {
  const s = Math.max(1, Math.round(size));
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  return c;
}

export function newLayer(size: number): Layer {
  const s = Math.max(1, Math.round(size));
  const canvas = rawCanvas(s, s);
  return { canvas, ctx: ctx2d(canvas) };
}

/** Super-sampling factor: paint at `size * ss`, blit down to `size` for crisp AA. */
export function pickSS(size: number): number {
  if (size <= 40) return 4;
  if (size <= 72) return 3;
  if (size <= 128) return 2;
  return 1;
}

/** Map the 0..100 design space onto a `px`-wide layer. */
export function units(c: Ctx, px: number): void {
  const k = px / UNITS;
  c.setTransform(k, 0, 0, k, 0, 0);
}

/** High-quality downsample of a super-sampled layer into `dst` at `size`. */
export function blitDown(dst: Ctx, src: Layer, size: number): void {
  dst.save();
  dst.setTransform(1, 0, 0, 1, 0, 0);
  dst.imageSmoothingEnabled = true;
  dst.imageSmoothingQuality = 'high';
  dst.drawImage(src.canvas, 0, 0, Math.round(size), Math.round(size));
  dst.restore();
}

/** Copy a layer's alpha into a flat colour silhouette (drop shadows / rim lights). */
export function silhouette(src: Layer, size: number, color: string): Layer {
  const out = newLayer(size);
  out.ctx.drawImage(src.canvas, 0, 0);
  out.ctx.globalCompositeOperation = 'source-in';
  out.ctx.fillStyle = color;
  out.ctx.fillRect(0, 0, size, size);
  out.ctx.globalCompositeOperation = 'source-over';
  return out;
}

// ------------------------------------------------------------------ shapes

export function poly(...pts: Pt[]): Shape {
  return (c) => {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
  };
}

export function ell(x: number, y: number, rx: number, ry: number, rot = 0): Shape {
  return (c) => {
    c.beginPath();
    c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, Math.PI * 2);
  };
}

export function circle(x: number, y: number, r: number): Shape {
  return ell(x, y, r, r, 0);
}

/** Rounded rectangle (manual — avoids relying on ctx.roundRect availability). */
export function rr(x: number, y: number, w: number, h: number, r: number): Shape {
  const rad = Math.min(Math.abs(r), Math.abs(w) / 2, Math.abs(h) / 2);
  return (c) => {
    c.beginPath();
    c.moveTo(x + rad, y);
    c.lineTo(x + w - rad, y);
    c.arcTo(x + w, y, x + w, y + rad, rad);
    c.lineTo(x + w, y + h - rad);
    c.arcTo(x + w, y + h, x + w - rad, y + h, rad);
    c.lineTo(x + rad, y + h);
    c.arcTo(x, y + h, x, y + h - rad, rad);
    c.lineTo(x, y + rad);
    c.arcTo(x, y, x + rad, y, rad);
    c.closePath();
  };
}

/** Ring segment (annulus sector) between two radii and angles. */
export function ringSeg(cx: number, cy: number, rOut: number, rIn: number, a0: number, a1: number): Shape {
  return (c) => {
    c.beginPath();
    c.arc(cx, cy, rOut, a0, a1, false);
    c.arc(cx, cy, rIn, a1, a0, true);
    c.closePath();
  };
}

/** Open polyline path (for strokes). */
export function seg(...pts: Pt[]): Shape {
  return (c) => {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  };
}

/** Open quadratic curve. */
export function quad(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number): Shape {
  return (c) => {
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(cx, cy, x1, y1);
  };
}

/** Uniform scale of a shape about (cx,cy) — used for shield fields, inset frames, etc. */
export function scaled(s: Shape, k: number, cx = 50, cy = 50): Shape {
  return (c) => {
    c.save();
    c.translate(cx, cy);
    c.scale(k, k);
    c.translate(-cx, -cy);
    s(c);
    c.restore();
  };
}

export function moved(s: Shape, dx: number, dy: number): Shape {
  return (c) => {
    c.save();
    c.translate(dx, dy);
    s(c);
    c.restore();
  };
}

/**
 * Union of several shapes ⇒ one merged silhouette for filling, clipping or outlining.
 *
 * Every primitive in this kit opens its own `beginPath()`, which would throw away
 * whatever the previous sub-shape built — a naive loop here silently paints *only
 * the last* shape. Swapping in a no-op `beginPath` while the children run turns those
 * resets into appends, so the result is one multi-contour path: fill and clip merge by
 * winding, and stroking it before the fill (see `mass({merge:true})` in items.ts)
 * leaves a single clean outer edge instead of a collage of internal seams.
 */
export function union(...shapes: Shape[]): Shape {
  return (c) => {
    c.beginPath();
    const begin = c.beginPath;
    c.beginPath = () => {};
    try {
      for (const s of shapes) s(c);
    } finally {
      c.beginPath = begin;
    }
  };
}

/** Organic wobbling blob (meat, fur pelts, clouds, rocks). */
export function blob(cx: number, cy: number, rx: number, ry: number, wob = 0.12, seed = 1.7, lobes = 5): Shape {
  return (c) => {
    const n = 30;
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const w = 1 + Math.sin(a * lobes + seed) * wob + Math.sin(a * (lobes * 2 + 1) + seed * 2.3) * wob * 0.45;
      const x = cx + Math.cos(a) * rx * w;
      const y = cy + Math.sin(a) * ry * w;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
  };
}

/** Tapered curved horn / tusk / claw. Angles in radians, width in units at each end. */
export function horn(
  cx: number,
  cy: number,
  r0: number,
  w0: number,
  r1: number,
  w1: number,
  a0: number,
  a1: number,
  steps = 16,
): Shape {
  return (c) => {
    const outer: Pt[] = [];
    const inner: Pt[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = a0 + (a1 - a0) * t;
      const r = r0 + (r1 - r0) * t;
      const w = (w0 + (w1 - w0) * t) * 0.5;
      outer.push([cx + Math.cos(a) * (r + w * 0.5), cy + Math.sin(a) * (r + w * 0.5)]);
      inner.push([cx + Math.cos(a) * (r - w * 0.5), cy + Math.sin(a) * (r - w * 0.5)]);
    }
    c.beginPath();
    c.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) c.lineTo(outer[i][0], outer[i][1]);
    for (let i = inner.length - 1; i >= 0; i--) c.lineTo(inner[i][0], inner[i][1]);
    c.closePath();
  };
}

/** Lens-shaped slash (two mirrored quadratics), tapered to points at both ends. */
export function slash(x0: number, y0: number, x1: number, y1: number, bulge: number): Shape {
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const nx = -dy;
  const ny = dx;
  return (c) => {
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx * bulge, my + ny * bulge, x1, y1);
    c.quadraticCurveTo(mx - nx * bulge * 0.25, my - ny * bulge * 0.25, x0, y0);
    c.closePath();
  };
}

// ------------------------------------------------------------------ draw ops

export function fill(c: Ctx, s: Shape, color: string): void {
  s(c);
  c.fillStyle = color;
  c.fill();
}

export function stroke(c: Ctx, s: Shape, color: string, w: number, cap: CanvasLineCap = 'round'): void {
  s(c);
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.lineCap = cap;
  c.stroke();
}

export function fillStroke(c: Ctx, s: Shape, fc: string, sc: string, w: number): void {
  fill(c, s, fc);
  stroke(c, s, sc, w);
}

export function line(c: Ctx, pts: Pt[], color: string, w: number, cap: CanvasLineCap = 'round'): void {
  stroke(c, seg(...pts), color, w, cap);
}

export function dash(c: Ctx, pts: Pt[], color: string, w: number, pattern: number[]): void {
  c.save();
  c.setLineDash(pattern);
  line(c, pts, color, w, 'butt');
  c.restore();
}

/** Paint `fn` clipped to a shape — the core of the chunky "shaped shading" look. */
export function inShape(c: Ctx, s: Shape, fn: () => void): void {
  c.save();
  s(c);
  c.clip();
  fn();
  c.restore();
}

/** Paint `fn` inside a rotated local frame (weapons are painted vertically then rotated). */
export function rotated(c: Ctx, cx: number, cy: number, rot: number, fn: () => void): void {
  c.save();
  c.translate(cx, cy);
  c.rotate(rot);
  fn();
  c.restore();
}

/** Soft radial blob of colour (corner glows, embers, light pools). */
export function glow(c: Ctx, cx: number, cy: number, r: number, color: string, alpha: number): void {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.55, rgba(color, alpha * 0.45));
  g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fill();
}

/** Vignette (transparent centre → dark edge), clipped to a circle or square. */
export function vignette(c: Ctx, cx: number, cy: number, r: number, color: string, alpha: number): void {
  const g = c.createRadialGradient(cx, cy, r * 0.42, cx, cy, r);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(1, rgba(color, alpha));
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fill();
}

export interface TextOpts {
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  weight?: string;
  family?: string;
  /** Classic FRIZ-ish outline drawn under the fill. */
  outline?: string;
  outlineW?: number;
}

export function text(c: Ctx, str: string, x: number, y: number, px: number, color: string, o: TextOpts = {}): void {
  c.save();
  c.font = `${o.weight ?? 'bold'} ${px}px ${o.family ?? 'Georgia, "Times New Roman", serif'}`;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = o.baseline ?? 'middle';
  if (o.outline) {
    c.lineWidth = o.outlineW ?? Math.max(2, px * 0.18);
    c.strokeStyle = o.outline;
    c.lineJoin = 'round';
    c.strokeText(str, x, y);
  }
  c.fillStyle = color;
  c.fillText(str, x, y);
  c.restore();
}

/** Classic-style 4-point sparkle/glint mark. */
export function sparkle(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
  c.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
  c.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
  c.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
  c.fill();
  c.restore();
}

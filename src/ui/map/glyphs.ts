/**
 * Classic's minimap/zone-map glyph set, painted procedurally.
 *
 * Draw order matters the way it does in Classic: these sit ON TOP of the terrain with a
 * hard dark drop shadow, so a gold `!` still reads over sunlit grass at 13 px on the disc.
 * Each glyph is baked once per size into a supersampled sprite and blitted.
 */
export type GlyphKind = 'questOffer' | 'questReady' | 'questProgress' | 'vendor' | 'trainer' | 'corpse';

const GOLD = ['#fff3a6', '#ffd100', '#e0a01e'];
const SILVER = ['#f4f7fb', '#cfd6de', '#95a0ac'];

function shade(c: CanvasRenderingContext2D, top: string, bottom: string, size: number): CanvasGradient {
  const gr = c.createLinearGradient(0, size * 0.05, 0, size * 0.95);
  gr.addColorStop(0, top); gr.addColorStop(1, bottom);
  return gr;
}

/** A chunky letter-shaped quest mark: shadow, dark casing, metal gradient, top glint. */
function markGlyph(c: CanvasRenderingContext2D, ch: string, size: number, palette: string[]): void {
  const s = size;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `bold ${(s * 1.02).toFixed(1)}px Georgia, 'Times New Roman', serif`;
  c.fillStyle = 'rgba(0,0,0,.55)';
  c.fillText(ch, s * 0.54, s * 0.6);                  // the drop shadow that lifts it off grass
  c.lineJoin = 'round';
  c.lineWidth = s * 0.24;
  c.strokeStyle = '#20140a';
  c.strokeText(ch, s * 0.5, s * 0.54);
  c.lineWidth = s * 0.1;
  c.strokeStyle = 'rgba(255,255,255,.22)';
  c.strokeText(ch, s * 0.5, s * 0.54);
  c.fillStyle = shade(c, palette[0], palette[2], s);
  c.fillText(ch, s * 0.5, s * 0.54);
}

function vendorGlyph(c: CanvasRenderingContext2D, s: number): void {
  const body = (): void => {
    c.beginPath();
    c.moveTo(s * 0.30, s * 0.42);
    c.bezierCurveTo(s * 0.10, s * 0.56, s * 0.14, s * 0.88, s * 0.44, s * 0.88);
    c.bezierCurveTo(s * 0.66, s * 0.88, s * 0.68, s * 0.6, s * 0.56, s * 0.44);
    c.closePath();
  };
  c.save();
  c.translate(s * 0.05, s * 0.07);                     // hard shadow pass
  c.fillStyle = 'rgba(0,0,0,.5)';
  body(); c.fill();
  c.beginPath(); c.rect(s * 0.34, s * 0.24, s * 0.19, s * 0.2); c.fill();
  c.restore();

  c.lineJoin = 'round';
  c.lineWidth = s * 0.11;
  c.strokeStyle = '#20140a';
  body(); c.stroke();
  c.fillStyle = shade(c, '#d8bb84', '#8a6a3c', s);
  body(); c.fill();
  c.fillStyle = '#a8894f';                             // neck + tie
  c.fillRect(s * 0.34, s * 0.24, s * 0.19, s * 0.16);
  c.strokeStyle = '#4d3a18'; c.lineWidth = s * 0.07;
  c.beginPath(); c.moveTo(s * 0.32, s * 0.36); c.lineTo(s * 0.55, s * 0.36); c.stroke();
  c.beginPath(); c.moveTo(s * 0.35, s * 0.25); c.lineTo(s * 0.30, s * 0.15);
  c.moveTo(s * 0.52, s * 0.25); c.lineTo(s * 0.58, s * 0.16); c.stroke();

  c.beginPath(); c.arc(s * 0.72, s * 0.58, s * 0.2, 0, Math.PI * 2);   // the coin
  c.lineWidth = s * 0.1; c.strokeStyle = '#20140a'; c.stroke();
  c.fillStyle = shade(c, GOLD[0], GOLD[2], s); c.fill();
  c.lineWidth = s * 0.05; c.strokeStyle = 'rgba(90,60,10,.8)';
  c.beginPath(); c.arc(s * 0.72, s * 0.58, s * 0.13, 0, Math.PI * 2); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.4)';
  c.beginPath(); c.ellipse(s * 0.67, s * 0.52, s * 0.06, s * 0.035, -0.6, 0, Math.PI * 2); c.fill();
}

function trainerGlyph(c: CanvasRenderingContext2D, s: number): void {
  const cover = (): void => {
    c.beginPath();
    c.moveTo(s * 0.5, s * 0.26);
    c.lineTo(s * 0.9, s * 0.34); c.lineTo(s * 0.9, s * 0.82); c.lineTo(s * 0.5, s * 0.74);
    c.lineTo(s * 0.1, s * 0.82); c.lineTo(s * 0.1, s * 0.34);
    c.closePath();
  };
  c.save();
  c.translate(s * 0.04, s * 0.07);
  c.fillStyle = 'rgba(0,0,0,.5)';
  cover(); c.fill();
  c.restore();
  c.lineJoin = 'round';
  c.lineWidth = s * 0.1;
  c.strokeStyle = '#20140a';
  cover(); c.stroke();
  c.fillStyle = '#6d3a22';
  cover(); c.fill();
  c.fillStyle = shade(c, '#fbf4dd', '#cbbf9a', s);      // the two pages
  c.beginPath();
  c.moveTo(s * 0.5, s * 0.31); c.lineTo(s * 0.84, s * 0.38); c.lineTo(s * 0.84, s * 0.77); c.lineTo(s * 0.5, s * 0.7);
  c.closePath(); c.fill();
  c.beginPath();
  c.moveTo(s * 0.5, s * 0.31); c.lineTo(s * 0.16, s * 0.38); c.lineTo(s * 0.16, s * 0.77); c.lineTo(s * 0.5, s * 0.7);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(90,78,50,.55)'; c.lineWidth = Math.max(1, s * 0.03);
  for (let i = 1; i <= 3; i++) {                        // ruled text lines
    const y = s * (0.44 + i * 0.07);
    c.beginPath(); c.moveTo(s * 0.55, y); c.lineTo(s * 0.8, y + s * 0.02); c.stroke();
  }
  c.strokeStyle = '#c9a13c'; c.lineWidth = s * 0.09;    // stylised 'A' on the left page
  c.beginPath();
  c.moveTo(s * 0.22, s * 0.72); c.lineTo(s * 0.33, s * 0.36); c.lineTo(s * 0.44, s * 0.72);
  c.moveTo(s * 0.26, s * 0.6); c.lineTo(s * 0.4, s * 0.6);
  c.stroke();
  c.strokeStyle = 'rgba(28,18,8,.9)'; c.lineWidth = s * 0.05;   // spine
  c.beginPath(); c.moveTo(s * 0.5, s * 0.29); c.lineTo(s * 0.5, s * 0.72); c.stroke();
}

function corpseGlyph(c: CanvasRenderingContext2D, s: number): void {
  const skull = (): void => {
    c.beginPath();
    c.moveTo(s * 0.24, s * 0.6);
    c.bezierCurveTo(s * 0.16, s * 0.2, s * 0.84, s * 0.2, s * 0.76, s * 0.6);
    c.bezierCurveTo(s * 0.72, s * 0.7, s * 0.62, s * 0.72, s * 0.62, s * 0.78);
    c.lineTo(s * 0.38, s * 0.78);
    c.bezierCurveTo(s * 0.38, s * 0.72, s * 0.28, s * 0.7, s * 0.24, s * 0.6);
    c.closePath();
  };
  const bones = (): void => {
    c.beginPath();
    c.moveTo(s * 0.16, s * 0.8); c.lineTo(s * 0.84, s * 0.94);
    c.moveTo(s * 0.84, s * 0.8); c.lineTo(s * 0.16, s * 0.94);
    c.stroke();
  };
  c.save();
  c.translate(s * 0.04, s * 0.06);
  c.fillStyle = 'rgba(0,0,0,.55)'; skull(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = s * 0.11; bones();
  c.restore();

  c.lineJoin = 'round';
  c.lineWidth = s * 0.12;
  c.strokeStyle = '#15171a';
  bones(); c.stroke();
  c.strokeStyle = '#cfd6de'; c.lineWidth = s * 0.07; bones();
  skull(); c.stroke();
  c.fillStyle = shade(c, '#eef1f5', '#8d949c', s);
  skull(); c.fill();
  c.fillStyle = 'rgba(12,14,18,.92)';                  // sockets + nose
  c.beginPath(); c.ellipse(s * 0.38, s * 0.48, s * 0.09, s * 0.1, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(s * 0.62, s * 0.48, s * 0.09, s * 0.1, 0, 0, Math.PI * 2); c.fill();
  c.beginPath();
  c.moveTo(s * 0.5, s * 0.55); c.lineTo(s * 0.45, s * 0.66); c.lineTo(s * 0.55, s * 0.66);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(12,14,18,.7)'; c.lineWidth = Math.max(1, s * 0.035);   // teeth
  for (let i = -1; i <= 1; i++) {
    c.beginPath(); c.moveTo(s * 0.5 + i * s * 0.08, s * 0.72); c.lineTo(s * 0.5 + i * s * 0.08, s * 0.79); c.stroke();
  }
}

function paint(c: CanvasRenderingContext2D, kind: GlyphKind, s: number): void {
  switch (kind) {
    case 'questOffer': markGlyph(c, '!', s, GOLD); break;
    case 'questReady': markGlyph(c, '?', s, GOLD); break;
    case 'questProgress': markGlyph(c, '?', s, SILVER); break;
    case 'vendor': vendorGlyph(c, s); break;
    case 'trainer': trainerGlyph(c, s); break;
    case 'corpse': corpseGlyph(c, s); break;
  }
}

const cache = new Map<string, HTMLCanvasElement>();
const SS = 3;

/** Cached sprite: glyph drawn supersampled with room for its shadow, blitted down for AA. */
export function glyphSprite(kind: GlyphKind, px: number): HTMLCanvasElement {
  const key = `${kind}@${px}`;
  let sp = cache.get(key);
  if (sp) return sp;
  const out = Math.max(6, Math.round(px));
  const big = out * SS;
  const sheet = document.createElement('canvas');
  sheet.width = big; sheet.height = big;
  const sc = sheet.getContext('2d');
  const canvas = document.createElement('canvas');
  canvas.width = out; canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (sc && ctx) {
    sc.translate(big * 0.04, big * 0.02);            // leave the drop shadow inside the sprite
    paint(sc, kind, big * 0.92);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sheet, 0, 0, out, out);
  }
  cache.set(key, canvas);
  return canvas;
}

/** Blit a glyph centred on (cx, cy). */
export function drawGlyph(g: CanvasRenderingContext2D, kind: GlyphKind, cx: number, cy: number, px: number): void {
  const sp = glyphSprite(kind, px);
  g.drawImage(sp, Math.round(cx - px / 2), Math.round(cy - px / 2), px, px);
}

/**
 * The white player arrow with Classic's grey casing. World yaw 0 faces south (+Z) and the
 * map's +y runs south too, so the canvas rotation that points the arrow along the facing
 * vector is atan2(sin yaw, -cos yaw) — one formula shared by the disc and the zone map.
 */
/**
 * The corpse marker floats clear of the player arrow, which sits on the very same world
 * point while you are dead — without the lift the two overlap into unreadable mush.
 * Shared so the disc and the zone map agree on where the reserved box is.
 */
export function corpseBox(x: number, y: number, px: number): { x: number; y: number; w: number; h: number } {
  return { x: x - px / 2, y: y - px * 1.42, w: px, h: px };
}

/** Paints the corpse marker and returns the box it claims (see `corpseBox`). */
export function paintCorpseMarker(g: CanvasRenderingContext2D, x: number, y: number, px: number): void {
  drawGlyph(g, 'corpse', x, y - px * 0.87, px);
}

export function paintPlayerArrow(g: CanvasRenderingContext2D, x: number, y: number, yaw: number, h: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(Math.sin(yaw), -Math.cos(yaw)));
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, -h * 0.52); g.lineTo(h * 0.4, h * 0.44); g.lineTo(0, h * 0.25); g.lineTo(-h * 0.4, h * 0.44);
  g.closePath();
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#2f2f2f';
  g.lineWidth = Math.max(1, h * 0.11);
  g.fill();
  g.stroke();
  g.restore();
}

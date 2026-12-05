/**
 * Procedural item/ability icons (plan §8: "loot fills real slots", no image assets).
 *
 * This module is the **slot compositor**; it does not draw objects any more. Every
 * silhouette comes from the hand-painted design-space painters in `src/art/paint`
 * (`kit.ts` = painting kit on a fixed 0..100 unit grid, `items.ts` = one painter per
 * icon key). What lives here is the WoW Classic *slot treatment* wrapped around an
 * object: painterly ground → hard drop shadow → warm rim light → object → bevel →
 * optional quality border, all painted supersampled and blitted down so a 36 px
 * bag slot stays crisp and the silhouette is never swallowed by its own frame.
 *
 * Public API (consumers: ui/Hud.ts, ui/Dialogue.ts, ui/QuestLog.ts, combat/Loot.ts):
 *   IconKey · paintIcon · iconURL · qualityBorder · paintPortrait · portraitURL
 */
import {
  blitDown,
  glow,
  mixHex,
  newLayer,
  pickSS,
  rgba,
  rr,
  seg,
  sh,
  silhouette,
  stroke,
  units,
  UNITS,
  vignette,
  type Ctx,
} from '../art/paint/kit';
import { paintObject } from '../art/paint/items';
import { QUALITY_COLOR } from './Runtime';

/** Re-exported so tooling (tools/paint_icons_contact_sheet.cjs) can verify coverage. */
export { ICON_KEYS as PAINTER_KEYS } from '../art/paint/items';

export type IconKey =
  | 'meat' | 'bandana' | 'head' | 'hammer' | 'hammer2h' | 'sword' | 'dagger' | 'staff' | 'crate'
  | 'pelt' | 'belt' | 'boots' | 'gloves' | 'bracer' | 'pants' | 'tunic' | 'cloak' | 'shield'
  | 'barrel' | 'potion' | 'scroll' | 'coin' | 'generic'
  | 'autoattack' | 'charge' | 'heroic' | 'shout' | 'rend' | 'aid' | 'loot';

/**
 * IconKey → painter key. Typed as a full `Record` so the compiler refuses to build
 * unless *every* member of the union is routed to a painter: the old hand-painted
 * 32-unit `switch` in this file is therefore gone rather than quietly shadowed.
 */
const PAINT_KEY: Record<IconKey, string> = {
  meat: 'meat', bandana: 'bandana', head: 'head', hammer: 'hammer', hammer2h: 'hammer2h',
  sword: 'sword', dagger: 'dagger', staff: 'staff', crate: 'crate', pelt: 'pelt',
  belt: 'belt', boots: 'boots', gloves: 'gloves', bracer: 'bracer', pants: 'pants',
  tunic: 'tunic', cloak: 'cloak', shield: 'shield', barrel: 'barrel', potion: 'potion',
  scroll: 'scroll', coin: 'coin', generic: 'generic',
  autoattack: 'autoattack', charge: 'charge', heroic: 'heroic', shout: 'shout',
  rend: 'rend', aid: 'aid', loot: 'loot',
};

/** Spelling variants a data table might still hand us, folded onto a painter key. */
const PAINT_ALIAS: Record<string, string> = {
  gold: 'coin', money: 'coin', cash: 'coin',
  two_handed_sword: 'sword', two_handed_axe: 'hammer2h', axe: 'hammer2h',
  weapon: 'sword', armour: 'tunic', armor: 'tunic', chest: 'tunic', hands: 'gloves',
  legs: 'pants', feet: 'boots', waist: 'belt', back: 'cloak', offhand: 'shield',
  mainhand: 'sword', quest: 'scroll', spell: 'scroll', bandage: 'aid', heal: 'aid',
};

/** The painter key a requested icon is drawn by (unknown names land on `generic`). */
export function paintKeyFor(key: string): string {
  return PAINT_KEY[key as IconKey] ?? PAINT_ALIAS[key] ?? 'generic';
}

/** Every IconKey this module can paint, in declaration order (used by the contact sheet). */
export const ALL_ICON_KEYS: IconKey[] = Object.keys(PAINT_KEY) as IconKey[];

/**
 * Ground tone per painter key: the painted "table top" the object sits on.
 * Classic icons are warm in the middle and near-black in the corners, so this is
 * only the mid tone — `backdrop()` derives the lit and shaded stops from it.
 */
const BACKDROP: Record<string, string> = {
  meat: '#6b3a26', bandana: '#5a2626', head: '#4a3636', hammer: '#43402f', hammer2h: '#3f3d36',
  sword: '#38424e', dagger: '#38424e', staff: '#453a26', crate: '#55421f', pelt: '#4e4029',
  belt: '#453a25', boots: '#413526', gloves: '#413526', bracer: '#41414c', pants: '#3a3954',
  tunic: '#413c5a', cloak: '#2f4060', shield: '#26467a', barrel: '#55421f', potion: '#45243a',
  scroll: '#544c37', coin: '#544418', generic: '#4a443c',
  autoattack: '#3c3a4a', charge: '#4a3116', heroic: '#4a2a26', shout: '#2a3f52',
  rend: '#45202a', aid: '#33463a', loot: '#4a4022',
};

const GROUND = '#413a33';

/** The painted ground an object sits on: lit off-centre, hand-darkened corners. */
function backdrop(c: Ctx, base: string): void {
  const g = c.createRadialGradient(38, 30, 4, 50, 54, 76);
  g.addColorStop(0, sh(base, 0.34));
  g.addColorStop(0.42, base);
  g.addColorStop(1, sh(base, -0.62));
  c.fillStyle = g;
  c.fillRect(0, 0, UNITS, UNITS);
  // loose brush blobs so the ground never reads as a UI fill
  glow(c, 26, 21, 42, sh(base, 0.55), 0.18);
  glow(c, 70, 26, 26, mixHex(base, '#ffe0a0', 0.5), 0.12);
  glow(c, 82, 88, 36, sh(base, -0.8), 0.3);
  // three dry-brush streaks: texture at 144 px, invisible noise floor at 36 px
  c.save();
  c.globalAlpha = 0.06;
  for (const [x0, y0, x1, y1] of [[6, 24, 96, 12], [4, 62, 96, 54], [10, 92, 92, 84]] as [number, number, number, number][]) {
    stroke(c, seg([x0, y0], [x1, y1]), sh(base, 0.6), 7, 'butt');
  }
  c.restore();
  vignette(c, 50, 50, 84, '#04060a', 0.62);
}

/**
 * Classic slot chrome drawn *over* the object. Deliberately thin: the HUD already
 * puts a 1 px CSS border on every slot cell, so a fat frame here would double up
 * and — at 36 px — eat the silhouette it is supposed to be framing.
 */
function slotFrame(c: Ctx, quality: string | undefined): void {
  if (quality) {
    // quality border: a saturated inner rim + corner bloom (bag/loot hover state)
    glow(c, 50, 50, 74, quality, 0.16);
    stroke(c, rr(4.5, 4.5, 91, 91, 3), rgba(quality, 0.9), 4);
    stroke(c, rr(7.5, 7.5, 85, 85, 2), rgba(sh(quality, 0.5), 0.5), 1.6);
  }
  stroke(c, rr(1.2, 1.2, 97.6, 97.6, 4), rgba('#04060a', 0.72), 2.6, 'butt');
  // bevel: warm light down the top-left inside edge, shade under the bottom-right
  stroke(c, seg([3.5, 95], [3.5, 4.5], [95, 4.5]), rgba('#ffe7b0', 0.26), 2.4, 'butt');
  stroke(c, seg([5, 96.5], [96.5, 96.5], [96.5, 5]), rgba('#04060a', 0.45), 2.4, 'butt');
}

/**
 * Draws `key` into a square canvas at `size` px.
 *
 * `quality` (0 poor … 3 rare) opts in to a painted quality border; it stays
 * optional because the HUD tints slot *cells* with `qualityBorder()` instead.
 */
export function paintIcon(canvas: HTMLCanvasElement, key: IconKey | string, size = 36, quality = -1): void {
  const s = Math.max(8, Math.round(size));
  canvas.width = s;
  canvas.height = s;
  const out = canvas.getContext('2d');
  if (!out) return;

  const pk = paintKeyFor(key);
  const px = s * pickSS(s); // supersample, then blit down for real anti-aliasing
  const sheet = newLayer(px);
  const c = sheet.ctx;
  const toPx = (): void => c.setTransform(1, 0, 0, 1, 0, 0);

  units(c, px);
  backdrop(c, BACKDROP[pk] ?? GROUND);

  // the object lives on its own layer so its alpha can drive the shadow + rim light
  const obj = newLayer(px);
  units(obj.ctx, px);
  paintObject(obj.ctx, pk);

  toPx();
  c.drawImage(silhouette(obj, px, rgba('#04060a', 0.5)).canvas, px * 0.026, px * 0.032); // hard drop shadow, bottom-right
  c.drawImage(silhouette(obj, px, rgba('#ffe7b0', 0.5)).canvas, -px * 0.018, -px * 0.022); // warm rim light, top-left
  c.drawImage(obj.canvas, 0, 0);

  units(c, px);
  slotFrame(c, quality >= 0 ? QUALITY_COLOR[quality] : undefined);
  blitDown(out, sheet, s);
}

const urlCache = new Map<string, string>();

/** Cached data-URL for CSS backgrounds (`background-image: url(...)`). */
export function iconURL(key: string, size = 36, quality = -1): string {
  const k = quality >= 0 ? `${key}@${size}q${quality}` : `${key}@${size}`;
  let u = urlCache.get(k);
  if (!u) {
    const c = document.createElement('canvas');
    paintIcon(c, key, size, quality);
    u = c.toDataURL();
    urlCache.set(k, u);
  }
  return u;
}

/**
 * Slot border colour by item quality. Uncommon/rare come from the shared
 * `Runtime.QUALITY_COLOR` table so item names and slot borders can never drift
 * apart; poor/common keep the neutral Classic slot grey (a white or grey border is
 * the same non-signal in Classic, and every starter item is quality 1).
 */
const SLOT_EDGE = ['#6b6b6b', '#8a8a8a'];
export function qualityBorder(quality: number): string {
  return SLOT_EDGE[quality] ?? QUALITY_COLOR[quality] ?? '#8a8a8a';
}

/**
 * Procedural unit portrait sigil (no image assets): a stylised face plate tinted by role.
 * Used by the player frame, target frame and every dialogue header.
 */
export function paintPortrait(canvas: HTMLCanvasElement, kind: string, size = 56): void {
  canvas.width = size; canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) return;
  const s = size, u = s / 32;
  const skins: Record<string, [string, string, string]> = {
    player: ['#c9865a', '#8c2f2f', '#3a2a1a'],
    guard: ['#d9a066', '#2f4e9c', '#8e959f'],
    marshal: ['#d9a066', '#7d848c', '#5a3a22'],
    monk: ['#d9a066', '#6e6a5f', '#2a2118'],
    farmer: ['#e8bc8a', '#8a744e', '#5a3a22'],
    mage: ['#e8bc8a', '#7a6f8c', '#2a2118'],
    rogue: ['#d9a066', '#556b4a', '#a83232'],
    beast: ['#8b8e93', '#4a4f4a', '#2a2a2a'],
    kobold: ['#8a6f4d', '#a83232', '#c98a7a'],
    humanoid: ['#d9a066', '#556b4a', '#a83232'],
    default: ['#d9a066', '#6e6a5f', '#3a2a1a'],
  };
  const [skin, cloth, hair] = skins[kind] ?? skins.default;

  const bg = c.createRadialGradient(s * 0.5, s * 0.38, s * 0.1, s * 0.5, s * 0.5, s * 0.7);
  bg.addColorStop(0, '#4b5a3a'); bg.addColorStop(1, '#1b2416');
  c.fillStyle = bg; c.fillRect(0, 0, s, s);

  c.fillStyle = cloth;                                  // shoulders
  c.beginPath(); c.ellipse(16 * u, 33 * u, 13 * u, 9 * u, 0, Math.PI, 0); c.fill();
  c.fillStyle = skin;                                    // head
  c.beginPath(); c.ellipse(16 * u, 15 * u, 7.4 * u, 8.6 * u, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = hair;                                    // hair / hood
  c.beginPath(); c.ellipse(16 * u, 10.4 * u, 7.8 * u, 5.4 * u, 0, Math.PI, 0); c.fill();
  c.fillRect(8.2 * u, 10 * u, 2.4 * u, 9 * u);
  c.fillRect(21.4 * u, 10 * u, 2.4 * u, 9 * u);
  c.fillStyle = '#26201c';                               // eyes + brows
  c.fillRect(12.2 * u, 15.2 * u, 2.4 * u, 1.5 * u);
  c.fillRect(17.4 * u, 15.2 * u, 2.4 * u, 1.5 * u);
  c.fillRect(12 * u, 13.5 * u, 2.8 * u, 0.9 * u);
  c.fillRect(17.2 * u, 13.5 * u, 2.8 * u, 0.9 * u);
  c.fillStyle = 'rgba(80,40,30,.7)';                     // mouth
  c.fillRect(14 * u, 20.4 * u, 4 * u, 1 * u);
  c.fillStyle = 'rgba(0,0,0,.16)';                       // nose shade
  c.fillRect(15.2 * u, 16.4 * u, 1.6 * u, 3 * u);

  c.strokeStyle = '#c9a13c'; c.lineWidth = Math.max(1.5, 1.4 * u);
  c.beginPath(); c.arc(16 * u, 16 * u, 15 * u, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 1;
  c.beginPath(); c.arc(16 * u, 16 * u, 13.4 * u, 0, Math.PI * 2); c.stroke();
}

const portraitCache = new Map<string, string>();
export function portraitURL(kind: string, size = 56): string {
  const k = `${kind}@${size}`;
  let u = portraitCache.get(k);
  if (!u) {
    const c = document.createElement('canvas');
    paintPortrait(c, kind, size);
    u = c.toDataURL();
    portraitCache.set(k, u);
  }
  return u;
}

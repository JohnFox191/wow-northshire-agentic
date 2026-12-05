/**
 * Procedural item/ability icon painter (plan §8: "loot fills real slots", no image assets).
 * Every icon is a 2D-canvas glyph baked to a cached data-URL — crisp at 36 px slots.
 */

export type IconKey =
  | 'meat' | 'bandana' | 'head' | 'hammer' | 'hammer2h' | 'sword' | 'dagger' | 'staff' | 'crate'
  | 'pelt' | 'belt' | 'boots' | 'gloves' | 'bracer' | 'pants' | 'tunic' | 'cloak' | 'shield'
  | 'barrel' | 'potion' | 'scroll' | 'coin' | 'generic'
  | 'autoattack' | 'charge' | 'heroic' | 'shout' | 'rend' | 'aid' | 'loot';

const BG: Record<string, [string, string]> = {
  meat: ['#5d3323', '#8a4c31'], bandana: ['#4a1f1f', '#7a3030'], head: ['#3a2c2c', '#5e4747'],
  hammer: ['#39362f', '#5e574a'], hammer2h: ['#39362f', '#5e574a'], sword: ['#2f3944', '#4d5b6b'],
  dagger: ['#2f3944', '#4d5b6b'], staff: ['#3b3222', '#61513a'], crate: ['#4a3a20', '#7a5c33'],
  pelt: ['#453724', '#6e5738'], belt: ['#3d3220', '#6a5637'], boots: ['#3a2f22', '#5f4b33'],
  gloves: ['#3a2f22', '#5f4b33'], bracer: ['#3a3a44', '#5b5b6b'], pants: ['#33324a', '#4d4b6b'],
  tunic: ['#3a3550', '#57517a'], cloak: ['#2b3a55', '#41597e'], shield: ['#22406e', '#3a68a8'],
  barrel: ['#4a3a20', '#7a5c33'], potion: ['#3d2030', '#6e2f4a'], scroll: ['#4a4433', '#8a7f5e'],
  coin: ['#4a3c14', '#8a7020'], generic: ['#3a3a3a', '#5a5a5a'],
  autoattack: ['#3a2f22', '#6b5138'], charge: ['#3d2a1a', '#7a4a22'], heroic: ['#3d2020', '#7a3a3a'],
  shout: ['#243a4a', '#3f6a86'], rend: ['#3d1f24', '#7a3a42'], aid: ['#20402f', '#3a7a52'],
  loot: ['#3a3320', '#6e5f33'],
};

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

/** Draws `key` into a square canvas at `size` px. */
export function paintIcon(canvas: HTMLCanvasElement, key: IconKey | string, size = 36): void {
  canvas.width = size; canvas.height = size;
  const c = canvas.getContext('2d');
  if (!c) return;
  const s = size;
  const u = s / 32; // design unit: everything authored on a 32px grid
  const [bg0, bg1] = BG[key] ?? BG.generic;
  const g = c.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, bg1); g.addColorStop(1, bg0);
  c.fillStyle = g;
  roundRect(c, 0, 0, s, s, 3 * u); c.fill();
  // inner bevel
  c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1.2 * u;
  roundRect(c, 0.6 * u, 0.6 * u, s - 1.2 * u, s - 1.2 * u, 3 * u); c.stroke();
  c.save();
  c.translate(0, 0);
  c.lineJoin = 'round'; c.lineCap = 'round';

  const steel = '#cfd4da', steelDark = '#8e959f', wood = '#8a6a3a', woodDark = '#5a4321',
    gold = '#ffd100', skin = '#e8bc8a', red = '#c03434';

  const poly = (pts: number[], fill: string, stroke?: string) => {
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i] * u, y = pts[i + 1] * u;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath(); c.fillStyle = fill; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 0.9 * u; c.stroke(); }
  };

  switch (key) {
    case 'meat':
      c.fillStyle = '#d9a066';
      c.beginPath(); c.ellipse(16 * u, 18 * u, 9 * u, 7 * u, -0.25, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#b06a44';
      c.beginPath(); c.ellipse(16 * u, 18 * u, 6 * u, 4.4 * u, -0.25, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#f0e6c8'; c.lineWidth = 2.6 * u;
      c.beginPath(); c.moveTo(8 * u, 25 * u); c.lineTo(4 * u, 28 * u); c.stroke();
      c.fillStyle = '#f0e6c8';
      c.beginPath(); c.arc(4 * u, 28 * u, 2 * u, 0, Math.PI * 2); c.fill();
      break;
    case 'bandana':
      poly([6, 12, 26, 12, 24, 20, 8, 20], red, '#7a1f1f');
      poly([18, 19, 27, 27, 22, 21], '#a83232');
      c.strokeStyle = '#f0d0c0'; c.lineWidth = 0.8 * u;
      c.beginPath(); c.moveTo(7 * u, 15 * u); c.lineTo(25 * u, 15 * u); c.stroke();
      break;
    case 'head':
      c.fillStyle = skin;
      c.beginPath(); c.ellipse(16 * u, 15 * u, 8 * u, 9 * u, 0, 0, Math.PI * 2); c.fill();
      poly([8, 14, 24, 14, 22, 9, 10, 9], '#c03434');           // bandana over eyes
      c.fillStyle = '#5a3a22';
      c.beginPath(); c.ellipse(16 * u, 23 * u, 4.5 * u, 2.6 * u, 0, 0, Math.PI * 2); c.fill();
      break;
    case 'hammer':
    case 'hammer2h': {
      const big = key === 'hammer2h';
      c.strokeStyle = wood; c.lineWidth = 3 * u;
      c.beginPath(); c.moveTo(10 * u, 27 * u); c.lineTo(18 * u, 11 * u); c.stroke();
      c.fillStyle = steel;
      roundRect(c, (big ? 12 : 15) * u, 5 * u, (big ? 15 : 11) * u, 7 * u, 1.5 * u); c.fill();
      c.fillStyle = steelDark;
      roundRect(c, (big ? 12 : 15) * u, 9 * u, (big ? 15 : 11) * u, 3 * u, 1 * u); c.fill();
      break;
    }
    case 'sword':
    case 'dagger': {
      const len = key === 'sword' ? 20 : 12;
      poly([15, 29, 17, 29, 22, 29 - len, 18, 29 - len - 3, 14, 29 - len, 15, 29], steel, steelDark);
      c.fillStyle = woodDark;
      roundRect(c, 13.5 * u, 26 * u, 5 * u, 5 * u, 1 * u); c.fill();
      c.fillStyle = gold;
      roundRect(c, 11 * u, 24.5 * u, 10 * u, 2.4 * u, 1 * u); c.fill();
      break;
    }
    case 'staff':
      c.strokeStyle = wood; c.lineWidth = 2.6 * u;
      c.beginPath(); c.moveTo(9 * u, 28 * u); c.lineTo(23 * u, 6 * u); c.stroke();
      c.fillStyle = gold;
      c.beginPath(); c.arc(23.5 * u, 5.5 * u, 3 * u, 0, Math.PI * 2); c.fill();
      break;
    case 'crate':
      poly([6, 11, 26, 11, 26, 25, 6, 25], wood, woodDark);
      c.strokeStyle = woodDark; c.lineWidth = 1.6 * u;
      c.beginPath(); c.moveTo(6 * u, 16 * u); c.lineTo(26 * u, 16 * u);
      c.moveTo(6 * u, 21 * u); c.lineTo(26 * u, 21 * u); c.stroke();
      c.fillStyle = '#7a3a6a';
      c.beginPath(); c.arc(14 * u, 9 * u, 2.4 * u, 0, Math.PI * 2); c.arc(18 * u, 8 * u, 2 * u, 0, Math.PI * 2); c.fill();
      break;
    case 'pelt':
      poly([10, 6, 22, 6, 26, 14, 22, 26, 10, 26, 6, 14], '#8a6f4d', '#5e4a30');
      c.fillStyle = '#6e5738';
      c.beginPath(); c.arc(13 * u, 12 * u, 1.4 * u, 0, Math.PI * 2); c.arc(19 * u, 12 * u, 1.4 * u, 0, Math.PI * 2); c.fill();
      break;
    case 'belt':
      c.fillStyle = '#6b4a2a'; roundRect(c, 4 * u, 13 * u, 24 * u, 7 * u, 2 * u); c.fill();
      c.fillStyle = gold; roundRect(c, 12 * u, 12 * u, 9 * u, 9 * u, 1.5 * u); c.fill();
      c.fillStyle = '#3a2c1a'; roundRect(c, 14.5 * u, 14.5 * u, 4 * u, 4 * u, 1 * u); c.fill();
      break;
    case 'boots':
      poly([11, 6, 19, 6, 19, 20, 26, 20, 26, 26, 11, 26], '#5f4b33', '#3a2c1a');
      c.fillStyle = '#3a2c1a'; roundRect(c, 10 * u, 22 * u, 17 * u, 4 * u, 1 * u); c.fill();
      break;
    case 'gloves':
      poly([10, 14, 22, 14, 22, 8, 26, 10, 26, 22, 10, 22], '#6e5738', '#453724');
      c.fillStyle = '#c9a13c'; roundRect(c, 10 * u, 20 * u, 12 * u, 3 * u, 1 * u); c.fill();
      break;
    case 'bracer':
      c.fillStyle = '#8b8e93'; roundRect(c, 8 * u, 10 * u, 16 * u, 12 * u, 3 * u); c.fill();
      c.fillStyle = '#5b5b6b'; roundRect(c, 8 * u, 14 * u, 16 * u, 3 * u, 1 * u); c.fill();
      c.fillStyle = gold; c.beginPath(); c.arc(16 * u, 20 * u, 1.6 * u, 0, Math.PI * 2); c.fill();
      break;
    case 'pants':
      poly([10, 5, 22, 5, 23, 27, 17, 27, 16, 15, 15, 27, 9, 27], '#4d4b6b', '#33324a');
      c.fillStyle = '#c9a13c'; roundRect(c, 10 * u, 7 * u, 12 * u, 2.6 * u, 1 * u); c.fill();
      break;
    case 'tunic':
      poly([11, 6, 21, 6, 27, 12, 24, 15, 23, 27, 9, 27, 8, 15, 5, 12], '#57517a', '#3a3550');
      c.fillStyle = gold; roundRect(c, 14 * u, 6 * u, 4 * u, 20 * u, 1 * u); c.fill();
      break;
    case 'cloak':
      poly([16, 5, 26, 27, 6, 27], '#41597e', '#2b3a55');
      c.fillStyle = gold; roundRect(c, 11 * u, 5 * u, 10 * u, 3 * u, 1.5 * u); c.fill();
      break;
    case 'shield':
      poly([16, 4, 27, 9, 24, 24, 16, 29, 8, 24, 5, 9], '#3a68a8', '#22406e');
      poly([16, 8, 23, 11, 21, 22, 16, 26, 11, 22, 9, 11], gold);
      poly([16, 11, 20, 13, 18.5, 21, 16, 23.5, 13.5, 21, 12, 13], '#3a68a8');
      break;
    case 'barrel':
      c.fillStyle = wood; roundRect(c, 9 * u, 6 * u, 14 * u, 20 * u, 4 * u); c.fill();
      c.fillStyle = woodDark;
      c.fillRect(9 * u, 11 * u, 14 * u, 2.2 * u); c.fillRect(9 * u, 19 * u, 14 * u, 2.2 * u);
      break;
    case 'potion':
      c.fillStyle = '#cfd4da';
      roundRect(c, 13 * u, 4 * u, 6 * u, 5 * u, 1 * u); c.fill();
      c.fillStyle = red;
      c.beginPath(); c.arc(16 * u, 19 * u, 8 * u, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,.4)';
      c.beginPath(); c.arc(13 * u, 16 * u, 2.4 * u, 0, Math.PI * 2); c.fill();
      break;
    case 'scroll':
      poly([8, 6, 24, 6, 24, 26, 8, 26], '#e8dcb4', '#a0a089');
      c.strokeStyle = '#6a5a3a'; c.lineWidth = 0.8 * u;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(11 * u, (11 + i * 4) * u); c.lineTo(21 * u, (11 + i * 4) * u); c.stroke(); }
      break;
    case 'coin':
      c.fillStyle = gold; c.beginPath(); c.arc(16 * u, 16 * u, 9 * u, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#a07c10'; c.lineWidth = 1.4 * u;
      c.beginPath(); c.arc(16 * u, 16 * u, 6.4 * u, 0, Math.PI * 2); c.stroke();
      break;
    case 'autoattack':
      c.strokeStyle = steel; c.lineWidth = 3 * u;
      c.beginPath(); c.moveTo(8 * u, 24 * u); c.lineTo(22 * u, 8 * u); c.stroke();
      c.strokeStyle = 'rgba(255,209,0,.85)'; c.lineWidth = 2 * u;
      c.beginPath(); c.arc(16 * u, 17 * u, 10 * u, -1.2, 0.5); c.stroke();
      break;
    case 'charge':
      poly([5, 18, 14, 10, 14, 15, 27, 15, 27, 21, 14, 21, 14, 26], '#c9a13c', '#7a5a10');
      break;
    case 'heroic':
      poly([15, 27, 18, 27, 21, 9, 16.5, 4, 12, 9], steel, steelDark);
      c.fillStyle = gold;
      c.beginPath(); c.arc(16 * u, 22 * u, 9 * u, Math.PI, Math.PI * 2); c.fill();
      break;
    case 'shout':
      c.fillStyle = '#e8dcb4';
      c.beginPath(); c.arc(11 * u, 16 * u, 5 * u, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#9fd8ff'; c.lineWidth = 2 * u;
      for (let i = 1; i <= 3; i++) { c.beginPath(); c.arc(13 * u, 16 * u, (4 + i * 4) * u, -0.9, 0.9); c.stroke(); }
      break;
    case 'rend':
      c.strokeStyle = '#e04a4a'; c.lineWidth = 2.4 * u;
      for (let i = 0; i < 3; i++) {
        const o = (i - 1) * 5;
        c.beginPath(); c.moveTo((10 + o) * u, 6 * u); c.quadraticCurveTo((13 + o) * u, 16 * u, (9 + o) * u, 26 * u); c.stroke();
      }
      break;
    case 'aid':
      c.fillStyle = '#e8dcb4'; roundRect(c, 6 * u, 13 * u, 20 * u, 8 * u, 3 * u); c.fill();
      c.fillStyle = red;
      c.fillRect(14.5 * u, 9 * u, 3 * u, 14 * u); c.fillRect(9 * u, 14.5 * u, 14 * u, 3 * u);
      break;
    case 'loot':
      c.fillStyle = '#c9a13c';
      roundRect(c, 7 * u, 12 * u, 18 * u, 14 * u, 3 * u); c.fill();
      c.strokeStyle = '#6a5320'; c.lineWidth = 1.4 * u;
      c.beginPath(); c.moveTo(12 * u, 12 * u); c.quadraticCurveTo(16 * u, 5 * u, 20 * u, 12 * u); c.stroke();
      break;
    default:
      c.fillStyle = 'rgba(240,230,200,.7)';
      c.beginPath(); c.arc(16 * u, 16 * u, 7 * u, 0, Math.PI * 2); c.fill();
      break;
  }
  c.restore();
  // outer gold hairline (Classic slot language)
  c.strokeStyle = 'rgba(201,161,60,.75)'; c.lineWidth = 1;
  roundRect(c, 0.5, 0.5, s - 1, s - 1, 3 * u); c.stroke();
}

const urlCache = new Map<string, string>();

/** Cached data-URL for CSS backgrounds (`background-image: url(...)`). */
export function iconURL(key: string, size = 36): string {
  const k = `${key}@${size}`;
  let u = urlCache.get(k);
  if (!u) {
    const c = document.createElement('canvas');
    paintIcon(c, key, size);
    u = c.toDataURL();
    urlCache.set(k, u);
  }
  return u;
}

/** Grey→green→blue quality tint used for slot borders (Common/Uncommon/Rare). */
export function qualityBorder(quality: number): string {
  return ['#6b6b6b', '#8a8a8a', '#1eff00', '#40c0ff'][quality] ?? '#8a8a8a';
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

/**
 * Item object painters — one hand-painted silhouette per icon key used by
 * `src/data/items.ts` (meat bandana head crate pelt belt boots gloves bracer
 * dagger hammer hammer2h sword staff pants tunic cloak shield barrel generic).
 *
 * Every painter draws **only the object** into the 0..100 design space with the
 * unit transform already applied; `src/ui/icons.ts` composites the slot background,
 * drop shadow, warm rim light and quality border around it.
 *
 * The ability/spell half of the set (autoattack/charge/heroic/shout/rend/aid/loot)
 * and the money + consumable keys (coin/potion/scroll) live here too, so the whole
 * `IconKey` union can be painted by this one module.
 */
import {
  blob,
  circle,
  dash,
  ell,
  fill,
  fillStroke,
  inShape,
  line,
  poly,
  quad,
  ramp,
  rgba,
  ringSeg,
  rotated,
  rr,
  scaled,
  sh,
  slash,
  sparkle,
  stroke,
  union,
  type Ctx,
  type Pt,
  type Ramp,
  type Shape,
} from './kit';

/** Default mass shading: deep tone pooled bottom-right, lit tone top-left. */
interface MassOpts {
  dark?: [number, number, number, number, number?];
  lite?: [number, number, number, number, number?];
  ow?: number;
  /**
   * The shape is a `union()` of overlapping contours: draw the outline *under* the
   * fill so only the merged outer edge shows, instead of a seam through every part.
   */
  merge?: boolean;
}

function mass(c: Ctx, s: Shape, R: Ramp, o: MassOpts = {}): void {
  const ow = o.ow ?? 2.2;
  if (o.merge) stroke(c, s, R.o, ow * 2);
  fill(c, s, R.m);
  const d = o.dark ?? [68, 70, 34, 30, 0.35];
  const l = o.lite ?? [33, 30, 30, 26, -0.3];
  inShape(c, s, () => {
    fill(c, ell(d[0], d[1], d[2], d[3], d[4] ?? 0), rgba(R.d, 0.92));
    fill(c, ell(l[0], l[1], l[2], l[3], l[4] ?? 0), rgba(R.l, 0.5));
  });
  if (!o.merge) stroke(c, s, R.o, ow);
}

/** One hard lit edge along the top-left of a mass (the "single glint stroke"). */
function glintEdge(c: Ctx, pts: Pt[], color: string, w = 2.6, alpha = 0.85): void {
  c.save();
  c.globalAlpha = alpha;
  line(c, pts, color, w);
  c.restore();
}

/**
 * Build a path inside a rotated frame. Canvas paths bake into device space as
 * they are constructed, so restoring the CTM afterwards leaves the path intact —
 * this is the same trick `scaled`/`moved` rely on.
 */
function spun(s: Shape, cx: number, cy: number, rot: number): Shape {
  return (c) => {
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.translate(-cx, -cy);
    s(c);
    c.restore();
  };
}

/** Rounded-end bar between two points — limbs, bone shafts, motion streaks. */
function limb(x0: number, y0: number, x1: number, y1: number, w: number): Shape {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const len = Math.hypot(x1 - x0, y1 - y0);
  return spun(rr(cx - len / 2, cy - w / 2, len, w, w / 2), cx, cy, Math.atan2(y1 - y0, x1 - x0));
}

/** Open arc, for stroking (sound waves, swing trails, bandage wraps). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): Shape {
  return (c) => {
    c.beginPath();
    c.arc(cx, cy, r, a0, a1);
  };
}

/**
 * A cloth ribbon: a band whose width varies along a curved centreline. Every
 * draped object (bandanas, capes, streamers) has to be built from this, or a
 * "piece of cloth" comes out with straight sides and reads as a sign.
 */
function ribbon(pts: Pt[], width: (t: number) => number): Shape {
  const n = pts.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const hw = width(i / (n - 1)) / 2;
    left.push([pts[i][0] - (dy / len) * hw, pts[i][1] + (dx / len) * hw]);
    right.push([pts[i][0] + (dy / len) * hw, pts[i][1] - (dx / len) * hw]);
  }
  return poly(...left, ...right.reverse());
}

// ------------------------------------------------------------------ food & loot

function meat(c: Ctx): void {
  const R = ramp('#a8412c');
  const B = ramp('#ece2c0');
  // bone behind the haunch, poking out bottom-left. NOTE: the salvage checkpoint
  // authored the shaft as a *stroked* path, so `fill()`/`clip()` saw a zero-area
  // line and the shaft never painted — it is a real capsule here.
  const boneShape = union(
    limb(33, 71, 58, 47, 9),
    ell(27, 75, 7, 6, -0.6),
    ell(35, 83, 6.4, 5.6, -0.55),
    ell(56, 43, 6.2, 5.4, -0.6),
    ell(63, 50, 5.6, 5, -0.55),
  );
  stroke(c, boneShape, B.o, 4); // merged outline first: no seam where shaft meets knuckles
  fill(c, boneShape, B.m);
  inShape(c, boneShape, () => {
    fill(c, ell(40, 80, 18, 9, 0.62), rgba(B.d, 0.75));
    fill(c, ell(36, 52, 16, 8, -0.62), rgba(B.l, 0.6));
  });
  fill(c, circle(29, 73, 2.2), rgba(B.h, 0.8));

  // the haunch
  const haunch = blob(55, 45, 28, 24, 0.075, 2.1, 4);
  mass(c, haunch, R, { dark: [66, 57, 24, 18, -0.35], lite: [44, 34, 17, 11, -0.35], ow: 2.4 });
  // marbling
  inShape(c, haunch, () => {
    c.save();
    c.globalAlpha = 0.72;
    line(c, [[38, 34], [48, 39], [58, 34], [66, 41]], sh('#f0b3a0', 0.1), 2.4);
    line(c, [[34, 47], [45, 51], [56, 46], [68, 52]], '#f0b3a0', 2.2);
    line(c, [[44, 58], [54, 61], [63, 57]], sh('#f0b3a0', -0.15), 2);
    c.restore();
    fill(c, ell(70, 34, 9, 12, -0.5), rgba(R.d, 0.5));
  });
  glintEdge(c, [[33, 33], [43, 25], [56, 23]], rgba(R.h, 0.9), 2.8, 0.9);
}

function bandana(c: Ctx): void {
  const R = ramp('#ab2f2f');
  // Side view of a tied band (lore art direction): the band doubled over itself, a
  // knot at one end, the cloth corner hanging from it and one loose tie string.
  // Flat cut ends and shallow folds — rounded ends read as bone, a hard triangle as a sign.
  const underSpine: Pt[] = [[30, 63], [52, 58], [74, 61], [90, 56]];
  const spine: Pt[] = [[24, 49], [45, 43], [66, 48], [86, 41], [94, 39]];
  const under = ribbon(underSpine, (t) => 18 - t * 5);
  const band = ribbon(spine, (t) => 23 - t * 5);
  mass(c, under, R, { dark: [62, 66, 24, 10, -0.1], lite: [34, 57, 18, 8, -0.1], ow: 2.4 });
  inShape(c, under, () => {
    c.save();
    c.globalAlpha = 0.75;
    for (let i = 0; i < 4; i++) stroke(c, quad(36 + i * 13, 57, 62 + i * 13, 62 + i * 13, 40 + i * 13, 70), rgba(R.d, 0.55), 2);
    c.restore();
  });
  mass(c, band, R, { dark: [74, 42, 25, 13, -0.12], lite: [30, 40, 21, 11, -0.12], ow: 2.4 });
  inShape(c, band, () => {
    c.save();
    c.globalAlpha = 0.62;
    stroke(c, ribbon(spine.map(([x, y]) => [x, y - 7.5] as Pt), () => 3.8), rgba(R.l, 0.95), 2);
    c.globalAlpha = 0.7;
    stroke(c, quad(28, 55, 48, 49, 66, 53), rgba(R.d, 0.9), 2.8);
    stroke(c, quad(64, 52, 78, 47, 92, 44), rgba(R.d, 0.65), 2.4);
    c.globalAlpha = 0.15;
    for (let i = 0; i < 7; i++) line(c, [[26 + i * 10, 58 - i * 1.5], [31 + i * 10, 41 - i * 1.5]], R.d, 1.8);
    c.restore();
  });
  // knot: two loops pulled around a cinch
  const knot = union(ell(23, 53, 10, 8.5, -0.5), ell(33, 59, 8.5, 7, 0.45));
  mass(c, knot, R, { dark: [31, 63, 9, 7, 0.4], lite: [18, 46, 8, 6, -0.4], ow: 2.4, merge: true });
  fill(c, ell(26, 56, 5.2, 4.2, 0.5), rgba(R.d, 0.8));
  stroke(c, ell(26, 56, 5.2, 4.2, 0.5), rgba(R.o, 0.7), 1.8);
  // the cloth corner hanging off the knot, and one loose tie string
  const corner = ribbon([[31, 60], [40, 74], [49, 88]], (t) => 21 - t * 11);
  mass(c, corner, R, { dark: [47, 82, 14, 12, 0.7], lite: [26, 64, 11, 9, -0.4], ow: 2.4 });
  inShape(c, corner, () => {
    c.save();
    c.globalAlpha = 0.6;
    stroke(c, quad(32, 63, 41, 76, 48, 87), rgba(R.d, 0.85), 2.4);
    stroke(c, quad(38, 61, 46, 72, 54, 82), rgba(R.l, 0.4), 2);
    c.restore();
  });
  const string = ribbon([[17, 58], [13, 69], [17, 79]], (t) => 8 - t * 3.5);
  mass(c, string, R, { dark: [17, 74, 7, 6, 0.4], lite: [12, 60, 6, 5, -0.4], ow: 2.2 });
  glintEdge(c, [[27, 45], [46, 39], [66, 44], [86, 37], [93, 35]], rgba(R.h, 0.9), 2.6, 0.9);
  sparkle(c, 36, 44, 4.4, rgba('#ffd7cf', 0.7));
}

function head(c: Ctx): void {
  const S = ramp('#c98a5e');
  const H = ramp('#4d3320');
  const B = ramp('#a83232');

  // neck stump (raw, bounty style) — kept tame: dark ring, no gore
  const neck = rr(42, 62, 18, 24, 5);
  mass(c, neck, S, { dark: [56, 80, 14, 10, 0], lite: [45, 66, 8, 7, 0], ow: 2 });
  fill(c, ell(51, 66, 9.5, 4.2), '#5e2620');
  stroke(c, ell(51, 66, 9.5, 4.2), '#31100e', 2);

  // skull/face
  const face = ell(50, 41, 20, 23.5, 0);
  mass(c, face, S, { dark: [63, 47, 15, 19, 0], lite: [40, 33, 12, 13, -0.2], ow: 2.4 });
  fillStroke(c, ell(69, 47, 4, 6, 0.15), S.d, S.o, 1.8); // far ear

  inShape(c, face, () => {
    fill(c, ell(50, 60, 18, 9, 0), rgba(S.d, 0.5)); // jaw shadow
  });

  // hair over the crown
  const hair = poly([29, 34], [33, 21], [46, 15], [63, 18], [71, 30], [66, 33], [55, 27], [43, 32], [34, 30]);
  mass(c, hair, H, { dark: [62, 26, 14, 10, 0], lite: [40, 20, 11, 7, 0], ow: 2 });

  // red bandana across the brow + knot at the right
  const band = poly([28, 36], [72, 30], [73, 42], [29, 47]);
  mass(c, band, B, { dark: [66, 44, 16, 9, 0], lite: [36, 34, 12, 6, 0], ow: 2.2 });
  const knot = union(ell(72, 36, 6.5, 5.5, 0.4), ell(79, 41, 5.4, 4.4, 0.8));
  mass(c, knot, B, { dark: [78, 43, 9, 7, 0], lite: [70, 33, 7, 5, 0], ow: 2, merge: true });
  fill(c, poly([80, 43], [88, 57], [81, 55], [76, 45]), B.m);
  stroke(c, poly([80, 43], [88, 57], [81, 55], [76, 45]), B.o, 2);
  glintEdge(c, [[30, 38], [50, 34], [68, 32]], rgba(B.h, 0.85), 2.2, 0.85);

  // features
  fill(c, ell(42, 49, 3.6, 2.5, 0.05), '#2a1a14');
  fill(c, ell(58, 47.5, 3.4, 2.3, -0.05), '#2a1a14');
  fill(c, circle(41, 48.4, 0.9), rgba('#ffffff', 0.6));
  line(c, [[37, 44.5], [46, 44]], H.d, 2.4);
  line(c, [[55, 43], [62, 43.5]], H.d, 2.4);
  line(c, [[50, 50], [52.5, 56], [49, 57]], rgba(S.o, 0.8), 2.2);
  line(c, [[44, 61], [50, 62.5], [56, 60.5]], '#6d352c', 2.6);
  // stubble
  inShape(c, face, () => {
    c.save();
    c.globalAlpha = 0.28;
    for (let i = 0; i < 7; i++) line(c, [[40 + i * 3.4, 57.5], [41 + i * 3.4, 62]], H.m, 1.6);
    c.restore();
  });
  glintEdge(c, [[34, 27], [43, 20], [55, 19]], rgba(H.h, 0.7), 2.4, 0.8);
}

function pelt(c: Ctx): void {
  const F = ramp('#94764f');
  const hide = poly(
    [28, 32], [72, 32], [78, 44], [73, 56], [78, 70], [66, 79], [57, 72], [50, 78], [43, 72], [34, 79], [22, 70],
    [27, 56], [22, 44],
  );
  const legs = union(
    poly([28, 40], [12, 31], [9, 37], [26, 48]),
    poly([72, 40], [88, 31], [91, 37], [74, 48]),
    poly([30, 62], [13, 74], [17, 80], [33, 70]),
    poly([70, 62], [87, 74], [83, 80], [67, 70]),
  );
  mass(c, legs, F, { dark: [70, 74, 26, 18, 0], lite: [22, 36, 20, 14, 0], ow: 2, merge: true });
  mass(c, hide, F, { dark: [66, 66, 24, 22, 0], lite: [36, 40, 18, 16, 0], ow: 2.4 });

  // head + ears at the top
  const ears = union(poly([41, 26], [36, 12], [48, 21]), poly([59, 26], [64, 12], [52, 21]));
  mass(c, ears, F, { dark: [60, 18, 10, 8, 0], lite: [40, 16, 8, 6, 0], ow: 2, merge: true });
  const skull = ell(50, 26, 12.5, 10.5, 0);
  mass(c, skull, F, { dark: [57, 30, 8, 7, 0], lite: [44, 21, 7, 5, 0], ow: 2.2 });
  fill(c, ell(50, 32, 6, 4.2, 0), F.d);
  stroke(c, ell(50, 32, 6, 4.2, 0), F.o, 1.8);
  fill(c, circle(45.5, 25, 1.7), '#241a10');
  fill(c, circle(54.5, 25, 1.7), '#241a10');

  // fur grain: short V strokes
  inShape(c, hide, () => {
    c.save();
    c.globalAlpha = 0.5;
    const rows: Pt[][] = [
      [[32, 42], [37, 47], [42, 42]],
      [[46, 40], [51, 45], [56, 40]],
      [[60, 43], [65, 48], [70, 43]],
      [[30, 55], [35, 60], [40, 55]],
      [[45, 54], [50, 59], [55, 54]],
      [[58, 57], [63, 62], [68, 57]],
      [[36, 68], [41, 72], [46, 68]],
      [[54, 68], [59, 72], [64, 68]],
    ];
    for (const r of rows) line(c, r, F.d, 2.2);
    c.restore();
  });
  // candle singe (Candle-Singed Pelt)
  inShape(c, hide, () => {
    c.save();
    c.globalAlpha = 0.85;
    fill(c, blob(64, 66, 9, 7, 0.22, 3.2, 5), '#3a3229');
    fill(c, blob(40, 60, 5.5, 4.5, 0.25, 1.1, 4), rgba('#3a3229', 0.75));
    c.restore();
  });
  glintEdge(c, [[28, 36], [40, 33], [56, 33]], rgba(F.h, 0.75), 2.4, 0.8);
}

function crate(c: Ctx): void {
  const W = ramp('#8b6238');
  const P = ramp('#c9b48a'); // rope / hemp
  const box = rr(15, 21, 70, 62, 3.5);
  mass(c, box, W, { dark: [74, 74, 30, 28, 0], lite: [28, 30, 24, 20, 0], ow: 2.6 });
  // inner frame
  stroke(c, rr(20, 26, 60, 52, 2), rgba(W.d, 0.85), 3);
  // planks
  inShape(c, box, () => {
    for (const y of [38, 52, 66]) {
      line(c, [[16, y], [84, y]], rgba(W.o, 0.75), 2.4);
      line(c, [[16, y + 2.6], [84, y + 2.6]], rgba(W.l, 0.5), 2);
    }
    fill(c, poly([15, 70], [85, 70], [85, 83], [15, 83]), rgba(W.d, 0.45));
  });
  // rope X + knot
  const rope = (a: Pt, b: Pt): void => {
    line(c, [a, b], rgba(P.o, 0.85), 7);
    line(c, [a, b], P.m, 5);
    dash(c, [a, b], rgba(P.l, 0.9), 4.4, [2.4, 3.4]);
  };
  rope([19, 25], [81, 80]);
  rope([81, 25], [19, 80]);
  fillStroke(c, circle(50, 52, 6.4), P.m, P.o, 2.2);
  fill(c, ell(47.5, 49.5, 3, 2.4, -0.5), rgba(P.l, 0.8));
  // corner brackets
  for (const [x, y] of [[18, 24], [82, 24], [18, 80], [82, 80]] as Pt[]) {
    fill(c, circle(x, y, 2.4), sh('#6e7178', -0.1));
    stroke(c, circle(x, y, 2.4), '#2c2f33', 1.6);
  }
  glintEdge(c, [[18, 26], [40, 22], [66, 22]], rgba(W.h, 0.8), 2.6, 0.85);
}

function barrel(c: Ctx): void {
  const W = ramp('#8a5a2b');
  const I = ramp('#787c85');
  const body: Shape = (cc) => {
    cc.beginPath();
    cc.moveTo(31, 21);
    cc.bezierCurveTo(17, 40, 17, 66, 31, 84);
    cc.lineTo(69, 84);
    cc.bezierCurveTo(83, 66, 83, 40, 69, 21);
    cc.closePath();
  };
  mass(c, body, W, { dark: [72, 60, 22, 34, 0], lite: [30, 40, 15, 26, 0], ow: 2.6 });
  // staves
  inShape(c, body, () => {
    c.save();
    c.globalAlpha = 0.7;
    for (const x of [39, 50, 61]) {
      stroke(c, quad(x, 22, x + (x - 50) * 0.5, 52, x, 83), rgba(W.o, 0.7), 2.2);
    }
    fill(c, ell(74, 55, 12, 34, 0), rgba(W.d, 0.5));
    c.restore();
  });
  // hoops
  for (const y of [35, 64]) {
    const hoop = rr(19, y, 62, 8, 2);
    fill(c, hoop, I.m);
    inShape(c, hoop, () => {
      fill(c, rr(19, y + 4.5, 62, 4, 1), rgba(I.d, 0.9));
      fill(c, rr(19, y, 62, 2.6, 1), rgba(I.l, 0.7));
    });
    stroke(c, hoop, I.o, 2);
    fill(c, circle(28, y + 4, 1.7), I.l);
    fill(c, circle(72, y + 4, 1.7), I.l);
  }
  // lid
  fillStroke(c, ell(50, 21, 19.5, 7, 0), W.l, W.o, 2.4);
  fill(c, ell(50, 21.5, 14, 4.6, 0), W.d);
  stroke(c, ell(50, 21.5, 14, 4.6, 0), rgba(W.o, 0.7), 1.6);
  glintEdge(c, [[27, 30], [24, 46], [26, 62]], rgba(W.h, 0.8), 2.6, 0.85);
}

function generic(c: Ctx): void {
  const P = ramp('#9c7c52');
  const pouch = union(blob(50, 61, 23, 21, 0.07, 0.6, 4), rr(39, 34, 22, 14, 4));
  mass(c, pouch, P, { dark: [66, 74, 22, 18, 0], lite: [36, 46, 16, 14, 0], ow: 2.6, merge: true });
  // neck + drawstring
  stroke(c, quad(39, 40, 50, 46, 61, 40), rgba(P.o, 0.9), 3);
  dash(c, [[40, 38], [60, 38]], rgba(P.l, 0.85), 2.4, [3, 2.6]);
  fillStroke(c, circle(62, 38, 4.6), P.m, P.o, 2);
  fill(c, ell(60.4, 36.4, 1.8, 1.4, -0.5), rgba(P.h, 0.8));
  // stitching
  dash(c, [[31, 56], [40, 74], [62, 76], [70, 60]], rgba(P.l, 0.55), 2, [3.4, 3.2]);
  // a bit of coinage glinting inside the tie
  fill(c, circle(50, 40, 5), '#f0c04a');
  stroke(c, circle(50, 40, 5), '#6b4a12', 2);
  fill(c, ell(48, 38, 2.2, 1.6, -0.6), rgba('#fff2c0', 0.9));
  glintEdge(c, [[31, 48], [38, 40], [48, 36]], rgba(P.h, 0.7), 2.4, 0.8);
}

// ------------------------------------------------------------------ armour & cloth

function belt(c: Ctx): void {
  const L = ramp('#7b5230');
  const G = ramp('#c9a13c');
  const band = poly([12, 45], [87, 41], [88, 58], [13, 63]);
  mass(c, band, L, { dark: [60, 60, 34, 12, 0], lite: [30, 44, 24, 8, 0], ow: 2.4 });
  inShape(c, band, () => {
    dash(c, [[14, 48], [86, 44.5]], rgba(L.l, 0.6), 1.8, [3.4, 3]);
    dash(c, [[14, 60], [86, 55]], rgba(L.l, 0.45), 1.8, [3.4, 3]);
    fill(c, poly([12, 57], [88, 53], [88, 62], [12, 64]), rgba(L.d, 0.55));
  });
  // holes on the free end
  for (const [x, y] of [[70, 51], [77, 50], [83.5, 49]] as Pt[]) fill(c, circle(x, y, 1.9), rgba(L.o, 0.9));
  // buckle
  const frame = rr(38, 32, 25, 30, 5);
  fill(c, frame, G.m);
  stroke(c, frame, G.o, 2.4);
  fill(c, rr(44, 38.5, 13, 17, 3), '#1c1810');
  fill(c, rr(49, 33, 3.6, 28, 1.8), G.l);
  inShape(c, frame, () => {
    fill(c, ell(60, 57, 10, 8, 0), rgba(G.d, 0.85));
    fill(c, ell(43, 36, 9, 6, 0), rgba(G.l, 0.7));
  });
  glintEdge(c, [[16, 46], [34, 44], [50, 43]], rgba(L.h, 0.75), 2.4, 0.8);
}

function boots(c: Ctx): void {
  const L = ramp('#6f4c2c');
  const shaft = rr(29, 24, 25, 46, 7);
  const foot = poly([30, 56], [60, 62], [78, 72], [79, 82], [30, 84]);
  const cuff = rr(25, 20, 33, 12, 4);
  const sole = poly([25, 79], [80, 76], [82, 86], [26, 89]);
  mass(c, foot, L, { dark: [66, 82, 22, 12, 0], lite: [40, 62, 14, 9, 0], ow: 2.4 });
  mass(c, shaft, L, { dark: [50, 58, 12, 20, 0], lite: [32, 34, 9, 16, 0], ow: 2.4 });
  mass(c, cuff, ramp('#8a6238'), { dark: [52, 30, 13, 7, 0], lite: [30, 22, 11, 5, 0], ow: 2.2 });
  mass(c, sole, ramp('#3f3126'), { dark: [70, 86, 16, 8, 0], lite: [36, 79, 14, 5, 0], ow: 2.2 });
  // laces + tongue
  inShape(c, union(shaft, foot), () => {
    c.save();
    c.globalAlpha = 0.9;
    for (const y of [34, 42, 50, 58]) line(c, [[31, y], [52, y - 1.4]], rgba(L.h, 0.5), 2);
    fill(c, rr(50, 26, 6, 36, 3), rgba(L.l, 0.55));
    c.restore();
  });
  dash(c, [[30, 74], [58, 72], [74, 74]], rgba(L.l, 0.6), 1.8, [3.2, 3]);
  glintEdge(c, [[31, 28], [31, 48], [33, 66]], rgba(L.h, 0.8), 2.6, 0.85);
}

function gloves(c: Ctx): void {
  const L = ramp('#7d5a34');
  const fingers: Shape[] = [];
  const fan = [-0.14, -0.05, 0.03, 0.12];
  for (let i = 0; i < 4; i++) {
    const x = 35.5 + i * 8.2;
    fingers.push(scaledFinger(x, fan[i]));
  }
  const thumb = ell(29.5, 58, 6.6, 10.5, 0.55);
  const palm = rr(33, 44, 34, 30, 9);
  const all = union(...fingers, thumb, palm);
  mass(c, all, L, { dark: [66, 66, 22, 20, 0], lite: [34, 40, 16, 16, 0], ow: 2.4, merge: true });
  // knuckles + back-of-hand seam
  inShape(c, all, () => {
    c.save();
    c.globalAlpha = 0.75;
    line(c, [[36, 50], [64, 49]], rgba(L.o, 0.8), 2.2);
    for (const x of [40, 48, 56, 63]) line(c, [[x, 40], [x, 46]], rgba(L.o, 0.7), 2);
    dash(c, [[46, 24], [46, 44]], rgba(L.l, 0.5), 1.8, [3, 3]);
    c.restore();
  });
  // cuff
  const cuff = rr(28, 70, 44, 15, 5);
  mass(c, cuff, ramp('#5f4526'), { dark: [64, 80, 16, 8, 0], lite: [34, 71, 12, 5, 0], ow: 2.2 });
  dash(c, [[31, 74.5], [69, 74]], rgba(L.l, 0.6), 1.8, [3.4, 3]);
  for (const x of [36, 64]) {
    fill(c, circle(x, 78, 2.1), '#c9a13c');
    stroke(c, circle(x, 78, 2.1), '#5c4214', 1.5);
  }
  glintEdge(c, [[37, 26], [44, 22], [52, 22]], rgba(L.h, 0.8), 2.4, 0.85);
}

/** One glove finger, slightly fanned. */
function scaledFinger(x: number, rot: number): Shape {
  return (c) => {
    c.save();
    c.translate(x + 3.5, 48);
    c.rotate(rot);
    c.beginPath();
    c.moveTo(-3.6, 4);
    c.lineTo(-3.6, -18);
    c.arc(0, -18, 3.6, Math.PI, 0);
    c.lineTo(3.6, 4);
    c.closePath();
    c.restore();
  };
}

function bracer(c: Ctx): void {
  const L = ramp('#75502c');
  const F = ramp('#cbbfa4'); // wolfskin trim
  rotated(c, 50, 52, -0.34, () => {
    const body = rr(-26, -17, 52, 34, 9);
    fill(c, body, L.m);
    inShape(c, body, () => {
      fill(c, ell(16, 12, 22, 16, 0), rgba(L.d, 0.9));
      fill(c, ell(-14, -12, 18, 12, 0), rgba(L.l, 0.5));
      fill(c, rr(-26, -17, 52, 6, 3), rgba(L.l, 0.35));
    });
    stroke(c, body, L.o, 2.4);
    // opening (dark tube interior) at the upper-left end
    fillStroke(c, ell(-24, -1, 6.5, 16, 0), '#20180f', L.o, 2.2);
    fill(c, ell(-25.5, -6, 2.6, 6, 0), rgba(L.l, 0.4));
    // straps + buckles
    for (const x of [-8, 10]) {
      fill(c, rr(x, -19, 6.5, 38, 2), sh(L.m, -0.18));
      stroke(c, rr(x, -19, 6.5, 38, 2), L.o, 2);
      fill(c, rr(x - 1.4, -3, 9.5, 7, 2), '#c9a13c');
      stroke(c, rr(x - 1.4, -3, 9.5, 7, 2), '#5c4214', 1.8);
    }
    // fur trim along the lower edge
    inShape(c, body, () => {
      for (let i = 0; i < 9; i++) {
        const x = -23 + i * 5.8;
        fill(c, blob(x, 15.5, 3.6, 4.6, 0.3, i * 1.3, 4), rgba(F.m, 0.85));
      }
      fill(c, rr(14, -17, 12, 34, 4), rgba(L.d, 0.4));
    });
    for (const [x, y] of [[-18, -13], [18, 11]] as Pt[]) {
      fill(c, circle(x, y, 2.1), '#c9a13c');
      stroke(c, circle(x, y, 2.1), '#5c4214', 1.5);
    }
    glintEdge(c, [[-22, -14], [-4, -16], [14, -14]], rgba(L.h, 0.8), 2.4, 0.85);
  });
}

function pants(c: Ctx): void {
  const L = ramp('#6b5b43');
  const body = poly(
    [29, 27], [71, 27], [73, 45], [69, 66], [67, 86], [53, 86], [51.5, 58], [48.5, 58], [47, 86], [33, 86],
    [31, 66], [27, 45],
  );
  mass(c, body, L, { dark: [66, 70, 20, 26, 0], lite: [33, 42, 14, 20, 0], ow: 2.6 });
  // waistband + loops
  const band = rr(28, 18, 44, 11, 3);
  mass(c, band, ramp('#59492f'), { dark: [66, 27, 14, 6, 0], lite: [36, 19, 11, 4, 0], ow: 2.2 });
  for (const x of [36, 60]) fill(c, rr(x, 16, 5, 15, 2), L.d);
  fill(c, circle(50, 23.5, 2.6), '#c9a13c');
  stroke(c, circle(50, 23.5, 2.6), '#5c4214', 1.6);
  // fly + creases + knee folds
  inShape(c, body, () => {
    c.save();
    line(c, [[50, 30], [50, 52]], rgba(L.o, 0.75), 2.2);
    c.globalAlpha = 0.75;
    line(c, [[37, 40], [38, 80]], rgba(L.h, 0.4), 2.2);
    line(c, [[58, 44], [59, 80]], rgba(L.h, 0.3), 2);
    for (const y of [60, 68]) {
      line(c, [[33, y], [41, y + 2.5]], rgba(L.d, 0.8), 2.2);
      line(c, [[60, y + 2], [67, y]], rgba(L.d, 0.8), 2.2);
    }
    fill(c, poly([53, 86], [67, 86], [67, 79], [53, 79]), rgba(L.d, 0.5));
    fill(c, poly([33, 79], [47, 79], [47, 86], [33, 86]), rgba(L.d, 0.35));
    c.restore();
  });
  glintEdge(c, [[31, 32], [31, 52], [34, 72]], rgba(L.h, 0.8), 2.6, 0.85);
}

function tunic(c: Ctx): void {
  const L = ramp('#7b6242');
  const body = poly(
    [34, 22], [66, 22], [86, 38], [80, 56], [73, 51], [74, 84], [26, 84], [27, 51], [20, 56], [14, 38],
  );
  mass(c, body, L, { dark: [70, 70, 24, 26, 0], lite: [30, 38, 18, 20, 0], ow: 2.6 });
  // collar
  const collar = poly([40, 21], [60, 21], [50, 42]);
  fill(c, collar, L.d);
  stroke(c, collar, L.o, 2.2);
  stroke(c, poly([38, 20], [50, 44], [62, 20]), rgba(L.l, 0.75), 3);
  // lacing
  inShape(c, body, () => {
    c.save();
    c.globalAlpha = 0.9;
    for (let i = 0; i < 4; i++) {
      const y = 46 + i * 7;
      line(c, [[43, y], [57, y + 3]], rgba(L.h, 0.55), 2.2);
      line(c, [[57, y], [43, y + 3]], rgba(L.h, 0.45), 2.2);
    }
    c.globalAlpha = 0.6;
    for (const x of [33, 40, 62, 68]) line(c, [[x, 56], [x + 1.5, 80]], rgba(L.d, 0.8), 2.2);
    fill(c, rr(26, 76, 48, 9, 2), rgba(L.d, 0.5));
    c.restore();
  });
  // shoulder tabs
  for (const [x, s] of [[22, 1], [78, -1]] as [number, number][]) {
    const tab = poly([x - 9 * s, 32], [x + 6 * s, 27], [x + 9 * s, 40], [x - 5 * s, 46]);
    fill(c, tab, rgba(L.l, 0.45));
    stroke(c, tab, rgba(L.o, 0.7), 2);
  }
  dash(c, [[28, 79], [72, 79]], rgba(L.h, 0.45), 1.8, [3.4, 3]);
  glintEdge(c, [[24, 30], [36, 24], [50, 22]], rgba(L.h, 0.85), 2.6, 0.9);
}

function cloak(c: Ctx): void {
  const C = ramp('#3b4a78');
  const G = ramp('#c9a13c');
  const body: Shape = (cc) => {
    cc.beginPath();
    cc.moveTo(37, 20);
    cc.lineTo(63, 20);
    cc.quadraticCurveTo(74, 26, 78, 44);
    cc.quadraticCurveTo(84, 66, 82, 80);
    cc.quadraticCurveTo(66, 74, 50, 80);
    cc.quadraticCurveTo(34, 74, 18, 80);
    cc.quadraticCurveTo(16, 66, 22, 44);
    cc.quadraticCurveTo(26, 26, 37, 20);
    cc.closePath();
  };
  mass(c, body, C, { dark: [72, 64, 22, 30, 0], lite: [28, 42, 16, 24, 0], ow: 2.6 });
  // folds
  inShape(c, body, () => {
    c.save();
    c.globalAlpha = 0.85;
    for (const [x0, x1] of [[38, 30], [50, 50], [62, 70]] as [number, number][]) {
      stroke(c, quad(x0, 30, (x0 + x1) / 2 + (x1 - x0) * 0.2, 56, x1, 80), rgba(C.d, 0.9), 3.4);
      stroke(c, quad(x0 - 4, 32, (x0 + x1) / 2, 56, x1 - 4, 78), rgba(C.l, 0.4), 2);
    }
    // wine-red lining flashing at the hem
    fill(c, poly([18, 80], [36, 76], [33, 84], [17, 86]), '#8c2f2f');
    fill(c, poly([70, 78], [82, 80], [83, 85], [70, 84]), rgba('#8c2f2f', 0.8));
    c.restore();
  });
  // shoulder clasp
  const chain = (a: Pt, b: Pt): void => {
    line(c, [a, b], '#8a6f2a', 3);
    line(c, [a, b], '#e8cd7a', 1.6);
  };
  chain([46, 24], [33, 28]);
  chain([54, 24], [67, 28]);
  fillStroke(c, circle(50, 24, 6.5), G.m, G.o, 2.2);
  fill(c, ell(47.8, 21.8, 2.6, 2, -0.6), rgba(G.h, 0.9));
  glintEdge(c, [[27, 34], [24, 52], [26, 68]], rgba(C.h, 0.75), 2.6, 0.85);
}

function shield(c: Ctx): void {
  const G = ramp('#c9a13c');
  const B = ramp('#2f4e9c');
  const kite: Shape = (cc) => {
    cc.beginPath();
    cc.moveTo(50, 12);
    cc.lineTo(81, 21);
    cc.quadraticCurveTo(85, 22.5, 84, 27);
    cc.lineTo(79, 54);
    cc.quadraticCurveTo(72, 76, 50, 89);
    cc.quadraticCurveTo(28, 76, 21, 54);
    cc.lineTo(16, 27);
    cc.quadraticCurveTo(15, 22.5, 19, 21);
    cc.closePath();
  };
  mass(c, kite, G, { dark: [72, 68, 26, 28, 0], lite: [30, 26, 22, 18, 0], ow: 2.6 });
  const field = scaled(kite, 0.8, 50, 49);
  mass(c, field, B, { dark: [66, 64, 22, 26, 0], lite: [34, 32, 18, 18, 0], ow: 2.2 });
  // ridge + rivets
  inShape(c, field, () => {
    fill(c, rr(47.5, 18, 5, 62, 2.5), rgba(G.m, 0.35));
    line(c, [[48, 20], [48, 78]], rgba(G.l, 0.4), 1.8);
  });
  for (const [x, y] of [[30, 26], [70, 26], [27, 50], [73, 50]] as Pt[]) {
    fill(c, circle(x, y, 2.3), G.l);
    stroke(c, circle(x, y, 2.3), G.o, 1.5);
  }
  // Stormwind lion sigil (bold, readable at 36 px)
  const sig = ramp('#e8c86a');
  fill(c, circle(50, 45, 13.5), rgba(sig.m, 0.95));
  stroke(c, circle(50, 45, 13.5), rgba(B.o, 0.85), 2.2);
  inShape(c, circle(50, 45, 13.5), () => {
    fill(c, ell(56, 51, 9, 8, 0), rgba(B.d, 0.55));
    // mane
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.42;
      fill(c, ell(50 + Math.cos(a) * 9, 44 + Math.sin(a) * 9, 2.8, 2.8, 0), rgba(sig.h, 0.85));
    }
    // head + muzzle
    fill(c, circle(50, 42.5, 5.6), sig.h);
    fill(c, ell(50, 46.5, 3.2, 2.6, 0), sig.m);
    fill(c, circle(47.8, 41.4, 1.2), B.o);
    fill(c, circle(52.2, 41.4, 1.2), B.o);
    fill(c, poly([50, 44], [48.4, 46], [51.6, 46]), B.d);
    // body / tail
    fill(c, poly([47, 48], [53, 48], [56, 56], [44, 56]), rgba(sig.m, 0.9));
    stroke(c, quad(55, 52, 61, 50, 59, 44), sig.l, 2.2);
  });
  glintEdge(c, [[21, 26], [38, 18], [56, 17]], rgba(G.h, 0.85), 2.8, 0.9);
}

// ------------------------------------------------------------------ weapons

const STEEL = ramp('#98a4b2');
const STEEL_DARK = '#4a5563';

function sword(c: Ctx): void {
  const G = ramp('#c9a13c');
  const L = ramp('#5a3f26');
  rotated(c, 50, 50, -0.62, () => {
    const blade = poly([0, -47], [6, -32], [6, 12], [-6, 12], [-6, -32]);
    fill(c, blade, STEEL.m);
    inShape(c, blade, () => {
      fill(c, poly([0, -47], [6.5, -32], [7, 12], [0, 12]), rgba(STEEL_DARK, 0.85));
      fill(c, poly([0, -44], [-5.5, -31], [-6, 12], [-1.5, 12]), rgba(STEEL.l, 0.6));
      line(c, [[0, -40], [0, 10]], rgba(STEEL_DARK, 0.7), 2.4);
    });
    stroke(c, blade, STEEL.o, 2.2);
    // crossguard
    const guard = poly([-18, 12], [18, 12], [21, 19], [-21, 19]);
    mass(c, guard, G, { dark: [12, 19, 12, 5, 0], lite: [-14, 12, 10, 4, 0], ow: 2.2 });
    fill(c, rr(-5.5, 9.5, 11, 11, 3), G.l);
    stroke(c, rr(-5.5, 9.5, 11, 11, 3), G.o, 2);
    // grip
    const grip = rr(-4.5, 20, 9, 22, 4);
    mass(c, grip, L, { dark: [1, 34, 6, 10, 0], lite: [-4, 24, 5, 9, 0], ow: 2 });
    dash(c, [[-4.5, 25], [4.5, 24]], rgba(L.l, 0.8), 2, [2.6, 2.4]);
    dash(c, [[-4.5, 32], [4.5, 31]], rgba(L.l, 0.7), 2, [2.6, 2.4]);
    dash(c, [[-4.5, 38.5], [4.5, 37.5]], rgba(L.l, 0.6), 2, [2.6, 2.4]);
    // pommel
    fillStroke(c, ell(0, 45, 7, 6, 0), G.m, G.o, 2.2);
    fill(c, ell(-2.4, 42.6, 2.6, 2, -0.6), rgba(G.h, 0.9));
    // glint
    c.save();
    c.globalAlpha = 0.95;
    line(c, [[-5, -30], [-3, -38], [0, -44]], '#ffffff', 2.4);
    c.restore();
    sparkle(c, -3.5, -25, 4.6, rgba('#ffffff', 0.9));
  });
}

function dagger(c: Ctx): void {
  const G = ramp('#b6b9c2');
  const L = ramp('#4a3421');
  rotated(c, 50, 50, -0.5, () => {
    c.scale(1.3, 1.3);
    const blade = poly([0, -32], [5.6, -20], [5.6, 8], [-5.6, 8], [-5.6, -20]);
    fill(c, blade, STEEL.m);
    inShape(c, blade, () => {
      fill(c, poly([0, -32], [6, -20], [6, 8], [0, 8]), rgba(STEEL_DARK, 0.85));
      fill(c, poly([0, -29], [-5, -19], [-5.4, 8], [-1, 8]), rgba(STEEL.l, 0.6));
      line(c, [[0, -26], [0, 6]], rgba(STEEL_DARK, 0.65), 2.2);
    });
    stroke(c, blade, STEEL.o, 2);
    const guard = poly([-13, 8], [13, 8], [15, 14], [-15, 14]);
    mass(c, guard, ramp('#8d7550'), { dark: [9, 13, 9, 4, 0], lite: [-9, 8, 8, 3.4, 0], ow: 2 });
    const grip = rr(-4, 14, 8, 19, 3.6);
    mass(c, grip, L, { dark: [1, 27, 5, 8, 0], lite: [-3.4, 18, 4, 7, 0], ow: 2 });
    dash(c, [[-4, 19], [4, 18]], rgba(L.l, 0.8), 1.8, [2.2, 2.2]);
    dash(c, [[-4, 25], [4, 24]], rgba(L.l, 0.65), 1.8, [2.2, 2.2]);
    fillStroke(c, circle(0, 35, 5.4), G.m, G.o, 2);
    fill(c, ell(-1.8, 33, 2, 1.5, -0.6), rgba(G.h, 0.9));
    c.save();
    c.globalAlpha = 0.95;
    line(c, [[-4.6, -18], [-2.4, -25], [0, -30]], '#ffffff', 2.2);
    c.restore();
    sparkle(c, -3, -14, 4, rgba('#ffffff', 0.9));
  });
}

/** Small wooden hammer (kobold tool) — wooden mallet head, iron bands. */
function hammer(c: Ctx): void {
  const W = ramp('#9a6c3a');
  const I = ramp('#7e828c');
  rotated(c, 52, 52, -0.55, () => {
    const haft = rr(-4.5, -14, 9, 60, 4);
    mass(c, haft, W, { dark: [2.5, 30, 5, 22, 0], lite: [-4, -6, 4, 18, 0], ow: 2.2 });
    dash(c, [[-1.5, -10], [-1.5, 42]], rgba(W.d, 0.6), 1.8, [7, 5]);
    const grip = rr(-6, 24, 12, 18, 4);
    mass(c, grip, ramp('#5a4128'), { dark: [2, 36, 6, 7, 0], lite: [-5, 27, 5, 6, 0], ow: 2 });
    dash(c, [[-6, 30], [6, 29]], rgba('#a58a63', 0.7), 2, [2.6, 2.6]);
    dash(c, [[-6, 36], [6, 35]], rgba('#a58a63', 0.6), 2, [2.6, 2.6]);
    const head = rr(-21, -30, 42, 19, 5);
    mass(c, head, W, { dark: [10, -14, 16, 9, 0], lite: [-14, -28, 13, 6, 0], ow: 2.4 });
    for (const x of [-21, 15]) {
      fill(c, rr(x, -30, 6, 19, 2), I.m);
      stroke(c, rr(x, -30, 6, 19, 2), I.o, 2);
      fill(c, rr(x, -29.5, 6, 4, 1.5), rgba(I.l, 0.7));
    }
    fill(c, rr(-9, -14, 18, 7, 2), I.m);
    stroke(c, rr(-9, -14, 18, 7, 2), I.o, 2);
    glintEdge(c, [[-18, -28], [-4, -29.5], [10, -28]], rgba(W.h, 0.9), 2.6, 0.9);
  });
}

/** Two-handed warhammer — blocky steel head with studs. */
function hammer2h(c: Ctx): void {
  const W = ramp('#7d5a34');
  const G = ramp('#c9a13c');
  rotated(c, 50, 52, -0.5, () => {
    const haft = rr(-5, -18, 10, 64, 4.5);
    mass(c, haft, W, { dark: [3, 26, 6, 24, 0], lite: [-4.5, -8, 4.5, 20, 0], ow: 2.2 });
    const grip = rr(-6.5, 26, 13, 18, 4);
    mass(c, grip, ramp('#4d3822'), { dark: [2, 38, 6, 7, 0], lite: [-5, 29, 5, 6, 0], ow: 2 });
    dash(c, [[-6.5, 32], [6.5, 31]], rgba('#a58a63', 0.7), 2, [2.6, 2.6]);
    fillStroke(c, circle(0, 47, 6.5), ramp('#8d9299').m, STEEL.o, 2.2);
    fill(c, ell(-2.2, 44.8, 2.4, 1.8, -0.6), rgba(STEEL.l, 0.9));
    // head: octagonal steel block
    const head = poly([-23, -44], [23, -44], [28, -34], [28, -20], [23, -10], [-23, -10], [-28, -20], [-28, -34]);
    mass(c, head, STEEL, { dark: [16, -14, 18, 14, 0], lite: [-18, -40, 15, 9, 0], ow: 2.6 });
    inShape(c, head, () => {
      fill(c, poly([-28, -27], [28, -27], [28, -10], [-28, -10]), rgba(STEEL_DARK, 0.55));
      fill(c, rr(-28, -44, 56, 6, 2), rgba(STEEL.l, 0.5));
    });
    for (const [x, y] of [[-18, -38], [18, -38], [-22, -20], [22, -20], [-18, -14], [18, -14]] as Pt[]) {
      fill(c, circle(x, y, 2.6), G.l);
      stroke(c, circle(x, y, 2.6), G.o, 1.6);
    }
    fill(c, rr(-11, -14, 22, 9, 3), ramp('#8d9299').m);
    stroke(c, rr(-11, -14, 22, 9, 3), STEEL.o, 2.2);
    fill(c, rr(-11, -13.6, 22, 3.4, 1.7), rgba(STEEL.l, 0.6));
    glintEdge(c, [[-21, -42], [-6, -44], [12, -42]], rgba(STEEL.h, 0.9), 2.8, 0.9);
    sparkle(c, -14, -32, 4.4, rgba('#ffffff', 0.85));
  });
}

/** Quarterstaff — shaft, leather hand-wrap, iron ferrules. */
function staff(c: Ctx): void {
  const W = ramp('#8a6238');
  const L = ramp('#4f3a22');
  const I = ramp('#7e828c');
  rotated(c, 50, 50, -0.68, () => {
    const shaft = rr(-4.5, -48, 9, 96, 4.5);
    mass(c, shaft, W, { dark: [3, 20, 5, 40, 0], lite: [-4, -22, 4, 34, 0], ow: 2.2 });
    dash(c, [[-1.2, -44], [-1.2, 44]], rgba(W.d, 0.55), 1.6, [9, 7]);
    dash(c, [[2.4, -42], [2.4, 42]], rgba(W.l, 0.35), 1.6, [11, 8]);
    // hand wrap
    const wrap = rr(-6.5, -12, 13, 26, 4);
    mass(c, wrap, L, { dark: [2, 6, 6, 11, 0], lite: [-5, -9, 5, 9, 0], ow: 2 });
    for (const y of [-7, 0, 7]) dash(c, [[-6.5, y], [6.5, y - 1.6]], rgba('#a58a63', 0.75), 2.2, [2.6, 2.4]);
    // ferrules
    for (const y of [-46, 40]) {
      fill(c, rr(-6, y, 12, 9, 3), I.m);
      stroke(c, rr(-6, y, 12, 9, 3), I.o, 2);
      fill(c, rr(-6, y + 0.6, 12, 3, 1.5), rgba(I.l, 0.65));
      fill(c, circle(0, y + 6.4, 1.5), rgba(I.h, 0.8));
    }
    glintEdge(c, [[-4.5, -40], [-4.5, -18]], rgba(W.h, 0.85), 2.4, 0.9);
    glintEdge(c, [[-4.5, 16], [-4.5, 34]], rgba(W.h, 0.6), 2.2, 0.7);
  });
}

// ------------------------------------------------------------------ money, consumables & spells

/** Struck-coin face: disc + recessed field + sunburst stamp (shared by coin and loot). */
function coinFace(c: Ctx, x: number, y: number, r: number, G: Ramp, stamp = true): void {
  const face = circle(x, y, r);
  mass(c, face, G, {
    dark: [x + r * 0.5, y + r * 0.46, r * 0.62, r * 0.56, 0],
    lite: [x - r * 0.5, y - r * 0.52, r * 0.56, r * 0.5, -0.35],
    ow: 2.4,
  });
  const inner = scaled(face, 0.74, x, y);
  fill(c, inner, sh(G.m, -0.16));
  inShape(c, inner, () => {
    fill(c, ell(x - r * 0.34, y - r * 0.42, r * 0.5, r * 0.4, -0.5), rgba(G.l, 0.5));
    fill(c, ell(x + r * 0.4, y + r * 0.44, r * 0.56, r * 0.46, -0.4), rgba(G.d, 0.8));
  });
  stroke(c, inner, rgba(G.d, 0.85), 2);
  if (!stamp) return;
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI * 2;
    fill(
      c,
      poly(
        [x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6],
        [x + Math.cos(a + 0.18) * r * 0.22, y + Math.sin(a + 0.18) * r * 0.22],
        [x + Math.cos(a - 0.18) * r * 0.22, y + Math.sin(a - 0.18) * r * 0.22],
      ),
      rgba(G.h, 0.88),
    );
  }
  fill(c, circle(x, y, r * 0.22), G.l);
}

function coin(c: Ctx): void {
  const G = ramp('#d9a531');
  // two coins bedded behind the hero coin, so the mass reads "money", not "medallion"
  for (const [x, y, r] of [[68, 31, 15], [32, 29, 12.5]] as [number, number, number][]) coinFace(c, x, y, r, G, false);
  coinFace(c, 50, 61, 28, G, true);
  glintEdge(c, [[30, 47], [38, 40], [47, 36]], rgba(G.h, 0.95), 2.8, 0.9);
  sparkle(c, 33, 44, 5.4, rgba('#fff6d0', 0.85));
}

function potion(c: Ctx): void {
  const Glass = ramp('#cfe3e8');
  const Red = ramp('#c1202f');
  const Cork = ramp('#8a5a2b');
  const belly: Shape = (cc) => {
    cc.beginPath();
    cc.moveTo(43, 30);
    cc.bezierCurveTo(17, 44, 20, 78, 40, 87);
    cc.lineTo(60, 87);
    cc.bezierCurveTo(80, 78, 83, 44, 57, 30);
    cc.closePath();
  };
  const flask = union(rr(42.5, 15, 15, 19, 3), belly);
  fill(c, flask, rgba(Glass.m, 0.4));
  // the brew, pooled and clipped inside the glass
  inShape(c, flask, () => {
    fill(c, poly([12, 47], [88, 47], [88, 92], [12, 92]), Red.m);
    fill(c, ell(68, 74, 17, 15, 0), rgba(Red.d, 0.85));
    fill(c, ell(33, 58, 11, 10, 0), rgba(Red.l, 0.45));
    fill(c, ell(50, 47, 26, 5.5, 0), Red.l);
    stroke(c, ell(50, 47, 26, 5.5, 0), rgba(Red.d, 0.75), 2);
    for (const [x, y, r] of [[39, 66, 3.6], [53, 75, 2.8], [60, 58, 2.2]] as [number, number, number][]) {
      fill(c, circle(x, y, r), rgba('#ffd9d0', 0.5));
      stroke(c, circle(x, y, r), rgba(Red.d, 0.55), 1.4);
    }
  });
  // glass body: one hard highlight up-left, one cool bounce down-right
  inShape(c, flask, () => {
    fill(c, limb(26, 52, 30, 74, 7), rgba(Glass.h, 0.42));
    fill(c, limb(72, 58, 68, 76, 5), rgba(Glass.d, 0.38));
    fill(c, limb(45, 17, 45, 30, 3.4), rgba(Glass.l, 0.45));
  });
  stroke(c, flask, rgba(Glass.o, 0.92), 2.6);
  mass(c, rr(41, 5, 18, 13, 3.5), Cork, { dark: [56, 15, 9, 6, 0], lite: [45, 8, 7, 4.4, -0.3], ow: 2.2 });
  dash(c, [[42, 18.5], [58, 17.5]], rgba('#dcc79c', 0.7), 2, [3, 2.6]);
  glintEdge(c, [[24, 54], [23, 68], [28, 79]], rgba(Glass.h, 0.8), 2.6, 0.9);
  sparkle(c, 30, 50, 4.6, rgba('#ffffff', 0.8));
}

function scroll(c: Ctx): void {
  const P = ramp('#e0cfa2');
  const W = ramp('#8a5a2b');
  const R = ramp('#a8302c');
  const paper = poly([28, 26], [72, 23], [74, 77], [30, 80]);
  mass(c, paper, P, { dark: [66, 68, 22, 26, 0], lite: [34, 34, 18, 20, 0], ow: 2.4 });
  inShape(c, paper, () => {
    fill(c, poly([28, 26], [72, 23], [72, 30], [28, 33]), rgba(P.l, 0.5));
    fill(c, poly([30, 80], [74, 77], [74, 70], [30, 73]), rgba(P.d, 0.45));
    c.save();
    c.globalAlpha = 0.8;
    for (let i = 0; i < 5; i++) {
      const y = 37 + i * 8.2;
      dash(c, [[35, y], [66, y - 1.4]], rgba('#5b4a2c', 0.9), 2.6, [6, 4]);
    }
    c.restore();
  });
  stroke(c, paper, rgba(P.o, 0.85), 2.2);
  // rolled ends with turned-down dowels
  for (const y of [21, 81]) {
    const roll = limb(22, y, 78, y - 1.6, 15);
    mass(c, roll, W, { dark: [60, y + 4, 20, 5.5, 0], lite: [38, y - 4.5, 18, 5, 0], ow: 2.4 });
    for (const [x, dy] of [[19, 0.6], [81, -1]] as [number, number][]) {
      fill(c, circle(x, y + dy, 6), sh(W.m, -0.28));
      stroke(c, circle(x, y + dy, 6), W.o, 2);
      fill(c, circle(x, y + dy, 2.4), W.d);
      fill(c, ell(x - 1.8, y + dy - 2, 2, 1.5, -0.5), rgba(W.l, 0.6));
    }
    glintEdge(c, [[28, y - 5], [50, y - 6], [70, y - 6.5]], rgba(W.h, 0.8), 2.4, 0.85);
  }
  // wax seal
  const seal = circle(66, 73, 10);
  mass(c, seal, R, { dark: [72, 79, 6, 5, 0], lite: [60, 67, 5.5, 4.6, -0.4], ow: 2.2 });
  stroke(c, arc(66, 73, 6, 0, Math.PI * 2), rgba(R.d, 0.8), 2);
  fill(c, circle(66, 73, 3.2), rgba(R.h, 0.7));
}

/**
 * One upright blade drawn inside a rotated frame (local origin = the icon centre).
 * Shared by the crossed-blade ability icons so steel shading stays consistent.
 */
function bladeIcon(c: Ctx, rot: number, tipY: number, w: number, guardY: number, gripH: number): void {
  const G = ramp('#c9a13c');
  rotated(c, 50, 50, rot, () => {
    const blade = poly([0, tipY], [w, tipY + 13], [w, guardY], [-w, guardY], [-w, tipY + 13]);
    fill(c, blade, STEEL.m);
    inShape(c, blade, () => {
      fill(c, poly([0, tipY], [w + 0.8, tipY + 13], [w + 0.8, guardY], [0, guardY]), rgba(STEEL_DARK, 0.85));
      fill(c, poly([0, tipY + 5], [-w + 1.2, tipY + 15], [-w + 1.2, guardY], [-1.8, guardY]), rgba(STEEL.l, 0.6));
      line(c, [[0, tipY + 7], [0, guardY - 3]], rgba(STEEL_DARK, 0.6), 2.2);
    });
    stroke(c, blade, STEEL.o, 2.2);
    const guard = poly([-12.5, guardY], [12.5, guardY], [14, guardY + 7], [-14, guardY + 7]);
    mass(c, guard, G, { dark: [9, guardY + 5, 10, 4, 0], lite: [-9, guardY - 2, 9, 3.6, 0], ow: 2 });
    const top = guardY + 7;
    mass(c, rr(-3.8, top, 7.6, gripH, 3.6), ramp('#4a3421'), {
      dark: [1.5, top + gripH * 0.62, 5, gripH * 0.4, 0],
      lite: [-3, top + gripH * 0.3, 4, gripH * 0.28, 0],
      ow: 2,
    });
    dash(c, [[-3.8, top + 6], [3.8, top + 5]], rgba('#a58a63', 0.75), 2, [2.4, 2.2]);
    dash(c, [[-3.8, top + 12], [3.8, top + 11]], rgba('#a58a63', 0.6), 2, [2.4, 2.2]);
    fillStroke(c, circle(0, top + gripH + 3.5, 5), G.m, G.o, 2);
    c.save();
    c.globalAlpha = 0.92;
    line(c, [[-w + 1.6, tipY + 20], [-1, tipY + 6]], '#ffffff', 2.2);
    c.restore();
  });
}

/** Auto-Attack: sword crossed over dagger inside a swing arc. */
function autoattack(c: Ctx): void {
  fill(c, ringSeg(50, 55, 47, 39, -2.62, -0.5), rgba('#ffd27a', 0.2));
  fill(c, ringSeg(50, 55, 47, 43, -2.5, -0.72), rgba('#fff2cc', 0.32));
  bladeIcon(c, -0.44, -43, 6.6, 14, 15);
  bladeIcon(c, 0.56, -29, 5.6, 12, 11);
  sparkle(c, 49, 43, 8.5, rgba('#fff3cf', 0.8));
}

/** Heroic Strike: a heavy blade completing a full swing, impact flash at the tip. */
function heroic(c: Ctx): void {
  fill(c, ringSeg(43, 62, 49, 20, -2.4, -0.18), rgba('#ff9a2e', 0.26));
  fill(c, ringSeg(43, 62, 49, 39, -2.3, -0.4), rgba('#ffe4a0', 0.5));
  bladeIcon(c, 0.66, -45, 8.6, 12, 14);
  fill(c, circle(77, 15, 10), rgba('#fff0c0', 0.5));
  sparkle(c, 77, 15, 13, rgba('#fff8e0', 0.92));
  sparkle(c, 63, 12, 6, rgba('#ffd98a', 0.8));
  sparkle(c, 88, 30, 5, rgba('#ffd98a', 0.7));
}

/** Intimidating Shout: helm-headed warrior roaring into three expanding waves. */
function shout(c: Ctx): void {
  const S = ramp('#c98a5e');
  const I = ramp('#8d9299');
  const V = ramp('#7c2f2f');
  const W = ramp('#d8ecff');
  // sound blasts first, so the head overlaps their origin
  for (let i = 1; i <= 3; i++) {
    stroke(
      c,
      arc(41, 55, 7 + i * 11.5, Math.PI - 0.95, Math.PI + 0.95),
      rgba(W.m, 0.2 + 0.17 * (4 - i)),
      5.6 - i * 0.7,
    );
  }
  // shoulders anchor the head so it is a person, not a floating balloon
  const body = poly([22, 95], [30, 76], [45, 69], [68, 69], [81, 78], [88, 95]);
  mass(c, body, V, { dark: [72, 90, 24, 12, 0], lite: [34, 76, 17, 10, 0], ow: 2.4 });
  mass(c, rr(50, 57, 19, 16, 5), S, { dark: [63, 70, 11, 8, 0], lite: [52, 59, 8, 6, 0], ow: 2 });
  // head, three-quarter, tipped back into the shout
  const head = ell(58, 43, 19, 22, 0.09);
  mass(c, head, S, { dark: [67, 50, 14, 17, 0], lite: [48, 33, 12, 12, -0.25], ow: 2.4 });
  inShape(c, head, () => {
    fill(c, ell(47, 55, 13, 9, 0.3), rgba(S.d, 0.4));
  });
  // iron helm
  const cap = poly([38, 39], [41, 23], [55, 15], [71, 17], [78, 29], [77, 41], [69, 33], [55, 29], [43, 31]);
  mass(c, cap, I, { dark: [70, 33, 14, 9, 0], lite: [47, 19, 11, 6, 0], ow: 2.2 });
  stroke(c, poly([38, 39], [43, 31], [55, 29], [69, 33], [77, 41]), rgba(I.d, 0.9), 2.6);
  const plume = poly([62, 16], [71, 5], [79, 11], [74, 21], [81, 26]);
  mass(c, plume, ramp('#a83232'), { dark: [77, 15, 9, 8, 0], lite: [65, 8, 7, 6, 0], ow: 2 });
  // face: glare + wide-open mouth
  fill(c, poly([43, 43], [53, 46.5], [53, 50], [43, 46.5]), '#2a1a14');
  fill(c, poly([61, 46.5], [71, 44], [71, 47.5], [61, 50]), '#2a1a14');
  stroke(c, poly([41, 38], [54, 42]), '#4d3320', 3.2);
  stroke(c, poly([60, 42], [73, 38]), '#4d3320', 3.2);
  const mouth = ell(53, 60, 9, 7, -0.12);
  fill(c, mouth, '#4a1a18');
  stroke(c, mouth, S.o, 2.2);
  fill(c, poly([45.5, 55], [60, 54], [60, 57.5], [45.5, 58.5]), rgba('#fff8ea', 0.85));
  fill(c, ell(53, 63.5, 4.6, 2.6, -0.12), '#8c4a44');
  glintEdge(c, [[42, 33], [52, 23], [66, 19]], rgba(I.h, 0.85), 2.6, 0.9);
}

/** Rend: three claw-deep slashes with a bruise bed and fresh drips. */
function rend(c: Ctx): void {
  const W = ramp('#c0222f');
  const D = ramp('#40121a');
  fill(c, blob(50, 52, 29, 27, 0.15, 2.4, 5), rgba(D.m, 0.42));
  const marks: [number, number, number, number][] = [
    [27, 21, 21, 77],
    [50, 15, 49, 85],
    [73, 23, 76, 75],
  ];
  for (const [x0, y0, x1, y1] of marks) {
    const s = slash(x0, y0, x1, y1, 0.14);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    fill(c, s, D.m);
    fill(c, scaled(s, 0.78, mx, my), W.m);
    fill(c, scaled(s, 0.42, mx, my), W.l);
    c.save();
    c.globalAlpha = 0.85;
    stroke(c, scaled(s, 0.78, mx, my), rgba(W.o, 0.8), 1.8);
    c.restore();
    // fresh drip at the bottom of each cut
    fill(c, blob(x1, y1 + 4, 4.2, 5.4, 0.24, x0 * 0.7, 4), rgba(W.m, 0.9));
  }
  glintEdge(c, [[24, 30], [26, 48], [24, 64]], rgba(W.h, 0.8), 2.2, 0.8);
  sparkle(c, 46, 20, 5, rgba('#ffd9d0', 0.7));
}

/** First Aid: crossed linen plasters over the roll they came off. */
function aid(c: Ctx): void {
  const B = ramp('#eee4cd');
  const T = ramp('#cbb28a');
  const R = ramp('#c02234');
  // the roll of linen behind, loose end trailing: this is cloth, not a road sign
  const roll = ell(65, 67, 20, 18, 0.18);
  mass(c, roll, B, { dark: [73, 77, 13, 12, 0], lite: [56, 57, 12, 10, -0.35], ow: 2.6 });
  inShape(c, roll, () => {
    for (let i = 0; i < 3; i++) stroke(c, arc(65, 67, 14 - i * 4.6, -2.7, 0.9), rgba(B.d, 0.42), 2.2);
  });
  const end = poly([49, 62], [31, 67], [27, 81], [46, 77]);
  mass(c, end, B, { dark: [37, 77, 10, 7, 0], lite: [33, 65, 9, 6, 0], ow: 2.2 });
  // two plaster strips crossed over it
  const strip = (rot: number): Shape => spun(rr(19, 40, 62, 22, 11), 50, 50, rot);
  mass(c, union(strip(-0.6), strip(0.6)), B, {
    dark: [66, 64, 24, 18, 0], lite: [28, 32, 19, 14, -0.3], ow: 2.4, merge: true,
  });
  // gauze pad on each strip, lit along its top edge
  for (const rot of [-0.6, 0.6]) {
    const pad = spun(rr(34, 44.5, 32, 15, 5), 50, 50, rot);
    fill(c, pad, T.m);
    inShape(c, pad, () => {
      fill(c, spun(rr(34, 44.5, 32, 4.5, 2), 50, 50, rot), rgba(T.l, 0.55));
      fill(c, spun(rr(34, 55, 32, 4.5, 2), 50, 50, rot), rgba(T.d, 0.4));
    });
    stroke(c, pad, rgba(T.o, 0.5), 1.8);
  }
  c.save();
  c.globalAlpha = 0.45;
  for (const rot of [-0.6, 0.6]) {
    for (const dx of [-10, 0, 10]) fill(c, circle(50 + Math.cos(rot) * dx, 50 + Math.sin(rot) * dx, 1.6), rgba(T.o, 0.9));
  }
  c.restore();
  // red cross, small: an emblem stitched where the strips cross, not a sign
  const cross = union(rr(46.5, 38, 7, 24, 2), rr(38, 46.5, 24, 7, 2));
  mass(c, cross, R, { dark: [56, 57, 10, 9, 0], lite: [43, 41, 9, 8, -0.3], ow: 2, merge: true });
  glintEdge(c, [[24, 39], [38, 33], [52, 31]], rgba(B.h, 0.85), 2.6, 0.9);
}

/** Loot: an open leather pouch with coin and a gem spilling out of the neck. */
function loot(c: Ctx): void {
  const L = ramp('#8a5a2b');
  const G = ramp('#d9a531');
  const bag = union(
    blob(50, 63, 27, 24, 0.08, 1.3, 4),
    poly([34, 33], [66, 33], [63, 50], [37, 50]),
  );
  mass(c, bag, L, { dark: [66, 74, 22, 20, 0], lite: [34, 48, 17, 15, 0], ow: 2.6, merge: true });
  inShape(c, bag, () => {
    fill(c, ell(70, 76, 18, 16, 0), rgba(L.d, 0.6));
    stroke(c, quad(34, 60, 50, 68, 66, 60), rgba(L.o, 0.5), 2.4);
    dash(c, [[33, 55], [40, 76], [62, 79], [70, 62]], rgba(L.l, 0.45), 2, [3.4, 3.2]);
  });
  // coins spilling out of the neck
  coinFace(c, 40, 29, 9.5, G, false);
  coinFace(c, 58, 24, 8.5, G, false);
  // the gem that makes it worth looting
  const gem = poly([68, 27], [78, 33], [73, 44], [62, 40], [61, 31]);
  mass(c, gem, ramp('#2f9e5f'), { dark: [74, 40, 8, 7, 0], lite: [64, 30, 7, 6, -0.3], ow: 2.2 });
  inShape(c, gem, () => {
    fill(c, poly([68, 27], [78, 33], [70, 34]), rgba('#a8f0c4', 0.6));
    fill(c, poly([70, 34], [78, 33], [73, 44]), rgba('#14502c', 0.7));
  });
  // the drawstring still around the neck
  dash(c, [[34, 38], [66, 36]], rgba('#dcc79c', 0.8), 2.6, [4, 3]);
  fillStroke(c, circle(33, 40, 4.4), L.m, L.o, 2);
  glintEdge(c, [[28, 56], [32, 46], [40, 39]], rgba(L.h, 0.8), 2.6, 0.9);
  sparkle(c, 70, 30, 5.4, rgba('#e8ffe8', 0.8));
}

/** Charge: a warrior mid-stride, drawn as one merged silhouette so it survives 36 px. */
function charge(c: Ctx): void {
  const A = ramp('#b4552a');
  const I = ramp('#8d9299');
  const G = ramp('#e0b23c');
  const D = ramp('#c8b189');
  // four tapered speed streaks behind the runner, fat end trailing
  c.save();
  c.globalAlpha = 0.55;
  for (const [y, len, w] of [[23, 44, 7], [39, 58, 10], [57, 50, 8], [74, 32, 6]] as [number, number, number][]) {
    fill(c, poly([100, y - w / 2], [100 - len, y], [100, y + w / 2]), rgba('#ffdca0', 0.85));
  }
  c.restore();
  // dust kicked up off the trailing foot
  fill(c, blob(80, 82, 15, 11, 0.24, 3.1, 5), rgba(D.m, 0.55));
  fill(c, blob(64, 90, 11, 7, 0.26, 1.7, 4), rgba(D.m, 0.35));
  // one mass: tucked helm, 40° lean, driving arms and legs
  const figure = union(
    ell(42, 24, 11.5, 10.5, -0.22),
    poly([29, 36], [52, 30], [61, 49], [53, 67], [34, 64], [26, 49]),
    limb(33, 47, 14, 52, 12),
    limb(49, 43, 71, 33, 11),
    limb(41, 62, 26, 79, 13),
    limb(26, 79, 36, 94, 11),
    limb(53, 63, 71, 71, 12),
    limb(71, 71, 64, 88, 10),
  );
  mass(c, figure, A, { dark: [58, 68, 26, 28, 0], lite: [30, 32, 21, 21, -0.3], ow: 2.6, merge: true });
  inShape(c, figure, () => {
    fill(c, ell(68, 68, 24, 26, 0), rgba(A.d, 0.55));
    c.save();
    c.globalAlpha = 0.8;
    fill(c, poly([31, 41], [46, 34], [54, 52], [40, 61]), rgba(G.m, 0.7)); // tabard flash
    c.restore();
  });
  // iron helm over the head mass
  const helm = ell(42, 24, 11.5, 10.5, -0.22);
  fill(c, helm, I.m);
  inShape(c, helm, () => {
    fill(c, ell(47, 29, 9, 8, 0), rgba(I.d, 0.85));
    fill(c, ell(37, 18, 8, 6, -0.3), rgba(I.l, 0.6));
    fill(c, poly([29, 26], [41, 22], [42, 28], [30, 31]), '#22262b'); // eye slit
  });
  stroke(c, helm, I.o, 2.2);
  // the shoulder that does the hitting
  const pauldron = ell(30, 47, 12, 9.5, -0.24);
  mass(c, pauldron, I, { dark: [35, 53, 9, 6.5, 0], lite: [24, 41, 8, 5, -0.3], ow: 2.2 });
  fillStroke(c, circle(28, 46, 4), G.m, G.o, 2);
  fill(c, ell(26.6, 44.6, 1.6, 1.2, -0.5), rgba(G.h, 0.9));
  // plume streaming back from the charge
  const plume = poly([48, 15], [70, 7], [76, 15], [54, 24]);
  mass(c, plume, G, { dark: [61, 21, 12, 6, 0], lite: [49, 12, 10, 5, -0.2], ow: 2 });
  // leading fist and the impact it lands
  fillStroke(c, circle(12, 52, 7.5), A.l, A.o, 2.4);
  sparkle(c, 5, 50, 9, rgba('#fff8e0', 0.9));
  sparkle(c, 12, 62, 4.6, rgba('#ffd98a', 0.75));
  glintEdge(c, [[25, 44], [27, 58], [33, 74]], rgba(A.h, 0.85), 2.6, 0.9);
}

// ------------------------------------------------------------------ registry

const PAINTERS: Record<string, (c: Ctx) => void> = {
  meat,
  bandana,
  head,
  pelt,
  crate,
  barrel,
  generic,
  belt,
  boots,
  gloves,
  bracer,
  pants,
  tunic,
  cloak,
  shield,
  sword,
  dagger,
  staff,
  hammer,
  hammer2h,
  coin,
  potion,
  scroll,
  autoattack,
  heroic,
  shout,
  rend,
  aid,
  loot,
  charge,
};

/** Every icon key this module can paint. */
export const ICON_KEYS: readonly string[] = Object.keys(PAINTERS);

export function paintObject(c: Ctx, key: string): void {
  const fn = PAINTERS[key] ?? generic;
  fn(c);
}

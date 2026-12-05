// visibility_2c.cjs — how much of the FRAMEBUFFER did each rung actually change?
// The Director's test for a shippable removal is "if the removed geometry was visible I will call
// it out". Pixels, not opinions: diffs each rung's screenshot against the baseline screenshot at
// the same pose and reports the changed-pixel fraction, where in the frame it changed, and the
// mean colour delta. A removal that changes 40 % of the frame is not "geometry the player cannot
// see", whatever the frustum census said.
//   node visibility_2c.cjs <baseline.png> <after.png> [...]
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PNG = (f) => {
  // decode via ImageMagick to raw RGBA (no image deps in this repo)
  const buf = execFileSync('convert', [f, '-depth', '8', 'rgba:-'], { maxBuffer: 1 << 28 });
  const meta = execFileSync('identify', ['-format', '%w %h', f], { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
  return { w: meta[0], h: meta[1], data: buf };
};
const px = (im, x, y) => { const i = (y * im.w + x) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2]]; };

const args = process.argv.slice(2);
let minX = -1, maxX = -1, minY = -1, maxY = -1;
const base = PNG(args[0]);
console.log(`baseline ${args[0]} ${base.w}x${base.h}`);
console.log('| after | changed px (>8/255 on any channel) | mean delta | where it changed (row bands) | verdict |');
console.log('|---|---|---|---|---|');
for (const f of args.slice(1)) {
  const im = PNG(f);
  if (im.w !== base.w || im.h !== base.h) { console.log(`| ${f} | SIZE MISMATCH | | | |`); continue; }
  let changed = 0, sum = 0; const band = [0, 0, 0, 0]; const bandPx = [0, 0, 0, 0];
  minX = im.w; maxX = -1; minY = im.h; maxY = -1;
  for (let y = 0; y < im.h; y++) {
    const b = Math.min(3, Math.floor((y / im.h) * 4));
    for (let x = 0; x < im.w; x++) {
      const a = px(base, x, y), c = px(im, x, y);
      const d = Math.max(Math.abs(a[0] - c[0]), Math.abs(a[1] - c[1]), Math.abs(a[2] - c[2]));
      sum += d; bandPx[b]++;
      if (d > 8) { changed++; band[b]++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
  }
  const pct = (changed / (im.w * im.h) * 100);
  const bands = band.map((v, i) => (v / bandPx[i] * 100).toFixed(0) + '%').join(' / ');
  const verdict = pct < 0.5 ? 'invisible at this pose — a free removal' : pct < 5 ? 'marginal — visible in parts' : 'clearly visible — NOT a free removal';
  console.log(`| ${path.basename(f)} | ${pct.toFixed(2)}% | ${(sum / (im.w * im.h)).toFixed(2)} | top→bottom quarters ${bands} | ${verdict} |`);
}
console.log(`\nbbox of change for the last file: x ${minX}..${maxX} of ${base.w}, y ${minY}..${maxY} of ${base.h}`);

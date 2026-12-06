// Insert `undefined, ` before the LAST top-level argument of every 2-argument waitForFunction call
// whose 2nd argument is an options object -- i.e. playwright arg-slot misuse. Works across line breaks,
// refuses to touch calls that already pass an explicit arg, and prints what it changed.
const fs = require('fs');
const dir = '/tmp/opencode/wt-sweep/playtests/round3/combat-feel-abilities/';
const files = ['driver.cjs', 'driver_gm_seam.cjs', 'driver_light_census.cjs',
  'driver_light_two_bursts.cjs', 'driver_variety.cjs'];
let changed = 0;
for (const f of files) {
  const p = dir + f;
  let s = fs.readFileSync(p, 'utf8');
  let i = 0, offset = 0;
  while ((i = s.indexOf('waitForFunction(', i)) !== -1) {
    let d = 1, j = i + 16; const starts = [j]; const args = []; let cur = '';
    while (j < s.length && d > 0) {
      const c = s[j];
      if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) { d--; if (!d) break; }
      if (c === ',' && d === 1) { args.push({ text: cur, start: starts[starts.length - 1] }); cur = ''; starts.push(j + 1); }
      else cur += c;
      j++;
    }
    args.push({ text: cur, start: starts[starts.length - 1] });
    if (args.length === 2 && args[1].text.trim().startsWith('{')) {
      // position of the '{' inside the 2nd argument
      const pos = args[1].start + args[1].text.indexOf('{');
      const line = s.slice(0, i).split('\n').length;
      s = s.slice(0, pos) + 'undefined, ' + s.slice(pos);
      changed++;
      console.log(`fixed ${f}:${line}  -> ${s.slice(i, i + 96).replace(/\s+/g, ' ')}`);
      i = pos + 11;
      continue;
    }
    i = j + 1;
  }
  fs.writeFileSync(p, s);
}
console.log('calls rewritten:', changed);
if (changed !== 5) { console.log('EXPECTED 5 -- aborting is the caller\'s job'); process.exit(1); }

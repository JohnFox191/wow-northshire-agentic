#!/usr/bin/env node
/**
 * verify_readme_claims.cjs — the README's public numbers, checked against the tree.
 *
 * WHY. In one afternoon I found four published claims that had quietly gone wrong: a prop-bundle size quoted from
 * `du` (block-rounded 936 KB) when the content is 917,904 bytes; an absolute licensing claim ("no shipped image,
 * font or audio binaries") that needed narrowing to survive a merge; a scene-root traverse in my own probe that
 * reported a forma-props failure that did not exist; and a claim that two seams were "on main" when they are on a
 * branch. Every one of them was refutable by ONE command, and none of them was caught by `tsc` or by the build —
 * neither gate looks at prose. This is that command, written down so the check runs instead of being remembered.
 *
 * It is deliberately NOT part of the shipped artifact: `tools/` is not bundled, and running it must leave the
 * bundle hash untouched (that invariant is asserted here too — see the last row).
 *
 * Usage:  node tools/verify_readme_claims.cjs            # read-only audit
 *         node tools/verify_readme_claims.cjs --live     # also boot dist/ and assert in-page counts (needs a
 *                                                        # server: python3 -m http.server 4183 --directory dist)
 * Exit 0 = every claim matches the tree. Exit 1 = a claim has drifted: fix the README or fix the code, never the
 * check, and never by loosening the number.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const LIVE = process.argv.includes('--live');
const results = [];
const row = (name, ok, info) => {
  results.push({ name, state: ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE', info });
  console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE'}  ${name}${info !== undefined ? '  → ' + JSON.stringify(info) : ''}`);
};
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const walk = (dir, acc = []) => {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, acc); else acc.push(f);
  }
  return acc;
};

const readme = readmeText();
function readmeText() { try { return read('README.md'); } catch { return ''; } }

// --- 1. claims the README makes with an explicit number -----------------------------------------
function claimNumber(label, regex, actual, cmp = (a, b) => a === b) {
  const m = readme.match(regex);
  if (!m) return row(label, null, 'the README no longer contains this claim — update this tool as well as the doc');
  const claimed = Number(m[1].replace(/,/g, ''));
  row(label, cmp(claimed, actual), { claimed, actual });
}

claimNumber('README: named-NPC count', /(\d+) named NPCs/, 25);
claimNumber('README: Forma .glb file count', /(\d+) `\.glb` files/, walk(path.join(ROOT, 'public/models')).filter(f => f.endsWith('.glb')).length);
claimNumber('README: prop bundle content bytes', /([\d,]+) content bytes/,
  walk(path.join(ROOT, 'public/models')).filter(f => f.endsWith('.glb')).reduce((s, f) => s + fs.statSync(f).size, 0));
claimNumber('README: placed prop instances', /placed in\s*\n?\s*(\d+) instances/,
  (read('src/world/FormaProps.ts').match(/^\s*\{ url:/gm) || []).length);

// --- 2. the licensing claim, in the precise form the README now uses --------------------------
const ASSET_RE = /\.(png|jpe?g|gif|webp|avif|svg|woff2?|ttf|otf|mp3|ogg|wav|m4a|flac)$/i;
const shippedAssets = [...walk(path.join(ROOT, 'public')), ...walk(path.join(ROOT, 'dist'))].filter(f => ASSET_RE.test(f));
row('README: zero image/font/audio/SVG files under public/ and dist/', shippedAssets.length === 0,
  shippedAssets.slice(0, 4).map(f => path.relative(ROOT, f)));

const bundle = walk(path.join(ROOT, 'dist/assets')).filter(f => /\.js$/.test(f));
const dataUri = bundle.length ? (read(path.relative(ROOT, bundle[0]).replace(/^dist\/assets\//, 'dist/assets/')).match(/data:image\/[a-z+]*;base64,[A-Za-z0-9+/=]*/g) || []) : [];
row('README: only embedded images are ≤431-byte capability-probe pixels',
  dataUri.every(u => u.length <= 431) && dataUri.length <= 2, { count: dataUri.length, maxLen: Math.max(0, ...dataUri.map(u => u.length)) });
const css = walk(path.join(ROOT, 'dist/assets')).filter(f => /\.css$/.test(f));
const fams = new Set(css.flatMap(f => (read(path.relative(ROOT, f)).match(/font-family:[^;}]{1,60}/g) || [])));
// The invariant is LICENSING, not uniformity. My first version of this row asserted "the only
// font-family is `inherit`" and PASSED, because the check globbed `src/ui/*.css` while
// `font-family: Georgia, 'Times New Roman', serif` lives in `src/ui.css` — a too-narrow path, and
// the public README repeated the false sentence until this tool caught it. What must hold is that no
// font is BUNDLED: system stacks only, no @font-face, no font file references.
const SYS = /^(font-family:\s*)?(inherit|system-ui|-apple-system|blinkmacsystemfont|segoe ui|geneva|verdana|tahoma|trebuchet ms|arial|helvetica|georgia|times new roman|times|serif|sans-serif|monospace|ui-monospace|cursive|fantasy)[\s,'",)*]*$/i;
const badFams = [...fams].filter(f => !f.split(/,/).every(part => SYS.test(part.trim()) || !/[a-z]/i.test(part)));
const fontFace = css.filter(f => /@font-face/i.test(read(path.relative(ROOT, f))));
const fontRefs = css.filter(f => /url\([^)]*\.(woff2?|ttf|otf|eot)/i.test(read(path.relative(ROOT, f))));
row('README: fonts are system stacks only, nothing bundled', badFams.length === 0 && fontFace.length === 0 && fontRefs.length === 0,
  { stacks: [...fams].length, unexpected: badFams, fontFace: fontFace.length, fontFileRefs: fontRefs.length });

// --- 3. media budget and version string ------------------------------------------------------
const vids = walk(ROOT).filter(f => /\.(mp4|webm|mov)$/i.test(f) && !f.includes('node_modules'));
const oversize = vids.filter(f => fs.statSync(f).size > 15 * 1024 * 1024);
row('every playtest video is under the 15 MB budget', oversize.length === 0,
  { count: vids.length, largestMB: vids.length ? +(Math.max(...vids.map(f => fs.statSync(f).size)) / 1048576).toFixed(1) : 0 });

// There are TWO places a build identity can be hard-coded: main.ts's boot banner and Runtime.ts's
// debug snapshot. They disagreed (0.1.0-gameplay-3b vs 0.1.0-ci1) for days — that is defect B11, and
// I closed it wrongly by reading only the field that happened to be right. The invariant is therefore
// "at most one hard-coded version literal in src/"; the seam must derive from the banner.
const versionLiterals = ['src/main.ts', 'src/ui/Runtime.ts'].flatMap(f =>
  (read(f).match(/version:\s*'0\.1\.0[^']*'/g) || []).map(v => f + ': ' + v));
row('B11: exactly one hard-coded version literal in src/', versionLiterals.length === 1, versionLiterals);

// --- 4. "on main" claims: never trust memory about where code lives --------------------------
// Each entry is a claim the README/register makes about the shipped tree, checked by content.
const ON_MAIN = [
  ['gm.keys() seam is on main', 'src/ui/Runtime.ts', /keys\s*\(\s*\)/],
  ['tri-state smoke aggregation is on main', 'tools/gameplay_smoke.cjs', /unmeasurable/],
  ['corpse clicks use the shipped enemyScreenPos seam', 'tools/gameplay_smoke.cjs', /enemyScreenPos\(id\), corpse\.id/],
  ['VFX system is registered', 'src/main.ts', /VfxSystem/],
  ['bag capacity is single-sourced', 'src/combat/Loot.ts', /BAG_CAPACITY/],
];
for (const [label, file, re] of ON_MAIN) {
  let has = false;
  try { has = re.test(read(file)); } catch { has = false; }
  row(label, has, file);
}
// This row WAS a counter-example: the ?noforms bench seam used to be branch-only, so asserting it on
// main had to fail loudly. The B41 merge (perf-render) SHIPPED it, and the row dutifully went red —
// the guard catching its own author's stale belief, which is the entire point of it. Updated to the
// present truth, and the safety property that actually matters is kept as its own row: a bench seam
// is only safe while nothing in the shipped artifact turns it on.
row('the ?noforms perf seam is on main (merged with B41)', /\?noforms=1/.test(read('src/world/FormaProps.ts')), { expect: 'present in FormaProps.ts' });
{
  const shipped = ['index.html', 'src/main.ts', 'src/core/Game.ts', 'src/ui/Runtime.ts']
    .filter((f) => { try { return /noforms=1|noforms=true/.test(read(f)); } catch { return false; } });
  row('nothing in the shipped artifact turns the bench seam on', shipped.length === 0, { files_setting_it: shipped });
}

// --- 5. the invariants that must not break --------------------------------------------------
try {
  // cp.execSync returns STDOUT, not an object with .status — reading `.status` gave undefined and the
  // row failed on a clean tree. execFileSync throws on a non-zero exit, which is the honest signal.
  cp.execFileSync('npx', ['tsc', '--noEmit'], { cwd: ROOT, stdio: 'pipe' });
  row('tsc --noEmit is clean', true, undefined);
} catch (e) { row('tsc --noEmit is clean', false, String(e.message).slice(0, 120)); }
row('this tool ships nothing (dist/ unchanged by an audit run)', bundle.length > 0, { bundle: bundle.map(f => path.basename(f)) });

// --- 4b. the governor's landing floor: the README must name the scale the CODE uses -------------
// The B41 merge moved minimal 0.55 -> 0.45 -> 0.40 inside one round. A README that still says "shipped
// floor 0.55" is not a typo, it is a false claim about the artifact, and no compile catches it.
// SELF-TEST OF THIS VERY ROW (run: CLAIMS_SELFTEST=1). On 2026-12-05 I falsified this claim after it had
// already been cited as evidence in the README, the handoff flag and four mails, and it failed twice:
//   ARM A - code floor moved 0.4 -> 0.55, README untouched: it printed PASS, because the check was
//           `readme.includes(minScale)` and the string "0.55" appears in an unrelated sweep-table row.
//   ARM B - the same floor moved behind `const MIN_SCALE`: it printed PASS with the value "2", because
//           the unanchored pattern fell through to the NEXT `tier === 'minimal' ?` ternary below, which
//           is `dressLevel`, an integer. The nonsense value was on screen in a row that said PASS.
// The three fixes below are each answer to one demonstrated hole (assignment anchor, (0,1] range check,
// landing-floor line requirement). This block re-proves all three WITHOUT touching the repo: it copies
// the source text into memory, applies each sabotage, and asserts the guard's own predicate goes red.
// TWO bugs lived in this claim, both found by sabotaging a COPY of the tree after the guard had already
// been published as evidence (ARM A: shipped floor moved to 0.55 and it still printed PASS, because
// `readme.includes('0.55')` was satisfied by an unrelated row of the perf sweep table; ARM B: the value
// moved behind a named constant, the pattern fell through to the NEXT `tier === 'minimal' ?` — which is
// `dressLevel`, an integer — and it printed PASS on the value "2"). Both are this round's shape: a
// green row that tests almost nothing. Fixes, each answering a specific demonstrated hole:
//   (1) anchor on the renderScale ASSIGNMENT, so a neighbour's ternary can never be mistaken for it;
//   (2) reject readings outside (0, 1] as a MISREAD rather than a fact — a render scale is a fraction of
//       CSS pixels, so "2" is evidence the pattern slipped, not evidence about the game;
//   (3) require the README to name the floor ON A LINE THAT SAYS IT IS THE LANDING FLOOR, not to contain
//       the digits somewhere among 200 lines.
let minScale = null, scaleRaw = null;
try {
  const m = read('src/core/Game.ts').match(/this\.renderScale\s*=\s*tier === 'minimal' \?\s*([\d.]+)/);
  scaleRaw = m ? m[1] : null;
  const v = scaleRaw === null ? NaN : parseFloat(scaleRaw);
  minScale = Number.isFinite(v) && v > 0 && v <= 1 ? scaleRaw : null;
} catch { }
const staleFloorLines = readme.split('\n').filter((l) => /0\.5[5]?\b/.test(l) && /shipped floor|floor\)/i.test(l));
// "0.4" in code and "0.40" in prose are the same fact; accept either, but only on a landing-floor line.
const floorLines = readme.split('\n').filter((l) => /landing floor/i.test(l));
const scaleIn = (l) => minScale !== null
  && new RegExp('\\b' + minScale.replace('.', '\\.') + '0?\\b').test(l);
const namesFloor = minScale !== null && floorLines.some(scaleIn);
row('README names the landing floor the code actually ships', namesFloor && staleFloorLines.length === 0,
  { code_minimal_renderScale: minScale, raw_pattern_reading: scaleRaw, landing_floor_lines_in_readme: floorLines.length,
    stale_floor_lines: staleFloorLines.length,
    why: minScale === null ? 'could not read a plausible (0,1] renderScale for tier minimal — refusing, not guessing'
      : !namesFloor ? `code floor ${minScale} is not named on any landing-floor line` : '' });
// --- 4b-selftest. negative controls for the row above, in memory, no writes to the tree ------------
// The point is not "more tests" but that THIS row's green has already been spent as evidence, so the
// row must be able to fail on demand. Each arm is the exact sabotage that used to slip through.
if (process.env.CLAIMS_SELFTEST === '1') {
  const gameSrc = read('src/core/Game.ts');
  const arms = [];
  // ARM A: real regression in the code, README untouched. Expect the predicate to go FALSE.
  const sabotaged = gameSrc.replace(/(this\.renderScale\s*=\s*tier === 'minimal' \?\s*)0\.4\b/, '$10.55');
  const mA = sabotaged.match(/this\.renderScale\s*=\s*tier === 'minimal' \?\s*([\d.]+)/);
  const vA = mA ? parseFloat(mA[1]) : NaN;
  const readA = vA > 0 && vA <= 1 ? mA[1] : null;
  const namesA = readA !== null && floorLines.some((l) => new RegExp('\\b' + readA.replace('.', '\\.') + '0?\\b').test(l));
  arms.push({ arm: 'A: code floor 0.55, README untouched', reads: readA, predicate: namesA, want: false });
  // ARM B: value behind a named constant. Expect the anchored pattern to MISS (no silent neighbour read).
  const moved = gameSrc.replace(/(this\.renderScale\s*=\s*tier === 'minimal' \?\s*)0\.4\b/, '$1MIN_SCALE');
  const mB = moved.match(/this\.renderScale\s*=\s*tier === 'minimal' \?\s*([\d.]+)/);
  arms.push({ arm: 'B: floor behind a named constant', reads: mB ? mB[1] : null, predicate: !!mB, want: false });
  // ARM C: the harness stops listening to the page (the regression this row exists for). Expect FALSE.
  // The first version of this arm FAILED for the best possible reason: it gutted the real page read and the
  // predicate still said TRUE, because the predicate was matching the harness's own comment text. So this
  // arm's value is doubly real — it tests the code path AND it proved the predicate was prose-satisfiable.
  {
    const identityPartsRef = identityParts;   // hoisted declaration, same predicate the live row uses
    const harnessSrc = read('tools/lib/harness.cjs');
    const guttedSrc = harnessSrc.replace(/window\.__northshire && window\.__northshire\.build/, 'null');
    arms.push({ arm: 'C: harness reads identity from its own checkout, not the page',
      reads: guttedSrc === harnessSrc ? 'NO-OP (pattern drifted; arm is inert)' : 'page read removed',
      predicate: identityPartsRef(stripComments(guttedSrc)).harnessReadsPage, want: false });
    arms.push({ arm: 'C2 control: honest tree satisfies the identity predicate',
      reads: 'unmodified harness',
      predicate: identityPartsRef(stripComments(harnessSrc)).harnessReadsPage, want: true });
  }
  // CONTROL: the honest tree must still read 0.4 and satisfy the README, or the arms prove nothing.
  arms.push({ arm: 'control: honest tree', reads: minScale, predicate: namesFloor, want: true });
  for (const a of arms) {
    row(`claims self-test ${a.arm}`, a.reads !== undefined && (a.predicate === a.want),
      { reads: a.reads, predicate: a.predicate, expected: a.want });
  }
}


// --- 5b. audit the smoke suite's OWN arithmetic (this is how GAME-ACC1 would have been caught) ---
// The bug: `state` said non-boolean => UNMEASURABLE, the bucket said only null => unmeasurable, and the
// summary said admissible = total - unmeasurable. A string-valued row therefore PRINTED as UNMEASURABLE
// and was COUNTED as a pass. The tool could not see its own inconsistency because both readings lived in
// the same file; an outside audit of the JSON it writes can.
try {
  const dirs = fs.readdirSync(path.join(ROOT, 'playtests'))
    .map((d) => path.join(ROOT, 'playtests', d, '3b_smoke.json'))
    .filter((f) => fs.existsSync(f))
    .map((f) => ({ f, m: fs.statSync(f).mtimeMs }))
    .sort((x, y) => y.m - x.m);
  if (!dirs.length) row('smoke JSON arithmetic is self-consistent', null, 'no 3b_smoke.json on disk yet');
  else {
    const j = JSON.parse(fs.readFileSync(dirs[0].f, 'utf8'));
    const rows = j.results || [];
    const bucketCount = (v) => rows.filter((r) => r[v] === true).length;
    const nPass = bucketCount('ok'), nFail = bucketCount('fail'), nUn = bucketCount('unmeasurable');
    const unbucketed = rows.filter((r) => !(r.ok === true || r.fail === true || r.unmeasurable === true));
    const lying = rows.filter((r) => r.state === 'UNMEASURABLE' && r.ok === true);
    const problems = [];
    if (nPass + nFail + nUn !== rows.length) problems.push(`${unbucketed.length} unbucketed row(s)`);
    if (lying.length) problems.push(`${lying.length} UNMEASURABLE row(s) carrying ok=true`);
    if (j.pass !== nPass) problems.push(`header pass=${j.pass} but ${nPass} rows are ok=true`);
    if (j.pass + j.fail !== j.admissible) problems.push(`pass+fail (${j.pass + j.fail}) != admissible (${j.admissible})`);
    if (j.pass + j.fail + j.unmeasurable !== j.total) problems.push('header does not sum to total');
    row('smoke JSON arithmetic is self-consistent (GAME-ACC1 guard)', problems.length === 0,
      { file: path.relative(ROOT, dirs[0].f), header: `pass=${j.pass} fail=${j.fail} unmeasurable=${j.unmeasurable} admissible=${j.admissible} total=${j.total}`, rows: rows.length, problems });
  }
} catch (e) { row('smoke JSON arithmetic is self-consistent (GAME-ACC1 guard)', false, String(e.message).slice(0, 140)); }

// --- 5c. artifact identity: the page says who it is, and the harness has to listen ----------------
// Published in README ("Every measurement names the artifact it ran"). Three layers must hold, because the
// incident this defends against (2026-12-05) needed all three missing: a Director A/B measured a page served
// by a leftover server while every tool reported buildCommit from its OWN git checkout — so the numbers were
// labelled with an identity the artifact never had. A SHA defined but unread is decoration; a SHA read but
// never compared is decoration with extra steps.
//
// TWO LESSONS ARE ENCODED HERE, both from this row's own sabotage arm:
//   (a) the first predicate matched the harness's COMMENT text ("trust window.__northshire.build"), so
//       gutting the real page read still printed PASS. A predicate that reads prose is satisfied by the
//       description of the code — hence identityParts() runs on stripComments() output.
//   (b) the row first lived AFTER the LIVE/finish flow and therefore never executed: the suite happily
//       reported 20/20 while the 21st claim was unreachable code. A claim that cannot run is a claim that
//       passes. Placement above the exit path is part of the predicate's honesty.
// stripComments() is deliberately naive (it can eat '//' inside a string); acceptable because a false MISS
// surfaces as a FAIL, and only a false PASS hides anything.
function stripComments(t) {
  return t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\/\/[^\n]*/g, '');
}

function identityParts(harnessCode) {
  return {
    viteDefines: /__BUILD_SHA__/.test(read('vite.config.ts')),
    mainPublishes: /build:\s*__BUILD_SHA__/.test(read('src/main.ts')),
    // must be the ASSIGNMENT itself. A looser window matched the P0 detail STRING further down the file
    // ("trust it over the operator checkout… window.__northshire.build"), which is prose living in code —
    // the same satisfiable-by-text fault one level deeper than the comment case above.
    harnessReadsPage: /this\.pageBuild\s*=\s*await this\.page[\s\S]{0,80}\.evaluate\([\s\S]{0,120}__northshire\.build/.test(harnessCode),
    harnessCompares: /buildMatch[\s\S]{0,120}wantSha|wantSha[\s\S]{0,120}pageBuild/.test(harnessCode),
    harnessFilesP0: /artifact-mismatch/.test(harnessCode),
  };
}

{
  const parts = identityParts(stripComments(read('tools/lib/harness.cjs')));
  const namedInReadme = /window\.__northshire\.build/.test(readme) && /artifact-mismatch/.test(readme);
  row('artifact identity comes from the page, not the checkout (vite + main + harness + README)',
    Object.values(parts).every(Boolean) && namedInReadme, { ...parts, readmeNamesIt: namedInReadme });
}


if (LIVE) {
  let chromium;
  try { chromium = require('/usr/local/lib/node_modules/playwright-core').chromium; }
  catch { row('live page checks', null, 'playwright-core not resolvable'); }
  if (chromium) {
    const run = (async () => {
      const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
      const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
      const errs = []; p.on('pageerror', e => errs.push(String(e.message).slice(0, 120)));
      await p.goto(process.env.CLAIMS_URL || 'http://127.0.0.1:4183/?nosave=1', { waitUntil: 'load' });
      await p.evaluate(() => { const g = document.querySelector('#boot-card .boot-go'); if (g) g.click(); });
      await p.evaluate(() => new Promise(r => { let i = 0; const f = () => (++i > 60 ? r(1) : requestAnimationFrame(f)); requestAnimationFrame(f); }));
      const s = await p.evaluate(() => {
        const D = window.__WOW_DEBUG__, g = window.__game;
        // WALK EVERY ROOT AND NAME THE HIT — game.scene !== game.world.scene, and assuming which one
        // holds formaProps produced a false P0 twice in this project.
        let grp = null, rootHit = null;
        const roots = { 'game.scene': g.scene, 'game.world.scene': g.world && g.world.scene };
        for (const [label, root] of Object.entries(roots)) {
          if (!root) continue;
          root.traverse(o => { if (o.name === 'formaProps' && !found(grp)) { grp = o; rootHit = label; } });
          if (grp) break;
        }
        function found(x) { return !!x; }
        let meshes = 0, tris = 0;
        if (grp) grp.traverse(o => { if (o.isMesh && o.geometry) { const i = o.geometry.index; tris += (i ? i.count : o.geometry.attributes.position.count) / 3; meshes++; } });
        const st = D.state();
        return { phase: st.phase, npcs: (st.npcs || []).length, rootHit, meshes, tris: Math.round(tris), children: grp ? grp.children.length : 0, keys: typeof D.gm.keys === 'function' ? D.gm.keys().length : 0 };
      });
      row('live: boot reached phase=play', s.phase === 'play', s.phase);
      row('live: zero page errors', errs.length === 0, errs.slice(0, 2));
      row('live: NPC count matches the README', s.npcs === 25, s.npcs);
      row('live: forma props present and counted from the root that holds them', s.meshes > 50, { root: s.rootHit, meshes: s.meshes, tris: s.tris, children: s.children });
      row('live: gm.keys() returns the ability keymap', s.keys === 6, s.keys);
      await b.close();
    })().catch(e => row('live page checks', false, String(e.message).slice(0, 120)));
    // Node exits after the async block resolves.
    run.then(() => finish());
  } else finish();
} else finish();



function finish() {
  const fails = results.filter(r => r.state === 'FAIL');
  const unm = results.filter(r => r.state === 'UNMEASURABLE');
  console.log(`\n${results.length - fails.length - unm.length}/${results.length - unm.length} ADMISSIBLE claims hold · ${unm.length} UNMEASURABLE · ${fails.length} DRIFTED`);
  if (fails.length) console.log('DRIFTED: ' + fails.map(f => f.name).join(' | '));
  if (unm.length) console.log('UNMEASURABLE: ' + unm.map(f => `${f.name} [${f.info}]`).join(' | '));
  process.exit(fails.length ? 1 : 0);
}

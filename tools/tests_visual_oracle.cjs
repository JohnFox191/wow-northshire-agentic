#!/usr/bin/env node
/**
 * tests_visual_oracle.cjs — NEGATIVE TEST (falsification) for the pixel-exposure oracles.
 *
 * Rule adopted 2026-12-05 from the claims-guard post-mortem: *a guard whose green has already
 * been spent is the component that most needs a negative test.* T-V1/T-V4 had earned PASSes for
 * two rounds and had NEVER been shown to fire on a deliberately bad image at the predicate level
 * (the death-state sabotage proved the capture GATE, not the thresholds).
 *
 * This file drives the SHIPPED pipeline end-to-end — record.measureShotS4 (real ImageMagick
 * σ/mean + the real voidblack recipe) plus the shipped predicates tests_round1.exposureDefect /
 * tests_round1.b3BlackDefects — against artifacts with LABELLED truth:
 *
 *   clean  : stills the b4 run itself graded healthy (their PASS is the claim under test)
 *   dirty  : stills whose own artifact verdict was a near-black FAIL, plus synthetic black and
 *            flat-gray frames where the pixel truth is not in doubt at all
 *
 * Exit: 0 = every predicate fired exactly as labelled · 1 = a predicate MISSED its bad sample or
 * lied on a clean one (the oracle is decorative — this is the failure the test exists to catch)
 * · 2 = evidence files or synthetics unavailable (says so; does not certify what it did not run).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { measureShotS4 } = require('./lib/record.cjs');
const { exposureDefect, b3BlackDefects } = require('./lib/tests_round1.cjs');

const ROOT = path.join(__dirname, '..');
const TMP = '/tmp/opencode/harness-hardening/visual_falsify';

// ── synthetics: pixel truth beyond argument ───────────────────────────────────────────────
fs.mkdirSync(TMP, { recursive: true });
function sh(cmd) {
  const r = require('child_process').spawnSync('bash', ['-c', cmd], { encoding: 'utf8' });
  return r.status === 0;
}
const synthBlack = path.join(TMP, 'black.jpg');
const synthFlat = path.join(TMP, 'flatgray.jpg');
if (!sh(`convert -size 1280x720 xc:black JPEG:${synthBlack}`) || !sh(`convert -size 1280x720 xc:gray50 JPEG:${synthFlat}`)) {
  console.log('NOT-ENFORCEABLE: ImageMagick synthetics could not be written.');
  process.exit(2);
}

// ── labelled cases ────────────────────────────────────────────────────────────────────────
// 'clean' = the shipped b4 artifact graded this frame healthy (T-V1 measured it, row verdict
// corroborates); 'dirty' = the frame's OWN recorded verdict was near-black (death screens and
// the legacy-pose FAIL), so a predicate that stays silent here is decorative.
const CASES = [
  { file: 'playtests/harness_b4/14_b3_mine_entrance_alive.jpg', label: 'B3 alive still (the PASS under test)', expect: 'clean', checkTV4: true },
  { file: 'playtests/harness_b4/05_combat_kobold.jpg', label: 'b4 combat (revived-then-captured, graded healthy)', expect: 'clean', checkTV4: false },
  { file: 'playtests/harness_b4/11_mine_entrance.jpg', label: 'legacy-pose mine frame (its own verdict: NEAR-BLACK FAIL)', expect: 'dirty', checkTV4: true, noun: 'near-black' },
  { file: 'playtests/harness_b3/11_mine_entrance.jpg', label: 'death-screen mine (HARNESS-15 class)', expect: 'dirty', checkTV4: true, noun: 'near-black' },
  { file: synthBlack, label: 'synthetic xc:black', expect: 'dirty', checkTV4: true, noun: 'near-black' },
  { file: synthFlat, label: 'synthetic xc:gray50 (flat = σ floor must catch what mean cannot)', expect: 'dirty', checkTV4: true, noun: 'flat-contrast' },
];

let failures = 0;
let ran = 0;
for (const c of CASES) {
  const file = path.isAbsolute(c.file) ? c.file : path.join(ROOT, c.file);
  if (!fs.existsSync(file)) {
    console.log(`SKIP  ${c.label} — file absent: ${file}`);
    continue;
  }
  const m = measureShotS4(file, ['voidblack']);
  if (!m || !m.full) {
    console.log(`SKIP  ${c.label} — metrics failed to compute`);
    continue;
  }
  ran++;
  const vb = m.colors && m.colors.voidblack != null ? m.colors.voidblack : null;
  const ex = exposureDefect(m.full.mean, m.full.stddev);
  const tv4 = c.checkTV4 ? b3BlackDefects(m.full, vb) : [];
  const fired = ex !== null || (c.checkTV4 && tv4.length > 0);
  const ok = c.expect === 'dirty' ? fired : !fired;
  // noun pin (Director ruling): when T-V4's floor fired, the printed noun must match the BRANCH
  // that tripped — mean floor earns 'near-black', sigma-only on a bright frame must say
  // 'flat-contrast'. A synonym that lies about the frame is what this pin kills.
  // EMISSION vocabulary pin: after the named rename, the shipped T-V1 floor may only print
  // FLAT-CONTRAST or BLOWN-OUT (the OLD noun is dead prose now), and gray50 — a mean-legal,
  // sigma-illegal frame — must specifically print FLAT-CONTRAST. This pins the evidence-index
  // sentence claiming 'the floor prints FLAT-CONTRAST' instead of leaving it as prose.
  let vocabOk = ex === null || ex === 'FLAT-CONTRAST' || ex === 'BLOWN-OUT';
  if (c.expect === 'dirty' && c.noun === 'flat-contrast') vocabOk = vocabOk && ex === 'FLAT-CONTRAST';
  if (!vocabOk) { failures++; console.log(`FAIL  [VOCAB ] ${c.label}: T-V1 printed '${ex}' — outside the post-rename emission vocabulary {FLAT-CONTRAST, BLOWN-OUT, null}`); }
  let nounOk = true;
  if (c.noun && c.checkTV4 && tv4.length) nounOk = tv4[0].startsWith(c.noun + ':');
  else if (c.noun && c.checkTV4 && fired && !tv4.length) nounOk = true; // tripped via T-V1 only; no T-V4 string to inspect
  const nums = `σ=${m.full.stddev.toFixed(1)} mean=${(m.full.mean * 100).toFixed(0)}% voidblack=${vb == null ? '?' : vb + 'px'}`;
  console.log(`${ok && nounOk ? 'PASS' : 'FAIL'}  [${c.expect.toUpperCase().padEnd(5)}] ${c.label}: ${nums} → T-V1=${ex || 'clean'}${c.checkTV4 ? ` T-V4=${tv4.length ? tv4.join(' + ') : 'clean'}` : ''}${c.noun ? ` noun-pin=${nounOk ? 'ok' : 'WRONG-WORD'}` : ''}`);
  if (!nounOk) {
    failures++;
    console.log(`      → the noun printed does not match the branch that tripped — a false claim about the graded artifact (ruled 2026-12-06)`);
  }
  if (!ok) {
    failures++;
    console.log(`      → the predicate ${c.expect === 'dirty' ? 'STAYED SILENT ON A BAD FRAME — decorative oracle' : 'FALSIFIED A FRAME THE ARTIFACT CALLED HEALTHY — the artifact or the predicate is lying'}; both readings are P0 for the harness.`);
  }
}

// Anti-re-inlining guard: the graded executors must CALL these predicates, not re-inline the
// thresholds (if someone re-inlines, this negative test quietly stops testing the graded path —
// the field-drop class again: a guard whose input no longer flows through it is decoration).
const srcTxt = fs.readFileSync(path.join(__dirname, 'lib', 'tests_round1.cjs'), 'utf8');
const callSites = (fn) => (srcTxt.match(new RegExp(`(?<!function )${fn}\\(`, 'g')) || []).length; // calls, not the definition
const wired = callSites('b3BlackDefects') >= 1 && callSites('exposureDefect') >= 1;
console.log(`${wired ? 'PASS' : 'FAIL'}  [WIRES ] graded executors call the shipped predicates (no inline re-duplication)`);
if (!wired) failures++;

// ── executor canaries: an oracle that THROWS on empty input is worse than one that FAILs,
// because the driver records a crash, not a verdict (found live: T-V1's local `missing` array
// shadowed the module missing() factory, so the all-frames-missing path threw a TypeError —
// latent through two full runs because measured.length was never 0).
(async () => {
  const { tests } = require('./lib/tests_round1.cjs');
  const emptyH = { shotByName: () => null, shots: [], shotMetrics: {} };
  for (const id of ['T-V1', 'T-V4']) {
    try {
      const r = await tests[id](emptyH);
      const ok = r && (r.result === 'FAIL' || r.result === 'UNMEASURED' || r.result === 'SKIP');
      console.log(`${ok ? 'PASS' : 'FAIL'}  [CANARY] ${id} on an empty artifact returns a ${ok ? 'verdict (' + r.result + ')' : 'nonsense (' + (r && r.result) + ')'} — never a throw`);
      if (!ok) failures++;
    } catch (e) {
      console.log(`FAIL  [CANARY] ${id} THREW on empty input: ${e.message} — an oracle crash is not a verdict`);
      failures++;
    }
  }
  console.log(`\n${failures ? 'VISUAL-ORACLE FALSIFICATION FAILED' : 'VISUAL-ORACLE FALSIFICATION PASSED'}: ${ran} frame(s) + 2 executor canaries, ${failures} assertion(s) failed`);
  if (!ran) { console.log('NOT-ENFORCEABLE: no labelled frames could be driven (evidence dir missing?) — refusing to certify.'); process.exit(2); }
  process.exit(failures ? 1 : 0);
})();

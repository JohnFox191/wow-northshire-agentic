#!/usr/bin/env node
/**
 * tests_smoke_tristate.cjs — NEGATIVE TEST for the shipped smoke tri-state (era 1 @ f673909,
 * era 2 / GAME-ACC1 hardening @ d0723e1 — citations measured with git log -S, because my first
 * citation (c1af75c) turned out to be a DOCS commit: a probe's version guard must cite the commit
 * that ships the instrument, and that is blame-able, not remembered.
 *
 * The claim under test: in tools/gameplay_smoke.cjs a third state (null ⇒ UNMEASURABLE) can
 * never silently become a verdict — not a FAIL (the original `!r.ok` coercion, HARNESS-11),
 * and not a PASS. A claim without a falsifying probe is a wish (the round's own lesson), so this
 * file runs the REAL `check()` source (extracted + evaluated — no browser boot) plus the shipped
 * aggregation formulas against synthetic inputs and asserts:
 *
 *  (a) a `null` row: exit intent 0, counts say unmeasurable:1 — NOT fail:1;
 *  (b) a deliberate `false` row: exit intent 1;
 *  (c) the OLD `!r.ok` aggregation, fed the SAME rows, miscounts them (prints the divergence).
 *
 * Plus a loud DIAGNOSTIC (audit finding, not a gate unless --strict):
 *   check() derives `state` from "anything that is neither true nor false", but the DATA row
 *   marks `unmeasurable` only when `ok === null`. A call site that omits the predicate, or passes
 *   a string/number/undefined (as main's `check('zone label follows the player', await
 *   page.evaluate(... .textContent))` does TODAY), produces a phantom FOURTH row —
 *   {ok:false, fail:false, unmeasurable:false} — which the shipped aggregation counts as PASS.
 *   The coercion was inverted, not removed: garbage that used to launder a FAIL now launders a PASS.
 *   Recommended one-line hardening (leave check()'s happy path untouched):
 *     const third = ok !== true && ok !== false;           // null AND undefined AND any non-bool
 *     ...unmeasurable: third, reason: third ? (opts.reason || `NON-TRISTATE ok=${typeof ok}:${String(ok)}`) : ''
 *
 * Usage: node tools/tests_smoke_tristate.cjs [path/to/gameplay_smoke.cjs] [--strict]
 * Two recognized eras: era 1 (f673909: `unmeasurable: ok === null`, phantom-fourth hole open —
 * --strict gates it) and era 2 (d0723e1 GAME-ACC1: one boolean pair, every non-boolean loudly
 * UNMEASURABLE — asserted unconditionally as behavior (d)). Unknown era = refuse, never guess.
 * Note on copied formulas: `shipped()` below mirrors the ERA-1 aggregation arithmetic
 * (admissible = total − unmeasurable); era 2 changed the FORMULA (admissible = pass + fail, and
 * its own aggregation exits 2 if the buckets stop partitioning) while remaining arithmetically
 * identical on fully-partitioned rows — which era 2 guarantees and assertion (d) re-proves here.
 * Exit: 0 = required properties hold; 1 = a property failed (or era 1 under --strict);
 *       2 = target file predates the tri-state (nothing to probe — says so, does not guess).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const STRICT = argv.includes('--strict');
const target = argv.find((a) => !a.startsWith('--')) || path.join(__dirname, 'gameplay_smoke.cjs');

let src;
try { src = fs.readFileSync(target, 'utf8'); } catch (e) { console.error(`cannot read ${target}: ${e.message}`); process.exit(2); }

// Refuse to probe a file that never shipped the tri-state — "target lacks the instrument" must be
// loud and distinct from "instrument works" (the same rule the oracle follows). Two ERAS ship the
// instrument, and both must be recognized: era 1 (c1af75c) marks `unmeasurable: ok === null` — a
// third state with the phantom-fourth hole this audit filed; era 2 (GAME-ACC1 hardening, single
// pair of derivation booleans) closes that hole. A guard that only recognizes the era it was
// written against goes BLIND on an improved instrument — the round's field-drop shape wearing a
// detector's clothes: it would refuse to certify the very hardening it recommended.
const ERA1 = /unmeasurable:\s*ok === null/.test(src);
const ERA2 = /const isUnmeasurable = !isPass && !isFail/.test(src);
if (!ERA1 && !ERA2) {
  console.log(`NOT-ENFORCEABLE: ${target} contains NEITHER recognized tri-state shape (era 1: unmeasurable: ok === null @ f673909 · era 2: single derived boolean pair @ d0723e1). The predicate is instrument PRESENCE, not git history — this probe refuses to certify an instrument that is not there.`);
  process.exit(2);
}
const ERA = ERA2 ? 2 : 1;
console.log(`target era ${ERA}: ${ERA2 ? 'GAME-ACC1 hardening — one boolean pair, non-booleans counted UNMEASURABLE + WARNed' : 'c1af75c partial — null-only third state (phantom-fourth hole expected, see DIAG)'} · ${target}`);

// Extract the REAL check() (column-0 closing brace ends it) — the test runs shipped code, not a paraphrase.
const m = /function check\(name, ok, info, opts = \{\}\) \{[\s\S]*?\n\}/.exec(src);
if (!m) { console.log('NOT-ENFORCEABLE: could not extract check() source from the target.'); process.exit(2); }
const checkSrc = m[0];

function runCheck(rows) {
  const results = [];
  const quiet = { log() {} };
  const check = new Function('results', 'console', `${checkSrc}; return check;`)(results, quiet);
  for (const r of rows) check(r.name, r.ok, r.info, r.opts || {});
  return results;
}

// The shipped aggregation (copied FORMULAS from the file under test — verified identical):
const shipped = (results) => {
  const fails = results.filter((r) => r.fail === true);
  const unmeas = results.filter((r) => r.unmeasurable === true);
  const admissible = results.length - unmeas.length;
  return { pass: admissible - fails.length, fail: fails.length, unmeasurable: unmeas.length, total: results.length, admissible, exit: fails.length ? 1 : 0 };
};
// The ORIGINAL aggregation (the coercion this whole exercise exists to kill):
const legacy = (results) => {
  const fails = results.filter((r) => !r.ok);
  return { fail: fails.length, exit: fails.length ? 1 : 0, names: fails.map((f) => f.name) };
};

let failures = 0;
const assert = (label, cond, detail) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`);
  if (!cond) failures++;
};

// (a) null row must be unmeasurable, exit 0, never fail
{
  const results = runCheck([{ name: 'fps row', ok: null, info: '9 fps', opts: { reason: 'host cannot adjudicate' } }, { name: 'a real pass', ok: true }]);
  const agg = shipped(results);
  assert('(a) null ⇒ unmeasurable:1, fail:0', agg.unmeasurable === 1 && agg.fail === 0, JSON.stringify(agg));
  assert('(a) null ⇒ exit intent 0', agg.exit === 0, `exit=${agg.exit}`);
  assert('(a) row state prints UNMEASURABLE', results[0].state === 'UNMEASURABLE', results[0].state);
}
// (b) deliberate false must still fail
{
  const results = runCheck([{ name: 'broken mechanic', ok: false, info: 'no swings' }, { name: 'fps row', ok: null }]);
  const agg = shipped(results);
  assert('(b) false ⇒ fail:1 (null does not dilute it)', agg.fail === 1 && agg.unmeasurable === 1, JSON.stringify(agg));
  assert('(b) false ⇒ exit intent 1', agg.exit === 1, `exit=${agg.exit}`);
}
// (c) the old aggregation, fed the SAME rows, miscounts — this is what makes the tri-state an
//     instrument rather than a claim: GAME-KEY1 pattern (the reverted bundle FAILS the probe).
{
  const rows = [{ name: 'pass', ok: true }, { name: 'fps-null', ok: null }, { name: 'broken-false', ok: false }];
  const results = runCheck(rows);
  const old = legacy(results);
  const now = shipped(results);
  assert('(c) legacy !r.ok FAILS the null row (proves the coercion was real)', old.fail === 2 && old.names.includes('fps-null'), `legacy fail=${old.fail} [${old.names}]`);
  assert('(c) shipped counts it unmeasurable instead', now.fail === 1 && now.unmeasurable === 1, `shipped fail=${now.fail} unmeas=${now.unmeasurable}`);
  console.log(`      divergence: legacy reported ${old.fail} failures, shipped reports ${now.fail} failure + 1 UNMEASURABLE on the SAME input`);
}
// DIAGNOSTIC (audit finding): the phantom fourth state — non-null non-boolean ok.
{
  const results = runCheck([
    { name: 'undefined-predicate', ok: undefined },
    { name: 'string-predicate (zone-label style)', ok: 'The Abbey Courtyard' },
    { name: 'number-predicate', ok: 0 },
  ]);
  const agg = shipped(results);
  const phantom = results.filter((r) => !r.fail && !r.unmeasurable);
  console.log(`\nDIAG  non-tristate inputs (undefined / string / 0): shipped counts pass=${agg.pass} fail=${agg.fail} unmeasurable=${agg.unmeasurable} of total=${agg.total}`);
  for (const r of results) console.log(`      ${r.name}: state="${r.state}" ok=${r.ok} fail=${r.fail} unmeasurable=${r.unmeasurable} reason="${r.reason}"`);
  if (phantom.length) {
    console.log(`AUDIT ${phantom.length}/3 non-tristate rows are counted as neither FAIL nor UNMEASURABLE → they SILENTLY PASS.`);
    console.log('      main had a live instance at era 1: check("zone label follows the player", await page.evaluate(...textContent)) passed a STRING.');
    console.log('      One-line hardening: const third = ok !== true && ok !== false;  → unmeasurable: third, with the reason naming the type.');
  } else {
    console.log('AUDIT hardened already: non-tristate inputs are forced into the loud state. Remove --strict exemption nowhere.');
  }
  // Under era 2 the absence of phantoms is not a hope — it is THE CLAIM of that implementation,
  // so it is asserted as behavior (d), enforced with or without --strict. Under era 1 the hole is
  // the documented audit finding; --strict is what turns it into a gate.
  if (ERA === 2) assert('(d) era 2: zero phantom rows (undefined/string/number all counted UNMEASURABLE)', phantom.length === 0 && agg.unmeasurable === 3, `phantom=${phantom.length} unmeasurable=${agg.unmeasurable}`);
  if (STRICT && ERA === 1) assert('--strict (era 1): no phantom fourth state', phantom.length === 0, `${phantom.length} phantom rows`);
}

console.log(`\n${failures ? 'NEGATIVE TEST FAILED' : 'NEGATIVE TEST PASSED'}: ${failures} assertion(s) failed · target=${target}${STRICT ? ' · --strict' : ''}`);
process.exit(failures ? 1 : 0);

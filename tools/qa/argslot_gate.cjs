#!/usr/bin/env node
// argslot_gate.cjs — close-out/pre-push wrapper for the self-proving arg-slot
// sweeper (combat lane's repo_argslot_sweep.cjs, merged e23295c; Director
// routing msg_e3dd5680c72c + fixture-addendum msg_872b15268dc2).
//
// Why a wrapper instead of editing the sweeper: the sweeper belongs to the
// combat lane and its zero must stay earned by THEIR self-test; this file
// only adds the fixture vocabulary (allow-listed deliberate demo arms print
// as FIXTURE, never offender) without touching their parser. Proposal is on
// record to fold the same allow-list into the sweeper itself (the Director's
// law: the vocabulary has to be in the instrument); until the owner lands it,
// this gate is strictly stronger than a raw run, never weaker.
//
// Fails (exit 1) if: the sweeper self-test fails or it crashes; ANY hit lands
// outside the allow-list; or an allow-listed fixture stops being hit (fixture
// drift — a demo arm that no longer demonstrates the defect has silently
// disarmed its own proof; same law as UNMEASURABLE-vs-FAIL).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = execFileSync('git', ['rev-parse', '--show-toplevel']).toString().trim();
const SWEEPER = 'playtests/round3/combat-feel-abilities/repo_argslot_sweep.cjs';
const LIST = path.join(__dirname, 'argslot_fixtures.json');

// DATED (pre-calibration, true at bake): the raw sweeper originally exited 1
// whenever its hit list was non-empty — demo arms included — making healthy
// trees permanently red, the Director's 'first human disables the tool' trap.
// Post-calibration (comment-blanking + path-excluded exit) a clean tree exits
// 0; the wrapper's design choice is unchanged and still correct: NEVER trust
// the raw exit code alone — parse stdout;
// JSON with the self-test line is a VALID run whose hits still need the
// fixture vocabulary; no JSON (or an altered self-test field) is a RED.
let raw = '';
let sweeperCode = 0;
try {
  raw = execFileSync('node', [SWEEPER], { cwd: REPO, maxBuffer: 1e8 }).toString();
} catch (e) {
  raw = (e.stdout || '').toString();
  sweeperCode = e.status === undefined ? -1 : e.status;
}
let rep = null;
try { rep = JSON.parse(raw); } catch { /* fallthrough to FAIL below */ }
if (!rep || rep.self_test !== 'known-bad flagged') {
  console.log(JSON.stringify({
    verdict: 'FAIL',
    reason: sweeperCode === 1 && rep === null
      ? 'sweeper exited 1 WITHOUT its self-test report (parser cannot see the class)'
      : 'sweeper produced no parseable self-proving report (crash or altered self_test)',
    output: raw.slice(0, 400),
  }));
  process.exit(1);
}

const { fixtures } = JSON.parse(fs.readFileSync(LIST, 'utf8'));
const listed = new Set(fixtures.map((f) => f.path));
// hit format: "<file>  <snippet>" (two spaces, per the sweeper's push).
const hitPaths = rep.hits.map((h) => h.split('  ')[0]);
const offenders = rep.hits.filter((h) => !listed.has(h.split('  ')[0]));
const drifted = fixtures
  .filter((f) => !hitPaths.includes(f.path))
  .map((f) => f.path);

const verdict = offenders.length === 0 && drifted.length === 0 ? 'PASS' : 'FAIL';
console.log(JSON.stringify({
  verdict,
  files_scanned: rep.files_scanned,
  waitForFunction_calls: rep.waitForFunction_calls,
  fixtures_seen: rep.hits.length - offenders.length,
  offenders: offenders,
  fixture_drift: drifted,
}, null, 1));
process.exit(verdict === 'PASS' ? 0 : 1);

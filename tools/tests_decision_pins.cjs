#!/usr/bin/env node
/**
 * tests_decision_pins.cjs — committed falsifiers for DECISIONS this lane paid for.
 *
 * Round-2 rule (register, 2026-12-06): *where a decision cost something to make, the decision
 * itself needs a falsifier or it is documentation with extra steps.* The visual noun-pins proved
 * the shape; this file applies it to the lane's own fixes, which were each proven ONCE ad hoc in
 * /tmp and then shipped unguarded — any later edit could undo them into a silently-blind state
 * that is also, damningly, self-consistent.
 *
 * PIN A — the field-drop fix: buildResultsJson hand-picks fields, and dropping poseFacts /
 *         sabotageDeath here makes framingCheck answer UNKNOWN on every future artifact forever.
 *         A guard whose input is dropped upstream is a light that can only be green or blind.
 * PIN B — the framing rule itself (Director's five-row table), as committed assertions: an
 *         absent card must yield UNKNOWN, never agreement; equal props at different tiers are
 *         DIFFERENT (tier carries renderScale). Prose adoption is not the rule; this pin is.
 * PIN C — the pose-card ledger: projectUiState's exact key set (SIZE PRINTED AT RUNTIME
 *  by C1 — this file does not restate it, per the least-verified-number rule: metadata a
 *  suite could pin but prose cannot); the anti-re-inlining wiring count, taken on
 *  COMMENT-STRIPPED code so prose cannot satisfy it (C4 — a whole-file count passed on a
 *  comment on 2026-12-06); and the stamp-provenance pair C5/C6, which assert BEHAVIOUR
 *  (only executing the projector stamps its output; the artifact choke point flags an
 *  unstamped inline-shaped ledger) — a behavioural assertion cannot be satisfied by text.
 *
 * Exit: 0 all pins hold · 1 a pin fails (a decision has been quietly undone) · 2 a dependency
 * cannot be loaded (refuses to certify what it could not run).
 */
'use strict';
console.log('NOTE: no FIXTURE emission in this suite can be lifted as a live census — every forma/tier number is a SENTINEL (111/222/3333/4444) or a synthetic card. The triple 80/53/98 inside THIS sentence is quoted HISTORY, not an emission: those are the values misquoted as a production reading on 2026-12-06, kept deliberately so a grep for them finds the incident (same ruled choice as the falsifier\'s NEAR-BLACK legacy row). Anyone quoting this triple as a census is re-enacting the misquote this line exists to warn about.');
let failures = 0;
const assert = (label, cond, detail) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`);
  if (!cond) failures++;
};

let R, H;
try {
  R = require('./lib/report.cjs');
  H = require('./lib/harness.cjs');
} catch (e) {
  console.error(`NOT-ENFORCEABLE: cannot load report/harness libs: ${e.message}`);
  process.exit(2);
}
const fs = require('fs');
const path = require('path');

// ── PIN A: the projector must keep the guard's input ────────────────────────────────────────
{
  if (typeof R.buildResultsJson !== 'function') {
    assert('A0 buildResultsJson exported (pin has something to test)', false, 'not exported — pin cannot run');
  } else {
    const meta = {
      startedAt: 't0', finishedAt: 't1', durationSec: 1,
      git: { commit: 'feedface1234', branch: 'harness-hardening-v2' },
      root: '/r', url: 'u', sabotageDeath: true,
      poseFacts: { tier: 'low', urlTier: null, forma: { placed: 111, visible: 222, trisPlaced: 3333, trisVisible: 4444 } }, // SENTINEL fixture — never a live census shape
    };
    const payload = R.buildResultsJson({ round: 9, meta, results: { counts: () => ({ PASS: 1 }), list: () => [] }, telemetry: {} });
    assert('A1 poseFacts survives the meta→results.json projection', payload.poseFacts && payload.poseFacts.forma.visible === 222 && payload.poseFacts.tier === 'low', JSON.stringify(payload.poseFacts) + ' [projected SENTINEL fixture]');
    assert('A2 sabotageDeath survives the projection', payload.sabotageDeath === true, `sabotageDeath=${payload.sabotageDeath}`);
    assert('A3 buildCommit survives (framingCheck cites it)', payload.buildCommit === 'feedface1234', `buildCommit=${payload.buildCommit}`);
    // Round-trip through the REAL file path the rule reads, then the rule itself.
    const dir = '/tmp/opencode/harness-hardening/decision_pins';
    fs.mkdirSync(dir, { recursive: true });
    R.writeResultsJson({ outDir: dir, round: 9, meta, results: { counts: () => ({ PASS: 1 }), list: () => [] }, telemetry: {} });
    const back = R.readResultsJson(path.join(dir, 'results.json'));
    assert('A4 readResultsJson→framingCheck round-trip sees the card', back.found && back.meta && back.meta.poseFacts && R.framingCheck(back.meta, back.meta).state === 'SAME FRAMING', back.meta && back.meta.poseFacts ? 'card present, SAME' : 'CARD LOST — framingCheck would UNKNOWN forever');
  }
}

// ── PIN B: the framing rule, one row per branch (Director's five-row table is the seed; the
//    suite's own print counts them, this comment will not) ──────────────────────────────────
{
  const card = (t, v, b) => ({ poseFacts: { tier: t, urlTier: null, forma: { placed: v, visible: v } }, buildCommit: b || 'abcdef123' });
  const rows = [
    // SENTINEL counts (111/222) here too — this file's own audit standard applied to itself: the
    // first pass sentinelized A/C and audited the OTHER suites, but PIN B's labels printed live
    // census values (80/98) a quotable reader could still lift. Follow-up 2026-12-06.
    ['identical cards (111, low)', card('low', 111), card('low', 111), 'SAME FRAMING'],
    ['222/full vs 111/low', card('full', 222), card('low', 111), 'DIFFERENT FRAMING'],
    ['same 111 props, low vs minimal (tier carries renderScale)', card('low', 111), card('minimal', 111), 'DIFFERENT FRAMING'],
    ['base lacks card → UNKNOWN, never agreement', {}, card('low', 111), 'UNKNOWN'],
    ['neither has a card → UNKNOWN', {}, {}, 'UNKNOWN'],
  ];
  for (const [label, a, b, want] of rows) {
    const got = R.framingCheck(a, b).state;
    assert(`B [${want}] ${label}`, got === want, `got ${got}`);
  }
}

// ── PIN C: the pose-card ledger key set + wiring ─────────────────────────────────────────────
{
  const LEDGER = ['_ledger', 'hp', 'dead', 'overlays', 'camera', 'player', 'camDist', 'camPitchDeg', 'wantedCamDist', 'springSettled', 'tier', 'urlTier', 'forma', 'gamePhase'];
  if (typeof H.projectUiState !== 'function') {
    assert('C0 projectUiState exported', false, 'not exported — the ledger is back to being inline prose');
  } else {
    const st = { ok: true, hp: 100, dead: false, overlays: [], camera: { x: 1, y: 2, z: 3 }, player: { x: 4, y: 5, z: 6 }, camDist: 7.99, camPitchDeg: 14.1, wantedCamDist: 7.4, springSettled: true, tier: 'low', urlTier: null, forma: { placed: 111, visible: 222 }, gamePhase: 'play', junkField: 'must-not-ride' };
    const rec = H.projectUiState(st);
    const keys = Object.keys(rec).sort();
    assert(`C1 ledger is exactly the pinned ${LEDGER.length}-name key set`, JSON.stringify(keys) === JSON.stringify(LEDGER.slice().sort()), keys.join(','));
    assert('C2 values pass through (camPitchDeg + forma are the seat/era detectors)', rec.camPitchDeg === 14.1 && rec.forma.visible === 222 && rec.springSettled === true, `pitch=${rec.camPitchDeg} forma=${JSON.stringify(rec.forma)} [FIXTURE INPUT, not a census]`);
    assert('C3 unknown fields do not ride the ledger', !('junkField' in rec), Object.keys(rec).includes('junkField') ? 'LEAKED' : 'clean');
    // C4 — WIRING, read from CODE only. A whole-file regex is prose-satisfiable: deleting the
    // real call and leaving `projectUiState(` in a comment kept this row GREEN (found
    // 2026-12-06, tools/prose_satisfiability_audit.py). Count only on a comment-stripped copy —
    // same conservative policy as the auditor (block comments + full-line //; trailing // kept,
    // under-stripping is the safe direction).
    const srcTxt = fs.readFileSync(path.join(__dirname, 'lib', 'harness.cjs'), 'utf8');
    const strippedCode = srcTxt.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    const calls = (strippedCode.match(/(?<!function )projectUiState\(/g) || []).length;
    const inlined = /\buiState\s*=\s*\{/.test(strippedCode);
    assert('C4 shot() CALLS projectUiState in CODE (comments stripped) and no inline ledger literal is written', calls >= 1 && !inlined, `calls=${calls} inline-copy-present=${inlined}`);
    // C5/C6 — BEHAVIOUR, not spelling: only executing the projector emits the stamp, and the
    // artifact choke point (ledgerProvenance, P0 tripwire in the telemetry assembly) flags any
    // ledger that did not come from it. Prose cannot satisfy either verdict.
    assert('C5 runtime ledger output carries the provenance stamp', rec._ledger === H.LEDGER_STAMP && !!H.LEDGER_STAMP, `_ledger=${rec._ledger}`);
    const inlineCopy = { name: 'sabotage-sim' }; // what a re-inlined writer produces: the fields, hand-enumerated, no stamp
    inlineCopy.uiState = {};
    for (const kk of LEDGER) if (kk !== '_ledger' && kk !== 'ok') inlineCopy.uiState[kk] = st[kk];
    const honest = [{ name: 'a', uiState: rec }, inlineCopy];
    const flagged = H.ledgerProvenance(honest);
    assert('C6 artifact choke point flags an unstamped (inline-shaped) ledger and clears a real one', flagged.length === 1 && flagged[0] === 'sabotage-sim', `flagged=${JSON.stringify(flagged)}`);
  }
}

console.log(`\n${failures ? 'DECISION PINS FAILED' : 'DECISION PINS HELD'}: ${failures} assertion(s) failed — a FAIL here means a decision paid for in this project was quietly undone`);
process.exit(failures ? 1 : 0);

#!/usr/bin/env node
/**
 * merge_gate.cjs — refuse-to-push guard (Director-side, earned 2026-12-06).
 *
 * Why: a register-fix push accidentally carried a commit whose subject literally said
 * "PUSH HELD FOR GATE-(b)" onto origin/main — descendants cannot push without ancestors.
 * Procedure without an executable check is a wish. This is the check.
 *
 * Usage:  node tools/merge_gate.cjs [remote/local-ref, default: origin/main..HEAD]
 * Exit 0 = clear to push. Exit 1 = a HELD marker found; push refused, names printed.
 */
const { execSync } = require('child_process');

const range = process.argv[2] || 'origin/main..HEAD';
// Subject-only matching with the git-revert "Revert " prefix stripped: a commit CARRYING a hold
// flags; a commit merely NARRATING someone's hold (incident reports, reverts quoting subjects)
// must not — learned the self-blocking way, when this guard refused its own introducing commit.
const HOLD_RE = /PUSH HELD|REHEARSED-LOCAL|AWAITING GATE|DO NOT PUSH|HELD FOR GATE/i;

let out;
try {
  out = execSync(`git log --format="%h%x09%B%x00" ${range}`, { encoding: 'utf8' });
} catch (e) {
  console.error(`merge_gate: git log failed for range ${range}: ${e.message}`);
  process.exit(2);
}
const held = out
  .split('\0')
  .map((b) => b.trim())
  .filter(Boolean)
  .filter((b) => {
    const subject = (b.split('\n')[0] || '').replace(/^Revert /, '');
    return HOLD_RE.test(subject);
  });

// Content-aware pass (earned by breach #2, 2026-12-06): conflict-marker TEXT can ride a
// replay/auto-merge into the tree as ordinary content — no subject says so, and no layer
// (tsc/build/claims) parses .py. Scan the tree that is about to be pushed.
let markerHits = '';
try {
  markerHits = execSync('git grep -lE "^(<<<<<<<|>>>>>>>|=======$)" HEAD -- src/ tools/ || true', { encoding: 'utf8' }).trim();
} catch (e) { /* grep exit 1 with no hits is the clean case */ }
if (markerHits) {
  console.error('merge_gate: REFUSED — conflict-marker TEXT present in the tree about to be pushed:');
  for (const f of markerHits.split('\n').filter(Boolean)) {
    const line = execSync(`git grep -nE "^(<<<<<<<|>>>>>>>|=======$)" HEAD -- ${f} | head -1 || true`, { encoding: 'utf8' }).trim().slice(0, 120);
    console.error('  ' + line);
  }
  console.error('Restore the clean file (git show <clean-sha>:<path>), py_compile any .py, re-commit.');
  process.exit(1);
}

if (held.length) {
  console.error(`merge_gate: REFUSED — ${held.length} commit(s) in ${range} carry a hold marker:`);
  for (const h of held) console.error('  ' + h.split('\n')[0].slice(0, 120));
  console.error('Land the gate result first; if the hold is obsolete, amend the marker away deliberately.');
  process.exit(1);
}
console.log(`merge_gate: clear — no hold markers in ${range}`);

// Repo sweep for playwright arg-slot misuse: waitForFunction(fn, {options}) instead of (fn, arg, {options}).
//
// SELF-TEST FIRST: the parser must flag the known-bad pre-fix helper (143b18a probes.cjs). A sweep that
// cannot see the class reports a false PASS, which is worse than no sweep — the first version of this
// scanner forgot to push the LAST top-level argument, so every 2-argument call looked clean and it
// printed "0 offenders" over a tree that held eight. The self-test is what makes the zero mean something.
//
// Default target is the WORKING TREE (that is what "is my tree clean" asks, and it is the state a merge
// commit swallows). `--ref <ref>` sweeps a ref instead, e.g. --ref origin/main.
//
// Usage: node repo_argslot_sweep.cjs [--ref origin/main]
const { execSync } = require('child_process');
const fs = require('fs');
const REPO = execSync('git rev-parse --show-toplevel').toString().trim();
const refArg = process.argv.indexOf('--ref');
const REF = refArg > -1 ? process.argv[refArg + 1] : null;
const show = (ref, p) => execSync(`git -C ${REPO} show ${ref}:"${p}" 2>/dev/null || true`,
  { maxBuffer: 1e8 }).toString();
const read = (p) => (REF ? show(REF, p) : fs.readFileSync(`${REPO}/${p}`, 'utf8'));

// Prose is not code. The first version scanned raw text and so flagged a DOC COMMENT describing the
// defect as a defect — the sweeper's own header line did it, which is how I found it: the tool exited 1
// on a functionally clean main, and a gate that fails on prose is a gate people route around. Full-line
// comments (`// …` and JSDoc ` * …`) are therefore blanked before scanning; executable demo arms are
// not, and stay reported (they are named in the output and excluded from the exit code by path).
// Known limit, stated rather than hidden: an INLINE trailing comment containing the pattern, or the
// pattern inside a template string, is still counted. Making that structural is a parser's job.
function stripLineComments(s) { return s.replace(/^[ \t]*(?:\/\/|\*)[^\n]*$/gm, ''); }

function scan(s) {
  s = stripLineComments(s);
  let i = 0, calls = 0, offenders = [];
  while ((i = s.indexOf('waitForFunction(', i)) !== -1) {
    let d = 1, j = i + 16; calls++; const a = []; let cur = '';
    while (j < s.length && d > 0) {
      const c = s[j];
      if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) { d--; if (!d) break; }
      if (c === ',' && d === 1) { a.push(cur); cur = ''; } else cur += c;
      j++;
    }
    a.push(cur);                         // the last top-level argument — the bug this scanner once had
    if (a.length > 1 && a[1].trim().startsWith('{')) offenders.push(a[1].trim().slice(0, 44));
    i = j + 1;
  }
  return { calls, offenders };
}

const self = scan(show('143b18a', 'tools/daytona/qa_fleet/probes.cjs'));
if (self.offenders.length !== 1) {
  console.log('SELF-TEST FAILED — parser cannot see the class, refusing to report a count:',
    JSON.stringify(self));
  process.exit(1);
}

const files = execSync(`git -C ${REPO} ls-tree -r --name-only ${REF || 'HEAD'} -- tools/ playtests/ ` +
  `| grep -E "[.](cjs|js|mjs)$"`, { maxBuffer: 1e8 }).toString().trim().split('\n');
let calls = 0, hits = [];
for (const f of files) { const r = scan(read(f)); calls += r.calls; for (const o of r.offenders) hits.push(`${f}  ${o}`); }
console.log(JSON.stringify({ target: REF ? `ref ${REF}` : 'working tree', self_test: 'known-bad flagged',
  files_scanned: files.length, waitForFunction_calls: calls, arg_slot_offenders: hits.length, hits }, null, 1));
process.exit(hits.filter((h) => !h.includes('wait_sig_proof')).length ? 1 : 0);

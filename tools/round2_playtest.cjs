#!/usr/bin/env node
'use strict';
/**
 * round2_playtest.cjs — Round-2 REGRESSION pass (docs/TEST_PLAN_ROUND1.md + report.md diff).
 *
 * Round 2 re-runs the SAME acceptance catalog that round 1 ran, so the reviewer can see which
 * findings were FIXED, which STILL FAIL, and anything that REGRESSED. Rather than duplicate the
 * driver, this thin wrapper spawns `round1_playtest.cjs --round 2 --out <dir>` (identical §A–§G
 * oracles, correctly-labelled report.md) and then diffs the fresh report against a baseline round
 * using lib/report.cjs parseReport()/diffResults()/renderDiffTable() — the machinery that flag was
 * built for.
 *
 * Usage
 *   node tools/round2_playtest.cjs
 *        [--root DIR] [--server-cmd CMD] [--url URL] [--no-server] [--audio-off]
 *        [--time-scale F] [--soak S] [--teleport] [--dry-run]        # passed straight to the run
 *        [--out DIR]              artifact dir for round 2  (default <root|repo>/playtests/round2)
 *        [--diff-round1 PATH]     round-1 report.md to compare against
 *                               (default: <out>/../round1/report.md, e.g. playtests/round1/report.md)
 *
 * If the round-1 baseline is missing the run still completes and prints the round-2 matrix on its
 * own (the plan's note: "may fail on --diff-round1 if round1 report missing" — we degrade, we do
 * not crash). Exit code = the child run's acceptance code (0 accepted · 1 tests failed · 2 evidence
 * degraded · 3 fatal), so this is usable directly in CI after round 1.
 */
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { parseReport, diffResults, renderDiffTable, readResultsJson, framingCheck } = require('./lib/report.cjs');

const HELP = `round2_playtest.cjs — re-run the acceptance catalog and diff vs round 1

  --out DIR          round-2 artifact dir      (default <repo>/playtests/round2)
  --root DIR         checkout to serve + measure (default the harness repo root = dir of tools/)
  --diff-round1 P    round-1 results.json or report.md to diff (default <out>/../round1/results.json)
  everything else (--server-cmd/--url/--no-server/--audio-off/--time-scale/--soak/
  --teleport/--dry-run/--max-frames) is forwarded verbatim to round1_playtest.cjs.`;

/**
 * Load a round's per-test results for diffing. Prefers the machine-readable results.json (stable
 * schema wow-round-results/1) and falls back to parsing the human report.md. `p` may be a directory
 * (round out dir) or a path to either results.json or report.md.
 */
function loadRound(p) {
  let dir = p;
  let explicitFile = null;
  const st = fs.existsSync(p) ? fs.statSync(p) : null;
  if (st && st.isFile()) explicitFile = p;
  else if (st && st.isDirectory()) dir = p;
  else {
    // path doesn't exist yet — treat as a dir and look for siblings
    dir = p;
  }
  const jsonCandidates = explicitFile && /\.json$/i.test(explicitFile) ? [explicitFile] : [path.join(dir, 'results.json')];
  for (const jc of jsonCandidates) {
    const r = readResultsJson(jc);
    if (r.found) return r;
  }
  const mdCandidates = explicitFile && /\.md$/i.test(explicitFile) ? [explicitFile] : [path.join(dir, 'report.md')];
  return parseReport(mdCandidates[0]);
}

/** All flags except the three round2 controls, forwarded to the child driver. */
function childArgs(rawArgv) {
  const controls = new Set(['--out', '--diff-round1', '--round', '--root']);
  const out = [];
  for (let i = 0; i < rawArgv.length; i++) {
    const a = rawArgv[i];
    if (controls.has(a)) {
      if (i + 1 < rawArgv.length && !String(rawArgv[i + 1]).startsWith('--')) i++; // skip its value
      continue;
    }
    if (/^--(out|diff-round1|round)=/.test(a)) continue; // inline form
    out.push(a);
  }
  return out;
}

function counts(results) {
  const c = { PASS: 0, FAIL: 0, SKIP: 0, BLOCKED: 0 };
  for (const [, r] of results) c[r.result] = (c[r.result] || 0) + 1;
  return c;
}

function runChild(driverPath, extraArgs) {
  return new Promise((resolve) => {
    const child = spawn('node', [driverPath, ...extraArgs], { stdio: 'inherit', cwd: process.cwd() });
    child.on('exit', (code, signal) => resolve({ code: code == null ? (signal ? 128 : 3) : code, signal }));
    child.on('error', (e) => {
      console.error('round2: failed to spawn', driverPath, e.message);
      resolve({ code: 3, signal: null, spawnError: e.message });
    });
  });
}

async function main() {
  const argvRaw = process.argv.slice(2);
  const argv = {};
  for (let i = 0; i < argvRaw.length; i++) {
    const a = argvRaw[i];
    if (a === '--help' || a === '-h') { console.log(HELP); return 0; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > -1) argv[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argvRaw.length && !String(argvRaw[i + 1]).startsWith('--')) argv[a.slice(2)] = argvRaw[++i];
      else argv[a.slice(2)] = true;
    }
  }

  // The repo/worktree root is the directory that CONTAINS tools/ (i.e. has package.json), NOT the
  // parent of the worktree — using '..','..' pointed round2 at the wrong checkout in an Orca worktree.
  const defaultRoot = path.resolve(__dirname, '..');
  const root = argv.root || defaultRoot;
  const outDir = path.resolve(argv.out || path.join(root, 'playtests', 'round2'));
  // Default baseline = the sibling round-1 dir; loadRound prefers its results.json then report.md.
  const baselineRef = argv['diff-round1'] || path.join(path.dirname(outDir), 'round1');

  fs.mkdirSync(outDir, { recursive: true });

  console.log(`round2: driver child → round1_playtest.cjs --round 2 --out ${outDir}`);
  console.log(`round2: baseline (round-1) → ${baselineRef}`);

  const driverPath = path.join(__dirname, 'round1_playtest.cjs');
  const extra = ['--round', '2', '--root', root, '--out', outDir, ...childArgs(argvRaw)];
  const child = await runChild(driverPath, extra);

  // --- the fresh round-2 results the child just wrote (results.json, else report.md) -----------
  const current = loadRound(outDir);
  if (!current.found) {
    console.error(`round2: no results.json/report.md at ${outDir} after the run — cannot build the matrix (exit ${child.code}).`);
    return child.code || 3;
  }
  const c = counts(current.results);
  console.log(`\nround2 matrix: ${c.PASS} PASS · ${c.FAIL} FAIL · ${c.SKIP} SKIP · ${c.BLOCKED || 0} BLOCKED (${current.results.size} rows) → ${outDir}/report.md`);

  // --- diff vs round 1 (prefer results.json, fall back to report.md) ----------------------------
  const base = fs.existsSync(baselineRef) ? loadRound(baselineRef) : null;
  if (base && base.found && base.results.size) {
    // ADOPTED RULE (Director 2026-12-05, from the harness-hardening pose card): compare
    // meta.poseFacts.forma.visible — NOT file names — before treating any still pair as
    // same-framing. A commit-graph difference says code COULD behave differently; it never says
    // what a frame contained. Three states: a run without a pose card is UNKNOWN, never assumed
    // equal (an absent field must be loud).
    const framing = framingCheck(base.meta, current.meta);
    console.log(`\nFRAMING CHECK: ${framing.state} — ${framing.why}`);
    const diff = diffResults(current.results, base);
    diff.framing = framing;
    const table = renderDiffTable(diff);
    console.log('\n' + table + '\n');
    const jsonPath = path.join(outDir, 'diff.json');
    try {
      fs.writeFileSync(jsonPath, JSON.stringify(diff, null, 2) + '\n');
      console.log(`round2: wrote ${jsonPath}`);
    } catch {}
    // append the diff into the round-2 report.md so the artifact carries the comparison
    const mdPath = path.join(outDir, 'report.md');
    try {
      const existing = fs.readFileSync(mdPath, 'utf8');
      if (!/## Round-2 vs Round-1 diff/.test(existing)) {
        fs.writeFileSync(mdPath, existing.replace(/\s*$/, '\n\n') + `\n\n## Round-2 vs Round-1 diff\n\n_(${current.path} vs ${base.path})_\n\n**FRAMING CHECK: ${framing.state}** — ${framing.why}\n\n\`\`\`\n${table}\n\`\`\`\n`);
        console.log(`round2: appended diff section to ${mdPath}`);
      }
    } catch (e) {
      console.error(`round2: could not append diff to report.md (${e.message})`);
    }
  } else {
    console.log(`round2: round-1 baseline unavailable at ${baselineRef} — printing matrix only (pass --diff-round1 <round1 dir or results.json> to compare).`);
  }

  console.log(`\nround2 done (child exit ${child.code}) → ${outDir}`);
  return child.code;
}

main()
  .then((code) => process.exit(code))
  .catch((e) => { console.error('ROUND2 HARNESS FATAL:', (e && e.stack) || e); process.exit(3); });

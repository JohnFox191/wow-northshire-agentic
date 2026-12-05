'use strict';
/**
 * report.cjs — the TEST_PLAN_ROUND1.md reporting layer:
 *   • Results registry  → one row per catalog test id (PASS | FAIL | SKIP(reason))
 *   • renderReport()    → report.md with (a) the per-test table (Appendix 3), (b) the Appendix 1
 *                         YAML findings schema (machine-readable), (c) real pixel metrics per shot,
 *                         (d) empty eyeball sections for the human reviewer
 *   • parseReport()     → reads a previous round's report.md (YAML first, markdown table fallback)
 *   • diffResults()     → PASS/FAIL comparison table used by `round2_playtest.cjs --diff-round1`
 *
 * Honesty rule: a finding block only ever describes something that was really observed; a test
 * that could not be run because the feature does not exist yet is SKIP with a skipReason of
 * `feature-missing: …` (never a fake PASS, never a crash).
 */
const fs = require('node:fs');
const path = require('node:path');
const { yamlScalar, yamlBlock, humanSize, readTextSafe } = require('./util.cjs');

const RESULTS = ['PASS', 'FAIL', 'SKIP', 'BLOCKED', 'UNMEASURED'];

class Results {
  constructor({ round = 1, log = console.log } = {}) {
    this.round = round;
    this.log = log;
    this.order = [];
    this.map = new Map();
  }

  /**
   * @param {string} id catalog id, e.g. T-C6
   * @param {object} r  {result, sev, title, skipReason, repro, expected, actual, evidence[],
   *                      visualNote, data, manual, harnessNote}
   */
  record(id, r = {}) {
    const prev = this.map.get(id);
    const row = {
      id,
      result: RESULTS.includes(r.result) ? r.result : r.result ? 'FAIL' : 'FAIL',
      severity: r.severity || (prev && prev.severity) || 'P2',
      title: r.title || (prev && prev.title) || id,
      skipReason: r.skipReason || (r.result === 'SKIP' ? 'skipped' : ''),
      repro: r.repro || (prev && prev.repro) || '',
      expected: r.expected || (prev && prev.expected) || '',
      actual: r.actual != null ? String(r.actual) : (prev && prev.actual) || '',
      evidence: (r.evidence && r.evidence.length ? r.evidence : (prev && prev.evidence) || []).slice(0, 6),
      visualNote: r.visualNote != null ? r.visualNote : (prev && prev.visualNote) || '',
      data: r.data != null ? r.data : (prev && prev.data) || null,
      manual: !!r.manual || !!(prev && prev.manual),
      // NOT-ENFORCEABLE flag: the row could not be measured by its oracle and REQUIRES human eyes.
      // It must never be laundered into a "FIXED" verdict by the round-2 auto-diff.
      notEnforceable: r.notEnforceable != null ? !!r.notEnforceable : !!(prev && prev.notEnforceable),
      atSec: r.atSec != null ? r.atSec : (prev && prev.atSec) || null,
    };
    if (!this.map.has(id)) this.order.push(id);
    this.map.set(id, row);
    const tag = row.result === 'PASS' ? 'PASS ' : row.result === 'SKIP' ? 'SKIP ' : row.result === 'UNMEASURED' ? 'UNMSR' : row.result === 'BLOCKED' ? 'BLK ' : 'FAIL ';
    this.log(`${tag} ${id.padEnd(6)} [${row.severity}] ${row.title}${row.result !== 'PASS' ? ` — ${row.skipReason || row.actual || row.result}` : ''}`);
    return row;
  }

  pass(id, patch = {}) {
    return this.record(id, { ...patch, result: 'PASS' });
  }
  fail(id, patch = {}) {
    return this.record(id, { ...patch, result: 'FAIL' });
  }
  skip(id, reason, patch = {}) {
    return this.record(id, { ...patch, result: 'SKIP', skipReason: reason });
  }
  /** B26 #3: a rate/event oracle whose required input was absent (no telemetry, no frames, page dead). */
  unmeasured(id, reason, patch = {}) {
    return this.record(id, { ...patch, result: 'UNMEASURED', skipReason: reason });
  }
  get(id) {
    return this.map.get(id) || null;
  }
  list() {
    return this.order.map((id) => this.map.get(id));
  }
  counts() {
    const c = { PASS: 0, FAIL: 0, SKIP: 0, BLOCKED: 0, UNMEASURED: 0, total: 0, P0: { PASS: 0, FAIL: 0, SKIP: 0, BLOCKED: 0, UNMEASURED: 0 }, P1: { PASS: 0, FAIL: 0, SKIP: 0, BLOCKED: 0, UNMEASURED: 0 }, P2: { PASS: 0, FAIL: 0, SKIP: 0, BLOCKED: 0, UNMEASURED: 0 } };
    for (const r of this.list()) {
      c.total++;
      c[r.result] = (c[r.result] || 0) + 1;
      const b = c[r.severity] || null;
      if (b) b[r.result] = (b[r.result] || 0) + 1;
    }
    return c;
  }
  /** Missing catalog rows the plan expects — reported honestly as BLOCKED (never silently absent). */
  expectAll(ids) {
    const missing = ids.filter(({ id }) => !this.map.has(id));
    for (const { id, severity, title } of missing) {
      this.record(id, { result: 'BLOCKED', severity, title: title || id, skipReason: 'phase never executed (harness abort or earlier failure)', actual: 'no result recorded' });
    }
    return missing.length;
  }
}

/** Sequential R<round>-NNN finding entries per Appendix 1 (non-PASS results + harness notes). */
function buildFindings({ round, results, extra = [] }) {
  const out = [];
  let n = 0;
  const nid = () => `R${round}-${String(++n).padStart(3, '0')}`;
  for (const r of results.list()) {
    if (r.result === 'PASS') continue;
    out.push({
      id: nid(),
      test: r.id,
      severity: r.severity,
      result: r.result,
      skipReason: r.result === 'SKIP' || r.result === 'BLOCKED' ? r.skipReason : '',
      title: r.title,
      repro: r.repro || defaultRepro(r),
      expected: r.expected || '',
      actual: r.actual || r.skipReason || '',
      evidence: r.evidence || [],
      visualNote: r.visualNote || '',
      manual: r.manual || false,
    });
  }
  for (const e of extra) {
    out.push({
      id: nid(),
      test: e.test || 'HARNESS',
      severity: e.severity || 'P2',
      result: e.result || 'FAIL',
      skipReason: e.skipReason || '',
      title: e.title,
      repro: e.repro || 'see harness.log',
      expected: e.expected || '',
      actual: e.actual || e.detail || '',
      evidence: e.evidence || [],
      visualNote: e.visualNote || '',
      manual: !!e.manual,
    });
  }
  return out;
}

function defaultRepro(r) {
  return `1. run tools/round${r.round || 1}_playtest.cjs (boot + scripted walkthrough)\n2. reach the state '${r.title}'\n3. evaluate the ${r.id} oracle`;
}

// ------------------------------------------------------------------ YAML rendering
function renderRunBlock(run) {
  const L = [];
  L.push('run:');
  L.push(`  round: ${run.round}`);
  L.push(`  date: ${yamlScalar(run.date)}`);
  L.push(`  buildCommit: ${yamlScalar(run.buildCommit)}`);
  L.push(`  url: ${yamlScalar(run.url)}`);
  L.push(`  webglRenderer: ${yamlScalar(run.webglRenderer)}`);
  L.push(`  fps: { idleMean: ${num(run.fps && run.fps.idleMean)}, playMean: ${num(run.fps && run.fps.playMean)}, p10: ${num(run.fps && run.fps.p10)}, sampleMs: ${num(run.fps && run.fps.sampleMs)} }`);
  L.push(`  errors: { console: ${yamlFlow(run.errors && run.errors.console)}, page: ${yamlFlow(run.errors && run.errors.page)}, network: ${yamlFlow(run.errors && run.errors.network)} }`);
  const c = run.counters || {};
  L.push(`  counters: { kills: ${num(c.kills)}, questsTurnedIn: ${yamlFlow(c.questsTurnedIn)}, levelReached: ${num(c.levelReached)}, swingMedianMs: ${num(c.swingMedianMs)} }`);
  L.push(`  durationSec: ${num(run.durationSec)}`);
  L.push(`  timeScale: ${num(run.timeScale)}`);
  L.push(`  exitIntent: ${yamlScalar(run.exitIntent)}`);
  if (run.notes && run.notes.length) L.push(`  notes: ${yamlFlow(run.notes)}`);
  return L;
}

function renderFindingsBlock(findings) {
  const L = ['findings:'];
  if (!findings.length) {
    L.push('  []');
    return L;
  }
  for (const f of findings) {
    L.push(`  - id: ${yamlScalar(f.id)}`);
    L.push(`    test: ${yamlScalar(f.test)}`);
    L.push(`    severity: ${yamlScalar(f.severity)}`);
    L.push(`    result: ${yamlScalar(f.result)}`);
    L.push(`    skipReason: ${yamlScalar(f.skipReason)}`);
    L.push(`    title: ${yamlScalar(f.title)}`);
    L.push(`    repro: ${/[\r\n]/.test(f.repro) ? yamlBlock(f.repro, 8) : yamlScalar(f.repro)}`);
    L.push(`    expected: ${yamlScalar(f.expected)}`);
    L.push(`    actual: ${yamlScalar(f.actual)}`);
    L.push(`    evidence: ${yamlFlow(f.evidence)}`);
    L.push(`    visualNote: ${yamlScalar(f.visualNote)}`);
    if (f.manual) L.push('    manualFallback: true');
  }
  return L;
}

const num = (v) => (v === null || v === undefined || Number.isNaN(v) ? 0 : typeof v === 'number' ? +v.toFixed(2) : yamlScalar(v));
function yamlFlow(arr) {
  if (!Array.isArray(arr) || !arr.length) return '[]';
  return '[' + arr.slice(0, 12).map((v) => (typeof v === 'object' ? yamlScalar(JSON.stringify(v)) : yamlScalar(v))).join(', ') + ']';
}

// ------------------------------------------------------------------ report.md
function renderReport({ round, meta, results, extraFindings, phases, shots, telemetry, baseline }) {
  const findings = buildFindings({ round, results, extra: extraFindings || [] });
  const counts = results.counts();
  const L = [];
  L.push(`# Round ${round} acceptance playtest — ${meta.url}`);
  L.push('');
  L.push(`- Run **${meta.startedAt}** → ${meta.finishedAt} (${meta.durationSec}s wall, time-scale ${meta.timeScale})`);
  L.push(`- Build \`${meta.git.commit}\` on \`${meta.git.branch}\` (root \`${meta.root}\`${meta.git.dirty >= 0 ? `, ${meta.git.dirty} dirty` : ''})`);
  L.push(`- Server \`${meta.serverCmd}\` · Chromium headless SwiftShader · WebGL2 \`${meta.webglRenderer || 'UNKNOWN'}\``);
  L.push(`- Harness \`${meta.harness}\` · artifacts \`${meta.outDir}\` · exit intent \`${meta.exitIntent}\` · teleports used: ${meta.teleportUsed}`);
  L.push(`- Video \`${telemetry.video && telemetry.video.ok ? `${telemetry.video.human} @ ${telemetry.video.fps}fps, ${telemetry.video.frames} frames, crf ${telemetry.video.crf}, ${telemetry.video.durationSec}s playback` : 'FAILED'}\` · contact sheet \`${telemetry.contactSheet && telemetry.contactSheet.ok ? humanSize(telemetry.contactSheet.bytes) : 'FAILED'}\``);
  L.push(`- Screenshots ${shots.filter((s) => s.bytes > 0).length} · console errors ${(telemetry.errors && telemetry.errors.console.length) || 0} · page errors ${(telemetry.errors && telemetry.errors.page.length) || 0} · failed requests ${(telemetry.errors && telemetry.errors.network.length) || 0}`);
  L.push('');
  L.push('## 1. Acceptance catalog (one line per test id — TEST_PLAN_ROUND1.md)');
  L.push('');
  L.push('| test | sev | result | title | evidence |');
  L.push('|---|---|---|---|---|');
  for (const r of results.list()) {
    const mark = r.result === 'PASS' ? '✅ PASS' : r.result === 'SKIP' ? `⏭ SKIP` : r.result === 'BLOCKED' ? '🚧 BLOCKED' : r.result === 'UNMEASURED' ? '⚠️ UNMEASURED' : '❌ FAIL';
    L.push(`| ${r.id} | ${r.severity} | ${mark} | ${String(r.title).replace(/\|/g, '/')} | ${(r.evidence || []).join(', ').replace(/\|/g, '/') || '—'} |`);
  }
  L.push('');
  L.push('## 2. Rollup');
  L.push('');
  L.push(`- Total catalog rows executed: **${counts.total}** — PASS ${counts.PASS} · FAIL ${counts.FAIL} · SKIP ${counts.SKIP} · BLOCKED ${counts.BLOCKED || 0}`);
  L.push(`- **P0 gate:** ${(counts.P0 && counts.P0.PASS) || 0} PASS / ${(counts.P0 && counts.P0.FAIL) || 0} FAIL / ${(counts.P0 && counts.P0.SKIP) || 0} SKIP → ${meta.p0Verdict}`);
  L.push(`- P1: ${(counts.P1 && counts.P1.PASS) || 0}/3 · P2: ${(counts.P2 && counts.P2.PASS) || 0} pass (P2 never blocks the round)`);
  L.push(`- Round verdict: **${meta.roundVerdict}**`);
  if (meta.harnessNotes && meta.harnessNotes.length) {
    L.push('- Harness-side notes:');
    for (const n of meta.harnessNotes) L.push(`  - ${n}`);
  }
  L.push('');
  L.push('## 3. Findings (Appendix 1 schema — machine-readable)');
  L.push('');
  L.push('```yaml');
  L.push(...renderRunBlock(meta.run));
  L.push(...renderFindingsBlock(findings));
  L.push('```');
  L.push('');

  L.push('## 4. Evidence shots (pixel numbers are real ImageMagick measurements of these files)');
  L.push('');
  L.push('| shot | size | gray σ (full) | σ (upper band) | σ (sky 1280×140) | colour oracles | phase |');
  L.push('|---|---|---|---|---|---|---|');
  for (const s of shots) {
    const m = s.metrics || {};
    const f = m.full ? m.full.stddev.toFixed(1) : '?';
    const b = m.band ? m.band.stddev.toFixed(1) : '?';
    const sk = m.sky ? m.sky.stddev.toFixed(1) : '?';
    const cols = m.colors && Object.keys(m.colors).length ? Object.entries(m.colors).map(([k, v]) => `${k}=${v}px`).join(' ') : '—';
    L.push(`| ${s.name} | ${humanSize(s.bytes)}${s.failed ? ' (FAILED)' : ''} | ${f} | ${b} | ${sk} | ${cols} | ${s.phase || ''} |`);
  }
  L.push('');
  L.push('## 5. Phase log');
  L.push('');
  L.push('| phase | status | t+start | dur | note |');
  L.push('|---|---|---|---|---|');
  for (const p of phases || []) L.push(`| ${p.name} | ${p.status} | ${p.atSec}s | ${p.durSec}s | ${String(p.note || '').replace(/\|/g, '/').slice(0, 160)} |`);
  L.push('');

  L.push('## 6. Gameplay telemetry (game EventBus + state probes)');
  L.push('');
  L.push('```json');
  L.push(JSON.stringify(telemetry.gameplay || {}, null, 2));
  L.push('```');
  L.push('');
  L.push('### Counters read from the bus (`__rec`)');
  L.push('');
  L.push('```');
  for (const [k, v] of Object.entries((telemetry.recCounts) || {})) L.push(`${k}: ${v}`);
  L.push('```');
  if (telemetry.chatLines && telemetry.chatLines.length) {
    L.push('');
    L.push('### Chat / combat log tail');
    L.push('');
    L.push('```');
    for (const line of telemetry.chatLines) L.push(line);
    L.push('```');
  }
  L.push('');

  if (baseline) {
    L.push(`## 7. Auto-diff vs \`${baseline.path}\``);
    L.push('');
    L.push('| test | round ' + (baseline.baselineRound || 1) + ' | this round | verdict |');
    L.push('|---|---|---|---|');
    for (const row of baseline.rows) L.push(`| ${row.id} | ${row.baseline} | ${row.current} | ${row.verdict} |`);
    L.push('');
    L.push(`**${baseline.summary}**`);
    L.push('');
  }

  L.push('---');
  L.push('');
  L.push(`# Human review — visual critique (fill in, then write docs/REVIEW_ROUND_${round}.md)`);
  L.push('');
  L.push('Read `contact_sheet.jpg` and every shot below WITH YOUR EYES. Describe what is ACTUALLY');
  L.push('visible before judging. Compare against `docs/references/` and lore §7 (palette) / §8 (HUD).');
  L.push('');
  for (const s of shots.filter((x) => x.bytes > 0)) {
    L.push(`## ${s.name}  \`${humanSize(s.bytes)}\` @ phase \`${s.phase || '?'}\``);
    L.push('');
    L.push('- **What is visible:** ');
    L.push('- **Art direction vs reference:** ');
    L.push('- **HUD / legibility:** ');
    L.push('- **Severity + fix idea:** ');
    L.push('');
  }
  L.push('## Overall verdict');
  L.push('');
  L.push('- M0/M1 bar met (≥10 FPS SwiftShader, ≤140 draw calls, quest chain to L2, verbatim lore)? ');
  L.push('- Top 3 things to fix next round: ');
  L.push('');
  return { markdown: L.join('\n'), findings };
}

// ------------------------------------------------------------------ parsing a previous round
/**
 * Reads a previous report.md: prefers the Appendix-1 YAML fence, falls back to the markdown
 * catalog table. Returns { round, url, findings[], results: Map(id → {result, severity, title}) }.
 */
function parseReport(mdPath) {
  const txt = readTextSafe(mdPath, '');
  const out = { path: mdPath, found: !!txt, round: null, url: '', findings: [], results: new Map(), run: {} };
  if (!txt) return out;
  const rm = /#\s*Round\s+(\d+)/i.exec(txt);
  if (rm) out.round = Number(rm[1]);
  const um = /acceptance playtest\s*[—-]\s*(\S+)/i.exec(txt);
  if (um) out.url = um[1];

  const fence = /```yaml\n([\s\S]*?\n)```/.exec(txt);
  if (fence && /^findings:/m.test(fence[1])) out.findings = parseYamlFindings(fence[1]);
  for (const f of out.findings) {
    if (f.test && f.test !== 'HARNESS') out.results.set(f.test, { result: f.result, severity: f.severity, title: f.title });
  }
  // the catalog table is the authoritative per-test list (PASSes are not in the YAML)
  for (const m of txt.matchAll(/^\|\s*(T-[A-Z][0-9]+)\s*\|\s*(P[0-2])\s*\|\s*(?:[^\p{L}\p{P}\s]*)\s*(PASS|FAIL|SKIP|BLOCKED|UNMEASURED)\b/gmu)) {
    out.results.set(m[1], { result: m[3], severity: m[2], title: out.results.get(m[1]) ? out.results.get(m[1]).title : '' });
  }
  const runBlock = /^run:\n((?:[ ]{2}\S.*\n?)*)/m.exec(txt);
  if (runBlock) {
    for (const line of runBlock[1].split('\n')) {
      const m = /^ {2}(\w+):\s*(.*)$/.exec(line);
      if (m) out.run[m[1]] = m[2].trim();
    }
  }
  return out;
}

/** Minimal reader for the exact YAML shape renderReport() emits (block scalars + flow lists). */
function parseYamlFindings(block) {
  const lines = block.split('\n');
  const start = lines.findIndex((l) => /^findings:/.test(l));
  if (start < 0) return [];
  const out = [];
  let cur = null;
  let mode = null; // 'repro' while inside a block scalar
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\S/.test(line)) break; // left the findings block
    const entry = /^ {2}- id:\s*(.*)$/.exec(line);
    if (entry) {
      cur = { id: stripQuote(entry[1]), test: '', severity: '', result: '', skipReason: '', title: '', repro: '', expected: '', actual: '', evidence: [], visualNote: '' };
      out.push(cur);
      mode = null;
      continue;
    }
    if (!cur) continue;
    const blockKey = /^ {4}(repro|expected|actual|title|visualNote):\s*\|\s*$/.exec(line);
    if (blockKey) {
      mode = blockKey[1];
      cur[mode] = '';
      continue;
    }
    if (mode) {
      if (/^ {6,}/.test(line) || line.trim() === '') {
        cur[mode] += (cur[mode] ? '\n' : '') + line.replace(/^ {6}/, '');
        continue;
      }
      mode = null;
    }
    const kv = /^ {4}(\w+):\s*(.*)$/.exec(line);
    if (kv) {
      const key = kv[1];
      const raw = kv[2].trim();
      if (key === 'evidence') cur.evidence = parseFlow(raw);
      else if (key in cur) cur[key] = stripQuote(raw);
    }
  }
  for (const f of out) if (f.repro) f.repro = f.repro.replace(/\s+$/, '');
  return out.filter((f) => f.id);
}

function parseFlow(raw) {
  const inner = /^\[(.*)\]$/.exec(raw);
  if (!inner) return raw ? [stripQuote(raw)] : [];
  const body = inner[1].trim();
  if (!body) return [];
  return body.split(/,\s*(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(stripQuote).filter(Boolean);
}

function stripQuote(s) {
  const t = String(s == null ? '' : s).trim();
  if (/^".*"$/.test(t)) {
    try {
      return JSON.parse(t);
    } catch {
      return t.slice(1, -1);
    }
  }
  return t;
}

/** Comparison rows: what got fixed, what still fails, what regressed, what is new. */
function diffResults(current, baseline) {
  const asMap = current instanceof Map ? current : null;
  const get = (id) => (asMap ? asMap.get(id) : current.get(id));
  const all = asMap ? [...asMap.keys()].map((id) => ({ id, ...asMap.get(id) })) : current.list();
  const rows = [];
  const baseRows = [...baseline.results.entries()];
  for (const [id, b] of baseRows) {
    const c = get(id);
    const wasOk = b.result === 'PASS';
    const isOk = c && c.result === 'PASS';
    const unmeasuredNow = c && (c.result === 'UNMEASURED' || c.result === 'BLOCKED' || c.result === 'SKIP');
    let verdict;
    if (wasOk && isOk) verdict = 'STILL PASS';
    // B2 lesson (Director, 2026-12-05): a flip to PASS is only a FIX if the new PASS is a real
    // measurement. Rows flagged NOT-ENFORCEABLE/manual never launder a guess into "FIXED ✅";
    // they demand eyes. And "we could not measure this round" is NOT "still failing" — it is
    // its own verdict so a reader never infers a game state that was never observed.
    else if (!wasOk && isOk && (c.notEnforceable || c.manual)) verdict = 'NEEDS EYES 👁 (not a fix)';
    else if (!wasOk && isOk) verdict = 'FIXED ✅';
    else if (wasOk && c && !isOk && unmeasuredNow) verdict = 'MEASUREMENT LOST ⚠';
    else if (wasOk && !isOk && !c) verdict = 'NOT RE-TESTED';
    else if (wasOk && c && !isOk) verdict = 'REGRESSED ❌';
    else if (!c) verdict = 'NOT RE-TESTED';
    else if (unmeasuredNow) verdict = 'NO MEASUREMENT ⚠ (not fixed)';
    else verdict = 'STILL FAILING';
    rows.push({ id, baseline: b.result, current: c ? c.result : '—', verdict, severity: (c && c.severity) || b.severity });
  }
  for (const r of all) {
    if (!baseline.results.has(r.id)) rows.push({ id: r.id, baseline: '—', current: r.result, verdict: 'NEW TEST', severity: r.severity });
  }
  const fixed = rows.filter((r) => r.verdict.startsWith('FIXED')).length;
  const still = rows.filter((r) => r.verdict === 'STILL FAILING').length;
  const regressed = rows.filter((r) => r.verdict.startsWith('REGRESSED')).length;
  const newTests = rows.filter((r) => r.verdict === 'NEW TEST').length;
  return {
    rows,
    path: baseline.path,
    baselineRound: baseline.round,
    summary: `${fixed} fixed · ${still} still failing · ${regressed} regressed · ${newTests} new tests`,
    fixed,
    still,
    regressed,
    newTests,
  };
}

/** Console PASS/FAIL table for --diff-round1 (fixed width, paste-friendly). */
function renderDiffTable(diff) {
  const w = { id: 8, base: 9, cur: 9, verdict: 18, sev: 4 };
  const pad = (s, n) => String(s == null ? '' : s).padEnd(n).slice(0, n);
  const L = [];
  L.push(`diff vs round ${diff.baselineRound || 1} — ${diff.path}`);
  L.push(pad('TEST', w.id) + pad('ROUND1', w.base) + pad('ROUND2', w.cur) + pad('SEV', w.sev) + 'VERDICT');
  L.push('-'.repeat(w.id + w.base + w.cur + w.sev + w.verdict));
  for (const r of diff.rows) {
    L.push(pad(r.id, w.id) + pad(r.baseline, w.base) + pad(r.current, w.cur) + pad(r.severity, w.sev) + r.verdict);
  }
  L.push('-'.repeat(w.id + w.base + w.cur + w.sev + w.verdict));
  L.push(diff.summary);
  return L.join('\n');
}

function writeReportFiles({ outDir, round, meta, results, extraFindings, phases, shots, telemetry, baseline }) {
  const { markdown, findings } = renderReport({ round, meta, results, extraFindings, phases, shots, telemetry, baseline });
  const mdPath = path.join(outDir, 'report.md');
  fs.writeFileSync(mdPath, markdown);
  return { reportPath: mdPath, findings };
}

// ------------------------------------------------------------------ machine-readable results.json
/**
 * The stable, machine-readable results contract the Daytona fleet + `round2 --diff-round1` rely on.
 * (documented verbatim in docs/HARNESS_READINESS.md). Unlike report.md (human markdown) and
 * telemetry.json (huge, unversioned), results.json is small, versioned and diff-stable.
 *
 * schema "wow-round-results/1":
 * {
 *   schema: "wow-round-results/1",
 *   round: int, exitIntent: str, exitCode: int,
 *   startedAt: iso, finishedAt: iso, durationSec: num, timeScale: num, dryRun: bool,
 *   buildCommit: str, branch: str, root: str, url: str, serverCmd: str, webglRenderer: str,
 *   p0: { total:int, bad:int, met:bool },
 *   counts: { total:int, PASS,FAIL,SKIP,BLOCKED, P0:{PASS,FAIL,SKIP,BLOCKED}, P1:{…}, P2:{…} },
 *   evidence: { video:bool, videoBytes:int, contactSheet:bool, namedShots:int, ok:bool },
 *   fps: { idleMean:num|null, playMean:num|null, p10:num|null },
 *   errors: { console:int, page:int, network:int },
 *   counters: { kills:int, levelReached:int, swings:int, loot:int, questsTurnedIn:[str], questsAccepted:[str] },
 *   teleportsUsed: int,
 *   tests: [ { id, severity, title, result, expected, actual, skipReason, evidence:[str], atSec:num|null } ],
 *   harnessNotes: [str]
 * }
 */
function buildResultsJson({ round, meta, results, telemetry }) {
  const t = telemetry || {};
  const rc = results.counts();
  const fpsW = t.fpsWindows || {};
  const counters = t.counters || (meta.run && meta.run.counters) || {};
  return {
    schema: 'wow-round-results/1',
    round,
    exitIntent: meta.exitIntent,
    exitCode: typeof t.exitCode === 'number' ? t.exitCode : null,
    startedAt: meta.startedAt,
    finishedAt: meta.finishedAt,
    durationSec: meta.durationSec,
    timeScale: meta.timeScale,
    dryRun: !!t.dryRun,
    buildCommit: meta.git && meta.git.commit,
    branch: meta.git && meta.git.branch,
    // Build class per the container-wide SHA/build-class policy: verdicts are meant to be produced on
    // a merged SHA; a feature-branch build is labelled so nobody mistakes a lane artifact for a merge.
    buildClass: (() => { const b = (meta.git && meta.git.branch) || ''; if (b === 'main' || b === 'master') return 'merged-SHA'; return meta.git && meta.git.commit ? 'branch-build' : 'lane-bundle'; })(),
    root: meta.root,
    url: meta.url,
    bootUrl: meta.bootUrl || meta.url || '',
    serverCmd: meta.serverCmd,
    webglRenderer: meta.webglRenderer,
    p0: { total: (t.p0Gate && t.p0Gate.total) || 0, bad: (t.p0Gate && t.p0Gate.bad) || 0, met: !!(t.p0Gate && t.p0Gate.met), unmeasured: (t.p0Gate && t.p0Gate.unmeasured) || 0 },
    precondition: t.precondition || null,
    sabotageTap: !!(t.sabotageTap || meta.sabotageTap),
    sabotageDeath: !!(t.sabotageDeath || meta.sabotageDeath),
    // poseFacts must survive the projection or framingCheck() sees UNKNOWN forever — the same
    // field-drop bug class the sabotage artifact caught in the telemetry shots projection.
    poseFacts: meta.poseFacts || null,
    sentinels: t.sentinels || [], seamGaps: (t.seamGaps || []).length,
    counts: rc,
    evidence: t.evidence || { video: false, videoBytes: 0, contactSheet: false, namedShots: 0, ok: false },
    fps: { idleMean: fpsW.idleMean != null ? fpsW.idleMean : null, playMean: fpsW.playMean != null ? fpsW.playMean : null, p10: fpsW.p10 != null ? fpsW.p10 : null },
    errors: { console: ((t.errors && t.errors.console) || []).length, page: ((t.errors && t.errors.page) || []).length, network: ((t.errors && t.errors.network) || []).length },
    counters: {
      kills: counters.kills || 0,
      levelReached: counters.levelReached || 0,
      swings: counters.swings || 0,
      loot: counters.loot || 0,
      questsTurnedIn: counters.questsTurnedIn || [],
      questsAccepted: counters.questsAccepted || [],
    },
    teleportsUsed: (t.teleportUsed && t.teleportUsed.length) || 0,
    tests: results.list().map((r) => ({
      id: r.id,
      severity: r.severity,
      title: r.title,
      result: r.result,
      expected: r.expected || '',
      actual: r.actual || '',
      skipReason: r.skipReason || '',
      evidence: (r.evidence || []).slice(0, 6),
      atSec: r.atSec != null ? r.atSec : null,
      notEnforceable: !!r.notEnforceable,
      data: r.data != null ? r.data : null,
    })),
    harnessNotes: (meta.harnessNotes || []).slice(0, 80),
  };
}

function writeResultsJson({ outDir, round, meta, results, telemetry }) {
  const payload = buildResultsJson({ round, meta, results, telemetry });
  const p = path.join(outDir, 'results.json');
  fs.writeFileSync(p, JSON.stringify(payload, null, 2) + '\n');
  return { resultsPath: p, payload };
}

/**
 * Reads results.json into a diffResults()-compatible { found, round, path, results: Map }.
 * Returns { found:false } when absent/corrupt so callers fall back to parseReport().
 */

/** ADOPTED RULE (Director 2026-12-05): before treating any still pair across rounds as
 * same-framing, compare meta.poseFacts.forma.visible — NOT file names, NOT commit-graph diffs.
 * Three states by design: a run without the pose card is UNKNOWN (an absent field must be loud),
 * never silently equal. Unit-tested in tools/tests_smoke_tristate.cjs's sibling discipline: this
 * function is pure and returns {state, why}. */
function framingCheck(baseMeta, curMeta) {
  const f1 = (baseMeta && baseMeta.poseFacts) || null;
  const f2 = (curMeta && curMeta.poseFacts) || null;
  const desc = (f, m) => f ? `tier=${f.tier}${f.urlTier ? '(' + f.urlTier + ')' : ''} visible=${f.forma && f.forma.visible} build=${m && m.buildCommit ? String(m.buildCommit).slice(0, 7) : '?'}` : 'NO POSE CARD';
  if (!f1 || !f2) {
    return { state: 'UNKNOWN', why: `framing equality cannot be asserted: round1 ${f1 ? 'has' : 'LACKS'} a poseFacts card, round2 ${f2 ? 'has' : 'LACKS'} one — artifacts predating the card predate the rule; treat any still pair as UNVERIFIED framing, not same-framing` };
  }
  if (f1.forma && f2.forma && f1.forma.visible === f2.forma.visible && f1.tier === f2.tier) {
    return { state: 'SAME FRAMING', why: `forma.visible ${f1.forma.visible} == ${f2.forma.visible} at tier ${f1.tier} (builds ${(baseMeta.buildCommit || '?').slice(0, 7)} vs ${(curMeta.buildCommit || '?').slice(0, 7)} — different builds may still frame identically; THIS is what licenses visual diffing)` };
  }
  return { state: 'DIFFERENT FRAMING', why: `round1 [${desc(f1, baseMeta)}] vs round2 [${desc(f2, curMeta)}] — visual before/afters are NOT comparable as the same pose until a human reconciles the frames; verdict diffs on machine rows remain valid` };
}

function readResultsJson(p) {
  const txt = readTextSafe(p, '');
  const out = { path: p, found: false, round: null, results: new Map(), meta: null, summary: '' };
  if (!txt) return out;
  let obj;
  try {
    obj = JSON.parse(txt);
  } catch (e) {
    return out;
  }
  if (!obj || !Array.isArray(obj.tests)) return out;
  out.found = true;
  out.round = obj.round;
  out.meta = obj;
  for (const t of obj.tests) out.results.set(t.id, { result: t.result, severity: t.severity, title: t.title });
  const c = obj.counts || {};
  out.summary = `round ${obj.round}: ${c.PASS || 0} PASS · ${c.FAIL || 0} FAIL · ${c.SKIP || 0} SKIP · ${c.BLOCKED || 0} BLOCKED`;
  return out;
}

module.exports = { Results, buildFindings, renderReport, renderRunBlock, renderFindingsBlock, parseReport, parseYamlFindings, diffResults, renderDiffTable, writeReportFiles, buildResultsJson, writeResultsJson, readResultsJson, framingCheck };

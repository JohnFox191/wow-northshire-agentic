// Contract: node tools/qa/analyze_l2.cjs <URL> [args] -> prints the survivability tables from an evidence .jsonl so report numbers come from the artifact.
// From the gameplay-data lane (H-10 / HOOK-SNAP / spawn-band work, docs/GAMEPLAY_AUDIT.md 11i-11j).
// Reads the game through window.__WOW_DEBUG__ and, for spatial questions, window.__game.world
// (the shipped predicates) -- these never re-derive geometry, because a probe that recomputes
// the answer instead of asking the seam is how B38 was once closed falsely.
/** Reads l2_evidence.jsonl and prints the survivability table. Numbers come from the artifact. */
const fs = require('fs');
const lines = fs.readFileSync(process.argv[2] || 'l2_evidence.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const byRun = new Map();
for (const e of lines) { if (!byRun.has(e.run)) byRun.set(e.run, { pulls: [], phases: {}, skips: [] }); const r = byRun.get(e.run);
  if (e.type === 'pull') r.pulls.push(e);
  else if (e.type === 'phase') r.phases[e.phase] = e;
  else if (e.type === 'skip') r.skips.push(e);
  else if (e.type === 'run_end') r.end = e;
  else if (e.type === 'verdict') r.verdict = e;
  else if (e.type === 'death_resumed') r.deathEvents = (r.deathEvents || 0) + 1; }
const med = (a) => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
for (const [run, r] of [...byRun.entries()].sort((a, b) => a[0] - b[0])) {
  const gr = r.pulls.filter((p) => p.kind.startsWith('grind')); const cm = r.pulls.filter((p) => p.kind === 'vermin');
  const p = r.phases;
  console.log(`\n══ run ${run} ══`);
  console.log(`  A Threat Within : ${p.turnin_1 ? p.turnin_1.clicked + ' -> ' + p.turnin_1.threatWithinStatus : 'not turned in'}`);
  console.log(`  to Level 2      : ${p.to_level_2 ? `${p.to_level_2.kills} kills, ${p.to_level_2.simSeconds} sim-s (${p.to_level_2.wallSeconds} wall-s), hpMax ${p.to_level_2.hpMaxAtL2}, deaths ${p.to_level_2.deaths}` : 'NOT REACHED'}`);
  console.log(`  accept          : ${p.accept_camp ? p.accept_camp.via + ' | ' + JSON.stringify(p.accept_camp.dialogueOffered) : 'no'}`);
  console.log(`  camp            : ${p.camp ? `${p.camp.pulls} pulls, ${p.camp.simSeconds} sim-s, low HP ${p.camp.lowWaterHP}, deaths ${p.camp.deaths}, charges ${p.camp.chargesUsed}, dmg taken ${p.camp.totalDamageTaken}, max/pull ${p.camp.maxDamagePull}, med ${p.camp.medSim}s, max ${p.camp.maxSim}s, status ${p.camp.status}` : 'NOT RUN'}`);
  console.log(`  counter seen    : ${JSON.stringify(r.pulls.filter((x) => x.kind === 'vermin').map((x) => x.objective))}`);
  if (cm.length) {
    console.log(`  per vermin pull : ${JSON.stringify(cm.map((x) => ({ n: x.n || cm.indexOf(x) + 1, s: x.simSeconds, dt: x.damageTaken, dd: x.damageDealt, lo: x.hpMin, hp: x.hpAfter, ch: x.chargesUsed, d: x.dead, have: x.have })))}`);
    console.log(`  median dmg/pull : ${med(cm.map((x) => x.damageTaken))}   median sim-s/pull: ${med(cm.map((x) => x.simSeconds))}`);
  }
  console.log(`  turn-in         : ${p.turnin_2 ? JSON.stringify(p.turnin_2) : 'no'}`);
  console.log(`  verdict         : ${JSON.stringify(r.verdict || null)}   deaths resumed: ${r.deathEvents || 0}`);
  console.log(`  skips           : ${JSON.stringify(r.skips.map((s) => s.why + ' ' + (s.id || '')).slice(0, 6))}`);
  console.log(`  errors          : ${JSON.stringify((r.end && r.end.errs) || [])}`);
}

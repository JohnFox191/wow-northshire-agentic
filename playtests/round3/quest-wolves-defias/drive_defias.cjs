// drive_defias.cjs — CHAIN=defias mode stub for drive.cjs (Brotherhood of Thieves → Bounty on
// Garrick Padfoot: real accept at Willem, real thug kills + loots, the camp at the shack with the
// gang + Garrick's nameplate, the fight for the head, and both reward-choice turn-ins).
// Records a screencast and encodes playtest.mp4 (VIDEO=1).
// Why a stub exists: tools/daytona/run_playtest.py PARSES --scenario-env but its scenario() step
// runs `node /app/scenario.cjs <url> /app/artifacts` with no environment at all, so a sandboxed
// run cannot be told anything through env (proved 2026-12-06: two chains launched with
// --scenario-env CHAIN=… both came back as the default 'probe'). Locally, plain
// `node drive.cjs <url> <out>` still honours the env variables.
process.env.CHAIN = process.env.CHAIN || 'defias';
process.env.KILL_TARGET = process.env.KILL_TARGET || '2';
process.env.BUDGET_S = process.env.BUDGET_S || '215';
process.env.VIDEO = process.env.VIDEO || '1';
// the live census that proves src/content/wolvesDefias.ts actually installed
process.env.EXPECT_WOLVES = process.env.EXPECT_WOLVES || '12';
process.env.EXPECT_THUGS = process.env.EXPECT_THUGS || '8';
process.env.EXPECT_GARRICK_PACK = process.env.EXPECT_GARRICK_PACK || '2';
const fs = require('fs');
for (const c of ['/app/playtests/round3/quest-wolves-defias/drive.cjs', require('path').join(__dirname, 'drive.cjs')]) {
  if (fs.existsSync(c)) { require(c); break; }
}

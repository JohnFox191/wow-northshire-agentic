// drive_wolves.cjs — CHAIN=wolves mode stub for drive.cjs (Eagan Peltskinner → Wolves Across
// the Border: offer dialogue + `!` marker, real kills/loots, tracker, reward-choice turn-in).
// Why a stub exists: tools/daytona/run_playtest.py PARSES --scenario-env but its scenario() step
// runs `node /app/scenario.cjs <url> /app/artifacts` with no environment at all, so a sandboxed
// run cannot be told anything through env (proved 2026-12-06: two chains launched with
// --scenario-env CHAIN=… both came back as the default 'probe'). What the sandbox DOES receive is
// the uploaded file, so the mode travels inside the file that is uploaded. Locally, plain
// `node drive.cjs <url> <out>` still honours the env variables.
process.env.CHAIN = process.env.CHAIN || 'wolves';
process.env.KILL_TARGET = process.env.KILL_TARGET || '5';
process.env.BUDGET_S = process.env.BUDGET_S || '220';
// the live census that proves src/content/wolvesDefias.ts actually installed
process.env.EXPECT_WOLVES = process.env.EXPECT_WOLVES || '12';
process.env.EXPECT_THUGS = process.env.EXPECT_THUGS || '8';
process.env.EXPECT_GARRICK_PACK = process.env.EXPECT_GARRICK_PACK || '2';
const fs = require('fs');
for (const c of ['/app/playtests/round3/quest-wolves-defias/drive.cjs', require('path').join(__dirname, 'drive.cjs')]) {
  if (fs.existsSync(c)) { require(c); break; }
}

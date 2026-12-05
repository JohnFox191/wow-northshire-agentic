// drive_bandanas.cjs — CHAIN=defias PHASE=brotherhood: the first half of the Defias line.
// Walks A Threat Within for real (the gate), accepts Brotherhood of Thieves at Deputy Willem,
// kills and loots real Defias Thugs in the vineyards for Red Burlap Bandanas, photographs the
// tracker `Red Burlap Bandanas: n/8`, then turns it in with a Militia weapon row clicked.
// This is the run that records the video, so it stops before the camp: the Daytona scenario exec
// is killed at 240 s and a killed driver leaves no artifacts at all.
// Mode + budgets travel inside the file because run_playtest.py never passes --scenario-env.
process.env.CHAIN = 'defias';
process.env.PHASE = 'brotherhood';
process.env.VIDEO = '1';
process.env.BUDGET_S = '140';
process.env.HARD_S = '150';           // self-imposed deadline: write time before the 240 s kill
process.env.KILL_TARGET = '2';
process.env.EXPECT_WOLVES = '12';
process.env.EXPECT_THUGS = '8';
process.env.EXPECT_GARRICK_PACK = '2';
const fs = require('fs');
for (const c of ['/app/playtests/round3/quest-wolves-defias/drive.cjs', require('path').join(__dirname, 'drive.cjs')]) {
  if (fs.existsSync(c)) { require(c); break; }
}

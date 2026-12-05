// drive_bounty.cjs — CHAIN=defias PHASE=bounty: the second half of the Defias line.
// Opens Brotherhood of Thieves and closes it through the real Willem dialogue (the bandana grind
// itself is the PHASE=brotherhood run's evidence, so the count is filled with gm.addBag = the same
// LootSystem.grant a real corpse loot calls), takes Bounty on Garrick Padfoot at Level 5, flies to
// the vineyards, photographs Garrick's camp with its nameplates, kills Garrick + his one linked
// thug for real, loots the head off his corpse, and turns the bounty in with a reward row clicked.
// Mode + budgets travel inside the file because run_playtest.py never passes --scenario-env.
process.env.CHAIN = 'defias';
process.env.PHASE = 'bounty';
process.env.BUDGET_S = '165';
process.env.HARD_S = '175';           // self-imposed deadline: write time before the 240 s kill
process.env.KILL_TARGET = '0';
process.env.EXPECT_WOLVES = '12';
process.env.EXPECT_THUGS = '8';
process.env.EXPECT_GARRICK_PACK = '2';
const fs = require('fs');
for (const c of ['/app/playtests/round3/quest-wolves-defias/drive.cjs', require('path').join(__dirname, 'drive.cjs')]) {
  if (fs.existsSync(c)) { require(c); break; }
}

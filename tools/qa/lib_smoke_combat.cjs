// lib-only smoke: proves tools/qa/scenario_lib.cjs (the canonical helper copy) can
// drive a real combat run by itself, not just the embedded mirrors.
const L = require('/root/orca/workspaces/wow-northshire-agentic/qa-daytona/tools/qa/scenario_lib.cjs');
const URL_ = process.argv[2] || 'http://127.0.0.1:4299/';
const OUT = process.argv[3] || '/tmp/opencode/libsmoke';
(async () => {
  const t0 = Date.now();
  const { browser, page, errors } = await L.launch();
  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  const ready = await L.waitReady(page);
  const card = await L.dismissCard(page);
  await page.waitForTimeout(600);
  const phase = await L.waitForPlay(page);
  const tap = await L.busTap(page, ['combat.swing', 'combat.hit', 'mob.died', 'xp.gained', 'loot.acquired', 'chat']);
  const mob = await L.findMob(page, { kinds: ['timber_wolf', 'young_wolf'], name_re: 'wolf' });
  const st0 = await L.stateOf(page);
  const eng = await L.stepUpTo(page, mob, st0 && st0.player ? { x: st0.player.x, z: st0.player.z } : null, 3.2);
  await page.waitForTimeout(900);
  const framing = await L.frameTarget(page, mob);
  const shot = await L.snap(page, 'libsmoke_fight');
  const tgt = await L.targetMob(page, mob, 4);
  const aa = await L.ensureAutoAttack(page);
  const fps = await L.sampleFps(page, 9000);                 // clean 9 s window, no screenshot inside
  const counts = await L.busCounts(page);
  const floats = await L.floaterCount(page);
  const st1 = await L.stateOf(page);
  const summary = {
    lib_only: true, ok: !!(counts && counts['combat.swing'] > 0 && counts['combat.hit'] > 0 && errors.page.length === 0),
    ready, card, phase, bus_tapped: tap, mob: mob && { id: mob.id, kind: mob.kind, x: mob.x, z: mob.z },
    eng, framing, shot, target: tgt && { method: tgt.method, t: tgt.target && tgt.target.name + ':' + tgt.target.hp },
    aa: { presses: aa.digit1_presses, before: aa.auto_attack_before, after: aa.auto_attack_after },
    combat_fps: fps, bus_counts: counts, floaters: floats,
    stats_before: st0 && st0.stats, stats_after: st1 && st1.stats, errors, duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  L.writeTelemetry(OUT, summary);
  await browser.close().catch(() => {});
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => { console.log(JSON.stringify({ lib_only: true, ok: false, error: String((e && e.stack) || e) })); process.exit(1); });

// Contract: node tools/qa/press_style_probe.cjs <URL> [trials] -> measures how many synthetic keypresses a polled input actually sees: RAF sampling period, then press-vs-held trial counts on the auto-attack switch.
// From the gameplay-data lane (docs/GAMEPLAY_AUDIT.md 11k). Answers WHY a keybind row is red on a
// loaded host instead of guessing: the game reads keys by polling once per frame, so a synthetic
// press shorter than the frame gap can be lost without any defect in useAbility.
// Mechanism test for the GAME-KEY1 reds: is a sub-frame `page.keyboard.press` lost when the frame
// clock is starved, and does holding the key for >1 frame rescue it?
//
// Why this question: on the merged tip the row is red 3/3 with gcdAtFirstPress 1.1 and BOTH presses
// unresponsive, while key_focus_probe.cjs shows the very same toggle answering a real press with
// focus on BODY and the keydown observed at load 113. The code explains the difference: useAbility
// answers the switch before any cooldown gate (Combat.ts:613), so the only way a press can vanish is
// before it gets there -- the key is read by a per-frame poll (`if (inp.pressed(a.code))` in the
// update loop). playwright's keyboard.press() is a down+up inside ~20 ms; if two RAF polls are
// ~80 ms apart at 12 fps, the whole edge can fall between samples and the game legitimately never
// sees a key. Holding the key down for >1 frame cannot be missed by an edge poll.
//
// So: same page, same live GCD, two stimulus styles, and count how many actually flip the toggle.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
const URL0 = process.argv[2] || 'http://127.0.0.1:4173/';
const U = URL0 + (/nosave=1/.test(URL0) ? '' : '?nosave=1');
const TRIALS = Number(process.argv[3] || 6);
let __browser;
(async () => {
  const b = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-allow-origins=*'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto(U, { waitUntil: 'load' });
  await p.click('#boot-card .boot-go');
  await p.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === 'play', null, { timeout: 90000 });
  const code = await p.evaluate(() => {
    const a = window.__WOW_DEBUG__.gm.keys().find((x) => x.id === 'auto_attack');
    return a ? (a.code || a.keyCode) : 'Digit6';
  });
  // stand next to a mob and let auto-attack run a swing so the GCD is genuinely live for each trial
  await p.evaluate(() => {
    const D = window.__WOW_DEBUG__;
    const m = D.state().mobs.find((x) => (x.kind === 'timber_wolf' || x.kind === 'kobold_vermin') && x.alive);
    if (m) D.teleport(m.x - 1.4, m.z - 1.4, {});
  });
  await p.waitForTimeout(2500);

  const st = () => p.evaluate(() => {
    const s = window.__WOW_DEBUG__.state();
    return { auto: s.combat.autoAttack, gcd: +s.combat.gcd.toFixed(2), fps: s.perf && s.perf.fps, level: s.player.level, dead: s.player.dead };
  });
  const ensureGcdLive = async () => {
    for (let i = 0; i < 25; i++) { const s = await st(); if (s.gcd > 0.15) return s; await p.waitForTimeout(120); }
    return st();
  };

  const frame = await p.evaluate(async () => {
    const ds = []; let last = performance.now();
    await new Promise((res) => { let n = 0; const f = (t) => { ds.push(t - last); last = t; if (++n < 40) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    ds.sort((a, b) => a - b);
    return { medianMs: +ds[Math.floor(ds.length / 2)].toFixed(1), worstMs: +ds[ds.length - 1].toFixed(1) };
  });
  console.log(`frame poll: median ${frame.medianMs} ms between samples, worst ${frame.worstMs} ms` +
    `  (playwright keyboard.press() is a down+up inside ~20 ms)\n`);
  const rows = [];
  for (const style of ['press (down+up in ~20 ms)', 'down -> wait 180 ms -> up']) {
    let landed = 0, gcdLive = 0;
    const detail = [];
    for (let i = 0; i < TRIALS; i++) {
      const before = await ensureGcdLive();
      if (before.gcd > 0.15) gcdLive++;
      if (style.startsWith('press')) await p.keyboard.press(code);
      else { await p.keyboard.down(code); await p.waitForTimeout(180); await p.keyboard.up(code); }
      await p.waitForTimeout(160);
      const after = await st();
      const flipped = before.auto !== after.auto;
      if (flipped) landed++;
      detail.push({ i, gcdBefore: before.gcd, seq: `${before.auto ? 'ON' : 'off'}>${after.auto ? 'ON' : 'off'}`, flipped });
      // restore for the next trial if a flip did not happen by itself
      if (!after.auto) { await p.keyboard.down(code); await p.waitForTimeout(180); await p.keyboard.up(code); await p.waitForTimeout(150); }
    }
    rows.push({ style, trials: TRIALS, landed, withGcdLive: gcdLive, detail });
  }
  const fps = await st();
  for (const r of rows) {
    console.log(`${r.style.padEnd(30)} flips ${r.landed}/${r.trials}  (GCD was live in ${r.withGcdLive}/${r.trials})`);
    console.log('   ' + r.detail.map((d) => `${d.gcdBefore}:${d.seq}`).join(' '));
  }
  console.log(`\nsnapshot fps field: ${fps.fps}   load: ${require('fs').readFileSync('/proc/loadavg','utf8').trim().split(' ').slice(0,3).join(' ')}`);
  console.log('If "press" lands fewer than "down->wait->up" with the GCD equally live in both, the red row is a');
  console.log('sub-frame stimulus the per-frame input poll cannot see -- a stimulus problem in the harness, not a');
  console.log('gate in useAbility (Combat.ts:613 answers the switch before any cooldown gate).');
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });

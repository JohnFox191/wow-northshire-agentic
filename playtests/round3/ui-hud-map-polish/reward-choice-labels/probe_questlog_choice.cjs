'use strict';
/**
 * THE ROW NOBODY MEASURED. The reward-choice overprint was reported on the turn-in DIALOGUE,
 * and that is where the fix was verified — but `src/ui/QuestLog.ts:131` renders a SECOND
 * caption-bearing row, `div.qd-choice` WITHOUT the `.picks` class, so it runs on the BASE gap
 * (pitch 46+28=74) and not the picks gap (46+34=80). A green turn-in result says nothing about
 * the narrower 74 px pitch. This drives the real path — KeyL opens the log, a real click picks
 * the quest row, the captions come from the shipped renderer — and measures every .choice-name
 * box in the log's own detail pane.
 *
 * It also reproduces the PRE-FIX geometry as a labelled runtime override (gap 6px, caption
 * 88px, i.e. exactly what hud2.css said before c6d9a44) so the "before" number for THIS row is
 * measured on the same render rather than quoted from arithmetic.
 *
 *   PORT=4721 node probe_qlchoice.cjs [out_dir]
 */
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/ui-hud-map-polish';
const PORT = Number(process.env.PORT || 4721);
const OUT = process.argv[2] || path.join(ROOT, 'playtests/round3/ui-hud-map-polish/reward-choice-labels');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const measure = () => {
  const row = document.querySelector('#quest-log .ql-detail .qd-choice');
  if (!row) return { rendered: false };
  const cells = [...row.querySelectorAll('.choice-cell')].map((c) => c.getBoundingClientRect());
  const caps = [...row.querySelectorAll('.choice-name')].map((n) => {
    const r = n.getBoundingClientRect();
    return { name: n.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width,
      clipped: n.scrollWidth > n.clientWidth + 1, lines: Math.round(r.height / (9.5 * 1.1)) };
  });
  let overlap = 0; const pairs = [];
  for (let i = 0; i < caps.length; i++) {
    for (let j = i + 1; j < caps.length; j++) {
      if (caps[i].top < caps[j].bottom && caps[j].top < caps[i].bottom) {
        const o = Math.min(caps[i].right, caps[j].right) - Math.max(caps[i].left, caps[j].left);
        if (o > 0) { pairs.push(`${caps[i].name}/${caps[j].name}=${Math.round(o)}px`); overlap = Math.max(overlap, o); }
      }
    }
  }
  const pitch = cells.length > 1 ? Math.round(cells[1].left - cells[0].left) : null;
  return { rendered: true, n: caps.length, pitch, capW: caps.map((c) => Math.round(c.w)),
    overlap: Math.round(overlap), pairs, clipped: caps.filter((c) => c.clipped).map((c) => c.name),
    names: caps.map((c) => c.name) };
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const want = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8'))[1];
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', 'dist'],
    { cwd: ROOT, stdio: 'ignore' });
  const results = [];
  let browser;
  try {
    await wait(1300);
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/
      .exec(execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' }))[1];
    if (served !== want) throw new Error(`served ${served} != built ${want} — refusing to measure`);
    browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--window-size=1280,720'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(30000);
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/?headless=1&nosave=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 40000 });
    await wait(2200);
    await page.click('#boot-card .boot-go');
    await wait(3200);

    const run = async (internal, title, shot, overridePre) => {
      // BOTH of these quests are gated (minLevel 2 and 4) and the boot character is level 1, so
      // without XP the accept silently returns false and the row simply is not there — which is
      // exactly how a "no overlap" claim becomes vacuously true. Level up, then PROVE the accept
      // and the row-click both happened, and carry those two booleans into every result row.
      const lvl = await page.evaluate(() => window.__WOW_DEBUG__.gm.grantXp(9000));
      const accepted = await page.evaluate((id) => ({ ok: window.__WOW_DEBUG__.gm.accept(id),
        active: window.__WOW_DEBUG__.quests().map((q) => q.internal) }), internal);
      await wait(700);
      if (overridePre) {
        await page.evaluate(() => {
          const s = document.createElement('style'); s.id = 'pre-fix-repro';
          s.textContent = '#quest-log .qd-choice{gap:6px !important} #quest-log .choice-cell .choice-name{width:88px !important; overflow-wrap:normal !important; word-break:normal !important}';
          document.head.appendChild(s);
        });
      }
      await page.keyboard.press('l');                                   // the real quest-log key
      await page.waitForFunction(() => { const p = document.getElementById('quest-log'); return p && !p.classList.contains('hidden'); }, null, { timeout: 10000 });
      await wait(900);
      const clicked = await page.evaluate((t) => {
        const row = [...document.querySelectorAll('#quest-log .ql-row')]
          .find((r) => (r.querySelector('.ql-row-title')?.textContent || '').trim() === t);
        if (!row) return false; row.click(); return true;
      }, title);
      await wait(1100);
      const m = await page.evaluate(measure);
      await page.screenshot({ path: path.join(OUT, shot) });
      const label = `${title} — quest LOG row (${overridePre ? 'PRE-FIX geometry reproduced' : 'shipped CSS'})`;
      const facts = { level: lvl, accepted: accepted.ok, rowInLog: accepted.active.includes(internal), clickedRow: clicked };
      if (!accepted.active.includes(internal)) {
        // what matters is that the quest is IN the log; re-accepting an already-active quest
        // legitimately returns false, so `accept===false && inLog===true` is a valid state
        results.push({ label, ok: false, ...facts, why: `quest not in the log (accept=${accepted.ok}, inLog=false, level=${lvl}) — refusing to report "no overlap" for a row that does not exist` });
      } else if (!m.rendered) {
        results.push({ label, ok: false, ...facts, why: 'quest is active but the choice row did not render — a green "no overlap" here would be VACUOUS' });
      } else {
        const ok = m.overlap === 0 && !m.clipped.length && m.pitch !== null && Math.max(...m.capW) < m.pitch;
        results.push({ label, ok, ...facts, choices: m.n, pitch: m.pitch, captionW: m.capW,
          maxOverlapPx: m.overlap, overlappingPairs: m.pairs, clipped: m.clipped, names: m.names });
      }
      await page.keyboard.press('l'); await wait(600);
      if (overridePre) { await page.evaluate(() => document.getElementById('pre-fix-repro')?.remove()); await wait(400); }
      return m;
    };

    // 2 choices and 5 choices, each measured twice: reproduced-old-geometry then shipped-CSS
    await run('wolves_across_the_border', 'Wolves Across the Border', 'questlog_before_pre_fix.jpg', true);
    await run('wolves_across_the_border', 'Wolves Across the Border', 'questlog_after_shipped.jpg', false);
    await run('brotherhood_of_thieves', 'Brotherhood of Thieves', 'questlog5_before_pre_fix.jpg', true);
    await run('brotherhood_of_thieves', 'Brotherhood of Thieves', 'questlog5_after_shipped.jpg', false);

    const load = fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ');
    for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}: ${r.why ? r.why : `choices=${r.choices} pitch=${r.pitch} capW=${JSON.stringify(r.captionW)} maxOverlap=${r.maxOverlapPx}px clipped=${JSON.stringify(r.clipped)}`}`);
    const fixed = results.filter((r) => r.ok && /shipped/.test(r.label));
    const broken = results.filter((r) => r.ok === false && /PRE-FIX/.test(r.label));
    console.log(`bundle=${want} loadavg=${load} pageerrors=${errs.length}`);
    console.log(`QL-CHOICE ${fixed.length === 2 && fixed.every((r) => r.maxOverlapPx === 0) ? 'PASS' : 'FAIL'} — the QuestLog caption row (74px pitch, NOT the .picks row) has ${fixed.map((r) => r.maxOverlapPx + 'px').join('/')} overlap under shipped CSS; reproduced pre-fix geometry ${broken.length ? 'failed as expected' : 'did NOT reproduce the defect'}`);
    fs.writeFileSync(path.join(OUT, 'questlog_choice_probe.json'), JSON.stringify({ bundle: want, loadavg: load, pageerrors: errs, results }, null, 2));
    process.exitCode = fixed.length === 2 && fixed.every((r) => r.maxOverlapPx === 0) ? 0 : 1;
  } finally {
    if (browser) await browser.close();
    try { process.kill(srv.pid, 'SIGKILL'); } catch { /* gone */ }
  }
})();

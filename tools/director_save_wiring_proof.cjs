// Director integration proof: does the B13 save chain actually live in the SHIPPED main.ts wiring?
// tools/save_selftest.cjs bundles its own entry, so it cannot answer this question.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const URL0 = process.argv[2] || 'http://127.0.0.1:4290/';

async function probe(browser, qs, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 140)); });
  page.on('pageerror', e => errs.push('PAGEERROR ' + String(e.message).slice(0, 140)));
  await page.goto(URL0 + qs, { waitUntil: 'load' });
  // drive frames rather than hope for one
  await page.evaluate(() => new Promise(r => { let n = 0; const f = () => (++n > 90 ? r(1) : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  const s = await page.evaluate(() => {
    const g = window.__game, d = window.__WOW_DEBUG__;
    return {
      phase: g && g.phase, ver: (window.__northshire || {}).version,
      hasSaveSurface: !!(d && d.save && typeof d.save.peek === 'function'),
      peek: (d && d.save) ? d.save.peek() : null,
      promptNode: !!document.querySelector('#save-prompt'),
      promptVisible: (() => { const n = document.querySelector('#save-prompt'); return !!n && getComputedStyle(n).display !== 'none'; })(),
      saveRegistered: !!(g && g.systems && g.systems.some(x => x && x.constructor && /Save/i.test(x.constructor.name))),
      sentinels: (d && d.sentinels) ? d.sentinels.length : -1,
      storageHasKey: (() => { try { return Object.keys(localStorage).filter(k => /save/i.test(k)); } catch (e) { return ['ERR']; } })(),
    };
  });
  await ctx.close();
  return { label, qs, errs, s };
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const out = [];
  out.push(await probe(browser, '?nosave=1', 'nosave'));
  out.push(await probe(browser, '', 'default'));
  await browser.close();
  for (const r of out) {
    console.log('---', r.label, r.qs);
    console.log('   phase=%s ver=%s saveSurface=%s registered=%s prompt=%s/%s peek=%s',
      r.s.phase, r.s.ver, r.s.hasSaveSurface, r.s.saveRegistered, r.s.promptNode, r.s.promptVisible,
      JSON.stringify(r.s.peek && { ignored: r.s.peek.ignored, level: r.s.peek.level, reads: r.s.peek.reads }));
    console.log('   storageKeys=%s sentinels=%s errors=%d %s',
      JSON.stringify(r.s.storageHasKey), r.s.sentinels, r.errs.length, r.errs.slice(0, 3).join(' | '));
  }
  const n = out[0].s, d = out[1].s;
  const ok = n.s.phase === 'play' && n.s.hasSaveSurface
    && n.s.peek && n.s.peek.ignored === true && n.s.promptNode === false
    && d.s.peek && d.s.peek.ignored === false && d.s.errs.length === 0 && n.s.errs.length === 0;
  console.log('\nDIRECTOR INTEGRATION VERDICT:', ok ? 'PASS' : 'CHECK-MANUALLY');
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

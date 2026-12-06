// dialogue_probe.cjs — exact DOM of the shipped dialogue window, so the driver's selectors stop
// being guesses. Opens Milly's window (she has an offer), Milly's Harvest details, and McBride's
// (a turn-in + an offer) and dumps every node with a class or id, plus the outer HTML skeleton.
// usage: node dialogue_probe.cjs <url>   → prints JSON, writes /tmp/opencode/dlg_probe/*.jpg
const { chromium } = require('playwright-core');
const fs = require('fs');
const OUT = process.env.OUT || '/tmp/opencode/dlg_probe';
fs.mkdirSync(OUT, { recursive: true });
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';

const dump = (sel) => {
  const root = document.querySelector(sel);
  if (!root) return { missing: sel };
  const nodes = [];
  root.querySelectorAll('*').forEach((el) => {
    const cls = (el.className && typeof el.className === 'string') ? el.className : '';
    if (!cls && !el.id) return;
    nodes.push({
      tag: el.tagName.toLowerCase(),
      id: el.id || undefined,
      cls: cls || undefined,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90),
      kids: el.children.length,
      rect: (() => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
    });
  });
  return { hidden: root.classList.contains('hidden'), count: nodes.length, nodes };
};

(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const c = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await c.newPage();
  await p.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(2500);
  try { const el = await p.$('#boot-card .boot-go'); if (el) await el.click(); } catch (e) { /* canvas */ }
  await p.waitForTimeout(1500);
  // level + unlock Milly's chain through the shipped gates
  await p.evaluate(() => { const g = window.__WOW_DEBUG__.gm; g.grantXp(1200); g.accept('a_threat_within'); g.interactNpc('mcbride'); });
  await p.waitForTimeout(350);
  await p.evaluate(() => { const g = window.__WOW_DEBUG__.gm; g.turnIn('a_threat_within'); g.accept('brotherhood_of_thieves'); g.addBag('red_burlap_bandana', 8); });
  await p.waitForTimeout(350);
  await p.evaluate(() => window.__WOW_DEBUG__.gm.turnIn('brotherhood_of_thieves', 'militia_shortsword'));
  await p.waitForTimeout(400);

  // ── McBride first: he has an offer (Kobold Camp Cleanup) ─────────────────────────
  await p.evaluate(() => {
    const n = Array.from(window.__game.npcs.npcs).find((x) => x.id === 'mcbride');
    window.__WOW_DEBUG__.teleport(n.pos.x + 3.2, n.pos.z + 4.2, { face: [n.pos.x, n.pos.z], seat: true });
  });
  await p.waitForTimeout(300);
  await p.evaluate(() => window.__WOW_DEBUG__.gm.interactNpc('mcbride'));
  await p.waitForTimeout(500);
  fs.writeFileSync(`${OUT}/mcbride_dom.json`, JSON.stringify(await p.evaluate(dump, '#dialogue'), null, 1));
  await p.screenshot({ path: `${OUT}/mcbride_open.jpg`, type: 'jpeg', quality: 92 });

  // click every .dq-ish row we can find and dump the detail pane
  const rowProbe = await p.evaluate(() => {
    const sels = ['#dialogue .dq', '#dialogue .dq-offer', '#dialogue .quest-row', '#dialogue .offer', '#dialogue li', '#dialogue .row'];
    const found = {};
    for (const s of sels) found[s] = Array.from(document.querySelectorAll(s)).map((e) => (e.textContent || '').trim().slice(0, 60));
    return found;
  });
  console.log('MCBRIDE ROWS', JSON.stringify(rowProbe, null, 1));

  // ── Milly: offer + details ──────────────────────────────────────────────────────
  await p.evaluate(() => { window.__WOW_DEBUG__.gm.accept('kobold_camp_cleanup'); });
  await p.evaluate(() => {
    const n = Array.from(window.__game.npcs.npcs).find((x) => x.id === 'milly');
    window.__WOW_DEBUG__.teleport(n.pos.x + 3.4, n.pos.z + 2.4, { face: [n.pos.x, n.pos.z], seat: true });
  });
  await p.waitForTimeout(300);
  await p.evaluate(() => window.__WOW_DEBUG__.gm.interactNpc('milly'));
  await p.waitForTimeout(600);
  fs.writeFileSync(`${OUT}/milly_dom.json`, JSON.stringify(await p.evaluate(dump, '#dialogue'), null, 1));
  await p.screenshot({ path: `${OUT}/milly_open.jpg`, type: 'jpeg', quality: 92 });
  const millyRows = await p.evaluate(() => {
    const sels = ['#dialogue .dq', '#dialogue .dq-offer', '#dialogue .quest-row', '#dialogue li', '#dialogue .row', '#dialogue .dq-title'];
    const found = {};
    for (const s of sels) found[s] = Array.from(document.querySelectorAll(s)).map((e) => e.tagName + '.' + e.className + ' :: ' + (e.textContent || '').trim().slice(0, 60));
    return found;
  });
  console.log('MILLY ROWS', JSON.stringify(millyRows, null, 1));
  // try a broad click: any clickable element whose text mentions Milly's Harvest, then dump
  const tried = await p.evaluate(() => {
    const all = Array.from(document.querySelectorAll('#dialogue *'));
    const hit = all.filter((e) => /Milly's Harvest|harvest/i.test(e.textContent || '') && e.children.length < 3);
    const pick = hit[hit.length - 1];
    if (pick) { pick.click(); return pick.tagName + '.' + pick.className; }
    return 'no-harvest-node';
  });
  await p.waitForTimeout(500);
  console.log('CLICKED', tried);
  fs.writeFileSync(`${OUT}/milly_after_click.json`, JSON.stringify(await p.evaluate(dump, '#dialogue'), null, 1));
  await p.screenshot({ path: `${OUT}/milly_after_click.jpg`, type: 'jpeg', quality: 92 });
  await b.close();
})().catch((e) => console.log('ERR', String((e && e.stack) || e)));

/**
 * Does the lane's sound chip sit on top of someone else's HUD? (audio lane, unique filename)
 * Prints the bounding boxes of the bottom-of-screen HUD elements and hit-tests the chip's
 * own rectangle: any element found under the chip's corners that is NOT the chip/panel is an
 * overlap, which is a player-visible defect in MY control surface, not a cosmetic note.
 *   node tools/audio_chip_hitbox.cjs http://127.0.0.1:4651/
 */
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const URL = process.argv[2] || 'http://127.0.0.1:4651/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(URL + (URL.includes('?') ? '&' : '?') + 'nosave=1&audio=1', { waitUntil: 'load' });
  await sleep(6500);
  await p.mouse.click(640, 360);
  await sleep(1500);
  const report = await p.evaluate(() => {
    const chip = document.getElementById('audio-chip');
    if (!chip) return { error: 'no #audio-chip' };
    const r = chip.getBoundingClientRect();
    const pts = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
    const probe = () => pts.map(([x, y]) => {
      const e = document.elementFromPoint(x, y);
      if (!e) return 'null';
      const bb = e.getBoundingClientRect();
      const mine = e.id === 'audio-chip' || !!e.closest('#audio-chip') || e.id === 'audio-options';
      return `${mine ? '(mine) ' : ''}${e.id || (e.className ? String(e.className).split(' ')[0] : e.tagName)}:${(e.textContent || '').trim().slice(0, 18)}@${Math.round(bb.left)},${Math.round(bb.top)}`;
    });
    // What is UNDERNEATH my chip? Hit-test the same points with my own elements hidden: any
    // point that reports a different owner when my chip is present is a pixel of someone
    // else's HUD that my control is covering. "mine everywhere" is the PASS, and the
    // hidden-vs-visible diff is what makes the claim honest rather than self-serving.
    const withChip = probe();
    const panel = document.getElementById('audio-options');
    const prev = [chip.style.cssText, panel ? panel.style.cssText : ''];
    chip.style.visibility = 'hidden';
    if (panel) panel.style.visibility = 'hidden';
    const withoutChip = probe();
    chip.style.cssText = prev[0];
    if (panel) panel.style.cssText = prev[1];
    const covered = withChip.map((w, i) => {
      const under = withoutChip[i];
      // The WebGL canvas is the world view, not a HUD control: covering empty ground is
      // exactly where a HUD-less corner lives. Only another CONTROL counts as an overlap.
      if (under === 'null' || under.startsWith('game:') || under.startsWith('CANVAS:')) return null;
      return { point: i, covering: under };
    }).filter(Boolean);
    const near = [];
    for (const el of document.querySelectorAll('body *')) {
      const bb = el.getBoundingClientRect();
      if (bb.width === 0 || bb.height === 0) continue;
      if (bb.top < 600 || bb.left < 800) continue;
      const idn = el.id || (el.className ? String(el.className).split(' ')[0] : el.tagName);
      near.push(`${idn} [${Math.round(bb.left)},${Math.round(bb.top)} ${Math.round(bb.width)}x${Math.round(bb.height)}] "${(el.textContent || '').trim().slice(0, 24)}"`);
      if (near.length > 18) break;
    }
    return {
      chipRect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      withChip, withoutChip, coveredByChip: covered, bottomRightStack: near,
      verdict: covered.length === 0 ? 'CLEAN — the chip covers nothing but empty space' : 'OVERLAP',
    };
  });
  // Same test for the OPEN panel: a transient panel that sits on the action bar steals the
  // player's ability clicks while it is open, which is the same class of defect.
  const panelReport = await p.evaluate(async () => {
    const chip = document.getElementById('audio-chip');
    const panel = document.getElementById('audio-options');
    if (!chip || !panel) return { error: 'missing chip/panel' };
    chip.click();
    await new Promise((r) => setTimeout(r, 400));
    const r = panel.getBoundingClientRect();
    if (getComputedStyle(panel).display === 'none') return { error: 'panel did not open' };
    const pts = [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]];
    const probe = () => pts.map(([x, y]) => {
      const e = document.elementFromPoint(x, y);
      if (!e) return 'null';
      const mine = e.id === 'audio-chip' || !!e.closest('#audio-chip') || e.id === 'audio-options' || !!e.closest('#audio-options');
      return `${mine ? '(mine) ' : ''}${e.id || (e.className ? String(e.className).split(' ')[0] : e.tagName)}:${(e.textContent || '').trim().slice(0, 16)}`;
    });
    const withPanel = probe();
    const prev = panel.style.cssText;
    panel.style.visibility = 'hidden';
    const withoutPanel = probe();
    panel.style.cssText = prev;
    const covered = withPanel.map((w, i) => {
      const under = withoutPanel[i];
      if (under === 'null' || under.startsWith('game:') || under.startsWith('CANVAS:')) return null;
      return { point: i, covering: under };
    }).filter(Boolean);
    return {
      panelRect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      withPanel, withoutPanel, coveredByPanel: covered,
      verdict: covered.length === 0 ? 'CLEAN — the open panel covers nothing but empty ground' : 'OVERLAP',
    };
  });
  report.panel = panelReport;
  console.log(JSON.stringify(report, null, 2));
  await p.screenshot({ path: '/tmp/opencode/aud/chip_hitbox.png' });
  await b.close();
})().catch((e) => { console.error('ERR', e); process.exit(1); });

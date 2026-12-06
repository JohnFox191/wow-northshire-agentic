// Orchestrator's own acceptance of the GEAR layer (independent of the child's report).
// Same bundle, two arms (?gear=off vs default): equip six real items, then measure that they
// change combat arithmetic, not just pixels.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const OUT = process.argv[3];
const ITEMS = ['militia_shortsword', 'layered_tunic', 'tapered_pants', 'wolfskin_bracers', 'outfitters_boots', 'outfitters_belt'];

async function arm(qs, shot) {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url + qs, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    const step = await page.evaluate(async (items) => {
      const g = window.__game, gm = window.__WOW_DEBUG__;
      const minSwing = () => { let m = Infinity; for (let i = 0; i < 20; i++) m = Math.min(m, Math.round(g.combat.swingDamage())); return m; };
      const meshCount = () => { let n = 0; g.player.object3d.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; };
      const hp0 = Math.round(g.combat.playerHp);
      const before = { swing: minSwing(), equips: window.__feel ? window.__feel.equips : null, meshes: meshCount(), hp0 };
      for (const it of items) gm.gm.addBag(it, 1);
      const ok = [];
      for (const it of items) ok.push([it, g.__gear ? g.__gear.equip(it) : 'no-api']);
      for (let i = 0; i < 10; i++) g.bus.emit('combat.playerHit', { amount: 5 });
      const after = { swing: minSwing(), equips: window.__feel ? window.__feel.equips : null,
        meshes: meshCount(), hp10: Math.round(g.combat.playerHp), hasGearApi: !!g.__gear };
      return { before, ok, after };
    }, ITEMS);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${shot}`, type: 'jpeg', quality: 92 });
    const meta = await page.evaluate(() => ({ build: window.__northshire.build,
      layersDown: window.__feel ? window.__feel.layersDown : null }));
    return { qs, ...step, meta, errors };
  } finally { await browser.close(); }
}

(async () => {
  const off = await arm('?nosave=1&tier=low&gear=off', `${OUT}/gear_off_39ba5c0.jpg`);
  const on = await arm('?nosave=1&tier=low', `${OUT}/gear_on_39ba5c0.jpg`);
  console.log(JSON.stringify({ url, off, on }, null, 1));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });

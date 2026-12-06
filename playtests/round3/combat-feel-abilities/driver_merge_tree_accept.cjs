// Orchestrator's check of the DIRECTOR's merge tree (fcaf40b): does the hand-resolved healing_aid
// still print the honest number, and are all three lane layers live next to main's rank bonuses?
// Real code paths only: combat.useAbility('healing_aid'), gm.damagePlayer, enemies.damage.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];

(async () => {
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
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);

    // Cooldown/charge bookkeeping is cleared between cases so each case exercises the ability
    // itself; the amount math and the emitted number are untouched by the harness.
    await page.evaluate(() => { const c = window.__game.combat; c.cds['healing_aid'] = 0; c.gcd = 0; });

    // Case A: bandage at FULL health. Honest behaviour is to print nothing (nothing was absorbed).
    const atFull = await page.evaluate(async () => {
      const g = window.__game;
      const hp0 = Math.round(g.combat.playerHp);
      const used = g.combat.useAbility('healing_aid');
      const hp1 = Math.round(g.combat.playerHp);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { used, hp0, hp1, gain: hp1 - hp0,
        printed: [...document.querySelectorAll('#floaters > *')]
          .filter((n) => n.style.display !== 'none' && n.classList.contains('heal')).map((n) => n.textContent) };
    });

    // Case B: bandage wounded. The printed number must equal the HP actually gained.
    await page.evaluate(() => { const c = window.__game.combat; c.cds['healing_aid'] = 0; c.gcd = 0; });
    const wounded = await page.evaluate(async () => {
      const g = window.__game, gm = window.__WOW_DEBUG__;
      while (Math.round(g.combat.playerHp) > 40) gm.gm.damagePlayer(5);
      const hp0 = Math.round(g.combat.playerHp);
      const used = g.combat.useAbility('healing_aid');
      const hp1 = Math.round(g.combat.playerHp);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { used, hp0, hp1, gain: hp1 - hp0,
        printed: [...document.querySelectorAll('#floaters > *')]
          .filter((n) => n.style.display !== 'none' && n.classList.contains('heal'))
          .map((n) => ({ text: n.textContent, colour: getComputedStyle(n).color })),
        rankBonus: g.combat.abilityRankBonus ? (g.combat.abilityRankBonus.healing_aid ?? 0) : 'no-field',
        max: Math.round(g.combat.playerHpMax), level: g.combat.level ?? null };
    });

    // All three layers alive on the merge tree, beside main's content.
    const layers = await page.evaluate(async () => {
      const g = window.__game, f = window.__feel;
      const m = g.enemies.mobs.find((x) => x.alive && x.kind.includes('kobold'));
      g.enemies.damage(m, 24, true, true);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { stamp: window.__northshire.build, hasGearApi: !!g.__gear, juiceOn: f.juiceOn,
        layersDown: f.layersDown, crits: f.crits, punches: f.punches, popups: f.popups,
        pool: document.querySelectorAll('#floaters > *').length,
        idleCls: [...document.querySelectorAll('#floaters > *')].filter((n) => n.style.display === 'none')[0]?.className ?? null };
    });
    console.log(JSON.stringify({ url, atFull, wounded, layers, errors }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });

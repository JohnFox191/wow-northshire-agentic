#!/usr/bin/env node
/**
 * UI-polish verification playtest (UP1):
 *  Session A (default tier): boot → accept/turn-in quests via __WOW_DEBUG__ gm →
 *    chat string assertions ('You receive 40 experience.') → quest log screenshot →
 *    combat (auto-attack + Rend) → buff/debuff tooltip DOM assertions →
 *    custom unit tooltip hover + HUD close-up screenshot.
 *  Session B (?perf=1 low tier): combat → poll .slot-cd conic-gradient sweeps during
 *    GCD/cooldowns at the LOW tier → screenshot mid-sweep → console error capture.
 * Artifacts: playtests/ui-polish/*.jpg + telemetry.json
 */
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const fs = require('fs');

const OUT = 'playtests/ui-polish';
const BASE = process.env.BASE_URL || 'http://localhost:5199/';
fs.mkdirSync(OUT, { recursive: true });

const tele = (x, z) => `window.__WOW_DEBUG__.teleport(${x}, ${z})`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function attach(page, bag) {
  page.on('console', (m) => { if (m.type() === 'error') bag.consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => bag.pageErrors.push(String(e)));
  page.on('requestfailed', (r) => bag.failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#boot-card .boot-go', { timeout: 30000 });
  // WebGL2 probe
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas'); const g = c.getContext('webgl2');
    if (!g) return null;
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
  if (!gl) throw new Error('WebGL2 unavailable');
  const btn = await page.$('.boot-go');
  if (btn) await btn.click(); else await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase !== 'boot', null, { timeout: 20000 });
  await sleep(2500);
  return gl;
}

async function chatText(page) {
  return page.evaluate(() => {
    const el = document.querySelector('#chat-log');
    return el ? el.innerText : document.body.innerText;
  });
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const T = { renderer: null, assertions: [], consoleErrors: [], pageErrors: [], failedRequests: [] };
  const assert = (name, ok, detail = '') => { T.assertions.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };

  // -------------------------------------------------- Session A: default tier, copy + tooltips
  const pageA = await ctx.newPage(); attach(pageA, T);
  T.renderer = await boot(pageA, BASE);

  // quests: accept, fulfill interact, turn in — chat copy assertions
  await pageA.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    d.gm.accept('a_threat_within');
    d.gm.interactNpc('mcbride');
  });
  await sleep(1500);
  await pageA.evaluate(() => window.__WOW_DEBUG__.gm.turnIn('a_threat_within'));
  await sleep(1200);
  // close McBride's dialogue window if still open (Farewell button), so it can't pollute later shots
  await pageA.evaluate(() => {
    const dlg = document.querySelector('#dialogue, .dialogue, [id*=dialogue]');
    if (dlg && !dlg.classList.contains('hidden')) {
      const btn = Array.from(dlg.querySelectorAll('button')).find((b) => /Farewell/.test(b.textContent || ''));
      if (btn) btn.click();
    }
  });
  await sleep(600);
  const chat1 = await chatText(pageA);
  assert('xp-line: "You receive 40 experience."', /You receive 40 experience\./.test(chat1), (chat1.match(/You receive[^.\n]*\./g) || []).slice(-2).join(' | '));
  assert('xp-line: no bare "XP" abbreviation', !/You receive \d+ XP\b/.test(chat1));
  assert('purse reads "0 Copper" (capitalised, no bare "c")', /0 Copper/.test(await pageA.evaluate(() => (document.querySelector('.money') || {}).textContent || '')));
  assert('objective colon form present after later counters OR accept line shown', /accepted\./.test(chat1), (chat1.match(/accepted\.[^.\n]*/) || [''])[0]);

  // money capitalisation: hand copper via loot grant money then read purse/chat — use turn-in money path (kobold quest pays 25c? need kill) — instead GM-accept & check money frame after 'You receive' with money.
  // Quest log with live content
  await pageA.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    d.gm.accept('kobold_camp_cleanup');
    d.gm.accept('eagan_peltskinner');
  });
  await sleep(800);
  await pageA.keyboard.press('KeyL');
  await sleep(1600);
  await pageA.screenshot({ path: `${OUT}/02_questlog_open.jpg`, type: 'jpeg', quality: 90 });
  const logOpen = await pageA.evaluate(() => {
    const q = document.querySelector('#quest-log');
    return q ? !q.classList.contains('hidden') && getComputedStyle(q).display !== 'none' : false;
  });
  assert('quest log panel open for screenshot', logOpen);
  await pageA.keyboard.press('KeyL');
  await sleep(600);

  // combat: teleport to kobold camp A, target, auto-attack, Rend for the debuff chip + sec copy
  const mob = await pageA.evaluate(() => {
    window.__WOW_DEBUG__.teleport(-10, -60);
    const m = window.__WOW_DEBUG__.mobs().find((x) => x.kind === 'kobold_vermin' && x.alive);
    if (m) window.__WOW_DEBUG__.teleport(m.x + 3, m.z + 3);
    return m || null;
  });
  assert('found live kobold_vermin', !!mob, mob ? `${mob.name} @${mob.x},${mob.z}` : 'none');
  await sleep(2000);
  await pageA.keyboard.press('Tab');
  await sleep(700);
  // NOTE: auto-attack defaults ON and Tab re-arms it (Combat.ts:79/:256) — pressing 1 would toggle it OFF.
  const aa = await pageA.evaluate(() => window.__WOW_DEBUG__.state().combat.autoAttack);
  assert('Tab-target auto-arms auto-attack', aa);
  // rage-aware cast loop: Rend unlocks at 8 rage, which takes a swing or two at ~10fps
  let rendLanded = false;
  for (let i = 0; i < 40 && !rendLanded; i++) {
    const st = await pageA.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      if (!d.state().target) d.state(); // re-target below if null
      return { rage: d.player().rage, target: !!d.state().target };
    });
    if (!st.target) { await pageA.keyboard.press('Tab'); await sleep(500); continue; }
    if (st.rage >= 8) { await pageA.keyboard.press('Digit5'); await sleep(1500); }
    else await sleep(700);
    rendLanded = await pageA.evaluate(() => {
      const t = document.querySelector('#target-frame .tf-cast');
      return !!t && !t.classList.contains('hidden');
    });
  }
  assert('Rend applied (target-frame cast bar shown)', rendLanded);
  await sleep(600);

  const tipState = await pageA.evaluate(() => {
    const chips = Array.from(document.querySelectorAll('#buff-row [title]'));
    const slots = Array.from(document.querySelectorAll('#action-bars .slot')).map((s) => s.getAttribute('title')).filter(Boolean);
    return {
      chips: chips.map((c) => c.getAttribute('title')),
      bandageSlot: slots.find((t) => /Bandage/.test(t)) || null,
      rendBarText: (document.querySelector('#target-frame .tf-cast .bar-text') || {}).textContent || null,
    };
  });
  assert('buff chip tooltip has "sec" duration (no "Ns")', tipState.chips.some((t) => /sec/.test(t) && !/\d+s\b/.test(t)), JSON.stringify(tipState.chips));
  assert('Bandage slot tooltip', !!tipState.bandageSlot && /Bandage/.test(tipState.bandageSlot), tipState.bandageSlot || 'none');
  assert('target-frame debuff bar reads "Rend N sec"', !!tipState.rendBarText && /Rend \d+ sec/.test(tipState.rendBarText), tipState.rendBarText || 'none');

  // custom unit tooltip: hover the target
  const sp = await pageA.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    const t = d.state().target;
    return t ? d.enemyScreenPos(t.id) : null;
  });
  if (sp && sp.inFront) {
    await pageA.mouse.move(640, 360, { steps: 3 });
    await pageA.mouse.move(sp.x, sp.y, { steps: 5 });
    await sleep(1800);
  }
  const unitTip = await pageA.evaluate(() => {
    const tt = document.querySelector('#tooltip');
    return tt && !tt.classList.contains('hidden') ? tt.innerText : null;
  });
  assert('custom unit tooltip shown on hover', !!unitTip && /Kobold/i.test(unitTip), (unitTip || 'none').slice(0, 80).replace(/\n/g, ' / '));
  await pageA.screenshot({ path: `${OUT}/01_hud_tooltip.jpg`, type: 'jpeg', quality: 90 });
  T.sessionAState = await pageA.evaluate(() => window.__WOW_DEBUG__.state().player);
  await pageA.close();

  // -------------------------------------------------- Session B: ?perf=1 tier drop vs cooldown sweeps
  const pageB = await ctx.newPage(); attach(pageB, T);
  await boot(pageB, BASE + '?perf=1');
  const lowFx = await pageB.evaluate(() => window.__WOW_DEBUG__.state().quality);
  assert('perf=1 dropped to low tier (lowFx)', lowFx.lowFx === true, JSON.stringify(lowFx));
  await pageB.evaluate(() => {
    const d = window.__WOW_DEBUG__;
    const m = d.mobs().find((x) => x.kind === 'kobold_vermin' && x.alive);
    if (m) d.teleport(m.x + 3, m.z + 3);
  });
  await sleep(2000);
  await pageB.keyboard.press('Tab');
  await sleep(700);
  // auto-attack is already armed by Tab; do NOT press 1 (that would toggle it off)
  // build rage (Rend=8), then cast; GCD + real cd must sweep even at the LOW tier
  let sweep = null;
  let casted = false;
  for (let i = 0; i < 40 && !sweep; i++) {
    const st = await pageB.evaluate(() => ({ rage: window.__WOW_DEBUG__.player().rage, target: !!window.__WOW_DEBUG__.state().target }));
    if (!st.target) { await pageB.keyboard.press('Tab'); await sleep(500); continue; }
    if (st.rage >= 8 && !casted) { await pageB.keyboard.press('Digit5'); casted = true; }
    if (sweep) break;
    sweep = await pageB.evaluate(() => {
      for (const cd of document.querySelectorAll('.slot-cd')) {
        const cs = getComputedStyle(cd);
        if (cs.display !== 'none' && (cs.backgroundImage || '').includes('conic-gradient') && parseFloat(cs.opacity) > 0.1) {
          return { bg: (cs.backgroundImage || '').slice(0, 60), text: cd.textContent };
        }
      }
      return null;
    });
    if (sweep) break;
    await sleep(150);
  }
  assert('LOW tier still shows cooldown/GCD conic sweeps', !!sweep, sweep ? sweep.bg : 'no .slot-cd conic visible');
  if (sweep) await pageB.screenshot({ path: `${OUT}/03_perf1_gcd_sweep.jpg`, type: 'jpeg', quality: 90 });
  T.sessionBState = await pageB.evaluate(() => window.__WOW_DEBUG__.state().player);
  await pageB.close();

  T.buildCommit = require('child_process').execSync('git rev-parse --short HEAD').toString().trim();
  fs.writeFileSync(`${OUT}/telemetry.json`, JSON.stringify(T, null, 2));
  const failed = T.assertions.filter((a) => !a.ok);
  console.log(`\nrenderer: ${T.renderer}`);
  console.log(`assertions: ${T.assertions.length - failed.length}/${T.assertions.length} passed`);
  console.log(`consoleErrors=${T.consoleErrors.length} pageErrors=${T.pageErrors.length} failedRequests=${T.failedRequests.length}`);
  if (T.consoleErrors.length) console.log(T.consoleErrors.slice(0, 5).join('\n'));
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('DRIVER ERROR', e); process.exit(2); });

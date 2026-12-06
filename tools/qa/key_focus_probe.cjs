// Contract: node tools/qa/key_focus_probe.cjs <URL> [trials] -> separates FOCUS / HANDLER / SHAPE for a red keybind row: reads the binding from gm.keys(), records document.activeElement, and compares a real page.keyboard.press against a synthetic window KeyboardEvent dispatch.
// From the gameplay-data lane (docs/GAMEPLAY_AUDIT.md 11k). Answers WHY a keybind row is red on a
// loaded host instead of guessing: the game reads keys by polling once per frame, so a synthetic
// press shorter than the frame gap can be lost without any defect in useAbility.
// Why is the GAME-KEY1 row red 3/3 on the merged tip when it was green 2/2 on 98294d9?
// Hypotheses, in the order this probe separates them:
//   (a) FOCUS: a merged UI element (the new chat tab / an input) holds document focus, so
//       page.keyboard.press goes to the DOM and the game never sees a keydown;
//   (b) HANDLER: the key reaches window but useAbility still bails (their "switch" early-return);
//   (c) SHAPE: neither - the row passes in isolation and the reds are load-shaped.
// Method: read the shipped key binding from gm.keys() (never a keycode on faith), record
// document.activeElement at every step, and compare a real page.keyboard.press against a
// synthetic window KeyboardEvent dispatch, which differs ONLY in whether focus can intercept it.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
const URL0 = (process.argv[2] || 'http://127.0.0.1:4173/');
const U = URL0 + (/nosave=1/.test(URL0) ? '' : '?nosave=1');
let __browser;
(async () => {
  const b = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-allow-origins=*'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto(U, { waitUntil: 'load' });
  await p.click('#boot-card .boot-go');
  await p.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === 'play', null, { timeout: 90000 });

  const key = await p.evaluate(() => {
    const t = window.__WOW_DEBUG__.gm.keys();
    const a = t.find((x) => x.id === 'auto_attack' || x.name === 'Auto-Attack');
    return a ? { id: a.id, code: a.code || a.keyCode || a.key, fromTable: true } : { id: null, code: 'Digit6', fromTable: false };
  });
  const read = () => p.evaluate(() => {
    const s = window.__WOW_DEBUG__.state();
    const ae = document.activeElement;
    return { auto: s.combat.autoAttack, gcd: +s.combat.gcd.toFixed(2),
      focus: ae ? (ae.tagName + (ae.id ? '#' + ae.id : '') + (ae.className ? '.' + String(ae.className).split(' ')[0] : '')) : 'null',
      // did the game's own key listener run? count keydowns seen on window
      seen: (window.__keydownCount = (window.__keydownCount || 0), window.__keydownCount) };
  });
  await p.evaluate(() => { window.__keydownCount = 0;
    window.addEventListener('keydown', (e) => { window.__keydownCount++; }, true); });

  const out = [];
  // get the GCD live, like the row does: attack something first (auto-attack ships ON)
  await p.evaluate(() => {
    const D = window.__WOW_DEBUG__;
    const wolf = D.state().mobs.find((m) => m.kind === 'timber_wolf' || m.kind === 'kobold_vermin');
    if (wolf) D.teleport(wolf.x - 1.5, wolf.z - 1.5, {});
  });
  await p.waitForTimeout(1500);
  const pre = await read();
  // press 1: real keyboard event, focus can intercept it
  await p.keyboard.press(key.code);
  await p.waitForTimeout(500);
  const afterReal = await read();
  // press 2: synthetic dispatch straight at window - focus cannot intercept this
  await p.evaluate((code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Digit', ''), bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace('Digit', ''), bubbles: true }));
  }, key.code);
  await p.waitForTimeout(500);
  const afterSynthetic = await read();

  out.push({ bindingFromTable: key, pre, afterRealKeyboardPress: afterReal, afterSyntheticWindowDispatch: afterSynthetic });
  const verdict = pre.auto === afterReal.auto && afterReal.auto !== afterSynthetic.auto
    ? 'FOCUS/HANDLING: the real key event did not reach the game but a synthetic window dispatch did -> the row is focus-routed, not handler-bailed'
    : (pre.auto === afterReal.auto && pre.auto === afterSynthetic.auto
      ? 'HANDLER (or not-in-combat): neither route flips it in isolation -> read useAbility, not the DOM'
      : 'PASSES IN ISOLATION: the real press flipped it -> the 3/3 reds on the suite are shape/state-dependent, look at what the suite did immediately before');
  for (const o of out) console.log(JSON.stringify(o));
  console.log('\nVERDICT: ' + verdict + '\n  load: ' + require('fs').readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' '));
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });

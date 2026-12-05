/**
 * Evidence driver for the L3 `settings-escape-menu` worker (lane ui-hud-map-polish).
 * Drives real Chromium (playwright-core, same flags as tools/gameplay_smoke.cjs) against a
 * SERVED dist, captures 1280x720 shots of the Escape menu and asserts the smoke key bindings.
 *
 *   node <this>/capture.cjs http://127.0.0.1:PORT/ <outdir>
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL = process.argv[2] || 'http://127.0.0.1:4355/';
const OUT = process.argv[3] || __dirname;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const rep = (name, ok, info) => {
  rows.push({ name, ok, info });
  console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'INFO'}  ${name}${info !== undefined ? '  -> ' + JSON.stringify(info) : ''}`);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
      '--enable-webgl', '--mute-audio', '--window-size=1280,720',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => rep('pageerror', false, String(e.message).slice(0, 160)));
  await page.goto(URL, { waitUntil: 'load' });
  for (let i = 0; i < 80 && !(await page.evaluate(() => !!window.__WOW_DEBUG__)); i++) await wait(250);
  await wait(1200);
  await page.click('#boot-card .boot-go');
  for (let i = 0; i < 40 && (await page.evaluate(() => window.__WOW_DEBUG__.state().phase !== 'play')); i++) await wait(250);

  const isOpen = () => page.evaluate(() => {
    const e = document.getElementById('esc-menu');
    return !!e && !e.classList.contains('hidden');
  });
  /**
   * Press Escape and WAIT for the state to flip. At SwiftShader frame rates two presses
   * ~300 ms apart can land inside one frame gap, and Input.ts's edge set collapses them into
   * a single toggle — a blind fixed wait manufactures a false FAIL. Retry, and report how
   * many presses the binding actually took (same shape as hud_suite's pressVerified).
   */
  const pressEsc = async (want, tries = 3) => {
    for (let i = 1; i <= tries; i++) {
      await page.keyboard.press('Escape');
      for (let t = 0; t < 16; t++) {
        await wait(120);
        if ((await isOpen()) === want) return i;
      }
    }
    return 0;
  };
  const shot = async (file) => {
    await page.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 92 });
    console.log(`SHOT ${file}`);
  };

  // ---- Esc key cycle: open, close, reopen, close (the smoke test's binding contract)
  const p1 = await pressEsc(true);
  await shot('esc_1_default_page.jpg');
  const p2 = await pressEsc(false);
  const p3 = await pressEsc(true);

  const tabs = await page.evaluate(() => document.querySelectorAll('#esc-menu .esc-tab').length);
  rep(`Esc opens the menu (${p1 || 'never'} press)`, p1 > 0, { presses: p1 });
  rep(`Esc closes the menu (${p2 || 'never'} press)`, p2 > 0, { presses: p2 });
  rep(`Esc reopens the menu (${p3 || 'never'} press)`, p3 > 0, { presses: p3 });

  const greybox = tabs === 0;
  rep(greybox ? 'build is the greybox baseline' : 'options pages present', greybox || tabs === 3, { tabs });

  if (!greybox) {
    const openPage = async (label) => {
      await page.evaluate((l) => {
        const t = Array.from(document.querySelectorAll('#esc-menu .esc-tab')).find((e) => e.textContent.trim() === l);
        t.click();
      }, label);
      await wait(260);
    };
    await openPage('Controls'); await shot('esc_2_controls.jpg');
    rep('Controls page shows the live ability keymap', await page.evaluate(() => {
      const txt = document.getElementById('settings-body').textContent;
      const keys = window.__WOW_DEBUG__.gm.keys();
      return keys.every((k) => txt.includes(k.name)) && /WASD|KeyW|W A S D|W/.test(txt);
    }), await page.evaluate(() => window.__WOW_DEBUG__.gm.keys().map((k) => k.key + ':' + k.id).join(',')));

    await openPage('Audio'); await shot('esc_3_audio.jpg');
    rep('mute button visible on the default page (smoke contract)', await page.evaluate(() => {
      const b = document.querySelector('#esc-menu #menu-mute');
      return !!b && b.getBoundingClientRect().width > 4 && b.getBoundingClientRect().height > 4;
    }));
    // the exact sequence tools/gameplay_smoke.cjs runs, on the real control
    await page.click('#esc-menu #menu-mute'); await wait(220);
    const mutedTxt = await page.evaluate(() => document.getElementById('menu-mute').textContent);
    const audioMuted = await page.evaluate(() => window.__WOW_DEBUG__.audio().muted);
    await shot('esc_4_audio_muted.jpg');
    await page.click('#esc-menu #menu-mute'); await wait(220);
    const unmutedTxt = await page.evaluate(() => document.getElementById('menu-mute').textContent);
    const audioUnmuted = await page.evaluate(() => window.__WOW_DEBUG__.audio().muted);
    rep('mute click reads Muted + RT.audio.isMuted true', /Muted/.test(mutedTxt) && audioMuted === true, { mutedTxt, audioMuted });
    rep('second mute click restores + RT.audio.isMuted false', !/Muted/.test(unmutedTxt) && audioUnmuted === false, { unmutedTxt, audioUnmuted });
    // subscribe to the REAL bus from the driver, so "it emits" is a measurement, not a claim
    await page.evaluate(() => {
      window.__VOL_SEEN__ = null;
      window.__game.bus.on('ui.volume', (p) => { window.__VOL_SEEN__ = p; });
    });
    const vol = await page.evaluate(() => {
      const s = document.querySelector('#esc-menu input[data-vol]');
      if (!s) return null;
      s.value = '55'; s.dispatchEvent(new Event('input', { bubbles: true }));
      return { emitted: window.__VOL_SEEN__, label: s.closest('.esc-opt').textContent.replace(/\s+/g, ' ').trim() };
    });
    rep('master volume slider emits ui.volume {level,muted} on the real bus',
      !!vol && !!vol.emitted && vol.emitted.level === 0.55 && typeof vol.emitted.muted === 'boolean', vol);
    rep('audio page prints live gains', await page.evaluate(() => {
      const t = document.getElementById('settings-body').textContent;
      return /master/i.test(t) && /music/i.test(t) && /amb/i.test(t) && /sfx/i.test(t);
    }));

    const pendingTruth = await page.evaluate(() => ({
      label: (document.querySelector('#esc-menu .esc-opt-l.esc-warn') || {}).textContent || '',
      listener: Array.from(document.querySelectorAll('#esc-menu .elr'))
        .map((r) => r.textContent.replace(/\s+/g, ' ')).find((t) => /ui.volume listener/.test(t)) || '',
      masterGain: window.__WOW_DEBUG__.audio().gains.master,
    }));
    rep('volume label is honest: says pending AND the engine really did not move',
      /pending|no bus listener/.test(pendingTruth.label) && Math.abs(pendingTruth.masterGain - 0.55) > 0.02,
      pendingTruth);

    await openPage('Graphics'); await shot('esc_5_graphics.jpg');
    const before = await page.evaluate(() => ({
      scale: window.__WOW_DEBUG__.game ? null : null,
      w: document.querySelector('canvas').width,
      h: document.querySelector('canvas').height,
    }));
    // move the render-scale slider the way a player does: set the value, fire input.
    // Direction is chosen so the move is always visible even when the governor already
    // bottomed the scale out at 0.40 (what SwiftShader really boots to).
    const after = await page.evaluate(() => {
      const s = document.querySelector('#esc-menu input[data-scale]');
      if (!s) return null;
      const cur = parseFloat(s.value);
      s.value = String(cur > 0.55 ? Math.max(0.4, cur - 0.2) : Math.min(1, cur + 0.3));
      s.dispatchEvent(new Event('input', { bubbles: true }));
      return { from: cur, want: s.value };
    });
    await wait(500);
    const measured = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return {
        buffer: [c.width, c.height],
        css: [Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)],
        slider: (document.querySelector('#esc-menu input[data-scale]') || {}).value,
        readout: (document.querySelector('#esc-menu .esc-live') || {}).textContent,
        tier: window.__WOW_DEBUG__.state().quality,
      };
    });
    await shot('esc_6_graphics_scale_changed.jpg');
    rep(`render backing store really changed (${before.w}x${before.h} -> ${measured.buffer.join('x')})`,
      before.w !== measured.buffer[0] && measured.readout.includes(`${measured.buffer[0]}x${measured.buffer[1]}`),
      { before, after, measured });
    const tierBtns = await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('#esc-menu .esc-tier'));
      b.find((e) => e.dataset.tier === 'full').click();
      return b.map((e) => e.textContent.trim());
    });
    await wait(600);
    rep('Full tier button drives the live governor', await page.evaluate(() => window.__WOW_DEBUG__.state().quality.tier === 'full'), tierBtns);
    await shot('esc_7_graphics_tier_full.jpg');
    const auto = await page.evaluate(() => {
      Array.from(document.querySelectorAll('#esc-menu .esc-tier')).find((e) => e.dataset.tier === 'auto').click();
      return window.__game.tierLock;
    });
    await wait(400);
    const autoState = await page.evaluate(() => ({
      tierLock: window.__game.tierLock,
      readout: document.querySelector('#esc-menu .esc-live').textContent.replace(/\s+/g, ' ').slice(0, 120),
    }));
    rep('Automatic clears Game.tierLock (auto-governor resumes)', auto === false && autoState.tierLock === false, autoState);

    // the menu is modal: WASD behind an open Options panel
    const modal = await page.evaluate(() => document.getElementById('esc-menu').classList.contains('panel'));
    rep('menu carries .panel (Input.ts modal guard applies)', modal === true, { modal });
    // behavioural half of that decision: W held behind the open Options panel must not walk
    const p0 = await page.evaluate(() => ({ ...window.__WOW_DEBUG__.player() }));
    await page.keyboard.down('KeyW'); await wait(1100); await page.keyboard.up('KeyW');
    await wait(200);
    const p1 = await page.evaluate(() => ({ ...window.__WOW_DEBUG__.player() }));
    const drift = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    rep(`W held with the menu open does not walk (drift ${drift.toFixed(2)} m)`, drift < 0.35, { drift });

    // the title-bar ✕ and the Quit to Game button both really close it
    await page.click('#esc-menu .esc-x'); await wait(280);
    rep('title-bar close button closes the window', (await isOpen()) === false);
    const p4 = await pressEsc(true);
    await page.click('#esc-menu .esc-quit'); await wait(280);
    rep('Quit to Game closes the window', (await isOpen()) === false);
    const p5 = await pressEsc(true);                                  // reopen for the final Esc
    const p6 = await pressEsc(false);
    rep(`Esc closes the menu after the buttons (${p6 || 'never'} press)`, p6 > 0, { presses: { p4, p5, p6 } });
  }

  if (greybox) {
    const c2 = await pressEsc(false);
    rep('Esc closes the menu (second close)', c2 > 0);
  }

  fs.writeFileSync(path.join(OUT, 'capture_summary.json'), JSON.stringify({ greybox, rows }, null, 2));
  const failed = rows.filter((r) => r.ok === false);
  console.log(`\n${rows.filter((r) => r.ok === true).length} PASS / ${failed.length} FAIL  (greybox=${greybox})`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('CAPTURE ERROR', e); process.exit(2); });

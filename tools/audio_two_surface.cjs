/**
 * audio_two_surface.cjs — proves the ONE-bus rule across the two sound surfaces that now exist.
 *
 * The lane's chip (src/audio/AudioOptions.ts) and the ui-hud lane's Esc Options window
 * (src/ui/settings.ts) both move the same AudioEngine master. This driver runs REAL input on
 * both (keyboard arrows on the real sliders, real clicks on the real checkbox) and reads only
 * public debug state, to answer four questions with numbers:
 *
 *   A  does the Esc window's fader reach the engine?        (their emit -> my subscriber)
 *   B  does my chip's fader announce on the same bus row?   (my announceLevels -> counter)
 *   C  does one surface's mute flip the other's readout?    (single source of truth)
 *   D  is either surface stale, or covering the other?      (measured, reported, not guessed)
 *
 * Usage: node tools/audio_two_surface.cjs http://127.0.0.1:<port>/   (exit 0 on PASS)
 */
const fs = require('fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL0 = process.argv[2] || 'http://127.0.0.1:4173/';
const ART = process.argv[3] || 'playtests/round3/audio-soundscape';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // Which artifact is the page actually running? Assert it before measuring anything.
  const html = await (await fetch(URL0)).text();
  const served = (html.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [null])[0];
  const onDisk = fs.readdirSync('dist/assets').find((n) => /^index-.*\.js$/.test(n));
  const bundleMatch = !!served && served === `assets/${onDisk}`;

  const out = { url: URL0, servedBundle: served, distBundle: onDisk, bundleMatch, steps: [], errors: [] };
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  });
  try {
    if (!bundleMatch) throw new Error(`served ${served} != dist assets/${onDisk}`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => out.errors.push('PAGEERROR ' + String(e.message).slice(0, 140)));
    page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 140)); });
    await page.goto(URL0 + '?nosave=1&audio=1', { waitUntil: 'load' });
    await sleep(9000);
    await page.mouse.click(640, 360);                 // trusted gesture opens the context
    await sleep(3000);

    const lane = () => page.evaluate(() => (window.__AUDIO_LANE__ ? window.__AUDIO_LANE__() : null));
    const chipCentre = async () => page.evaluate(() => {
      const r = document.getElementById('audio-chip')?.getBoundingClientRect();
      return r ? [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)] : null;
    });
    const shot = (n) => page.screenshot({ path: `${ART}/${n}` }).catch(() => {});

    const base = await lane();
    out.baseline = { master: base.levels.master, muted: base.muted, volumeEvents: base.volumeEvents };

    // ---------- A: the ui-hud lane's Esc Options window fader -> my subscriber ----------
    await page.keyboard.press('Escape');
    await sleep(700);
    let menuOpen = await page.evaluate(() => {
      const m = document.getElementById('esc-menu');
      return !!m && getComputedStyle(m).display !== 'none';
    });
    if (!menuOpen) {                                   // fall back to whatever opens the menu
      for (const sel of ['#menu-button', '.esc-open', '#esc-open']) {
        const b = await page.$(sel);
        if (b) { await b.click(); await sleep(600); }
        menuOpen = await page.evaluate(() => {
          const m = document.getElementById('esc-menu');
          return !!m && getComputedStyle(m).display !== 'none';
        });
        if (menuOpen) break;
      }
    }
    out.escMenuOpen = menuOpen;
    // the Audio/Sound tab, if the window is paged
    const tab = await page.evaluateHandle(() => {
      const m = document.getElementById('esc-menu');
      if (!m) return null;
      return [...m.querySelectorAll('button, .esc-tab, [role=tab]')]
        .find((b) => /sound|audio/i.test(b.textContent || '')) || null;
    });
    const tabEl = tab.asElement();
    if (tabEl) { await tabEl.click(); await sleep(500); }
    out.audioTabClicked = !!tabEl;

    const volSel = '#esc-menu input[data-vol="master"]';
    const theirs = await page.$(volSel);
    out.escVolumeSliderFound = !!theirs;
    if (theirs) {
      out.escSliderInitialValue = await theirs.evaluate((e) => e.value);
      await theirs.focus();
      for (let i = 0; i < 10; i++) { await page.keyboard.press('ArrowLeft'); await sleep(70); }
      await sleep(400);
      const after = await lane();
      out.A_theirsToFader = {
        escSliderValue: await theirs.evaluate((e) => e.value),
        engineMaster: after.levels.master,
        busRowsSeen: after.volumeEvents - out.baseline.volumeEvents,
        movedFrom: out.baseline.master,
      };
      await sleep(1300);                               // my chip polls the engine once a second
      out.A_chipFollowed = await page.evaluate(() => ({
        chipText: document.getElementById('audio-chip')?.textContent ?? null,
        myMasterSlider: document.getElementById('aud-master')?.value ?? null,
      }));
      await shot('two_surface_01_their_fader.png');
    }

    // ---------- B: my chip's fader announces on the SAME bus row ----------
    const before2 = await lane();
    const chip = await page.$('#audio-chip');
    await chip.click();
    await sleep(500);
    const mine = await page.$('#aud-master');
    await mine.focus();
    for (let i = 0; i < 8; i++) { await page.keyboard.press('ArrowRight'); await sleep(70); }
    await sleep(400);
    const after2 = await lane();
    out.B_mineToBus = {
      mySliderValue: await mine.evaluate((e) => e.value),
      engineMaster: after2.levels.master,
      busRowsSeen: after2.volumeEvents - before2.volumeEvents,
    };
    // does their window's own slider know the level moved? (measured staleness, their file)
    if (theirs) out.B_theirSliderStillShows = await theirs.evaluate((e) => e.value);
    await shot('two_surface_02_my_fader.png');

    // ---------- C: one surface's mute flips the other's readout, and the bus goes silent ----
    const rmsSample = async () => {
      await sleep(2500);
      const l = await lane();
      return l.rms;
    };
    out.rmsAudible = await rmsSample();
    const muteBtn = await page.$('#menu-mute');
    out.escMuteFound = !!muteBtn;
    if (muteBtn) {
      await muteBtn.click();
      await sleep(1300);
      const l = await lane();
      out.rmsMuted = await rmsSample();
      out.C_muteFromEsc = {
        engineMuted: l.muted,
        busRowsSeen: l.volumeEvents - after2.volumeEvents,
        chipTextAfter: await page.evaluate(() => document.getElementById('audio-chip')?.textContent ?? null),
      };
      await shot('two_surface_03_muted_from_esc.png');
      await muteBtn.click();
      await sleep(1300);
      out.rmsUnmuted = await rmsSample();
      // and the reverse direction: mute from MY button, read THEIR checkbox
      const myMute = await page.$('#audio-mute');
      await myMute.click();
      await sleep(1300);
      out.C_muteFromMine = {
        engineMuted: (await lane()).muted,
        escMuteLabel: await page.evaluate(() => document.getElementById('menu-mute')?.textContent ?? null),
      };
      await myMute.click();
      await sleep(900);
    }

    // ---------- D: is the Esc window covering my chip? ----------
    const centre = await chipCentre();
    out.chipCentre = centre;
    if (centre) {
      out.chipUnderEscMenu = await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        if (!e) return 'null';
        const own = e.id === 'audio-chip' || !!e.closest('#audio-chip');
        return own ? '(my chip)' : `${e.id || e.tagName}${(e.textContent || '').trim().slice(0, 20) ? ': ' + (e.textContent || '').trim().slice(0, 20) : ''}`;
      }, centre);
    }
    out.final = await lane();
    await shot('two_surface_04_final.png');
    await page.close();
    await ctx.close();

    const A = out.A_theirsToFader, B = out.B_mineToBus;
    out.pass = !!(bundleMatch && menuOpen && theirs && chip && muteBtn
      && A && A.busRowsSeen > 0 && A.engineMaster < A.movedFrom
      && B && B.busRowsSeen > 0 && B.engineMaster > A.engineMaster
      && out.C_muteFromEsc && out.C_muteFromEsc.engineMuted === true
      && out.rmsMuted === 0 && out.rmsAudible > 0 && out.rmsUnmuted > 0
      && out.C_muteFromMine && out.C_muteFromMine.engineMuted === true
      && out.errors.length === 0 && out.final.moduleErrors && Object.keys(out.final.moduleErrors).length === 0);
  } finally {
    await browser.close().catch(() => {});            // OPS hygiene rule (1): always close
  }
  console.log(JSON.stringify(out, null, 2));
  console.log(out.pass ? '[two-surface] PASS' : '[two-surface] FAIL');
  process.exit(out.pass ? 0 : 1);
})().catch((e) => { console.error('[two-surface] fatal', e); process.exit(1); });

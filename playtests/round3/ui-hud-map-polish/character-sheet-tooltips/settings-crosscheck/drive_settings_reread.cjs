'use strict';
/**
 * drive_settings_reread.cjs — before/after evidence for the two Esc-Options volume one-liners
 * the audio soundscape lane measured and handed over
 * (playtests/round3/audio-soundscape/LANE_REPORT.md, "Two lines handed to the ui-hud lane").
 *
 *   node playtests/round3/settings-fader-reread/drive_settings_reread.cjs            # own dist
 *   node playtests/round3/settings-fader-reread/drive_settings_reread.cjs <dir> <port>
 *
 * Rules this driver holds itself to (the three vacuous-pass shapes this round agreed):
 *   · it serves its OWN dist and refuses to measure until the served HTML names that bundle;
 *   · every "it works" row is checked against an INDEPENDENT reading of the engine
 *     (`__AUDIO_LANE__().levels.master`), never against the panel's own claim;
 *   · a row the host cannot exercise is UNMEASURABLE — not red, not green;
 *   · the label row is a state-vs-CLAIM test: the engine is asked first whether it actually
 *     holds the number the fader asked for, and only then is the label required to agree.
 */
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const ROOT = process.argv[2] || '/root/orca/workspaces/wow-northshire-agentic/l3-character-sheet-tooltips';
const PORT = Number(process.argv[3] || 0) || 41781;
const ART = path.join(ROOT, 'playtests/round3/settings-fader-reread');
const URL = `http://127.0.0.1:${PORT}/?nosave=1&audio=1`;
const results = [];
const artifacts = {};

function check(name, ok, info) {
  const state = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE';
  results.push({ name, state, info: info === undefined ? '' : String(info).slice(0, 220) });
  console.log(`${state.padEnd(11)} ${name}${info !== undefined ? '  :: ' + String(info).slice(0, 170) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Get the parchment out of the way. Its own button is the trusted user gesture the audio
 * autoplay gate wants, so clicking the button does both jobs — clicking blindly at the centre
 * of the screen just hits the card and Playwright retries it forever.
 */
async function dismissBoot(page) {
  const go = await page.$('#boot-card .boot-go');
  if (go) { await go.click().catch(() => {}); return; }
  await page.evaluate(() => { const c = document.getElementById('boot-card'); if (c) c.classList.add('done'); });
}

/**
 * Put the Options window in a KNOWN state. The game reads the keyboard once per frame, so a
 * press can be swallowed when the host is loaded (measured on this very lane's box: 3-4 fps at
 * loadavg 132), and a driver that assumes its Escape landed desynchronises and then measures
 * the wrong thing. Press, verify, retry up to three times, and report what actually happened —
 * every row downstream of this reads a state it can see.
 */
async function settleMenu(page, want) {
  const vis = () => page.evaluate(() => { const m = document.querySelector('#esc-menu'); return !!m && !m.classList.contains('hidden'); });
  for (let i = 0; i < 4; i++) {
    if ((await vis()) === want) return true;
    await page.keyboard.press('Escape');
    await sleep(900);
  }
  return (await vis()) === want;
}

async function assertFreePort(port) {
  await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', () => reject(new Error(`port ${port} already in use — pass another as argv[3]`)));
    s.once('listening', () => { s.close(resolve); });
    s.listen(port, '127.0.0.1');
  });
}

(async () => {
  fs.mkdirSync(path.join(ART, 'after'), { recursive: true });
  fs.mkdirSync(path.join(ART, 'before'), { recursive: true });
  await assertFreePort(PORT);
  const onDisk = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8'))[1];
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: path.join(ROOT, 'dist'), stdio: 'ignore' });
  try {
    await sleep(1500);
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' }));
    console.log(`bundle: built=${onDisk} served=${served ? served[1] : 'NONE'}`);
    if (!served || served[1] !== onDisk) throw new Error('SERVED BUNDLE MISMATCH — refusing to measure');

    const browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(30000);
    const errs = [];
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });

    await page.goto(URL, { waitUntil: 'load' });
    await sleep(9000);
    await dismissBoot(page);                       // the parchment's button IS the trusted gesture
    await sleep(2500);

    const lane = () => page.evaluate(() => (window.__AUDIO_LANE__ ? window.__AUDIO_LANE__() : null));
    const base = await lane();
    artifacts.laneAtBoot = base && { master: base.levels.master, muted: base.muted, volumeEvents: base.volumeEvents };
    check('the audio lane seam is readable (the probe reads levels the same way)', !!base, JSON.stringify(artifacts.laneAtBoot));
    if (!base) throw new Error('no __AUDIO_LANE__ seam — this build carries no audio lane, nothing to measure');
    const held = () => page.evaluate(() => (window.__AUDIO_LANE__() || {}).levels?.master ?? null);
    const fader = () => page.evaluate(() => {
      const i = document.querySelector('#esc-menu input[data-vol="master"]');
      return i ? i.value : null;
    });
    const label = () => page.evaluate(() => {
      const i = document.querySelector('#esc-menu input[data-vol="master"]');
      if (!i) return null;
      const row = i.closest('div');
      const l = row && row.querySelector('.esc-opt-l');
      return l ? { text: l.textContent.trim(), warn: l.classList.contains('esc-warn') } : null;
    });
    /** The engine's scaled master GAIN (what the old detector watched) — debugState, not the
     *  lane seam: `__AUDIO_LANE__().levels.master` is the INTENT, this is intent × MASTER_BASE. */
    const gain = () => page.evaluate(() => window.__WOW_DEBUG__?.audio?.()?.gains?.master ?? null);

    // ---- 1. the smoke contract this file must never break ------------------------------
    const open1 = await settleMenu(page, true);
    check('Escape opens the Options window (smoke contract)', open1);
    await page.screenshot({ path: path.join(ART, 'after/options_open.jpg') });

    // ---- 2. DEFECT 1a — the fader must open at the level the ENGINE holds ---------------
    const openFader = await fader();
    const openHeld = await held();
    const wantAtOpen = openHeld === null ? null : String(Math.round(openHeld * 100));
    check('opening Esc shows the level the engine actually holds (no hard-coded seed)',
      openFader === null || wantAtOpen === null ? null : openFader === wantAtOpen,
      `fader=${openFader} engine holds=${openHeld} → should print ${wantAtOpen}`);

    // ---- 3. DEFECT 1b — the fader must FOLLOW the other surface -------------------------
    // The audio chip's own fader is a real control on a real bus row. The window's open/closed
    // state is ASSERTED at every step: a row measured against an assumed state is worth nothing
    // (that is the same lesson as the zero-rect clamp), so a precondition that will not hold
    // makes the row UNMEASURABLE instead of silently red.
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    const shut = await settleMenu(page, false);
    check('the window is verifiably closed before the other surface is moved', shut);
    const chip = await page.$('#audio-chip');
    check('the audio chip is present (the other surface)', !!chip);
    if (!chip || !shut) {
      check('the Esc fader follows a level moved on the OTHER surface (cross-surface re-read)', null, 'precondition unavailable on this build');
    } else {
      await chip.click(); await sleep(600);
      const mine = await page.$('#aud-master');
      if (!mine) {
        check('the Esc fader follows a level moved on the OTHER surface (cross-surface re-read)', null, 'no #aud-master on this build');
      } else {
        await mine.focus();
        for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowLeft'); await sleep(110); }
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await sleep(2000);                          // the chip polls the engine once a second
        artifacts.afterChipMoved = await lane();
        const reopened = await settleMenu(page, true);
        await sleep(600);
        const f2 = await fader();
        const h2 = await held();
        const want2 = h2 === null ? null : String(Math.round(h2 * 100));
        check('the window is verifiably open again before the fader is read', reopened);
        check('the Esc fader follows a level moved on the OTHER surface (cross-surface re-read)',
          !reopened || f2 === null || want2 === null ? null : f2 === want2,
          `chip moved the engine to ${h2}; Esc fader reads ${f2} (it used to freeze at its last emit)`);
        await page.screenshot({ path: path.join(ART, 'after/fader_followed.jpg') });
      }
    }

    // ---- 4. DEFECT 2 — the label may only say "pending" while that is TRUE --------------
    // (4a runs first because it must be measured from a state with no prior large jump)
    // One arrow key is what a player actually presses. The engine is asked FIRST whether it took
    // the number; only if it did is the label required to stop warning about a pending bus.
    // ---- 4a. THE discriminating case for the label: a net-zero round trip ------------
    // ArrowLeft then ArrowRight leaves the level exactly where it was. The engine is then
    // demonstrably holding the number the fader shows, yet the old verdict could never flip:
    // the engine scales the level (MASTER_BASE 0.9), so a 1 % step moves the master GAIN by
    // 0.009 — under the old detector's own 0.01 threshold — and its comment even says a
    // re-emit "leaves the previous verdict alone". That arithmetic is measured here, not
    // asserted: the row records the actual gain delta and only demands the label be honest
    // when the step really is invisible to a change detector. Where the step is big (the
    // pre-fix build, whose mis-seeded fader turns one arrow into a ~9 % jump — itself the
    // other defect), the premise does not hold and the row says so instead of pretending.
    const g0 = await gain();
    await page.evaluate(() => { const i = document.querySelector('#esc-menu input[data-vol="master"]'); if (i) i.focus(); });
    await sleep(250);
    await page.keyboard.press('ArrowLeft');
    await sleep(700);
    const g1 = await gain();
    await page.keyboard.press('ArrowRight');
    await sleep(900);
    const g2 = await gain();
    const askedNet = await fader();
    const holdsNet = await held();
    const labNet = await label();
    const netZeroHeld = holdsNet !== null && askedNet !== null && Math.abs(holdsNet - parseFloat(askedNet) / 100) <= 0.005;
    const stepDelta = g0 !== null && g1 !== null ? Math.abs(g1 - g0) : null;
    artifacts.netZero = { askedFader: askedNet, engineHolds: holdsNet, label: labNet, gainBefore: g0, gainAfterLeft: g1, gainAfterRight: g2, oneStepGainDelta: stepDelta };
    check('after a net-zero round trip the engine still holds the number the fader shows (control)',
      netZeroHeld, JSON.stringify(artifacts.netZero).slice(0, 190));
    check('one 1 % step is INVISIBLE to a change detector (measured gain delta < 0.01) yet the label reads applied',
      !netZeroHeld || stepDelta === null ? null
        : stepDelta >= 0.01 ? null
          : (labNet !== null && !/pending/i.test(labNet.text) && labNet.warn === false),
      `gain ${g0} → ${g1} (Δ=${stepDelta}, old threshold 0.01); label=${JSON.stringify(labNet)}`);
    await page.screenshot({ path: path.join(ART, 'after/label_net_zero.jpg') });

    const before4 = await lane();
    const openNow = await page.evaluate(() => { const m = document.querySelector('#esc-menu'); return !!m && !m.classList.contains('hidden'); });
    await page.evaluate(() => { const i = document.querySelector('#esc-menu input[data-vol="master"]'); if (i) i.focus(); });
    await sleep(300);
    await page.keyboard.press('ArrowLeft');
    await sleep(900);
    const after4 = await lane();
    const asked = await fader();
    const holds = await held();
    const lab = await label();
    artifacts.oneNudge = { windowWasOpen: openNow, before: before4?.levels?.master, after: after4?.levels?.master, askedFader: asked, engineHolds: holds, label: lab };
    const engineAnswered = holds !== null && asked !== null && Math.abs(holds - parseFloat(asked) / 100) <= 0.005;
    check('a single 1 % nudge reaches the bus (engine holds the number the fader asked for)',
      !openNow ? null : engineAnswered, JSON.stringify(artifacts.oneNudge).slice(0, 190));
    check('and the label then agrees with that measured fact — no "pending" over a live bus',
      !openNow || !engineAnswered ? null : (lab !== null && !/pending/i.test(lab.text) && lab.warn === false),
      JSON.stringify(lab));
    await page.screenshot({ path: path.join(ART, 'after/label_after_nudge.jpg') });

    // and the honesty of the resting state: before this window has emitted anything it has NOT
    // proven a listener, so "pending" is the truthful word. Re-load and check it is still said.
    await page.goto(URL, { waitUntil: 'load' });
    await sleep(7000);
    await dismissBoot(page);
    await sleep(1500);
    await settleMenu(page, true);
    const lab0 = await label();
    artifacts.restingLabel = lab0;
    check('at rest, before this window emits, the label still says pending (not deleted honesty)',
      lab0 === null ? null : /pending/i.test(lab0.text), JSON.stringify(lab0));
    await page.screenshot({ path: path.join(ART, 'after/label_at_rest.jpg') });

    // ---- 5. the smoke contract again, both directions ------------------------------------
    const mute = await page.$('#menu-mute');
    check('the mute button still exists at #menu-mute (smoke clicks it)', !!mute);
    if (mute) {
      await mute.click(); await sleep(700);
      const t = await page.evaluate(() => document.getElementById('menu-mute')?.textContent ?? null);
      check('clicking it still yields the string the smoke reads', t === 'Sound: Muted', t);
      await mute.click(); await sleep(500);
    }
    check('Escape closes the window (smoke contract)', await settleMenu(page, false));

    artifacts.errors = errs;
    check('no console/page errors on this build', errs.length === 0, errs.join(' | '));
    fs.writeFileSync(path.join(ART, 'evidence.json'), JSON.stringify({ root: ROOT, bundle: onDisk, url: URL, artifacts, results }, null, 2));
    const p = results.filter((r) => r.state === 'PASS').length;
    const f = results.filter((r) => r.state === 'FAIL').length;
    const u = results.filter((r) => r.state === 'UNMEASURABLE').length;
    console.log(`SUMMARY bundle=${onDisk} PASS=${p} FAIL=${f} UNMEASURABLE=${u} of ${results.length}`);
    await browser.close();
  } catch (e) {
    console.log('FATAL ' + (e && e.message));
    process.exitCode = 1;
  } finally {
    try { srv.kill('SIGKILL'); } catch { /* already gone */ }
  }
})();

/**
 * audio-rig probe (audio-soundscape lane evidence tool — unique filename, no lane collision).
 *
 * Proves the lane's rig is live on a build it can NAME: serves a dist directory, asserts the
 * bundle name out of the returned HTML, boots the game in headless Chromium (WebGL2
 * SwiftShader), dismisses the boot card with a TRUSTED click (the autoplay gate needs a real
 * gesture), drives a little gameplay, then reads window.__AUDIO_LANE__ / __WOW_DEBUG__ and
 * writes playtests/round3/audio-soundscape/rig_probe.json + screenshots.
 *
 *   node tools/audio_lane_probe.cjs http://127.0.0.1:4321/ [label]
 *
 * Exit 0 only when: the served bundle matches dist/, the lane attached, and master RMS > 0
 * at some point (i.e. the graph is really rendering signal, not just constructed).
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const RAW_URL = process.argv[2] || 'http://127.0.0.1:4321/';
const LABEL = process.argv[3] || 'lane';
const URL = /nosave=1/.test(RAW_URL) ? RAW_URL : RAW_URL + (RAW_URL.includes('?') ? '&' : '?') + 'nosave=1&audio=1';
const OUT = path.join(__dirname, '..', 'playtests', 'round3', 'audio-soundscape');
fs.mkdirSync(OUT, { recursive: true });

/** The bundle the SERVER is serving, read out of its own index.html — a 200 proves a port
 *  answers, not that it answers with this artifact. */
async function servedBundle() {
  const res = await fetch(RAW_URL.replace(/\/$/, '') + '/');
  const html = await res.text();
  const m = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
  return m ? m[0] : null;
}

function expectedBundle() {
  const dir = path.join(__dirname, '..', 'dist', 'assets');
  const f = fs.readdirSync(dir).find((n) => /^index-.*\.js$/.test(n));
  return f ? `assets/${f}` : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const want = expectedBundle();
  const got = await servedBundle();
  const bundleOk = !!want && got === want;
  console.log(`[probe] served bundle = ${got}  expected = ${want}  match=${bundleOk}`);
  if (!bundleOk) {
    console.error('[probe] REFUSING to measure: the port is not serving this checkout\'s dist');
    process.exit(2);
  }

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: [
      '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => logs.push('PAGEERROR ' + String(e.message).slice(0, 200)));

  await page.goto(URL, { waitUntil: 'load' });
  await sleep(6500);
  await page.mouse.click(640, 360);          // trusted gesture: boot card + audio gate
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, `${LABEL}_01_options_closed.png`) });

  // open the lane's sound panel and shoot it (evidence for the mute/volume UI requirement)
  const chip = await page.$('#audio-chip');
  let panelOpen = false;
  if (chip) {
    await chip.click();
    await sleep(400);
    panelOpen = await page.evaluate(() => document.querySelector('#audio-options')?.classList.contains('open') ?? false);
    await page.screenshot({ path: path.join(OUT, `${LABEL}_02_options_open.png`) });
  }

  // drive the game a little: walk, then whatever the player can reach
  await page.keyboard.down('w');
  await sleep(2200);
  await page.keyboard.up('w');
  await sleep(400);
  await page.keyboard.press('1');            // auto-attack / ability keys if a target exists
  await sleep(1200);

  const sample = async () => page.evaluate(() => {
    const lane = window.__AUDIO_LANE__ ? window.__AUDIO_LANE__() : null;
    const dbg = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.audio ? window.__WOW_DEBUG__.audio() : null;
    return { lane, bank: dbg };
  });

  // RMS over a short window: max of samples is the honest "did sound ever come out" number
  const rms = [];
  for (let i = 0; i < 24; i++) {
    const s = await sample();
    if (s.lane) rms.push(s.lane.rms);
    await sleep(120);
  }
  const finalState = await sample();
  await page.screenshot({ path: path.join(OUT, `${LABEL}_03_after_play.png`) });

  const out = {
    label: LABEL,
    at: new Date().toISOString(),
    url: URL,
    servedBundle: got,
    expectedBundle: want,
    bundleMatch: bundleOk,
    panelOpen,
    maxRms: rms.length ? Math.max(...rms) : 0,
    rmsSamples: rms.map((v) => +v.toFixed(4)),
    lane: finalState.lane,
    bank: finalState.bank,
    consoleErrors: logs.slice(0, 20),
  };
  fs.writeFileSync(path.join(OUT, `rig_probe_${LABEL}.json`), JSON.stringify(out, null, 2));
  console.log(`[probe] attached=${finalState.lane?.attached} ctx=${finalState.lane?.ctx} maxRms=${out.maxRms} panelOpen=${panelOpen}`);
  console.log(`[probe] lane cues=${JSON.stringify(finalState.lane?.cues ?? {})}`);
  console.log(`[probe] bank cues=${JSON.stringify(finalState.bank?.cues ?? {})}`);
  console.log(`[probe] moduleErrors=${JSON.stringify(finalState.lane?.moduleErrors ?? {})}`);
  await browser.close();
  const ok = finalState.lane?.attached === true && out.maxRms > 0.0005 && logs.length === 0;
  console.log(ok ? '[probe] PASS' : '[probe] FAIL');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('[probe] ERR', e); process.exit(1); });

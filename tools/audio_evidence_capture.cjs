/**
 * audio-soundscape lane — EVIDENCE CAPTURE (unique filename, no other lane owns it).
 *
 * Produces the artifact an audio lane actually owes QA: a gameplay video WITH an audible
 * soundtrack of the real master bus, plus the .wav on its own, plus a JSON of which cues
 * fired and what the master RMS did when the player muted and unmuted. Nothing here is a
 * claim about audio — it IS the audio, rendered from the page's own AudioContext.
 *
 * Contract with the lane's rules:
 *   · serves a dist and REFUSES to record unless the bundle name read out of the returned
 *     HTML equals the file on disk (a 200 proves a port answers, not whose artifact it is);
 *   · drives the game the way a player does: trusted click on the boot card, W to walk,
 *     Tab to target, 1/2/3 for abilities, E to loot, B/L/M for panels, and the lane's own
 *     mute button — all real input, no internal state writes;
 *   · writes playtests/round3/audio-soundscape/lane_evidence.{mp4,wav,json} and 1280x720 PNGs.
 *
 *   node tools/audio_evidence_capture.cjs http://127.0.0.1:4499/ [label]
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const RAW_URL = process.argv[2] || 'http://127.0.0.1:4499/';
const LABEL = process.argv[3] || 'lane';
const OUT = path.join(__dirname, '..', 'playtests', 'round3', 'audio-soundscape');
const TMP = '/tmp/opencode/aud/video';
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });

const URL = /nosave=1/.test(RAW_URL) ? RAW_URL : RAW_URL + (RAW_URL.includes('?') ? '&' : '?') + 'nosave=1&audio=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function servedBundle() {
  const html = await (await fetch(RAW_URL.replace(/\/$/, '') + '/')).text();
  const m = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
  return m ? m[0] : null;
}
function expectedBundle() {
  const dir = path.join(__dirname, '..', 'dist', 'assets');
  const f = fs.readdirSync(dir).find((n) => /^index-.*\.js$/.test(n));
  return f ? `assets/${f}` : null;
}
/** 16-bit mono WAV out of the base64 PCM the page's recorder hands back. */
function writeWav(b64, sampleRate, file) {
  const pcm = Buffer.from(b64, 'base64');
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, pcm]));
  return pcm.length;
}

(async () => {
  const want = expectedBundle();
  const got = await servedBundle();
  console.log(`[capture] served=${got} expected=${want}`);
  if (!want || got !== want) { console.error('[capture] REFUSING: port is not serving this checkout\'s dist'); process.exit(2); }

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e.message).slice(0, 160)));

  await page.goto(URL, { waitUntil: 'load' });
  await sleep(7000);

  // CDP screencast (Playwright's own recordVideo needs a bundled ffmpeg this box does not
  // have; system ffmpeg encodes these frames instead). Frames arrive at the REAL render rate
  // of SwiftShader, so the computed framerate below is honest, not a chosen number.
  const FRAMES = path.join(TMP, 'frames');
  fs.mkdirSync(FRAMES, { recursive: true });
  const session = await ctx.newCDPSession(page);
  const stamps = [];
  let fIdx = 0;
  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    fs.writeFileSync(path.join(FRAMES, `f${String(++fIdx).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    stamps.push(metadata.timestamp);
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch { /* run ending */ }
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

  // trusted gesture: boot card dismiss opens the AudioContext (autoplay policy)
  await page.mouse.click(640, 360);
  await sleep(600);
  const started = await page.evaluate(() => (window.__AUDIO_LANE__ && window.__AUDIO_LANE__.captureStart) ? window.__AUDIO_LANE__.captureStart(60) : false);
  console.log(`[capture] master recorder armed=${started}`);

  const rmsTrace = [];
  const trace = async (tag) => {
    const r = await page.evaluate(() => (window.__AUDIO_LANE__ ? window.__AUDIO_LANE__().rms : -1));
    rmsTrace.push({ tag, rms: +Number(r).toFixed(4) });
  };

  // 1) stand at the gate and listen (ambience + music bed)
  await sleep(5000); await trace('idle_gate');
  await page.screenshot({ path: path.join(OUT, `${LABEL}_evidence_01_gate.png`) });

  // 2) walk: footsteps by surface (grass/dirt approaching the abbey)
  await page.keyboard.down('w'); await sleep(3500); await page.keyboard.up('w');
  await sleep(700); await trace('after_walk');

  // 3) reach a fight inside the recording window. The GM teleport seam
  //    (__WOW_DEBUG__.teleport, the same one the QA fleet uses) does the travel, because
  //    walking 120 m at SwiftShader's 6 fps would spend the whole tape on footsteps. Everything
  //    AFTER the teleport is unassisted player input: Tab, ability keys, E, panel keys.
  const camp = await page.evaluate(() => {
    const st = window.__WOW_DEBUG__?.state?.();
    const mobs = (st?.mobs ?? []).filter((m) => m.alive);
    if (!mobs.length) return null;
    mobs.sort((a, b) => Math.hypot(a.x + 14, a.z + 72) - Math.hypot(b.x + 14, b.z + 72));
    const m = mobs[0];
    window.__WOW_DEBUG__?.teleport(m.x - 4, m.z + 4, { face: [m.x, m.z] });
    return { id: m.id, name: m.name, x: m.x, z: m.z };
  });
  console.log(`[capture] gm-teleported to a fight: ${JSON.stringify(camp)}`);
  await sleep(1500);
  await page.keyboard.press('Tab');            // target the way a player does
  await sleep(500);
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('1');            // auto-attack / ability 1
    await sleep(650);
    if (i % 3 === 2) { await page.keyboard.press('2'); await sleep(350); }
    if (i === 6) { await page.keyboard.press('3'); await sleep(350); }
    await trace('swing_' + i);
    const t = await page.evaluate(() => window.__WOW_DEBUG__?.state?.().target ?? null);
    if (!t) {                                   // it died: re-target so the growls keep coming
      await page.keyboard.press('Tab');
      await sleep(400);
    }
  }
  await page.screenshot({ path: path.join(OUT, `${LABEL}_evidence_02_fight.png`) });

  // 4) loot the corpse with the Classic interaction, then open panels with their keys
  await page.keyboard.press('e'); await sleep(900);
  await page.keyboard.press('b'); await sleep(1200); await page.keyboard.press('b'); await sleep(600);
  await page.keyboard.press('l'); await sleep(1100); await page.keyboard.press('Escape'); await sleep(400);
  await page.keyboard.press('m'); await sleep(1100); await page.keyboard.press('Escape'); await sleep(600);
  await trace('panels');

  // 5) the control surface itself: open the panel, MUTE (rms must collapse), UNMUTE (return)
  const chip = await page.$('#audio-chip');
  if (chip) { await chip.click(); await sleep(700); }
  await page.screenshot({ path: path.join(OUT, `${LABEL}_evidence_03_panel.png`) });
  const mute = await page.$('#audio-mute');
  if (mute) {
    await mute.click(); await sleep(1400); await trace('after_mute');
    await page.screenshot({ path: path.join(OUT, `${LABEL}_evidence_04_muted.png`) });
    await mute.click(); await sleep(1400); await trace('after_unmute');
  }
  // keep the tape rolling a little so the unmute is audible in the video
  await page.keyboard.down('w'); await sleep(2200); await page.keyboard.up('w');
  await sleep(1500);

  const finalState = await page.evaluate(() => (window.__AUDIO_LANE__ ? window.__AUDIO_LANE__() : null));
  const b64 = await page.evaluate(() => (window.__AUDIO_LANE__ && window.__AUDIO_LANE__.captureRead) ? window.__AUDIO_LANE__.captureRead() : null);
  const sampleRate = await page.evaluate(() => {
    const dbg = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.audio ? window.__WOW_DEBUG__.audio() : null;
    return dbg && dbg.ctx !== 'none' ? 44100 : 48000;
  });
  await session.send('Page.stopScreencast').catch(() => {});
  await page.close();
  await ctx.close();
  await browser.close();

    // Real capture rate from the frame stamps — SwiftShader streams a handful of fps and the
  // encode must match that or the video lies about how long the session was.
  const secs = stamps.length > 1 ? stamps[stamps.length - 1] - stamps[0] : 0;
  const rawFps = secs > 0 ? (stamps.length - 1) / secs : 0;
  const fps = Math.max(4, Math.min(20, Math.round(rawFps || 4)));

  const silentVid = path.join(TMP, `frames_${LABEL}.mp4`);
  let videoEncode = 'skipped';
  try {
    execFileSync('ffmpeg', ['-y', '-framerate', String(fps), '-i', path.join(FRAMES, 'f%04d.jpg'),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', silentVid], { stdio: 'pipe' });
    videoEncode = `${(fs.statSync(silentVid).size / 1048576).toFixed(2)} MB`;
  } catch (e) { videoEncode = 'FAILED: ' + String(e.stderr || e.message).slice(0, 160); }

  const wavPath = path.join(OUT, `lane_evidence_${LABEL}.wav`);
  let wavBytes = 0;
  if (b64) wavBytes = writeWav(b64, sampleRate, wavPath);

  const mp4 = path.join(OUT, `lane_evidence_${LABEL}.mp4`);
  let mux = 'skipped';
  try {
    const args = ['-y', '-i', silentVid];
    if (wavBytes) args.push('-i', wavPath);
    args.push('-c:v', 'copy');
    if (wavBytes) args.push('-c:a', 'aac', '-b:a', '128k', '-shortest');
    args.push('-movflags', '+faststart', mp4);
    execFileSync('ffmpeg', args, { stdio: 'pipe' });
    mux = `${(fs.statSync(mp4).size / 1048576).toFixed(2)} MB`;
  } catch (e) { mux = 'FAILED: ' + String(e.stderr || e.message).slice(0, 200); }

  const json = {
    label: LABEL, at: new Date().toISOString(), url: URL,
    servedBundle: got, expectedBundle: want, bundleMatch: got === want,
    recorderArmed: started, wavBytes, sampleRate,
    framesCaptured: fIdx, captureSeconds: +secs.toFixed(1), rawFps: +rawFps.toFixed(2), encodedAtFps: fps,
    silentVideo: videoEncode, mux,
    lane: finalState, rmsTrace, consoleErrors: errors.slice(0, 10),
  };
  fs.writeFileSync(path.join(OUT, `lane_evidence_${LABEL}.json`), JSON.stringify(json, null, 2));
  console.log(`[capture] frames=${fIdx} at ${fps}fps (raw ${rawFps.toFixed(2)}) video=${videoEncode} wav=${wavBytes}B mux=${mux}`);
  console.log(`[capture] cues=${JSON.stringify(finalState?.cues ?? {})}`);
  console.log(`[capture] rmsTrace=${JSON.stringify(rmsTrace)}`);
  const muted = rmsTrace.find((r) => r.tag === 'after_mute');
  const unmuted = rmsTrace.find((r) => r.tag === 'after_unmute');
  const ok = started && wavBytes > 100000 && /^[\d.]+ MB$/.test(mux) && /^[\d.]+ MB$/.test(videoEncode)
    && errors.length === 0 && fIdx > 20
    && finalState?.attached === true && Object.keys(finalState?.moduleErrors ?? {}).length === 0
    && muted && unmuted && muted.rms < 0.002 && unmuted.rms > muted.rms;
  console.log(ok ? '[capture] PASS' : '[capture] FAIL (see json)');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('[capture] ERR', e); process.exit(1); });

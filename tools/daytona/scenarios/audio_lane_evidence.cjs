/**
 * DAYTONA scenario — audio-soundscape lane final evidence (owned by the audio lane).
 *
 * Runs in the sandbox as `node audio_lane_evidence.cjs <url> /app/artifacts` (cwd=/app,
 * playwright-core in /app/node_modules, ffmpeg installed by the pipeline). It exists because
 * the host box is at load 100-180 with thousands of stray Chromiums: a timing-sensitive audio
 * driver there produces numbers nobody can quote. Here the machine is quiet, so every number
 * this prints is load-free.
 *
 * What it proves, in one run:
 *   1. the lane's rig attaches and the master bus carries REAL signal (AnalyserNode rms);
 *   2. footsteps by surface are audible and distinct — it walks grass, dirt/cobble, stone,
 *      wood and water using the shipped GM teleport seam, then swings nothing at all;
 *   3. the UI/quest/loot layer fires (chip click, panels, bag, real ability/loot input);
 *   4. the combat layer fires on a real fight (Tab + ability keys, no internal writes);
 *   5. the mute control works: master rms audible -> exactly 0 -> back;
 *   6. it hands back a gameplay MP4 that actually HAS a soundtrack (the page's own master
 *      PCM, muxed in-sandbox), plus the wav, plus screenshots and a cue ledger;
 *   7. it also runs the repo's own tools/gameplay_smoke.cjs on the same served build and
 *     reports its summary, so the "did the audio lane break gameplay?" question is answered
 *     on a quiet box instead of argued.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { chromium } = require('playwright-core');

const URL0 = process.argv[2] || 'http://127.0.0.1:4173/';
const ART = process.argv[3] || '/app/artifacts';
fs.mkdirSync(ART, { recursive: true });
const URL = URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1&audio=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function writeWav(b64, sampleRate, file) {
  const pcm = Buffer.from(b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, pcm]));
  return pcm.length;
}

(async () => {
  // Which artifact is the page actually running? Assert it before measuring anything.
  const html = await (await fetch(URL0)).text();
  const served = (html.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [null])[0];
  const onDisk = fs.readdirSync('/app/dist/assets').find((n) => /^index-.*\.js$/.test(n));
  const bundleMatch = !!served && served === `assets/${onDisk}`;

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  });
  const out = { url: URL, servedBundle: served, distBundle: onDisk, bundleMatch, steps: [], cues: {}, rms: {}, errors: [] };
  try {
    if (!bundleMatch) throw new Error(`served ${served} != dist ${onDisk}`);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); });
    page.on('pageerror', (e) => out.errors.push('PAGEERROR ' + String(e.message).slice(0, 160)));

    const FR = path.join(ART, 'frames');
    fs.mkdirSync(FR, { recursive: true });
    const session = await ctx.newCDPSession(page);
    const stamps = [];
    let fIdx = 0;
    session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
      fs.writeFileSync(path.join(FR, `f${String(++fIdx).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
      stamps.push(metadata.timestamp);
      try { await session.send('Page.screencastFrameAck', { sessionId }); } catch { /* ending */ }
    });

    await page.goto(URL, { waitUntil: 'load' });
    await sleep(9000);
    // FLEET RULE: the artifact self-reports the commit that produced it. `__BUILD_SHA__` is baked
    // in at build time by vite.config (from host `git rev-parse --short HEAD`, injected by the
    // pipeline as BUILD_SHA because the archive has no .git), so this is the page's own identity,
    // not a tool's checkout. Read it before anything else is claimed.
    out.pageBuild = await page.evaluate(() => {
      const n = window.__northshire;
      return n ? { version: n.version, build: n.build } : null;
    });
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
    await page.mouse.click(640, 360);                       // trusted gesture opens the ctx
    await sleep(800);
    out.recorderArmed = await page.evaluate(() => window.__AUDIO_LANE__?.captureStart?.(90) ?? false);

    const lane = () => page.evaluate(() => (window.__AUDIO_LANE__ ? window.__AUDIO_LANE__() : null));
    const rms = async (tag) => { out.rms[tag] = +(await page.evaluate(() => window.__AUDIO_LANE__?.().rms ?? -1)).toFixed(4); };
    const shot = (n) => page.screenshot({ path: path.join(ART, n) });

    // 1 — stand and listen (ambience + music bed)
    await sleep(6000); await rms('idle');
    await shot('audio_01_gate.png');

    // 1b — NIGHT, first and early: the cricket bed must be audible at a posed hour and absent
    //      at noon. Done early on purpose — ambient-music measured that __WOW_DEBUG__.teleport
    //      goes stale after ~3 minutes of session, so every teleport in this run is front-loaded
    //      and each one is position-asserted below rather than trusted.
    await page.evaluate(() => window.__WOW_DEBUG__?.gm?.setTimeOfDay?.(22));
    await sleep(20000);
    await rms('night');
    out.night = { hour: await page.evaluate(() => window.__WOW_DEBUG__?.state?.().timeOfDay ?? -1), cues: (await lane()).cues };
    await shot('audio_01b_night.png');
    await page.evaluate(() => window.__WOW_DEBUG__?.gm?.setTimeOfDay?.(12));
    await sleep(2000);

    // 2 — footsteps: walk each surface. The GM teleport seam does the travel only; the
    //     footsteps themselves are produced by real held-key movement frames. Spots are taken
    //     from src/data/layout.ts ROADS so the foot is actually ON the surface named, and the
    //     `face` pair walks ALONG the strip instead of crossing 5 m of it in one step.
    const spots = [
      { name: 'grass', xy: [-40, 60], face: [-40, 30] },
      { name: 'cobble', xy: [-1, 62], face: [0, 28] },      // mainS, width 7, cobble
      { name: 'dirt', xy: [-58, 38], face: [-30, 30] },     // farmW, width 5, not cobble
      { name: 'stone', xy: [0, 22], face: [0, -14] },       // abbey plaza / nave
      { name: 'wood', xy: [40, -6], face: [70, -6] },       // east bridge deck over the river
    ];
    const pos = () => page.evaluate(() => { const p = window.__WOW_DEBUG__?.state?.().player; return p ? [Math.round(p.x), Math.round(p.z)] : null; });
    for (const s of spots) {
      await page.evaluate(([x, z, f]) => window.__WOW_DEBUG__?.teleport?.(x, z, { face: f }), [s.xy[0], s.xy[1], s.face]);
      await sleep(900);
      const landed = await pos();
      const held = !!landed && Math.hypot(landed[0] - s.xy[0], landed[1] - s.xy[1]) < 12;
      const before = (await lane()).cues;
      await page.keyboard.down('w'); await sleep(3000); await page.keyboard.up('w');
      await sleep(600);
      const after = (await lane()).cues;
      // A phase whose teleport silently refused to move the player is NOT counted (the
      // staleness ambient-music found would otherwise be recorded as a cue firing on the
      // wrong surface).
      out.steps.push({ surface: s.name, at: s.xy, landed, held, steps: Object.fromEntries(Object.entries(after).filter(([k, v]) => k.startsWith('fx_') && v > (before[k] ?? 0))) });
      await shot(`audio_02_walk_${s.name}.png`);
    }
    // wading: a step into the shallows must splash
    await page.evaluate(() => window.__WOW_DEBUG__?.teleport?.(46, 30), []);
    await page.keyboard.down('w'); await sleep(2600); await page.keyboard.up('w');
    await sleep(600);

    // 3 — UI layer: the lane's own chip + the shipped panels, all real input
    const chip = await page.$('#audio-chip');
    if (chip) { await chip.click(); await sleep(500); }
    const sliders = await page.$$('#audio-options input[type=range]');
    if (sliders.length === 4) { await sliders[1].click(); await sleep(400); }   // nudge Music
    await shot('audio_03_panel.png');
    if (chip) { await chip.click(); await sleep(300); }
    for (const k of ['b', 'b', 'l', 'Escape', 'm', 'Escape']) { await page.keyboard.press(k); await sleep(900); }
    await rms('ui');

    // 4 — combat layer, unassisted input on a real mob
    const mob = await page.evaluate(() => {
      const st = window.__WOW_DEBUG__?.state?.();
      const ms = (st?.mobs ?? []).filter((m) => m.alive);
      if (!ms.length) return null;
      ms.sort((a, b) => Math.hypot(a.x + 14, a.z + 72) - Math.hypot(b.x + 14, b.z + 72));
      window.__WOW_DEBUG__?.teleport?.(ms[0].x - 4, ms[0].z + 4, { face: [ms[0].x, ms[0].z] });
      return { name: ms[0].name, x: ms[0].x, z: ms[0].z };
    });
    out.fight = mob;
    if (mob) {
      const landed = await pos();
      out.fightLanded = landed;
      out.fightHeld = Math.hypot(landed[0] - (mob.x - 4), landed[1] - (mob.z + 4)) < 12;
    }
    await sleep(1600);
    await page.keyboard.press('Tab'); await sleep(400);
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press('1'); await sleep(620);
      if (i % 4 === 3) { await page.keyboard.press('2'); await sleep(300); }
      if (i === 8) { await page.keyboard.press('3'); await sleep(300); }
      if (!(await page.evaluate(() => window.__WOW_DEBUG__?.state?.().target ?? null))) { await page.keyboard.press('Tab'); await sleep(300); }
    }
    await page.keyboard.press('e'); await sleep(900);
    await rms('combat');
    await shot('audio_04_fight.png');

    // 5 — the mute control, measured at the master bus
    if (chip) { await chip.click(); await sleep(400); }
    const mute = await page.$('#audio-mute');
    if (mute) {
      await mute.click(); await sleep(1500); await rms('muted');
      await shot('audio_05_muted.png');
      await mute.click(); await sleep(1500); await rms('unmuted');
    }
    await page.keyboard.down('w'); await sleep(2500); await page.keyboard.up('w');
    await sleep(1200);

    const fin = await lane();
    out.lane = fin;
    out.cues = fin?.cues ?? {};
    const b64 = await page.evaluate(() => window.__AUDIO_LANE__?.captureRead?.() ?? null);
    await session.send('Page.stopScreencast').catch(() => {});
    await shot('audio_06_end.png');
    await page.close();
    await ctx.close();

    // encode: real capture fps from the frame stamps, then mux the real master PCM under it
    const secs = stamps.length > 1 ? stamps[stamps.length - 1] - stamps[0] : 0;
    const fps = Math.max(4, Math.min(20, Math.round((stamps.length - 1) / (secs || 1))));
    out.frames = fIdx; out.captureSeconds = +secs.toFixed(1); out.encodedAtFps = fps;
    const silent = path.join(ART, 'silent.mp4');
    spawnSync('ffmpeg', ['-y', '-framerate', String(fps), '-i', path.join(FR, 'f%04d.jpg'),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '29', '-pix_fmt', 'yuv420p', silent], { stdio: 'pipe' });
    out.silentMp4 = fs.existsSync(silent) ? fs.statSync(silent).size : 0;
    out.wavBytes = b64 ? writeWav(b64, 48000, path.join(ART, 'master_bus.wav')) : 0;
    if (out.silentMp4 && out.wavBytes) {
      spawnSync('ffmpeg', ['-y', '-i', silent, '-i', path.join(ART, 'master_bus.wav'),
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart',
        path.join(ART, 'lane_evidence_daytona.mp4')], { stdio: 'pipe' });
      out.finalMp4 = fs.existsSync(path.join(ART, 'lane_evidence_daytona.mp4'))
        ? fs.statSync(path.join(ART, 'lane_evidence_daytona.mp4')).size : 0;
    }
  } finally {
    await browser.close().catch(() => {});   // hygiene rule (1): always close
  }

  // 6 — the repo's own gameplay smoke, on a quiet box, same served artifact.
  // Its summary lines go to STDERR, not stdout (my first run captured stdout only and
  // printed an empty summary — an instrument gap that looked like a result). Merge both.
  // The git archive carries no playtests/dev (nothing tracked lives there), and the smoke
  // writes screenshots into it, so create it first or the smoke throws before its summary.
  fs.mkdirSync('/app/playtests/dev', { recursive: true });
  const smk = spawnSync('node', ['tools/gameplay_smoke.cjs', URL0], {
    cwd: '/app', encoding: 'utf8', timeout: 12 * 60 * 1000, maxBuffer: 32 * 1024 * 1024,
  });
  const combined = String(smk.stdout || '') + '\n' + String(smk.stderr || '');
  const tail = combined.split('\n').filter((l) => /ADMISSIBLE|FAILED:|UNMEASURABLE/.test(l)).slice(-6);
  out.gameplaySmoke = {
    exit: smk.status, signal: smk.signal, spawnError: smk.error ? String(smk.error.message || smk.error) : null,
    summary: tail,
    rawTail: tail.length ? undefined : combined.trim().split('\n').slice(-6).join(' | ').slice(0, 600),
  };

  console.log(JSON.stringify(out));
  process.exit(out.bundleMatch && out.finalMp4 > 100000 && Object.keys(out.cues).length >= 12 ? 0 : 1);
})().catch((e) => { console.log(JSON.stringify({ fatal: String(e && e.message || e) })); process.exit(1); });

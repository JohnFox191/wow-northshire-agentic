---
name: cdp-visual-evidence
description: Drive a locally running WebGL game in headless Chromium via Chrome DevTools Protocol (playwright-core) and capture genuine visual evidence — continuous screencast video, full-resolution screenshots, FPS and console-error telemetry — then encode with ffmpeg and build keyframe contact sheets with ImageMagick. ALWAYS use this skill for any playtest, recording, screenshot, or "verify it visually" task in this repository. NEVER substitute chrome-devtools MCP or the generate_video model for playtest driving/recording.
---

# CDP Visual Evidence (playwright-core + ffmpeg)

This sandbox has: Node v22, global `playwright-core` at `/usr/local/lib/node_modules/playwright-core`, system Chromium at `/usr/bin/chromium` (WebGL2 via SwiftShader verified), `ffmpeg`, and `convert`/`montage` (ImageMagick). You produce evidence by connecting over CDP — nothing is faked.

## 0. Hard rules
- Drive real keyboard/mouse events through CDP. Never fabricate screenshots, videos, FPS or console logs.
- Save artifacts under `playtests/<round>/` (`NN_<label>.jpg`, `screencast.<ext>`, `playtest.mp4`, `contact_sheet.jpg`, `telemetry.json`, `report.md`).
- Every artifact must be verified with `file`, `du -h`, `ffprobe` before you claim it exists.
- Screenshots: 1280x720 JPEG quality ≈90. Video: final `playtest.mp4` (H.264, crf 28, yuv420p) **under 10 MB** — if over, raise crf to 30.

## 1. Launch (verified working flags)

```js
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  headless: true,
  args: [
    '--no-sandbox', '--disable-dev-shm-usage',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--enable-webgl', '--ignore-gpu-blocklist',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
```

Always install listeners BEFORE navigation:

```js
const consoleErrors = [], pageErrors = [], failedRequests = [];
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', e => pageErrors.push(String(e)));
page.on('requestfailed', r => failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));
```

## 2. WebGL2 sanity probe (run once after load)

```js
const gl = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl2');
  if (!g) return null;
  const d = g.getExtension('WEBGL_debug_renderer_info');
  return { renderer: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) };
});
if (!gl) throw new Error('WebGL2 unavailable — do not proceed, this is a P0 environment failure');
```

Expect renderer containing `SwiftShader` / `ANGLE`. Also check the GAME canvas renders: sample pixels with `canvas.toDataURL` or `page.screenshot` and assert the image is not a flat color (e.g. compare ImageMagick `convert shot.jpg -format "%[fx:standard_deviation]" info:` > 3.0).

## 3. FPS telemetry (continuous, in-page)

```js
await page.evaluate(() => {
  window.__fps = { frames: 0, samples: [], t0: performance.now() };
  const loop = () => { window.__fps.frames++; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const tick = () => {
    const f = window.__fps, n = f.frames, el = (performance.now() - f.t0) / 1000;
    f.samples.push({ t: Math.round(el), fps: +(n / el).toFixed(1) });
    setTimeout(tick, 2000);
  };
  setTimeout(tick, 2000);
});
// later: const fps = await page.evaluate(() => window.__fps.samples);
```

Note: under SwiftShader expect 5–20 FPS for a rich scene; record the numbers honestly.

## 4. Screenshot moments (each scenario = one named shot)

Use `page.screenshot({ path: 'playtests/round1/02_quest_log.jpg', type: 'jpeg', quality: 90 })`. Drive the UI first (keys/mouse), wait a beat for animation (`await page.waitForTimeout(1500)`), then shoot. Keep at least 5 shots covering: spawn view, quest accepted, dialogue open, combat, level-up/end state.

## 5. Continuous screencast while playing (the video)

CDP screencast is the reliable path under headless SwiftShader:

```js
const session = await ctx.newCDPSession(page);
const frames = [];               // {file, t}
const dir = 'playtests/round1/frames';
fs.mkdirSync(dir, { recursive: true });
let fIdx = 0;
session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const f = `${dir}/f${String(++fIdx).padStart(4, '0')}.jpg`;
  fs.writeFileSync(f, Buffer.from(data, 'base64'));
  frames.push({ file: f, t: metadata.timestamp });
  try { await session.send('Page.screencastFrameAck', { sessionId }); } catch {}
});
await session.send('Page.startScreencast', {
  format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1,
});
// ... drive gameplay here (see §6), paced with real waits so frames are genuine ...
await session.send('Page.stopScreencast');
```

If frames arrive at <1 fps (SwiftShader is slow), that's genuine performance — note it, don't fake speed. Cap total frames sensibly (e.g. 90–200) by ending the run.

### Encode with ffmpeg

Choose `-framerate` to match the REAL capture rate so playback is real-time: `fps ≈ framesCaptured / runSeconds` (compute from the screencastFrame timestamps; clamp to 4–20). A trivial page streams ~60 fps; a heavy SwiftShader game streams far less.

```bash
ffmpeg -y -framerate <computed_fps> -i playtests/round1/frames/f%04d.jpg \
  -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart \
  playtests/round1/playtest.mp4
```

Smoke-verified (this sandbox): WebGL2 renderer string `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`; screencast + JPEG frames + H.264 encode all work headless. Verify:

```bash
ffprobe -v error -show_entries format=duration,size -show_entries stream=nb_frames,width,height playtests/round1/playtest.mp4
du -h playtests/round1/playtest.mp4   # must be < 10 MB
```

## 6. Driving gameplay (real inputs, paced)

```js
await page.mouse.click(640, 360);                 // focus canvas (camera drag may need mouse.move+down)
await page.keyboard.down('w'); await page.waitForTimeout(3000); await page.keyboard.up('w');
await page.keyboard.press('Tab');                  // target
await page.mouse.click(640, 430);                  // action bar slot / click world
await page.keyboard.press('1');                    // ability 1
await page.keyboard.press('m');                    // map
```

Interact with DOM UI via `page.click('text=Accept')` fallbacks only if the game exposes DOM buttons. Wait ~0.8–2 s between meaningful state changes (SwiftShader latency) so the screencast captures real transitions.

## 7. Contact sheet

```bash
i=0; for f in playtests/round1/0*.jpg; do echo "$f"; done   # pick 4-6 key moments
montage playtests/round1/0*.jpg playtests/round1/0*.jpg \
  -tile 3x2 -geometry 640x360+6+6 -title 'Round N key moments' -background '#111' \
  playtests/round1/contact_sheet.jpg
convert playtests/round1/contact_sheet.jpg -quality 85 playtests/round1/contact_sheet.jpg
du -h playtests/round1/contact_sheet.jpg   # keep < 8 MB
```

## 8. Close-out report (`report.md` + `telemetry.json`)

Write `telemetry.json` with: `{webglRenderer, fpsSamples, consoleErrors, pageErrors, failedRequests, framesCaptured, videoDuration, buildCommit}`. Zero errors is the bar — any non-empty error array goes into the report as P0/P1 findings verbatim. Then VISUALLY READ your own screenshots with the read tool (vision) and describe per image what is actually visible before critiquing.

## 9. Where to run: host vs Daytona offload

- **Host (default for a single sequential run):** everything above runs on the B300 host — fine for ONE Chromium at a time (SwiftShader is CPU-bound).
- **Daytona sandbox (use for PARALLEL scenarios / heavy suites):** the repo ships `tools/daytona/run_playtest.py` (see its README) — archives a chosen checkout, spins `node:22-bookworm` (4 CPU/8 GB), installs chromium+ffmpeg, `npm install`, `vite preview`, runs either the boot scenario or your `--script` driver (.cjs using this skill's recipes), downloads artifacts back to the host, always tears the sandbox down. Source `/root/.daytona_env` first (never print the key). Launch 2-3 scenarios in parallel with `&` + `wait` (see `tools/daytona/parallel_example.md`). Inspect downloaded artifacts on the host with vision as usual.


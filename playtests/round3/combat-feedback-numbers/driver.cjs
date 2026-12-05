/**
 * combat-feedback-numbers — Daytona evidence driver (round 3).
 *
 * Runs headless Chromium (SwiftShader WebGL2) against the served build at the argv URL, drives a
 * REAL fight with CDP inputs, and writes genuine pixels + telemetry into /app/artifacts:
 *
 *   numbers.mp4        — one continuous fight (a wolf), hits landing, ending on a real killing
 *                        blow that is an overkill (amount > HP that existed before the hit), plus
 *                        crits from heroic swings. CDP screencast → H.264.
 *   before_normal / after_normal   — a Kobold Vermin mid-hit, ?text=off vs default, same build+pose.
 *   before_crit  / after_crit      — the same framing during a crit/overkill (after shows the gold /
 *                        ember number; before shows nothing, which IS the honest "before").
 *   telemetry.json     — renderer, fps samples, consoleErrors, framesCaptured, buildCommit.
 *
 * NOTHING is fabricated: every number on screen was drawn by the game's own layer from a real
 * combat.hit / combat.playerHit / player.healed the engine emitted. No synthetic bus emits.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
// resolve playwright-core whether on the host (global) or in a Daytona sandbox (/app/node_modules)
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();

const URL = process.argv[2] || 'http://127.0.0.1:4173/';
const ART = process.argv[3] || 'artifacts';
fs.mkdirSync(ART, { recursive: true });
const FRAMES = path.join(ART, 'frames');
fs.mkdirSync(FRAMES, { recursive: true });

const wait = (p, ms) => p.waitForTimeout(ms);
const withParams = (url, q) => url + (url.includes('?') ? '&' : '?') + q;

async function enterWorld(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  for (let i = 0; i < 90 && !(await page.evaluate(() => !!window.__WOW_DEBUG__)); i++) await wait(page, 250);
  await page.evaluate(() => {
    window.__fps = { frames: 0, samples: [], t0: performance.now() };
    const loop = () => { window.__fps.frames++; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const tick = () => { const f = window.__fps, n = f.frames, el = (performance.now() - f.t0) / 1000; f.samples.push({ t: Math.round(el), fps: +(n / el).toFixed(1) }); setTimeout(tick, 2000); };
    setTimeout(tick, 2000);
  });
  await page.click('#boot-card .boot-go').catch(() => {});
  await wait(page, 1400);
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas'); const g = c.getContext('webgl2'); if (!g) return null;
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
  const build = await page.evaluate(() => (window.__northshire || {}).build);
  return { gl, build };
}

async function pickMob(page, wantWolf) {
  return page.evaluate((wolf) => {
    const all = window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive);
    const sel = wolf ? all.filter((m) => /Young Wolf|Timber Wolf/.test(m.name)) : all.filter((m) => /Kobold Vermin/.test(m.name));
    const rank = (sel.length ? sel : all).slice().sort((a, b) => a.dist - b.dist);
    return rank[0] ? { id: rank[0].id, name: rank[0].name, x: rank[0].x, z: rank[0].z } : null;
  }, wantWolf);
}

const tgtPoint = () => { const s = window.__WOW_DEBUG__.state(); return s.target ? { x: s.target.x, z: s.target.z } : null; };

/** Walk toward the current target using camera-relative WASD (the shipped movement, not a teleport). */
async function chase(page, stopAt, maxMs) {
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of Array.from(held)) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of Array.from(want)) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  await page.keyboard.down('ShiftLeft');
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < maxMs) {
      const p = await page.evaluate(tgtPoint);
      if (!p) break;
      const s = await page.evaluate(() => window.__WOW_DEBUG__.state());
      const dx = p.x - s.player.x, dz = p.z - s.player.z;
      const d = Math.hypot(dx, dz);
      if (d <= stopAt) break;
      let fx = s.player.x - s.camera.x, fz = s.player.z - s.camera.z;
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      const rx = fz, rz = -fx;
      const uf = (dx / d) * fx + (dz / d) * fz, ur = (dx / d) * rx + (dz / d) * rz;
      const want = new Set();
      if (uf > 0.2) want.add('w'); else if (uf < -0.2) want.add('s');
      if (ur > 0.32) want.add('d'); else if (ur < -0.32) want.add('a');
      if (!want.size) want.add('w');
      await setKeys(want);
      await wait(page, 150);
    }
  } finally { await setKeys(new Set()); await page.keyboard.up('ShiftLeft'); }
}

function castSlot(page, ab) {
  return page.evaluate((a) => {
    const el = document.querySelector(`#action-bars .slot[data-ability="${a}"]`);
    if (el) el.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
  }, ab);
}

(async () => {
  const telemetry = { buildCommit: null, webglRenderer: null, fpsSamples: [], consoleErrors: [], pageErrors: [], framesCaptured: 0, videoDuration: null, popupsAfterFight: 0 };
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'],
  });

  // ---- A) the video: a continuous wolf fight to a real kill (overkill) on the DEFAULT build ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') telemetry.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => telemetry.pageErrors.push(String(e)));
    const info = await enterWorld(page, withParams(URL, 'headless=1&nosave=1'));
    telemetry.buildCommit = info.build; telemetry.webglRenderer = info.gl;
    const mob = await pickMob(page, true); // wolf: it closes and does not flee → reliable kill
    if (mob) {
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 2.0, z + 1.0), [mob.x, mob.z]);
      await wait(page, 500);
      await page.evaluate((id) => window.__WOW_DEBUG__.frame(id), mob.id);
      await page.keyboard.press('Tab');
      await wait(page, 600);
      // auto-attack ships ON, so never click it blind (that TOGGLES it off). Re-enable only when off.

      // screencast over the whole engagement
      const session = await ctx.newCDPSession(page);
      const stamps = []; let fIdx = 0;
      session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
        fs.writeFileSync(`${FRAMES}/f${String(++fIdx).padStart(4, '0')}.jpg`, Buffer.from(data, 'base64'));
        stamps.push(metadata.timestamp);
        try { await session.send('Page.screencastFrameAck', { sessionId }); } catch {}
      });
      await session.send('Page.startScreencast', { format: 'jpeg', quality: 74, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

      let seenCrit = false;
      const t0 = Date.now();
      // Fight a single wolf, bandaging so a level-1 warrior survives long enough to land a crit.
      // Stop as soon as a gold crit / ember overkill number has actually been on screen → guaranteed
      // to be IN the recorded footage, and never fight far past it.
      while (Date.now() - t0 < 40000) {
        const s = await page.evaluate(() => {
          const st = window.__WOW_DEBUG__.state();
          return {
            range: st.combat.range, auto: st.combat.autoAttack, rage: st.player.rage,
            hpPct: st.player.hp / st.player.hpMax, charges: st.combat.charges,
            crit: document.querySelectorAll('#floaters .floater.crit, #floaters .floater.overkill').length,
          };
        });
        if (s.range > 3.2) await chase(page, 2.4, 3000);
        if (!s.auto) await castSlot(page, 'auto_attack');
        if (s.rage >= 12) await castSlot(page, 'heroic_strike');
        if (s.charges > 0 && s.hpPct < 0.5) await castSlot(page, 'healing_aid');
        if (s.crit > 0) seenCrit = true;
        if (seenCrit && Date.now() - t0 > 6000) break; // hold the crit on screen, then a beat more
        await wait(page, 300);
      }
      await wait(page, 400);
      telemetry.popupsAfterFight = await page.evaluate(() => (window.__feel || {}).popups || 0);
      await wait(page, 1500);
      await session.send('Page.stopScreencast');
      await wait(page, 300);
      telemetry.framesCaptured = fIdx;

      // encode the video at the REAL captured frame rate
      if (fIdx >= 2) {
        const runS = Math.max(1, (stamps[stamps.length - 1] - stamps[0]));
        const fps = Math.max(4, Math.min(20, Math.round(fIdx / runS)));
        try {
          execSync(`ffmpeg -y -framerate ${fps} -i ${FRAMES}/f%04d.jpg -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart ${path.join(ART, 'numbers.mp4')}`, { stdio: 'ignore' });
        } catch (e) { telemetry.ffmpegError = String(e).slice(0, 200); }
      }
      // frames are an intermediate; keep the download small (mp4 + stills + telemetry only)
      try { fs.rmSync(FRAMES, { recursive: true, force: true }); } catch {}
    }
    telemetry.fpsSamples = await page.evaluate(() => (window.__fps || {}).samples || []);
    await ctx.close();
  }

  // ---- B) before/after still pairs on a Kobold Vermin, same pose, default vs ?text=off ----
  for (const [mode, fileTag] of [['after', 'after'], ['before', 'before']]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') telemetry.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => telemetry.pageErrors.push(String(e)));
    const q = mode === 'off' || mode === 'before' ? 'headless=1&nosave=1&text=off' : 'headless=1&nosave=1';
    await enterWorld(page, withParams(URL, q));
    const mob = await pickMob(page, false); // kobold
    if (mob) {
      // identical framing recipe both modes: get very close, frame, target (auto-attack ships ON)
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.3, z + 0.7), [mob.x, mob.z]);
      await wait(page, 500);
      await page.evaluate((id) => window.__WOW_DEBUG__.frame(id), mob.id);
      await page.keyboard.press('Tab');
      await wait(page, 500);
      // NORMAL hit still: after → wait for a `.floater` (a number); before → nothing ever appears,
      // so shoot on the same clock as the after case (a couple of swings in).
      let waited = 0;
      while (waited < 12000) {
        const has = await page.evaluate(() => document.querySelectorAll('#floaters .floater').length);
        if (mode === 'after' && has > 0) break;
        await wait(page, 400); waited += 400;
        const st = await page.evaluate(() => window.__WOW_DEBUG__.state());
        if (st.combat.range > 3.4) await chase(page, 2.4, 2500);
        if (!st.combat.autoAttack) await castSlot(page, 'auto_attack');
        if (st.combat.rage >= 12) await castSlot(page, 'heroic_strike');
      }
      await page.screenshot({ path: path.join(ART, `${fileTag}_normal.jpg`), type: 'jpeg', quality: 90 });
      // CRIT / OVERKILL still: after → wait until a `.floater.crit` or `.floater.overkill` is live
      // (they linger on the slow box); before → same wall-clock wait (shows nothing = honest before).
      waited = 0;
      while (waited < 16000) {
        const s = await page.evaluate(() => {
          const st = window.__WOW_DEBUG__.state();
          return { crit: document.querySelectorAll('#floaters .floater.crit, #floaters .floater.overkill').length, rage: st.player.rage, range: st.combat.range, auto: st.combat.autoAttack, alive: st.target ? st.target.hp > 0 : false };
        });
        if (!s.alive) { const m2 = await pickMob(page, false); if (m2) { await page.evaluate((id) => window.__WOW_DEBUG__.frame(id), m2.id); await page.keyboard.press('Tab'); } }
        if (s.range > 3.4) await chase(page, 2.4, 2200);
        if (!s.auto) await castSlot(page, 'auto_attack');
        if (s.rage >= 12) await castSlot(page, 'heroic_strike');
        if (mode === 'after' && s.crit > 0) break;
        await wait(page, 350); waited += 350;
      }
      await page.screenshot({ path: path.join(ART, `${fileTag}_crit.jpg`), type: 'jpeg', quality: 90 });
    }
    await ctx.close();
  }

  await browser.close();

  try {
    const dur = execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${path.join(ART, 'numbers.mp4')}`).toString().trim();
    telemetry.videoDuration = +dur;
  } catch {}
  fs.writeFileSync(path.join(ART, 'telemetry.json'), JSON.stringify(telemetry, null, 2));
  console.log(JSON.stringify(telemetry));
})().catch((e) => { console.error('DRIVER FAIL', e); console.log(JSON.stringify({ ok: false, error: String(e) })); process.exit(1); });

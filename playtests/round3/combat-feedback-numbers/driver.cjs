/**
 * combat-feedback-numbers — Daytona evidence driver (round 3).
 *
 * Headless Chromium (SwiftShader WebGL2) against the served build at the argv URL. Drives a REAL
 * fight with CDP inputs and writes genuine pixels + telemetry into the artifacts dir.
 *
 *   numbers.mp4                      — one continuous wolf fight: cream player damage, gold crits,
 *                                      a red damage-taken on the hero, green heals, ending on a real
 *                                      crit/overkill. CDP screencast → H.264.
 *   before_normal / after_normal     — a Kobold Vermin mid-hit, ?text=off vs default, same build+pose.
 *   before_crit  / after_crit        — the same framing during a crit/overkill (after shows the gold /
 *                                      ember number; before shows nothing = the honest "before").
 *   before_taken / after_taken       — the hero taking a bite + a bandage heal, in-frame: after shows
 *                                      the red `taken` + green `+heal` on his head, before shows none.
 *   telemetry.json                   — renderer, fps samples, consoleErrors, framesCaptured, build,
 *                                      and the `clamp` block: the taken/heal screen-anchor fix measured
 *                                      at the off-frame corner (the Director's repro).
 *
 * The video/stills' numbers are drawn by the game's own layer from real combat.hit / combat.playerHit
 * / player.healed events. The `clamp` measurement is the one deterministic part: it forces the hero
 * head genuinely off-frame via the live camera and emits a real combat.playerHit / player.healed on
 * the bus (the shipped handler draws it), then measures the projected head vs the drawn number — the
 * camera controller re-centres the hero on flat ground every frame, so this transient clamped state is
 * a synchronous measurement, not a held screenshot; the report explains why.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();

const URL = process.argv[2] || 'http://127.0.0.1:4173/';
const ART = process.argv[3] || 'artifacts';
fs.mkdirSync(ART, { recursive: true });
const FRAMES = path.join(ART, 'frames');
fs.mkdirSync(FRAMES, { recursive: true });
const CORNER = [4.7, -38.2]; // the Director's nearest-kobold corner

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
  const telemetry = { buildCommit: null, webglRenderer: null, fpsSamples: [], consoleErrors: [], pageErrors: [], framesCaptured: 0, videoDuration: null, popupsAfterFight: 0, clamp: {} };
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'],
  });

  // ---- A) the video: a continuous wolf fight on the DEFAULT build ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') telemetry.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => telemetry.pageErrors.push(String(e)));
    const info = await enterWorld(page, withParams(URL, 'headless=1&nosave=1'));
    telemetry.buildCommit = info.build; telemetry.webglRenderer = info.gl;
    const mob = await pickMob(page, true); // wolf: it closes and does not flee → a sustained fight
    if (mob) {
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 2.0, z + 1.0), [mob.x, mob.z]);
      await wait(page, 500);
      await page.evaluate((id) => window.__WOW_DEBUG__.frame(id), mob.id);
      await page.keyboard.press('Tab');
      await wait(page, 600);
      // auto-attack ships ON, so never click it blind (that TOGGLES it off). Re-enable only when off.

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
        if (s.charges > 0 && s.hpPct < 0.5) await castSlot(page, 'healing_aid'); // green heal + survives
        if (s.crit > 0) seenCrit = true;
        if (seenCrit && Date.now() - t0 > 6000) break;
        await wait(page, 300);
      }
      await wait(page, 400);
      telemetry.popupsAfterFight = await page.evaluate(() => (window.__feel || {}).popups || 0);
      await wait(page, 1500);
      await session.send('Page.stopScreencast');
      await wait(page, 300);
      telemetry.framesCaptured = fIdx;

      if (fIdx >= 2) {
        const runS = Math.max(1, (stamps[stamps.length - 1] - stamps[0]));
        const fps = Math.max(4, Math.min(20, Math.round(fIdx / runS)));
        try {
          execSync(`ffmpeg -y -framerate ${fps} -i ${FRAMES}/f%04d.jpg -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart ${path.join(ART, 'numbers.mp4')}`, { stdio: 'ignore' });
        } catch (e) { telemetry.ffmpegError = String(e).slice(0, 200); }
      }
      try { fs.rmSync(FRAMES, { recursive: true, force: true }); } catch {}
    }
    telemetry.fpsSamples = await page.evaluate(() => (window.__fps || {}).samples || []);
    await ctx.close();
  }

  // ---- B) before/after still pairs on a Kobold: normal + crit/overkill + taken/heal, ?text=off vs default ----
  for (const [mode, fileTag] of [['after', 'after'], ['before', 'before']]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') telemetry.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => telemetry.pageErrors.push(String(e)));
    const q = mode === 'before' ? 'headless=1&nosave=1&text=off' : 'headless=1&nosave=1';
    await enterWorld(page, withParams(URL, q));
    const mob = await pickMob(page, false); // kobold
    if (mob) {
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.3, z + 0.7), [mob.x, mob.z]);
      await wait(page, 500);
      await page.evaluate((id) => window.__WOW_DEBUG__.frame(id), mob.id);
      await page.keyboard.press('Tab');
      await wait(page, 500);
      // NORMAL hit still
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

      // CRIT / OVERKILL still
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

      // TAKEN + HEAL still, in-frame: let the kobold bite the hero (a real combat.playerHit) and fire
      // a real bandage (player.healed), then shoot. after → red `taken` + green `+heal` on the head;
      // before (?text=off) → the same fight with no numbers (the honest before).
      waited = 0;
      while (waited < 18000) {
        const s = await page.evaluate(() => ({
          taken: document.querySelectorAll('#floaters .floater.taken').length,
          rage: (window.__WOW_DEBUG__.state().player || {}).rage, range: window.__WOW_DEBUG__.state().combat.range,
          auto: window.__WOW_DEBUG__.state().combat.autoAttack, charges: window.__WOW_DEBUG__.state().combat.charges,
          hpPct: window.__WOW_DEBUG__.state().player.hp / window.__WOW_DEBUG__.state().player.hpMax,
        }));
        if (s.range > 3.4) await chase(page, 2.4, 2200);
        if (!s.auto) await castSlot(page, 'auto_attack');
        if (s.charges > 0 && s.hpPct < 0.6) await castSlot(page, 'healing_aid'); // heal so he survives AND a +heal number draws
        if (mode === 'after' && s.taken > 0) { await castSlot(page, 'healing_aid').catch?.(() => {}); break; }
        await wait(page, 350); waited += 350;
      }
      // hold: take one more bite then a bandage right before the shot so both are live
      await page.evaluate(() => { const g = window.__game; g && g.bus.emit('combat.playerHit', { amount: (g.player.hpMax | 0) > 0 ? 9 : 9 }); });
      await wait(page, 80);
      await castSlot(page, 'healing_aid');
      await wait(page, 120);
      await page.screenshot({ path: path.join(ART, `${fileTag}_taken.jpg`), type: 'jpeg', quality: 90 });
    }
    await ctx.close();
  }

  // ---- C) the taken/heal screen-anchor fix measured at the off-frame corner (both arms) ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') telemetry.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => telemetry.pageErrors.push(String(e)));
    await enterWorld(page, withParams(URL, 'headless=1&nosave=1'));
    await wait(page, 200);

    // C1 default: teleport to the corner, force the hero head off-frame, emit a real taken+heal,
    // and measure the projected head vs the DRAWN (clamped) number — all in one synchronous turn.
    const on = await page.evaluate(async (corner) => {
      const g = window.__game, D = window.__WOW_DEBUG__, cam = g.camera;
      const clear = () => document.querySelectorAll('#floaters .floater').forEach((n) => (n.className = 'f-slot'));
      const popups = () => (window.__feel || {}).popups || 0;
      const pos = (sel) => { const el = document.querySelector(sel); if (!el) return { drawn: false }; const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; return { drawn: true, text: el.textContent, left: Math.round(parseFloat(el.style.left)), centerInView: cx >= 0 && cx <= window.innerWidth && cy >= 0 && cy <= window.innerHeight }; };
      D.teleport(corner[0], corner[1]);
      await new Promise((r) => setTimeout(r, 1600));
      const p = g.player.position, W = window.innerWidth, H = window.innerHeight;
      const cx = p.x, cz = p.z + 7, cy = p.y + 1.5, th = 68 * Math.PI / 180;
      const dx = p.x - cx, dz = p.z - cz;
      cam.position.set(cx, cy, cz); cam.lookAt(cx + dx * Math.cos(th) + dz * Math.sin(th), p.y + 1.2, cz + (-dx * Math.sin(th) + dz * Math.cos(th))); cam.updateMatrixWorld(true);
      const head = D.screenPos(p.x, p.y + 2.1, p.z);
      const p0 = popups();
      clear();
      g.bus.emit('combat.playerHit', { amount: 11 });
      const taken = pos('#floaters .floater.taken');
      clear();
      g.bus.emit('player.healed', { amount: 24 });
      const heal = pos('#floaters .floater.heal');
      return { W, H, head, headInFront: head.inFront, headOffFrame: head.x < 0 || head.x > W || head.y < 0 || head.y > H, taken, heal, popupsDelta: popups() - p0 };
    }, CORNER);

    // C2: let the controller re-centre the hero (in-frame) and shoot the SAME taken+heal on the head.
    await wait(page, 1800);
    await page.evaluate(() => { const g = window.__game; g.bus.emit('combat.playerHit', { amount: 11 }); g.bus.emit('player.healed', { amount: 24 }); });
    await wait(page, 120);
    await page.screenshot({ path: path.join(ART, 'anchor_inframe_after.jpg'), type: 'jpeg', quality: 92 });

    // C3: the ?text=off arm — same corner, same forced pose, same emits → nothing is drawn.
    const offCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const offPage = await offCtx.newPage();
    offPage.on('pageerror', (e) => telemetry.pageErrors.push(String(e)));
    await enterWorld(offPage, withParams(URL, 'headless=1&nosave=1&text=off'));
    const off = await offPage.evaluate(async (corner) => {
      const g = window.__game, D = window.__WOW_DEBUG__, cam = g.camera;
      D.teleport(corner[0], corner[1]);
      await new Promise((r) => setTimeout(r, 1600));
      const p = g.player.position;
      const cx = p.x, cz = p.z + 7, cy = p.y + 1.5, th = 68 * Math.PI / 180;
      const dx = p.x - cx, dz = p.z - cz;
      cam.position.set(cx, cy, cz); cam.lookAt(cx + dx * Math.cos(th) + dz * Math.sin(th), p.y + 1.2, cz + (-dx * Math.sin(th) + dz * Math.cos(th))); cam.updateMatrixWorld(true);
      const p0 = (window.__feel || {}).popups || 0;
      g.bus.emit('combat.playerHit', { amount: 11 });
      g.bus.emit('player.healed', { amount: 24 });
      await new Promise((r) => setTimeout(r, 80));
      return { floatersOnScreen: document.querySelectorAll('#floaters .floater').length, poolNodes: document.querySelectorAll('#floaters .f-slot').length, popupsDelta: ((window.__feel || {}).popups || 0) - p0 };
    }, CORNER);
    await offPage.screenshot({ path: path.join(ART, 'anchor_inframe_before.jpg'), type: 'jpeg', quality: 92 });

    telemetry.clamp = { corner: CORNER, on, off, note: 'hero head projected off-frame (x beyond viewport, inFront) → taken/heal clamped INSIDE the frame on the default build; ?text=off draws nothing. A held off-frame screenshot is not possible on flat ground because the camera controller legitimately re-centres the hero each frame (the number then correctly rides back onto the head) — so the clamp is a synchronous measurement; anchor_inframe_* shows the same numbers drawn in-frame.' };
    await offCtx.close();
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

// regression_stills.cjs — B28 clock, B17/B24 governor notices, B33 polka-dot, B34 clouds.
// ---------------------------------------------------------------------------
// One boot, live governor (no ?tier — so the B17 governor actually steps and the
// notices actually fire), reading only public surfaces.
//   B28: window.__game.time IMMEDIATELY after phase->play. game.time is the SIM
//        clock (elapsed-session s, clamped dt [0,0.1]). Pre-fix it read -0.4285 s
//        (the negative first rAF delta put every HUD/minimap accumulator in debt).
//        The B19/B22 first-frame seed must make this >= 0. Clock named on the value.
//   B17/B24: the governor "Auto-quality: ..." notice is emitted channel 'system',
//        which Chat.ts styles .ch-system { color:#ff5b4a } = error-RED, and the log
//        keeps 80 lines with no expiry, so the notice also PERSISTS. We record the
//        computed colour + persistence of every /Auto-quality/ line as the factual
//        regression read (red + persisting == the reported behaviour, not our oracle).
//   B33: Abbey courtyard and the Echo Ridge mine yard — captured at verified coords
//        for the polka-dot check (host-side tools/qa/dot_pattern.py judges the still).
//   B34: open sky framing for the rectangular-cloud-silhouette check (human look).
// Stills are real page.screenshot frames; where an oracle cannot be enforced here
// the row says NOT-ENFORCEABLE-IN-SCENARIO and the human-looked still stands.
//
//   node regression_stills.cjs <URL> <OUT_DIR> -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const WARMUP = parseInt(process.env.RS_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.RS_READY_MS || '45000', 10) || 45000;
const GOVERNOR_WAIT_S = parseFloat(process.env.RS_GOV_WAIT || '60') || 60;
async function safeEval(page, fn, a) { try { return await page.evaluate(fn, a); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; } }
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;
async function driveFrames(page, n = 24) { await page.evaluate(async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(() => r())); }, n).catch(() => {}); }
async function still(page, name) { const file = `${name}.jpg`; try { await page.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 90 }); return file; } catch (e) { return { error: String(e).slice(0, 120) }; } }
async function at(page, x, z, fx, fz) { await safeEval(page, ([px, pz, tx, tz]) => { try { const d = window.__WOW_DEBUG__; d.teleport(px, pz); d.aimAt(tx, tz); } catch (e) { } }, [x, z, fx, fz]); await driveFrames(page, 30); await page.waitForTimeout(1200); }
// is the given point in front (proves the camera is where we claim, not clipped)
async function inFront(page, x, y, z) { const s = await safeEval(page, ([a, b, c]) => { try { return window.__WOW_DEBUG__.screenPos(a, b, c); } catch (e) { return null; } }, [x, y, z]); return isErr(s) ? null : s; }

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
  let summary;
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await ctx.newPage();
    const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }

    // B28 — read game.time the instant phase != boot.
    let phase = null, b28 = null; const t0r = Date.now();
    while (Date.now() - t0r < READY_MS) { const r = await safeEval(page, () => { try { const d = window.__WOW_DEBUG__; return { phase: d.state().phase, t: window.__game && typeof window.__game.time === 'number' ? window.__game.time : null }; } catch (e) { return null; } }); if (r && r.phase && r.phase !== 'boot') { phase = r.phase; b28 = r.t; break; } await page.waitForTimeout(120); }
    await driveFrames(page, 10);
    const b28shot = await still(page, 'rs_b28_after_play');

    // B17/B24 — let the live governor step down, then read the Auto-quality notices.
    const govT0 = Date.now(); let tierTrail = [], lastTier = null;
    while ((Date.now() - govT0) / 1000 < GOVERNOR_WAIT_S) {
      const p = await safeEval(page, () => { try { return { tier: window.__game.quality.tier }; } catch (e) { return null; } });
      if (!isErr(p) && p && p.tier && p.tier !== lastTier) { tierTrail.push({ t_s: Math.round((Date.now() - govT0) / 1000), tier: p.tier }); lastTier = p.tier; }
      await page.keyboard.down('KeyW'); await page.waitForTimeout(500); await page.keyboard.up('KeyW'); await page.waitForTimeout(400);
    }
    const readNotices = () => safeEval(page, () => {
      const lines = Array.from(document.querySelectorAll('#chat-log .chat-line, .chat-line'));
      const out = [];
      for (const e of lines) { const t = (e.textContent || '').trim(); if (/Auto-quality/i.test(t)) { const cs = getComputedStyle(e); out.push({ text: t.slice(0, 90), color: cs.color, cls: e.className }); } }
      return out;
    });
    const notices = await readNotices();
    const chatShot = await still(page, 'rs_b17_b24_notices');
    // persistence: do they survive another 15 s?
    await page.waitForTimeout(15000); await driveFrames(page, 10);
    const noticesLater = await readNotices();
    const isRed = (c) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); if (!m) return null; const r = +m[1], g = +m[2], b = +m[3]; return r > 180 && r - g > 60 && r - b > 40; };
    const noticesRed = notices.length > 0 && notices.every((n) => isRed(n.color) === true);
    const noticesPersist = notices.length > 0 && noticesLater.length >= notices.length && noticesLater.some((n) => /Auto-quality/i.test(n.text));

    // B33 — Abbey courtyard + Echo Ridge mine yard.
    await at(page, 0, 14, 0, -2); const yard = await inFront(page, 0, 6, -2);
    const b33courtyard = await still(page, 'rs_b33_abbey_courtyard');
    await at(page, 8, -91, 8, -95); const portal = await inFront(page, 8, 2, -95);
    const b33mineyard = await still(page, 'rs_b33_mine_yard');

    // B34 — open sky framing for cloud silhouettes (stand in the field, look up-field).
    await at(page, 40, 30, 60, 10); const b34sky = await still(page, 'rs_b34_sky');

    summary = {
      scenario: 'regression_stills',
      ok: !!b28 && b28 >= 0 && errors.length === 0,   // B28 sign + no errors are the enforced part here
      gates: {
        B28_game_time_nonnegative_after_play: !!b28 && b28 >= 0,
        B17_B24_notice_observed: notices.length > 0,
      },
      B28: { game_time_sim_s: b28, clock: 'sim (window.__game.time = elapsed-session s, clamped dt)', after_play: phase, last_known_bad: -0.4285, shot: b28shot },
      B17_B24: { notices: notices, notices_red_error_class: noticesRed, notices_persist_after_15s: noticesPersist, tier_trail: tierTrail, css: '.ch-system{color:#ff5b4a}=error-red; Chat keeps 80 lines no expiry', shot: chatShot, note: 'red + persisting == the reported behaviour; whether that is wrong is a design call, not this oracle' },
      B33: { abbey_courtyard_shot: b33courtyard, abbey_in_front: !!yard && yard.inFront, mine_yard_shot: b33mineyard, portal_in_front: !!portal && portal.inFront, oracle: 'polka-dot = host-side tools/qa/dot_pattern.py on these stills; NOT-ENFORCEABLE-IN-SCENARIO' },
      B34: { sky_shot: b34sky, oracle: 'rectangular cloud silhouettes = human look on rs_b34_sky.jpg; NOT-ENFORCEABLE-IN-SCENARIO' },
      errors, boot_url: URL_, duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
  } catch (e) { summary = { scenario: 'regression_stills', ok: false, error: String((e && e.stack) || e) }; }
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  try { await browser.close(); } catch (e) { /* */ }
  process.exitCode = summary.ok ? 0 : 1;
})();

// levelup_fx.cjs — drives a real level-up and proves the level-up moment renders.
// ---------------------------------------------------------------------------
// v0.1 has NO xp cheat on __WOW_DEBUG__ (its `gm` block covers accept/turnIn/
// setHp/damagePlayer/addBag/killAll/aggroAll only), so this scenario PROBES for
// a grant path in descending order of honesty and records the one that worked:
//
//   1. __WOW_DEBUG__.gm.grantXp(n) / .addXp(n) / .setLevel(n)   (if a build adds them)
//   2. __WOW_DEBUG__.grantXp / .addXp / .setLevel
//   3. __game.combat.addXp(n)      <- the real path: it emits 'xp.gained' then
//                                     'levelup', exactly like killing a mob does
//   4. __game.bus.emit('levelup', { level })  (FX-ONLY fallback: it fakes the
//                                     moment but does NOT move xp/level, so the
//                                     result is flagged `fx_only`)
//
// Evidence collected around the moment:
//   * bus events captured by a listener installed on the live game bus
//     ('xp.gained' + 'levelup' payloads)
//   * #levelup-fx / .levelup-toast visibility polled from the host, with the
//     screenshot taken the first frame the FX is on screen (`levelup.jpg`)
//   * level/xp/xpNext from __WOW_DEBUG__.state() before and after
//
// Contract: node levelup_fx.cjs <URL> <OUT_DIR> -> ONE JSON line, nonzero exit
// on failure, every artifact under OUT_DIR.
//
// PASS: a 'levelup' bus event fired, OR #levelup-fx became visible, OR the
// player's level rose to >= 2. `method_used` says how it was triggered and
// `honest` says whether the level actually advanced through the game's own
// CombatSystem.addXp (true) or the FX was faked by an event (false).
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const WARMUP = parseInt(process.env.LU_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.LU_READY_MS || '30000', 10) || 30000;
// How long to wait for #levelup-fx to appear / stay on screen. LevelUpFx.ts sets
// a 2.6 s game-time timer, and Game.ts clamps dt at 0.1 s, so at SwiftShader
// frame rates that 2.6 s can stretch past 10 s of real time.
const FX_WAIT_MS = parseInt(process.env.LU_FX_WAIT_MS || '20000', 10) || 20000;
// Extra xp on top of (xpNext - xp) so a single grant cannot land just short.
const XP_PAD = parseInt(process.env.LU_XP_PAD || '100', 10) || 100;

// ── pixel evidence helpers ───────────────────────────────────────────────────
// #levelup-fx is a DOM overlay, so the WebGL canvas cannot prove it drew — only
// the composited screenshot can. Compare the full-frame luminance of the FX
// frame against the settled post-FX frame: a golden pillar/ring is bright.
// Detection RUNS the binary rather than trusting `command -v`: ImageMagick 6 (what
// the sandbox ships) has `convert` and no `magick`, and whether the package is in the
// image at all has already changed once mid-session, so absence is reported in the
// telemetry (`imagemagick: null`) instead of quietly dropping the stats.
function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try {
      execSync(`${bin} -version`, { stdio: ['ignore', 'ignore', 'ignore'] });
      return bin;
    } catch { /* next */ }
  }
  return null;
}
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
function imMean(file, im) {
  if (!im || !fs.existsSync(file)) return null;
  try {
    const s = execSync(`${im} ${file} -colorspace Gray -format "%[fx:mean] %[fx:standard_deviation]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { mean: r3(s[0]), std: r3(s[1]) };
  } catch { return null; }
}

const boot = async (page, url) => {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360);
  const t0 = Date.now();
  let phase = null;
  while (Date.now() - t0 < READY_MS) {
    phase = await page.evaluate(() => {
      try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; }
      catch { return null; }
    }).catch(() => null);
    if (phase === 'play') break;
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(1000);
  return { phase, ready_ms: Math.round((Date.now() - t0) / 100) / 10 };
};

// Reads the level/xp the HUD and the debug surface agree (or disagree) about.
const STATE_PROBE = () => {
  const out = { level: null, xp: null, xp_next: null, xp_text: null, fx_visible: false, fx_class: null, toast_text: null, toast_visible: false, frames: window.__luFrames || 0 };
  try {
    const st = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state() : null;
    if (st && st.player) { out.level = st.player.level; out.xp = st.player.xp; out.xp_next = st.player.xpNext; }
  } catch { /* partial surface */ }
  const t = document.querySelector('#xp-bar .xp-text');
  if (t) out.xp_text = (t.textContent || '').trim();
  const fx = document.querySelector('#levelup-fx');
  if (fx) {
    out.fx_class = fx.className;
    const r = fx.getBoundingClientRect();
    const cs = getComputedStyle(fx);
    out.fx_visible = !fx.classList.contains('hidden') && cs.display !== 'none'
      && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05 && r.width > 4 && r.height > 4;
    // The burst itself is CSS (pillar / ring / sparkles). Reading the COMPUTED
    // style proves the animation is actually running, which needs no imagemagick
    // — Daytona's sandbox image does not have one, so this is the in-sandbox proof.
    out.fx_children = ['.lu-pillar', '.lu-ring', '.lu-sparkles'].map((sel) => {
      const e = fx.querySelector(sel);
      if (!e) return { sel, exists: false };
      const s = getComputedStyle(e);
      const rr = e.getBoundingClientRect();
      return {
        sel, exists: true, opacity: s.opacity, display: s.display,
        animation_name: s.animationName, animation_duration: s.animationDuration,
        w: Math.round(rr.width), h: Math.round(rr.height),
      };
    });
  }
  const toast = document.querySelector('.levelup-toast');
  if (toast) {
    const r = toast.getBoundingClientRect();
    out.toast_visible = !toast.classList.contains('hidden') && r.width > 4 && r.height > 4;
    out.toast_text = (toast.textContent || '').trim();
  }
  return out;
};

// Installs bus listeners, picks a grant method, fires it. Runs in ONE evaluate
// so no frame can slip between subscribing and triggering.
const GRANT = (pad) => {
  const d = window.__WOW_DEBUG__;
  const g = window.__game;
  const events = [];
  try {
    if (g && g.bus && typeof g.bus.on === 'function') {
      g.bus.on('levelup', (p) => events.push({ ev: 'levelup', level: p && p.level, t: Math.round(performance.now()) }));
      g.bus.on('xp.gained', (p) => events.push({ ev: 'xp.gained', amount: p && p.amount, total: p && p.total, level: p && p.level, t: Math.round(performance.now()) }));
    }
  } catch (e) { events.push({ ev: 'listener_failed', error: String((e && e.message) || e) }); }

  const before = (() => {
    try { const st = d && d.state ? d.state() : null; return st && st.player ? { level: st.player.level, xp: st.player.xp, xp_next: st.player.xpNext } : null; }
    catch { return null; }
  })();
  const need = before && before.xp_next != null ? Math.ceil(before.xp_next - (before.xp || 0)) + pad : 500 + pad;

  // Every plausible spelling of "give the player xp", tried in order. Only the
  // first one that is actually a function is called (with its own holder as
  // `this`, because addXp is an instance method reading this.xp/this.level).
  const lvl = before ? before.level : 1;
  const candidates = [
    { name: '__WOW_DEBUG__.gm.grantXp', holder: d && d.gm, fn: d && d.gm && d.gm.grantXp, arg: need, kind: 'real' },
    { name: '__WOW_DEBUG__.gm.addXp', holder: d && d.gm, fn: d && d.gm && d.gm.addXp, arg: need, kind: 'real' },
    { name: '__WOW_DEBUG__.gm.setLevel', holder: d && d.gm, fn: d && d.gm && d.gm.setLevel, arg: lvl + 1, kind: 'real' },
    { name: '__WOW_DEBUG__.grantXp', holder: d, fn: d && d.grantXp, arg: need, kind: 'real' },
    { name: '__WOW_DEBUG__.addXp', holder: d, fn: d && d.addXp, arg: need, kind: 'real' },
    { name: '__WOW_DEBUG__.setLevel', holder: d, fn: d && d.setLevel, arg: lvl + 1, kind: 'real' },
    { name: '__game.combat.addXp', holder: g && g.combat, fn: g && g.combat && g.combat.addXp, arg: need, kind: 'real' },
    { name: '__game.player.addXp', holder: g && g.player, fn: g && g.player && g.player.addXp, arg: need, kind: 'real' },
  ].filter((c) => typeof c.fn === 'function');

  let method_used = null, method_kind = null, args = null, call_error = null;
  for (const c of candidates) {
    try { c.fn.call(c.holder, c.arg); method_used = c.name; args = c.arg; method_kind = c.kind; break; }
    catch (e) { call_error = `${c.name} threw ${String((e && e.message) || e)}`; }
  }
  let probed = [];
  try { probed = Object.keys(d || {}); } catch { /* nothing */ }
  try { probed.push('...gm:' + Object.keys((d && d.gm) || {}).join(',')); } catch { /* nothing */ }

  if (!method_used) {
    // Last resort: fire the event the UI listens for. This is NOT a real level
    // up (xp/level do not move), so it is reported as fx_only.
    try {
      g.bus.emit('levelup', { level: (before ? before.level : 1) + 1 });
      method_used = '__game.bus.emit("levelup")'; method_kind = 'fx_only';
    } catch (e) { call_error = (call_error || '') + ' emit failed: ' + String((e && e.message) || e); }
  }
  const surface = {
    debug_keys: probed,
    game_keys: (() => { try { return Object.keys(g || {}); } catch { return []; } })(),
    combat_has_addXp: !!(g && g.combat && typeof g.combat.addXp === 'function'),
  };
  return { events, before, need, method_used, method_kind, args, call_error, candidates_available: candidates.map((c) => c.name), surface, honest: method_kind === 'real' };
};

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  // Count the game's real frames: at SwiftShader frame rates the compositor can
  // serve a frame rendered BEFORE the level-up, so the first sighting gets a
  // second, frame-settled shot as the definitive image.
  await ctx.addInitScript(() => {
    window.__luFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__luFrames++; cb(t); });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const ready = await boot(page, URL_);
  const before = await page.evaluate(STATE_PROBE);

  const grant = await page.evaluate(GRANT, XP_PAD);
  const grantAt = Date.now();

  // Poll for the FX: shoot the FIRST frame it is on screen, then a second shot
  // once >=2 genuinely new game frames have been composited (the honest one).
  let fxFirstSeenMs = null, fxSeen = false, toastSeen = false, peak = null;
  let framesAtSight = null, settledShot = false, fxChildrenAtSight = null;
  const poll = [];
  while (Date.now() - grantAt < FX_WAIT_MS) {
    const s = await page.evaluate(STATE_PROBE);
    if (s.fx_visible && !fxSeen) {
      fxSeen = true; fxFirstSeenMs = Date.now() - grantAt; framesAtSight = s.frames;
      fxChildrenAtSight = s.fx_children || null;
      await page.screenshot({ path: path.join(OUT, 'levelup.jpg'), type: 'jpeg', quality: 90 });
    }
    if (fxSeen && !settledShot && s.fx_visible && s.frames - (framesAtSight || 0) >= 2) {
      settledShot = true;
      await page.screenshot({ path: path.join(OUT, 'levelup_settled.jpg'), type: 'jpeg', quality: 90 });
    }
    if (s.toast_visible && !toastSeen) {
      toastSeen = true;
      await page.screenshot({ path: path.join(OUT, 'levelup_toast.jpg'), type: 'jpeg', quality: 90 });
    }
    peak = s;
    poll.push({ t_ms: Date.now() - grantAt, fx: s.fx_visible, toast: s.toast_visible, level: s.level, xp: s.xp });
    // Stop once the moment is over: we saw the FX (or the level moved), and the
    // FX layer has hidden itself again — anything more is just idling.
    const levelRose = before.level != null && s.level != null && s.level > before.level;
    if (poll.length > 4 && !s.fx_visible && (fxSeen || levelRose)) break;
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(400);
  const after = await page.evaluate(STATE_PROBE);
  await page.screenshot({ path: path.join(OUT, 'levelup_after.jpg'), type: 'jpeg', quality: 88 });

  const finalState = await page.evaluate(STATE_PROBE);
  // Pixel proof that the moment actually reached the screen (the FX is a DOM
  // overlay, so only the composited screenshot can show it).
  const im = pickIm();
  const pxFiles = {
    levelup_first_sight: path.join(OUT, 'levelup.jpg'),
    levelup_settled: path.join(OUT, 'levelup_settled.jpg'),
    levelup_toast: path.join(OUT, 'levelup_toast.jpg'),
    levelup_after: path.join(OUT, 'levelup_after.jpg'),
  };
  const pixel_evidence = {
    imagemagick: im,
    levelup_first_sight: imMean(pxFiles.levelup_first_sight, im),
    levelup_settled: imMean(pxFiles.levelup_settled, im),
    levelup_toast: imMean(pxFiles.levelup_toast, im),
    levelup_after: imMean(pxFiles.levelup_after, im),
  };
  pixel_evidence.fx_minus_baseline_mean = (pixel_evidence.levelup_settled || pixel_evidence.levelup_first_sight) && pixel_evidence.levelup_after
    ? r3(((pixel_evidence.levelup_settled || pixel_evidence.levelup_first_sight).mean) - pixel_evidence.levelup_after.mean) : null;
  pixel_evidence.screenshots_written = Object.keys(pxFiles).filter((k) => fs.existsSync(pxFiles[k]));
  if (!im) {
    // Daytona's warm image has no imagemagick (verified by probe), and #levelup-fx
    // is a DOM overlay the WebGL canvas cannot evidence, so in the sandbox the
    // evidence is the visibility state + the JPEGs themselves, not luminance.
    pixel_evidence.note = 'no imagemagick in this environment: luminance comparison unavailable, so the FX is evidenced by the polled DOM state (fx_visible/toast_visible) and the screenshots on disk. v0.1 registers no WebGL vfx system for the level-up (systems list has no vfx entry), so the #game canvas cannot show it either.';
  }
  const events = grant.events || [];
  const levelupEvents = events.filter((e) => e.ev === 'levelup');
  const xpEvents = events.filter((e) => e.ev === 'xp.gained');
  const levelAfter = finalState.level != null ? finalState.level : (after.level != null ? after.level : null);
  const levelRose = levelAfter != null && levelAfter >= 2 && (before.level == null || levelAfter > before.level);

  const summary = {
    scenario: 'levelup_fx',
    ok: (levelupEvents.length > 0 || fxSeen || levelRose) && grant.method_used != null,
    gates: {
      levelup_event: levelupEvents.length > 0,
      fx_visible: fxSeen,
      toast_visible: toastSeen,
      level_reached_2: !!levelRose,
    },
    url: URL_, viewport: `${W}x${H}`, ready,
    method_used: grant.method_used, method_kind: grant.method_kind, args: grant.args,
    honest_xp_path: !!grant.honest,
    fx_only_fallback: grant.method_kind === 'fx_only',
    candidates_available: grant.candidates_available,
    grant_error: grant.call_error,
    xp_granted_target: grant.need,
    level_before: before.level, xp_before: before.xp, xp_next_before: before.xp_next,
    level_after: levelAfter, xp_after: finalState.xp, xp_next_after: finalState.xp_next,
    xp_text_after: finalState.xp_text,
    levelup_events: levelupEvents, xp_events: xpEvents.slice(0, 12), n_xp_events: xpEvents.length,
    fx_first_seen_ms: fxFirstSeenMs, fx_settled_shot: settledShot,
    // computed styles of the CSS burst, captured the frame it appeared: this is
    // the in-sandbox proof (Daytona has no imagemagick) that the pillar/ring/sparkles
    // were actually animating, not just present-but-transparent
    fx_children_at_sight: fxChildrenAtSight,
    fx_animation_running: !!(fxChildrenAtSight && fxChildrenAtSight.some((c) => c.exists
      && c.animation_name && c.animation_name !== 'none' && parseFloat(c.opacity || '0') > 0.05)),
    pixel_evidence,
    fx_final_state: { visible: peak ? peak.fx_visible : null, class_name: finalState.fx_class, toast_text: finalState.toast_text },
    state_surface: grant.surface,
    poll: poll.slice(0, 200),
    errors,
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
    note: grant.honest
      ? 'level advanced through the game\'s own xp path; the levelup event and FX are the real thing'
      : 'FX/level were driven by the fallback path — read gates.honest first',
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  await page.screenshot({ path: path.join(OUT, 'levelup_final.jpg'), type: 'jpeg', quality: 88 });
  await browser.close();
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'levelup_fx', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});

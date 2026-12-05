// hud_suite.cjs — HUD, minimap and panel-suite probe for the merged v0.1 build.
// ---------------------------------------------------------------------------
// Answers the question boot/fps cannot: "is the HUD actually there, laid out on
// screen, and does it say real numbers?"
//
//   boot -> dismiss boot card -> wait RT.phase === 'play' -> hud_early.jpg
//        -> wait for the MINIMAP DISC TO ACTUALLY PAINT (see below), recording
//           how long that took -> hud_spawn.jpg
//        -> DOM rects + visibility for the 8 contract HUD containers
//        -> KeyM (big map) / KeyL (quest log) / KeyB (bags) / KeyC (character),
//           each verified-open, screenshotted, and verified-closed again
//        -> zone label text, xp-bar text, __WOW_DEBUG__ cross-reference
//
// TWO MEASUREMENT TRAPS THIS SCRIPT DELIBERATELY EXPOSES INSTEAD OF HIDING:
//
//  1. THE MINIMAP IS NOT INSTANT. Minimap.update() accumulates the frame delta
//     and only repaints once `acc >= 0.1`, and the first few rAF timestamps can
//     land BEFORE the loop's `last` time, so `acc` starts NEGATIVE (~-1.8 s of
//     debt here). On a SwiftShader sandbox running 3-5 fps that debt takes
//     single-digit seconds to climb back over 0.1 — the disc is still fully
//     TRANSPARENT while the HUD is already up. So we sample the disc's own
//     pixels every 500 ms, report `minimap_first_paint_ms` and the observed
//     negative `acc`, and only shoot the "spawn HUD" frame once it has paint.
//     An earlier version that just slept 3.7 s reported this as "minimap blank".
//
//  2. A SINGLETON key PRESS GETS EATEN AT 3-5 FPS. Input.pressed() is edge
//     detected per FRAME, so playwright's near-instant down+up can fall inside
//     one frame interval and never be seen. Every key here is pressed as
//     down -> hold -> up -> VERIFY, and retried, and `press_attempts` /
//     `eaten_presses` is reported. Also: Escape is NOT a neutral "close" key in
//     this build — Hud.ts maps Escape to the ESC menu — so panels are closed
//     with their own toggle key and never with Escape.
//
// Contract: node hud_suite.cjs <URL> <OUT_DIR> -> ONE JSON line, nonzero exit
// on failure, artifacts under OUT_DIR.
//
// PASS gates: (1) #minimap canvas exists AND its pixels are non-blank,
// (2) xp-bar text matches /XP:\s*\d+\/\d+/, (3) a zone label exists. Panel
// openings and the character-panel gap are reported as `warnings`, not gates:
// they are findings, not crashes.
//
// Tunables: HUD_WARMUP=2500 HUD_READY_MS=30000 HUD_MM_WAIT_MS=25000
//           HUD_WIDTH/HUD_HEIGHT=1280x720
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const W = parseInt(process.env.HUD_WIDTH || '1280', 10) || 1280;
const H = parseInt(process.env.HUD_HEIGHT || '720', 10) || 720;
const WARMUP = parseInt(process.env.HUD_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.HUD_READY_MS || '30000', 10) || 30000;
// how long we are willing to wait for the minimap disc to paint at all
const MM_WAIT_MS = parseInt(process.env.HUD_MM_WAIT_MS || '25000', 10) || 25000;
const HOLD_MS = parseInt(process.env.HUD_HOLD_MS || '250', 10) || 250;   // key hold per frame
const PRESS_TRIES = parseInt(process.env.HUD_PRESS_TRIES || '3', 10) || 3;

// The 8 containers the contract says the HUD must own (index.html ships them).
const HUD_SELECTORS = [
  '#player-frame', '#target-frame', '#minimap-wrap', '#quest-tracker',
  '#chat-log', '#action-bars', '#xp-bar', '#bag-bar',
];
// Empty-at-spawn by design: no target selected, no quest tracked yet. A zero
// rect here is NOT a defect, so it is listed instead of warned about.
const EMPTY_AT_SPAWN = ['#target-frame', '#quest-tracker'];
// Overlay panels: every one shows/hides by toggling the `hidden` class.
const OVERLAY_SELECTORS = [
  '#bigmap', '#quest-log', '#dialogue', '#loot-window', '#bag-pane',
  '#esc-menu', '#endcard', '#levelup-fx', '#tooltip',
];
const PANEL_KEYS = [
  { key: 'KeyM', tag: 'map', expect: '#bigmap', shot: 'hud_map.jpg' },
  { key: 'KeyL', tag: 'questlog', expect: '#quest-log', shot: 'hud_questlog.jpg' },
  { key: 'KeyB', tag: 'bags', expect: '#bag-pane', shot: 'hud_bags.jpg' },
  // No character/paperdoll panel exists in v0.1 — pressing it must be recorded
  // as "nothing opened", which is a finding, not an error.
  { key: 'KeyC', tag: 'character', expect: null, shot: 'hud_character.jpg' },
];

// ── in-page helpers (installed with addInitScript so they exist before boot) ──
const HELPERS = () => {
  window.__hudRects = (sels) => {
    const out = {};
    for (const sel of sels) {
      const e = document.querySelector(sel);
      if (!e) { out[sel] = { exists: false }; continue; }
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      out[sel] = {
        exists: true,
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        visible: r.width > 2 && r.height > 2 && cs.display !== 'none'
          && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05
          && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight,
        hidden_class: e.classList.contains('hidden'),
        display: cs.display, opacity: cs.opacity, z_index: cs.zIndex,
        children: e.children.length, canvases: e.querySelectorAll('canvas').length,
        text_len: (e.textContent || '').trim().length,
        text_head: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 90),
      };
    }
    return out;
  };
  window.__hudOverlays = (sels) => {
    const out = {};
    for (const sel of sels) {
      const e = document.querySelector(sel);
      if (!e) { out[sel] = { exists: false, open: false }; continue; }
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      out[sel] = {
        exists: true,
        open: !e.classList.contains('hidden') && cs.display !== 'none'
          && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05 && r.width > 4,
        w: Math.round(r.width), h: Math.round(r.height),
        text_head: (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 90),
      };
    }
    return out;
  };
  // Canvas read-back. Works for the 2D minimap/bigmap AND the WebGL #game
  // canvas (Game.ts boots the renderer with preserveDrawingBuffer: true).
  window.__hudCanvasStats = (sel) => {
    const cv = document.querySelector(sel);
    if (!cv || !cv.tagName) return { exists: false, blank: true };
    const out = { exists: true, cw: cv.width, ch: cv.height, css_w: Math.round(cv.getBoundingClientRect().width), css_h: Math.round(cv.getBoundingClientRect().height) };
    try {
      const off = document.createElement('canvas');
      off.width = Math.max(1, cv.width); off.height = Math.max(1, cv.height);
      const o = off.getContext('2d', { willReadFrequently: true });
      o.drawImage(cv, 0, 0);
      const d = o.getImageData(0, 0, off.width, off.height).data;
      let opaque = 0, n = 0, sum = 0, minv = 1, maxv = 0;
      const keys = new Set();
      for (let i = 0; i < d.length; i += 4) {
        n++;
        if (d[i + 3] <= 10) continue;
        opaque++;
        const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
        sum += lum; if (lum < minv) minv = lum; if (lum > maxv) maxv = lum;
        if (keys.size < 5000) keys.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
      }
      out.opaque = opaque; out.pixels = n;
      out.opaque_frac = Math.round((opaque / n) * 1000) / 1000;
      out.distinct_colours = keys.size;
      out.mean_lum = Math.round((opaque ? sum / opaque : 0) * 1000) / 1000;
      out.min_lum = Math.round((opaque ? minv : 0) * 1000) / 1000;
      out.max_lum = Math.round(maxv * 1000) / 1000;
      out.lum_spread = Math.round((opaque ? maxv - minv : 0) * 1000) / 1000;
      // "blank" = nothing painted (all transparent) or a single flat fill.
      out.blank = !(opaque / n > 0.15 && (keys.size >= 4 || out.lum_spread >= 0.12));
    } catch (e) { out.readback_error = String((e && e.message) || e); out.blank = null; }
    return out;
  };
  // READ-ONLY look at the per-system frame accumulators. This is the evidence
  // for the "minimap starts with a negative acc" finding — nothing is mutated.
  window.__hudAccs = () => {
    const g = window.__game;
    const find = (re) => { try { return (g.systems || []).find((s) => s && re.test(s.name)); } catch { return null; } };
    const mm = find(/^mini/i), hud = find(/^hud$/i);
    return {
      game_time: g ? g.time : null,
      minimap_acc: mm && mm.acc != null ? Math.round(mm.acc * 1000) / 1000 : null,
      hud_acc: hud && hud.acc != null ? Math.round(hud.acc * 1000) / 1000 : null,
      fps_game: g && g.quality ? g.quality.fps : null,
      phase: (() => { try { return window.__WOW_DEBUG__.state().phase; } catch { return null; } })(),
    };
  };
};

const boot = async (page, url) => {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360);            // dismiss the parchment boot card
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
  return { phase, ready_ms: Math.round((Date.now() - t0) / 100) / 10 };
};

// Press a key so a 3-5 fps game can actually see it, then verify a predicate.
// Returns { attempts, hold_ms, verified }. `single` = press once and do not
// retry (used for keys whose correct behaviour IS "nothing happens").
async function pressVerified(page, key, fn, arg, label, log, single) {
  const tries = single ? 1 : PRESS_TRIES;
  for (let i = 1; i <= tries; i++) {
    const hold = HOLD_MS * i;                   // longer hold each retry
    await page.keyboard.down(key);
    await page.waitForTimeout(hold);
    await page.keyboard.up(key);
    await page.waitForTimeout(Math.max(400, hold * 2));
    const ok = fn ? await page.evaluate(fn, arg).catch(() => false) : true;
    (log || []).push({ label, key, attempt: i, hold_ms: hold, verified: !!ok });
    if (ok) return { attempts: i, hold_ms: hold, verified: true };
  }
  return { attempts: tries, hold_ms: HOLD_MS * tries, verified: false };
}
// Visibility predicates, evaluated in the page (arg = CSS selector).
const IS_OPEN = (sel) => {
  const e = document.querySelector(sel);
  if (!e) return false;
  const r = e.getBoundingClientRect();
  return !e.classList.contains('hidden') && r.width > 4 && getComputedStyle(e).display !== 'none';
};
const IS_CLOSED = (sel) => {
  const e = document.querySelector(sel);
  if (!e) return true;
  return e.classList.contains('hidden') || e.getBoundingClientRect().width <= 4;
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
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const ready = await boot(page, URL_);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'hud_early.jpg'), type: 'jpeg', quality: 88 });

  // ── wait for the minimap disc to paint, measuring when that happens ────────
  const mmStart = Date.now();
  const accAtReady = await page.evaluate(() => window.__hudAccs());
  let mm = await page.evaluate(() => window.__hudCanvasStats('#minimap'));
  const mmTimeline = [{ t_ms: 0, opaque: mm.opaque == null ? null : mm.opaque, acc: accAtReady.minimap_acc }];
  while (mm.blank === true && Date.now() - mmStart < MM_WAIT_MS) {
    await page.waitForTimeout(500);
    mm = await page.evaluate(() => window.__hudCanvasStats('#minimap'));
    const accs = await page.evaluate(() => window.__hudAccs()).catch(() => ({}));
    mmTimeline.push({ t_ms: Date.now() - mmStart, opaque: mm.opaque == null ? null : mm.opaque, acc: accs.minimap_acc });
  }
  const minimapFirstPaintMs = mm.blank === false ? Date.now() - mmStart : null;
  const accsNow = await page.evaluate(() => window.__hudAccs()).catch(() => ({}));

  // ── the honest "spawn HUD" frame (minimap included when it ever paints) ────
  await page.screenshot({ path: path.join(OUT, 'hud_spawn.jpg'), type: 'jpeg', quality: 88 });

  const base = await page.evaluate(([huds, overs]) => ({
    rects: window.__hudRects(huds),
    overlays: window.__hudOverlays(overs),
    zone_label: (() => { const z = document.querySelector('#zone-label'); return z ? (z.textContent || '').trim() : null; })(),
    zone_label_visible: (() => {
      const z = document.querySelector('#zone-label');
      if (!z) return false;
      const r = z.getBoundingClientRect(); const cs = getComputedStyle(z);
      return r.width > 2 && r.height > 2 && cs.display !== 'none' && parseFloat(cs.opacity || '1') > 0.05;
    })(),
    xp_text: (() => {
      const bar = document.querySelector('#xp-bar');
      const t = document.querySelector('#xp-bar .xp-text');
      const f = document.querySelector('#xp-bar .xp-fill');
      return {
        text: t ? (t.textContent || '').trim() : null,
        bar_text: bar ? (bar.textContent || '').trim().replace(/\s+/g, ' ') : null,
        fill_pct: f ? (f.style.width || String(Math.round(f.getBoundingClientRect().width * 10) / 10)) : null,
      };
    })(),
    player_frame_text: (() => { const e = document.querySelector('#player-frame'); return e ? (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80) : null; })(),
    action_bar_slots: (() => { const e = document.querySelector('#action-bars'); return e ? e.querySelectorAll('canvas,.slot,[class*=slot]').length : null; })(),
    chat_lines: (() => { const e = document.querySelector('#chat-log'); return e ? e.querySelectorAll('div').length : null; })(),
    bag_slots: (() => { const e = document.querySelector('#bag-bar'); return e ? e.querySelectorAll('canvas,[class*=slot]').length : null; })(),
    minimap: window.__hudCanvasStats('#minimap'),
    bigmap: window.__hudCanvasStats('#bigmap canvas'),
    game_canvas: window.__hudCanvasStats('#game'),
    dbg: (() => {
      const d = window.__WOW_DEBUG__;
      let st = null;
      try { st = d && d.state ? d.state() : null; } catch { /* partial */ }
      const p = st ? st.player : null;
      return {
        present: !!d, phase: st ? st.phase : null,
        level: p ? p.level : null, xp: p ? p.xp : null, xp_next: p ? p.xpNext : null,
        hp: p ? p.hp : null, hp_max: p ? p.hpMax : null,
        quests: st && st.quests ? st.quests.length : null,
        version: st ? st.version : null, game_version: (window).__northshire ? (window).__northshire.version : null,
      };
    })(),
  }), [HUD_SELECTORS, OVERLAY_SELECTORS]);
  const minimap = base.minimap;

  // ── panel keys ─────────────────────────────────────────────────────────────
  const presses = [];
  const panels = {};
  for (const p of PANEL_KEYS) {
    const before = await page.evaluate((overs) => window.__hudOverlays(overs), OVERLAY_SELECTORS);
    const openOk = await pressVerified(page, p.key, p.expect ? IS_OPEN : null, p.expect,
      p.expect ? `open:${p.tag}` : 'press:character(expects nothing)', presses, !p.expect);

    const after = await page.evaluate((overs) => window.__hudOverlays(overs), OVERLAY_SELECTORS);
    const opened = Object.keys(after).filter((k) => after[k].open && !(before[k] && before[k].open));
    const target = p.expect ? after[p.expect] : null;
    const shoot = !!p.expect || opened.length > 0;
    if (shoot) await page.screenshot({ path: path.join(OUT, p.shot), type: 'jpeg', quality: 88 });
    // Pixel proof for a canvas-backed panel (the big map): read it back WHILE IT
    // IS OPEN — BigMap only paints on open, so a closed-panel readback is blank
    // for a legitimate reason and proves nothing.
    const canvasStats = p.expect
      ? await page.evaluate((sel) => {
        const cv = document.querySelector(sel);
        return cv ? window.__hudCanvasStats(sel) : null;
      }, `${p.expect} canvas`).catch(() => null)
      : null;

    panels[p.tag] = {
      key: p.key, expected_panel: p.expect,
      screenshot: shoot ? p.shot : null,
      opened_expected: p.expect ? !!(target && target.open) : null,
      open_press: openOk,
      newly_opened: opened,
      panel_rect: target ? { w: target.w, h: target.h, text_head: target.text_head } : null,
      panel_exists: target ? target.exists : null,
      panel_present_in_dom: p.expect ? !!target : null,
      panel_canvas: canvasStats,
    };
    if (opened.length) {
      // close with the SAME toggle key — Escape would open the ESC menu instead
      const closeOk = await pressVerified(page, p.key, IS_CLOSED, p.expect, `close:${p.tag}`, presses);
      panels[p.tag].closed_ok = closeOk.verified;
      panels[p.tag].close_press = closeOk;
    }
  }
  // never leave the pause menu open in front of the final screenshot
  const escOpen = await page.evaluate(() => {
    const e = document.querySelector('#esc-menu');
    return !!e && !e.classList.contains('hidden') && e.getBoundingClientRect().width > 4;
  }).catch(() => false);
  if (escOpen) await pressVerified(page, 'Escape', IS_CLOSED, '#esc-menu', 'close:esc-menu', presses);

  // ── gates + findings ───────────────────────────────────────────────────────
  const minimapOk = !!(minimap.exists && minimap.blank === false);
  const xpRaw = (base.xp_text && (base.xp_text.text || base.xp_text.bar_text)) || '';
  const xpOk = /XP:\s*\d+\/\d+/.test(xpRaw);
  const zoneOk = !!(base.zone_label && base.zone_label.length > 0);
  const xpMatchesState = !!(base.dbg && base.dbg.xp != null &&
    new RegExp(`XP:\\s*${Math.floor(base.dbg.xp)}/\\s*${base.dbg.xp_next}`).test(xpRaw));

  const warnings = [];
  const notes = [];
  if (!minimapOk) warnings.push(`minimap blank/unreadable after ${Math.round((Date.now() - mmStart) / 100) / 10}s: ${JSON.stringify(minimap)}`);
  else if (minimapFirstPaintMs != null && minimapFirstPaintMs > 1500) notes.push(`minimap took ${minimapFirstPaintMs} ms to first paint after the boot card was dismissed (acc started at ${accAtReady.minimap_acc})`);
  if (accAtReady.game_time != null && accAtReady.game_time < 0) {
    notes.push(`ROOT CAUSE CANDIDATE: game.time is ${accAtReady.game_time}s — NEGATIVE — right after phase 'play'. The rAF loop seeds last = performance.now(), but the first frame timestamps precede it, so dt arrives negative and every acc-gated UI throttle (Minimap.update, Hud.update) starts in debt; at SwiftShader frame rates it takes seconds to climb back above the 0.1 threshold`);
  }
  if (!xpOk) warnings.push(`xp-bar text is not "XP: n/m" (got "${xpRaw}")`);
  if (!zoneOk) warnings.push('zone label missing or empty');
  for (const k of ['map', 'questlog', 'bags']) {
    if (panels[k] && panels[k].opened_expected === false) warnings.push(`${k}: ${panels[k].expected_panel} did not open on ${panels[k].key}`);
  }
  if (panels.character && !panels.character.newly_opened.length) notes.push('KeyC (character/paperdoll panel) opens nothing in this build — no such panel exists in v0.1');
  for (const sel of HUD_SELECTORS) {
    const r = base.rects[sel];
    if (!r || !r.exists) warnings.push(`${sel} missing from the DOM`);
    else if (!r.visible && EMPTY_AT_SPAWN.includes(sel)) notes.push(`${sel} is empty at spawn by design (${r.w}x${r.h}, display ${r.display}) — no target selected / no quest tracked`);
    else if (!r.visible) warnings.push(`${sel} exists but is not visible (${r.w}x${r.h}, display ${r.display})`);
  }
  const eaten = presses.filter((p) => p.attempt > 1);
  if (eaten.length) notes.push(`${eaten.length} key press(es) needed a longer-hold retry (see press_log) — Input.pressed() is edge-detected per FRAME, so a near-instant down+up can land inside one frame interval at SwiftShader frame rates and never be seen`);
  const noErrors = errors.length === 0;

  const summary = {
    scenario: 'hud_suite',
    ok: minimapOk && xpOk && zoneOk && noErrors,
    gates: { minimap_canvas_non_blank: minimapOk, xp_text_ok: xpOk, zone_label_ok: zoneOk, no_page_errors: noErrors },
    url: URL_, viewport: `${W}x${H}`, ready,
    game_version: base.dbg && base.dbg.game_version,
    minimap_first_paint_ms: minimapFirstPaintMs,
    minimap_wait_ms: Math.round((Date.now() - mmStart) / 100) / 10,
    frame_accumulators: { at_ready: accAtReady, after_paint: accsNow, negative_acc_observed: (accAtReady.minimap_acc != null && accAtReady.minimap_acc < 0) || mmTimeline.some((s) => s.acc != null && s.acc < 0) },
    minimap_paint_timeline: mmTimeline.slice(0, 60),
    zone_label: base.zone_label, zone_label_visible: base.zone_label_visible,
    xp_text: xpRaw, xp_text_node: base.xp_text && base.xp_text.text,
    xp_fill_pct: base.xp_text && base.xp_text.fill_pct, xp_matches_debug_state: xpMatchesState,
    player_frame_text: base.player_frame_text,
    action_bar_slots: base.action_bar_slots, chat_lines: base.chat_lines, bag_slots: base.bag_slots,
    minimap, bigmap_canvas_closed_at_spawn: base.bigmap, game_canvas: base.game_canvas,
    hud_rects: base.rects, overlays_at_spawn: base.overlays, panels,
    press_log: presses, debug: base.dbg,
    warnings, notes, errors,
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  await page.screenshot({ path: path.join(OUT, 'hud_final.jpg'), type: 'jpeg', quality: 88 });
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  await browser.close();
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'hud_suite', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});

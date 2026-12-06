// final_capture.cjs — lane qa-review-daytona-fleet / worker `final-capture` (task_f577fe7c6b55).
// =============================================================================
// THE round-closing BEFORE/AFTER artifact: ONE scripted 60–90 s gameplay take per
// arm (BEFORE = f181f65, AFTER = main tip at capture start), a five-pose same-args
// still set, and (AFTER arm only, FC_FPS=1) ONE adaptive fps row at the Abbey pose.
// Both arms run THIS BYTE-IDENTICAL FILE — identical poses, identical budgets,
// identical probes. A before-side red is the round's delta, never an instrument
// difference: the script is never edited to make the before side green.
//
// Contract (identical to tools/daytona/qa_fleet/records/rec_capture.cjs):
//   node final_capture.cjs <URL> <OUT_DIR>   → stdout is ONE JSON line, exit 0/1 (2 = identity gate)
//   telemetry.json in OUT_DIR is the row.
//
// Identity is non-negotiable (Director ruling): BEFORE any capture the page's own
// window.__northshire.build must equal FC_EXPECT_SHA (built with BUILD_SHA=<sha> on
// the host — the builder obligation) and the served bundle name is read out of the
// live document. 'unknown' or a mismatch exits 2 and captures NOTHING.
//
// Inherited discipline (records lane shipped shapes, all MEASURED not claimed):
//   * counted-rAF waits (advance) with a wall ceiling that reports a stall;
//   * CDP screencast, encode fps = MEASURED capture rate;
//   * libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart, crf bump only to fit;
//     faststart proven by moov-before-mdat in `ffprobe -v trace`, not by the flag;
//   * audio: the master bus is mirrored in-page (INIT_AUDIO_TAP) → MediaRecorder →
//     muxed -c:a aac with a measured -itsoffset; volumedetect mean/max of the MUXED
//     mp4 decide 'present' vs 'silent carrier' (max <= -60 dB fails);
//   * rule 15: the loot click is gated on corpse_confirmed (found && alive===false
//     from the game's own read) — no corpse is INCONCLUSIVE (harness), never a verdict;
//   * rule 18: every pose wait watches camYaw AND camPitch AND XZ, cross-poll, and
//     stamps the settle (or stamps within-turn when the cap is hit);
//   * rule 11: travel between beats teleports (every measured beat downstream is a
//     pose/post-kill verdict or its own real-keyboard walk: the mine leg and the kill
//     leg use held real keys);
//   * Director rule 21 (method credited to this worker, 276c57b): layer presence is
//     answered by CONTENT greps, never by ancestry — the floaters probe reads the
//     layer's own live object, so an absent layer reads ABSENT, not zero-traffic.
//
// Steps and their ok predicates (identical both arms):
//   start_pose         pose held at spawn facing the Abbey gate, cross-poll settle
//   quest_accept       REAL click on Deputy Willem → row 'A Threat Within' → accept;
//                      ok = quests() shows it active
//   camp_kill          REAL combat only (Tab + auto-attack + Digit1 charge, NO gm.killAll);
//                      ok = corpse_confirmed by the game's own alive===false read;
//                      floaters_on_camera ok = window.__feel.popups grew after real
//                      damage (layer paints); absent layer = ok=false WITH the reason
//   loot_click         ONE bounds-checked real mouse click on the CONFIRMED corpse;
//                      ok = #loot-window visible on the FIRST click (B38 artifact on camera)
//   vineyard_crates    pose at the vineyard apron; ok = >=1 crate/barrel-family landmark
//                      instance ANCESTOR-EFFECTIVE-visible AND projected in front & in bounds
//   mine_walkin        real held-W walk across the Echo Ridge portal; ok = crossed &&
//                      follow-camera in the room (cam z past the mouth) && behind-lag <
//                      6.5 m — the 'not a buried window' predicate of the camera fix
//   abbey_exterior     pose (0,22)->(0,-2) held + gate projects in front
//   night_pose         gm.setTimeOfDay(22.5) held; pose ok required; crickets fired/not-
//                      fired is NOTED, never fails (per the Director order)
//
// Stills (fresh context each): five poses, HARD-CODED identical args, sunlit poses at
// hour 12, camp at 22.5; every still carries the pose read-back + settle stamp so the
// pair card is falsifiable from telemetry alone.
// fps row: protocol per Director binding — live governor, teleport(0,22) aimAt(0,-2),
// tier settle, /proc/loadavg PAIR read in the sandbox, MEASURED canvas_px /
// render_scale / effective_mpix, gate fps>=10 AND <=5% frames >250 ms.
// =============================================================================
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core',
    '/usr/local/lib/node_modules/playwright-core', 'playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable (bare, /app/node_modules, global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, 'audio'), { recursive: true });

const W = 1280, H = 720;
const ARM = process.env.FC_ARM || 'unknown';                  // 'before' | 'after'
const EXPECT_SHA = process.env.FC_EXPECT_SHA || null;         // identity gate, required
const DRIVER_REV = process.env.FC_DRIVER_REV || null;         // content hash stamped by host
const TIP_AT_CAPTURE = process.env.FC_TIP_AT_CAPTURE || null;  // main tip at capture start
const FILMED_SHA = process.env.FC_FILMED_SHA || EXPECT_SHA;
const CRF = parseInt(process.env.FC_CRF || '28', 10) || 28;
const MAX_MB = parseFloat(process.env.FC_MAX_MB || '14') || 14;
const MIN_S = parseFloat(process.env.FC_MIN_S || '60') || 60;   // 60–90 s pair bar
const CAP_S = parseFloat(process.env.FC_CAP_S || '92') || 92;
const EVERY = parseInt(process.env.FC_EVERY_NTH || '1', 10) || 1;
const JPEG_Q = parseInt(process.env.FC_JPEG_Q || '72', 10) || 72;
const MAX_FRAMES = parseInt(process.env.FC_MAX_FRAMES || '1800', 10) || 1800;
const FRAME_ROOT = process.env.FC_FRAME_ROOT || `/tmp/finalcap-${process.pid}`;
const RUN_VIDEO = !/^0$/.test(process.env.FC_VIDEO || '1');
const RUN_STILLS = !/^0$/.test(process.env.FC_STILLS || '1');
const RUN_FPS = /^(1|true|yes)$/i.test(process.env.FC_FPS || '');
const ADAPT_WIN = parseInt(process.env.FC_ADAPT_WIN || '35', 10) || 35;
const SETTLE_MS = parseInt(process.env.FC_SETTLE_MS || '110000', 10) || 110000;

// qa-fleet/1 protocol (mirrors qa_lib.protocol_stamp(); sandbox cannot import the host module).
const PROTOCOL_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'];
const CAPTURE_EXTRA_ARGS = ['--mute-audio', '--autoplay-policy=no-user-gesture-required'];
const PROTOCOL = {
  version: 'qa-fleet/1',
  browser_args: PROTOCOL_ARGS,
  capture_extra_args: CAPTURE_EXTRA_ARGS,
  raf_unthrottle_flags: false,
  served_assert_required: true,
  boot_class_declared: process.env.FC_BOOT_CLASS || 'unknown',
  boot_class_source: 'mirrors qa_lib.protocol_stamp(); fleet-measured phase value is authoritative',
  tier_policy: 'locked ?tier=low for video+stills (a pair must not differ because one governor stepped down); the fps row boots UNLOCKED — its governor IS the measurement',
  player_injury_path: 'REAL mob melee only, never gm.damagePlayer',
  source: 'this file, byte-identical on both arms (driver_rev proves it)',
};
const WARMUP = parseInt(process.env.FC_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.FC_READY_MS || '180000', 10) || 180000;
// The pair suffix: tier frozen + the audio lane's own automation hook (unknown params are
// ignored by older builds — fail-open on f181f65, whose master bus the tap mirrors anyway).
const SUFFIX = '&tier=low&audio=1';

const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function sh(cmd) { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); }
function ffprobeJson(file) {
  try {
    return JSON.parse(sh(`ffprobe -v error -print_format json -show_format -show_streams ${JSON.stringify(file)}`));
  } catch (e) { return { probe_error: String(e).slice(0, 160) }; }
}

/* ────────────────────────── counted-rAF + screencast + audio tap (records shapes) ─────────── */
const INIT_COUNTERS = () => {
  window.__qaFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
};
// rAF-delta recorder for the fps row (perf_locked pattern, verbatim).
const RAF_DELTAS = () => {
  window.__plF = 0; window.__plD = [];
  const raf = window.requestAnimationFrame.bind(window);
  let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (prev) { window.__plD.push(t - prev); if (window.__plD.length > 6000) window.__plD.shift(); }
    prev = t; window.__plF++; cb(t);
  });
};

const INIT_AUDIO_TAP = () => {
  const T = { taps: 0, contexts: [], mirrored: [], meters_only: 0, stream: null, rec: null,
    chunks: [], mime: null, err: null, started_at: 0, bytes: 0 };
  window.__qaAudioTap = T;
  const nodeName = (n) => { try { return (n && n.constructor && n.constructor.name) || 'node'; } catch (e) { return 'node'; } };
  try {
    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target) {
      try {
        const ctx = this.context;
        if (target && ctx && ctx.destination && target === ctx.destination) {
          if (!ctx.__qaTap) {
            const dest = ctx.createMediaStreamDestination();
            const an = ctx.createAnalyser();
            an.fftSize = 2048;
            ctx.__qaTap = { dest: dest, an: an, sources: [] };
            T.contexts.push(ctx);
            if (!T.stream) T.stream = dest.stream;
          }
          const tap = ctx.__qaTap;
          if (tap.dest.stream !== T.stream) { origConnect.call(this, tap.an); T.meters_only++; }
          else {
            origConnect.call(this, tap.dest);
            origConnect.call(this, tap.an);
            tap.sources.push(nodeName(this));
            T.mirrored.push(nodeName(this));
          }
          T.taps++;
        }
      } catch (e) { T.err = String(e).slice(0, 120); }
      return origConnect.apply(this, arguments);
    };
  } catch (e) { T.err = 'patch failed: ' + String(e).slice(0, 120); }
  window.__qaAudioStatus = () => ({
    taps: T.taps, stream: !!T.stream, tracks: T.stream ? T.stream.getAudioTracks().length : 0,
    ctx_states: T.contexts.map((c) => c.state), sample_rates: T.contexts.map((c) => Math.round(c.sampleRate)),
    mirrored_node_classes: T.mirrored.slice(0, 12), meters_only: T.meters_only, err: T.err,
    media_recorder: typeof window.MediaRecorder !== 'undefined',
  });
  window.__qaAudioRms = () => {
    try {
      const ctx = T.contexts[0];
      if (!ctx || !ctx.__qaTap) return { rms: null, peak: null };
      const an = ctx.__qaTap.an, buf = new Float32Array(an.fftSize);
      an.getFloatTimeDomainData(buf);
      let acc = 0, peak = 0;
      for (let i = 0; i < buf.length; i++) { const v = buf[i]; acc += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
      return { rms: +Math.sqrt(acc / buf.length).toFixed(5), peak: +peak.toFixed(5) };
    } catch (e) { return { rms: null, peak: null }; }
  };
  window.__qaAudioStart = () => {
    try {
      if (!T.stream) return { ok: false, reason: 'no tapped master bus (no AudioContext destination connection)' };
      if (T.rec) return { ok: true, already: true };
      const want = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
      const mime = want.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || null;
      if (!window.MediaRecorder) return { ok: false, reason: 'no MediaRecorder' };
      T.chunks = [];
      T.rec = mime ? new MediaRecorder(T.stream, { mimeType: mime }) : new MediaRecorder(T.stream);
      T.mime = T.rec.mimeType || mime;
      T.rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) T.chunks.push(ev.data); };
      T.rec.start(250);
      T.started_at = performance.now();
      return { ok: true, mime: T.mime };
    } catch (e) { T.err = String(e).slice(0, 140); return { ok: false, reason: T.err }; }
  };
  window.__qaAudioStop = async () => {
    try {
      const rec = T.rec;
      if (!rec) return { ok: false, reason: 'not recording' };
      const done = new Promise((res) => { rec.onstop = res; });
      if (rec.state !== 'inactive') rec.stop();
      await done;
      T.rec = null;
      const blob = new Blob(T.chunks, { type: T.mime || 'audio/webm' });
      T.bytes = blob.size;
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = ''; const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
      return { ok: buf.length > 0, bytes: buf.length, mime: T.mime, b64: btoa(bin),
        record_s: +((performance.now() - T.started_at) / 1000).toFixed(2) };
    } catch (e) { return { ok: false, reason: String(e).slice(0, 140) }; }
  };
};

/* ─────────────────────────────── page-side probes (self-contained paste set) ─────────────── */
const INIT_PROBES = () => {
  const D = () => window.__WOW_DEBUG__;
  const G = () => window.__game;
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? +v.toFixed(3) : (d === undefined ? null : d));
  function visibleAncestors(o) { for (let c = o; c; c = c.parent) if (c.visible === false) return false; return true; }

  window.__qaState = () => { try { return D().state(); } catch (e) { return { err: String(e).slice(0, 120) }; } };
  window.__qaBuild = () => ({ build: (window.__northshire && window.__northshire.build) || null,
    version: (window.__northshire && window.__northshire.version) || null });
  window.__qaBundle = () => {
    const s = Array.from(document.querySelectorAll('script[src]')).map((x) => x.getAttribute('src')).filter((x) => /assets\/index-.*\.js/.test(x || ''));
    return s[0] || null;
  };
  // cross-poll camera+player sample for the settle predicate (rule 18: yaw is the axis
  // the projector eats, so a settle test that omits it is not a settle test).
  window.__qaCamSample = () => {
    try {
      const p = G().player;
      const st = D().state();
      return { t: performance.now() / 1000, x: num(st.player.x), z: num(st.player.z), y: num(st.player.y),
        yaw: num(p.camYaw), pitch: num(p.camPitch), dist: num(p.camDist),
        cam: st.camera ? { x: num(st.camera.x), y: num(st.camera.y), z: num(st.camera.z) } : null,
        phase: st.phase, fps: num(st.fps) };
    } catch (e) { return { err: String(e).slice(0, 120) }; }
  };
  window.__qaCamPose = (yaw, pitch, dist) => {
    try {
      const p = window.__game.player;
      if (typeof yaw === 'number') p.camYaw = yaw;
      if (typeof pitch === 'number') p.camPitch = pitch;
      if (typeof dist === 'number') p.camDist = dist;
      return { ok: true, yaw: num(p.camYaw), pitch: num(p.camPitch), dist: num(p.camDist) };
    } catch (e) { return { ok: false, err: String(e).slice(0, 120) }; }
  };
  window.__qaSetPose = (x, z, fx, fz, pitch, dist) => {
    try {
      window.__WOW_DEBUG__.teleport(x, z, { face: [fx, fz] });
      const p = window.__game.player;
      p.camYaw = Math.atan2(fx - x, fz - z);
      if (typeof pitch === 'number') p.camPitch = pitch;
      if (typeof dist === 'number') p.camDist = dist;
      return { ok: true };
    } catch (e) { try { window.__WOW_DEBUG__.teleport(x, z); return { ok: 'no-opts-thrown', err: String(e).slice(0, 80) }; } catch (e2) { return { ok: false, err: String(e).slice(0, 120) }; } }
  };
  window.__qaMobNear = (kindHint) => {
    try {
      const ms = window.__WOW_DEBUG__.mobs().filter((m) => m.alive);
      if (!ms.length) return { found: false, alive: 0 };
      const mine = ms.filter((m) => !kindHint || m.kind === kindHint || String(m.name).toLowerCase().indexOf(kindHint) >= 0);
      const pool = mine.length ? mine : ms;
      pool.sort((a, b) => a.dist - b.dist);
      const m = pool[0];
      return { found: true, alive: ms.length, id: m.id, kind: m.kind, name: m.name, level: m.level, hp: m.hp, x: num(m.x), z: num(m.z), dist: num(m.dist) };
    } catch (e) { return { found: null, err: String(e).slice(0, 120) }; }
  };
  window.__qaMobById = (id) => {
    try {
      const ms = window.__WOW_DEBUG__.mobs();
      const m = ms.find((q) => q.id === id) || null;
      if (!m) return { found: false };
      const sp = window.__WOW_DEBUG__.screenPos(m.x, (window.__game.world && window.__game.world.heightAt
        ? window.__game.world.heightAt(m.x, m.z) : ((window.__WOW_DEBUG__.state().player || {}).y || 1)) + 0.35, m.z);
      return { found: true, alive: !!m.alive, x: num(m.x), z: num(m.z), hp: m.hp, screen: sp ? { x: Math.round(sp.x), y: Math.round(sp.y), inFront: !!sp.inFront } : null };
    } catch (e) { return { found: null, err: String(e).slice(0, 120) }; }
  };
  window.__qaNpc = (id) => {
    try {
      const ns = window.__WOW_DEBUG__.npcs();
      const n = ns.find((q) => q.id === id) || null;
      return n ? { found: true, id: n.id, name: n.name, x: num(n.x), z: num(n.z), dist: num(n.dist) } : { found: false, ids: ns.map((q) => q.id) };
    } catch (e) { return { found: null, err: String(e).slice(0, 120) }; }
  };
  window.__qaQuests = () => { try { return window.__WOW_DEBUG__.quests(); } catch (e) { return { err: String(e).slice(0, 120) }; } };
  window.__qaDialogue = () => {
    try {
      const el = document.getElementById('dialogue');
      if (!el) return { present: false };
      const hidden = /(^|\s)hidden(\s|$)/.test(el.className || '');
      const rows = Array.from(el.querySelectorAll('.dq, .dialogue-row, li')).map((r) => ({
        text: (r.innerText || r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        kind: r.dataset.kind || r.className }));
      const btns = Array.from(el.querySelectorAll('button')).map((b) => b.textContent.trim()).filter(Boolean);
      return { present: true, hidden, rows, buttons: btns.slice(0, 12) };
    } catch (e) { return { present: null, err: String(e).slice(0, 140) }; }
  };
  window.__qaChatTail = () => {
    try {
      const body = document.querySelector('#chat-log .chat-body') || document.querySelector('#chat-log');
      const lines = (((body && (body.innerText || body.textContent)) || '')).split('\n').map((s) => s.trim()).filter(Boolean);
      return lines.slice(-4);
    } catch (e) { return []; }
  };
  window.__qaLootWindow = () => {
    try {
      const w = document.querySelector('#loot-window');
      const visible = !!(w && !/(^|\s)hidden(\s|$)/.test(w.className || '') && w.offsetParent !== null);
      const items = w ? Array.from(w.querySelectorAll('.loot-tile, .loot-row > *, .loot-empty, li, .item'))
        .map((n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, 8) : [];
      const st = window.__WOW_DEBUG__.state();
      return { present: !!w, visible, items, tiles: w ? w.querySelectorAll('.loot-tile').length : 0,
        chat_tail: window.__qaChatTail(), bag_count: (st.bag || []).length, money: st.money };
    } catch (e) { return { err: String(e).slice(0, 140) }; }
  };
  // B38 visual tell census (records shape, fail-open): seam + #ffe08a additive octahedra.
  window.__qaLootTell = () => {
    try {
      const g = window.__game;
      const out = { seam_present: false, seam_ids: null, glimmer_count: 0, glimmers: [],
        expected: { hex: '#ffe08a', seam: 'LootSystem.loitableCorpses()' } };
      const lo = g.loot;
      out.seam_present = !!(lo && typeof lo.loitableCorpses === 'function');
      if (out.seam_present) { try { out.seam_ids = lo.loitableCorpses(); } catch (e) { out.seam_err = String(e).slice(0, 80); } }
      const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
      const hexOf = (col) => '#' + [col.r, col.g, col.b]
        .map((c) => Math.round(Math.max(0, Math.min(1, lin2srgb(c))) * 255).toString(16).padStart(2, '0')).join('');
      const V = g.camera.position.constructor;
      const camPos = new V(); g.camera.getWorldPosition(camPos);
      g.scene.traverse((o) => {
        if (!o.isMesh || !o.material || o.material.isMeshBasicMaterial !== true) return;
        if (o.material.blending !== 2 || o.material.depthWrite !== false) return;
        const hex = hexOf(o.material.color);
        if (hex !== '#ffe08a') return;
        const pw = new V(); o.getWorldPosition(pw);
        const dist = Math.hypot(pw.x - camPos.x, pw.y - camPos.y, pw.z - camPos.z);
        out.glimmers.push({ x: +pw.x.toFixed(2), z: +pw.z.toFixed(2), dist_m: +dist.toFixed(2), visible: o.visible !== false });
      });
      out.glimmer_count = out.glimmers.length;
      return out;
    } catch (e) { return { err: String(e).slice(0, 160) }; }
  };
  // The combat-numbers layer, read by ITS OWN live object (rule 21: content, not ancestry).
  // Absent layer reads present:false WITH reason — a zero-traffic read of a live counter
  // and an absent layer are different worlds and must not be conflated.
  window.__qaFloaters = () => {
    try {
      const feel = window.__feel || null;
      const domSel = '#combat-text, #floaters, #feel-layer, .floater, .combat-text, .fct';
      let domVisible = 0, domTotal = 0;
      const withDigits = (n) => /\d/.test((n.innerText || n.textContent || '').trim());
      document.querySelectorAll(domSel).forEach((n) => {
        domTotal++;
        let vis = !!(n.offsetParent !== null || (n.getClientRects && n.getClientRects().length));
        for (let p = n.parentElement; vis && p; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') { vis = false; break; }
        }
        if (vis && withDigits(n)) domVisible++;
      });
      return { layer_present: !!feel || domTotal > 0, feel_present: !!feel,
        popups: feel ? (feel.popups != null ? feel.popups : null) : null,
        crits: feel ? (feel.crits != null ? feel.crits : null) : null,
        dom_nodes: domTotal, dom_visible_with_digits: domVisible,
        reason_if_absent: (!feel && domTotal === 0) ? 'no window.__feel and no floater DOM at this sha' : null };
    } catch (e) { return { layer_present: null, err: String(e).slice(0, 120) }; }
  };
  // Landmark pack probe, ANCESTOR-EFFECTIVE (Director trap-D): PropTable hides a whole
  // instance via its ROOT .visible=false, so per-child .visible lies by omission.
  window.__qaLandmark = (family, tagReSrc) => {
    try {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const re = new RegExp(tagReSrc, 'i');
      const out = { families_seen: [], group_present: false, instances: [], ancestor_visible: 0,
        on_screen_ancestor_visible: 0, hidden_by_root: 0 };
      g.scene.traverse((o) => {
        if (o.name && /^landmark-/.test(o.name) && o.parent === g.scene) out.families_seen.push(o.name);
      });
      let fam = null;
      g.scene.traverse((o) => { if (!fam && o.name === 'landmark-' + family) fam = o; });
      if (!fam) { out.reason_absent = 'no landmark-' + family + ' group in the scene at this sha'; return out; }
      out.group_present = true;
      out.group_visible = fam.visible !== false;
      const V = g.camera.position.constructor;
      (fam.children || []).forEach((inst) => {
        const tag = String(inst.name || '(unnamed)');
        const av = visibleAncestors(inst);
        if (!av) out.hidden_by_root++;
        let screen = null;
        try {
          const pw = new V(); inst.getWorldPosition(pw);
          const sp = D.screenPos(pw.x, pw.y + 1.0, pw.z);
          if (sp && isFinite(sp.x) && isFinite(sp.y)) {
            screen = { x: Math.round(sp.x), y: Math.round(sp.y), in_front: !!sp.inFront,
              in_bounds: !!sp.inFront && sp.x > 0 && sp.x < 1280 && sp.y > 0 && sp.y < 720 };
          }
        } catch (e) { /* no seam */ }
        const row = { tag: tag.slice(0, 60), ancestor_visible: av, screen };
        if (re.test(tag)) {
          out.instances.push(row);
          if (av) { out.ancestor_visible++; if (screen && screen.in_bounds) out.on_screen_ancestor_visible++; }
        }
      });
      return out;
    } catch (e) { return { err: String(e).slice(0, 160) }; }
  };
  // live material/light palette (records water-beat shape).
  window.__qaPalette = () => {
    const hex = (c) => (c && c.getHex ? '#' + c.getHex().toString(16).padStart(6, '0') : null);
    const out = { meshes: {}, lights: {}, fog: null };
    try {
      const g = window.__game;
      const want = ['riverWater', 'waterfall', 'river', 'terrain', 'grass'];
      g.scene.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.color) return;
        const nm = o.name || (o.parent && o.parent.name) || '';
        for (const k of want) if (nm.toLowerCase().includes(k.toLowerCase())) {
          out.meshes[k] = out.meshes[k] || { count: 0, colors: [] };
          out.meshes[k].count++;
          const h = hex(o.material.color); if (h && out.meshes[k].colors.indexOf(h) < 0) out.meshes[k].colors.push(h);
          if (o.material.opacity !== undefined) out.meshes[k].opacity = o.material.opacity;
        }
      });
      g.scene.traverse((o) => {
        if (!o.isLight) return;
        const key = o.type.replace(/Light$/, '').toLowerCase();
        out.lights[key] = { color: hex(o.color), intensity: num(o.intensity), count: (out.lights[key] && out.lights[key].count || 0) + 1 };
      });
      if (g.scene.fog) out.fog = { color: hex(g.scene.fog.color), density: num(g.scene.fog.density) };
    } catch (e) { out.err = String(e).slice(0, 140); }
    return out;
  };
  window.__qaTier = () => { try { const q = window.__game.quality; return { tier: q.tier, fps: num(q.fps), grass: !!q.grass, lowFx: !!q.lowFx }; } catch (e) { return { err: String(e).slice(0, 100) }; } };
  window.__qaAudio = () => {
    try {
      const g = G(), D = window.__WOW_DEBUG__;
      const st = (D && typeof D.audio === 'function') ? (D.audio() || null) : null;
      return { present: !!(g.audio || st), debug_state: st,
        ambient: g.audio && g.audio.ambient ? (typeof g.audio.ambient.report === 'function' ? g.audio.ambient.report() : { present: true }) : null };
    } catch (e) { return { present: null, err: String(e).slice(0, 120) }; }
  };
};

/* ───────────────────────────────── driver glue ───────────────────────────────── */
function makeDriver(page) {
  const call = (name, ...args) => page.evaluate(([n, a]) => {
    const f = window[n];
    if (typeof f !== 'function') return { __nohelper: n };
    try { return f.apply(window, a); } catch (e) { return { err: String(e).slice(0, 140) }; }
  }, [name, args]).catch((e) => ({ err: String(e).slice(0, 100) }));
  const d = {};
  d.state = () => call('__qaState');
  d.build = () => call('__qaBuild');
  d.bundle = () => call('__qaBundle');
  d.camSample = () => call('__qaCamSample');
  d.cam = (yaw, pitch, dist) => call('__qaCamPose', yaw === undefined ? null : yaw, pitch === undefined ? null : pitch, dist === undefined ? null : dist);
  d.pose = (x, z, fx, fz, pitch, dist) => call('__qaSetPose', x, z, fx, fz, pitch === undefined ? null : pitch, dist === undefined ? null : dist);
  d.mobNear = (hint) => call('__qaMobNear', hint || null);
  d.mobById = (id) => call('__qaMobById', id);
  d.npc = (id) => call('__qaNpc', id);
  d.quests = () => call('__qaQuests');
  d.dialogue = () => call('__qaDialogue');
  d.chatTail = () => call('__qaChatTail');
  d.loot = () => call('__qaLootWindow');
  d.lootTell = () => call('__qaLootTell');
  d.floaters = () => call('__qaFloaters');
  d.landmark = (fam, re) => call('__qaLandmark', fam, re);
  d.palette = () => call('__qaPalette');
  d.tier = () => call('__qaTier');
  d.audio = () => call('__qaAudio');
  d.audioStatus = () => call('__qaAudioStatus');
  d.audioRms = () => call('__qaAudioRms');
  d.audioStart = () => call('__qaAudioStart');
  d.audioStop = () => call('__qaAudioStop');
  d.screenPos = (x, y, z) => page.evaluate((a) => { try { return window.__WOW_DEBUG__.screenPos(a[0], a[1], a[2]); } catch (e) { return null; } }, [x, y, z]).catch(() => null);
  d.npcScreen = (id) => page.evaluate((i) => { try { return window.__WOW_DEBUG__.npcScreenPos(i); } catch (e) { return null; } }, id).catch(() => null);
  d.aim = (x, z) => page.evaluate((a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no seam */ } }, [x, z]).catch(() => {});
  d.gm = (fn, ...args) => page.evaluate(([f, a]) => { try { return { value: window.__WOW_DEBUG__.gm[f](...a) }; } catch (e) { return { err: String(e).slice(0, 100) }; } }, [fn, args]).catch((e) => ({ err: String(e).slice(0, 90) }));
  return d;
}

function makeAdvance(page) {
  const advance = async function advance(frames, wallCapMs) {
    const t0 = Date.now();
    const before = await page.evaluate(() => window.__qaFrames || 0).catch(() => 0);
    const target = before + frames;
    const cap = wallCapMs || Math.max(4000, frames * 900);
    try {
      await page.waitForFunction((n) => (window.__qaFrames || 0) >= n, target, { timeout: cap, polling: 80 });
      return { ok: true, frames, wall_ms: Date.now() - t0 };
    } catch (e) {
      const after = await page.evaluate(() => window.__qaFrames || 0).catch(() => null);
      advance.stalls.push({ frames_wanted: frames, frames_got: after === null ? null : after - before, wall_ms: Date.now() - t0 });
      return { ok: false, stalled: true, wall_ms: Date.now() - t0 };
    }
  };
  advance.stalls = [];
  return advance;
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(WARMUP);
  const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
  let phase = await phaseOf(), gate = null;
  for (let i = 0; i < 5 && phase !== 'play'; i++) {
    try { await page.locator('.boot-go').first().click({ timeout: 6000 }); gate = `.boot-go #${i + 1}`; }
    catch (e) { await page.mouse.click(640, 360); gate = `centre #${i + 1}`; }
    await page.waitForTimeout(900);
    phase = await phaseOf();
  }
  let ready = true;
  try {
    await page.waitForFunction(() => { const dd = window.__WOW_DEBUG__; return !!(dd && dd.state && dd.state().phase === 'play'); },
      null, { timeout: READY_MS, polling: 400 });
  } catch (e) { ready = false; }
  await page.waitForTimeout(1500);
  return { phase, gate, ready };
}

/** Rule-18 settle: camYaw AND camPitch AND XZ across consecutive polls. A cap hit is
 *  NOT reported as settled — it stamps within_turn so the reader knows which camera
 *  state the measurement rode. */
async function settle(page, capMs) {
  const cap = capMs || 18000;
  const t0 = Date.now();
  let prev = null, stable = 0, polls = 0;
  const wrap = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  while (Date.now() - t0 < cap) {
    const s = await page.evaluate(() => window.__qaCamSample()).catch(() => null);
    polls++;
    if (s && !s.err && prev && typeof s.yaw === 'number') {
      const dy = Math.abs(wrap(s.yaw, prev.yaw)), dp = Math.abs((s.pitch || 0) - (prev.pitch || 0));
      const dx = Math.hypot((s.x || 0) - (prev.x || 0), (s.z || 0) - (prev.z || 0));
      if (dy < 0.004 && dp < 0.004 && dx < 0.08) stable++; else stable = 0;
      if (stable >= 3) return { settled: true, method: 'camYaw+camPitch+XZ across consecutive polls', polls, wall_s: +((Date.now() - t0) / 1000).toFixed(1), within_turn: false };
    }
    prev = s;
    await page.waitForTimeout(230);
  }
  return { settled: false, method: 'cap hit — measurement is WITHIN-TURN (rule 18 stamp)', polls, wall_s: +((Date.now() - t0) / 1000).toFixed(1), within_turn: true };
}

/* screencast (records shape) */
class Rec {
  constructor(session, dir) {
    this.session = session; this.dir = dir; this.n = 0; this.files = [];
    this.pts = []; this.walls = []; this.t0 = Date.now(); this.stopped = 0; this.dropped = 0; this.onError = [];
  }
  offset() { return (Date.now() - this.t0) / 1000; }
}
async function startRec(page, context, tag) {
  const dir = path.join(FRAME_ROOT, tag);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const session = await context.newCDPSession(page);
  const rec = new Rec(session, dir);
  session.on('Page.screencastFrame', (ev) => {
    try { session.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {}); } catch (e) { /* dead */ }
    if (rec.stopped || rec.n >= MAX_FRAMES) { rec.dropped++; return; }
    const n = ++rec.n;
    const file = path.join(dir, `frame_${String(n).padStart(4, '0')}.jpg`);
    try {
      fs.writeFileSync(file, Buffer.from(ev.data, 'base64'));
      rec.files.push(file);
      rec.pts.push(ev.metadata && typeof ev.metadata.timestamp === 'number' ? ev.metadata.timestamp : null);
      rec.walls.push(Date.now() / 1000);
    } catch (e) { rec.onError.push(String(e).slice(0, 120)); }
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: EVERY });
  return rec;
}
async function stopRec(rec) {
  rec.stopped = 1;
  try { await rec.session.send('Page.stopScreencast'); } catch (e) { /* gone */ }
  rec.wall_s = (Date.now() - rec.t0) / 1000;
  try { await rec.session.detach(); } catch (e) { /* best effort */ }
  return rec;
}
function captureFps(rec) {
  const n = rec.files.length, pts = rec.pts.filter((p) => typeof p === 'number'), wl = rec.walls;
  let raw = null, basis = null;
  if (pts.length > 1 && pts[pts.length - 1] - pts[0] > 0.5) { raw = (pts.length - 1) / (pts[pts.length - 1] - pts[0]); basis = 'cdp_frame_timestamps'; }
  else if (wl.length > 1 && wl[wl.length - 1] - wl[0] > 0.5) { raw = (wl.length - 1) / (wl[wl.length - 1] - wl[0]); basis = 'host_arrival_clock'; }
  else if (rec.wall_s) { raw = n / rec.wall_s; basis = 'wall_budget'; }
  const fps = raw == null ? null : Math.round(Math.max(1, Math.min(30, raw)) * 10) / 10;
  const capture_s = pts.length > 1 ? pts[pts.length - 1] - pts[0] : (wl.length > 1 ? wl[wl.length - 1] - wl[0] : rec.wall_s || 0);
  return { frames: n, fps_capture: fps, fps_capture_raw: raw === null ? null : Math.round(raw * 100) / 100, fps_basis: basis, capture_s: Math.round(capture_s * 10) / 10 };
}
function hasFaststart(file) {
  try {
    const trace = sh(`ffprobe -v trace ${JSON.stringify(file)} 2>&1 | grep -m1 -oE "type:'(moov|mdat)'"`);
    if (/moov/.test(trace)) return true;
    if (/mdat/.test(trace)) return false;
    return null;
  } catch (e) { return null; }
}
function audioLevelOf(file) {
  try {
    const txt = sh(`ffmpeg -hide_banner -nostats -i ${JSON.stringify(file)} -map 0:a -af volumedetect -f null - 2>&1`);
    const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(txt);
    const max = /max_volume:\s*(-?[\d.]+) dB/.exec(txt);
    return { ok: !!(mean || max), mean_db: mean ? +mean[1] : null, max_db: max ? +max[1] : null, silent_carrier: max ? (+max[1] <= -60) : null };
  } catch (e) { return { ok: false, error: String(e).slice(0, 120) }; }
}

/* ═══════════════════════════════ THE SHARED SCRIPT (both arms) ═══════════════════════════
   Poses are HARD CODED here — the file is byte-identical across arms, so identical
   poses/timings are structural, not a promise. Wall budgets bound the take into the
   60–90 s bar; every wait is counted-rAF with a wall cap. */
const POSE = {
  start:      { x: -12, z: 52,  fx: 0,     fz: 28,    pitch: 0.25, dist: 8.0 },   // spawn, facing the gate
  vineyard:   { x: 92,  z: 50,  fx: 100.5, fz: 45.5,  pitch: 0.22, dist: 8.0 },   // apron facing press/barrels rows
  mine_start: { x: 8,   z: -86, fx: 8,     fz: -95,   pitch: 0.24, dist: 8.0 },   // Echo Ridge apron (records mine pose)
  abbey:      { x: 0,   z: 22,  fx: 0,     fz: -2,    pitch: 0.18, dist: 8.0 },   // the canonical plaza showcase view
};
const MINE_WP = [[8, -93], [8, -96.6], [8, -100.5]];
const PORTAL_Z = -92;   // records mine beat's crossing datum
const CRATE_RE = 'crate|barrel|harvest|press';

async function runVideo(ctx) {
  const { page, d, advance, rec } = ctx;
  const steps = [];
  const notes = {};
  const step = async (name, budgetS, fn) => {
    const t0 = Date.now();
    const off0 = rec.offset();
    let r;
    try { r = await fn(); } catch (e) { r = { ok: false, error: String((e && e.stack) || e).slice(0, 300) }; }
    steps.push({ step: name, ok: !!r.ok, off_s: +off0.toFixed(2), wall_s: +((Date.now() - t0) / 1000).toFixed(1),
      budget_s: budgetS, notes: r });
    return r;
  };
  const clickAt = async (sp) => {
    if (!sp || !sp.inFront) return false;
    const x = Math.max(2, Math.min(W - 2, Math.round(sp.x))), y = Math.max(2, Math.min(H - 2, Math.round(sp.y)));
    await page.mouse.click(x, y);
    return true;
  };

  // 1. start_pose — spawn, gate in frame.
  await step('start_pose', 4, async () => {
    await d.pose(POSE.start.x, POSE.start.z, POSE.start.fx, POSE.start.fz, POSE.start.pitch, POSE.start.dist);
    await advance(4, 12000);
    const s = await settle(page, 12000);
    await advance(3, 12000);
    const cs = await d.camSample();
    const held = !!(cs && !cs.err && Math.hypot(cs.x - POSE.start.x, cs.z - POSE.start.z) < 2.0);
    return { ok: held && !!s.settled, settle: s, readback: cs };
  });

  // 2. quest_accept — REAL click path: Willem → row → Accept (records quest-beat shape).
  const q = await step('quest_accept', 12, async () => {
    const w = await d.npc('willem');
    if (!w || !w.found) return { ok: false, reason: 'no willem in npcs()', w };
    await d.pose(w.x + 2.6, w.z + 2.6, w.x, w.z, 0.2, 6.0);
    await advance(4, 12000);
    const sp = await d.npcScreen('willem');
    const clicked = await clickAt(sp);
    await advance(5, 12000);
    let dlg = await d.dialogue();
    let via = 'page.mouse.click on the NPC';
    if (!dlg || dlg.hidden || !dlg.rows || !dlg.rows.length) {
      await d.gm('interactNpc', 'willem');
      await advance(5, 12000);
      dlg = await d.dialogue();
      via = 'gm.interactNpc fallback (same public method the E key calls)';
    }
    const rows = (dlg && dlg.rows) || [];
    // Director trap msg_c6f8e935d869: quest rows materialize inside the row-click handler;
    // the row must be clicked FIRST and the ok-flag must NAME the row whose state it measured.
    const idx = rows.findIndex((r2) => /threat within/i.test(r2.text));
    const rowClickedText = idx >= 0 ? rows[idx].text : null;
    if (idx >= 0) {
      await page.locator('#dialogue .dq').nth(idx).click({ timeout: 6000 }).catch(async () => {
        await page.evaluate((j) => { const r3 = document.querySelectorAll('#dialogue .dq')[j]; if (r3) r3.click(); }, idx).catch(() => {});
      });
      await advance(3, 8000);
    } else {
      // one more read — rows can land a frame after the window
      const dlg2 = await d.dialogue();
      const rows2 = (dlg2 && dlg2.rows) || rows;
      const idx2 = rows2.findIndex((r2) => /threat within/i.test(r2.text));
      if (idx2 >= 0) {
        await page.locator('#dialogue .dq').nth(idx2).click({ timeout: 6000 }).catch(async () => {
          await page.evaluate((j) => { const r3 = document.querySelectorAll('#dialogue .dq')[j]; if (r3) r3.click(); }, idx2).catch(() => {});
        });
        await advance(3, 8000);
      }
    }
    const accBtn = await page.$('#dialogue .stone-btn.accept');
    if (accBtn) { await accBtn.click({ timeout: 6000 }).catch(async () => { await page.evaluate(() => { const b = document.querySelector('#dialogue .stone-btn.accept'); if (b) b.click(); }).catch(() => {}); }); }
    else await d.gm('accept', 'a_threat_within');
    await advance(5, 12000);
    const qs = await d.quests();
    const active = !!(qs || []).some((x2) => x2.internal === 'a_threat_within' && /active|completable/.test(x2.status));
    return { ok: active, clicked_on_npc: clicked, via, dialogue_rows: rows.length,
      row_found: idx >= 0, row_clicked: rowClickedText,
      row_note: idx >= 0 ? 'quest row clicked BEFORE any button was read (Director trap msg_c6f8e935d869 provenance)'
        : 'no row matched /threat within/i in either read; accept fell back to the labelled seam — premise state recorded, not a game verdict',
      quest_rows: (qs || []).map((x2) => `${x2.internal}:${x2.status}`) };
  });
  notes.quest_accept = q;

  // 3. camp_kill — ONE real-combat kill near the camp, floaters sampled during the fight.
  const kill = { corpse_confirmed: false, target_id: null };
  // In-page helper: EVERY kobold-family mob as a live field, alive flag included.
  // WHY (measured on the before-arm host smoke, 2026-12-06): Tab targets the game's
  // nearest mob, which is not necessarily the one the mobs()-nearest probe named —
  // one fixed targetId then watched hp 20→20 (un-attacked) while damageDealt hit 58 on
  // the mob actually in combat. The loop must see ALL candidates to read the truth.
  await page.evaluate(() => {
    window.__qaMobField = (hint) => {
      try {
        const ms = window.__WOW_DEBUG__.mobs();
        const pool = ms.filter((m) => !hint || m.kind === hint || String(m.name).toLowerCase().indexOf(hint) >= 0);
        return { n: pool.length, alive: pool.filter((m) => m.alive).length,
          ids: pool.map((m) => ({ id: m.id, alive: !!m.alive, hp: m.hp, x: Math.round(m.x * 10) / 10, z: Math.round(m.z * 10) / 10 })) };
      } catch (e) { return { n: null, err: String(e).slice(0, 120) }; }
    };
  });
  await step('camp_kill', 42, async () => {
    const mob = await d.mobNear('kobold');
    if (!mob || !mob.found) return { ok: false, reason: 'no living kobold readable from mobs()', mob };
    await d.pose(mob.x + 5, mob.z + 5, mob.x, mob.z, 0.2, 7.0);
    await advance(5, 12000);
    await page.keyboard.press('Tab');
    await advance(3, 8000);
    const st0 = await d.state();
    const dmg0 = st0 && st0.stats ? st0.stats.damageDealt : null;
    // the game's OWN target (no .id on the runtime target — resolve it by matching the
    // live field against mobs()); fall back to the probe mob, but NEVER fight blind:
    // the loop below re-resolves against the whole field every iteration.
    let targetId = mob.id;
    const k0 = Date.now();
    const KILL_BUDGET_S = parseFloat(process.env.FC_KILL_BUDGET || '38') || 38;
    let dead = false, lowW = false, floaterSamples = [], lastF = 0, maxStepJump = 0, prevTrace = null;
    let paintedEver = false, deadId = null, tabPresses = 1;
    const fieldTrail = [];
    const releaseW = async () => { if (lowW) { page.keyboard.up('KeyW'); lowW = false; } };
    while ((Date.now() - k0) / 1000 < KILL_BUDGET_S) {
      const field = await page.evaluate((h) => window.__qaMobField(h), 'kobold').catch(() => null);
      const st = await d.state();
      const cs = await d.camSample();
      if (cs && !cs.err && prevTrace) maxStepJump = Math.max(maxStepJump, Math.abs(cs.y - prevTrace.y));
      if (cs && !cs.err) prevTrace = cs;
      if (field && field.ids) {
        fieldTrail.push({ off: +rec.offset().toFixed(1), alive: field.alive, tgt: st && st.target ? `${st.target.id}@${st.target.hp}` : null, ids: field.ids.map((q) => `${q.id}:${q.alive ? 'A' : 'D'}:${q.hp}`).join(',') });
        // a fresh kobold corpse in the field, with real damage on the meters, is a
        // CONFIRMED kill (rule 15: alive===false from the game's own read).
        const gone = field.ids.filter((q) => !q.alive);
        if (gone.length && dmg0 != null && st.stats && st.stats.damageDealt > dmg0) {
          deadId = gone[0].id; dead = true; break;
        }
      }
      // FIGHT THE GAME'S OWN TARGET (measured fact, Runtime.ts:229/627: the DEBUG snapshot
      // carries target:{id,name,kind,hp,maxHp,x,z} — it is THE authority, not my nearest
      // opinion). rev 73862170de5f chased field.ids[0] (raw mobs() order) while the game's
      // Tab-target sat elsewhere: damage 0→0 in 38 s on the host smoke. This attacks what
      // the game REPORTS as targeted; re-Tab (counted) when nothing is targeted.
      const tgt = st && st.target && typeof st.target.x === 'number' && st.target.hp > 0 ? st.target : null;
      const tgtIsKobold = tgt && (/kobold/i.test(String(tgt.kind || '')) || /kobold/i.test(String(tgt.name || '')));
      if (tgt && tgtIsKobold) {
        targetId = tgt.id;
        const dd = Math.hypot(st.player.x - tgt.x, st.player.z - tgt.z);
        if (dd > 3.2) await d.aim(tgt.x, tgt.z);
        if (dd > 5.5 && !lowW) { page.keyboard.down('KeyW'); lowW = true; }
        else if (dd <= 2.6 && lowW) await releaseW();
        if (dd > 4.2 && dd <= 17) await page.keyboard.press('Digit1').catch(() => {});
        if (Date.now() - lastF > 900) { lastF = Date.now(); const f = await d.floaters();
          if ((f.feel_present && typeof f.popups === 'number' && f.popups > 0) || f.dom_visible_with_digits > 0) paintedEver = true;
          floaterSamples.push({ off: +rec.offset().toFixed(1), f }); }
      } else if (tgt && !tgtIsKobold && field && field.alive > 0 && tabPresses < 8) {
        // Tab cycled onto a non-kobold (a wolf wandered in): cycle ON with the game's own
        // targeting key until the target is the scripted enemy — still REAL keypresses.
        await page.keyboard.press('Tab'); tabPresses++;
        await advance(2, 6000);
      } else if ((!tgt || (tgt && !tgtIsKobold)) && field && field.alive > 0) {
        await page.keyboard.press('Tab'); tabPresses++;
        await advance(2, 6000);
        if (Date.now() - lastF > 900) { lastF = Date.now(); const f = await d.floaters(); floaterSamples.push({ off: +rec.offset().toFixed(1), f }); }
      } else {
        if (Date.now() - lastF > 900) { lastF = Date.now(); const f = await d.floaters(); floaterSamples.push({ off: +rec.offset().toFixed(1), f }); }
      }
      await advance(3, 5000);
    }
    await releaseW();
    const post = await d.state();
    const dmg1 = post && post.stats ? post.stats.damageDealt : null;
    // final confirmation, independently re-read (never trust the in-loop break alone)
    const finalField = await page.evaluate((h) => window.__qaMobField(h), 'kobold').catch(() => null);
    const confirmed = deadId && finalField && finalField.ids ? finalField.ids.find((q) => q.id === deadId && !q.alive) : null;
    kill.corpse_confirmed = !!confirmed;
    kill.target_id = confirmed ? confirmed.id : null;
    const realDamage = !!(dmg0 != null && dmg1 != null && dmg1 > dmg0);
    const fEnd = await d.floaters();
    const painted = paintedEver
      || (fEnd.feel_present && typeof fEnd.popups === 'number' && fEnd.popups > 0)
      || fEnd.dom_visible_with_digits > 0;
    notes.floaters = {
      layer_present: fEnd.layer_present, end_state: fEnd, painted_during_fight: paintedEver,
      samples_during_fight: floaterSamples.slice(-8),
      real_damage_applied: realDamage,
      visible_on_camera: !!painted,
      ok: !!painted,
      reason_if_red: painted ? null : (fEnd.reason_if_absent || 'layer present but painted nothing during the fight'),
    };
    return {
      ok: kill.corpse_confirmed, target_id: kill.target_id, real_damage_applied: realDamage,
      damage_start: dmg0, damage_end: dmg1, kills_stat: post && post.stats ? post.stats.kills : null,
      tab_presses: tabPresses, kill_budget_s: KILL_BUDGET_S,
      wall_s: +((Date.now() - k0) / 1000).toFixed(1), field_trail_tail: fieldTrail.slice(-14),
      final_field: finalField, max_step_y_jump_m: +maxStepJump.toFixed(2),
    };
  });

  // 4. loot_click — ONE bounds-checked real click on the CONFIRMED corpse (rule 15 gate).
  await step('loot_click', 7, async () => {
    if (!kill.corpse_confirmed) {
      return { ok: false, verdict_blocker: 'NO CORPSE (harness): real input produced no corpse, the click was NOT attempted — INCONCLUSIVE (harness), never NOT FIXED', attempts: 0 };
    }
    const tellFresh = await d.lootTell();
    const c = await d.mobById(kill.target_id);
    const sp = c && c.screen ? { x: c.screen.x, y: c.screen.y, inFront: c.screen.inFront } : null;
    const inBounds = !!(sp && sp.inFront && sp.x > 0 && sp.x < W && sp.y > 0 && sp.y < H);
    if (!inBounds) return { ok: false, reason: 'corpse projects out of frame (harness pose problem, not a loot verdict)', in_bounds: false };
    await d.aim(c.x, c.z);
    await advance(2, 8000);
    const sp2 = (await d.mobById(kill.target_id)).screen || sp;
    await page.mouse.click(Math.round(Math.max(2, Math.min(W - 2, sp2.x))), Math.round(Math.max(2, Math.min(H - 2, sp2.y))));
    await advance(5, 12000);
    const win = await d.loot();
    const opened = !!(win && win.visible);
    return {
      ok: opened, in_bounds: true, window_opened_first_click: opened,
      tiles: win ? win.tiles : null, window: win, chat_tail: (win && win.chat_tail) || [],
      loot_tell_fresh_corpse: { seam_present: tellFresh.seam_present, seam_ids: tellFresh.seam_ids, glimmer_count: tellFresh.glimmer_count },
      b38_reading: opened ? 'window opened on FIRST click at this sha' : 'first click did NOT open a window (chat above distinguishes "Empty." from a silent drop)',
    };
  });

  // 5. vineyard_crates — ancestor-effective landmark visibility at the apron.
  await step('vineyard_crates', 6, async () => {
    await d.pose(POSE.vineyard.x, POSE.vineyard.z, POSE.vineyard.fx, POSE.vineyard.fz, POSE.vineyard.pitch, POSE.vineyard.dist);
    await advance(5, 14000);
    const s = await settle(page, 10000);
    const lm = await d.landmark('vineyards', CRATE_RE);
    await advance(3, 10000);
    return { ok: !!(lm && lm.group_present && lm.on_screen_ancestor_visible >= 1 && s.settled), settle: s, landmark: lm };
  });

  // 6. mine_walkin — real held-W walk across the portal + the in-room camera predicate.
  await step('mine_walkin', 15, async () => {
    await d.pose(POSE.mine_start.x, POSE.mine_start.z, POSE.mine_start.fx, POSE.mine_start.fz, POSE.mine_start.pitch, POSE.mine_start.dist);
    await advance(5, 14000);
    const samples = [];
    const t0 = Date.now();
    let entered = false, crossingOff = null, maxJump = 0, prev = null;
    for (let i = 0; i < MINE_WP.length && (Date.now() - t0) / 1000 < 13; i++) {
      const [wx, wz] = MINE_WP[i];
      const tw = Date.now();
      page.keyboard.down('KeyW');
      while ((Date.now() - tw) / 1000 < 4.6) {
        const cs = await d.camSample();
        if (cs && !cs.err) {
          if (prev) maxJump = Math.max(maxJump, Math.abs(cs.y - prev.y));
          prev = cs;
          samples.push({ off: +rec.offset().toFixed(1), x: cs.x, y: cs.y, z: cs.z, cam: cs.cam });
          if (!entered && cs.z < PORTAL_Z) { entered = true; crossingOff = +rec.offset().toFixed(2); }
          if (Math.hypot(cs.x - wx, cs.z - wz) < 1.6) break;
        }
        await d.aim(wx, wz);
        await advance(2, 4200);
      }
      page.keyboard.up('KeyW');
      await advance(1, 3000);
    }
    await d.aim(8, -105);
    await advance(4, 10000);
    const s = await settle(page, 8000);
    const cs2 = await d.camSample();
    const cam = cs2 && cs2.cam ? cs2.cam : null;
    const p = cs2 && !cs2.err ? { x: cs2.x, y: cs2.y, z: cs2.z } : null;
    const lag = cam && p ? +Math.hypot(cam.x - p.x, cam.y - p.y, cam.z - p.z).toFixed(2) : null;
    const camInRoom = !!(cam && cam.z < PORTAL_Z - 1);
    const postCross = entered ? samples.filter((sm) => sm.off >= (crossingOff || 0)) : [];
    const camInRoomSamples = postCross.filter((sm) => sm.cam && sm.cam.z < PORTAL_Z).length;
    return {
      ok: !!(entered && camInRoom && lag != null && lag < 6.5),
      crossed: entered, crossing_offset_s: crossingOff, settle: s,
      final_player: p, final_camera: cam, behind_lag_m: lag,
      predicate: 'camera z must pass the mouth (portal z<-92) after a REAL keyboard crossing and the lag must stay under 6.5 m — the fix lane\'s "not a buried window" defect is the camera parked outside with the frame full of porch timber',
      post_cross_samples: postCross.length, in_room_samples: camInRoomSamples,
      in_room_ratio: postCross.length ? +((camInRoomSamples / postCross.length).toFixed(2)) : null,
      max_step_y_jump_m: +maxJump.toFixed(2), walk_s: +((Date.now() - t0) / 1000).toFixed(1),
    };
  });

  // 7. abbey_exterior — canonical plaza pose held + the ABBEY FACADE projects in front.
  // (First revision projected the gate board at z=28.4 — the follow camera at this pose
  //  sits at z~27 looking NORTH, i.e. the gate is BEHIND the lens: an instrument bug that
  //  reds both arms. The facade (nave south face ~z=13) is what the pose actually frames.)
  await step('abbey_exterior', 6, async () => {
    await d.pose(POSE.abbey.x, POSE.abbey.z, POSE.abbey.fx, POSE.abbey.fz, POSE.abbey.pitch, POSE.abbey.dist);
    await advance(5, 14000);
    const s = await settle(page, 10000);
    const cs = await d.camSample();
    const held = !!(cs && !cs.err && Math.hypot(cs.x - POSE.abbey.x, cs.z - POSE.abbey.z) < 1.0);
    const gy = await page.evaluate(() => { try { return window.__game.world.heightAt(0, 13); } catch (e) { return null; } }).catch(() => null);
    const facade = await d.screenPos(0, (typeof gy === 'number' ? gy : 0.6) + 2.5, 13.5);
    const facadeIn = !!(facade && facade.inFront && facade.x > 0 && facade.x < 1280 && facade.y > 0 && facade.y < 720);
    return { ok: held && facadeIn, settle: s, readback: cs, facade_projection: facade,
      predicate: 'abbey nave facade point (0, ground+2.5, 13.5) must project in front and in frame at the canonical plaza pose' };
  });

  // 8. night_pose — posed night; crickets fired/not-fired is NOTED, never fails.
  await step('night_pose', 8, async () => {
    const setR = await d.gm('setTimeOfDay', 22.5);
    await advance(6, 16000);
    const s = await settle(page, 8000);
    const st = await d.state();
    const aud = await d.audio();
    const rms = await d.audioRms();
    const cs = await d.camSample();
    const held = !!(cs && !cs.err && Math.hypot(cs.x - POSE.abbey.x, cs.z - POSE.abbey.z) < 1.0);
    const nightState = st && typeof st.timeOfDay === 'number' ? st.timeOfDay : null;
    const crickets = {
      fired: (rms && typeof rms.rms === 'number' && rms.rms > 0.0005) ? true : (rms && rms.rms === 0 ? false : null),
      basis: 'tapped master-bus rms at the night pose (crickets belong to the ambient phase; rms>0 means SOMETHING is on the bus after the pose)',
      rms, audio_state: aud,
    };
    return {
      ok: held,   // per the Director order: the pose must hold; crickets are noted, not gated
      seam_call: setR, time_of_day_readback: nightState, crickets, settle: s,
      note: 'crickets fired/not-fired is a NOTE per the round-closing order — a silent night on this sha is a dated audio fact, not a leg failure',
    };
  });

  return { steps, notes };
}

/* ── encode (records contract: count frames BEFORE ffmpeg; crf bump only to fit) ── */
function encodeTake(rec, fps, capEnd, audioFile, aoff) {
  let framesCaptured = 0;
  try { framesCaptured = fs.readdirSync(rec.dir).filter((f) => /^frame_\d+\.jpg$/.test(f)).length; } catch (e) { framesCaptured = 0; }
  if (framesCaptured === 0) return { ok: false, frames_captured: 0, encode_error: 'screencast produced no frames' };
  const out = path.join(OUT, `${ARM}.mp4`);
  const seq = path.join(rec.dir, 'frame_%04d.jpg');
  const dur = Math.min(CAP_S, Math.max(MIN_S, capEnd));
  const tried = [];
  for (const crf of [CRF, CRF + 2, CRF + 4, CRF + 6, CRF + 8]) {
    const audioIn = audioFile ? ` -itsoffset ${aoff.toFixed(3)} -i ${JSON.stringify(audioFile)}` : '';
    const maps = audioFile ? '-map 0:v -map 1:a ' : '-an ';
    const acodec = audioFile ? '-c:a aac -b:a 96k -shortest ' : '';
    const cmd = `ffmpeg -hide_banner -loglevel error -y -framerate ${fps} -i ${JSON.stringify(seq)}${audioIn} `
      + `-ss 0 -t ${dur.toFixed(2)} ${maps}-c:v libx264 -preset veryfast -crf ${crf} `
      + `-pix_fmt yuv420p ${acodec}-movflags +faststart ${JSON.stringify(out)}`;
    try {
      execSync(cmd, { stdio: ['ignore', 'ignore', 'pipe'] });
      const bytes = fs.existsSync(out) ? fs.statSync(out).size : 0;
      tried.push({ crf, bytes });
      if (bytes > 0 && bytes < MAX_MB * 1024 * 1024) {
        return { ok: true, video_path: out, video_bytes: bytes, crf, fps, frames_captured: framesCaptured,
          target_duration_s: +dur.toFixed(2), audio_track: audioFile ? path.basename(audioFile) : null,
          audio_offset_applied_s: audioFile ? aoff : null, attempts: tried };
      }
      try { fs.rmSync(out); } catch (e) { /* clear */ }
    } catch (e) {
      const errText = (e && e.stderr) ? String(e.stderr).split('\n').filter(Boolean).slice(-3).join(' | ') : String(e);
      tried.push({ crf, error: errText.slice(0, 300) });
    }
  }
  return { ok: false, encode_error: 'no crf produced an mp4 under the size cap', frames_captured: framesCaptured, attempts: tried };
}

/* ══════════════════════════════ RUNNER ══════════════════════════════ */
(async () => {
  const t0 = Date.now();
  if (!EXPECT_SHA) { console.log(JSON.stringify({ scenario: 'final_capture', ok: false, error: 'FC_EXPECT_SHA unset — the identity gate is mandatory' })); process.exit(2); }
  const missing = ['ffmpeg', 'ffprobe'].filter((b) => !hasBin(b));
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: PROTOCOL_ARGS.concat(CAPTURE_EXTRA_ARGS),
  });
  const summary = {
    scenario: 'final_capture', arm: ARM, role: ARM === 'before' ? 'BEFORE — round-3 kickoff build' : 'AFTER — main tip at capture start',
    filmed_sha: FILMED_SHA, expected_build_sha: EXPECT_SHA, tip_at_capture_start: TIP_AT_CAPTURE,
    driver_rev: DRIVER_REV, protocol: PROTOCOL, url: URL_, crf: CRF, max_mb: MAX_MB,
    viewport: `${W}x${H}`, ffmpeg: !missing.length, missing_bins: missing,
    phases: {}, ok: false,
  };
  const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  flush();
  const errors = [];

  // ── VIDEO LEG ──
  if (RUN_VIDEO) {
    const context = await browser.newContext({ viewport: { width: W, height: H } });
    await context.addInitScript(INIT_COUNTERS);
    await context.addInitScript(INIT_AUDIO_TAP);
    await context.addInitScript(INIT_PROBES);
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(String(m.text()).slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).split('\n').slice(0, 2).join(' | ')));
    const urlUsed = URL_ + (URL_.includes('?') ? '&' : '?') + 'nosave=1' + SUFFIX;
    const bootR = await boot(page, urlUsed);
    const ident = await page.evaluate(() => window.__qaBuild()).catch(() => null);
    const bundle = await page.evaluate(() => window.__qaBundle()).catch(() => null);
    const identity = {
      page_build: ident && ident.build, expected: EXPECT_SHA,
      served_bundle: bundle,
      match: !!(ident && ident.build === EXPECT_SHA && bundle && /assets\/index-.*\.js/.test(bundle)),
      why: (!ident || !ident.build) ? 'page build identity unreadable' :
        (ident.build === 'unknown' ? 'UNKNOWN stamp — unacceptable (Director ruling)' :
          ident.build !== EXPECT_SHA ? `page says ${ident.build}, expected ${EXPECT_SHA}` :
            !bundle ? 'no served bundle name in the live DOM' : 'ok'),
    };
    summary.video = { boot: bootR, url_used: urlUsed, identity_assert: identity };
    flush();
    if (!identity.match) {
      console.log(JSON.stringify({ scenario: 'final_capture', ok: false, identity_gate: 'FAILED — nothing was captured', identity }));
      await browser.close().catch(() => {});
      process.exit(2);
    }
    const d = makeDriver(page);
    const advance = makeAdvance(page);
    const rec = await startRec(page, context, 'take');
    const aStat = await d.audioStatus().catch(() => null);
    const aStart = (aStat && aStat.stream) ? await d.audioStart().catch((e) => ({ ok: false, reason: String(e).slice(0, 90) }))
      : { ok: false, reason: 'no tapped master bus at take start' };
    rec.audioStartWallMs = Date.now();
    summary.video.audio_capture = { tap: aStat, recorder_start: aStart };
    const act = await runVideo({ page, d, advance, rec });
    // pad to the 60 s floor with the game RUNNING, and STAMP it (records shape)
    const padStart = rec.offset();
    let padTries = 0;
    while (rec.offset() < MIN_S + 2 && padTries++ < 40) await advance(8, 5000);
    const padS = +(rec.offset() - padStart).toFixed(2);
    const takeEnd = rec.offset();
    const aStop = await d.audioStop().catch((e) => ({ ok: false, reason: String(e).slice(0, 90) }));
    summary.video.pad_s = padS > 0.2 ? padS : 0;
    summary.video.take_s = +takeEnd.toFixed(1);
    summary.video.steps = act.steps;
    summary.video.notes = act.notes;
    let audioFile = null, aoff = 0;
    if (aStop && aStop.ok && aStop.b64) {
      const ext = /ogg/.test(aStop.mime || '') ? 'ogg' : 'webm';
      audioFile = path.join(OUT, 'audio', `take.${ext}`);
      fs.writeFileSync(audioFile, Buffer.from(aStop.b64, 'base64'));
      if (rec.walls.length) aoff = +((rec.audioStartWallMs / 1000) - rec.walls[0]).toFixed(3);
      summary.video.audio_capture.recorder_stop = { ok: true, bytes: aStop.bytes, mime: aStop.mime, record_s: aStop.record_s };
      summary.video.audio_capture.sync_offset_ms = Math.round(rec.audioStartWallMs - rec.walls[0] * 1000);
    } else {
      summary.video.audio_capture.recorder_stop = aStop || { ok: false, reason: 'audioStop returned nothing' };
    }
    const capInfo = await stopRec(rec);
    const fpsInfo = captureFps(capInfo);
    summary.video.capture = fpsInfo;
    const fps = fpsInfo.fps_capture || 4;
    const enc = encodeTake(capInfo, fps, takeEnd, audioFile, aoff);
    summary.video.encode = enc;
    fs.rmSync(rec.dir, { recursive: true, force: true });
    if (enc.ok) {
      const p = ffprobeJson(enc.video_path);
      const fmt = p.format || {}, vs = (p.streams || []).find((s) => s.codec_type === 'video') || {};
      const as = (p.streams || []).filter((s) => s.codec_type === 'audio');
      const lvl = as.length ? audioLevelOf(enc.video_path) : null;
      const mean = lvl && lvl.mean_db != null ? lvl.mean_db : null;
      summary.video.verify = {
        path: path.basename(enc.video_path),
        duration_s: fmt.duration ? +parseFloat(fmt.duration).toFixed(2) : null,
        size_bytes: fmt.size ? +fmt.size : enc.video_bytes,
        codec: vs.codec_name || null, pix_fmt: vs.pix_fmt || null,
        width: vs.width || null, height: vs.height || null,
        streams: (p.streams || []).length, audio_streams: as.length,
        audio_codec: as.length ? (as[0].codec_name || null) : null,
        audio_sample_rate: as.length ? (as[0].sample_rate || null) : null,
        audio_channels: as.length ? (as[0].channels || null) : null,
        faststart: hasFaststart(enc.video_path),
        audio_mean_db: mean, audio_max_db: lvl ? lvl.max_db : null, silent_carrier: lvl ? lvl.silent_carrier : null,
      };
      const V = summary.video.verify;
      summary.video.verify_ok = !!(V.duration_s != null && V.duration_s >= 58 && V.duration_s <= 93
        && V.size_bytes < MAX_MB * 1024 * 1024 && V.codec === 'h264' && V.pix_fmt === 'yuv420p'
        && V.faststart === true && V.audio_streams === 1 && V.audio_codec === 'aac' && V.silent_carrier === false);
      summary.video.audio_band_target_minus35_minus15 = { mean_db: mean, in_band: mean != null && mean >= -35 && mean <= -15 };
      const okTable = act.steps.map((s2) => ({ step: s2.step, ok: s2.ok }));
      summary.video.step_ok_table = okTable;
      // a step red is a FINDING (the round's delta) — the leg stays green if the artifact measured.
      summary.video.legs_red = okTable.filter((s2) => !s2.ok).map((s2) => s2.step);
    } else {
      summary.video.verify_ok = false;
    }
    await context.close().catch(() => {});
  }

  // ── STILLS LEG (fresh context per pose, identical hard-coded args) ──
  const STILL_POSES = [
    { id: 'palette_grass_sunlit', hour: 12,   x: -12, z: 52,   fx: 0,     fz: 28,    pitch: 0.25, dist: 8.0, probe: 'palette' },
    { id: 'azure_river',          hour: 12,   x: 36,  z: -9,   fx: 50,    fz: 14,    pitch: 0.34, dist: 7.2, probe: 'palette' },
    { id: 'abbey_exterior',       hour: 12,   x: 0,   z: 22,   fx: 0,     fz: -2,    pitch: 0.18, dist: 8.0, probe: 'none' },
    { id: 'landmark_road_fingerpost', hour: 12, x: 7.65, z: 39.5, fx: 7.65, fz: 34.75, pitch: 0.22, dist: 6.5, probe: 'road' },
    { id: 'camp_night',           hour: 22.5, x: -11, z: -65,  fx: -14,   fz: -72,   pitch: 0.20, dist: 8.0, probe: 'mobs' },
  ];
  if (RUN_STILLS) {
    const stills = {};
    summary.stills = stills;
    for (const sp of STILL_POSES) {
      const r = { url_used: URL_ + (URL_.includes('?') ? '&' : '?') + 'nosave=1' + SUFFIX };
      stills[sp.id] = r;
      let context = null;
      try {
        context = await browser.newContext({ viewport: { width: W, height: H } });
        await context.addInitScript(INIT_COUNTERS);
        await context.addInitScript(INIT_AUDIO_TAP);
        await context.addInitScript(INIT_PROBES);
        const page = await context.newPage();
        page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).split('\n')[0]));
        const urlUsed = r.url_used;
        const b = await boot(page, urlUsed);
        r.boot = b;
        const d = makeDriver(page);
        const advance = makeAdvance(page);
        const setT = await d.gm('setTimeOfDay', sp.hour);
        await d.pose(sp.x, sp.z, sp.fx, sp.fz, sp.pitch, sp.dist);
        await advance(6, 16000);
        const s = await settle(page, 15000);
        const readback = await d.camSample();
        const file = path.join(OUT, `still_${sp.id}_${ARM}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
        const bytes = fs.existsSync(file) ? fs.statSync(file).size : 0;
        const p = bytes ? ffprobeJson(file) : {};
        const vs = (p.streams || []).find((x4) => x4.codec_type === 'video') || {};
        r.probe = {};
        if (sp.probe === 'palette') r.probe.palette = await d.palette();
        if (sp.probe === 'road') r.probe.landmark_road = await d.landmark('road', 'fingerpost|waymarker|signpost');
        if (sp.probe === 'mobs') r.probe.mobs_alive = (await d.state()).mobs ? (await d.state()).mobs.filter((m) => m.alive).length : null;
        r.set_time = setT; r.settle = s; r.readback = readback;
        r.args = { x: sp.x, z: sp.z, face: [sp.fx, sp.fz], pitch: sp.pitch, dist: sp.dist, hour: sp.hour };
        r.file = path.basename(file); r.bytes = bytes;
        r.width = vs.width || null; r.height = vs.height || null;
        r.ok = bytes > 20000 && vs.width === 1280 && vs.height === 720 && !!readback && !readback.err;
      } catch (e) { r.ok = false; r.error = String((e && e.stack) || e).slice(0, 250); }
      if (context) await context.close().catch(() => {});
      flush();
    }
  }

  // ── FPS LEG (AFTER arm only): abbey_fps adaptive protocol, pose verdict (rule 11) ──
  if (RUN_FPS) {
    const context = await browser.newContext({ viewport: { width: W, height: H } });
    await context.addInitScript(RAF_DELTAS);
    await context.addInitScript(INIT_PROBES);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).split('\n')[0]));
    const urlUsed = URL_ + (URL_.includes('?') ? '&' : '?') + 'nosave=1';   // NO tier, NO audio=1 — shipped experience
    const row = { url_used: urlUsed, pose: 'teleport(0,22) aimAt(0,-2)', class: 'pose verdict (rule 11): the position IS the input' };
    try {
      const b = await boot(page, urlUsed);
      row.boot_phase = b.phase;
      await page.evaluate(() => { try { window.__WOW_DEBUG__.teleport(0, 22); } catch (e) { /* */ } try { window.__WOW_DEBUG__.aimAt(0, -2); } catch (e) { /* */ } }).catch(() => {});
      await page.waitForTimeout(2200);
      const st = await settle(page, 12000);                 // rule-18 camera settle before the window
      row.camera_settle = st;
      // tier settle: 3 consecutive equal reads (perf_adaptive rule), governor live
      const QPROBE = () => {
        const g = window.__game, dd = window.__WOW_DEBUG__;
        let s2 = null; try { s2 = dd && dd.state ? dd.state() : null; } catch (e) { /* */ }
        const c = document.querySelector('#game') || document.querySelector('canvas');
        const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
        const m = c ? /(\d+)x(\d+)/.exec(c.width + 'x' + c.height) : null;
        return { tier: g && g.quality ? g.quality.tier : null, governor_fps: g && g.quality ? g.quality.fps : null,
          render_scale: derived, canvas_px: c ? `${c.width}x${c.height}` : null,
          effective_mpix: m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null,
          css_px: c ? `${window.innerWidth}x${window.innerHeight}` : null, phase: s2 ? s2.phase : null,
          build: (window.__northshire && window.__northshire.build) || null };
      };
      const loadavg = () => { try { return fs.readFileSync('/proc/loadavg', 'utf8').trim(); } catch (e) { return null; } };
      const timeline = [];
      let stable = 0, last = null, settleWall = null;
      const tS = Date.now();
      while (Date.now() - tS < SETTLE_MS) {
        const q2 = await page.evaluate(QPROBE).catch(() => null);
        const tier = q2 ? q2.tier : null;
        if (tier !== last) { stable = 0; last = tier; } else stable++;
        timeline.push({ at_s: +((Date.now() - tS) / 1000).toFixed(1), tier, scale: q2 ? q2.render_scale : null });
        if (stable >= 3 && tier != null) { settleWall = +((Date.now() - tS) / 1000).toFixed(1); break; }
        await page.waitForTimeout(1500);
      }
      const atSettle = await page.evaluate(QPROBE).catch(() => null);
      row.tier_settle_wall_s = settleWall;
      row.tier_timeline_tail = timeline.slice(-12);
      row.settled_tier = atSettle ? atSettle.tier : null;
      row.build = atSettle ? atSettle.build : null;
      row.loadavg_before = loadavg();
      const aA = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
      await page.waitForTimeout(ADAPT_WIN * 1000);
      const bB = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
      row.loadavg_after = loadavg();
      const dt = (bB.t - aA.t) / 1000, frames = bB.f - aA.f;
      let deltas = [];
      try { deltas = await page.evaluate(([from, to]) => (window.__plD || []).slice(from, to), [aA.d, bB.d]); } catch (e) { /* pacing null */ }
      const after = await page.evaluate(QPROBE).catch(() => null);
      row.seconds = +dt.toFixed(1); row.frames = frames;
      row.fps = dt > 0 ? Math.round((frames / dt) * 10) / 10 : null;
      if (Array.isArray(deltas) && deltas.length >= 10) {
        const sorted = deltas.slice().sort((x5, y5) => x5 - y5);
        const q = (pp) => sorted[Math.min(sorted.length - 1, Math.floor(pp * (sorted.length - 1)))];
        const over250 = deltas.filter((x5) => x5 > 250).length;
        row.pacing = { frames_in_window: deltas.length, p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)),
          worst_ms: Math.round(sorted[sorted.length - 1]), over_250ms: over250,
          pct_frames_over_250ms: Math.round((over250 / deltas.length) * 1000) / 10 };
      } else row.pacing = null;
      row.canvas_px = after ? after.canvas_px : (atSettle ? atSettle.canvas_px : null);
      row.render_scale = after ? after.render_scale : null;
      row.effective_mpix = after ? after.effective_mpix : null;
      row.css_px = after ? after.css_px : null;
      row.gate = {
        basis: 'CSS 1280x720, live governor, idle at Abbey plaza pose (0,22)->(0,-2), one adaptive row for the final table',
        fps_bar: 10, measured_fps: row.fps, fps_ok: row.fps != null ? row.fps >= 10 : 'UNMEASURED',
        pct_over_250ms_bar: 5, measured_pct: row.pacing ? row.pacing.pct_frames_over_250ms : 'UNMEASURED',
        pct_ok: row.pacing ? row.pacing.pct_frames_over_250ms <= 5 : 'UNMEASURED',
        pass: !!(row.fps != null && row.pacing && row.fps >= 10 && row.pacing.pct_frames_over_250ms <= 5),
      };
      row.extras_note = 'browser process carries the capture extras (--mute-audio, autoplay policy) — NAMED per rule 10; no ?audio=1 on this row, governor UNLOCKED (the governor is the measurement); build identity asserted from the served page:' + (row.build === EXPECT_SHA ? ' MATCHES ' + EXPECT_SHA : ' MISMATCH: ' + row.build);
      row.ok = !!(row.fps != null && row.pacing && row.build === EXPECT_SHA && row.canvas_px && row.effective_mpix != null && row.loadavg_before && row.loadavg_after);
      summary.fps_row = row;
      // standalone row file + pose frame NAMED BY THE TIER THE GOVERNOR SETTLED ON —
      // one adaptive row means one class file (the settled one), honestly named.
      try { fs.writeFileSync(path.join(OUT, 'fps_row.json'), JSON.stringify(row, null, 2)); } catch (e) { /* telemetry has it */ }
      const poseName = row.settled_tier ? `fps_pose_${row.settled_tier}.jpg` : `fps_pose_${ARM}.jpg`;
      await page.screenshot({ path: path.join(OUT, poseName), type: 'jpeg', quality: 85 }).catch(() => {});
    } catch (e) { summary.fps_row = { ok: false, error: String((e && e.stack) || e).slice(0, 300) }; }
    await context.close().catch(() => {});
  }

  // ── leg verdict: artifacts measured + identity held; step reds are findings ──
  const v = (summary.video && summary.video.verify_ok) || !RUN_VIDEO;
  const stillsOk = !RUN_STILLS || Object.values(summary.stills || {}).every((r2) => r2.ok);
  const fpsOk = !RUN_FPS || !!(summary.fps_row && summary.fps_row.ok);
  summary.console_errors = errors.slice(0, 20); summary.console_error_count = errors.length;
  summary.ok = !!(v && stillsOk && fpsOk);
  summary.total_s = Math.round((Date.now() - t0) / 100) / 10;
  try { fs.rmSync(FRAME_ROOT, { recursive: true, force: true }); } catch (e) { /* tmp */ }
  flush();
  await browser.close().catch(() => {});
  console.log(JSON.stringify({
    scenario: 'final_capture', ok: summary.ok, arm: ARM, build: EXPECT_SHA,
    video: summary.video ? { verify_ok: summary.video.verify_ok, verify: summary.video.verify || null,
      steps: (summary.video.step_ok_table || []), pad_s: summary.video.pad_s, capture: summary.video.capture } : null,
    stills: summary.stills ? Object.fromEntries(Object.entries(summary.stills).map(([k, r2]) => [k, { ok: r2.ok, bytes: r2.bytes }])) : null,
    fps_row: summary.fps_row ? { ok: summary.fps_row.ok, fps: summary.fps_row.fps, gate_pass: summary.fps_row.gate && summary.fps_row.gate.pass } : null,
    console_error_count: errors.length, total_s: summary.total_s,
  }));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  console.log(JSON.stringify({ scenario: 'final_capture', ok: false, error: String((e && e.stack) || e).slice(0, 500) }));
  process.exit(1);
});



'use strict';
/**
 * record.cjs — the harness's own in-page recorder, implementing TEST_PLAN_ROUND1.md snippets
 * S1 (universal event + FPS recorder, installed with page.addInitScript BEFORE goto so boot-time
 * events are never missed), S2 (movement primitives), S3 (swing-interval filter) and S4
 * (ImageMagick pixel oracles).
 *
 * S1 is kept near-verbatim from docs/TEST_PLAN_ROUND1.md §0 so that reviewer and harness read the
 * SAME oracle (`window.__rec`). Two deliberate, documented deltas:
 *   1. `player.moved` is stored sampled to ≤1 per 120 ms (the stub build emits it EVERY FRAME, so
 *      an unsampled recorder burns the 20 000-event budget in ~1 minute of play and silently
 *      drops the events that matter). Sampling is reported in telemetry as movementSampleMs.
 *   2. `__rec.marks` lets the harness stamp its own phase boundaries (play window for the T-A3
 *      FPS split). That is harness bookkeeping in page time — it never touches game state.
 *
 * Nothing here writes game state: only reads, plus bus subscriptions (read-only observers).
 */
const { runShell, imageMetrics, median, percentile, sleep } = require('./util.cjs');

/** TEST_PLAN S1 (universal event/FPS recorder). Installed via page.addInitScript. */
function recorderInitSource(sampleMovementMs, { sabotageTap = false } = {}) {
  return `(() => {
  window.__rec = { events: [], fps: [], t0: performance.now(), phase: 'boot', marks: {}, dropped: 0, sampleMovementMs: ${sampleMovementMs}, tapAttached: false, tapSkipped: ${sabotageTap ? 'true' : 'false'}, fpsStarted: false };
  const ser = p => { try { return JSON.parse(JSON.stringify(p ?? null)); } catch { return String(p); } };
  window.__recMark = (name) => { try { window.__rec.marks[name] = +(performance.now() - (window.__rec.t0 || performance.now())).toFixed(1); } catch (e) {} };
  // B26 fix #2: the FPS/frame sampler is DECOUPLED from the bus tap and starts on its own tick.
  // Previously the requestAnimationFrame loop lived INSIDE the setInterval gated on window.__game.bus,
  // so a missing/failed bus tap silently killed BOTH event capture AND frame capture — the P0 FPS
  // gate then failed with "not enough rAF frames" (no measurement), indistinguishable from a slow game.
  // A running frame stream is a liveness signal the harness can always read, tap or no tap.
  const startRaf = () => {
    if (window.__rec.fpsStarted) return;
    window.__rec.fpsStarted = true;
    (function raf(now){ try { if (window.__rec.fps.length < 300000) window.__rec.fps.push(now); } catch (e) {} requestAnimationFrame(raf); })(performance.now());
  };
  startRaf();
  const iv = setInterval(() => {
    if (window.__rec.tapSkipped) { clearInterval(iv); return; }   // negative-test sabotage: never attach the tap
    const g = window.__game; if (!g?.bus) return; clearInterval(iv);
    window.__rec.t0 = performance.now();
    let lastMoved = -1e9;
    ['game.ready','game.phase','player.moved','target.changed','combat.swing','combat.hit',
     'combat.playerHit','combat.fight','rage.changed','health.changed','mob.died','mob.aggro',
     'mob.flee','loot.acquired','money.gained','xp.gained','levelup','quest.accepted',
     'quest.progress','quest.completable','quest.turnedIn','interact.npc','chat','ui.toggle',
     'death.released','sfx'].forEach(n => g.bus.on(n, p => {
      const r = window.__rec;
      if (r.events.length >= 20000) { r.dropped++; return; }
      const t = +(performance.now() - r.t0).toFixed(1);
      if (n === 'player.moved') {
        if (t - lastMoved < r.sampleMovementMs) return;
        lastMoved = t;
      }
      r.events.push({ n, t, p: ser(p) });
    }));
    window.__rec.tapAttached = true;
  }, 100);
})();`;
}

/** Installs S1. Must run before page.goto. Never throws. */
async function installRecorder(page, { sampleMovementMs = 120, sabotageTap = false } = {}, log = console.log) {
  try {
    await page.addInitScript({ content: recorderInitSource(sampleMovementMs, { sabotageTap }) });
    return true;
  } catch (e) {
    log(`recorder: addInitScript failed (${e && e.message}) — bus/FPS oracles degrade`);
    return false;
  }
}

/** Verifies the init script actually took after navigation (frames/reloads included). */
async function ensureRecorder(page, log = console.log) {
  try {
    const ok = await page.evaluate(() => !!window.__rec);
    if (ok) return true;
    await page.addScriptTag({ content: recorderInitSource(120) });
    const ok2 = await page.evaluate(() => !!window.__rec);
    if (!ok2) log('recorder: window.__rec missing even after script tag — bus oracles unavailable');
    return ok2;
  } catch (e) {
    log(`recorder: ensure failed (${e && e.message})`);
    return false;
  }
}

/** Stamps a harness phase boundary into __rec.marks (page-time, honest bookkeeping). */
async function mark(page, name) {
  try {
    await page.evaluate((n) => {
      if (window.__recMark) window.__recMark(n);
      else if (window.__rec) window.__rec.marks[n] = +(performance.now() - (window.__rec.t0 || performance.now())).toFixed(1);
    }, name);
  } catch {}
}

/**
 * Pulls the recorded event log out of the page, projected to scalars so a 90 s run stays small.
 * Payloads keep the TEST_PLAN-relevant keys (kind/npcId/quest/counter/have/need/amount/xp/...).
 */
async function readEvents(page, { names = null, limit = 900, log = console.log } = {}) {
  try {
    return await page.evaluate(
      ({ names, limit }) => {
        const rec = window.__rec;
        if (!rec) return null;
        const keep = new Set(
          ['kind', 'npcId', 'quest', 'counter', 'have', 'need', 'amount', 'total', 'xp', 'money', 'level',
           'source', 'hit', 'crit', 'channel', 'text', 'line', 'phase', 'open', 'panel', 'inCombat',
           'moving', 'name', 'copper', 'item', 'count', 'hp', 'max', 'rage', 'overkill'],
        );
        const out = [];
        for (const e of rec.events) {
          if (names && !names.includes(e.n)) continue;
          const rec2 = { n: e.n, t: e.t };
          const p = e.p;
          if (p && typeof p === 'object') {
            for (const k of keep) {
              const v = p[k];
              if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') rec2[k] = v;
            }
            if (p.pos && typeof p.pos.x === 'number') rec2.pos = [+p.pos.x.toFixed(1), +p.pos.z.toFixed(1)];
            if (p.item && typeof p.item === 'object') rec2.item = p.item.name || p.item.id || null;
            if (p.mob && typeof p.mob === 'object') rec2.mobKind = p.mob.kind;
          } else if (p != null) rec2.payload = String(p).slice(0, 120);
          out.push(rec2);
        }
        const tail = out.slice(-limit);
        return { total: rec.events.length, dropped: rec.dropped || 0, t0: rec.t0 || null, marks: rec.marks || {}, phase: rec.phase || null, events: tail };
      },
      { names, limit },
    );
  } catch (e) {
    log(`recorder: readEvents failed (${String(e && e.message).split('\n')[0]})`);
    return null;
  }
}

/** Counts per event name straight from the page (cheap, used at every checkpoint). */
async function eventCounts(page) {
  try {
    return await page.evaluate(() => {
      const rec = window.__rec;
      if (!rec) return null;
      const counts = {};
      for (const e of rec.events) counts[e.n] = (counts[e.n] || 0) + 1;
      return { counts, total: rec.events.length, dropped: rec.dropped || 0, marks: rec.marks || {}, t0: rec.t0 || null };
    });
  } catch {
    return null;
  }
}

/** Waits until a predicate over the recorded events holds (feature-missing tolerant: returns null). */
async function waitForEvent(page, predicate, { timeoutMs = 6000, pollMs = 400, log = () => {} } = {}) {
  const t0 = Date.now();
  for (;;) {
    const r = await readEvents(page, { limit: 2000 });
    const hit = r && r.events ? r.events.filter(predicate) : [];
    if (hit.length) return hit[hit.length - 1];
    if (Date.now() - t0 > timeoutMs) return null;
    await sleep(pollMs);
  }
}

/** TEST_PLAN S3 — swing-interval hook (timestamps come from S1, payload-only bus signature). */
async function swingIntervals(page) {
  try {
    return await page.evaluate(() => {
      if (!window.__rec) return null;
      const ts = window.__rec.events.filter((e) => e.n === 'combat.swing' && e.p?.source === 'player').map((e) => e.t);
      return { count: ts.length, ivals: ts.slice(1).map((t, i) => t - ts[i]) };
    });
  } catch {
    return null;
  }
}

/** S3 + T-D1 verdict numbers (median/quick-swing violations/rage overflow), computed in node. */
function swingStats(swing) {
  if (!swing) return { available: false, reason: 'no recorder data' };
  const ivals = (swing.ivals || []).filter((x) => Number.isFinite(x));
  return {
    available: true,
    swings: swing.count,
    samples: ivals.length,
    medianIv: +median(ivals).toFixed(0),
    minIv: +(ivals.length ? Math.min(...ivals) : -1).toFixed(0),
    doubles: ivals.filter((x) => x < 300).length,
    ivals: ivals.map((x) => +x.toFixed(0)).slice(0, 40),
  };
}

/**
 * TEST_PLAN T-A3 — rolling 60-frame FPS windows, split into idle (first stretch after
 * game.ready) and play (between the harness 'play-start'/'play-end' marks).
 */
async function fpsWindows(page, { idleSeconds = 30 } = {}) {
  try {
    const raw = await page.evaluate(() => {
      const rec = window.__rec;
      if (!rec) return null;
      return { fps: rec.fps.slice(0, 12000), t0: rec.t0 || null, marks: rec.marks || {} };
    });
    if (!raw || !raw.fps || raw.fps.length < 70) return { available: false, reason: 'not enough rAF frames for a 60-frame window' };
    const { fps, marks } = raw;
    const idleCut = (marks.idleEnd != null ? marks.idleEnd : idleSeconds * 1000);
    const playA = marks['play-start'] != null ? marks['play-start'] : null;
    const playB = marks['play-end'] != null ? marks['play-end'] : Infinity;
    // map each window to the page-time of its last frame, relative to recorder t0
    const stamped = [];
    for (let i = 60; i < fps.length; i++) {
      const dt = fps[i] - fps[i - 60];
      if (dt > 0) stamped.push({ t: +(fps[i] - (raw.t0 || fps[0])).toFixed(0), fps: +((60 * 1000) / dt).toFixed(2) });
    }
    const idle = stamped.filter((s) => s.t <= idleCut).map((s) => s.fps);
    const play = stamped.filter((s) => playA != null && s.t >= playA && s.t <= playB).map((s) => s.fps);
    const values = stamped.map((s) => s.fps);
    return {
      available: true,
      windowFrames: 60,
      windows: values.slice(0, 400),
      windowCount: values.length,
      idleSamples: idle.length,
      playSamples: play.length,
      idleMean: idle.length ? +(idle.reduce((a, b) => a + b, 0) / idle.length).toFixed(1) : null,
      playMean: play.length ? +(play.reduce((a, b) => a + b, 0) / play.length).toFixed(1) : null,
      mean: values.length ? +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) : null,
      p10: +percentile(values, 0.1).toFixed(1),
      min: values.length ? +Math.min(...values).toFixed(1) : null,
      max: values.length ? +Math.max(...values).toFixed(1) : null,
      marks,
      scaled: marks.timeScale ? Number(marks.timeScale) : null,
    };
  } catch {
    return { available: false, reason: 'fps window read failed' };
  }
}

// ------------------------------------------------------------------ S4 pixel oracles (ImageMagick)
/** TEST_PLAN S4: global flatness = gray standard deviation of the whole frame. */
function flatness(file) {
  const m = imageMetrics(file);
  return m ? m.stddev : null;
}

/** S4 sky crop std (top band, must not be a flat colour). */
function skyStd(file) {
  const m = imageMetrics(file, { crop: '1280x140+0+0' });
  return m ? m.stddev : null;
}

/**
 * S4 terracotta-pixel oracle, kept near-verbatim from the plan:
 *   convert SHOT -fuzz 18% -fill '#ff00ff' -opaque '#b0503a' -crop 1280x400+0+120 +repage txt: \
 *     | awk -F'[():,]' '$0~/ff00ff|255,0,255/{n++}END{print n+0}'
 * Generalised so the same machinery counts water hue, gold FX pixels, cobble tone, green minimap…
 */
function colorPixels(file, { hex = '#b0503a', fuzz = '18%', crop = '1280x400+0+120' } = {}) {
  if (!file) return null;
  const spec = crop ? `-crop ${crop} +repage` : '';
  const cmd =
    `convert ${JSON.stringify(file)} -fuzz ${fuzz} -fill '#ff00ff' -opaque ${JSON.stringify(hex)} ${spec} txt: ` +
    `| awk -F'[():,]' '$0~/ff00ff|255,0,255/{n++}END{print n+0}'`;
  const r = runShell(cmd, { timeout: 90000 });
  if (!r.ok) return null;
  const n = Number(String(r.stdout).trim().split(/\s+/).pop());
  return Number.isFinite(n) ? n : null;
}

/** Convenience oracles used by the §B/§D tests (hexes come from lore §7 / ui.css contract). */
const ORACLE_COLORS = {
  terracotta: { hex: '#b0503a', fuzz: '18%', crop: '1280x400+0+120' }, // abbey roof, abbey-in-view crop
  water: { hex: '#718fb7', fuzz: '22%', crop: '1280x420+0+100' }, // river blend (lore §7)
  cobble: { hex: '#9a968c', fuzz: '15%', crop: '1280x260+0+440' }, // path under the player
  gold: { hex: '#ffd100', fuzz: '28%', crop: '640x420+320+150' }, // level-up / quest-marker gold, player region
  green: { hex: '#4a7a2e', fuzz: '25%', crop: '160x160+1110+10' }, // minimap disc area
  stone: { hex: '#bcc2c8', fuzz: '12%', crop: '1280x500+0+80' },  // abbey stone walls (lore §7)
  barnRed: { hex: '#8b2f28', fuzz: '22%', crop: '1280x420+0+100' }, // vineyard barn mass
  candle: { hex: '#ffd97a', fuzz: '30%', crop: '800x500+240+120' }, // kobold candle cue, screen centre
  // B31 (void-cube) + B3 void floor: pixels within fuzz of pure black in the screen-centre region.
  voidblack: { hex: '#040404', fuzz: '4%', crop: '900x500+190+130' },
};

function colorOracle(file, name, override = {}) {
  const base = ORACLE_COLORS[name] || ORACLE_COLORS.terracotta;
  return colorPixels(file, { ...base, ...override });
}

/** Rich per-shot metrics: full/std + sky band + named colour counts (all real IM numbers). */
function measureShotS4(file, names = ['terracotta']) {
  const full = imageMetrics(file);
  const band = imageMetrics(file, { crop: '640x300+320+120' });
  const sky = imageMetrics(file, { crop: '1280x140+0+0' });
  const colors = {};
  for (const n of names) {
    const v = colorOracle(file, n);
    if (v !== null) colors[n] = v;
  }
  return { full, band, sky, colors };
}

module.exports = {
  recorderInitSource,
  installRecorder,
  ensureRecorder,
  mark,
  readEvents,
  eventCounts,
  waitForEvent,
  swingIntervals,
  swingStats,
  fpsWindows,
  flatness,
  skyStd,
  colorPixels,
  colorOracle,
  measureShotS4,
  ORACLE_COLORS,
};

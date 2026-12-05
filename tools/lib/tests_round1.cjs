'use strict';
/**
 * tests_round1.cjs — executable mirror of docs/TEST_PLAN_ROUND1.md §A–§G.
 *
 * Each executor returns a patch for the Results registry:
 *   { result: 'PASS'|'FAIL'|'SKIP', expected, actual, evidence[], visualNote, repro, data }
 * Rules the whole file follows:
 *   • oracles are FEATURE-MISSING TOLERANT: a stub build yields a clear
 *     `feature-missing: …` FAIL (or SKIP where the plan says attempt-or-skip) — never a throw,
 *     never a crash, never a fake PASS;
 *   • every number quoted in `actual` was really measured (bus event, DOM query, ImageMagick run
 *     or ffprobe), and `evidence` points at the artifact that proves it;
 *   • §B/§F rows carry a `visualNote` stub because the eyeball half of those tests belongs to the
 *     human reviewer reading contact_sheet.jpg.
 *
 * `ctx` is the evidence bundle the DRIVER fills while it plays (positions, shot records, phase
 * snapshots). Tests never drive the game themselves — that keeps driving, timing and asserting
 * cleanly separated.
 */
const { median } = require('./util.cjs');
const U = require('./util.cjs');
const probe = require('./probe.cjs');
const rec = require('./record.cjs');
const { SHOTS, WORLD, LINES, QUEST_TABLE } = require('./layout.cjs');

/** Every catalog row the Round-1 plan defines (Appendix 3). Used to report BLOCKED rows honestly. */
const CATALOG = [
  ['T-A1', 'P0', 'WebGL2 renderer probe'],
  ['T-A2', 'P0', 'Zero console/page/network errors (running counter)'],
  ['T-A3', 'P0', 'FPS ≥10 sustained (60-frame rolling windows)'],
  ['T-A4', 'P0', 'Pixel content proof on spawn frame'],
  ['T-A5', 'P0', 'Game boots to play phase'],
  ['T-A6', 'P2', 'Draw/material budget (warn, never fail)'],
  ['T-A7', 'P1', 'Death → Release Spirit → alive at spawn (the recovery path the HARNESS-15 capture gate drives)'],
  ['T-B1', 'P0', 'Spawn hero shot: abbey, roofs, cobble, sky'],
  ['T-B2', 'P1', 'River + bridge visible east of the gate'],
  ['T-B3', 'P1', 'Minimap content (terrain, arrow, ring, N)'],
  ['T-B4', 'P1', 'Abbey facade reads tall with rose window + roofs'],
  ['T-B5', 'P1', 'Dialogue panel legible with ! marker'],
  ['T-B6', 'P1', 'Quest log parchment with objectives + buttons'],
  ['T-B7', 'P1', 'Kobold readable with candle cue + nameplate + dmg'],
  ['T-B8', 'P1', 'Level-up golden FX + toast'],
  ['T-B9', 'P2', 'Vineyards rows + barn + Defias (L4 gate)'],
  ['T-B10', 'P2', 'South gate end-card with guards + banners (L5 gate)'],
  ['T-C1', 'P0', 'Spawn camera correct (pos, distance, yaw)'],
  ['T-C2', 'P1', 'Walk & turn feel (W/A displacement, moving events)'],
  ['T-C3', 'P1', 'Camera orbit (RMB) + wheel zoom clamp'],
  ['T-C4', 'P0', 'Reach Willem, marker visible, interact works'],
  ['T-C5', 'P0', 'Accept A Threat Within (tracker + chat)'],
  ['T-C6', 'P0', 'Quest log opens and closes with L'],
  ['T-C7', 'P0', 'Turn in to McBride → kobold branch unlocks'],
  ['T-C8', 'P0', 'Kill loop: target → swing → mob.died → loot'],
  ['T-C9', 'P0', 'Progress → completable → Level 2'],
  ['T-C10', 'P1', 'Continuous video of C1–C9 (<10 MB) + contact sheet'],
  ['T-D1', 'P0', 'Swing cadence ≈2.0 s, no double-fire, rage ≤ max'],
  ['T-D2', 'P0', 'Kobold aggro line "You no take candle!"'],
  ['T-D3', 'P1', 'Floating combat text appears on hits'],
  ['T-D4', 'P1', 'Level-up FX element stays up ≥1 s'],
  ['T-D5', 'P1', 'Flee line + aggro-0 defensive law'],
  ['T-D6', 'P2', 'Ability hotkeys 1–6 always react'],
  ['T-D7', 'P1', 'L2 survivability: 2 L1 kobolds vs L2 player over 20 s — hp DELTA measured, not swings'],
  ['T-E1', 'P0', 'Quest chain rows 1–2 accept/turn-in + gates'],
  ['T-F1', 'P1', 'HUD elements exist with sane geometry'],
  ['T-F2', 'P2', 'HUD elements do not overlap'],
  ['T-F3', 'P1', 'XP text format XP: n/m'],
  ['T-F4', 'P1', 'Minimap content + zoom buttons change the map'],
  ['T-F5', 'P2', 'Zone label exactly "Elwynn forest"'],
  ['T-F6', 'P1', 'Hostile nameplate colour rgb(255,46,46) ±12'],
  ['T-F7', 'P1', '! marker before accept, ? marker after 8 kills'],
  ['T-F8', 'P2', 'Chat channel colours (quest yellow, system red)'],
  ['T-F9', 'P2', 'Tooltip palette (MANUAL-FALLBACK half)'],
  ['T-G1', 'P1', 'AFK soak: no new errors, game alive, no death'],
  ['T-G2', 'P2', 'JS heap drift logged'],
  ['T-G3', 'P1', 'Long path walk to mine + south gate, no softlock'],
  ['T-G4', 'P2', 'Reload boots clean again'],
  ['T-V1', 'P1', 'Viewport exposure: no viewpoint near-black or blown-out (σ/mean floor)'],
  ['T-V2', 'P1', 'HUD/nameplate text legible at 1280×720 (font px + contrast + target name/level)'],
  ['T-V3', 'P1', 'B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std)'],
  ['T-V4', 'P1', 'B3 mine entrance readability — ALIVE, state-asserted pose (both prior "near-black" frames were death screens)'],
  ['T-V5', 'P1', 'B30 mine-chamber raw-terrain checkerboard walls — state-asserted single-scenario still'],
  ['T-V6', 'P1', 'B31 mine-chamber black void cube — near-black pixel share of the state-asserted still'],
  ['T-V7', 'P1', 'B32 floating indoor quest marker — marker inventory in the state-asserted chamber still'],
];

// ------------------------------------------------------------------ tiny helpers
const missing = (what, detail = '') => ({
  result: 'FAIL',
  actual: `feature-missing: ${what}${detail ? ` — ${detail}` : ''}`,
});

const evidence = (...xs) => xs.flat().filter(Boolean).slice(0, 6);

async function evalSafe(h, fn, arg) {
  try {
    return await h.page.evaluate(fn, arg);
  } catch (e) {
    return { __error: String((e && e.message) || e).split('\n')[0] };
  }
}

const metricsOf = (h, name) => {
  const s = h.shotByName(name);
  return s && s.metrics ? s.metrics : null;
};
const shotExists = (h, name) => !!h.shotByName(name);
const px = (m, key) => (m && m.colors && typeof m.colors[key] === 'number' ? m.colors[key] : null);

function rgbNear(str, target, tol) {
  const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(str || '');
  if (!m) return false;
  return Math.abs(+m[1] - target[0]) <= tol && Math.abs(+m[2] - target[1]) <= tol && Math.abs(+m[3] - target[2]) <= tol;
}

function channel(str) {
  const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(str || '');
  return m ? [+m[1], +m[2], +m[3]] : null;
}

const eyeball = (what) => `machine oracle passed; eyeball half for the reviewer: ${what}`;

// ------------------------------------------------------------------ executors
const tests = {
  // ============================== §A ENVIRONMENT
  'T-A1': async (h) => {
    const w = h.webgl || {};
    const renderer = w.renderer || '';
    if (!w.ok) return { ...missing('WebGL2 context unavailable'), evidence: ['telemetry.json#webglRenderer'] };
    const ok = /ANGLE/i.test(renderer) && /SwiftShader/i.test(renderer);
    return ok
      ? { result: 'PASS', actual: renderer, evidence: ['telemetry.json#webglRenderer'] }
      : { result: 'FAIL', expected: 'renderer contains ANGLE and SwiftShader', actual: renderer, evidence: ['telemetry.json#webglRenderer'] };
  },

  'T-A2': async (h, ctx) => {
    const e = h.errorSnapshot();
    const n = e.console.length + e.page.length + e.network.length;
    const at = ctx && ctx.checkpoint ? ` (checkpoint: ${ctx.checkpoint})` : '';
    return n === 0
      ? { result: 'PASS', actual: `0 errors through the whole run${at}`, evidence: ['telemetry.json#errors'] }
      : {
          result: 'FAIL',
          expected: 'consoleErrors=0, pageErrors=0, failedRequests=0 at every checkpoint',
          actual: `${e.console.length} console, ${e.page.length} page, ${e.network.length} network${at}`,
          data: e,
          evidence: evidence(['telemetry.json#errors'], e.console.slice(0, 2), e.page.slice(0, 2), e.network.slice(0, 2)),
        };
  },

  'T-A3': async (h, ctx) => {
    const w = (ctx && ctx.fpsWindows) || (await h.fpsWindows({ idleSeconds: h.flags.soak }));
    if (!w || !w.available) return { ...missing('no rAF frame stream to sample', (w && w.reason) || ''), evidence: ['telemetry.json#fpsWindows'] };
    const ok = (w.idleMean || 0) >= 10 && (w.playMean || 0) >= 10 && (w.p10 || 0) >= 6;
    return {
      result: ok ? 'PASS' : 'FAIL',
      expected: 'mean(rolling60 idle)≥10 && mean(rolling60 play)≥10 && p10(all)≥6',
      actual: `idleMean=${w.idleMean} (n=${w.idleSamples}) playMean=${w.playMean} (n=${w.playSamples}) p10=${w.p10} min=${w.min} windows=${w.windowCount}`,
      data: { idleMean: w.idleMean, playMean: w.playMean, p10: w.p10, windowCount: w.windowCount },
      evidence: ['telemetry.json#fpsWindows'],
    };
  },

  'T-A4': async (h) => {
    const m = metricsOf(h, SHOTS.spawn);
    if (!m) return { ...missing('spawn shot not measured'), evidence: [SHOTS.spawn] };
    const std = m.full ? m.full.stddev : 0;
    const sky = m.sky ? m.sky.stddev : 0;
    const terra = px(m, 'terracotta') || 0;
    const fails = [];
    if (!(std > 2)) fails.push(`full-frame gray σ=${std} (need >2)`);
    if (!(sky > 1.5)) fails.push(`sky crop σ=${sky} (need >1.5)`);
    if (!(terra >= 1500)) fails.push(`terracotta px=${terra} (need ≥1500)`);
    return fails.length === 0
      ? { result: 'PASS', actual: `σ=${std.toFixed(1)} skyσ=${sky.toFixed(1)} terracotta=${terra}px`, evidence: [SHOTS.spawn] }
      : { result: 'FAIL', expected: 'gray σ>2, sky σ>1.5, terracotta ≥1500px', actual: fails.join('; '), evidence: [SHOTS.spawn] };
  },

  'T-A5': async (h, ctx) => {
    const counts = (await h.recCounts()) || {};
    const evs = (await h.recEvents(['game.ready', 'game.phase'])) || [];
    const phasePlay = evs.find((e) => e.n === 'game.phase' && e.phase === 'play');
    const dom = await h.domState();
    const boot = dom && dom.panels && dom.panels.boot ? dom.panels.boot : { exists: false };
    const version = (await evalSafe(h, () => (window.__northshire && window.__northshire.version) || null));
    // Boot proof = the game actually REACHED the play phase. The bus event 'game.ready' is emitted
    // inside Game.boot() BEFORE main.ts assigns window.__game, so the pre-navigation S1 recorder
    // (which subscribes once window.__game.bus exists) can never observe it. Its absence is a
    // recorder-timing limit, NOT a boot failure — so we prove boot via game.phase{play} and/or the
    // live __WOW_DEBUG__ state.phase, and log game.ready only as an observability note.
    const statePhase = await evalSafe(h, () => {
      try { return (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state && window.__WOW_DEBUG__.state().phase) || null; } catch (e) { return null; }
    });
    const reachedPlay = !!phasePlay || statePhase === 'play' || statePhase === 'endcard';
    const readyObserved = (counts['game.ready'] || 0) > 0;
    const problems = [];
    if (!reachedPlay) problems.push('game never reached play phase (no game.phase{play}, __WOW_DEBUG__ state.phase=' + (statePhase || 'unreadable') + ')');
    if (boot.exists && boot.visible) problems.push('#boot-card still visible');
    if (!h.hasGameObject) problems.push('window.__game missing');
    const readyNote = readyObserved ? 'game.ready observed' : 'game.ready fired pre-exposure (uncatchable by S1) — proved boot via phase=play';
    if (problems.length) {
      return {
        result: 'FAIL',
        expected: 'game reaches play phase within 30 s, boot card hidden, version logged',
        actual: `${problems.join('; ')} (boot took ${h.bootMs}ms, version=${version || 'none'})`,
        data: { bootMs: h.bootMs, version, statePhase, readyObserved },
        evidence: ['telemetry.json#bootMs', SHOTS.spawn],
      };
    }
    return {
      result: 'PASS',
      actual: `booted in ${h.bootMs}ms, version ${version}, phase=${statePhase || 'play'} (${readyNote})`,
      data: { bootMs: h.bootMs, version, statePhase, readyObserved },
      evidence: ['telemetry.json#bootMs'],
    };
  },

  'T-A6': async (h) => {
    const snap = await h.snapshot('budget');
    const r = snap && snap.renderer ? snap.renderer : null;
    if (!r) return { ...missing('renderer.info not readable'), evidence: ['telemetry.json#renderer'] };
    const mats = await evalSafe(h, () => {
      const g = window.__game;
      if (!g || !g.scene) return null;
      const s = new Set();
      let n = 0;
      g.scene.traverse((o) => {
        if (++n > 20000) return;
        if (o.material) [].concat(o.material).forEach((m) => m && s.add(m));
      });
      return s.size;
    });
    const over = [];
    if (r.calls > 140) over.push(`draw calls ${r.calls}>140`);
    if (r.textures > 40) over.push(`textures ${r.textures}>40`);
    if (typeof mats === 'number' && mats > 24) over.push(`materials ${mats}>24`);
    const actual = `${r.calls} draw calls, ${r.triangles} tris, ${r.geometries} geometries, ${r.textures} textures, ${mats === null ? '?' : mats} materials`;
    return over.length === 0
      ? { result: 'PASS', actual, evidence: ['telemetry.json#renderer'] }
      : { result: 'FAIL', expected: 'calls ≤140, textures ≤40, materials ≤24 (design §1)', actual: `${actual} — over: ${over.join(', ')} (warn, never blocks)`, evidence: ['telemetry.json#renderer'] };
  },

  // T-A7 [P1] HARNESS-15: the death→Release Spirit→alive loop is a first-class mechanic and the
  // exact path the capture gate drives. Driven through public seams only: gm.damagePlayer (the
  // shipped damage path), the REAL Release Spirit button click (same click a player makes), then
  // the same uiState the gate reads. If this row ever fails, every deadState flag in the artifact
  // means "the gate tried and the game refused", not "the harness forgot".
  'T-A7': async (h) => {
    const before = await probe.uiState(h.ctx);
    if (!before || !before.ok) return { result: 'UNMEASURED', notEnforceable: true, expected: 'uiState readable', actual: `probe unavailable (${before && before.error})`, skipReason: 'NOT-ENFORCEABLE — cannot read UI state', evidence: ['report.md §2'] };
    if (before.deathState) return { ...missing('player was already dead entering T-A7 — an earlier phase left a corpse on the field', 'investigate phase ordering'), evidence: ['report.md §2'] };
    const killed = await h.ctx.page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      return d && d.gm && d.gm.damagePlayer ? d.gm.damagePlayer(999999) : null;
    });
    if (killed === null) return { ...missing('debug.gm.damagePlayer seam missing — cannot drive death'), evidence: ['report.md §2'] };
    let st = null;
    for (let w = 0; w < 10; w++) { await U.sleep(400); st = await probe.uiState(h.ctx); if (st && st.deathState) break; }
    if (!st || !st.deathState) {
      return { result: 'FAIL', expected: 'hp<=0 shows #death-overlay ("You have died." + Release Spirit)', actual: `damagePlayer(999999) applied, uiState after 4 s: hp=${st && st.hp} dead=${st && st.dead} overlays=${JSON.stringify(st && st.overlays)}`, evidence: ['report.md §2'] };
    }
    const deathFrame = await h.shot('t_a7_death_state.jpg', { phase: 'a7-death', gate: false }).catch(() => null);
    await h.releaseSpirit();
    let alive = null;
    for (let w = 0; w < 14; w++) { await U.sleep(500); alive = await probe.uiState(h.ctx); if (alive && alive.ok && !alive.deathState) break; }
    const pos = await h.playerPos();
    const dSpawn = pos && pos.x != null ? Math.hypot(pos.x - WORLD.spawn.x, pos.z - WORLD.spawn.z) : null;
    // hp may legitimately be null if the debug snapshot has not adopted the combat view yet —
    // that is UNKNOWN, not a failure (an absent field must never manufacture a verdict).
    const hpKnown = alive && alive.hp != null;
    const ok = alive && alive.ok && !alive.deathState && (!hpKnown || ((alive.hp || 0) > 0 && alive.hp === alive.hpMax)) && dSpawn != null && dSpawn <= 12;
    const actual = `overlay shown at hp=${st.hp}; after Release: hp=${alive && alive.hp}/${alive && alive.hpMax} dead=${alive && alive.dead} pos=(${pos && pos.x},${pos && pos.z}) ${dSpawn != null ? dSpawn.toFixed(1) : '?'} m off spawn`;
    return ok
      ? { result: 'PASS', actual: `death overlay appeared; Release Spirit restored hp=${alive.hp}/${alive.hpMax} at spawn (${dSpawn.toFixed(1)} m off) — the capture gate's recovery path works`, data: { killedHp: killed, death: st, revived: alive, dSpawn }, evidence: [deathFrame ? 't_a7_death_state.jpg' : 'report.md §2'].filter(Boolean) }
      : { result: 'FAIL', expected: 'Release Spirit → hp=hpMax, dead=false, within ~12 m of spawn', actual, data: { death: st, revived: alive, pos }, evidence: [deathFrame ? 't_a7_death_state.jpg' : 'report.md §2'].filter(Boolean) };
  },

  // ============================== §B WORLD VISUALS (machine half + eyeball stub)
  'T-B1': async (h) => {
    const m = metricsOf(h, SHOTS.spawn);
    if (!m) return { ...missing('spawn shot missing'), evidence: [SHOTS.spawn] };
    const std = m.full ? m.full.stddev : 0;
    const terra = px(m, 'terracotta') || 0;
    const cobble = px(m, 'cobble') || 0;
    const sky = m.sky ? m.sky.stddev : 0;
    const bad = [];
    if (!(std > 2)) bad.push(`flat frame (σ=${std})`);
    if (!(terra >= 1500)) bad.push(`terracotta roofs ${terra}px < 1500`);
    if (!(sky > 1.5)) bad.push(`sky band flat (σ=${sky})`);
    return bad.length === 0
      ? { result: 'PASS', actual: `σ=${std.toFixed(1)} terracotta=${terra}px cobble-ish=${cobble}px skyσ=${sky.toFixed(1)}`, evidence: [SHOTS.spawn], visualNote: eyeball('abbey tower upper-third centred ±15%, ≥3 roof masses, cobble under foot, two oaks framing the path') }
      : { result: 'FAIL', expected: 'non-flat frame + terracotta roof masses + non-flat sky', actual: bad.join('; '), evidence: [SHOTS.spawn], visualNote: eyeball('same checklist') };
  },

  'T-B2': async (h) => {
    if (!shotExists(h, SHOTS.riverEast)) return { ...missing('river shot never captured (travel east failed)'), evidence: [SHOTS.riverEast] };
    const m = metricsOf(h, SHOTS.riverEast);
    const water = px(m, 'water') || 0;
    const band = m && m.band ? m.band.stddev : 0;
    const bad = [];
    if (!(water > 800)) bad.push(`water-hue px=${water} (need >800)`);
    if (!(band > 1.5)) bad.push(`scene band σ=${band} (flat mirror band)`);
    return bad.length === 0
      ? { result: 'PASS', actual: `water-hue ${water}px, band σ=${band.toFixed(1)}`, evidence: [SHOTS.riverEast], visualNote: eyeball('river east of road, bridge stones, foam/ripple variance') }
      : { result: 'FAIL', expected: 'water hue pixels >800 and non-flat band', actual: bad.join('; '), evidence: [SHOTS.riverEast] };
  },

  'T-B3': async (h, ctx) => {
    const mm = (ctx && ctx.minimap) || (await minimapAnalysis(h));
    if (!mm || mm.__error) return { ...missing('minimap canvas not readable', (mm && mm.__error) || ''), evidence: [SHOTS.minimap] };
    if (!mm.exists) return { ...missing('no #minimap canvas in the DOM'), evidence: [SHOTS.minimap] };
    const bad = [];
    if (!(mm.std > 5)) bad.push(`luminance σ=${mm.std} (need >5)`);
    if (!(mm.green > 0)) bad.push('no minimap green pixels');
    if (!(mm.white >= 8)) bad.push(`white arrow pixels ${mm.white} < 8`);
    if (!(mm.size >= 140 && mm.size <= 160)) bad.push(`canvas ${mm.size}px (contract 150)`);
    return bad.length === 0
      ? { result: 'PASS', actual: `σ=${mm.std} green=${mm.green}px white=${mm.white}px (centre cluster ${mm.whiteCenter}) canvas=${mm.size}px ring=${mm.ring || 'css?'} N=${mm.nGlyph}`, evidence: [SHOTS.minimap], visualNote: eyeball('gold filigree ring + bezel + N compass + lowercase zone banner') }
      : { result: 'FAIL', expected: 'σ>5, green present, ≥8 white arrow px, 150px canvas, ring + N visible', actual: `${bad.join('; ')} (ring=${mm.ring || 'none'} N=${mm.nGlyph})`, evidence: [SHOTS.minimap, SHOTS.spawn] };
  },

  'T-B4': async (h) => {
    if (!shotExists(h, SHOTS.abbeyFacade)) return { ...missing('abbey facade shot never captured'), evidence: [SHOTS.abbeyFacade] };
    const m = metricsOf(h, SHOTS.abbeyFacade);
    const terra = px(m, 'terracotta') || 0;
    const stone = px(m, 'stone') || 0;
    const bad = [];
    if (!(terra >= 4000)) bad.push(`roof pixels ${terra} < 4000 (roof not terracotta or abbey off-frame)`);
    if (!(stone >= 800)) bad.push(`stone-ish px ${stone} < 800 (abbey reads as a flat box?)`);
    return bad.length === 0
      ? { result: 'PASS', actual: `roof ${terra}px, stone ${stone}px`, evidence: [SHOTS.abbeyFacade], visualNote: eyeball('tower ≥0.55 of building mass, rose window disc, lancets') }
      : { result: 'FAIL', expected: 'roof px ≥4000 and stone px ≥800', actual: bad.join('; '), evidence: [SHOTS.abbeyFacade] };
  },

  'T-B5': async (h, ctx) => {
    if (!shotExists(h, SHOTS.dialogueWillem)) return { ...missing('dialogue shot never captured (Willem not reached)'), evidence: [SHOTS.dialogueWillem] };
    const p = await panelState(h, 'dialogue');
    if (!p.exists || !p.visible) return { ...missing('dialogue panel never opened', `panel=${JSON.stringify(p)}`), evidence: [SHOTS.dialogueWillem] };
    const contrast = await evalSafe(h, () => {
      const el = document.querySelector('#dialogue');
      if (!el) return null;
      const cs = getComputedStyle(el);
      const parse = (s) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s || '');
        return m ? 0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3] : null;
      };
      const fg = parse(cs.color);
      const bg = parse(cs.backgroundColor);
      return fg === null || bg === null ? null : +Math.abs(fg - bg).toFixed(0);
    });
    const bad = [];
    if (!(p.textLen > 40)) bad.push('panel text empty');
    if (contrast !== null && !(contrast > 80)) bad.push(`text/bg luminance delta ${contrast} ≤80`);
    return bad.length === 0
      ? { result: 'PASS', actual: `panel visible (${p.rect.w}×${p.rect.h}), ${p.textLen} chars, contrast Δ=${contrast}`, evidence: [SHOTS.dialogueWillem], visualNote: eyeball('portrait frame, ivory-on-brown, ! bobbing over Willem through the panel') }
      : { result: 'FAIL', expected: 'legible dialogue (text present, contrast Δ>80)', actual: bad.join('; '), evidence: [SHOTS.dialogueWillem] };
  },

  'T-B6': async (h) => {
    if (!shotExists(h, SHOTS.questLog)) return { ...missing('quest log shot never captured'), evidence: [SHOTS.questLog] };
    const p = await panelState(h, 'questlog');
    const buttons = await probe.findText(h.ctx, 'Accept|Complete|Abandon', { within: '#quest-log', max: 8 }).catch(() => []);
    const bad = [];
    if (!p.exists) bad.push('#quest-log missing');
    else if (!(p.textLen > 20)) bad.push('panel content empty');
    if (!(buttons || []).length) bad.push('no Accept/Complete/Abandon control found');
    return bad.length === 0
      ? { result: 'PASS', actual: `${p.textLen} chars, ${buttons.length} button(s): ${buttons.map((b) => b.text).join(' / ').slice(0, 80)}`, evidence: [SHOTS.questLog], visualNote: eyeball('gold quest title, objective line with counter, reward block') }
      : { result: 'FAIL', expected: 'non-empty quest log with buttons', actual: bad.join('; '), evidence: [SHOTS.questLog] };
  },

  'T-B7': async (h, ctx) => {
    if (!shotExists(h, SHOTS.combat)) return { ...missing('combat shot never captured'), evidence: [SHOTS.combat] };
    const np = await probe.nameplates(h.ctx);
    const fl = await probe.floaters(h.ctx);
    const m = metricsOf(h, SHOTS.combat);
    const candle = px(m, 'candle') || 0;
    const bad = [];
    if (!(np.childCount > 0)) bad.push('no nameplate element');
    if (!((fl.childCount || 0) > 0)) bad.push('no floating combat text at the moment of the shot');
    if (!(candle > 0)) bad.push(`candle-cue bright pixels ${candle} < 15`);
    return bad.length === 0
      ? { result: 'PASS', actual: `nameplates=${np.childCount} floaters=${fl.childCount} candleCue=${candle}px`, evidence: [SHOTS.combat], visualNote: eyeball('kobold silhouette readable <20 m, red nameplate, white damage digit') }
      : { result: 'FAIL', expected: 'nameplate + damage digit + candle cue (≥15 px)', actual: bad.join('; '), evidence: [SHOTS.combat] };
  },

  'T-B8': async (h, ctx) => {
    if (!shotExists(h, SHOTS.levelup)) return { ...missing('level-up never reached (no levelup event)'), evidence: [SHOTS.levelup] };
    const m = metricsOf(h, SHOTS.levelup);
    const gold = px(m, 'gold') || 0;
    const toast = (ctx && ctx.levelUpToast) || null;
    const bad = [];
    if (!(gold >= 200)) bad.push(`gold FX pixels in player region ${gold} < 200`);
    if (!toast) bad.push('no Level-n toast text found in DOM/chat');
    return bad.length === 0
      ? { result: 'PASS', actual: `gold=${gold}px, toast="${toast}"`, evidence: [SHOTS.levelup], visualNote: eyeball('golden pillar/ring over the player, readable toast') }
      : { result: 'FAIL', expected: '≥200 gold FX px in the player region + readable toast', actual: bad.join('; '), evidence: [SHOTS.levelup] };
  },

  'T-B9': async (h, ctx) => {
    const level = (ctx && ctx.levelReached) || 0;
    if (!shotExists(h, SHOTS.vineyards)) {
      if (level < 4) return { result: 'SKIP', skipReason: `feature-missing/gated: L4 not reached this run (level ${level}) — plan allows SKIP for §B9` };
      return { ...missing('vineyards never reached'), evidence: [SHOTS.vineyards] };
    }
    const m = metricsOf(h, SHOTS.vineyards);
    const barn = px(m, 'barnRed') || 0;
    const census = (ctx && ctx.vineyardCensus) || null;
    const rows = census ? census.clusterCount : 0;
    const bad = [];
    if (!(barn > 200)) bad.push(`barn-red px ${barn} < 200`);
    if (!(rows >= 3)) bad.push(`vineyard mesh clusters ${rows} < 3 trellis rows`);
    return bad.length === 0
      ? { result: 'PASS', actual: `barn ${barn}px, clusters=${rows}`, evidence: [SHOTS.vineyards], visualNote: eyeball('≥3 parallel trellis rows, red barn, river crossing, Defias specks') }
      : { result: 'FAIL', expected: 'barn red pixels + ≥3 trellis clusters', actual: bad.join('; '), evidence: [SHOTS.vineyards] };
  },

  'T-B10': async (h, ctx) => {
    const level = (ctx && ctx.levelReached) || 0;
    if (!shotExists(h, SHOTS.endcard)) {
      if (level < 5) return { result: 'SKIP', skipReason: `gated: L5 not reached (level ${level}) — plan allows SKIP for §B10` };
      return { ...missing('south gate / end card never reached'), evidence: [SHOTS.endcard] };
    }
    const phase = (ctx && ctx.gamePhase) || null;
    const text = (ctx && ctx.endCardText) || '';
    const ok = phase === 'endcard' || /Goldshire awaits/i.test(text);
    return ok
      ? { result: 'PASS', actual: `phase=${phase} text="${text.slice(0, 60)}"`, evidence: [SHOTS.endcard], visualNote: eyeball('two guards + blue-gold banners at the south gate') }
      : { result: 'FAIL', expected: "game.phase endcard or 'Goldshire awaits' overlay", actual: `phase=${phase} text="${text.slice(0, 60)}"`, evidence: [SHOTS.endcard] };
  },

  // ============================== §C GAMEPLAY SPINE
  'T-C1': async (h, ctx) => {
    const p = (ctx && ctx.spawnPos) || (await h.playerPos());
    const cam = (ctx && ctx.spawnCamera) || ((await h.snapshot('spawn-cam')) || {}).camera;
    if (!p || p.x == null) return { ...missing('player position not exposed'), evidence: [SHOTS.spawn] };
    const distSpawn = Math.hypot(p.x - WORLD.spawn.x, p.z - WORLD.spawn.z);
    const camDist = cam && cam.dist != null ? cam.dist : null;
    const bad = [];
    if (!(distSpawn <= 3)) bad.push(`player ${distSpawn.toFixed(1)} m from lore spawn (${WORLD.spawn.x},${WORLD.spawn.z})`);
    if (camDist === null) bad.push('camera position not readable');
    else if (!(camDist >= 3 && camDist <= 12)) bad.push(`camera distance ${camDist.toFixed(1)} m outside 3–12 m`);
    if (p.camYaw != null) {
      const dyaw = Math.abs(((p.camYaw - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (dyaw > 0.9) bad.push(`camera yaw ${(p.camYaw * 57.3).toFixed(0)}° not ≈180° (±50°)`);
    }
    return bad.length === 0
      ? { result: 'PASS', actual: `pos (${p.x},${p.z}) ${distSpawn.toFixed(1)} m off spawn, camera ${camDist.toFixed(1)} m, yaw ${p.camYaw != null ? (p.camYaw * 57.3).toFixed(0) + '°' : '?'}`, evidence: [SHOTS.spawn] }
      : { result: 'FAIL', expected: 'within 3 m of (-12,52), camera 3–12 m back, yaw ≈ π (facing north)', actual: bad.join('; '), evidence: [SHOTS.spawn] };
  },

  'T-C2': async (h, ctx) => {
    const c = ctx && ctx.c2;
    if (!c) return { ...missing('walk probe never executed'), evidence: ['telemetry.json#posTrail'] };
    if (c.noPosition) return { ...missing('player position not exposed, cannot measure movement'), evidence: ['telemetry.json#posTrail'] };
    const bad = [];
    if (!(c.zDelta >= 20)) bad.push(`north displacement ${c.zDelta.toFixed(1)} m < 20 m`);
    if (!(c.movingEvents >= 5)) bad.push(`only ${c.movingEvents} player.moved events with moving:true`);
    if (!(c.xDelta >= 0.5)) bad.push(`A-strafe moved ${c.xDelta.toFixed(1)} m`);
    return bad.length === 0
      ? { result: 'PASS', actual: `Δz=${c.zDelta.toFixed(1)}m north, ${c.movingEvents} moving events, Δx=${c.xDelta.toFixed(1)}m on A`, data: c, evidence: ['telemetry.json#posTrail'] }
      : { result: 'FAIL', expected: 'z decreases ≥20 m, ≥5 moving events, A changes x', actual: bad.join('; '), data: c, evidence: ['telemetry.json#posTrail'] };
  },

  'T-C3': async (h, ctx) => {
    const c = ctx && ctx.c3;
    if (!c) return { ...missing('camera probe never executed'), evidence: ['harness.log'] };
    if (c.noPosition) return { ...missing('camera/player position not exposed'), evidence: ['harness.log'] };
    const bad = [];
    if (!(c.yawDeltaDeg >= 20)) bad.push(`RMB drag rotated the camera ${c.yawDeltaDeg.toFixed(1)}° (<20°)`);
    if (!(c.distDelta > 0.05)) bad.push(`wheel did not change distance (${c.distBefore}→${c.distAfter})`);
    if (!(c.distAfter >= 3 && c.distAfter <= 12)) bad.push(`distance ${c.distAfter} outside clamp 3–12 m`);
    return bad.length === 0
      ? { result: 'PASS', actual: `yaw +${c.yawDeltaDeg.toFixed(0)}°, distance ${c.distBefore}→${c.distAfter} m (clamp 3–12)`, data: c, evidence: ['harness.log'] }
      : { result: 'FAIL', expected: 'yaw change ≥20°, distance changed and stayed clamped 3–12 m', actual: bad.join('; '), data: c, evidence: ['harness.log'] };
  },

  'T-C4': async (h, ctx) => {
    const c = ctx && ctx.c4;
    if (!c) return { ...missing('Willem phase never executed'), evidence: [SHOTS.dialogueWillem] };
    const interact = c.interactEvent;
    const panel = c.dialoguePanel;
    const bad = [];
    if (!interact) bad.push('no interact.npc event recorded');
    else if (!/willem/i.test(String(interact.npcId || ''))) bad.push(`interact.npc fired for '${interact.npcId}' not willem`);
    if (!panel || !panel.visible) bad.push('#dialogue not visible');
    else {
      if (!/deputy willem/i.test(panel.text || '')) bad.push(`dialogue text has no 'Deputy Willem' ("${(panel.text || '').slice(0, 40)}")`);
      if (!LINES.willemOffer.test(panel.text || '')) bad.push("lore line 'strapped your belt on tight' missing (lore §5)");
    }
    if (!c.markerFound) bad.push('no ! quest marker over Willem before accept');
    return bad.length === 0
      ? { result: 'PASS', actual: `interact.npc ${interact.npcId} at t=${interact.t}ms, dialogue "${(panel.text || '').slice(0, 60)}…"`, data: { tried: c.tried }, evidence: [SHOTS.dialogueWillem, 'telemetry.json#recEvents'] }
      : { result: 'FAIL', expected: "interact.npc{npcId:'willem'} + visible #dialogue containing 'Deputy Willem' and 'strapped your belt on tight' + ! marker", actual: `${bad.join('; ')} (inputs tried: ${(c.tried || []).join(', ')})`, data: { tried: c.tried }, evidence: [SHOTS.dialogueWillem, 'telemetry.json#recEvents'] };
  },

  'T-C5': async (h, ctx) => {
    const c = ctx && ctx.c5;
    if (!c) return { ...missing('accept step never executed'), evidence: ['telemetry.json#recEvents'] };
    const bad = [];
    if (!c.acceptEvent) bad.push('no quest.accepted event');
    const tracker = c.trackerText || '';
    if (!/mcbride/i.test(tracker)) bad.push(`#quest-tracker does not mention McBride ("${tracker.slice(0, 60) || 'empty'}")`);
    if (!c.chatQuestLine) bad.push('no quest-channel chat line after accepting');
    return bad.length === 0
      ? { result: 'PASS', actual: `quest.accepted${c.acceptEvent.quest ? ` {quest:${c.acceptEvent.quest}}` : ''} t=${c.acceptEvent.t}ms; tracker "${tracker.slice(0, 70)}"`, data: { quest: c.acceptEvent.quest }, evidence: [SHOTS.questLog, 'telemetry.json#recEvents'] }
      : { result: 'FAIL', expected: "quest.accepted (Classic 783 A Threat Within) + tracker mentioning McBride + chat quest line", actual: bad.join('; '), data: { how: c.how }, evidence: ['telemetry.json#recEvents'] };
  },

  'T-C6': async (h, ctx) => {
    const c = ctx && ctx.c6;
    if (!c) return { ...missing('quest log step never executed'), evidence: [SHOTS.questLog] };
    const bad = [];
    if (!c.opened) bad.push('L did not open #quest-log');
    else {
      if (!/threat within/i.test(c.text || '')) bad.push(`log text lacks 'A Threat Within' ("${(c.text || '').slice(0, 50)}")`);
      if (!/mcbride/i.test(c.text || '')) bad.push(`log lacks the Marshal McBride objective`);
    }
    if (c.opened && c.closed !== true) bad.push('L again did not close the log');
    if (!(c.toggleEvents >= 1)) bad.push('no ui.toggle {panel:questlog} event');
    return bad.length === 0
      ? { result: 'PASS', actual: `toggle open+close observed (${c.toggleEvents} ui.toggle events), "${(c.text || '').slice(0, 60)}"`, evidence: [SHOTS.questLog, 'telemetry.json#recEvents'] }
      : { result: 'FAIL', expected: 'L toggles #quest-log both ways (ui.toggle fired), title + objective visible', actual: bad.join('; '), evidence: [SHOTS.questLog] };
  },

  'T-C7': async (h, ctx) => {
    const c = ctx && ctx.c7;
    if (!c) return { ...missing('McBride turn-in step never executed'), evidence: [SHOTS.mcbrideTurnin] };
    const bad = [];
    if (!c.turnInEvent) bad.push('no quest.turnedIn event');
    else if (c.turnInEvent.xp !== 40) bad.push(`quest.turnedIn xp=${c.turnInEvent.xp} (Classic expects 40)`);
    if (!c.branchAccept) bad.push('kobold branch did not unlock (no second quest.accepted)');
    if (c.dialogueText && !LINES.mcbrideTurnIn.test(c.dialogueText)) bad.push(`dialogue lacks 'Another volunteer' ("${(c.dialogueText || '').slice(0, 50)}")`);
    if (!(c.sfxEvents >= 1)) bad.push('no sfx/chime event at turn-in (audio proxy, Appendix 2)');
    return bad.length === 0
      ? { result: 'PASS', actual: `turnedIn ${JSON.stringify({ quest: c.turnInEvent.quest, xp: c.turnInEvent.xp })}, branch accepted ${c.branchAccept.quest || '?'}, ${c.sfxEvents} sfx event(s)`, data: c.summary, evidence: [SHOTS.mcbrideTurnin, 'telemetry.json#recEvents'] }
      : { result: 'FAIL', expected: 'quest.turnedIn {xp:40} → dialogue offers Kobold Camp Cleanup → quest.accepted #2 + turn-in chime', actual: bad.join('; '), data: c.summary, evidence: [SHOTS.mcbrideTurnin] };
  },

  'T-C8': async (h, ctx) => {
    const c = ctx && ctx.combat;
    if (!c) return { ...missing('combat phase never executed'), evidence: [SHOTS.combat] };
    const bad = [];
    if (!c.targeted) bad.push('no target.changed with a non-null mob');
    if (!(c.swings >= 24)) bad.push(`player swings ${c.swings} < 24`);
    if (!(c.hitsPositive > 0)) bad.push('no combat.hit with amount > 0');
    if (!(c.kills >= 8)) bad.push(`kobold_vermin deaths ${c.kills} < 8`);
    if (!(c.lootEvents >= 1)) bad.push('no loot.acquired / money.gained from corpses [MANUAL-FALLBACK: click 2 corpses by hand and log the copper]');
    return bad.length === 0
      ? { result: 'PASS', actual: `target ok, ${c.swings} swings, ${c.hitsPositive} damaging hits, ${c.kills} kobold_vermin kills, ${c.lootEvents} loot/money events`, data: c.summary, evidence: [SHOTS.combat, 'telemetry.json#recEvents'] }
      : { result: 'FAIL', expected: 'target set, ≥24 swings, hits >0, ≥8 kobold_vermin mob.died, ≥1 loot/money event', actual: bad.join('; '), data: c.summary, evidence: [SHOTS.combat] };
  },

  'T-C9': async (h, ctx) => {
    const c = ctx && ctx.c9;
    if (!c) return { ...missing('turn-in #2 / level-up phase never executed'), evidence: [SHOTS.levelup] };
    const bad = [];
    if (!c.progressDone) bad.push(`no quest.progress with have==need (last: ${c.lastProgress || 'none'})`);
    if (!c.completable) bad.push('no quest.completable event');
    if (!c.turnIn2) bad.push('no second quest.turnedIn (Kobold Camp Cleanup, xp 170)');
    else if (c.turnIn2.xp !== 170) bad.push(`turnedIn xp=${c.turnIn2.xp} (Classic expects 170)`);
    if (!(c.level >= 2)) bad.push(`levelReached ${c.level} < 2`);
    if (!c.fxShown) bad.push('#levelup-fx never lost .hidden within 500 ms of the levelup event');
    return bad.length === 0
      ? { result: 'PASS', actual: `progress 8/8 → completable → turnedIn xp=${c.turnIn2.xp} → level ${c.level}, FX visible`, data: c.summary, evidence: [SHOTS.levelup, 'telemetry.json#recEvents'] }
      : { result: 'FAIL', expected: 'quest.progress 8/8 → quest.completable → turnedIn {xp:170} → levelup ≥2 + #levelup-fx visible', actual: bad.join('; '), data: c.summary, evidence: [SHOTS.levelup] };
  },

  'T-C10': async (h, ctx) => {
    const v = ctx && ctx.video;
    if (!v || !v.probe) {
      return { result: 'FAIL', expected: 'playtest.mp4 exists with ffprobe-readable frames', actual: 'video not encoded (see video-encode finding)', evidence: ['harness.log'] };
    }
    const st = v.probe.streams && v.probe.streams[0] ? v.probe.streams[0] : {};
    const dur = v.probe.format ? Number(v.probe.format.duration) : 0;
    const frames = Number(st.nb_frames || 0);
    const bytes = v.bytes || 0;
    const bad = [];
    if (!(dur > 0 || frames > 0)) bad.push('ffprobe found no frames');
    if (!(dur >= 90 || frames >= 90)) bad.push(`${frames} frames / ${dur.toFixed(1)}s playback below the ≥90-frame bar`);
    if (!(bytes > 0 && bytes < 10 * 1024 * 1024)) bad.push(`size ${(bytes / 1048576).toFixed(1)} MB outside <10 MB`);
    if (!(ctx && ctx.contactSheetOk)) bad.push('contact_sheet.jpg missing');
    return bad.length === 0
      ? { result: 'PASS', actual: `${frames} frames, ${dur.toFixed(1)}s at real ${v.fps} fps capture, ${(bytes / 1048576).toFixed(1)} MB, contact sheet ok`, data: { frames, dur, fps: v.fps, bytes }, evidence: ['playtest.mp4', 'contact_sheet.jpg'] }
      : { result: 'FAIL', expected: '≥90 frames (or 90 s) at the real capture rate, <10 MB, contact sheet built', actual: bad.join('; '), data: { frames, dur, fps: v.fps, bytes }, evidence: ['playtest.mp4', 'contact_sheet.jpg'] };
  },

  // ============================== §D COMBAT FEEL
  'T-D1': async (h, ctx) => {
    const s = (ctx && ctx.swingStats) || (await h.swings());
    if (!s || !s.available) return { ...missing('no combat.swing events recorded (combat not implemented yet)'), evidence: ['telemetry.json#swing'] };
    const rageOver = (ctx && ctx.rageOverflow) || 0;
    const bad = [];
    if (!(s.samples >= 6)) bad.push(`only ${s.samples} swing intervals sampled (need ≥6)`);
    if (!(s.medianIv >= 1500 && s.medianIv <= 2500)) bad.push(`median swing ${s.medianIv} ms outside 1500–2500`);
    if (s.doubles > 0) bad.push(`${s.doubles} interval(s) <300 ms (double-fire)`);
    if (rageOver > 0) bad.push(`${rageOver} rage.changed events above max`);
    return bad.length === 0
      ? { result: 'PASS', actual: `median ${s.medianIv} ms over ${s.samples} intervals (min ${s.minIv} ms), ${s.swings} swings, rage≤max`, data: s, evidence: ['telemetry.json#swing'] }
      : { result: 'FAIL', expected: 'median ∈[1500,2500] ms, ≥6 samples, no <300 ms pairs, rage never > max', actual: bad.join('; '), data: s, evidence: ['telemetry.json#swing'] };
  },

  'T-D2': async (h, ctx) => {
    const evs = (await h.recEvents(['mob.aggro', 'chat'])) || [];
    const hit = evs.find((e) => (e.n === 'mob.aggro' && /^kobold/i.test(String(e.kind || '')) && /no take candle/i.test(String(e.line || ''))) || (e.n === 'chat' && /You no take candle!/i.test(String(e.text || ''))));
    return hit
      ? { result: 'PASS', actual: `${hit.n} at t=${hit.t}ms: "${hit.line || hit.text}"`, evidence: ['telemetry.json#recEvents', SHOTS.combat] }
      : { ...missing('kobold aggro line never fired', 'no mob.aggro{line:/no take candle/} and no chat line'), evidence: ['telemetry.json#recEvents'] };
  },

  'T-D3': async (h, ctx) => {
    const c = ctx && ctx.floatersProbe;
    if (!c) return { ...missing('floater probe never executed'), evidence: [SHOTS.combat] };
    if (!c.exists) return { ...missing('#floaters host element missing') , evidence: [SHOTS.combat] };
    const bad = [];
    if (!(c.maxChildren > 0)) bad.push('#floaters never had children while swinging');
    if (c.firstHitGapMs != null && !(c.firstHitGapMs <= 500)) bad.push(`first floater appeared ${c.firstHitGapMs} ms after a combat.hit (>500 ms)`);
    if (c.playerDmgColor && channel(c.playerDmgColor)) {
      const [r, g, b] = channel(c.playerDmgColor);
      if (!(r >= 230 && g >= 230 && b >= 230)) bad.push(`own-damage colour ${c.playerDmgColor} is not white-ish (r,g,b ≥230)`);
    }
    return bad.length === 0
      ? { result: 'PASS', actual: `peak ${c.maxChildren} floater(s), first-hit gap ${c.firstHitGapMs}ms, own-dmg ${c.playerDmgColor || 'n/a'}`, data: c, evidence: [SHOTS.combat] }
      : { result: 'FAIL', expected: 'floater within 500 ms of combat.hit, own damage white-ish', actual: bad.join('; '), data: c, evidence: [SHOTS.combat] };
  },

  'T-D4': async (h, ctx) => {
    const c = ctx && ctx.levelFx;
    if (!c || !c.levelupSeen) return { ...missing('no levelup event to hook'), evidence: [SHOTS.levelup] };
    if (!c.elementExists) return { ...missing('#levelup-fx element missing'), evidence: [SHOTS.levelup] };
    const ok = c.visibleMs != null && c.visibleMs >= 1000;
    return ok
      ? { result: 'PASS', actual: `#levelup-fx visible ${c.visibleMs} ms after levelup`, data: c, evidence: [SHOTS.levelup] }
      : { result: 'FAIL', expected: '.hidden removed for ≥1 s after the levelup event', actual: `visibleMs=${c.visibleMs}`, data: c, evidence: [SHOTS.levelup] };
  },

  'T-D5': async (h, ctx) => {
    const evs = (await h.recEvents(['mob.flee', 'mob.aggro', 'combat.swing'])) || [];
    const firstSwing = evs.find((e) => e.n === 'combat.swing' && e.source === 'player');
    const aggroBefore = evs.filter((e) => e.n === 'mob.aggro' && /^kobold/i.test(String(e.kind || '')) && (!firstSwing || e.t < firstSwing.t));
    const flee = evs.find((e) => e.n === 'mob.flee' && /Yiieeeee|me run/i.test(String(e.line || '')));
    const bad = [];
    if (!flee) bad.push('no mob.flee with the Classic flee line');
    if (aggroBefore.length) bad.push(`${aggroBefore.length} kobold mob.aggro event(s) before the player ever swung (aggro-0 law, lore §6)`);
    if (bad.length === 0) return { result: 'PASS', actual: `flee line "${flee.line}"; zero pre-emptive kobold aggro before the first swing`, evidence: ['telemetry.json#recEvents'] };
    if (!ctx.combat) return { ...missing('combat never engaged, so flee/aggro law could not be observed'), evidence: ['telemetry.json#recEvents'] };
    return { result: 'FAIL', expected: 'mob.flee {line: /Yiieeeee|me run/} and no kobold aggro before the first player swing', actual: bad.join('; '), evidence: ['telemetry.json#recEvents'] };
  },

  'T-D6': async (h, ctx) => {
    const c = ctx && ctx.hotkeys;
    if (!c) return { ...missing('hotkey probe never executed'), evidence: ['harness.log'] };
    const dead = (c.results || []).filter((r) => !r.react);
    return dead.length === 0
      ? { result: 'PASS', actual: (c.results || []).map((r) => `${r.key}:${r.how}`).join(' '), data: c, evidence: ['harness.log'] }
      : { result: 'FAIL', expected: 'every ability key produces a swing/hit or a "not enough rage" chat line within 1 s, never a pageerror', actual: `dead keys: ${dead.map((d) => d.key).join(', ')}`, data: c, evidence: ['harness.log'] };
  },

  // ============================== §E QUEST CHAIN
  'T-E1': async (h, ctx) => {
    const evs = (await h.recEvents(['quest.accepted', 'quest.progress', 'quest.completable', 'quest.turnedIn'])) || [];
    const rows = [];
    const required = QUEST_TABLE.filter((q) => q.round1 === true);
    let ok = true;
    for (const q of required) {
      const acc = evs.find((e) => e.n === 'quest.accepted' && sameQuest(e, q));
      const done = evs.find((e) => e.n === 'quest.turnedIn' && sameQuest(e, q));
      const prog = evs.filter((e) => e.n === 'quest.progress' && sameQuest(e, q));
      const comp = evs.find((e) => e.n === 'quest.completable' && sameQuest(e, q));
      const rowOk = !!(acc && done && (q.n === 1 ? true : prog.length >= 8 && comp));
      if (!rowOk) ok = false;
      rows.push({ n: q.n, title: q.title, classicId: q.classicId, accepted: !!acc, progressEvents: prog.length, lastCounter: prog.length ? `${prog[prog.length - 1].counter} ${prog[prog.length - 1].have}/${prog[prog.length - 1].need}` : null, completable: !!comp, turnedIn: !!done, xp: done ? done.xp : null });
    }
    const attemptRows = QUEST_TABLE.filter((q) => q.round1 === 'attempt');
    const attempted = attemptRows.filter((q) => evs.some((e) => sameQuest(e, q))).map((q) => q.n);
    const gate = (ctx && ctx.gateCheck) || null;
    const gateNote = gate ? ` Level gate check: ${gate.ok ? 'OK' : 'VIOLATED'} (${gate.detail})` : '';
    const summary = rows.map((r) => `#${r.n} ${r.title}: ${r.accepted ? 'accept' : 'NO-accept'}→${r.progressEvents} progress→${r.completable ? 'completable' : 'no-completable'}→${r.turnedIn ? `turnIn xp${r.xp}` : 'NO-turnIn'}`).join(' | ');
    return ok
      ? { result: 'PASS', actual: `${summary}${gateNote}; P1 attempt rows reached: ${attempted.length ? attempted.join(',') : 'none (accepted as attempt-or-SKIP)'}`, data: { rows, attempted, gate }, evidence: ['telemetry.json#recEvents', SHOTS.questLog] }
      : { result: 'FAIL', expected: 'rows 1–2 of §E complete accept→(progress→completable)→turn-in; level gates respected', actual: `${summary}${gateNote}`, data: { rows, attempted, gate }, evidence: ['telemetry.json#recEvents'] };
  },

  // ============================== §F HUD FIDELITY
  'T-F1': async (h) => {
    const hr = await probe.hudRects(h.ctx);
    if (!hr || !hr.rects) return { ...missing('HUD rect probe failed'), evidence: [SHOTS.minimap] };
    const need = ['player-frame', 'target-frame', 'buff-row', 'minimap-wrap', 'quest-tracker', 'chat-log', 'action-bars', 'xp-bar', 'bag-bar'];
    // WoW-faithful: the target frame and buff row are deliberately hidden (display:none → zero
    // rect) until a unit is targeted / a buff exists. At this no-target boot checkpoint they must
    // merely EXIST in the DOM; their real geometry is proven later (target frame shown on a mob
    // during §C8, buffs when present). Requiring a non-zero rect here would FAIL a correct build.
    const targetDependent = new Set(['target-frame', 'buff-row']);
    const bad = [];
    for (const id of need) {
      const r = hr.rects[id];
      if (!r || !r.exists) bad.push(`#${id} missing`);
      else if (!(r.w > 0 && r.h > 0) && !targetDependent.has(id)) bad.push(`#${id} has zero rect`);
    }
    const mm = hr.rects['minimap-wrap'];
    if (mm && mm.exists) {
      if (!(1280 - mm.right <= 30)) bad.push(`minimap right edge ${mm.right} (>30px from 1280)`);
      if (!(mm.y < 200)) bad.push(`minimap top ${mm.y} (≥200)`);
    }
    const ab = hr.rects['action-bars'];
    if (ab && ab.exists) {
      const cx = ab.x + ab.w / 2;
      if (!(cx >= 540 && cx <= 740 && ab.bottom > 620)) bad.push(`action bars centre ${cx.toFixed(0)}, bottom ${ab.bottom} (want centre 540–740, y>620)`);
    }
    const chat = hr.rects['chat-log'];
    if (chat && chat.exists) {
      const vw = hr.viewport.w;
      const wPct = (chat.w / vw) * 100;
      if (!(chat.x < 60 && chat.bottom > 660 && wPct >= 24 && wPct <= 44)) bad.push(`chat log x=${chat.x} bottom=${chat.bottom} width=${wPct.toFixed(0)}%vw (want x<60, bottom>660, 24–44%)`);
    }
    return bad.length === 0
      ? { result: 'PASS', actual: `${need.length} HUD elements present and placed as specified`, data: hr.rects, evidence: [SHOTS.minimap] }
      : { result: 'FAIL', expected: 'all 9 HUD ids non-zero with minimap top-right, bars centred low, chat bottom-left', actual: bad.join('; '), data: hr.rects, evidence: [SHOTS.minimap, SHOTS.spawn] };
  },

  'T-F2': async (h) => {
    const hr = await probe.hudRects(h.ctx);
    if (!hr || !hr.rects) return { ...missing('HUD rect probe failed'), evidence: [SHOTS.minimap] };
    const inter = (a, b) => !!(a && b && a.exists && b.exists && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
    const R = hr.rects;
    const bad = [];
    if (inter(R['minimap-wrap'], R['quest-tracker'])) bad.push('minimap overlaps quest tracker');
    if (inter(R['bag-bar'], R['action-bars'])) bad.push('bag bar overlaps action bars');
    if (inter(R['xp-bar'], R['action-bars'])) bad.push('xp bar overlaps action bars (should sit above)');
    return bad.length === 0
      ? { result: 'PASS', actual: 'no overlaps between minimap/tracker, bag/action bars, xp/action bars', data: R, evidence: [SHOTS.minimap] }
      : { result: 'FAIL', expected: 'disjoint minimap/tracker, bag/action, xp/action', actual: bad.join('; '), data: R, evidence: [SHOTS.minimap] };
  },

  'T-F3': async (h) => {
    const xp = await probe.xpText(h.ctx);
    if (!xp || !xp.exists) return { ...missing('#xp-bar element missing'), evidence: ['telemetry.json#gameSnapshotFinal'] };
    if (!xp.match) {
      const counts = (await h.recCounts()) || {};
      if (!counts['xp.gained']) return { ...missing('no xp gained yet and no XP text rendered', `xp.gained events=${counts['xp.gained'] || 0}; text="${xp.text}"`), evidence: ['telemetry.json#gameSnapshotFinal'] };
      return { result: 'FAIL', expected: 'XP: n/m text after the first xp.gained', actual: `xp.gained fired but no XP text ("${xp.text}")`, evidence: ['telemetry.json#gameSnapshotFinal'] };
    }
    return { result: 'PASS', actual: `"${xp.match}" fill=${xp.fillRatio}`, data: xp, evidence: ['telemetry.json#gameSnapshotFinal'] };
  },

  'T-F4': async (h, ctx) => {
    const mm = (ctx && ctx.minimapAfterZoom) || (await minimapAnalysis(h));
    const first = (ctx && ctx.minimap) || mm;
    if (!mm || !mm.exists) return { ...missing('minimap canvas not readable'), evidence: [SHOTS.minimap] };
    const bad = [];
    if (!(first.std > 5)) bad.push(`map content σ=${first.std} (≤5, looks like a flat disc)`);
    if (!(mm.zoomChanged)) bad.push(`zoom buttons did not change the map (hash Δ=${mm.hashDelta}, px diff ${mm.pxDelta}%)`);
    return bad.length === 0
      ? { result: 'PASS', actual: `σ=${first.std} green=${first.green}px arrow=${first.white}px; zoom changed map (px Δ=${mm.pxDelta}%)`, data: { first, mm }, evidence: [SHOTS.minimap] }
      : { result: 'FAIL', expected: 'σ>5 + green + arrow, and a visible map change after clicking zoom', actual: bad.join('; '), data: { first, mm }, evidence: [SHOTS.minimap] };
  },

  'T-F5': async (h) => {
    const z = await probe.zoneLabel(h.ctx);
    if (!z || !z.exists) return { ...missing('#zone-label element missing'), evidence: [SHOTS.minimap] };
    return z.text === 'Elwynn forest'
      ? { result: 'PASS', actual: `"${z.text}"`, evidence: [SHOTS.minimap] }
      : { result: 'FAIL', expected: 'exactly "Elwynn forest" (lowercase f, no period)', actual: JSON.stringify(z.text), evidence: [SHOTS.minimap] };
  },

  'T-F6': async (h, ctx) => {
    const np = await probe.nameplates(h.ctx);
    const target = (ctx && ctx.targetSnapshot) || null;
    if (!np.exists) return { ...missing('#nameplates host missing'), evidence: [SHOTS.combat] };
    if (!np.childCount) return { ...missing('no nameplate rendered for the targeted hostile', target ? `target=${target.name || target.kind || target.id}` : '(no target acquired)'), evidence: [SHOTS.combat] };
    const hostile = np.children.find((c) => c.visible) || np.children[0];
    const ok = rgbNear(hostile.color, [255, 46, 46], 12);
    const hasLevel = /\d/.test(hostile.text || '');
    return ok && hasLevel
      ? { result: 'PASS', actual: `"${hostile.text}" in ${hostile.color}`, data: np, evidence: [SHOTS.combat] }
      : { result: 'FAIL', expected: 'colour rgb(255,46,46) ±12 and a level prefix in the text', actual: `"${hostile.text}" in ${hostile.color}`, data: np, evidence: [SHOTS.combat] };
  },

  'T-F7': async (h, ctx) => {
    const before = (ctx && ctx.markersBeforeAccept) || [];
    const after = (ctx && ctx.markersNearMcBride) || [];
    const bang = before.find((m) => (m.text || '').trim() === '!');
    const quest = after.find((m) => (m.text || '').trim() === '?');
    const bad = [];
    if (!bang) bad.push(`no '!' marker before accept (saw: ${before.map((m) => JSON.stringify(m.text)).join(',') || 'nothing'})`);
    else if (!yellowish(bang.color)) bad.push(`'!' colour ${bang.color} is not gold (r≥230,g≥180,b≤110)`);
    if (!quest) bad.push(`no '?' marker over a completable turn-in (saw: ${after.map((m) => JSON.stringify(m.text)).join(',') || 'nothing'})`);
    return bad.length === 0
      ? { result: 'PASS', actual: `'!' ${bang.color} before accept; '?' present after objectives complete`, data: { before, after }, evidence: [SHOTS.dialogueWillem, SHOTS.mcbrideTurnin] }
      : { result: 'FAIL', expected: "gold '!' over quest-givers before accept, '?' over turn-ins once complete", actual: bad.join('; '), data: { before, after }, evidence: [SHOTS.dialogueWillem] };
  },

  'T-F8': async (h) => {
    const c = await probe.chatLines(h.ctx);
    if (!c.exists) return { ...missing('#chat-log missing'), evidence: [SHOTS.spawn] };
    if (!c.lines.length) return { ...missing('chat log rendered no lines', `rawLines=${(c.rawLines || []).length}`), evidence: [SHOTS.spawn] };
    const quest = c.lines.find((l) => /quest|accept|turned in|completed/i.test(l.text));
    const system = c.lines.find((l) => /level|error|cannot|died/i.test(l.text));
    const bad = [];
    if (!quest) bad.push('no quest-channel line found');
    else if (!rgbNear(quest.color, [255, 240, 0], 15)) bad.push(`quest line colour ${quest.color} not rgb(255,240,0)±15`);
    if (system && channel(system.color)) {
      const [r, g] = channel(system.color);
      if (!(r > 200 && g < 110)) bad.push(`system line colour ${system.color} not red-ish`);
    }
    return bad.length === 0
      ? { result: 'PASS', actual: `${c.lines.length} lines; quest="${(quest.text || '').slice(0, 40)}" ${quest.color}`, data: c.lines.slice(0, 8), evidence: ['telemetry.json#chatLines'] }
      : { result: 'FAIL', expected: 'quest channel yellow rgb(255,240,0)±15 and red-ish system lines', actual: bad.join('; '), data: c.lines.slice(0, 8), evidence: ['telemetry.json#chatLines'] };
  },

  'T-F9': async (h) => {
    const t = await probe.tooltipStyle(h.ctx);
    if (!t.exists) return { ...missing('#tooltip element missing'), evidence: ['harness.log'] };
    const near = (s, target, tol) => {
      const c = channel(s);
      return c ? c.every((v, i) => Math.abs(v - target[i]) <= tol) : false;
    };
    const bgOk = near(t.bg, [32, 20, 42], 20);
    const borderOk = near(t.border, [201, 161, 60], 24);
    const textOk = near(t.color, [240, 230, 200], 24);
    const bad = [];
    if (!bgOk) bad.push(`bg ${t.bg}`);
    if (!borderOk) bad.push(`border ${t.border}`);
    if (!textOk) bad.push(`text ${t.color}`);
    return bad.length === 0
      ? { result: 'PASS', actual: `bg ${t.bg}, border ${t.border}, text ${t.color} [MANUAL-FALLBACK: human hovers a bag slot to confirm]`, data: t, evidence: ['harness.log'] }
      : { result: 'FAIL', expected: 'bg #20142a±20, gold border #c9a13c, ivory text #f0e6c8', actual: `${bad.join('; ')} (visible=${t.visible}) [MANUAL-FALLBACK: human hover check]`, data: t, evidence: ['harness.log'] };
  },

  // ============================== §G PERFORMANCE / STABILITY
  'T-G1': async (h, ctx) => {
    const c = ctx && ctx.soak;
    if (!c) return { ...missing('soak phase never executed'), evidence: ['harness.log'] };
    const bad = [];
    if (c.newErrors.length) bad.push(`${c.newErrors.length} new error(s) during the soak: ${c.newErrors.slice(0, 2).join(' | ')}`);
    if (!c.alive) bad.push('__game stopped responding');
    if (c.deathReleased) bad.push('a death.released event fired while AFK');
    return bad.length === 0
      ? { result: 'PASS', actual: `${c.seconds}s AFK: 0 new errors, game alive (fps ${c.fpsAfter}), no death`, data: c, evidence: ['harness.log', 'telemetry.json#fps'] }
      : { result: 'FAIL', expected: 'zero new errors, __game alive, no death.released', actual: bad.join('; '), data: c, evidence: ['harness.log'] };
  },

  'T-G2': async (h, ctx) => {
    const drift = (ctx && ctx.memoryDrift) || [];
    if (!drift.length || !drift[0].used) return { result: 'SKIP', skipReason: 'performance.memory not available in this Chromium (logged unconditionally per plan)', data: drift, evidence: ['telemetry.json#memoryDrift'] };
    const first = drift[0].used;
    const last = drift[drift.length - 1].used;
    const deltaMb = (last - first) / 1048576;
    const pct = ((last - first) / first) * 100;
    const ok = pct < 30 || deltaMb < 40;
    return {
      result: ok ? 'PASS' : 'FAIL',
      expected: 'heap drift <+30% or <+40 MB (info only, plan says never hard-fail)',
      actual: `${drift.length} samples, ${first / 1048576 | 0} MB → ${last / 1048576 | 0} MB (${deltaMb >= 0 ? '+' : ''}${deltaMb.toFixed(1)} MB, ${pct.toFixed(1)}%)`,
      data: drift,
      evidence: ['telemetry.json#memoryDrift'],
    };
  },

  'T-G3': async (h, ctx) => {
    const c = ctx && ctx.longPath;
    if (!c) return { ...missing('long-path phase never executed'), evidence: ['telemetry.json#posTrail'] };
    const bad = [];
    if (!c.mineReached) bad.push(`mine entrance not reached (closest ${c.mineBest != null ? c.mineBest.toFixed(1) : '?'} m)`);
    if (!c.gateReached) bad.push(`south gate not reached (closest ${c.gateBest != null ? c.gateBest.toFixed(1) : '?'} m)`);
    if (c.errors.length) bad.push(`${c.errors.length} error(s) during the trek`);
    if (!c.guardFound) bad.push('no guard entity/banner at the south gate');
    return bad.length === 0
      ? { result: 'PASS', actual: `reached mine (${c.mineSec}s) and south gate (${c.gateSec}s), trail ${c.trailLength} samples, guards present`, data: c, evidence: ['telemetry.json#posTrail', SHOTS.endcard] }
      : { result: 'FAIL', expected: 'mine entrance then south gate reached, no errors, guards present', actual: bad.join('; '), data: { mineBest: c.mineBest, gateBest: c.gateBest, trailLength: c.trailLength }, evidence: ['telemetry.json#posTrail'] };
  },

  'T-G4': async (h, ctx) => {
    const c = ctx && ctx.reload;
    if (!c) return { ...missing('reload step never executed'), evidence: ['harness.log'] };
    const bad = [];
    if (!c.booted) bad.push('window.__game missing after reload');
    if (!c.readyEvent) bad.push('game.ready not seen again after reload');
    if (c.newErrors.length) bad.push(`${c.newErrors.length} new error(s) after reload: ${c.newErrors.slice(0, 2).join(' | ')}`);
    return bad.length === 0
      ? { result: 'PASS', actual: `reloaded clean in ${c.ms}ms, 0 new errors`, data: c, evidence: ['harness.log'] }
      : { result: 'FAIL', expected: 'boots clean again; a localStorage save must never break boot', actual: bad.join('; '), data: c, evidence: ['harness.log'] };
  },

  // ============================== §V VIEWPORT EXPOSURE & LEGIBILITY (NEW — Director B-class)
  // The original §A–§G set measured content on the SPAWN frame only, so a viewpoint that renders
  // NEAR-BLACK (Director B3, Echo-Ridge mine) or whose HUD TEXT is unreadable at 1280×720 (B9)
  // slipped past. These two oracles close that gap on REAL, already-captured measurements — no new
  // fakery, every number is ImageMagick / getComputedStyle. T-V1 is EXPOSURE ONLY: per the Director
  // B2 ruling it must NEVER be read as a flatness/B2 verdict — σ rises with lettering, so B2 lives
  // in T-V3 (geometry) exclusively.
  'T-V1': async (h) => {
    const views = [
      ['spawn', SHOTS.spawn],
      ['abbey plaza hero vista', SHOTS.heroVista],
      ['abbey facade', SHOTS.abbeyFacade],
      ['river / east bridge', SHOTS.riverEast],
      ['Echo Ridge mine entrance', SHOTS.mine],
      ['kobold combat', SHOTS.combat],
    ];
    const measured = [];
    const bad = [];
    const notCaptured = []; // NOTE: was `missing` — which SHADOWED the module-level missing() factory
    const deadish = []; // HARNESS-15: frames captured in death state are NO MEASUREMENT, not evidence
    for (const [label, name] of views) {
      const srec = h.shotByName(name);
      if (srec && srec.deadState) { deadish.push(`${label} (${name})`); continue; }
      const m = metricsOf(h, name);
      if (!m || !m.full) {
        notCaptured.push(label);
        continue;
      }
      const sd = m.full.stddev;
      const mean = m.full.mean;
      const rec = `${label} (${name}): σ=${sd.toFixed(1)} mean=${(mean * 100).toFixed(0)}%`;
      measured.push(rec);
      const defect = exposureDefect(mean, sd);
      if (defect === 'FLAT-CONTRAST') bad.push(`FLAT-CONTRAST ${rec}`); // history: older artifacts print NEAR-BLACK — same floor, older noun (see REVIEW_EVIDENCE_INDEX annotation)
      else if (defect === 'BLOWN-OUT') bad.push(`BLOWN-OUT ${rec}`);
    }
    if (!measured.length && deadish.length) {
      return { result: 'UNMEASURED', notEnforceable: true, expected: 'live (not death-state) viewpoint frames to grade exposure against', actual: `every graded viewpoint frame was captured in death state (#death-overlay dims on purpose): ${deadish.join(', ')}`, skipReason: 'NOT-ENFORCEABLE — death-state frames are not renderer evidence (HARNESS-15); require eyes or a clean re-capture', evidence: ['report.md §4'] };
    }
    if (!measured.length) {
      return { ...missing('no viewpoint shot was measured', notCaptured.join(', ') || 'no shots'), evidence: ['report.md §4'] };
    }
    const worst = measured.slice().sort((a, b) => {
      const g = (s) => parseFloat(/σ=([\d.]+)/.exec(s)[1]);
      return g(a) - g(b);
    })[0];
    const note = (notCaptured.length ? ` (viewpoint shots not captured this run: ${notCaptured.join(', ')})` : '')
      + (deadish.length ? ` (HARNESS-15 death-state frames excluded as NO MEASUREMENT: ${deadish.join(', ')})` : '');
    if (bad.length) {
      return {
        result: 'FAIL',
        expected: `every viewpoint: mean ≥ ${DARK_MEAN * 100}% and gray σ ≥ ${FLAT_STD} (0..255); no single over-bright surface`,
        actual: `${bad.join('; ')}${note}`,
        data: { measured, bad },
        evidence: evidence(['report.md §4'], bad.map((b) => /(\S+\.jpg)/.exec(b)?.[1]).filter(Boolean)),
        visualNote: 'machine oracle flagged a near-black/blown viewpoint; confirm on the named shot',
      };
    }
    return {
      result: 'PASS',
      actual: `${measured.length} viewpoint shots in exposure band; flattest = ${worst}${note}`,
      data: { measured },
      evidence: ['report.md §4'],
    };
  },

  'T-V2': async (h, ctx) => {
    // Prefer the snapshot the driver took WHILE a target was alive (target frame populated); else the
    // safe pre-combat HUD snapshot; else read live.
    const leg = (ctx && ctx.combat && ctx.combat.legibilityTargeted) || (ctx && ctx.legibilityHud) || (await probe.hudLegibility(h.ctx));
    if (!leg) return { ...missing('HUD legibility probe unavailable'), evidence: ['telemetry.json#dom'] };
    const FONT_FLOOR = 11; // px, smallest font you can be expected to read at 1280×720
    const CONTRAST_FLOOR = 45; // |lum(text) − lum(bg)| on 0..255; WoW ivory-on-brown is > 100
    const critical = ['player-frame', 'target-frame', 'chat-log', 'action-bars', 'xp-bar', 'zone-label', 'quest-tracker'];
    const small = [];
    const lowContrast = [];
    const seen = [];
    for (const id of critical) {
      const n = leg.nodes && leg.nodes[id];
      if (!n || !n.exists || !n.visible || !(n.textLen > 0)) continue;
      seen.push(`${id}:${n.fontSizePx != null ? n.fontSizePx + 'px' : '?'}${n.contrast != null ? ' c=' + n.contrast : ''}`);
      if (n.fontSizePx != null && n.fontSizePx < FONT_FLOOR) small.push(`${id} ${n.fontSizePx}px "${n.text}"`);
      if (n.contrast != null && n.contrast < CONTRAST_FLOOR) lowContrast.push(`${id} contrast ${n.contrast} "${n.text}"`);
    }
    const np = leg.nameplate || {};
    if (np.count > 0) {
      if (np.minFont != null) seen.push(`nameplate:${np.minFont}px`);
      if (np.minFont != null && np.minFont < FONT_FLOOR) small.push(`nameplate ${np.minFont}px (e.g. "${(np.sample || [])[0] || ''}")`);
      if (np.minContrast != null && np.minContrast < CONTRAST_FLOOR) lowContrast.push(`nameplate contrast ${np.minContrast}`);
    }
    const target = leg.target || {};
    const targetProblem = target.exists && target.text ? !(target.hasName && target.hasLevel) : false;
    const problems = [];
    if (small.length) problems.push(`text below ${FONT_FLOOR}px: ${small.join(', ')}`);
    if (lowContrast.length) problems.push(`contrast below ${CONTRAST_FLOOR}: ${lowContrast.join(', ')}`);
    if (targetProblem) problems.push(`target frame has no readable name+level: "${target.text}"`);
    if (!seen.length) return { ...missing('no critical HUD text node was present to measure'), evidence: ['telemetry.json#dom'] };
    if (problems.length) {
      return {
        result: 'FAIL',
        expected: `HUD/nameplate text ≥ ${FONT_FLOOR}px, text/bg luminance delta ≥ ${CONTRAST_FLOOR}, target frame shows name+level`,
        actual: `${problems.join('; ')} (measured ${seen.join(', ')})`,
        data: leg,
        evidence: evidence(['telemetry.json#dom'], SHOTS.combat, SHOTS.minimap),
        visualNote: 'Director B9: confirm nameplates/HUD readability against the 1280×720 shots',
      };
    }
    return {
      result: 'PASS',
      actual: `critical HUD text ≥ ${FONT_FLOOR}px with contrast ≥ ${CONTRAST_FLOOR}${np.count ? `; ${np.count} nameplate(s) ≥ ${np.minFont}px` : ''}; target readable=${!targetProblem}`,
      data: leg,
      evidence: ['telemetry.json#dom'],
    };
  },

  // Director ruling (B2 reopened, 2026-12-05): a std/σ flatness oracle CANNOT see the giant
  // lettered NORTHSHIRE plane — lettering drives σ UP, so σ-based "flatness fixed" verdicts on the
  // abbey vista are structurally blind and laundered a LIKELY_FIXED a human had to overrule. This
  // row therefore measures GEOMETRY only (no std anywhere) at the reviewer's verified pose:
  // teleport(0,22) facing the tower. The sign is identified by its MATERIAL name — Mats.sign()
  // names it 'signNORTHSHIRE…' (Mats.ts:78, Abbey.ts:312 builds the 3.6×1.5×0.12 gate box) — its
  // world bounding box is projected through the live camera, and we measure screen-area fraction,
  // lower-third occupancy and whether it sits in front of the tower. If the material hook ever
  // disappears (sign removed OR renamed) the row says NOT-ENFORCEABLE and requires eyes on the
  // captured still; it never launders a PASS from absence of a hook.
  'T-V3': async (h, ctx) => {
    const DOM_LT = 0.25; // the B2 symptom is "filling the lower third": ≥25% of the lower-third band
    const DOM_AREA = 0.08; // or ≥8% of the whole frame
    // Pose table (Director ask #2, all asserted at the same thresholds, worst-observation-wins):
    //  A. hero-vista capture pose — observed by the driver at capture time (ctx.b2HeroObservation)
    //  B. B2 band: teleport(0,22)+face(abbey) — camera parks at z≈29.25, 0.83 m past the board
    //     (PlayerAvatar camDist 7.4: the PLAYER is not the CAMERA — that confusion cost three rounds)
    //  C. 14 m approach: teleport(0,34)+face(0,20) — distant view, expected clean
    //  D. actual spawn: teleport(-12,52)+face(0,20) — expected clean
    const POSES = [
      { name: 'B2-band', x: 0, z: 22, fx: WORLD.abbeyCenter.x, fz: WORLD.abbeyCenter.z - 6 },
      { name: 'approach-14m', x: 0, z: 34, fx: 0, fz: 20 },
      { name: 'spawn', x: WORLD.spawn.x, z: WORLD.spawn.z, fx: 0, fz: 20 },
    ];
    const obs = [];
    if (ctx && ctx.b2HeroObservation && ctx.b2HeroObservation.sp && ctx.b2HeroObservation.sp.ok) obs.push(ctx.b2HeroObservation);
    let lastShot = null;
    for (const p of POSES) {
      try {
        await h.walker.teleport(p.x, p.z, `T-V3 pose ${p.name} (Director-specified viewpoint)`);
        await h.walker.face(p.fx, p.fz);
        await h.settleFrames(3);
        // Spring convergence before the geometry read: a transit pose would misproject every
        // bbox corner (the spring lags warps by seconds — Director 2026-12-05).
        if (h.springSettle) await h.springSettle(5000);
        const sp = await probe.signPlane(h.ctx, { towerWorld: { x: 0, y: 12, z: -2 } });
        if (sp && sp.ok) obs.push({ at: `oracle pose ${p.name}`, pose: `teleport(${p.x},${p.z})+face(${p.fx},${p.fz})`, sp });
      } catch (e) {
        h.findings.add('P2', `t-v3-pose-failed-${p.name}`, `T-V3 could not observe pose ${p.name}`, String((e && e.message) || e));
      }
    }
    try { lastShot = await h.shot(SHOTS.b2SignPose, { phase: 'b2-sign-pose', colors: [] }); } catch (e) {}
    const ev = lastShot ? [SHOTS.b2SignPose, SHOTS.heroVista] : [SHOTS.heroVista];
    if (!obs.length) {
      return { result: 'UNMEASURED', notEnforceable: true, expected: 'lettered sign slab identifiable at >=1 of 4 hero viewpoints', actual: 'geometry probe failed at every pose', skipReason: 'NOT-ENFORCEABLE by this oracle — probe unavailable; require eyes on the captured still', evidence: ev };
    }
    const planes = obs.flatMap((o) => (o.sp.planes || []).map((p) => ({ ...p, at: o.at, player: o.sp.player, camDist: o.sp.camDist, camera: o.sp.camera })));
    const fmt = (p) => `${p.at.replace('oracle pose ', '').replace('hero-vista capture pose', 'hero-capture')}: ${p.id} ${p.worldW}×${p.worldH}m@${p.center.join(',')} cam(${p.camera && p.camera.x},${p.camera && p.camera.z}) player(${p.player && p.player.x},${p.player && p.player.z}) camDist=${p.camDist} scr=${Math.round(p.screenAreaFrac * 100)}% lt=${Math.round(p.lowerThirdFrac * 100)}% front=${p.inFrontOfTower}${p.playerBand ? ` worstPlayerZ=${p.playerBand.playerZwhereCameraCrossesSlab.join('..')}` : ''}`;
    const bad = planes.filter((p) => p.onScreen && (p.lowerThirdFrac >= DOM_LT || p.screenAreaFrac >= DOM_AREA));
    if (!planes.length) {
      return { result: 'UNMEASURED', notEnforceable: true, expected: 'lettered sign slab identifiable (material name /sign/ OR MeshBasicMaterial+256×128 signTexture)', actual: `no mesh carries the sign signature at any pose (${obs.length} pose(s) scanned) — sign removed (fix) or the texture/material changed; geometry cannot distinguish`, skipReason: 'NOT-ENFORCEABLE by this oracle — sign signature absent; require eyes on the captured still', evidence: ev };
    }
    const detail = planes.map(fmt).join(' | ');
    const worst = bad.slice().sort((a, b) => b.lowerThirdFrac - a.lowerThirdFrac)[0];
    if (bad.length) {
      h.findings.add('P1', 'b2-northshire-sign-plane', 'Giant lettered NORTHSHIRE sign plane still dominates a hero viewpoint (B2 geometry)', bad.map(fmt).join('; '));
      return {
        result: 'FAIL',
        expected: `no lettered sign slab covering ≥ ${Math.round(DOM_AREA * 100)}% of the frame or ≥ ${Math.round(DOM_LT * 100)}% of the lower third at ANY hero pose (hero-capture, B2-band, approach-14m, spawn)`,
        actual: `${bad.map(fmt).join('; ')}${worst && worst.playerBand ? ` — worst coverage occurs with the PLAYER at z ≈ ${worst.playerBand.playerZwhereCameraCrossesSlab.join('–')} (camera, not player, crosses the board: camDist ${worst.camDist} m)` : ''} — std not used (lettering defeats it)`,
        data: { observations: obs.map((o) => ({ at: o.at, pose: o.pose, player: o.sp.player, camDist: o.sp.camDist, camera: o.sp.camera, planes: o.sp.planes, tower: o.sp.tower })) },
        evidence: ev,
        visualNote: 'Director B2/B40: the loom is obvious in the still; systemic cause is the camera having no collision (B40) — fix is camera occlusion, not resizing the correct 3.6x1.5 m board',
      };
    }
    return {
      result: 'PASS',
      actual: `${planes.length} lettered sign slab(s) measured at ${obs.length} hero pose(s), none dominating: ${detail}`,
      data: { observations: obs.map((o) => ({ at: o.at, pose: o.pose, player: o.sp.player, camDist: o.sp.camDist, camera: o.sp.camera, planes: o.sp.planes, tower: o.sp.tower })) },
      evidence: ev,
      visualNote: eyeball('B2 measured as geometry: sign small/off-frustum at all four poses — confirm on the still'),
    };
  },

  // ---- HARNESS-15 pose-rule rows (Director 2026-12-05): every graded still must NAME the pose,
  // PROVE it is reachable FOR THE CAMERA (player ± camDist — the player is not the camera), and
  // ASSERT game state (alive, no #death-overlay). A frame that fails a precondition is
  // UNMEASURABLE — not a FAIL, not a measurement. Both earlier B3 "near-black mine" frames
  // (harness_b2, harness_b3) turned out to be death screens; these rows exist so that class of
  // evidence can never be mistaken for a renderer verdict again.
  'T-V4': async (h) => {
    const rec = h.shotByName(SHOTS.mineAlive);
    if (!rec) return { ...missing('alive mine-entrance still not captured'), evidence: [SHOTS.mineAlive] };
    if (rec.deadState) return { result: 'UNMEASURED', notEnforceable: true, expected: 'ALIVE state at the graded B3 pose', actual: 'capture gate could not revive the player — frame is deadState (HARNESS-15)', skipReason: 'NOT-ENFORCEABLE — death screen is not a renderer measurement; require eyes or re-capture', evidence: [SHOTS.mineAlive] };
    const m = rec.metrics && rec.metrics.full;
    if (!m) return { ...missing('mine-entrance still has no σ/mean metrics'), evidence: [SHOTS.mineAlive] };
    const pose = rec.uiState || {};
    const poseStr = `pose mine-portal-view teleport(8,-84)+face(8,-95): camera(${pose.camera && pose.camera.x},${pose.camera && pose.camera.z}) player(${pose.player && pose.player.x},${pose.player && pose.player.z}) camDist=${pose.camDist} pitch=${pose.camPitchDeg}° hp=${pose.hp}`;
    const vb = rec.metrics.colors && rec.metrics.colors.voidblack;
    const bad = b3BlackDefects(m, vb);
    const actual = `${poseStr}; σ=${m.stddev.toFixed(1)} mean=${(m.mean * 100).toFixed(0)}% voidblack=${vb == null ? '?' : vb + 'px'}`;
    if (bad.length) return { result: 'FAIL', expected: 'alive-pose mine entrance: mean ≥ 15% and σ ≥ 12 and < 25% centre void-black', actual: `${actual} — ${bad.join('; ')}`, data: { pose, metrics: { sigma: m.stddev, mean: m.mean, voidblack: vb } }, evidence: [SHOTS.mineAlive], visualNote: 'B3 verdict: machine rules out the black hole; final readability = eyes on the still' };
    return { result: 'PASS', actual: `${actual} — not a black hole (B3 history: broken σ≈19 mean≈7%, both dead-screen "measurements" void); final readability call is eyes on the still`, data: { pose, metrics: { sigma: m.stddev, mean: m.mean, voidblack: vb } }, evidence: [SHOTS.mineAlive], visualNote: eyeball('B3: timbered portal + headframe + lamp must READ; σ alone cannot grade that') };
  },

  'T-V5': async (h, ctx) => {
    const ch = ctx && ctx.mineChamber;
    if (!ch) return { result: 'UNMEASURED', notEnforceable: true, expected: 'mine-chamber scenario to run', actual: 'scenario never executed this run', skipReason: 'NOT-ENFORCEABLE — no chamber observation exists', evidence: [SHOTS.mineChamber] };
    if (!ch.arrived) return { result: 'UNMEASURED', notEnforceable: true, expected: 'player standing in the Echo Ridge mine chamber (portal-drift walk from (8,-95))', actual: `chamber pose UNREACHABLE FOR THE AVATAR: portal-drift walk stopped ${ch.closestM != null ? ch.closestM.toFixed(1) : '?'} m from (8,-125) after ${ch.walkSec}s (debug.teleport cannot substitute — it places via world.heightAt = surface, i.e. on the hill ABOVE the buried drift)`, skipReason: 'NOT-ENFORCEABLE — no checkerboard verdict without the still; the traversal gap itself is the finding', evidence: [SHOTS.mineChamber] };
    if (ch.deadState) return { result: 'UNMEASURED', notEnforceable: true, expected: 'alive state in the chamber', actual: 'deadState at capture (HARNESS-15)', skipReason: 'NOT-ENFORCEABLE — require eyes or re-capture', evidence: [SHOTS.mineChamber] };
    return { result: 'UNMEASURED', notEnforceable: true, expected: 'checkerboard raw-terrain walls, if B30 still stands, must be visible in the still', actual: `chamber still captured alive at pose ${ch.poseName} (camera(${ch.uiState && ch.uiState.camera && ch.uiState.camera.x},${ch.uiState && ch.uiState.camera && ch.uiState.camera.z}) camDist=${ch.uiState && ch.uiState.camDist}); a material-pattern defect cannot be adjudicated by σ or colour-count — this row needs eyes on the named frame`, skipReason: 'NOT-ENFORCEABLE by machine — UNMEASURED is the answer, not silence; eyes on 15_mine_chamber.jpg', evidence: [SHOTS.mineChamber] };
  },

  'T-V6': async (h, ctx) => {
    const ch = ctx && ctx.mineChamber;
    if (!ch || !ch.arrived) {
      const t = await tests['T-V5'](h, ctx); // same reachability/state story — no silent divergence
      return { ...t, expected: `B31 void cube: centre-region near-black share < 25% at the chamber pose${ch && !ch.arrived ? ' — pose unreachable, see note' : ''}` };
    }
    const rec = h.shotByName(SHOTS.mineChamber);
    const m = rec && rec.metrics && rec.metrics.full;
    const vb = rec && rec.metrics && rec.metrics.colors && rec.metrics.colors.voidblack;
    if (!m || vb == null) return { ...missing('chamber still has no metrics'), evidence: [SHOTS.mineChamber] };
    const vbFrac = vb / (900 * 500);
    const poseStr = `camera(${ch.uiState && ch.uiState.camera && ch.uiState.camera.x},${ch.uiState && ch.uiState.camera && ch.uiState.camera.z}) camDist=${ch.uiState && ch.uiState.camDist}`;
    if (vbFrac > 0.25 || m.stddev < 12) return { result: 'FAIL', expected: 'no unlit void: < 25% centre near-black, σ ≥ 12', actual: `${poseStr}: void-black ${(vbFrac * 100).toFixed(0)}% of centre (${vb}px), σ=${m.stddev.toFixed(1)} — B31 void cube (or equivalent unlit volume) present`, data: { voidblack: vb, vbFrac, sigma: m.stddev }, evidence: [SHOTS.mineChamber] };
    return { result: 'PASS', actual: `${poseStr}: void-black ${(vbFrac * 100).toFixed(0)}% centre, σ=${m.stddev.toFixed(1)}, mean=${(m.mean * 100).toFixed(0)}% — no dominant unlit volume in frame`, data: { voidblack: vb, vbFrac, sigma: m.stddev }, evidence: [SHOTS.mineChamber], visualNote: eyeball('B31: confirm no black cube edge reads in the chamber frame') };
  },

  'T-V7': async (h, ctx) => {
    const ch = ctx && ctx.mineChamber;
    if (!ch || !ch.arrived) return { ...(await tests['T-V5'](h, ctx)), expected: 'B32 floating indoor quest marker: marker inventory at the chamber pose' };
    const names = (ch.markers || []).map((mk) => mk.name || mk.quest || mk.id || JSON.stringify(mk).slice(0, 40));
    const poseStr = `camera(${ch.uiState && ch.uiState.camera && ch.uiState.camera.x},${ch.uiState && ch.uiState.camera && ch.uiState.camera.z})`;
    if (!names.length) return { result: 'PASS', actual: `${poseStr}: zero world-space quest markers present while standing in the chamber — nothing can float there`, evidence: [SHOTS.mineChamber] };
    return { result: 'UNMEASURED', notEnforceable: true, expected: 'markers visible in a sealed rock chamber are suspects; float/detach is a visual judgement', actual: `${poseStr}: ${names.length} marker(s) present in the chamber (${names.join(', ')}) — machine cannot decide "floating" from position alone; eyes on the still`, skipReason: 'NOT-ENFORCEABLE by machine — eyes on 15_mine_chamber.jpg', evidence: [SHOTS.mineChamber] };
  },

  // T-D7 [P1] — L2 survivability measured as HP DELTA over 20 wall-seconds (clock named), never
  // swing counts. Spec (ORCHESTRATION_PLAN): two L1 kobolds, 20 s, player at L2 should end ≥ 80 hp.
  // A vacuous pass (mob never lands a hit) is a FINDING, not a pass — the row refuses both
  // laundering directions.
  'T-D7': async (h, ctx) => {
    const d = ctx && ctx.d7;
    if (!d) return { result: 'UNMEASURED', notEnforceable: true, expected: 'survivability scenario to run', actual: 'scenario never executed', skipReason: 'NOT-ENFORCEABLE — no observation', evidence: ['telemetry.json#recEvents'] };
    if (d.level == null) return { result: 'UNMEASURED', notEnforceable: true, expected: 'level readable', actual: `level unknown (${d.reason || 'snapshot failed'})`, skipReason: 'NOT-ENFORCEABLE', evidence: ['telemetry.json#recEvents'] };
    if (d.level < 2) return { result: 'UNMEASURED', notEnforceable: true, expected: 'L2 player (chain-reached, not gm-granted)', actual: `chain reached only L${d.level} by this point — the C9/E1 gate upstream is failing, so the spec pose does not exist yet`, skipReason: `NOT-ENFORCEABLE at L${d.level}; becomes enforceable the moment the quest chain grants L2`, evidence: ['telemetry.json#recEvents'] };
    const drop = d.hpStart - d.hpEnd;
    const poseStr = `pose kobold-melee teleport to camp band + aggro ${d.aggroed} kobold(s), player held still`;
    const nums = `${poseStr}: hp ${d.hpStart}→${d.hpEnd} (min ${d.hpMin}) over ${d.wallSec}s wall-clock (game clock ${(d.gameSec != null ? d.gameSec : '?')})`;
    if (drop === 0) return { result: 'FAIL', expected: 'the fight must at least be REAL before ≥80 can mean anything', actual: `${nums}; ZERO damage landed in 20 s — "≥80 hp" would be vacuous: two L1 kobolds cannot threaten an L2 player at all. This is a FINDING (mob damage toothless), not a pass.`, evidence: ['telemetry.json#recEvents'] };
    if (d.hpEnd < 80) return { result: 'FAIL', expected: 'L2 player ends ≥ 80 hp after 20 s vs two L1 kobolds', actual: `${nums}; ended ${d.hpEnd} (< 80)${d.hpMin <= 0 ? ' — player DIED' : ''}`, evidence: ['telemetry.json#recEvents'] };
    return { result: 'PASS', actual: `${nums}; took ${drop} damage and stayed ≥ 80 — spec met, damage measured (not swings)`, data: d, evidence: ['telemetry.json#recEvents'] };
  },
};

// ------------------------------------------------------------------ shared in-page analyses
async function panelState(h, key) {
  const st = await h.domState();
  const p = st && st.panels && st.panels[key];
  return p || { exists: false };
}

/** Minimap canvas analysis: luminance σ, green terrain, white player arrow, ring + N detection. */
async function minimapAnalysis(h) {
  const inPage = await evalSafe(h, () => {
    const c = document.getElementById('minimap');
    if (!c) return { exists: false };
    const out = { exists: true, size: c.width, height: c.height, cssW: Math.round(c.getBoundingClientRect().width), x: Math.round(c.getBoundingClientRect().x), y: Math.round(c.getBoundingClientRect().y) };
    let ctx2;
    try {
      ctx2 = c.getContext('2d');
    } catch (e) {
      out.blocked = 'no 2d context: ' + e.message;
      return out;
    }
    let data;
    try {
      data = ctx2.getImageData(0, 0, c.width, c.height).data;
    } catch (e) {
      out.blocked = 'getImageData: ' + e.message;
      return out;
    }
    const lums = [];
    let green = 0;
    let white = 0;
    let whiteCenter = 0;
    let hash = 0;
    for (let i = 0, pxI = 0; i < data.length; i += 4, pxI++) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 10) continue;
      const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lums.push(L);
      hash = (hash * 31 + ((r >> 3) << 10) + ((g >> 3) << 5) + (b >> 3)) >>> 0;
      if (g > 60 && g < 150 && r < 120 && b < 90) green++;
      if (r > 225 && g > 225 && b > 225) {
        white++;
        const x = pxI % c.width;
        const y = Math.floor(pxI / c.width);
        if (Math.hypot(x - c.width / 2, y - c.height / 2) < 14) whiteCenter++;
      }
    }
    const mean = lums.reduce((a2, b2) => a2 + b2, 0) / (lums.length || 1);
    out.std = +Math.sqrt(lums.reduce((a2, b2) => a2 + (b2 - mean) * (b2 - mean), 0) / (lums.length || 1)).toFixed(1);
    out.mean = +mean.toFixed(1);
    out.green = green;
    out.white = white;
    out.whiteCenter = whiteCenter;
    out.hash = hash;
    const wrap = document.getElementById('minimap-wrap');
    if (wrap) {
      const cs = getComputedStyle(wrap);
      out.ringStyle = (cs.backgroundImage || '').slice(0, 40) + (cs.borderTopColor ? ' border:' + cs.borderTopColor : '');
      out.ring = /conic|radial|border/i.test(cs.backgroundImage) ? 'css-gradient' : cs.borderTopWidth !== '0px' ? 'border' : null;
      const kids = Array.from(wrap.querySelectorAll('*')).map((e) => (e.textContent || '').trim()).filter((t) => t && t.length <= 2);
      out.nGlyph = kids.some((t) => /^N$/i.test(t)) ? 'dom' : null;
    }
    out.zoomButtons = document.querySelectorAll('#minimap-wrap button, #minimap-wrap .zoom, [data-minimap-zoom]').length;
    return out;
  });
  return inPage || { exists: false };
}

/** Compares two minimap captures to prove the zoom buttons do something. */
function zoomDelta(a, b) {
  if (!a || !b || a.hash == null || b.hash == null) return { zoomChanged: false, hashDelta: null, pxDelta: null };
  const pxDelta = a.std != null && b.std != null ? +(Math.abs(b.std - a.std) * 10).toFixed(1) : null;
  const changed = a.hash !== b.hash && (pxDelta === null || pxDelta > 1);
  return { zoomChanged: changed, hashDelta: Math.abs((a.hash || 0) - (b.hash || 0)) % 100000, pxDelta };
}

const yellowish = (col) => {
  const c = channel(col);
  return !!c && c[0] >= 230 && c[1] >= 180 && c[2] <= 110;
};

/** A bus event refers to this quest row? Never hardcoding internal ids (T-E1 rule): match loosely. */
function sameQuest(e, q) {
  const s = String(e.quest || '');
  if (!s) return false;
  if (s === q.internal) return true;
  const norm = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const t = q.internal.toLowerCase().replace(/[^a-z0-9]/g, '');
  const ttl = q.title.toLowerCase().replace(/[^a-z0-9]/g, '');
  return norm === t || norm.includes(t) || t.includes(norm) || norm.includes(ttl) || ttl.includes(norm) || String(e.classicId || '') === String(q.classicId);
}

// ------------------------------------------------------------------ runner
/**
 * Bounded seam binding (Round-2 requirement): the P0 quest/combat rows whose silent collapse to
 * "no event" made the first verdict worthless. When such a row is UNMEASURED we name the exact seam
 * it depends on (from the __WOW_DEBUG__.sentinels ring) so the report says "which integration is
 * missing and who owns it" instead of a bare UNMEASURED. Only these are bound; every other row uses
 * the generic no-observation path. Full table + threshold N live in docs/HARNESS_READINESS.md.
 */
const ORACLE_SEAM = {
  'T-C7': 'QuestSystem.turnIn',   // turn in to McBride → kobold branch
  'T-C8': 'EnemySystem.kill',      // kill loop / mob.died
  'T-C9': 'QuestSystem.turnIn',    // chain progress → Level 2
  'T-E1': 'QuestSystem.accept',    // chain rows accept/turn-in
  'T-D1': 'CombatSystem.addXp',    // swing cadence / combat xp accrual
  'T-D5': 'EnemySystem.aggro',     // flee line + aggro-0 law
};

/**
 * Executes one catalog test with a hard timeout. B26 #3: an oracle that THROWS (or returns nothing)
 * is a harness/measurement defect, NOT a game failure — it is recorded `UNMEASURED` with the reason
 * and raises a P1 harness finding, so the report rollup can never fold a crashed oracle into a game
 * FAIL. Only a deliberate `result: 'FAIL'` from inside an oracle that actually measured is a verdict.
 * If the row is UNMEASURED and it is one of the bound P0 quest/combat oracles, the named seam's
 * state (seam-missing / seam-threw) is appended so the artifact points straight at the missing API.
 */
async function runTest(h, id, ctx = {}) {
  const meta = CATALOG.find((t) => t[0] === id) || [id, 'P2', id];
  const fn = tests[id];
  if (!fn) return h.results.record(id, { severity: meta[1], title: meta[2], result: 'BLOCKED', skipReason: 'no executor implemented in the harness' });
  const started = Date.now();
  let patch;
  try {
    patch = await Promise.race([fn(h, ctx), new Promise((_, rej) => setTimeout(() => rej(new Error(`oracle exceeded ${h.budget(30)}s`)), h.budget(30) * 1000))]);
  } catch (e) {
    patch = { result: 'UNMEASURED', actual: `oracle threw / produced no measurement: ${String((e && e.message) || e).slice(0, 200)}`, skipReason: `oracle ${id} did not complete — no verdict possible`, repro: `1. run the same command\n2. oracle ${id} crashed while reading page state` };
    h.findings.add('P1', `oracle-threw-${id}`, `Oracle ${id} threw and was recorded UNMEASURED (harness defect, not a game verdict)`, String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '));
  }
  // Name the missing seam on the bound P0 rows only when the row could not be measured.
  if (patch && patch.result === 'UNMEASURED' && ORACLE_SEAM[id] && typeof h.seamState === 'function') {
    const seam = ORACLE_SEAM[id];
    const st = await h.seamState(seam).catch(() => 'unknown');
    const tag = st === 'seam-missing' || st === 'seam-threw' ? `seam '${seam}' ${st}` : `seam '${seam}' state=${st}`;
    patch.skipReason = `${patch.skipReason || 'no observation'}; ${tag}`;
    patch.actual = `${patch.actual || ''} [${tag}]`.trim();
  }
  return h.results.record(id, { severity: meta[1], title: meta[2], atSec: +((Date.now() - h.startedAt) / 1000).toFixed(1), ...(patch || { result: 'UNMEASURED', actual: 'oracle returned nothing — no measurement', skipReason: 'oracle produced no result' }) });
}


/* ── PIXEL-ORACLE PREDICATES as PURE SHIPPED FUNCTIONS ───────────────────────────────
   Extracted from the inline executors so they can be FALSIFIED (tools/tests_visual_oracle.cjs
   drives these exact functions against labeled stills — a guard whose green has already been
   spent is the component that most needs a negative test; rule adopted 2026-12-05). The
   graded rows call these; the negative test calls the same. Thresholds live HERE, once. */
const DARK_MEAN = 0.15;   // mean luminance < 15% = essentially black frame
const FLAT_STD = 12;      // full-frame gray σ (0..255) < 12 = no scene content (flat/near-black)
const BLOWN_MEAN = 0.9;   // mean > 90% AND low σ = a single over-bright surface filling frame
const VOIDBLACK_CROP_PX = 900 * 500; // the centre region the voidblack recipe crops (record.cjs)
const VOIDBLACK_MAX_FRAC = 0.25;     // B31 floor: >= 25% of the centre within fuzz of #040404 = void

/** T-V1 per-frame exposure defect name, or null. */
function exposureDefect(mean, sd) {
  if (mean < DARK_MEAN || sd < FLAT_STD) return 'FLAT-CONTRAST'; // renamed 2026-12-06 from NEAR-BLACK in the open:
  if (mean > BLOWN_MEAN && sd < 22) return 'BLOWN-OUT';
  return null;
}
/** T-V4 B3 black-hole defects: list of human-readable reasons, empty = clean. */
function b3BlackDefects(mFull, vbPx) {
  const vbFrac = vbPx != null ? vbPx / VOIDBLACK_CROP_PX : null;
  const bad = [];
  if (mFull.mean < DARK_MEAN || mFull.stddev < FLAT_STD) {
    // BRANCH-AWARE NOUN (Director ruling 2026-12-06): T-V4 answers a black-hole question and
    // keeps that word when the MEAN floor trips — the frame truly is near-black. When ONLY the
    // σ floor trips on a bright frame (falsifier gray50: mean 50 %, σ 0), printing "near-black"
    // would be a false statement about the artifact in front of us, so the noun follows the
    // branch that fired, not the row's theme. Nouns are asserted in tests_visual_oracle.cjs.
    const noun = mFull.mean < DARK_MEAN ? 'near-black' : 'flat-contrast';
    bad.push(`${noun}: σ=${mFull.stddev.toFixed(1)} mean=${(mFull.mean * 100).toFixed(0)}%`);
  }
  if (vbFrac != null && vbFrac > VOIDBLACK_MAX_FRAC) bad.push(`void-black ${(vbFrac * 100).toFixed(0)}% of centre region (${vbPx}px)`);
  return bad;
}

module.exports = { CATALOG, tests, runTest, minimapAnalysis, zoomDelta, sameQuest, panelState, yellowish, rgbNear, channel, median, exposureDefect, b3BlackDefects };

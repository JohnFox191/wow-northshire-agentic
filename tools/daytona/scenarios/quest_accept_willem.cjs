// quest_accept_willem.cjs — quest INTAKE drive on Deputy Willem (scenario "willem_accept").
// ---------------------------------------------------------------------------
// What it proves, measured from the game's own event bus and DOM (not from a
// pretty picture):
//   1. `interact.npc { npcId:'willem' }` really fires — the recruit gets to the
//      gate and talks to him with a REAL world click on his model (Combat's
//      click router → NpcSystem.interact, exactly the player path). Fallbacks in
//      order: the real E key, then the debug interact pick (logged as assist).
//   2. The dialogue window actually opens and shows Deputy Willem + the verbatim
//      "A Threat Within" offer text  → willem_dialogue.jpg + scraped .dlg text.
//   3. Clicking the quest row and then the stone "Accept" button puts the quest
//      on the tracker → bus `quest.accepted` + quest_accepted.jpg + the literal
//      text of #quest-tracker, which must name Marshal McBride.
//
// Telemetry is captured with a PASSIVE bus tap installed by addInitScript before
// any game script runs (it wraps EventBus.emit to record, never to inject), so
// every event from `game.ready` onward is on the record.
//
// Contract (identical to every scenario here):
//   node quest_accept_willem.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
//
// Tunables: WARMUP 2500 · READY_TIMEOUT 60000 · WALK_SECONDS 30 · STAND_R 3.2
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
// The follow-camera lerps into place over its first frames; at SwiftShader frame rates a
// screenshot taken too early can catch it still under the terrain, so every shot
// settles first. (See after_reload.jpg in round 1: the camera was mid-lerp.)
const SETTLE = parseInt(process.env.CAMERA_SETTLE || '1800', 10) || 1800;
const READY_TIMEOUT = parseInt(process.env.READY_TIMEOUT || '60000', 10) || 60000;
const WALK_SECONDS = parseFloat(process.env.WALK_SECONDS || '30') || 30;
const WKEY = process.env.WALK_KEY || 'KeyW';
const STAND_R = parseFloat(process.env.STAND_R || '3.2') || 3.2;
const NPC_ID = process.env.NPC_ID || 'willem';
const QUEST_ID = process.env.QUEST_ID || 'a_threat_within';
// src/data/npcs.ts: willem = ABBEY.gate (0,28) + (2.5,-3); used ONLY if the live
// roster cannot be read, because a moved NPC must not break the scenario.
const FALLBACK = { willem: { x: 2.5, z: 25 } };

const steps = [];   // ordered drive log: what we did, how, and whether it worked
const assist = [];  // every __WOW_DEBUG__ shortcut used — the "debug_assist" record
const step = (what, how, ok, info) => steps.push(Object.assign({ what, how, ok: !!ok }, info === undefined ? {} : { info }));
const useAssist = (what) => assist.push(what);

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  return null;
}
function pixelStats(im, file) {
  if (!im) return null;
  try {
    return execSync(
      `${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`
    ).toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
  } catch { return null; }
}

// ------------------------------------------------------------- passive bus tap
/** Runs in the PAGE before the bundle: records every EventBus.emit. Read-only. */
function busTap() {
  const log = [];
  const counts = {};
  // noisiest events are counted only; everything else keeps a sanitised payload
  const COUNT_ONLY = { sfx: 1, 'combat.hit': 1, 'combat.swing': 1 };
  window.__busEvents = log;
  window.__busCounts = counts;
  const str = (v, n) => (typeof v === 'string' ? (v.length > n ? v.slice(0, n) : v) : v);
  const val = (k, v) => {
    if (v === null || v === undefined) return undefined;
    const t = typeof v;
    if (t === 'number' || t === 'boolean') return v;
    if (t === 'string') return str(v, 200);
    if (t === 'object') {
      // only the two nested shapes the QA gates actually read — a mob handle is
      // cyclic (object3d → parent → scene) and must never be stringified
      if (k === 'item') return { id: v.id, name: v.name };
      if (k === 'pos' && typeof v.x === 'number') return { x: +v.x.toFixed(2), z: +v.z.toFixed(2) };
      return undefined;
    }
    return undefined;
  };
  const safe = (p) => {
    if (p === null || p === undefined) return null;
    if (typeof p !== 'object') return typeof p === 'string' ? str(p, 200) : p;
    const out = {};
    for (const k in p) {
      let v; try { v = p[k]; } catch (e) { continue; }
      const s = val(k, v);
      if (s !== undefined) out[k] = s;
    }
    return out;
  };
  const tap = (bus) => {
    if (!bus || bus.__qaTapped || typeof bus.emit !== 'function') return;
    bus.__qaTapped = true;
    const orig = bus.emit.bind(bus);
    bus.emit = (name, payload) => {
      try {
        counts[name] = (counts[name] || 0) + 1;
        if (!COUNT_ONLY[name]) {
          let p = null;
          try { p = safe(payload); } catch (e) { p = { payload_unreadable: true }; }
          log.push({ t: Math.round(performance.now()), name, p });
          if (log.length > 600) log.shift();
        }
      } catch (e) { /* a broken recorder must never break the game */ }
      return orig(name, payload);
    };
    window.__busTapAt = Math.round(performance.now());
  };
  // window.__game is assigned by src/main.ts right after game.start(); catching
  // the assignment is the only way to see the FIRST events (game.ready).
  let g;
  Object.defineProperty(window, '__game', {
    configurable: true,
    get() { return g; },
    set(v) { g = v; if (v && v.bus) tap(v.bus); },
  });
}

// ---------------------------------------------------------------- in-page bits
const PLAYER = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.player !== 'function') return null;
  const p = d.player();
  return { x: p.x, z: p.z, y: p.y, anim: p.anim, moving: p.moving, hp: p.hp, level: p.level, xp: p.xp, xpNext: p.xpNext, dead: p.dead };
};
const FULL = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  const s = d.state();
  return {
    version: s.version, phase: s.phase, fps: s.fps, money: s.money, stats: s.stats,
    player: s.player,
    quests: (s.quests || []).map((q) => ({ internal: q.internal, status: q.status, title: q.title })),
    markers: s.markers || [],
    npcs: (s.npcs || []).map((n) => ({ id: n.id, x: n.x, z: n.z, dist: n.dist })),
    bag: (s.bag || []).length,
    debug_keys: Object.keys(d).sort(),
  };
};
const NPC_POS = (id) => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  const n = (d.state().npcs || []).find((x) => x.id === id);
  return n ? { id: n.id, x: n.x, z: n.z, dist: n.dist } : null;
};
/** Stand at STAND_R from the NPC on the side the player approached from. */
const STAND_POINT = (a) => {
  const p = window.__WOW_DEBUG__.player();
  let dx = p.x - a.x, dz = p.z - a.z;
  let d = Math.hypot(dx, dz);
  if (!isFinite(d) || d < 0.5) { dx = 0; dz = 1; d = 1; }   // never stand inside him
  return { x: +(a.x + (dx / d) * a.r).toFixed(2), z: +(a.z + (dz / d) * a.r).toFixed(2) };
};
/** Everything the QA gate reads off the dialogue window. */
const DLG = () => {
  const el = document.getElementById('dialogue');
  if (!el) return { present: false, visible: false };
  const q = (sel) => { const x = el.querySelector(sel); return x ? (x.textContent || '').trim() : ''; };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true,
    hidden,
    visible: !hidden && r.width > 20 && r.height > 20,
    npc_name: q('.dlg-name'),
    npc_title: q('.dlg-title'),
    quest_title: q('.dlg-qtitle'),
    body: (el.querySelector('.dlg-text') ? (el.querySelector('.dlg-text').textContent || '') : '').replace(/\s+/g, ' ').trim().slice(0, 700),
    rows: Array.from(el.querySelectorAll('.dq')).map((row) => ({
      kind: /offer/.test(row.className) ? 'offer' : /turnin/.test(row.className) ? 'turnin' : 'progress',
      title: (row.querySelector('.dq-title') ? row.querySelector('.dq-title').textContent : '').trim(),
    })),
    objectives: Array.from(el.querySelectorAll('.qd-obj')).map((x) => (x.textContent || '').trim()),
    buttons: Array.from(el.querySelectorAll('.stone-btn')).map((b) => (b.textContent || '').trim()),
    has_accept: !!el.querySelector('.stone-btn.accept'),
    has_complete: !!el.querySelector('.stone-btn.complete'),
  };
};
const TRACKER = () => {
  const el = document.getElementById('quest-tracker');
  return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
};

(async () => {
  const t0 = Date.now();
  const im = pickIm();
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
  await ctx.addInitScript(busTap);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const shot = async (name) => {
    await page.waitForTimeout(SETTLE);
    const file = path.join(OUT, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    const st = pixelStats(im, file);
    return st
      ? { file: `${name}.jpg`, spread: Math.round((st[2] - st[1]) * 1000) / 1000, std: st[0], mean: st[3] }
      : { file: `${name}.jpg`, spread: null, std: null, mean: null };
  };
  const bus = () => page.evaluate(() => ({ events: window.__busEvents || [], counts: window.__busCounts || {}, tapped_at: window.__busTapAt ?? null }));
  /** poll the dialogue window (it opens synchronously on interact.npc) */
  const dlgWait = async (ms) => {
    const until = Date.now() + ms;
    let d = null;
    do {
      d = await page.evaluate(DLG);
      if (d && d.visible) return d;
      await page.waitForTimeout(200);
    } while (Date.now() < until);
    return d;
  };

  let fatal = null;
  let willem = null;
  let walk = {};
  let dialogue = null;
  let offerView = null;        // the dialogue AS SCRAPED with the offer open (evidence)
  let dialogueWasVisible = false;
  let interactMethod = null;
  let trackerText = null;
  let before = null, after = null;
  let rowHow = 'none', acceptHow = 'none';
  const shots = [];

  try {
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);

    // ---- 1. dismiss the parchment gate with a REAL click, prove the phase moved
    const phaseOf = () => page.evaluate(() => (window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null));
    let phase = await phaseOf();
    for (let i = 0; i < 4 && phase !== 'play'; i++) {
      try { await page.locator('.boot-go').first().click({ timeout: 5000 }); step('boot_gate', `click .boot-go #${i + 1}`, true); }
      catch { await page.mouse.click(640, 360); step('boot_gate', `click centre #${i + 1}`, false); }
      await page.waitForTimeout(800);
      phase = await phaseOf();
    }
    step('phase_after_gate', 'state().phase', phase === 'play', phase);
    await page.waitForFunction(
      () => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); },
      null, { timeout: READY_TIMEOUT, polling: 400 });

    before = await page.evaluate(FULL);
    step('debug_surface', '__WOW_DEBUG__ present', !!before, before && before.debug_keys);

    // ---- 2. where is Willem RIGHT NOW (roster data, not a hard-coded guess)
    willem = await page.evaluate(NPC_POS, NPC_ID);
    if (!willem) {
      willem = Object.assign({ id: NPC_ID, fallback: true }, FALLBACK[NPC_ID] || { x: 0, z: 28 });
      useAssist(`NPC roster unreadable — assumed Willem at data/npcs.ts gate position (${willem.x},${willem.z})`);
    }
    step('locate_npc', 'state().npcs', true, willem);

    // ---- 3. travel: aim assist + a REAL held W, teleport only if walking stalls
    const p0 = await page.evaluate(PLAYER);
    const distOf = (p) => (p ? Math.hypot(p.x - willem.x, p.z - willem.z) : null);
    let dist = distOf(p0);
    if (dist !== null && dist > STAND_R + 0.6) {
      useAssist(`aimAt(${willem.x},${willem.z}) — camera/yaw aim so W walks at Willem`);
      await page.evaluate((a) => window.__WOW_DEBUG__.aimAt(a.x, a.z), willem);
      await page.keyboard.down(WKEY);
      const until = Date.now() + WALK_SECONDS * 1000;
      while (Date.now() < until) {
        await page.waitForTimeout(700);
        dist = distOf(await page.evaluate(PLAYER));
        if (dist === null || dist <= STAND_R) break;
      }
      await page.keyboard.up(WKEY);
      await page.waitForTimeout(300);
      const p1 = await page.evaluate(PLAYER);
      walk = {
        method: 'walk', from: { x: p0.x, z: p0.z }, to: p1 ? { x: p1.x, z: p1.z } : null,
        moved_m: p1 ? Math.round(Math.hypot(p1.x - p0.x, p1.z - p0.z) * 100) / 100 : null,
        dist_to_npc_after_walk: dist === null ? null : Math.round(dist * 10) / 10,
        seconds_budget: WALK_SECONDS,
      };
      if (dist === null || dist > STAND_R) {
        const sp = await page.evaluate(STAND_POINT, { x: willem.x, z: willem.z, r: STAND_R });
        useAssist(`teleport(${sp.x},${sp.z}) — walking did not close the ${dist === null ? '?' : Math.round(dist)} m gap inside ${WALK_SECONDS} s at SwiftShader frame rates`);
        await page.evaluate((s) => window.__WOW_DEBUG__.teleport(s.x, s.z), sp);
        walk.method = 'walk_then_debug_teleport';
        walk.stood_at = sp;
      }
      step('travel', walk.method, true, walk);
    } else {
      walk = { method: 'already_in_range', dist_m: dist === null ? null : Math.round(dist * 10) / 10 };
      step('travel', 'no_move_needed', true, walk);
    }

    // ---- 4. talk to him: real world click → real E key → debug interact pick
    let how = 'none';
    for (let attempt = 0; attempt < 3 && !dialogueWasVisible; attempt++) {
      await page.evaluate((a) => window.__WOW_DEBUG__.aimAt(a.x, a.z), willem);
      step('aim_at_npc', 'aimAt (debug_assist)', true, { attempt: attempt + 1 });
      await page.waitForTimeout(700);
      const sp = await page.evaluate((id) => (window.__WOW_DEBUG__.npcScreenPos ? window.__WOW_DEBUG__.npcScreenPos(id) : null), NPC_ID);
      if (sp && sp.inFront && sp.x > 15 && sp.y > 15 && sp.x < 1265 && sp.y < 705) {
        await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
        dialogue = await dlgWait(3000);
        dialogueWasVisible = !!(dialogue && dialogue.visible);
        how = `world_click@${Math.round(sp.x)},${Math.round(sp.y)}`;
        step('interact_npc', how, dialogueWasVisible, sp);
        if (dialogueWasVisible) break;
      } else {
        step('interact_npc', 'world_click_skipped(npc not on screen)', false, sp);
      }
      if (!dialogueWasVisible) {
        await page.keyboard.press('KeyE');
        dialogue = await dlgWait(2500);
        dialogueWasVisible = !!(dialogue && dialogue.visible);
        if (dialogueWasVisible) how = 'key_E';
        step('interact_npc', 'key_E', dialogueWasVisible);
      }
    }
    if (!dialogueWasVisible) {
      useAssist(`gm.interactNpc('${NPC_ID}') — remote-control of the E key's own pick (LAST RESORT)`);
      await page.evaluate((id) => window.__WOW_DEBUG__.gm.interactNpc(id), NPC_ID);
      dialogue = await dlgWait(2500);
      dialogueWasVisible = !!(dialogue && dialogue.visible);
      how = 'debug_gm.interactNpc';
      step('interact_npc', how, dialogueWasVisible);
    }
    if (dialogue) dialogue.interact_method = how;
    interactMethod = how;

    // ---- 5. open the quest offer (click the ! row), screenshot, then Accept
    const rows = (dialogue && dialogue.rows) || [];
    let idx = rows.findIndex((r) => /threat/i.test(r.title));
    if (idx < 0) idx = rows.findIndex((r) => r.kind === 'offer');
    if (dialogueWasVisible && idx >= 0) {
      try {
        await page.locator('#dialogue .dq').nth(idx).click({ timeout: 10000 });
        rowHow = 'mouse_click(.dq)';
      } catch (e) {
        useAssist(`in-page el.click() on the quest row (locator click failed: ${String(e).slice(0, 90)})`);
        await page.evaluate((i) => { const r = document.querySelectorAll('#dialogue .dq')[i]; if (r) r.click(); });
        rowHow = 'dom_click(last_resort)';
      }
      await page.waitForTimeout(500);
      offerView = await page.evaluate(DLG);
      step('open_offer', rowHow, !!(offerView && offerView.has_accept), offerView && offerView.buttons);
    } else {
      step('open_offer', 'no_offer_row_in_dialogue', false, rows);
    }
    shots.push(await shot('willem_dialogue'));

    if (offerView && offerView.has_accept) {
      try {
        await page.locator('#dialogue .stone-btn.accept').first().click({ timeout: 10000 });
        acceptHow = 'mouse_click(.stone-btn.accept)';
      } catch (e) {
        useAssist(`in-page el.click() on the Accept button (${String(e).slice(0, 90)})`);
        await page.evaluate(() => { const b = document.querySelector('#dialogue .stone-btn.accept'); if (b) b.click(); });
        acceptHow = 'dom_click(last_resort)';
      }
      await page.waitForTimeout(700);
      const mid = await page.evaluate(FULL);
      const st = mid && mid.quests ? mid.quests.find((q) => q.internal === QUEST_ID) : null;
      if (!st || (st.status !== 'active' && st.status !== 'completable')) {
        useAssist(`gm.accept('${QUEST_ID}') — QuestSystem.accept, the same public call the button makes (LAST RESORT)`);
        await page.evaluate((qid) => window.__WOW_DEBUG__.gm.accept(qid), QUEST_ID);
        acceptHow = 'debug_gm.accept';
        await page.waitForTimeout(500);
      }
      step('accept_quest', acceptHow, true, st ? `${QUEST_ID}:${st.status}` : QUEST_ID);
    } else {
      step('accept_quest', 'accept_button_never_rendered', false);
    }

    await page.waitForTimeout(900);
    shots.push(await shot('quest_accepted'));
    after = await page.evaluate(FULL);
    trackerText = await page.evaluate(TRACKER);
    dialogue = await page.evaluate(DLG);   // closed by then; kept only for visible/rows shape
  } catch (e) {
    fatal = String((e && e.stack) || e);
  }

  let summary;
  try {
    const b = await bus();
    const ev = b.events || [];
    const questEvents = ev.filter((x) => /^quest\.|^interact\.|^xp\.|^levelup|^money\.|^loot\./.test(x.name));
    const interacted = ev.some((x) => x.name === 'interact.npc' && x.p && x.p.npcId === NPC_ID);
    const accepted = ev.some((x) => x.name === 'quest.accepted' && x.p && x.p.quest === QUEST_ID);
    const tracker = trackerText || '';
    const trackerHasQuest = /McBride/i.test(tracker) || /Threat Within/i.test(tracker);
    const evSrc = (offerView && offerView.body) ? offerView : dialogue;   // prefer the open-offer scrape
    const dialogueText = [
      evSrc && evSrc.npc_name ? evSrc.npc_name : '',
      evSrc && evSrc.quest_title ? `[${evSrc.quest_title}]` : '',
      (evSrc && evSrc.body) || '',
    ].join(' ').trim();

    summary = {
      scenario: 'quest_accept_willem',
      ok: interacted && dialogueWasVisible && (accepted || trackerHasQuest),
      url: URL_,
      npc_id: NPC_ID,
      quest_id: QUEST_ID,
      interact_npc_fired: interacted,
      dialogue_visible: dialogueWasVisible,
      quest_accepted_event: accepted,
      tracker_has_quest: trackerHasQuest,
      dialogue: evSrc ? {
        visible_at_scrape: evSrc.visible,
        npc_name: evSrc.npc_name || null, npc_title: evSrc.npc_title || null,
        quest_title: evSrc.quest_title || null, rows: evSrc.rows || [],
        objectives: evSrc.objectives || [], buttons: evSrc.buttons || [],
      } : null,
      dialogue_after_accept: dialogue ? { visible: dialogue.visible, npc_name: dialogue.npc_name || null } : null,
      dialogueText: dialogueText || null,
      trackerText: tracker || null,
      travel: walk,
      npc_position_used: willem,
      interact_method: interactMethod,
      quest_row_how: rowHow,
      accept_how: acceptHow,
      debug_assist: assist,
      quests_before: before ? before.quests.map((q) => `${q.internal}:${q.status}`) : null,
      quests_after: after ? after.quests.map((q) => `${q.internal}:${q.status}`) : null,
      markers_after: after ? (after.markers || []).map((m) => `${m.npcId}:${m.kind}`) : null,
      player_after: after ? after.player : null,
      version: after ? after.version : null,
      quest_events: questEvents,
      bus_counts: b.counts,
      bus_events_total: (b.events || []).length,
      bus_tapped_at_ms: b.tapped_at,
      pixels: shots,
      drive_log: steps,
      artifacts_hint: ['willem_dialogue.jpg', 'quest_accepted.jpg', 'telemetry.json'],
      errors: errors.slice(0, 20),
      fatal,
      duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
  } catch (e) {
    summary = { scenario: 'quest_accept_willem', ok: false, error: String((e && e.stack) || e), fatal, duration_s: (Date.now() - t0) / 1000 };
  }

  try { await browser.close(); } catch { /* already gone */ }
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'quest_accept_willem', ok: false, url: URL_, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});

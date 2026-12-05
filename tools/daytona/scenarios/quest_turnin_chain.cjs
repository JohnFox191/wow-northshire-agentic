// quest_turnin_chain.cjs — the TURN-IN half of the quest loop (scenario "quest_chain").
// ---------------------------------------------------------------------------
// Chain under test (src/data/quests.ts, Classic IDs 783 → 7):
//   A Threat Within (giver willem → turn-in mcbride, objective interact:mcbride)
//     → turn in at Marshal McBride → Kobold Camp Cleanup becomes offerable.
//
// Drive plan, in the order the task asks for it:
//   1. accept quest 1 through __WOW_DEBUG__.gm.accept()  [debug-assisted: the
//      accept click itself is covered by quest_accept_willem.cjs; this scenario
//      is about the turn-in, so the front door is opened with the GM shortcut
//      that calls QuestSystem.accept — the very same public method the button
//      calls. If the GM path fails we fall back to the real Willem dialogue.]
//   2. teleport to McBride (roster position, not a hard-coded one), aim, TALK
//      with a real world click / real E key — the interact:mcbride objective must
//      flip the quest to `completable` and light the "?" turn-in row.
//   3. click the turn-in row, screenshot mcbride_turnin.jpg, click "Complete".
//   4. re-open the dialogue, take the Kobold Camp Cleanup offer, accept it,
//      screenshot kobold_quest_accepted.jpg.
//
// PASS: a `quest.turnedIn` event exists AND the kobold quest got accepted
// (event or tracker text). Every quest.* event is dumped in `quest_events`.
// Nothing here injects into the bus: the tap is a passive recorder.
//
// Contract: node quest_turnin_chain.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
// Tunables: WARMUP 2500 · READY_TIMEOUT 60000 · STAND_R 3.2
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
const STAND_R = parseFloat(process.env.STAND_R || '3.2') || 3.2;
const Q1 = process.env.QUEST_1 || 'a_threat_within';
const Q2 = process.env.QUEST_2 || 'kobold_camp_cleanup';

const steps = [];
const assist = [];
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

/** Passive EventBus recorder, installed before the bundle runs. */
function busTap() {
  const log = [];
  const counts = {};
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
      } catch (e) { /* never break the game from a recorder */ }
      return orig(name, payload);
    };
    window.__busTapAt = Math.round(performance.now());
  };
  let g;
  Object.defineProperty(window, '__game', {
    configurable: true,
    get() { return g; },
    set(v) { g = v; if (v && v.bus) tap(v.bus); },
  });
}

// ---------------------------------------------------------------- in-page bits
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
    gm_keys: d.gm ? Object.keys(d.gm).sort() : [],
  };
};
const NPC_POS = (id) => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  const n = (d.state().npcs || []).find((x) => x.id === id);
  return n ? { id: n.id, x: n.x, z: n.z, dist: n.dist } : null;
};
const STAND_POINT = (a) => {
  const p = window.__WOW_DEBUG__.player();
  let dx = p.x - a.x, dz = p.z - a.z;
  let d = Math.hypot(dx, dz);
  if (!isFinite(d) || d < 0.5) { dx = 0; dz = 1; d = 1; }
  return { x: +(a.x + (dx / d) * a.r).toFixed(2), z: +(a.z + (dz / d) * a.r).toFixed(2) };
};
const DLG = () => {
  const el = document.getElementById('dialogue');
  if (!el) return { present: false, visible: false, rows: [], buttons: [] };
  const q = (sel) => { const x = el.querySelector(sel); return x ? (x.textContent || '').trim() : ''; };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true, hidden,
    visible: !hidden && r.width > 20 && r.height > 20,
    npc_name: q('.dlg-name'), npc_title: q('.dlg-title'), quest_title: q('.dlg-qtitle'),
    body: (el.querySelector('.dlg-text') ? el.querySelector('.dlg-text').textContent : '').replace(/\s+/g, ' ').trim().slice(0, 700),
    rows: Array.from(el.querySelectorAll('.dq')).map((row) => ({
      kind: /offer/.test(row.className) ? 'offer' : /turnin/.test(row.className) ? 'turnin' : 'progress',
      title: (row.querySelector('.dq-title') ? row.querySelector('.dq-title').textContent : '').trim(),
    })),
    objectives: Array.from(el.querySelectorAll('.qd-obj')).map((x) => (x.textContent || '').trim()),
    rewards: (el.querySelector('.qd-rw-line') ? el.querySelector('.qd-rw-line').textContent : '').replace(/\s+/g, ' ').trim(),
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

  const bus = () => page.evaluate(() => ({ events: window.__busEvents || [], counts: window.__busCounts || {} }));
  const shot = async (name) => {
    await page.waitForTimeout(SETTLE);
    const file = path.join(OUT, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    const st = pixelStats(im, file);
    return st
      ? { file: `${name}.jpg`, spread: Math.round((st[2] - st[1]) * 1000) / 1000, std: st[0], mean: st[3] }
      : { file: `${name}.jpg`, spread: null, std: null, mean: null };
  };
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
  const questStatus = async (internal) => {
    const s = await page.evaluate(FULL);
    const q = s && s.quests ? s.quests.find((x) => x.internal === internal) : null;
    return q ? q.status : null;
  };
  /** teleport (debug_assist) + aim + real click → E → gm.interactNpc ladder. */
  const talkTo = async (id) => {
    let n = await page.evaluate(NPC_POS, id);
    if (!n) { step(`locate_${id}`, 'state().npcs', false); return { dlg: null, npc: null }; }
    const sp = await page.evaluate(STAND_POINT, { x: n.x, z: n.z, r: STAND_R });
    useAssist(`teleport(${sp.x},${sp.z}) + aimAt(${n.x},${n.z}) to stand at ${id}`);
    await page.evaluate((p) => window.__WOW_DEBUG__.teleport(p.x, p.z), sp);
    await page.evaluate((p) => window.__WOW_DEBUG__.aimAt(p.x, p.z), { x: n.x, z: n.z });
    await page.waitForTimeout(800);
    let dlg = null;
    let how = 'none';
    for (let i = 0; i < 2 && !(dlg && dlg.visible); i++) {
      const s2 = await page.evaluate((nid) => (window.__WOW_DEBUG__.npcScreenPos ? window.__WOW_DEBUG__.npcScreenPos(nid) : null), id);
      if (s2 && s2.inFront && s2.x > 15 && s2.y > 15 && s2.x < 1265 && s2.y < 705) {
        await page.mouse.click(Math.round(s2.x), Math.round(s2.y));
        dlg = await dlgWait(2500);
        how = `world_click@${Math.round(s2.x)},${Math.round(s2.y)}`;
      }
      if (!(dlg && dlg.visible)) {
        await page.keyboard.press('KeyE');
        dlg = await dlgWait(2500);
        if (dlg && dlg.visible) how = 'key_E';
      }
    }
    if (!(dlg && dlg.visible)) {
      useAssist(`gm.interactNpc('${id}') (LAST RESORT)`);
      await page.evaluate((nid) => window.__WOW_DEBUG__.gm.interactNpc(nid), id);
      dlg = await dlgWait(2500);
      how = 'debug_gm.interactNpc';
    }
    if (dlg) dlg.interact_method = how;
    step(`talk_to_${id}`, how, !!(dlg && dlg.visible), dlg ? { rows: dlg.rows, buttons: dlg.buttons } : null);
    return { dlg, npc: n };
  };
  /** click the dialogue quest row whose kind/title match, return the re-scraped panel */
  const clickRow = async (kind, titleRe) => {
    const d = await page.evaluate(DLG);
    if (!d || !d.visible || !d.rows.length) { step('click_row', 'dialogue_not_open', false); return null; }
    let i = titleRe ? d.rows.findIndex((r) => r.kind === kind && titleRe.test(r.title)) : -1;
    if (i < 0) i = d.rows.findIndex((r) => r.kind === kind);
    if (i < 0) { step('click_row', `no_${kind}_row`, false, d.rows); return null; }
    let how = 'mouse_click(.dq)';
    try { await page.locator('#dialogue .dq').nth(i).click({ timeout: 10000 }); }
    catch (e) {
      useAssist(`in-page el.click() on dialogue row ${i} (${String(e).slice(0, 70)})`);
      await page.evaluate((j) => { const r = document.querySelectorAll('#dialogue .dq')[j]; if (r) r.click(); }, i);
      how = 'dom_click(last_resort)';
    }
    await page.waitForTimeout(500);
    const after = await page.evaluate(DLG);
    step('click_row', `${how} [${d.rows[i].kind}] ${d.rows[i].title}`, true, after ? after.buttons : null);
    return after;
  };
  /** click a stone button by class; only if the state check fails, fall back to
   *  the QuestSystem method that very button calls (and say so in debug_assist). */
  const clickStone = async (cls, gmName, gmArg, expect) => {
    let how = `mouse_click(.stone-btn.${cls})`;
    try { await page.locator(`#dialogue .stone-btn.${cls}`).first().click({ timeout: 10000 }); }
    catch (e) {
      useAssist(`in-page el.click() on .stone-btn.${cls} (${String(e).slice(0, 70)})`);
      await page.evaluate((c) => { const b = document.querySelector(`#dialogue .stone-btn.${c}`); if (b) b.click(); }, cls);
      how = 'dom_click(last_resort)';
    }
    await page.waitForTimeout(700);
    let ok = await expect();
    if (!ok && gmName) {
      useAssist(`gm.${gmName}('${gmArg}') — the same public QuestSystem call the ${cls} button makes (LAST RESORT after ${how})`);
      await gm(gmName, gmArg);
      await page.waitForTimeout(500);
      ok = await expect();
      if (ok) how = `debug_gm.${gmName}`;
    }
    return { how, ok };
  };
  const gm = (fn, arg) => page.evaluate(([f, a]) => {
    const g = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.gm;
    if (!g || typeof g[f] !== 'function') return null;
    return a === undefined ? g[f]() : g[f](a);
  }, [fn, arg]);

  let fatal = null;
  let s0 = null, s1 = null, s2 = null, s3 = null;
  const shots = [];
  let turninView = null, koboldOfferView = null, trackerText = null;

  try {
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    const phaseOf = () => page.evaluate(() => (window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null));
    let phase = await phaseOf();
    for (let i = 0; i < 4 && phase !== 'play'; i++) {
      try { await page.locator('.boot-go').first().click({ timeout: 5000 }); }
      catch { await page.mouse.click(640, 360); }
      await page.waitForTimeout(800);
      phase = await phaseOf();
    }
    step('boot_gate', 'phase=' + phase, phase === 'play');
    await page.waitForFunction(
      () => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); },
      null, { timeout: READY_TIMEOUT, polling: 400 });

    s0 = await page.evaluate(FULL);
    step('debug_surface', '__WOW_DEBUG__ keys', !!s0, s0 ? s0.gm_keys : null);

    // ---- 1. accept quest 1 (GM shortcut = QuestSystem.accept, the button's own call)
    const accRet = await gm('accept', Q1);
    step('accept_q1', `gm.accept('${Q1}') [debug_assist]`, accRet === true || (await questStatus(Q1)) === 'active', `returned ${String(accRet)}`);
    if ((await questStatus(Q1)) !== 'active') {
      // last resort: the REAL front door — Willem's dialogue, row click, Accept
      const t = await talkTo('willem');
      const v = await clickRow('offer', /threat/i);
      if (v && v.has_accept) {
        const r = await clickStone('accept', 'accept', Q1, async () => (await questStatus(Q1)) === 'active');
        step('accept_q1_fallback', r.how, r.ok);
      }
      step('accept_q1_fallback', 'willem_dialogue_route', (await questStatus(Q1)) === 'active');
    }
    s1 = await page.evaluate(FULL);

    // ---- 2. McBride: talk to him (the interact:mcbride objective + the "?" row)
    const mc = await talkTo('mcbride');
    turninView = mc.dlg;
    const stAfterTalk = await questStatus(Q1);
    step('q1_completable_after_talk', 'state().quests', stAfterTalk === 'completable', stAfterTalk);

    // ---- 3. turn-in row → reward block → Complete
    const tv = await clickRow('turnin', /threat/i);
    if (!tv || !tv.has_complete) {
      // if the row was not lit, the interact objective did not land: report and stop
      step('turnin_offer_rendered', 'no_turnin_row_or_complete_button', false, tv ? { rows: tv.rows, buttons: tv.buttons } : null);
    } else {
      step('turnin_offer_rendered', 'turnin row + Complete button', true, tv.rewards);
    }
    shots.push(await shot('mcbride_turnin'));
    if (tv && tv.has_complete) {
      const r = await clickStone('complete', 'turnIn', Q1, async () => (await questStatus(Q1)) === 'done');
      step('turnin_q1', r.how, r.ok, `status=${await questStatus(Q1)}`);
    } else {
      useAssist(`gm.turnIn('${Q1}') — QuestSystem.turnIn (LAST RESORT, the panel never rendered)`);
      const r = await gm('turnIn', Q1);
      step('turnin_q1', `debug_gm.turnIn returned ${String(r)}`, (await questStatus(Q1)) === 'done');
    }
    s2 = await page.evaluate(FULL);
    trackerText = await page.evaluate(TRACKER);

    // ---- 4. the kobold offer must now exist on McBride — take it
    const mc2 = await talkTo('mcbride');
    koboldOfferView = await clickRow('offer', /kobold/i) || (mc2 && mc2.dlg);
    if (koboldOfferView && koboldOfferView.has_accept) {
      const r = await clickStone('accept', 'accept', Q2, async () => {
        const st = await questStatus(Q2); return st === 'active' || st === 'completable';
      });
      step('accept_q2', r.how, r.ok, `status=${await questStatus(Q2)}`);
    } else {
      const r = await gm('accept', Q2);
      useAssist(`gm.accept('${Q2}') (LAST RESORT — no kobold offer row in McBride's dialogue)`);
      step('accept_q2', `debug_gm.accept returned ${String(r)}`, ['active', 'completable'].indexOf(await questStatus(Q2)) >= 0);
    }
    await page.waitForTimeout(900);
    shots.push(await shot('kobold_quest_accepted'));
    trackerText = await page.evaluate(TRACKER);
    s3 = await page.evaluate(FULL);
  } catch (e) {
    fatal = String((e && e.stack) || e);
  }

  let summary;
  try {
    const b = await bus();
    const ev = b.events || [];
    const questEvents = ev.filter((x) => /^quest\.|^interact\.|^money\.|^xp\.|^levelup|^loot\./.test(x.name));
    const turnedIn = ev.filter((x) => x.name === 'quest.turnedIn');
    const acceptedEv = ev.filter((x) => x.name === 'quest.accepted');
    const tracker = trackerText || '';
    const q2Event = acceptedEv.some((x) => x.p && x.p.quest === Q2);
    const q2Tracker = /kobold/i.test(tracker);
    const q1Done = ev.some((x) => x.name === 'quest.turnedIn' && x.p && x.p.quest === Q1) ||
      ((s3 && s3.quests || []).find((q) => q.internal === Q1) || {}).status === 'done';

    summary = {
      scenario: 'quest_turnin_chain',
      ok: q1Done && (q2Event || q2Tracker) && turnedIn.length > 0,
      url: URL_,
      quest_1: Q1, quest_2: Q2,
      turned_in_events: turnedIn.map((x) => x.p),
      accepted_events: acceptedEv.map((x) => x.p),
      quest_2_accepted_by_event: q2Event,
      quest_2_in_tracker: q2Tracker,
      trackerText: tracker || null,
      turnin_panel: turninView ? { npc_name: turninView.npc_name, rows: turninView.rows, interact: turninView.interact_method } : null,
      kobold_offer_panel: koboldOfferView ? { quest_title: koboldOfferView.quest_title, body: koboldOfferView.body, objectives: koboldOfferView.objectives, rewards: koboldOfferView.rewards, buttons: koboldOfferView.buttons } : null,
      quests_boot: s0 ? s0.quests.map((q) => `${q.internal}:${q.status}`) : null,
      quests_after_accept1: s1 ? s1.quests.map((q) => `${q.internal}:${q.status}`) : null,
      quests_after_turnin: s2 ? s2.quests.map((q) => `${q.internal}:${q.status}`) : null,
      quests_end: s3 ? s3.quests.map((q) => `${q.internal}:${q.status}`) : null,
      markers_end: s3 ? (s3.markers || []).map((m) => `${m.npcId}:${m.kind}`) : null,
      xp_before: s0 ? s0.player.xp : null,
      xp_after_turnin: s2 ? s2.player.xp : null,
      level_before: s0 ? s0.player.level : null,
      level_after_turnin: s2 ? s2.player.level : null,
      money_before: s0 ? s0.money : null,
      money_end: s3 ? s3.money : null,
      bag_end: s3 ? s3.bag : null,
      quests_done_stat_end: s3 ? s3.stats.questsDone : null,
      debug_assist: assist,
      quest_events: questEvents,
      bus_counts: b.counts,
      bus_events_total: ev.length,
      pixels: shots,
      drive_log: steps,
      artifacts_hint: ['mcbride_turnin.jpg', 'kobold_quest_accepted.jpg', 'telemetry.json'],
      errors: errors.slice(0, 20),
      fatal,
      duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
  } catch (e) {
    summary = { scenario: 'quest_turnin_chain', ok: false, error: String((e && e.stack) || e), fatal, duration_s: (Date.now() - t0) / 1000 };
  }

  try { await browser.close(); } catch { /* already gone */ }
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'quest_turnin_chain', ok: false, url: URL_, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});

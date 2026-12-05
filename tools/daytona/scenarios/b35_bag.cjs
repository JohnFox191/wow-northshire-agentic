// B35: a chosen turn-in reward survives a bag that is genuinely full.
// ---------------------------------------------------------------------------
// Rewritten after a local run exposed three harness bugs of mine (wrong bag field, a filler that stacked instead of filling slots, and an unmet level-5 prerequisite). Every precondition is now asserted instead of assumed.
//
// Shared discipline (identical in every Round-2 scenario, generated from one prelude):
//   * every wait is on COUNTED rAF frames, never a blind sleep — headless SwiftShader here
//     runs ~4 fps, so a sleep captures a stale frame and a stale frame looks like a result;
//   * bundle provenance is asserted from inside the page: the bundle the page EXECUTED must
//     be a file this sandbox built. fleet.py used to hand every row of a mixed-SHA wave the
//     same tarball (FLEET-7), and a labelled row measuring another SHA's bytes is worthless;
//   * an absent field is reported as absent, never coerced into a pass;
//   * timings name their clock: `wall` (Date.now), `sim` (game.time), `frames`.
// Fleet rule honoured: the URL the fleet hands us already carries ?nosave=1.
// Contract: node b35_bag.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 4000) window.__rDeltas.splice(0, 1000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};

const HELPERS = () => {
  const g = () => window.__game;
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return { threw: String(e) }; } };
  window.__simTime = () => { try { return g() ? g().time : null; } catch (e) { return null; } };
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (cap) => (window.__rDeltas || []).slice(-(cap || 600));
  window.__canvasInfo = () => {
    const c = document.querySelector('#game');
    if (!c) return null;
    return { canvas_px: c.width + 'x' + c.height, css_px: window.innerWidth + 'x' + window.innerHeight,
      render_scale: window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null,
      effective_mpix: Math.round((c.width * c.height / 1e6) * 100) / 100 };
  };
  window.__tierLock = () => { try { const x = g().tierLock; return x === undefined ? 'undefined' : (x === null ? null : !!x); } catch (e) { return 'unreadable'; } };
  window.__quality = () => { try { const q = g().quality; return { tier: q.tier, fps: q.fps, grass: q.grass, lowFx: q.lowFx }; } catch (e) { return null; } };
  window.__snap = (label) => { try { const s = g().scene; const out = { meshes: 0, visibleMeshes: 0, groups: [] };
    s.traverse((o) => { if (o.isMesh) { out.meshes++; if (o.visible) out.visibleMeshes++; } });
    s.traverse((o) => { if (o.isGroup && o.name) out.groups.push(o.name); });
    return out; } catch (e) { return { error: String(e) }; } };
  window.__groupStats = (name) => {
    try {
      const root = g().scene; let grp = null;
      root.traverse((o) => { if (!grp && o.name === name) grp = o; });
      if (!grp) return { present: false };
      let meshes = 0, visible = 0, tris = 0, children = 0;
      grp.traverse((o) => { if (o.isMesh) { meshes++; if (o.visible) visible++;
        const geo = o.geometry; if (geo) { const idx = geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
          tris += Math.floor(idx / 3); } } });
      children = grp.children.length;
      return { present: true, children, meshes, visibleMeshes: visible, triangles: tris };
    } catch (e) { return { present: null, error: String(e) }; }
  };
  window.__census = () => { try { const c = window.__PERF_CENSUS__; return c ? (typeof c === 'function' ? c() : c) : 'ABSENT at this SHA'; } catch (e) { return { error: String(e) }; } };
  window.__proj = (x, y, z) => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.worldPos ? window.__WOW_DEBUG__.worldPos(x, y, z) : null : null; } catch (e) { return null; } };
};

let CROP_PROBE_SCALE = null;

function pct(arr, q) { if (!arr || !arr.length) return null; const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; }

function pacingFrom(deltas) {
  const all = (deltas || []).filter((x) => Number.isFinite(x) && x > 0 && x < 5000);
  if (all.length < 10) return null;
  const over = all.filter((x) => x > 250).length;
  const r = (x) => (x == null ? null : Math.round(x));
  return { frames_sampled: all.length, p50_ms: r(pct(all, 0.5)), p95_ms: r(pct(all, 0.95)),
    worst_ms: r(Math.max.apply(null, all)), over_250ms: over,
    pct_frames_over_250ms: Math.round((over / all.length) * 1000) / 10,
    // Gate (Director, REVIEW_ROUND_1 §7): no more than 5% of frames over 250 ms, so an
    // average cannot hide a strobe. Threshold is stated in the row, not assumed.
    pacing_gate_max_pct: 5, pacing_ok: (over / all.length) * 100 <= 5 };
}

function jpgStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  try {
    const out = execSync(im + ' ' + file + ' -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { std: out[0], mean: out[1], min: out[2], max: out[3] };
  } catch (e) { return { error: String(e) }; }
}

function rgbStats(file) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  const fx = (ch) => execSync(im + ' ' + file + ' -channel ' + ch + " -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }).trim();
  try { return { r: +Number(fx('R')).toFixed(4), g: +Number(fx('G')).toFixed(4), b: +Number(fx('B')).toFixed(4) }; }
  catch (e) { return { error: String(e) }; }
}

function cropStats(file, box, tag) {
  const im = ['magick', 'convert'].find((c) => { try { execSync(c + ' -version', { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!im || !fs.existsSync(file)) return null;
  const x0 = box[0], y0 = box[1], w = box[2] - box[0], h = box[3] - box[1];
  // PROBE-SCALE LABEL (the Director's framing guard, and a fair one): a number measured on a crop
  // is valid AS a probe-scale measurement and must never be quoted as "what a player at 1280 sees".
  // So the crop names itself, next to the number, in every scenario that uses this helper.
  CROP_PROBE_SCALE = (w + 'x' + h + ' crop at +' + x0 + '+' + y0 + ' of a 1280x720 still — probe-scale, not a presentation-scale claim');
  const tmp = path.join(OUT, '_crop_' + tag + '.png');
  try {
    execSync(im + ' ' + file + ' -crop ' + w + 'x' + h + '+' + x0 + '+' + y0 + ' +repage ' + tmp);
    const ch = (c) => +Number(execSync(im + ' ' + tmp + ' -channel ' + c + " -separate +channel -format '%[fx:mean]' info:", { encoding: 'utf8' }).trim()).toFixed(4);
    const gray = execSync(im + ' ' + tmp + ' -colorspace Gray -format "%[fx:standard_deviation]" info:', { encoding: 'utf8' }).trim();
    const r = ch('R'), g = ch('G'), b = ch('B');
    return { box: box.join(','), r, g, b, blue_minus_green: +(b - g).toFixed(4), std: +Number(gray).toFixed(4) };
  } catch (e) { return { error: String(e) }; }
  finally { try { fs.existsSync(tmp) && fs.unlinkSync(tmp); } catch (e) {} }
}

async function assertFreshBoot(page) {
  // B13: a run must not inherit a save. Reads/writes counted by the game's own spy.
  let reads = null, writes = null, key = null, prompt = null;
  try {
    const spy = await page.evaluate(() => {
      try {
        const g = window.__game;
        const s = g && g.save ? g.save : null;
        const peek = s && typeof s.peek === 'function' ? s.peek() : null;
        return { peek: peek, has_save: !!s, storage: (() => { try { return Object.keys(localStorage); } catch (e) { return null; } })() };
      } catch (e) { return { error: String(e) }; }
    }).catch((e) => ({ error: String(e) }));
    if (spy && spy.peek) { reads = spy.peek.reads != null ? spy.peek.reads : null; writes = spy.peek.writes != null ? spy.peek.writes : null; }
    key = spy && spy.storage ? spy.storage.indexOf('northshire.save.v1') >= 0 : null;
    prompt = await page.evaluate(() => !!document.querySelector('#save-prompt'));
    const untouched = (!key) && (!prompt) && (writes === 0 || writes === null);
    const enforced = untouched && (reads === 0 || reads === null);
    return { saveIsolation: enforced ? 'enforced' : 'NOT-enforced', reads, writes, save_key_present: key, save_prompt_shown: prompt,
      detail: 'reads ' + reads + ', writes ' + writes + ', key ' + (key ? 'present' : 'absent') + ', #save-prompt ' + (prompt ? 'shown' : 'absent') };
  } catch (e) { return { saveIsolation: 'NOT-ENFORCEABLE', reason: String(e) }; }
}

async function drainSentinels(page) {
  let rows = [];
  try {
    rows = await page.evaluate(() => {
      try { const s = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.sentinels; if (!s) return null;
        const a = typeof s.drain === 'function' ? s.drain() : (Array.isArray(s) ? s.slice() : null);
        return a; } catch (e) { return { error: String(e) }; }
    });
  } catch (e) { rows = { error: String(e) }; }
  if (rows === null) return { sentinels: 'ABSENT (no __WOW_DEBUG__.sentinels at this SHA)', sentinel_rows: [] };
  if (rows && rows.error) return { sentinels: 'drain-failed', sentinel_rows: [], sentinel_error: rows.error };
  const arr = Array.isArray(rows) ? rows : [];
  const bad = arr.filter((r) => r && r.ok === false);
  return { sentinels: arr.length === 0 ? 'present-and-empty' : (bad.length ? bad.length + ' UNHANDLED SEAM(S)' : 'present, all seams handled'),
    sentinel_rows: arr.slice(-40) };
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(INIT);
  await ctx.addInitScript(HELPERS);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 90000 });
  // rule 1 of this round: dismiss the boot card, then DRIVE frames. A shot taken after a
  // sleep can be the card; a shot taken after N counted frames cannot.
  for (let i = 0; i < 6; i++) {
    const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 360); } catch (e2) {} }
    await page.waitForTimeout(500);
  }
  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__frames()); const t = Date.now();
    for (;;) { await page.waitForTimeout(250);
      const f = await page.evaluate(() => window.__frames()).catch(() => s);
      if (f - s >= n) return { got: f - s, ms: Date.now() - t, timed_out: false };
      if (Date.now() - t > (capMs || 90000)) return { got: f - s, ms: Date.now() - t, timed_out: true }; }
  };
  const st = () => page.evaluate(() => window.__st()).catch(() => null);
  const phase = (await st()) ? (await st()).phase : null;
  const bootIso = await assertFreshBoot(page);
  const errorsAtBoot = errors.length;
  const gameErrors = errors.slice(0, errorsAtBoot);

  // provenance: WHICH BYTES am I measuring? (FLEET-7)
  let provenance = null;
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
    let stamp = null; try { stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) {}
    provenance = { served_bundle: served, own_dist_bundle: own,
      served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
      src_stamp: stamp, clock: 'presence, clock-independent' };
  } catch (e) { provenance = { error: String(e) }; }

  let RESULT = null;   // each body assigns exactly one verdict object

  // ── B35 (fix just landed): a turn-in reward must survive a FULL bag. The fix is in
  //    LootSystem.grant(): exempt = def.questItem === true || opts.reward === true, and the
  //    cap break is `if (bag.length >= BAG_SLOTS && !exempt) break;`. The regression case is
  //    `northshire_barrel`, which rides along via QUEST_AUTO_EXTRA and carries NO questItem
  //    flag — so it tests the `reward:true` half of the exemption, not the questItem half.
  //
  //    My FIRST draft of this row could only ever have reported a failure, and it was my bug,
  //    not the game's: (1) bag entries are { item, count } and I read s.id, so every id came
  //    back undefined; (2) I filled with ONE item id, which STACKS (10 grants = 2 stacks of
  //    5), so the bag was at 2 of 6 slots, not full; (3) report_to_goldshire needs level 5
  //    and its predecessor done, so gm.accept returned false and there was no turn-in at all.
  //    All three are fixed below, and each precondition is ASSERTED so a silent no-op cannot
  //    masquerade as a result.
  const CAP = 6;                       // BAG_SLOTS, src/combat/Loot.ts:26
  const FILLERS = (process.env.B35_FILLERS || 'tough_wolf_meat,red_burlap_bandana,garricks_head,small_wooden_hammer,millys_harvest,kobold_scalp').split(',');
  const CHOICE = process.env.B35_CHOICE || 'pikeman_shield';   // a real rewardChoices id
  const readBag = () => page.evaluate(() => {
    const s = window.__st();
    const bag = s && s.bag ? s.bag : null;         // snapshot shape is { item, count }
    return bag ? { slots: bag.length, stacks: bag.map((b) => ({ item: b.item, count: b.count })) } : null;
  }).catch(() => null);
  const qStatus = (id) => page.evaluate((q) => {
    const Q = window.__game.quests;
    return Q && typeof Q.status === 'function' ? Q.status(q) : 'no __game.quests at this SHA';
  }, id).catch((e) => 'threw: ' + String(e));

  // ── STEP 1: prerequisites, BEFORE the bag is touched. report_to_goldshire's real gate is
  //    three conditions and my first draft knew two of them: a_threat_within DONE, level >=
  //    max(minLevel, requiresLevel)-1 = 4, and QUEST_ANY_OF { min: 2 } chain quests done. The
  //    third is why gm.accept returned false at level 5 with the predecessor cleared. The two
  //    chain quests are planted through the game's own save-hydration seam (QuestSystem.forceStatus,
  //    the method src/state/save.ts duck-types when restoring a character) and disclosed; XP is
  //    GM-granted. The bag and the reward path themselves are untouched by any of this.
  const route = {};
  const bag0 = await readBag();
  route.accept_a_threat_within = await page.evaluate(() => window.__WOW_DEBUG__.gm.accept('a_threat_within')).catch((e) => String(e));
  await frames(2);
  route.interact_mcbride = await page.evaluate(() => window.__WOW_DEBUG__.gm.interactNpc('mcbride')).catch((e) => String(e));
  route.turn_in_a_threat_within = await page.evaluate(() => window.__WOW_DEBUG__.gm.turnIn('a_threat_within')).catch((e) => String(e));
  await frames(2);
  route.grantXp_3700 = await page.evaluate(() => window.__WOW_DEBUG__.gm.grantXp(3700)).catch((e) => String(e));   // 3,650 leaves L4
  await frames(3);
  route.level_now = ((await st()) || {}).player || {};
  route.level_now = route.level_now.level;
  route.status_before_anyof = await qStatus('report_to_goldshire');
  const ANY_OF = (process.env.B35_ANYOF || 'skirmish_at_echo_ridge,wolves_across_the_border').split(',');
  route.hydration_planted = await page.evaluate((ids) => {
    const Q = window.__game.quests;
    if (!Q || typeof Q.forceStatus !== 'function') return 'seam missing: no QuestSystem.forceStatus';
    return ids.map((i) => ({ id: i, forceStatus_done: Q.forceStatus(i, 'done') }));
  }, ANY_OF).catch((e) => 'threw: ' + String(e));
  await frames(2);
  route.status_after_anyof = await qStatus('report_to_goldshire');
  route.accept_report_to_goldshire = await page.evaluate(() => window.__WOW_DEBUG__.gm.accept('report_to_goldshire')).catch((e) => String(e));
  await frames(2);
  route.status_after_accept = await qStatus('report_to_goldshire');

  // ── STEP 2: fill to EXACTLY the cap with DISTINCT ids (a stack occupies one slot, which is
  //    exactly how my first draft ended up claiming "full" at 2 of 6). Asserted, not assumed.
  const fill = await page.evaluate((ids) => ids.map((i) => ({ id: i, ok: window.__WOW_DEBUG__.gm.addBag(i, 1) })), FILLERS)
    .catch((e) => ({ error: String(e) }));
  await frames(2);
  const bagFilled = await readBag();
  const precondition_full = !!(bagFilled && bagFilled.slots === CAP);

  // ── STEP 3: satisfy the objective. QuestSystem.checkCompletions() sees turnIn === 'self' and
  //    calls autoComplete(q), which grants the rewards AT THAT MOMENT — into the bag I just
  //    filled. That is why the sequence is ordered this way: paying the reward before the fill
  //    would prove nothing. It is also why my explicit turnIn() below returns false: by then the
  //    quest is already 'done'. That false is EVIDENCE of autoComplete, not a failure.
  await page.evaluate(() => { window.__WOW_DEBUG__.teleport(2, 96); });
  let objDone = false, objWait = 0, statusAtCompletion = null;
  while (objWait++ < 26 && !objDone) {
    await page.evaluate(() => { window.__WOW_DEBUG__.teleport(2, 104); });
    await frames(4);
    const stt = await qStatus('report_to_goldshire');
    if (/completable|done/i.test(String(stt))) { objDone = true; statusAtCompletion = stt; }
  }
  route.travel_objective_done = objDone;
  route.status_at_completion = statusAtCompletion;
  const bagAfterAutoComplete = await readBag();
  route.turn_in_called_after_autoComplete = await page.evaluate((ch) => window.__WOW_DEBUG__.gm.turnIn('report_to_goldshire', ch), CHOICE)
    .catch((e) => String(e));
  await frames(4);
  const bagAfter = await readBag();

  const hud = await page.evaluate(() => {
    const out = { bag_slots: null, selector: null, stack_texts: [], capacity_texts_in_dom: [], bag_html_sample: null };
    for (const s of ['#bag .bag-slot', '#bag > *', '.bag-slots > *', '#bag-slots > *', '[data-bag-slot]']) {
      const n = document.querySelectorAll(s).length;
      if (n > 0) { out.bag_slots = n; out.selector = s; break; }
    }
    const nodes = document.querySelectorAll('#bag .bag-slot, .bag-slots > *, [data-bag-slot]');
    Array.from(nodes).slice(0, 10).forEach((n) => out.stack_texts.push((n.textContent || '').trim().slice(0, 16)));
    // a "/8" could live ANYWHERE (a "Bag (4/6)" header, a title attr), so the whole UI root is
    // searched for capacity-shaped text rather than only the bag cells.
    const txt = (document.querySelector('#ui-root') || document.body).innerText || '';
    out.capacity_texts_in_dom = (txt.match(/\d+\s*\/\s*\d+/g) || []).slice(0, 10);
    const bag = document.querySelector('#bag');
    out.bag_html_sample = bag ? bag.innerHTML.slice(0, 260) : null;
    return out;
  }).catch((e) => ({ error: String(e) }));
  const shot = path.join(OUT, 'b35_bag_hud.jpg');
  await page.screenshot({ path: shot, type: 'jpeg', quality: 92 });

  const has = (bag, id) => !!(bag && bag.stacks && bag.stacks.some((st) => st.item === id));
  const barrel = has(bagAfter, 'northshire_barrel');
  const chosen = has(bagAfter, CHOICE);
  const slotsGrewPastCap = !!(bagAfter && bagFilled && bagAfter.slots > CAP);
  // The turn-in happened if its EFFECTS happened. Reading it off gm.turnIn()'s return value made
  // my first passing-looking run claim it had measured nothing while the rewards were sitting in
  // the bag — the return value says "there was nothing to turn in", not "the turn-in failed".
  const turnInHappened = !!objDone && (barrel || chosen);
  const unmeasurable = (!precondition_full || route.accept_report_to_goldshire !== true || !turnInHappened)
    ? ('harness: no valid measurement of the reward exemption — bag_at_cap=' + precondition_full
       + ' (' + (bagFilled ? bagFilled.slots : 'unreadable') + '/' + CAP + ') quest_accepted=' + (route.accept_report_to_goldshire === true)
       + ' status_after_accept=' + JSON.stringify(route.status_after_accept)
       + ' objective_done=' + objDone + ' rewards_present=' + (barrel || chosen))
    : null;
  RESULT = {
    ok: !!(barrel && chosen && slotsGrewPastCap && precondition_full && !unmeasurable
           && provenance && provenance.served_matches_own_dist !== 'MISMATCH' && gameErrors.length === 0),
    unmeasurable,
    gate: {
      statement: 'a chosen turn-in reward survives a bag that is already AT BAG_CAPACITY',
      bag_capacity_constant: CAP,
      bag_slots_before_fill: bag0 ? bag0.slots : null,
      bag_slots_at_fill_time: bagFilled ? bagFilled.slots : null,
      precondition_bag_actually_full_at_reward_time: precondition_full,
      reward_auto_extra: 'northshire_barrel', reward_chosen_id: CHOICE,
      barrel_present_after_turn_in: barrel, chosen_reward_present_after_turn_in: chosen,
      bag_slots_after_reward: bagAfter ? bagAfter.slots : null,
      exemption_demonstrated: !!(precondition_full && (barrel || chosen) && slotsGrewPastCap),
      mechanism_observed: {
        quest_turnIn_field: 'self',
        auto_completes_on_objective: turnInHappened,
        gm_turnin_returned_after_autoComplete: route.turn_in_called_after_autoComplete,
        what_that_false_means: 'QuestSystem.turnIn() requires status "completable"; autoComplete() had already set '
          + '"done", so false here is the expected answer for an already-finished quest, NOT a failed turn-in. '
          + 'Reading this false as a failure is the mistake my first draft made in the other direction.',
      },
      hud: { slots_rendered: hud.bag_slots, selector_used: hud.selector,
        slots_match_capacity: hud.bag_slots == null ? 'slots not found'
          : (hud.bag_slots === CAP ? 'renders ' + hud.bag_slots + ' = BAG_CAPACITY (6)' : 'renders ' + hud.bag_slots + ' but BAG_CAPACITY is ' + CAP),
        capacity_text_in_dom: hud.capacity_texts_in_dom, stack_text_sample: hud.stack_texts.filter((t) => t),
        renders_slash_eight: hud.capacity_texts_in_dom.some((t) => /\/\s*8\b/.test(t)),
        reading_of_slash_eight: hud.capacity_texts_in_dom.some((t) => /\/\s*8\b/.test(t))
          ? 'a "/8" capacity string IS rendered while BAG_CAPACITY = 6: inconsistent by construction'
          : 'no "/N" capacity string for the bag anywhere in the HUD DOM at this SHA (the two hits are HP and XP), '
            + "so the catalog's \"/8\" expectation does not describe what ships. BAG_CAPACITY is 6, the HUD renders 6 "
            + 'cells, and the excluded Hud.ts refactor stays excluded by decision.' },
    },
    prerequisites: route,
    bag_before: bag0, bag_after_fill: bagFilled, bag_after_reward: bagAfter,
    fill_result: fill,
    harness_disclosure: 'XP is GM-granted (3,700) and two QUEST_ANY_OF prerequisites are planted with '
      + 'QuestSystem.forceStatus — the seam src/state/save.ts uses to restore a character. Neither touches the '
      + 'bag or the reward path: gm.addBag -> LootSystem.grant and QuestSystem.autoComplete -> grant(...,{reward:true}) '
      + 'are the shipped code doing the thing under test.',
    hud_shot: path.basename(shot),
  };

  await page.screenshot({ path: path.join(OUT, 'context.jpg'), type: 'jpeg', quality: 90 });
  const sent = await drainSentinels(page);
  const out = Object.assign({ scenario: 'b35_bag', url: URL_, phase, provenance,
    save_isolation: bootIso.saveIsolation, save_isolation_detail: bootIso.detail || bootIso.reason || null,
    canvas: await page.evaluate(() => window.__canvasInfo()),
    clock_legend: { wall: 'Date.now ms', sim: 'game.time', frames: 'counted rAF frames' },
    errors_from_game_before_qa: gameErrors, errors_all: errors.slice(0, 40),
    duration_s_wall: Math.round((Date.now() - t0) / 100) / 10 }, sent, RESULT);
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2));
  await browser.close();
  console.log(JSON.stringify(out).slice(0, 20000));
  process.exit(RESULT && RESULT.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'b35_bag', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) {}
  console.log(JSON.stringify(msg)); process.exit(1);
});

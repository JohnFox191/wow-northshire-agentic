'use strict';
/**
 * drive_choice_labels.cjs — L3 reward-choice-labels evidence driver (lane ui-hud-map-polish).
 *
 *   node tools/.../drive_choice_labels.cjs <phase> [port]
 *     <phase> = before | after   (just picks the output subdir + label; the geometry is whatever
 *                                 the SERVED bundle on disk contains — provenance is asserted)
 *
 * What it proves: the "Choose your reward:" row of a quest turn-in used to print its item names
 * THROUGH each other (`.choice-name` is an 88px band centred on a 46px cell → 42px of ink overlap).
 * For each shipped reward-choice quest this driver reaches the REAL turn-in dialog
 * (`__WOW_DEBUG__.gm` accept/turnIn + a DOM click of the `.dq.turnin` row — the same sanctioned
 * seams tools/gameplay_smoke.cjs uses), captures a 1280x720 frame, and MEASURES:
 *
 *   • the cell pitch (adjacent `.choice-cell` centre-to-centre distance),
 *   • each `.choice-name` width,
 *   • the per-pair caption OVERLAP in px (x-overlap AND y-overlap, exactly the task's test),
 *   • whether each caption sits inside the pitch column of its own cell (centred + width < pitch),
 *   • that the caption text is the FULL item name and does NOT clip (scrollWidth <= clientWidth+1,
 *     i.e. a long Classic name WRAPS into its own column rather than travelling sideways).
 *
 * BEFORE frames come from the build without the fix, AFTER from the build with it — same driver,
 * same port flow, same real path. `dist/index.html`'s bundle name is asserted to equal the SERVED
 * bundle (curl) before a single box is measured; the page's own executed <script> src is re-checked.
 *
 * Every gm number is load-stamped with /proc/loadavg, per the OPS broadcast (host is loaded ~100).
 * `ss` is not installed → the port is bound-probed with net. The python http.server is killed by PID.
 */
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const ROOT = path.resolve(__dirname, '../../../../');   // worktree root (…/l3-reward-choice-labels)
const PHASE = (process.argv[2] || 'after').toLowerCase();
const PORT = Number(process.env.PORT || 4712);
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(__dirname, PHASE);
const URL = `http://127.0.0.1:${PORT}/?headless=1&nosave=1`;

// ---------------------------------------------------------------- the shipped reward-choice quests.
// Each carries its real `requires` chain, the objective's gm satisfier, and its turn-in NPC, so the
// driver walks the SAME gates a player does (no forceStatus, no state injection — only the sanctioned
// gm seams). `kind` = how the objective counter is driven (interact:<npc> / loot:<item> / kill:<kind>
// / deliver on talk to turnIn). The three REQUIRED cases cover both a 2-choice and a 3-choice row;
// brotherhood(5) is a free bonus stress case along the willem chain; skirmish(3) is best-effort.
const QUESTS = [
  { slug: 'wolves_2_choice', internal: 'wolves_across_the_border', title: /Wolves/i, npc: 'eagan',
    objective: { kind: 'loot', id: 'tough_wolf_meat', need: 8 }, choices: 2 },
  { slug: 'brotherhood_5_choice', internal: 'brotherhood_of_thieves', title: /Brotherhood/i, npc: 'willem',
    objective: { kind: 'loot', id: 'red_burlap_bandana', need: 8 }, choices: 5, bonus: true },
  { slug: 'bounty_3_choice', internal: 'bounty_garrick_padfoot', title: /Bounty/i, npc: 'willem',
    objective: { kind: 'loot', id: 'garricks_head', need: 1 }, choices: 3 },
  { slug: 'grape_manifest_2_choice', internal: 'grape_manifest', title: /Grape Manifest/i, npc: 'neals',
    objective: { kind: 'deliver' }, choices: 2 },
  { slug: 'skirmish_3_choice', internal: 'skirmish_at_echo_ridge', title: /Skirmish/i, npc: 'mcbride',
    objective: { kind: 'kill', id: 'kobold_laborer', need: 8 }, choices: 3, bestEffort: true },
];

// prerequisite DAG (mirror of data/quests.ts) — the driver completes a target's chain bottom-up.
const REQUIRES = {
  a_threat_within: [],
  eagan_peltskinner: ['a_threat_within'],
  wolves_across_the_border: ['eagan_peltskinner'],
  kobold_camp_cleanup: ['a_threat_within'],
  investigate_echo_ridge: ['kobold_camp_cleanup'],
  skirmish_at_echo_ridge: ['investigate_echo_ridge'],
  brotherhood_of_thieves: ['a_threat_within'],
  bounty_garrick_padfoot: ['brotherhood_of_thieves'],
  milly_osworth: ['brotherhood_of_thieves'],
  millys_harvest: ['milly_osworth'],
  grape_manifest: ['millys_harvest'],
};
// how each prerequisite's own objective is satisfied through the sanctioned gm seams.
const OBJECTIVE = {
  a_threat_within: { kind: 'interact', npc: 'mcbride' },
  eagan_peltskinner: { kind: 'interact', npc: 'eagan' },
  wolves_across_the_border: { kind: 'loot', id: 'tough_wolf_meat', need: 8 },
  kobold_camp_cleanup: { kind: 'kill', id: 'kobold_vermin', need: 8 },
  investigate_echo_ridge: { kind: 'kill', id: 'kobold_worker', need: 10 },
  skirmish_at_echo_ridge: { kind: 'kill', id: 'kobold_laborer', need: 8 },
  brotherhood_of_thieves: { kind: 'loot', id: 'red_burlap_bandana', need: 8 },
  bounty_garrick_padfoot: { kind: 'loot', id: 'garricks_head', need: 1 },
  milly_osworth: { kind: 'interact', npc: 'milly' },
  millys_harvest: { kind: 'loot', id: 'millys_harvest', need: 8 },
  grape_manifest: { kind: 'deliver', npc: 'neals' },
};

const results = [];
function log(...a) { console.log(...a); }
// The two assertions whose absence let a real, visible defect report GREEN.
function checkBlindSpots(tag, m) {
  const hc = m.hintCollide || [];
  check(tag + ': no caption prints THROUGH the line under the row ("' + (m.nextSiblingText || 'none') + '")',
    hc.length === 0,
    hc.length ? hc.map(function (h) { return h.text + ' ' + h.px + 'x' + h.py + 'px'; }).join(', ')
              : 'clear of "' + (m.nextSiblingText || 'n/a') + '"');
  const eg = m.edge || [];
  const bad = eg.filter(function (e) { return e.leftGapPx < 0 || e.rightGapPx < 0; });
  check(tag + ': no caption is clipped by the panel edge', eg.length > 0 && bad.length === 0,
    eg.length === 0 ? 'no container found'
      : (bad.length ? bad.map(function (e) { return e.text + ' left=' + e.leftGapPx + ' right=' + e.rightGapPx; }).join(', ')
                    : 'inside by ' + eg.map(function (e) { return e.leftGapPx + '/' + e.rightGapPx; }).join(', ') + ' px'));
}
function check(name, ok, info) {
  const state = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE';
  results.push({ name, state, info: info === undefined ? '' : String(info) });
  log(`${state.padEnd(11)} ${name}${info !== undefined ? ' :: ' + String(info) : ''}`);
}
const wait = (page, ms) => page.waitForTimeout(ms);
async function until(page, fn, ms, every = 200) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() - t0 > ms) return false;
    await wait(page, every);
  }
}
async function assertFreePort(port) {
  await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', () => reject(new Error(`port ${port} already in use — pick another`)));
    s.once('listening', () => { s.close(resolve); });
    s.listen(port, '127.0.0.1');
  });
}
const loadavg = () => { try { return fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' '); } catch { return '?'; } };

// -------------------------------------------------------------- in-page: reach + measure the turn-in row
// Everything below runs INSIDE the page. The setup is the sanctioned gm surface only.
const EV = {
  quests: () => (window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().quests : []),
  npcPos: (id) => {
    const s = window.__WOW_DEBUG__.state();
    const n = (s.npcs || []).find((x) => x.id === id);
    return n ? { x: n.x, z: n.z } : null;
  },
  gm: (a) => window.__WOW_DEBUG__.gm[a.fn](a.arg),
  tp: (a) => window.__WOW_DEBUG__.teleport(a.x, a.z, { face: a.face, seat: true }),
  status: (id) => { const q = (window.__WOW_DEBUG__.state().quests || []).find((x) => x.internal === id); return q ? q.status : null; },
  objHave: (id) => {
    const q = (window.__WOW_DEBUG__.state().quests || []).find((x) => x.internal === id);
    if (!q) return null;
    const s = (q.objectives || []).join(' ');
    const m = /\((\d+)\/(\d+)\)/.exec(s);
    return m ? { have: +m[1], need: +m[2] } : { have: /\(done\)/i.test(s) ? 999 : 0, need: 999 };
  },
  dialogue: () => {
    const el = document.getElementById('dialogue');
    if (!el) return { visible: false, rows: [] };
    const rows = Array.from(el.querySelectorAll('.dq')).map((r) => ({
      kind: /offer/.test(r.className) ? 'offer' : /turnin/.test(r.className) ? 'turnin' : 'progress',
      title: (r.querySelector('.dq-title') ? r.querySelector('.dq-title').textContent : '').trim(),
    }));
    return { visible: !el.classList.contains('hidden'), rows };
  },
  // The measurement, scoped to a container selector (a.picks/dialogue row OR the quest-log detail row).
  measure: (a) => {
    const dlg = a.scope === 'dialogue' ? document.getElementById('dialogue') : document.getElementById(a.rootId);
    if (!dlg || dlg.classList.contains('hidden')) return { present: false };
    const row = dlg.querySelector(a.sel);
    if (!row) return { present: false, hasPicks: false };
    const cells = Array.from(row.querySelectorAll('.choice-cell'));
    const names = cells.map((c) => c.querySelector('.choice-name'));
    if (!cells.length || names.some((n) => !n)) return { present: true, malformed: true };
    const cr = cells.map((c) => c.getBoundingClientRect());
    const nr = names.map((n) => n.getBoundingClientRect());
    const centers = cr.map((r) => r.left + r.width / 2);
    // pitch: centre-to-centre between consecutive cells (the real horizontal row pitch)
    const pitches = [];
    for (let i = 1; i < centers.length; i++) pitches.push(+(centers[i] - centers[i - 1]).toFixed(2));
    // per-cell caption metrics
    const captions = names.map((n, i) => ({
      text: (n.textContent || '').trim(),
      width: +nr[i].width.toFixed(2),
      height: +nr[i].height.toFixed(2),
      left: +nr[i].left.toFixed(2), right: +nr[i].right.toFixed(2),
      top: +nr[i].top.toFixed(2), bottom: +nr[i].bottom.toFixed(2),
      centerOffset: +((nr[i].left + nr[i].right) / 2 - centers[i]).toFixed(2),   // centred under its cell?
      scrollW: n.scrollWidth, clientW: n.clientWidth,
      clipped: n.scrollWidth > n.clientWidth + 1,
      // pitch that bounds THIS caption: nearer neighbour gap (endpoints have only one neighbour)
      pitch: (i === 0) ? pitches[0] : (i === cells.length - 1) ? pitches[pitches.length - 1]
        : Math.min(pitches[i - 1], pitches[i]),
    }));
    // overlaps between consecutive captions, using EXACTLY the task's test:
    //   x-overlap exists when  !(a.right <= b.left || b.right <= a.left)  AND vertical ranges intersect
    const overlaps = [];
    for (let i = 1; i < cells.length; i++) {
      const a = nr[i - 1], b = nr[i];
      const xOver = !(a.right <= b.left || b.right <= a.left);
      const yOver = !(a.bottom <= b.top || b.bottom <= a.top);
      const xpx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const ypx = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      overlaps.push({ pair: `${i - 1}-${i}`, xOver, yOver, overlapping: xOver && yOver,
        xOverlapPx: +Math.max(0, xpx).toFixed(2), yOverlapPx: +Math.max(0, ypx).toFixed(2) });
    }
    // ---- LANE-OWNER REVIEW ADDITIONS (the pairwise caption test cannot see either of these) ----
    // (A) a caption colliding with whatever SIBLING comes after the row - in the quest log that is
    //     the 'Choice of one item' hint; captions are position:absolute, so a WRAPPED caption takes
    //     no layout room and prints straight through the line below it;
    // (B) a caption whose band hangs outside its container's edge and is CLIPPED: the first cell's
    //     centred band reaches past the panel, so "Militia Dagger" shipped as "litia Dagger".
    const container = row.closest('#dialogue, #quest-log') || row.parentElement;
    const ctRect = container ? container.getBoundingClientRect() : null;
    const next = row.nextElementSibling;
    const nxRect = next ? next.getBoundingClientRect() : null;
    const hintCollide = nxRect ? nr.map((r, i) => {
      const x = Math.min(r.right, nxRect.right) - Math.max(r.left, nxRect.left);
      const y = Math.min(r.bottom, nxRect.bottom) - Math.max(r.top, nxRect.top);
      return (x > 0 && y > 0) ? { text: (names[i].textContent || '').trim(),
        px: +Math.max(0, x).toFixed(2), py: +Math.max(0, y).toFixed(2) } : null;
    }).filter(Boolean) : [];
    const edge = ctRect ? nr.map((r, i) => ({ text: (names[i].textContent || '').trim(),
      leftGapPx: +(r.left - ctRect.left).toFixed(2), rightGapPx: +(ctRect.right - r.right).toFixed(2) })) : [];
    return { present: true, surface: a.surface || a.sel,
      nextSiblingText: next ? (next.textContent || '').trim().slice(0, 40) : null,
      hintCollide, edge, cellCount: cells.length, cellW: +cr[0].width.toFixed(2), cellH: +cr[0].height.toFixed(2),
      rowGap: +pitches.length ? +(cr[1].left - cr[0].right).toFixed(2) : null,
      pitches, captions, overlaps,
      anyOverlap: overlaps.some((o) => o.overlapping) };
  },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await assertFreePort(PORT);
  const expected = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
  if (!expected) throw new Error('dist/index.html names no bundle — run npm run build first');
  const wantBundle = expected[1];

  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: DIST, stdio: 'ignore' });
  let browser = null;
  try {
    await new Promise((r) => setTimeout(r, 1000));
    const html = execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' });
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(html);
    log(`bundle: built=${wantBundle} served=${served ? served[1] : 'NONE'}`);
    if (!served || served[1] !== wantBundle) throw new Error(`SERVED BUNDLE MISMATCH — refusing to measure`);

    browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio',
        '--window-size=1280,720'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(30000); page.setDefaultNavigationTimeout(60000);
    const errs = [];
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });

    await page.goto(URL, { waitUntil: 'load' });
    await until(page, () => !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state), 30000, 300);
    // page runs MY bundle (the tag in the DOM points at the built file)
    check('page runs the built bundle', await page.evaluate((b) => {
      const s = document.querySelector('script[src*="assets/index-"]'); return !!s && s.src.includes(b);
    }, wantBundle), wantBundle);
    await page.click('#boot-card .boot-go');
    await until(page, () => window.__WOW_DEBUG__.state().phase === 'play', 20000);
    await wait(page, 800);

    // ---- skip the grind: level 6 by real XP through the public addXp seam (gates only).
    const lvl = await page.evaluate((n) => window.__WOW_DEBUG__.gm.grantXp(n), 14000);
    log(`grantXp(14000) -> level ${lvl}  loadavg=${loadavg()}`);

    // ---- gm seam helpers (the sanctioned accept / objective / turnIn the smoke already uses) ----
    const st = (id) => page.evaluate(EV.status, id);
    const openNpc = async (npcId) => {
      const p = await page.evaluate(EV.npcPos, npcId);
      if (!p) return false;
      await page.evaluate(EV.tp, { x: p.x + 3.0, z: p.z + 3.0, face: [p.x, p.z] });
      await wait(page, 250);
      await page.evaluate((n) => window.__WOW_DEBUG__.gm.interactNpc(n), npcId);
      return await until(page, () => { const d = document.getElementById('dialogue'); return d && !d.classList.contains('hidden'); }, 4000);
    };
    const closeDlg = async () => {
      // Close via the dialog's OWN ✕ (Dialogue binds it to close()), never the Escape key: Escape is
      // the game's global options-menu toggle, so pressing it with no dialog open OPENS the Esc menu,
      // which then overlays the next screenshot. Also dismiss a stale esc-menu if one ever appears.
      const esc = await page.evaluate(() => {
        const d = document.getElementById('dialogue');
        if (d && !d.classList.contains('hidden')) { const b = d.querySelector('.pane-close'); if (b) b.click(); return 'pane_close'; }
        return '';
      });
      await wait(page, 150);
      await page.evaluate(() => {
        const m = document.getElementById('esc-menu');
        if (m && !m.classList.contains('hidden')) { const x = m.querySelector('.esc-x'); if (x) x.click(); }
      });
      await wait(page, 120);
      return esc;
    };
    // Force-clean the frame: nothing but the dialog should be on top of it.
    const ensureClean = async () => {
      await page.evaluate(() => {
        const m = document.getElementById('esc-menu');
        if (m && !m.classList.contains('hidden')) { const x = m.querySelector('.esc-x'); if (x) x.click(); }
      });
      await wait(page, 120);
      return until(page, () => {
        const d = document.getElementById('dialogue');
        const m = document.getElementById('esc-menu');
        return !!(d && !d.classList.contains('hidden')) && !(m && !m.classList.contains('hidden'));
      }, 3000);
    };
    const satisfyObjective = async (obj) => {
      // interact:<npc> bumps on interactNpc(npc); deliver bumps on interactNpc(turnIn npc);
      // loot:<item> bumps through Loot.grant (the same event a real corpse loot emits);
      // kill:<kind> bumps through EnemySystem.kill (gm.killAll), looped for respawns.
      if (obj.kind === 'loot') {
        await page.evaluate((a) => window.__WOW_DEBUG__.gm.addBag(a.id, a.n), { id: obj.id, n: obj.need });
        await wait(page, 150);
      } else if (obj.kind === 'interact') {
        await page.evaluate((n) => window.__WOW_DEBUG__.gm.interactNpc(n), obj.npc);
        await wait(page, 150);
      } else if (obj.kind === 'deliver') {
        // the deliver:<item> counter fires on the talk at the turn-in NPC (QuestSystem.onNpcInteract);
        // the caller (openNpc) supplies that talk at capture time, so nothing to do here.
      }
      // kill objectives are driven by the caller's respawn loop, not here.
    };

    // complete a quest to `done` (walks its requires bottom-up). Status-aware: a quest may already be
    // 'done' (memoised), 'completable' (captured as a target earlier), or 'available' (fresh).
    const doneMemo = new Set();
    const acceptFresh = async (internal) => {
      const s = await st(internal);
      if (s === 'available') return await page.evaluate((i) => window.__WOW_DEBUG__.gm.accept(i), internal);
      return s === 'active' || s === 'completable';   // already started — nothing to accept
    };
    const completeTo = async (internal) => {
      if (doneMemo.has(internal) || (await st(internal)) === 'done') { doneMemo.add(internal); return true; }
      for (const r of (REQUIRES[internal] || [])) await completeTo(r);
      if (!(await acceptFresh(internal))) return false;
      const obj = OBJECTIVE[internal];
      await satisfyObjective(obj, internal);          // count while ACTIVE (loot/interact/deliver)
      if (obj.kind === 'kill') {
        for (let i = 0; i < 8 && (await st(internal)) !== 'completable'; i++) {
          await page.evaluate((k) => window.__WOW_DEBUG__.gm.killAll(k), obj.id); await wait(page, 400);
        }
      }
      if ((await st(internal)) !== 'completable') return false;
      const ok = await page.evaluate((i) => window.__WOW_DEBUG__.gm.turnIn(i), internal);
      if (ok) doneMemo.add(internal);
      await closeDlg();
      return !!ok;
    };
    // bring the TARGET to 'completable' WITHOUT turning it in, so its turn-in row renders.
    const toCompletable = async (q) => {
      for (const r of (REQUIRES[q.internal] || [])) await completeTo(r);
      if ((await st(q.internal)) === 'completable') return true;
      if (!(await acceptFresh(q.internal))) return false;
      const obj = q.objective;
      if (obj.kind === 'loot') await page.evaluate((a) => window.__WOW_DEBUG__.gm.addBag(a.id, a.n), { id: obj.id, n: obj.need });
      else if (obj.kind === 'deliver') {
        // deliver:<item> fires on the talk at the turn-in NPC (QuestSystem.onNpcInteract), only while
        // the quest is ACTIVE — so perform that sanctioned talk here to lift it to 'completable'.
        await openNpc(q.npc); await closeDlg(); await wait(page, 100);
      }
      else if (obj.kind === 'kill') {
        for (let i = 0; i < 8 && (await st(q.internal)) !== 'completable'; i++) {
          await page.evaluate((k) => window.__WOW_DEBUG__.gm.killAll(k), obj.id); await wait(page, 400);
        }
      }
      await wait(page, 150);
      return (await st(q.internal)) === 'completable';
    };

    const perQuest = [];
    for (const q of QUESTS) {
      const rec = { slug: q.slug, internal: q.internal, choices_declared: q.choices, npc: q.npc };
      perQuest.push(rec);
      const okComplete = await toCompletable(q);
      rec.status_before = await st(q.internal);
      if (!okComplete) {
        check(`${q.slug}: reaches 'completable'`, q.bestEffort ? null : false, `status=${rec.status_before} (${q.bestEffort ? 'best-effort, skipped' : 'REQUIRED'})`);
        continue;
      }
      // reach the turn-in dialog through the real path: talk at the turn-in NPC, click its turn-in row.
      const opened = await openNpc(q.npc);
      if (!opened) { check(`${q.slug}: turn-in dialogue opens at ${q.npc}`, false, 'interactNpc did not open'); continue; }
      const dlg = await page.evaluate(EV.dialogue);
      const i = dlg.rows.findIndex((r) => r.kind === 'turnin' && q.title.test(r.title));
      rec.rows = dlg.rows.map((r) => `${r.kind}:${r.title}`);
      if (i < 0) { check(`${q.slug}: a turn-in row is offered for "${q.internal}"`, false, dlg.rows); await closeDlg(); continue; }
      // real DOM click on the .dq.turnin row → Dialogue renders the picks row
      let clicked = 'dom_click(.dq)';
      try { await page.locator('#dialogue .dq').nth(i).click({ timeout: 6000 }); }
      catch (e) { await page.evaluate((j) => document.querySelectorAll('#dialogue .dq')[j].click(), i); clicked = 'el.click()'; }
      await wait(page, 250);
      const m = await page.evaluate(EV.measure, { scope: 'dialogue', rootId: 'dialogue', sel: '.qd-choice.picks', surface: 'dialogue turn-in (#dialogue .qd-choice.picks, gap 34 -> pitch 80)' });
      rec.clicked_via = clicked;
      if (!m || !m.present || !m.captions) {
        check(`${q.slug}: the .qd-choice.picks reward row renders`, false, m ? (m.hasPicks === false ? 'no picks row' : 'malformed') : 'null');
        await closeDlg(); continue;
      }
      const clean = await ensureClean();
      rec.frame_clean = clean;
      await page.screenshot({ path: path.join(OUT, `${q.slug}.jpg`), type: 'jpeg', quality: 90 });
      Object.assign(rec, {
        surface: m.surface,
        pick_row_present: true, cellCount: m.cellCount, cellW: m.cellW, cellH: m.cellH, rowGap: m.rowGap,
        pitch: m.pitches, caption_widths: m.captions.map((c) => c.width),
        center_offsets: m.captions.map((c) => c.centerOffset),
        captions: m.captions.map((c) => ({ text: c.text, w: c.width, scrollW: c.scrollW, clientW: c.clientW, clipped: c.clipped, pitch: c.pitch })),
        overlaps: m.overlaps,
      });

      // ---- ASSERTIONS (the guard is a measurement, not a vibe) ----
      // (A) no two caption bounding boxes overlap (task's exact test)
      const maxOverlap = Math.max(0, ...m.overlaps.map((o) => o.overlapping ? o.xOverlapPx : 0));
      check(`${q.slug}: NO two .choice-name boxes overlap`, m.anyOverlap === false,
        `max x-overlap ${maxOverlap}px across ${m.overlaps.length} pairs; pairs=${m.overlaps.map((o) => o.xOverlapPx + 'px').join(',')}`);
      // (B) each caption's box is inside the pitch column of its OWN cell, centred
      const withinPitch = m.captions.every((c) => c.width < c.pitch && Math.abs(c.centerOffset) <= 2);
      check(`${q.slug}: every caption sits inside its own cell's pitch, centred`, withinPitch,
        `pitch=${m.pitches.join('/')} captionW=${m.captions.map((c) => c.width).join('/')} centreOff=${m.captions.map((c) => c.centerOffset).join('/')}`);
      // (C) readability: full item name, wraps rather than clips (no horizontal overflow)
      const readable = m.captions.every((c) => !c.clipped && c.text.length > 0);
      check(`${q.slug}: captions are readable (full name, wraps, no clip)`, readable,
        `clip=${m.captions.map((c) => c.clipped ? 'CLIP' + c.scrollW + '>' + c.clientW : 'ok').join(',')} texts=${m.captions.map((c) => c.text).join(' | ')}`);

      checkBlindSpots(`${q.slug}`, m);      log(`  measured ${q.slug}: cell=${m.cellW}x${m.cellH} gap=${m.rowGap} pitch=${m.pitches.join('/')} capW=${m.captions.map((c) => c.width).join('/')} overlap=${m.overlaps.map((o) => o.xOverlapPx + '/' + o.yOverlapPx).join(' , ')}  loadavg=${loadavg()}`);
      // turn the captured quest in so the DAG advances to the next target (sanctioned gm turnIn);
      // the screenshot was taken BEFORE this, so the reward row itself is what is on film.
      await page.evaluate((i) => window.__WOW_DEBUG__.gm.turnIn(i), q.internal).catch(() => {});
      doneMemo.add(q.internal);
      rec.turned_in = true;
      await closeDlg();
      await wait(page, 150);
    }

    // ---- SECOND SURFACE: the QuestLog DETAIL reward block (#quest-log .ql-detail .qd-choice), a
    //      different DOM parent riding the BASE .qd-choice gap (46+28 = 74 pitch), NOT .picks. The
    //      coordinator is right that a green turn-in row alone doesn't cover this 74px-pitch case.
    //      Reached by REAL input: open the log with KeyL, click a reward-choice row. The reward block
    //      renders for any selected reward-choice quest, so a completed one still shows the captions. ----
    const qlQuests = [
      { slug: 'questlog_wolves_2_choice', title: 'Wolves', choices: 2 },
      { slug: 'questlog_brotherhood_5_choice', title: 'Brotherhood', choices: 5 },
    ];
    const qlVisible = () => { const p = document.getElementById('quest-log'); return !!(p && !p.classList.contains('hidden')); };
    await page.keyboard.press('KeyL').catch(() => {});
    let qlOpen = await until(page, qlVisible, 5000);
    if (!qlOpen) { await page.keyboard.press('KeyL').catch(() => {}); qlOpen = await until(page, qlVisible, 5000); }
    check('quest log opens with the real KeyL press', qlOpen);
    if (qlOpen) {
      for (const qq of qlQuests) {
        const rec = { slug: qq.slug, internal: '(quest-log detail)', choices_declared: qq.choices, npc: 'quest-log UI', surface: 'quest-log detail (#quest-log .ql-detail .qd-choice, base gap 28 -> pitch 74)' };
        perQuest.push(rec);
        const idx = await page.evaluate((re) => {
          const rows = Array.from(document.querySelectorAll('#quest-log .ql-row .ql-row-title'));
          return rows.findIndex((t) => new RegExp(re, 'i').test((t.textContent || '')));
        }, qq.title);
        if (idx < 0) { check(`${qq.slug}: reward-choice quest selectable in the quest log`, false, 'row not found'); continue; }
        await page.locator('#quest-log .ql-row').nth(idx).click({ timeout: 6000 })
          .catch(() => page.evaluate((j) => document.querySelectorAll('#quest-log .ql-row')[j].click(), idx));
        await wait(page, 200);
        const m = await page.evaluate(EV.measure, { scope: 'questlog', rootId: 'quest-log', sel: '.ql-detail .qd-choice', surface: rec.surface });
        if (!m || !m.present || !m.captions) { check(`${qq.slug}: the quest-log reward block renders`, false, m ? 'no row' : 'null'); continue; }
        await page.evaluate(() => { const mm = document.getElementById('esc-menu'); if (mm && !mm.classList.contains('hidden')) { const x = mm.querySelector('.esc-x'); if (x) x.click(); } });
        await wait(page, 120);
        await page.screenshot({ path: path.join(OUT, `${qq.slug}.jpg`), type: 'jpeg', quality: 90 });
        Object.assign(rec, { pick_row_present: true, cellCount: m.cellCount, cellW: m.cellW, cellH: m.cellH, rowGap: m.rowGap, pitch: m.pitches, caption_widths: m.captions.map((c) => c.width), center_offsets: m.captions.map((c) => c.centerOffset), captions: m.captions.map((c) => ({ text: c.text, w: c.width, scrollW: c.scrollW, clientW: c.clientW, clipped: c.clipped, pitch: c.pitch })), overlaps: m.overlaps });
        const maxOverlap = Math.max(0, ...m.overlaps.map((o) => o.overlapping ? o.xOverlapPx : 0));
        check(`${qq.slug}: NO two .choice-name boxes overlap (quest-log detail)`, m.anyOverlap === false, `max x-overlap ${maxOverlap}px pitch=${m.pitches.join('/')} capW=${m.captions.map((c) => c.width).join('/')}`);
        const withinPitch = m.captions.every((c) => c.width < c.pitch && Math.abs(c.centerOffset) <= 2);
        check(`${qq.slug}: every caption inside its own cell's pitch (74px surface)`, withinPitch, `pitch=${m.pitches.join('/')} capW=${m.captions.map((c) => c.width).join('/')} centreOff=${m.captions.map((c) => c.centerOffset).join('/')}`);
        const readable = m.captions.every((c) => !c.clipped && c.text.length > 0);
        check(`${qq.slug}: quest-log captions readable (full name, wraps, no clip)`, readable, `clip=${m.captions.map((c) => c.clipped ? 'CLIP' : 'ok').join(',')} texts=${m.captions.map((c) => c.text).join(' | ')}`);

        checkBlindSpots(`${qq.slug}`, m);        log(`  measured ${qq.slug}: pitch=${m.pitches.join('/')} capW=${m.captions.map((c) => c.width).join('/')} overlap=${m.overlaps.map((o) => o.xOverlapPx).join('/')}  loadavg=${loadavg()}`);
      }
      await page.keyboard.press('KeyL').catch(() => {}); // close the log
    }

    check('no console/page errors', errs.length === 0, errs.slice(0, 3).join(' | '));

    const P = results.filter((r) => r.state === 'PASS').length;
    const F = results.filter((r) => r.state === 'FAIL').length;
    const U = results.filter((r) => r.state === 'UNMEASURABLE').length;
    fs.writeFileSync(path.join(OUT, 'evidence.json'), JSON.stringify({
      phase: PHASE, bundle: wantBundle, url: URL, host_loadavg: loadavg(), stamped_utc: new Date().toISOString(),
      note: 'load-stamped per OPS; the host runs ~100 on 24 cores. before/ = unfixed build, after/ = fixed build.',
      quests: perQuest, results, summary: { PASS: P, FAIL: F, UNMEASURABLE: U },
    }, null, 2));
    log(`STAMP phase=${PHASE} bundle=${wantBundle} loadavg=${loadavg()} PASS=${P} FAIL=${F} UNMEASURABLE=${U} of ${results.length}`);
    // BEFORE frames are EXPECTED to fail the geometry assertions (that is the bug). AFTER must be clean.
    process.exitCode = PHASE === 'after' ? (F > 0 ? 1 : 0) : 0;
  } finally {
    try { if (browser) await browser.close(); } catch { /* gone */ }
    try { process.kill(srv.pid, 'SIGKILL'); } catch { /* gone */ }
  }
})();

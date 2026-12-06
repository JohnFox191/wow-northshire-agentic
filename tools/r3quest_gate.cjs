/**
 * r3quest_gate.cjs — B39 evidence for the lane fix-loot-quests-mine.
 *
 * Plays the real Level-1 chain with real mouse clicks and reports exactly when
 * Kobold Camp Cleanup becomes available:
 *
 *   Willem (offer) --Accept--> McBride (speak) --> turn in A Threat Within --> is the
 *   kobold quest offered / markable / acceptable right there, at the level it is earned?
 *
 *   node tools/r3quest_gate.cjs --label=before [--attempts=1] [--no-server] [--port=4406]
 *
 * Writes playtests/round3/fix-loot-quests-mine/quest_gate_<label>.json + screenshots.
 * Exit 0 iff the kobold quest is available and acceptable at the moment of turn-in.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const ROOT = path.resolve(__dirname, '..');
const argv = {};
for (const a of process.argv.slice(2)) {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  if (m) argv[m[1]] = m[2] === undefined ? true : m[2];
}
const PORT = Number(argv.port || 4406);
const RAW_URL = argv.url || `http://127.0.0.1:${PORT}/`;
const URL = /nosave=1/.test(RAW_URL) ? RAW_URL : RAW_URL + (RAW_URL.includes('?') ? '&' : '?') + 'nosave=1';
const LABEL = argv.label || 'run';
const OUT = path.resolve(ROOT, argv.out || 'playtests/round3/fix-loot-quests-mine');
const EXPECT_SHA = argv.sha || execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();

/** declared here, assigned once the page is up: hoisted because the boot path reads it first (a `let` below
 *  its first use is a temporal-dead-zone crash, which is what this file did on its first run) */
let results_loadAtStart = null;
const hostLoad = () => ({ load: require('os').loadavg().map((n) => +n.toFixed(1)), cpus: require('os').cpus().length, at: new Date().toISOString() });
/** OPS 2026-12-06 rule 1: no browser and no preview server survives this driver, even on a throw. */
const CLEANUP = [];
process.on('exit', () => { for (const kill of CLEANUP) { try { kill(); } catch { /* already gone */ } } });
const log = (...a) => console.log(`[r3quest:${LABEL}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHAIN = ['a_threat_within', 'kobold_camp_cleanup', 'riverbend_piroshki', 'the_universal_test'];

const CHROMIUM_ARGS = [
  '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
  '--disable-features=PaintHolding', '--window-size=1280x720',
];

function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => resolve({ status: res.statusCode, body: b })); }).on('error', reject);
  });
}

async function serveOwnDist() {
  const child = spawn(`npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`, { cwd: ROOT, shell: true, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d)); child.stderr.on('data', (d) => (out += d));
  let html = null;
  for (let i = 0; i < 60; i++) { await sleep(500); try { html = (await get(RAW_URL)).body; break; } catch { /* wait */ } }
  if (html === null) throw new Error('preview server never answered\n' + out);
  const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(html);
  const local = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8'));
  if (!served || !local) throw new Error('no bundle name in HTML');
  if (served[1] !== local[1]) throw new Error(`served ${served[1]} != my dist ${local[1]} — wrong artifact`);
  log('serving MY artifact:', served[1]);
  const stop = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } };
  CLEANUP.push(stop);
  return { bundle: served[1], stop };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = argv['no-server'] ? { bundle: 'external', stop: () => {} } : await serveOwnDist();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: CHROMIUM_ARGS });
  CLEANUP.push(() => { const pr = browser.process(); if (pr) pr.kill('SIGKILL'); });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const consoleErrors = [], pageErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e).split('\n')[0]));

  results_loadAtStart = hostLoad();
  log('host load at start:', JSON.stringify(results_loadAtStart));
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('!!window.__game && !!window.__northshire && !!window.__WOW_DEBUG__', null, { timeout: 60000 });
  const loaded = await page.evaluate(() => ({
    build: window.__northshire.build,
    scripts: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.endsWith('.js')),
  }));
  const loadedBundle = (loaded.scripts.join(',').match(/(index-[A-Za-z0-9_-]+\.js)/) || [])[1] || null;
  log(`page loaded ${loadedBundle} · build ${loaded.build} (checkout ${EXPECT_SHA})`);
  if (srv.bundle !== 'external' && loadedBundle !== srv.bundle) throw new Error(`page runs ${loadedBundle}, expected ${srv.bundle}`);
  if (loaded.build !== EXPECT_SHA) throw new Error(`page build ${loaded.build} != checkout ${EXPECT_SHA} — stale dist`);

  await page.evaluate(() => document.getElementById('boot-card').click());
  await page.waitForFunction('window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 30000 });
  await sleep(1500);

  const snap = (tag) => page.evaluate(([tag, chain]) => {
    const g = window.__game, Q = g.quests;
    const npc = (id) => { const n = window.__WOW_DEBUG__.npcs().find((x) => x.id === id); return n ? { x: n.x, z: n.z } : null; };
    const dlg = (id) => { const v = Q.dialogueFor(id); return { offers: v.offers.map((q) => q.internal), turnIns: v.turnIns.map((q) => q.internal), active: v.active.map((q) => q.internal) }; };
    return {
      tag,
      level: g.combat.level,
      status: Object.fromEntries(chain.map((k) => [k, Q.status(k)])),
      markers: Q.markerList().map((m) => `${m.kind[0]}:${m.npcId}/${m.quest}`),
      willem: dlg('willem'), mcbride: dlg('mcbride'),
      pos: { willem: npc('willem'), mcbride: npc('mcbride') },
      chat: Array.from(document.querySelectorAll('#chat-log .chat-body > *')).slice(-6).map((e) => e.textContent),
    };
  }, [tag, CHAIN]);

  const shots = [];
  const shot = async (name) => { const p = path.join(OUT, `${LABEL}_${name}.jpg`); await page.screenshot({ path: p, type: 'jpeg', quality: 90 }); shots.push(path.relative(ROOT, p)); log('shot', path.relative(ROOT, p)); };

  const settle = async () => {
    let prev = null;
    for (let i = 0; i < 22; i++) {
      const c = await page.evaluate(() => { const p = window.__game.camera.position; return [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]; });
      if (prev && Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]) < 0.05) return;
      prev = c; await sleep(220);
    }
  };

  /**
   * Talk to an NPC the way a player does: walk up, back off until they are clear of your own body,
   * face them, click where they are. The click point is the projected body; if the window does not
   * open, the standoff and the height are changed and it is tried again — a hand that misses once
   * moves the cursor. Every attempt (pixel, hover answer, resulting window) is recorded.
   */
  const clickNpc = async (id, name) => {
    for (const stand of [5.2, 4.0, 6.4]) {
      for (const side of [1, -1]) {
        await page.evaluate(([id, side, stand]) => {
          const D = window.__WOW_DEBUG__;
          const n = D.npcs().find((x) => x.id === id);
          D.teleport(n.x + side * stand, n.z + 1.6, { face: [n.x, n.z], seat: true });
          D.aimAt(n.x, n.z);
        }, [id, side, stand]);
        await settle();
        for (const h of [1.6, 1.25, 1.9, 0.9]) {
          const q = await page.evaluate(([id, h]) => {
            const D = window.__WOW_DEBUG__;
            const g = window.__game;
            const n = D.npcs().find((x) => x.id === id);
            if (!n) return null;
            const s = D.screenPos(n.x, h, n.z);
            // your own body sits in the middle of the screen: a click aimed through it is not a click
            // on the NPC, so a human steps back. Same test here.
            const pl = g.player.position;
            const me = D.screenPos(pl.x, pl.y + 0.95, pl.z);
            s.clearOfSelf = Math.hypot(s.x - me.x, s.y - me.y) > 70;
            s.ok = !!(s.inFront && s.clearOfSelf && s.x > 20 && s.x < window.innerWidth - 20 && s.y > 20 && s.y < window.innerHeight - 190);
            return s;
          }, [id, h]);
          if (!q || !q.ok) continue;
          const x = Math.round(q.x), y = Math.round(q.y);
          await page.mouse.move(x, y);
          await sleep(260);
          const hov = await page.evaluate(() => (window.__WOW_DEBUG__.hoverPick ? window.__WOW_DEBUG__.hoverPick() : null));
          await page.mouse.click(x, y);
          await sleep(1000);
          const st = await page.evaluate(() => {
            const p = document.getElementById('dialogue');
            return {
              vis: !!p && !p.classList.contains('hidden'),
              who: (document.querySelector('.dlg-name') || {}).textContent || '',
              rows: document.querySelectorAll('.dq').length,
            };
          });
          results.attempts.push({ id, stand, side, h, px: [x, y], hover: hov, dialogue: st });
          if (st.vis && st.who.includes(name.split(' ').slice(-1)[0])) return { x, y, hover: hov, ...st };
          if (st.vis) await closeDialog();
        }
      }
    }
    return null;
  };

  const dlgState = () => page.evaluate(() => {
    const panel = document.getElementById('dialogue');
    return {
      open: !!panel && !panel.classList.contains('hidden'),
      who: (document.querySelector('.dlg-name') || {}).textContent || '',
      rows: Array.from(document.querySelectorAll('.dq')).map((b) => ({ cls: b.className, text: b.textContent.trim() })),
      buttons: Array.from(document.querySelectorAll('.stone-btn, button'))
        .filter((e) => e.offsetWidth || e.offsetHeight).map((e) => e.textContent.trim()).slice(0, 14),
    };
  });

  const rows = [];
  /** click a VISIBLE stone-button whose label matches (the esc-menu keeps hidden copies in the DOM) */
  const clickBtn = async (re) => {
    const h = await page.evaluateHandle((src) => {
      const rx = new RegExp(src, 'i');
      const els = Array.from(document.querySelectorAll('.stone-btn, button'));
      return els.find((e) => rx.test(e.textContent || '') && (e.offsetWidth || e.offsetHeight)) || null;
    }, re.source);
    const el = h.asElement();
    if (!el) return false;
    try { await el.click({ timeout: 4000 }); } catch { return false; }
    await sleep(700);
    return true;
  };
  /** the dialogue's own ✕ — Escape is the Esc MENU in this game, not a back key */
  const closeDialog = async () => {
    const x = await page.$('#dialogue:not(.hidden) .pane-close');
    if (x) { try { await x.click({ timeout: 3000 }); } catch { /* gone */ } await sleep(450); return; }
    if (!(await clickBtn(/Farewell|Goodbye/))) {
      await page.evaluate(() => { const p = document.getElementById('dialogue'); if (p) p.classList.add('hidden'); });
    }
    await sleep(400);
  };
  const results = { label: LABEL, servedBundle: srv.bundle, pageBuild: loaded.build, checkoutSha: EXPECT_SHA, steps: [], attempts: [] };
  const step = (o) => { results.steps.push(o); log(`  ${o.step}: ${JSON.stringify(o.detail ?? '')}`); };

  // ---------- 0. fresh Level-1 character ----------
  let s = await snap('fresh_L1');
  step({ step: 'fresh_L1', detail: { level: s.level, status: s.status, mcbride: s.mcbride, willem: s.willem, markers: s.markers } });
  await shot('01_L1_start');

  // ---------- 1. take A Threat Within from Willem (real clicks) ----------
  await clickNpc('willem', 'Deputy Willem');
  let d = await dlgState();
  step({ step: 'willem_dialog_open', detail: { open: d.open, rows: d.rows.map((r) => r.cls + '|' + r.text) } });
  const aRow = await page.$('.dq.offer, .dq');
  if (aRow) { await aRow.click({ timeout: 4000 }).catch(() => {}); await sleep(600); }
  await shot('02_dialog_offer');
  const acc = await clickBtn(/^Accept$/) ? 'Accept clicked' : null;
  s = await snap('after_willem_accept');
  step({ step: 'accept_a_threat_within', detail: { clicked: !!acc, status: s.status, chat: s.chat } });

  // ---------- 2. speak with McBride (the objective is 'interact:mcbride') ----------
  await clickNpc('mcbride', 'Marshal McBride');
  d = await dlgState();
  const firstSpeak = { rows: d.rows.map((r) => r.cls + '|' + r.text), buttons: d.buttons };
  s = await snap('first_speak_mcbride');
  step({ step: 'first_speak_mcbride', detail: { ...firstSpeak, status: s.status, level: s.level } });
  await shot('03_mcbride_first_speak');

  // The turn-in row must be there on the FIRST conversation; if it is not, that is the defect.
  let turnRow = await page.$('.dq.turnin');
  if (!turnRow) {
    await closeDialog(); await sleep(400);
    await clickNpc('mcbride', 'Marshal McBride');
    turnRow = await page.$('.dq.turnin');
    s = await snap('second_speak_mcbride');
    step({ step: 'reopened_for_turnin', detail: { found: !!turnRow, status: s.status } });
  } else {
    step({ step: 'reopened_for_turnin', detail: { found: true, note: 'turn-in row was present on the first conversation' } });
  }
  if (turnRow) { await turnRow.click({ timeout: 4000 }).catch(() => {}); await sleep(700); }
  await shot('04_mcbride_turnin');
  let turnedIn = await clickBtn(/Complete|Turn\s*In|Finish/);
  if (!turnedIn) turnedIn = await clickBtn(/^Accept$/);
  await shot('05_after_turnin');

  // Does the SAME conversation immediately offer the next quest, or is the player at a dead end?
  const stillOpen = await page.evaluate(() => ({
    panelVisible: (() => { const p = document.getElementById('dialogue'); return !!p && !p.classList.contains('hidden'); })(),
    who: (document.querySelector('.dlg-name') || {}).textContent || '',
    rows: Array.from(document.querySelectorAll('.dq')).map((b) => `${b.className.replace('dq clickable ', '')}|${b.textContent.trim()}`),
    buttons: Array.from(document.querySelectorAll('.stone-btn, button'))
      .filter((e) => e.offsetWidth || e.offsetHeight).map((e) => e.textContent.trim()).slice(0, 12),
    markerDom: Array.from(document.querySelectorAll('#markers > *, .np-mark, #nameplates > *')).map((e) => e.textContent.trim()).filter(Boolean).slice(0, 14),
  }));
  step({ step: 'dialog_right_after_complete', detail: stillOpen });

  // ---------- 3. THE measurement: is Kobold Camp Cleanup available now? ----------
  const afterTurnIn = await snap('right_after_turnin');
  const gateNow = await page.evaluate(() => {
    const g = window.__game, Q = g.quests;
    const v = Q.dialogueFor('mcbride');
    return {
      level: g.combat.level,
      status_kobold: Q.status('kobold_camp_cleanup'),
      mcbrideOffers: v.offers.map((q) => q.internal),
      markers: Q.markerList().map((m) => `${m.kind[0]}:${m.npcId}/${m.quest}`),
      def: (() => { const q = Q.def('kobold_camp_cleanup'); return { minLevel: q.minLevel, requiresLevel: q.requiresLevel, requires: q.requires }; })(),
      tracker: Q.activeList().map((q) => `${q.title}:${q.progressText || ''}`),
      chat: Array.from(document.querySelectorAll('#chat-log .chat-body > *')).slice(-8).map((e) => e.textContent),
    };
  });
  step({ step: 'right_after_turnin', detail: afterTurnIn.status, gateNow });

  // ---------- 4. can the player actually take it, right there, at this level? ----------
  await closeDialog();
  await clickNpc('mcbride', 'Marshal McBride');
  const offerRow = await page.$('.dq.offer');
  const offerTexts = (await dlgState()).rows.map((r) => r.cls + '|' + r.text);
  await shot('06_mcbride_after_turnin');
  let acceptedNow = false;
  if (offerRow) {
    await offerRow.click({ timeout: 4000 }).catch(() => {}); await sleep(600);
    if (await clickBtn(/^Accept$/)) { /* taken */ }
    acceptedNow = await page.evaluate(() => window.__game.quests.status('kobold_camp_cleanup') === 'active');
    await shot('07_kobold_accepted');
  }
  s = await snap('after_kobold_accept');
  step({ step: 'accept_kobold_cleanup', detail: { offerRowSeen: !!offerRow, offerTexts, acceptedNow, status: s.status, tracker: s.status } });

  // ---------- 5b. the whole early chain: does it flow from L1, or is there a grind wall? ----------
  const xpOf = () => page.evaluate(() => {
    const c = window.__game.combat;
    return { level: c.level, xp: Math.round(c.xp ?? 0), xpToNext: c.xpToNext, killCount: c.killCount ?? null };
  });
  const vermin = await page.evaluate(() => window.__WOW_DEBUG__.gm.killAll('kobold_vermin'));
  await sleep(1200);
  const afterVermin = await snap('after_8_vermin');
  step({ step: 'slay_8_vermin', detail: { killed: vermin, ...await xpOf(), status: afterVermin.status, chat: afterVermin.chat } });
  await clickNpc('mcbride', 'Marshal McBride');
  const turn2 = await page.$('.dq.turnin');
  if (turn2) { await turn2.click({ timeout: 4000 }).catch(() => {}); await sleep(700); }
  const turned2 = await clickBtn(/Complete|Turn\s*In|Finish/);
  await shot('09_after_cleanup_turnin');
  const afterCleanup = await snap('after_cleanup_turnin');
  const nextGate = await page.evaluate(() => {
    const g = window.__game, Q = g.quests;
    const v = Q.dialogueFor('mcbride');
    return {
      cleanup: Q.status('kobold_camp_cleanup'),
      echo: Q.status('investigate_echo_ridge'),
      mcbrideOffers: v.offers.map((q) => q.internal),
      markers: Q.markerList().map((m) => `${m.kind[0]}:${m.npcId}/${m.quest}`),
      nextDef: (() => { const q = Q.def('investigate_echo_ridge'); return q ? { minLevel: q.minLevel, requiresLevel: q.requiresLevel, requires: q.requires } : null; })(),
    };
  });
  step({ step: 'after_cleanup_turnin', detail: { turnedIn: turned2, ...await xpOf(), ...nextGate } });
  results.flow = {
    levelAfterATW: (await xpOf()).level,
    ...await xpOf(),
    questAfterChain: afterCleanup.status,
    nextQuest: nextGate,
  };

  // ---------- 5. the quest log as the player sees it ----------
  await closeDialog();
  await page.keyboard.press('KeyL'); await sleep(900);
  const logTxt = await page.evaluate(() => { const p = document.querySelector('#quest-log, .quest-log'); return p ? p.textContent.replace(/\s+/g, ' ').slice(0, 400) : null; });
  await shot('08_quest_log');
  step({ step: 'quest_log', detail: { logTxt } });

  await browser.close();
  const kobold = gateNow.status_kobold;
  const pass = (kobold === 'available' || kobold === 'active') && acceptedNow;
  results.verdict = {
    levelAtTurnIn: gateNow.level,
    koboldStatusRightAfterTurnIn: kobold,
    koboldOfferedAtMcbride: gateNow.mcbrideOffers.includes('kobold_camp_cleanup'),
    markerOverMcbride: gateNow.markers.some((m) => m.startsWith('o:mcbride')),
    acceptedWithRealClicks: acceptedNow,
    gate: gateNow.def,
    pass,
  };
  results.consoleErrors = consoleErrors; results.pageErrors = pageErrors; results.shots = shots;
  results.measuredAt = new Date().toISOString();
  results.hostLoad = hostLoad();
  const file = path.join(OUT, `quest_gate_${LABEL}.json`);
  fs.writeFileSync(file, JSON.stringify(results, null, 2));
  log('VERDICT', JSON.stringify(results.verdict));
  log('wrote', path.relative(ROOT, file));
  srv.stop();
  process.exit(pass ? 0 : 1);
}

main().catch((e) => { console.error('[r3quest] FAILED:', e.message); process.exit(2); });

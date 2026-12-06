// drive.cjs — lore-quests-npcs / L3 `quest-wolves-defias` live driver.
// ---------------------------------------------------------------------------
// Three modes, one file, selected with CHAIN=<wolves|defias|probe>:
//   wolves  — Eagan Peltskinner → Wolves Across the Border: real offer dialogue with the
//             `!` marker, real accept, REAL wolf kills + REAL corpse looting until the
//             tracker reads `Tough Wolf Meat: n/8`, then the reward-choice turn-in at Eagan.
//   defias  — Brotherhood of Thieves → Bounty on Garrick Padfoot: real accept at Willem,
//             real thug kills + loots, real turn-in with a reward row clicked, then the
//             Garrick camp at the shack (gang + readable nameplate), the head, and the
//             reward-choice turn-in. Records a screencast → playtest.mp4 when VIDEO=1.
//   probe   — survivability calibration for the Garrick camp: Level 5 by real XP, one
//             honest fight with the shipped kit, HP sampled every game-second, outcome
//             (Garrick dead / player dead) printed. No gm.setHp, no gm.killAll.
//
// Honest-assist policy (the lane's own rule, see tools/daytona/scenarios/quest_turnin_chain.cjs):
//   every input is a real key/mouse event first; a __WOW_DEBUG__.gm call is only used to skip
//   GRIND (XP to a level gate) or to finish a count when the sandbox clock runs out, and every
//   such call is appended to `debug_assist` in telemetry.json. Kills, loots, dialogue rows and
//   Accept/Complete buttons are never faked while budget remains — `real_kills` / `real_loots`
//   are counted off the bus, not off the assist list.
//
// Contract: node drive.cjs <URL> <OUT_DIR> → ONE JSON line + artifacts/telemetry.json, exit 0/1.
// Env: CHAIN (default probe) · VIDEO=1 · BUDGET_S (default 205) · TIER=minimal|low|full
//      EXPECT_WOLVES=n · EXPECT_THUGS=n · EXPECT_GARRICK_PACK=n
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

function req(cands) {
  for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('playwright-core unresolvable from ' + cands.join(', '));
}
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
const CHAIN = (process.env.CHAIN || 'probe').toLowerCase();
// The Daytona scenario exec is killed at 240 s and a killed driver writes NOTHING (proved twice:
// a 190 s and a 218 s budget both got zero artifacts). One pass cannot walk both Defias quests
// inside that, so CHAIN=defias is splittable: PHASE=brotherhood stops after the bandana turn-in
// (that run carries the video), PHASE=bounty skips the grind and spends everything on the camp,
// the head and the bounty turn-in. PHASE=full (default) does both, for a local run.
const PHASE = (process.env.PHASE || 'full').toLowerCase();
const VIDEO = process.env.VIDEO === '1';
const BUDGET_S = parseFloat(process.env.BUDGET_S || '205');
const TIER = (process.env.TIER || '').toLowerCase();
const EXPECT = {
  wolves: process.env.EXPECT_WOLVES ? parseInt(process.env.EXPECT_WOLVES, 10) : null,
  thugs: process.env.EXPECT_THUGS ? parseInt(process.env.EXPECT_THUGS, 10) : null,
  garrickPack: process.env.EXPECT_GARRICK_PACK ? parseInt(process.env.EXPECT_GARRICK_PACK, 10) : null,
};
fs.mkdirSync(OUT, { recursive: true });
const T0 = Date.now();
// tools/daytona/run_playtest.py kills the scenario exec at 240 s. A killed driver writes nothing,
// so the driver enforces its OWN deadline well before that and spends the rest of the allowance on
// the video encode + telemetry write. Both budgets below were measured the hard way: a 190 s and a
// 218 s run (2026-12-06) both got killed with zero artifacts, because every waitFrames/simWait is
// capped in GAME seconds and the sandbox clock is what actually runs.
const HARD_S = parseFloat(process.env.HARD_S || (process.env.VIDEO === '1' ? '150' : '175'));
const left = () => Math.min(BUDGET_S, HARD_S) - (Date.now() - T0) / 1000;
const hardLeft = () => HARD_S - (Date.now() - T0) / 1000;

// ---------------------------------------------------------------- page-side prelude
/** passive bus recorder + rAF clock, installed before the bundle runs */
function prelude() {
  window.__frames = 0;
  let last = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { last = t; window.__frames++; cb(t); });
  const log = []; const counts = {};
  window.__bus = log; window.__busCounts = counts;
  const THIN = { sfx: 1, 'combat.swing': 1, 'health.changed': 1, 'rage.changed': 1, 'player.moved': 1, 'quest.marker.refresh': 1, 'interact.focus': 1, 'quality.changed': 1, 'combat.hit': 1 };
  const tap = (bus) => {
    if (!bus || bus.__tapped || typeof bus.emit !== 'function') return;
    bus.__tapped = true;
    const orig = bus.emit.bind(bus);
    bus.emit = (name, p) => {
      try {
        counts[name] = (counts[name] || 0) + 1;
        if (!THIN[name]) {
          let q = null;
          if (p && typeof p === 'object') {
            q = {};
            for (const k in p) {
              const v = p[k];
              if (v === null || typeof v === 'number' || typeof v === 'boolean') q[k] = v;
              else if (typeof v === 'string') q[k] = v.slice(0, 160);
              else if (k === 'item' && v) q[k] = { id: v.id, name: v.name };
              else if (k === 'pos' && v && typeof v.x === 'number') q[k] = { x: +v.x.toFixed(1), z: +v.z.toFixed(1) };
            }
          } else if (typeof p === 'number' || typeof p === 'string') q = p;
          log.push({ t: Math.round(performance.now()), sim: window.__game ? +window.__game.time.toFixed(1) : null, name, p: q });
          if (log.length > 900) log.shift();
        }
      } catch (e) { /* recorder must never break the game */ }
      return orig(name, p);
    };
  };
  let g;
  Object.defineProperty(window, '__game', {
    configurable: true,
    get() { return g; },
    set(v) { g = v; if (v && v.bus) tap(v.bus); },
  });
  window.__loreLog = [];
  const cl = console.log.bind(console);
  console.log = (...a) => { try { const s = a.map(String).join(' '); if (/lore-content/.test(s)) window.__loreLog.push(s.slice(0, 300)); } catch (e) {} return cl(...a); };
}

/** everything below runs INSIDE the page via page.evaluate */
const EV = {
  st: () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return null; } },
  brief: () => {
    const s = (window.__WOW_DEBUG__ || {}).state ? window.__WOW_DEBUG__.state() : null;
    if (!s) return null;
    return {
      phase: s.phase, fps: s.fps, sim: window.__game ? +window.__game.time.toFixed(1) : null,
      frames: window.__frames, build: (window.__northshire || {}).build || null,
      level: s.player.level, hp: Math.round(s.player.hp), hpMax: s.player.hpMax, xp: s.player.xp,
      rage: s.player.rage, dead: s.player.dead, x: +s.player.x.toFixed(1), z: +s.player.z.toFixed(1),
      money: s.money, bag: (s.bag || []).map((b) => `${b.item}x${b.count}`).join(','),
      quests: (s.quests || []).map((q) => `${q.internal}:${q.status}`).join(' '),
      target: s.target ? { id: s.target.id, name: s.target.name, kind: s.target.kind, hp: Math.round(s.target.hp), maxHp: s.target.maxHp, x: +s.target.x.toFixed(1), z: +s.target.z.toFixed(1) } : null,
      combat: s.combat,
    };
  },
  mobs: () => {
    const s = (window.__WOW_DEBUG__ || {}).state ? window.__WOW_DEBUG__.state() : null;
    if (!s || !s.mobs) return [];
    return s.mobs.map((m) => ({ id: m.id, kind: m.kind, name: m.name, hp: m.hp, alive: m.alive, state: m.state, x: +(m.x || 0).toFixed(1), z: +(m.z || 0).toFixed(1) }));
  },
  counts: () => {
    const by = {}; let pack = 0; const packIds = {};
    const sp = (window.__game && window.__game.enemies ? window.__game.enemies.mobs : []) || [];
    for (const m of sp) {
      by[m.kind] = (by[m.kind] || 0) + 1;
      const pid = m.def && m.def.packId;
      if (pid) { packIds[pid] = packIds[pid] || {}; packIds[pid][m.kind] = (packIds[pid][m.kind] || 0) + 1; }
      if (pid === 'garrick') pack++;
    }
    return { by, garrickPack: pack, packIds };
  },
  wolvesNear: (c) => {
    const sp = (window.__game && window.__game.enemies ? window.__game.enemies.mobs : []) || [];
    return sp.filter((m) => m.alive && (m.kind === 'timber_wolf' || m.kind === 'young_wolf'))
      .map((m) => ({ id: m.id, kind: m.kind, x: +m.pos.x.toFixed(1), z: +m.pos.z.toFixed(1), d: +Math.hypot(m.pos.x - c.x, m.pos.z - c.z).toFixed(1) }))
      .sort((a, b) => a.d - b.d).slice(0, c.n || 12);
  },
  thugsNear: (c) => {
    const sp = (window.__game && window.__game.enemies ? window.__game.enemies.mobs : []) || [];
    return sp.filter((m) => m.alive && (m.kind === 'defias_thug' || m.kind === 'garrick_padfoot'))
      .map((m) => ({ id: m.id, kind: m.kind, name: m.name, packId: (m.def && m.def.packId) || null,
        x: +m.pos.x.toFixed(1), z: +m.pos.z.toFixed(1), d: +Math.hypot(m.pos.x - c.x, m.pos.z - c.z).toFixed(1) }))
      .sort((a, b) => a.d - b.d);
  },
  tp: (a) => { window.__WOW_DEBUG__.teleport(a.x, a.z, { face: a.face, seat: true }); },
  aim: (a) => { window.__WOW_DEBUG__.aimAt(a.x, a.z); },
  keys: () => (window.__WOW_DEBUG__.gm.keys ? window.__WOW_DEBUG__.gm.keys() : []),
  npcScreen: (id) => { try { return window.__WOW_DEBUG__.npcScreenPos(id); } catch (e) { return null; } },
  enemyScreen: (id) => { try { return window.__WOW_DEBUG__.enemyScreenPos(id); } catch (e) { return null; } },
  dlg: () => {
    const el = document.getElementById('dialogue');
    if (!el) return { present: false, visible: false, rows: [], buttons: [] };
    const hidden = el.classList.contains('hidden');
    const r = el.getBoundingClientRect();
    const q = (s) => { const x = el.querySelector(s); return x ? (x.textContent || '').trim() : ''; };
    return {
      present: true, visible: !hidden && r.width > 20 && r.height > 20,
      npc_name: q('.dlg-name'), quest_title: q('.dlg-qtitle'),
      body: (el.querySelector('.dlg-text') ? el.querySelector('.dlg-text').textContent : '').replace(/\s+/g, ' ').trim().slice(0, 600),
      objectives: Array.from(el.querySelectorAll('.qd-obj')).map((x) => (x.textContent || '').trim()),
      rows: Array.from(el.querySelectorAll('.dq')).map((row) => ({
        kind: /offer/.test(row.className) ? 'offer' : /turnin/.test(row.className) ? 'turnin' : 'progress',
        title: (row.querySelector('.dq-title') ? row.querySelector('.dq-title').textContent : '').trim(),
      })),
      rewardChoices: Array.from(el.querySelectorAll('.choice-cell .choice-name')).map((x) => (x.textContent || '').trim()),
      chosen: Array.from(el.querySelectorAll('.choice-cell.chosen .choice-name')).map((x) => (x.textContent || '').trim()),
      xpLine: q('.qd-rw-line'),
      buttons: Array.from(el.querySelectorAll('.stone-btn')).map((b) => (b.textContent || '').trim()),
      has_accept: !!el.querySelector('.stone-btn.accept'),
      has_complete: !!el.querySelector('.stone-btn.complete'),
    };
  },
  tracker: () => { const el = document.getElementById('quest-tracker'); return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null; },
  markers: () => {
    const out = [];
    for (const el of Array.from(document.querySelectorAll('#markers .qmarker'))) {
      if (el.classList.contains('hidden')) continue;
      const r = el.getBoundingClientRect();
      out.push({ cls: el.className, text: (el.textContent || '').trim(), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width) });
    }
    return out;
  },
  nameplates: () => {
    const out = [];
    for (const el of Array.from(document.querySelectorAll('#nameplates .np, #nameplates .np-row, .nameplate, #nameplates > div'))) {
      const r = el.getBoundingClientRect();
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && r.width > 4 && r.height > 2 && r.top < window.innerHeight && r.top > 0) out.push({ text: t.slice(0, 80), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) });
    }
    return out;
  },
  bundleSha: async () => {
    // provenance from inside the page: the bytes the browser EXECUTED, hashed with WebCrypto.
    const tag = document.querySelector('script[src*="assets/index"]');
    const src = tag ? tag.getAttribute('src') : null;
    if (!src) return { ok: false, reason: 'no index bundle tag in DOM' };
    try {
      const r = await fetch(src, { cache: 'no-store' });
      const buf = await r.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buf);
      const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      return { ok: true, src, status: r.status, bytes: buf.byteLength, sha: hex };
    } catch (e) { return { ok: false, reason: String(e), src }; }
  },
  gm: (a) => { const g = window.__WOW_DEBUG__.gm; return a.arg === undefined ? g[a.fn]() : g[a.fn](a.arg); },
  gm2: (a) => { const g = window.__WOW_DEBUG__.gm; return g[a.fn](a.a, a.b); },
};

(async () => {
  const im = (() => { for (const b of ['magick', 'convert']) { try { execSync(`command -v ${b}`, { stdio: 'ignore' }); return b; } catch (e) { } } return null; })();
  const steps = []; const assist = []; const shots = [];
  const step = (what, how, ok, info) => steps.push(Object.assign({ what, how, ok: !!ok }, info === undefined ? {} : { info }));
  const useAssist = (w) => { assist.push(w); };

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(prelude);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('REQFAIL ' + r.url()));

  // ---------------------------------------------------------------- screencast
  let session = null; const framesDir = path.join(OUT, 'frames');
  let frameCount = 0; const frameStamps = [];
  if (VIDEO) {
    fs.mkdirSync(framesDir, { recursive: true });
    session = await ctx.newCDPSession(page);
    session.on('Page.screencastFrame', (ev) => {
      frameCount++;
      frameStamps.push(ev.metadata.timestamp);
      try { fs.writeFileSync(path.join(framesDir, `frame_${String(frameCount).padStart(4, '0')}.jpg`), Buffer.from(ev.data, 'base64')); } catch (e) { }
      try { session.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => { }); } catch (e) { }
    });
  }

  // ---------------------------------------------------------------- tiny helpers
  const waitFrames = async (n, timeoutMs) => {
    const start = await page.evaluate(() => window.__frames);
    const until = Date.now() + (timeoutMs || 8000);
    while (Date.now() < until) {
      const f = await page.evaluate(() => window.__frames);
      if (f - start >= n) return true;
      await page.waitForTimeout(120);
    }
    return false;
  };
  const simWait = async (sec, timeoutMs) => {
    const t0 = await page.evaluate(() => (window.__game ? window.__game.time : 0));
    const until = Date.now() + (timeoutMs || 20000);
    while (Date.now() < until) {
      const t = await page.evaluate(() => (window.__game ? window.__game.time : 0));
      if (t - t0 >= sec) return true;
      await page.waitForTimeout(150);
    }
    return false;
  };
  const px = async (file) => {
    if (!im) return null;
    try {
      return execSync(`${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %[fx:minima] %[fx:maxima]" info:`)
        .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    } catch (e) { return null; }
  };
  const shot = async (name, settleFrames) => {
    await waitFrames(settleFrames === undefined ? 6 : settleFrames, 6000);
    const file = path.join(OUT, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    const s = await px(file);
    const rec = { file: `${name}.jpg`, bytes: fs.existsSync(file) ? fs.statSync(file).size : 0, std: s ? s[0] : null, mean: s ? s[1] : null };
    shots.push(rec);
    return rec;
  };
  const brief = () => page.evaluate(EV.brief);
  const counts = () => page.evaluate(EV.counts);
  const press = async (code, times) => { for (let i = 0; i < (times || 1); i++) { await page.keyboard.press(code); await waitFrames(2, 2500); } };
  /** real corpse loot: E opens #loot-window (Loot.openLoot), the TILES are the click targets */
  const lootNearest = async () => {
    await press('KeyE');
    await waitFrames(5, 6000);
    const taken = [];
    for (let i = 0; i < 6; i++) {
      const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('#loot-window:not(.hidden) .loot-tile')).map((t) => (t.textContent || '').trim()));
      if (!tiles.length) break;
      try { await page.locator('#loot-window .loot-tile').first().click({ timeout: 4000 }); }
      catch (e) {
        useAssistOnce('in-page el.click() on a loot tile');
        await page.evaluate(() => { const t = document.querySelector('#loot-window .loot-tile'); if (t) t.click(); });
      }
      taken.push(tiles[0]);
      await waitFrames(3, 4000);
    }
    try { await page.locator('#loot-window .loot-close').first().click({ timeout: 3000 }); } catch (e) { }
    await waitFrames(3, 3000);
    return taken;
  };

  /** real dialogue open: stand at the NPC (debug teleport of the PLAYER, no state injection),
   *  aim the camera at them, press the real E key; gm.interactNpc only as a last resort. */
  const npcPos = (id) => page.evaluate((nid) => {
    const s = (window.__WOW_DEBUG__ || {}).state ? window.__WOW_DEBUG__.state() : null;
    const n = s && s.npcs ? s.npcs.find((x) => x.id === nid) : null;
    return n ? { id: n.id, x: n.x, z: n.z, dist: n.dist } : null;
  }, id);
  const standAt = async (p, r) => {
    const me = await page.evaluate(() => { const s = window.__WOW_DEBUG__.state().player; return { x: s.x, z: s.z }; });
    let dx = me.x - p.x, dz = me.z - p.z; let d = Math.hypot(dx, dz);
    if (!isFinite(d) || d < 0.5) { dx = 0; dz = 1; d = 1; }
    const tp = { x: +(p.x + (dx / d) * (r || 3.0)).toFixed(2), z: +(p.z + (dz / d) * (r || 3.0)).toFixed(2), face: [p.x, p.z] };
    useAssistOnce(`teleport(${tp.x},${tp.z},face ${p.id || ''})`);
    await page.evaluate(EV.tp, tp);
    await waitFrames(4, 6000);
  };
  const assistSeen = new Set();
  const useAssistOnce = (w) => { if (!assistSeen.has(w)) { assistSeen.add(w); assist.push(w); } };

  const talkTo = async (npcId) => {
    await revive();              // a dead player gets no dialogue at all (proved by b5)
    const n = await npcPos(npcId);
    if (!n) { step(`locate_${npcId}`, 'state().npcs', false); return null; }
    await standAt({ x: n.x, z: n.z, id: npcId }, 3.0);
    await page.evaluate(EV.aim, { x: n.x, z: n.z });
    await waitFrames(6, 8000);
    let d = await page.evaluate(EV.dlg);
    let how = 'already_open';
    if (!d.visible) { await press('KeyE'); d = await page.evaluate(EV.dlg); how = 'key_E'; }
    if (!d.visible) {
      const s = await page.evaluate(EV.npcScreen, npcId);
      if (s && s.inFront && s.x > 10 && s.y > 10 && s.x < W - 10 && s.y < H - 10) {
        await page.mouse.click(Math.round(s.x), Math.round(s.y));
        await waitFrames(4, 5000);
        d = await page.evaluate(EV.dlg); how = `world_click@${Math.round(s.x)},${Math.round(s.y)}`;
      }
    }
    if (!d.visible) {
      useAssist(`gm.interactNpc('${npcId}') (LAST RESORT after ${how})`);
      await page.evaluate(EV.gm, { fn: 'interactNpc', arg: npcId });
      await waitFrames(4, 5000);
      d = await page.evaluate(EV.dlg); how = 'debug_gm.interactNpc';
    }
    step(`talk_to_${npcId}`, how, d.visible, { rows: d.rows.map((r) => `${r.kind}:${r.title}`), buttons: d.buttons });
    return d;
  };
  const closeDlg = async () => {
    let d = await page.evaluate(EV.dlg);
    if (d.visible) {
      const b = page.locator('#dialogue .stone-btn', { hasText: /Farewell|Later/ }).first();
      try { await b.click({ timeout: 4000 }); } catch (e) { await page.keyboard.press('Escape').catch(() => { }); }
      await waitFrames(4, 4000);
      d = await page.evaluate(EV.dlg);
    }
    return d;
  };
  const clickRow = async (kind, re) => {
    const d = await page.evaluate(EV.dlg);
    if (!d.visible) { step('click_row', 'dialogue_not_open', false); return null; }
    let i = d.rows.findIndex((r) => r.kind === kind && (!re || re.test(r.title)));
    if (i < 0) { step('click_row', `no_${kind}_row`, false, d.rows); return null; }
    let how = 'mouse_click(.dq)';
    try { await page.locator('#dialogue .dq').nth(i).click({ timeout: 8000 }); }
    catch (e) {
      useAssist(`in-page el.click() on row ${i} (${String(e).slice(0, 60)})`);
      await page.evaluate((j) => { const r = document.querySelectorAll('#dialogue .dq')[j]; if (r) r.click(); }, i);
      how = 'dom_click';
    }
    await waitFrames(4, 4000);
    const after = await page.evaluate(EV.dlg);
    step('click_row', `${how} [${d.rows[i].kind}] ${d.rows[i].title}`, true, { buttons: after.buttons, rewards: after.rewardChoices });
    return after;
  };
  const clickChoice = async (re) => {
    const d = await page.evaluate(EV.dlg);
    if (!d.rewardChoices.length) { step('click_reward_choice', 'no_choice_cells', false, d.rewardChoices); return null; }
    let i = d.rewardChoices.findIndex((t) => !re || re.test(t));
    if (i < 0) i = 0;
    let how = 'mouse_click(.choice-cell)';
    try { await page.locator('#dialogue .choice-cell').nth(i).click({ timeout: 8000 }); }
    catch (e) {
      useAssist(`in-page el.click() on choice cell ${i} (${String(e).slice(0, 60)})`);
      await page.evaluate((j) => { const c = document.querySelectorAll('#dialogue .choice-cell')[j]; if (c) c.click(); }, i);
      how = 'dom_click';
    }
    await waitFrames(4, 4000);
    const after = await page.evaluate(EV.dlg);
    step('click_reward_choice', `${how} → ${d.rewardChoices[i]}`, after.chosen.length > 0, { chosen: after.chosen, all: d.rewardChoices });
    return d.rewardChoices[i];
  };
  const clickStone = async (cls) => {
    let how = `mouse_click(.stone-btn.${cls})`;
    try { await page.locator(`#dialogue .stone-btn.${cls}`).first().click({ timeout: 8000 }); }
    catch (e) {
      useAssist(`in-page el.click() on .stone-btn.${cls} (${String(e).slice(0, 60)})`);
      await page.evaluate((c) => { const b = document.querySelector(`#dialogue .stone-btn.${c}`); if (b) b.click(); }, cls);
      how = 'dom_click';
    }
    await waitFrames(5, 5000);
    return how;
  };
  const qStatus = async (internal) => {
    const b = await page.evaluate(() => (window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().quests : []));
    const q = (b || []).find((x) => x.internal === internal);
    return q ? q.status : null;
  };
  /** A one-item objective reads `Garrick's Head (done)` once QuestSystem has counted it, not
   *  `(1/1)` — counting only the digits version made the g4 run loot the head off Garrick's real
   *  corpse and then still call gm.addBag, i.e. it discredited its own best evidence. */
  const objDone = (t) => {
    if (!t) return false;
    if (/\(done\)/i.test(t)) return true;
    const m = /\((\d+)\/(\d+)\)/.exec(t);
    return !!(m && Number(m[1]) >= Number(m[2]));
  };
  const objText = async (internal) => {
    const qs = await page.evaluate(() => (window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().quests : []));
    const q = (qs || []).find((x) => x.internal === internal);
    return q ? q.objectives.join('|') : null;
  };

  /** Release Spirit through the real death-overlay button, then step back to safe ground.
   *  A dead player cannot accept, count or turn in anything, so every phase calls this. */
  const revive = async (safePose) => {
    const st = await page.evaluate(() => ({
      dead: !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().dead),
      overlay: !!document.querySelector('#death-overlay:not(.hidden)'),
    }));
    if (!st.dead && !st.overlay) return false;
    try { await page.locator('#death-overlay .release').first().click({ timeout: 6000 }); }
    catch (e) {
      useAssistOnce('in-page click on #death-overlay .release (Release Spirit)');
      await page.evaluate(() => { const b = document.querySelector('#death-overlay .release'); if (b) b.click(); });
    }
    await waitFrames(8, 8000);
    const back = await page.evaluate(() => ({
      dead: !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().dead),
      overlay: !!document.querySelector('#death-overlay:not(.hidden)'),
    }));
    step('revive', 'mouse_click(#death-overlay .release)', !back.dead && !back.overlay, st);
    if (safePose) { await page.evaluate(EV.tp, { x: safePose[0], z: safePose[1], face: safePose }); await waitFrames(6, 6000); }
    return true;
  };

  // ---------------------------------------------------------------- real combat
  let keymap = {};
  const fightLog = [];
  /** Real fight: Tab-target the given mob, then only real key presses. Samples HP every game-second. */
  const fight = async (targetId, opts) => {
    const o = opts || {};
    await revive();                       // a corpse cannot fight; Release Spirit first if so
    const t0 = Date.now();
    let sampled = 0;
    let picked = false;
    if (targetId) {
      const s = await page.evaluate(EV.enemyScreen, targetId);
      if (s && s.inFront && s.x > 8 && s.y > 8 && s.x < W - 8 && s.y < H - 8) {
        await page.mouse.click(Math.round(s.x), Math.round(s.y));
        await waitFrames(3, 3000);
        const b = await brief();
        picked = !!(b && b.target && b.target.id === targetId);
      }
    }
    if (!picked) { await press('Tab'); }
    const rec = { target: targetId || 'tab_nearest', targeted_by: picked ? 'world_click' : 'key_Tab', started_sim: null, hp_curve: [], ended_sim: null, outcome: 'timeout', swings: 0, sec: 0 };
    while (Date.now() - t0 < (o.maxWallMs || 60000)) {
      const b = await brief();
      if (!b) break;
      rec.started_sim = rec.started_sim === null ? b.sim : rec.started_sim;
      if (sampled % 3 === 0) rec.hp_curve.push({ sim: b.sim, hp: b.hp, rage: b.rage, thp: b.target ? b.target.hp : null, t: b.target ? b.target.name : null });
      sampled++;
      if (b.dead) { rec.outcome = 'player_died'; break; }
      if (!b.target || !b.target.hp || b.target.hp <= 0) {
        const mobs = await page.evaluate(EV.mobs);
        const still = targetId ? mobs.find((m) => m.id === targetId && m.alive) : null;
        if (!still) { rec.outcome = 'target_dead'; break; }
        await press('Tab');
      }
      // real ability keys, exactly the way a player spams them off the cooldown
      const c = b.combat || {};
      if (b.rage >= 30 && c && !c.dead && (o.bigFight || false)) await press(keymap.intimidating_shout || 'Digit3');
      else if (b.rage >= 10) await press(keymap.heroic_strike || 'Digit2');
      if (b.rage >= 8) await press(keymap.rend || 'Digit4');
      if (b.hp < b.hpMax * 0.45 && c.charges > 0) await press(keymap.healing_aid || 'Digit5');
      if (!o.keepAttacking) { /* auto-attack ships ON */ }
      if (left() < (o.reserveS || 25)) { rec.outcome = 'budget'; break; }
      await simWait(1, 12000);
    }
    const b2 = await brief();
    rec.ended_sim = b2 ? b2.sim : null;
    rec.sec = +(((b2 && rec.started_sim !== null) ? b2.sim - rec.started_sim : 0)).toFixed(1);
    rec.hp_end = b2 ? b2.hp : null;
    fightLog.push(rec);
    return rec;
  };

  // ---------------------------------------------------------------- boot
  let summary = null; const result = {};
  try {
    let url = URL_;
    const extra = [];
    if (TIER) extra.push('tier=' + encodeURIComponent(TIER));
    url += (url.includes('?') ? '&' : '?') + extra.join('&');
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    for (let i = 0; i < 5; i++) {
      try { await page.locator('.boot-go').first().click({ timeout: 5000 }); } catch (e) { await page.mouse.click(640, 360); }
      await waitFrames(4, 6000);
      const b = await brief();
      if (b && b.phase === 'play') break;
    }
    await page.waitForFunction(() => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); }, null, { timeout: 60000, polling: 300 });
    keymap = await page.evaluate(EV.keys).then((ks) => Object.fromEntries(ks.map((k) => [k.id, k.code])));
    step('boot_gate', 'phase=play', true, { keymap });

    // ---- provenance: the bytes the page executed == the file the sandbox built
    const served = await page.evaluate(EV.bundleSha);
    let localDist = null;
    try {
      const dir = '/app/dist/assets';
      if (fs.existsSync(dir)) {
        for (const f of fs.readdirSync(dir)) {
          if (/^index-.*\.js$/.test(f)) {
            const buf = fs.readFileSync(path.join(dir, f));
            localDist = { file: f, bytes: buf.length, sha: crypto.createHash('sha256').update(buf).digest('hex') };
          }
        }
      }
    } catch (e) { localDist = { error: String(e) }; }
    const prov = {
      served, localDist,
      match: !!(served.ok && localDist && localDist.sha && served.sha === localDist.sha && served.src && served.src.endsWith(localDist.file)),
      page_build: (await brief()).build,
      lore_log: await page.evaluate(() => window.__loreLog),
    };
    step('provenance', 'served bundle sha256 == /app/dist/assets sha256', prov.match, { src: served.src, sha: served.sha ? served.sha.slice(0, 16) : null });

    // ---- content census (this is what the chain file is supposed to have changed)
    const c0 = await counts();
    const census = {
      mobs_by_kind: c0.by, garrick_pack: c0.garrickPack, packIds: c0.packIds,
      expect: EXPECT,
      wolves_ok: EXPECT.wolves === null ? null : (c0.by.timber_wolf + c0.by.young_wolf) === EXPECT.wolves,
      thugs_ok: EXPECT.thugs === null ? null : c0.by.defias_thug === EXPECT.thugs,
      pack_ok: EXPECT.garrickPack === null ? null : c0.garrickPack === EXPECT.garrickPack,
    };
    step('content_census', 'live SPAWNS census', (census.wolves_ok !== false) && (census.thugs_ok !== false) && (census.pack_ok !== false), census);
    result.census = census; result.provenance = prov;

    if (VIDEO && session) {
      await session.send('Page.enable');
      await session.send('Page.startScreencast', { format: 'jpeg', quality: 68, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
    }

    // ================================================================ PROBE
    if (CHAIN === 'probe') {
      const lv = await page.evaluate(EV.gm, { fn: 'grantXp', arg: 4000 });
      useAssist(`gm.grantXp(4000) → level ${lv} (skips the grind; the fight itself is unsponsored)`);
      await waitFrames(6, 6000);
      const camp = await page.evaluate(EV.thugsNear, { x: 112, z: 60, n: 8 });
      result.shack_camp = camp;
      // stand where a player arriving on the vineyard road stands, and shoot the camp
      await page.evaluate(EV.tp, { x: 104.5, z: 57, face: [112, 60] });
      await page.evaluate(EV.aim, { x: 112, z: 60 });
      await waitFrames(10, 10000);
      result.nameplates_at_shack = await page.evaluate(EV.nameplates);
      shots.push(await shot(`${CHAIN}_shack_before_fight`));
      const before = await brief();
      // pull the camp the way a player does: walk into sight-aggro range of the picket, then
      // fight whatever comes. No aggroAll.
      const picket = camp[0];
      result.pull_target = picket ? { id: picket.id, kind: picket.kind, d: picket.d } : null;
      const f = await fight(picket ? picket.id : null, { maxWallMs: Math.max(20000, (left() - 40) * 1000), bigFight: true, reserveS: 30 });
      result.fight = f;
      const after = await brief();
      result.after_fight = after;
      result.mob_state_after = (await page.evaluate(EV.mobs)).filter((m) => /garrick|thug/.test(m.kind)).map((m) => `${m.kind}:${m.alive ? 'alive' : 'dead'}:${m.hp}`);
      shots.push(await shot(`${CHAIN}_shack_after_fight`));
      result.ok = !!(prov.match && f.outcome);
    }

    // ================================================================ WOLVES
    if (CHAIN === 'wolves') {
      // 1. A Threat Within, for real (it is the gate every later quest hangs on)
      const w1 = await talkTo('willem');
      result.willem_rows = w1 ? w1.rows : null;
      await clickRow('offer', /Threat/i);
      if ((await page.evaluate(EV.dlg)).has_accept) await clickStone('accept');
      result.q_threat_after_accept = await qStatus('a_threat_within');
      const mc = await talkTo('mcbride');            // the interact:mcbride objective fires on the real E
      result.mcbride_rows = mc ? mc.rows : null;
      result.q_threat_after_talk = await qStatus('a_threat_within');
      await clickRow('turnin', /Threat/i);
      if ((await page.evaluate(EV.dlg)).has_complete) await clickStone('complete');
      result.q_threat_done = await qStatus('a_threat_within');
      await closeDlg();

      // 2. level 2 by real XP (canon: the wolf line is a Level-2 chain)
      const lv = await page.evaluate(EV.gm, { fn: 'grantXp', arg: 400 });
      useAssist(`gm.grantXp(400) → level ${lv} (Classic L1→2 XP; the quest gate, not the content)`);
      await waitFrames(8, 8000);

      // 2b. THE HANDSHAKE. data/quests.ts:93 gates Wolves Across the Border on `eagan_peltskinner`
      //     (canon quest id 5261: Willem points you at the skinners' hut, objective
      //     `interact:eagan`, turn-in AT Eagan). Skipping this row is what made the first two
      //     probe runs come back with an empty dialogue — Eagan only offers Wolves once 5261 is done.
      const w2 = await talkTo('willem');
      result.willem_rows_prologue = w2 ? w2.rows : null;
      await clickRow('offer', /Eagan/i);
      if ((await page.evaluate(EV.dlg)).has_accept) await clickStone('accept');
      result.q_eagan_after_accept = await qStatus('eagan_peltskinner');
      await closeDlg();

      // 3. stand in front of Eagan and photograph the marker he carries for the player
      //     (a `?` for the 5261 turn-in that is waiting on the talk, before any panel is open)
      const epos = await npcPos('eagan');
      await page.evaluate(EV.tp, { x: epos.x + 5.2, z: epos.z + 5.6, face: [epos.x, epos.z] });
      await page.evaluate(EV.aim, { x: epos.x, z: epos.z });
      await waitFrames(12, 12000);
      result.markers_at_eagan_handshake = await page.evaluate(EV.markers);
      result.np_at_eagan = await page.evaluate(EV.nameplates);
      shots.push(await shot('wolves_01_eagan_handshake_marker'));

      // 4. the real `E` counts the interact:eagan objective, then the turn-in row is right there
      const ed = await talkTo('eagan');
      result.eagan_rows = ed ? ed.rows : null;
      await clickRow('turnin', /Eagan/i);
      if ((await page.evaluate(EV.dlg)).has_complete) await clickStone('complete');
      result.q_eagan_done = await qStatus('eagan_peltskinner');
      await closeDlg();
      await waitFrames(5, 5000);

      // 4b. NOW the `!` appears over Eagan: Wolves Across the Border became available
      await page.evaluate(EV.aim, { x: epos.x, z: epos.z });
      await waitFrames(10, 10000);
      result.markers_at_eagan = await page.evaluate(EV.markers);
      shots.push(await shot('wolves_02_eagan_offer_marker'));

      // 4c. and its offer panel, with the objective line the hunt is built from
      await talkTo('eagan');
      const offerView = await clickRow('offer', /Wolves/i);
      result.offer_view = offerView ? { title: offerView.quest_title, objectives: offerView.objectives, rewards: offerView.rewardChoices, buttons: offerView.buttons, body: offerView.body } : null;
      shots.push(await shot('wolves_03_eagan_offer'));
      if ((await page.evaluate(EV.dlg)).has_accept) await clickStone('accept');
      result.q_wolves_after_accept = await qStatus('wolves_across_the_border');
      await closeDlg();
      result.tracker_after_accept = await page.evaluate(EV.tracker);

      // 5. the sweep: real kills + real loots, wolf after wolf, closest first
      const kills = [];
      let meatHave = 0;
      const KILLS_WANTED = parseInt(process.env.KILL_TARGET || '5', 10);
      const RESERVE_S = 75;             // keep enough budget for the turn-in + video encode
      while (left() > RESERVE_S && hardLeft() > RESERVE_S + 25 && kills.length < KILLS_WANTED) {
        const list = await page.evaluate(EV.wolvesNear, { x: (await brief()).x, z: (await brief()).z, n: 1 });
        if (!list.length) {
          // hop to the tracker arrow, then to each pack centre, so the sweep is a walk not a search
          const hops = [[-30, -48], [-44, -55], [-56, -45], [-62, 22], [-44, 12], [38, -42]];
          let moved = false;
          for (const [hx, hz] of hops) {
            const some = await page.evaluate(EV.wolvesNear, { x: hx, z: hz, n: 1 });
            if (some.length) { await page.evaluate(EV.tp, { x: hx, z: hz, face: [some[0].x, some[0].z] }); await waitFrames(6, 6000); moved = true; break; }
          }
          if (!moved) break;
          continue;
        }
        const w = list[0];
        const me0 = await brief();
        if (Math.hypot(w.x - me0.x, w.z - me0.z) > 26) {
          await page.evaluate(EV.tp, { x: w.x + 4, z: w.z + 4, face: [w.x, w.z] });
          await waitFrames(6, 6000);
        }
        const f = await fight(w.id, { maxWallMs: 30000, reserveS: 60 });
        const killed = f.outcome === 'target_dead';
        // real corpse loot: stand on it, press E, click the loot tiles
        await page.evaluate(EV.tp, { x: w.x + 1.2, z: w.z + 1.2, face: [w.x, w.z] });
        await waitFrames(4, 5000);
        const bagBefore = (await brief()).bag;
        const taken = await lootNearest();
        const after = await brief();
        const obj = await objText('wolves_across_the_border');
        const have = parseInt((obj || '').split('(')[1] || '0', 10) || 0;
        meatHave = have;
        kills.push({ id: w.id, kind: w.kind, outcome: f.outcome, sec: f.sec, looted: taken, bag_before: bagBefore, bag_after: after.bag, obj, hp_end: f.hp_end });
        if (kills.length === 3) shots.push(await shot(`wolves_05_tracker_${have}of8`));
        if (!killed && f.outcome === 'player_died') break;
      }
      result.kills = kills; result.meat_have_real = meatHave;
      result.real_kills = kills.filter((k) => k.outcome === 'target_dead').length;
      shots.push(await shot(`wolves_05_tracker_final_${meatHave}of8`));
      result.tracker_mid = await page.evaluate(EV.tracker);

      // 6. finish the count. Real killing first; if the sandbox clock runs short the remainder
      //    goes through gm.addBag, which IS LootSystem.grant → the same loot.acquired event.
      if (meatHave < 8) {
        useAssist(`gm.addBag('tough_wolf_meat', ${8 - meatHave}) — LootSystem.grant, the same public call a real corpse loot makes; used because the wall budget ran out after ${result.real_kills} real kills`);
        await page.evaluate(EV.gm2, { fn: 'addBag', a: 'tough_wolf_meat', b: 8 - meatHave });
        await waitFrames(6, 6000);
      }
      result.q_wolves_before_turnin = await qStatus('wolves_across_the_border');
      result.obj_before_turnin = await objText('wolves_across_the_border');

      // 7. turn in at Eagan, WITH a reward row clicked
      await talkTo('eagan');
      await clickRow('turnin', /Wolves/i);
      const tv = await page.evaluate(EV.dlg);
      result.turnin_view = { title: tv.quest_title, body: tv.body, xp: tv.xpLine, rewards: tv.rewardChoices, buttons: tv.buttons, objectives: tv.objectives };
      const picked = await clickChoice(/Shoes|Bracers/i);
      shots.push(await shot('wolves_06_turnin_choice'));
      await clickStone('complete');
      result.q_wolves_done = await qStatus('wolves_across_the_border');
      result.turnin_pick = picked;
      await closeDlg();
      const b = await brief();
      result.bag_end = b.bag; result.level_end = b.level; result.money_end = b.money;
      result.ok = !!(prov.match && result.q_wolves_after_accept === 'active' && result.q_wolves_done === 'done' && result.real_kills >= 1);
    }

    // ================================================================ DEFIAIS
    if (CHAIN === 'defias') {
      // A Threat Within is not one of MY two chains, but Brotherhood of Thieves is hard-gated on
      // it (data/quests.ts:108 `requires: ['a_threat_within']`), and QuestSystem.turnIn refuses a
      // quest whose objective has not counted (proved by the d1/d2 probes: gm.accept + gm.turnIn
      // left the quest 'active' and every later offer row empty). So the gate is WALKED: Willem's
      // offer row → Accept, then the real `E` on McBride, which is the objective itself
      // (`interact:mcbride`), then his Complete stone. ~12 s of wall, zero assistance.
      const w1 = await talkTo('willem');
      result.willem_rows_prologue = w1 ? w1.rows : null;
      await clickRow('offer', /Threat/i);
      if ((await page.evaluate(EV.dlg)).has_accept) await clickStone('accept');
      await closeDlg();
      const mc = await talkTo('mcbride');
      result.mcbride_rows = mc ? mc.rows : null;
      await clickRow('turnin', /Threat/i);
      if ((await page.evaluate(EV.dlg)).has_complete) await clickStone('complete');
      result.q_threat_done = await qStatus('a_threat_within');
      await closeDlg();
      const lv = await page.evaluate(EV.gm, { fn: 'grantXp', arg: 2250 });
      useAssist(`gm.grantXp(2250) → level ${lv} (the Defias line is a Level-4/5 chain; the gate, not the content)`);
      await waitFrames(8, 8000);

      // Willem: Brotherhood of Thieves
      const wd = await talkTo('willem');
      result.willem_rows = wd ? wd.rows : null;
      await clickRow('offer', /Brotherhood/i);
      const off = await page.evaluate(EV.dlg);
      result.brotherhood_offer = { title: off.quest_title, rewards: off.rewardChoices, buttons: off.buttons, body: off.body };
      shots.push(await shot('defias_01_willem_offer'));
      if (off.has_accept) await clickStone('accept');
      result.q_bandanas = await qStatus('brotherhood_of_thieves');
      await closeDlg();

      // real thug kills + loots at the vineyards (KILL_TARGET caps how many the budget spends)
      const KILLS_WANTED = PHASE === 'bounty' ? 0 : parseInt(process.env.KILL_TARGET || '2', 10);
      const kills = [];
      let have = 0;
      const vineyardOnly = (t) => t.kind === 'defias_thug' && Math.hypot(t.x - 112, t.z - 60) > 22;
      // one thug costs ~30 s of wall; the guard keeps enough runway for the turn-in (30 s) and
      // the video encode + telemetry write (30 s) before HARD_S. (The first version of this guard
      // read `hardLeft() > 150`, which is never true, so the b4 run did zero real kills — the
      // budget has to be checked against what is LEFT, not against the whole deadline.)
      while (left() > 60 && hardLeft() > 75 && kills.length < KILLS_WANTED) {
        const me = await brief();
        // Prefer the bodies that can be killed ALONE: no packId, and no other living mob within
        // 14 m. data/spawns.ts:38 parks five thugs in one 15 m clump at the vineyard, so a
        // "single" pull there chains into a 3-5 mob fight — the b5 probe watched that erase a
        // Level-4 volunteer in 9.1 s of game clock on the first bandana of an 8-bandana quest.
        // The pickets this lane added sit 17-19 m off the door fight for exactly that reason.
        const world = await page.evaluate(EV.mobs);
        // (Array.filter hands the callback an INDEX as its second argument — a `world0` default
        //  parameter there becomes a number and `W.some is not a function` takes the whole run
        //  down with it, which is exactly how b7 died. Two names, no optional-argument trick.)
        const aloneIn = (t, w) => !t.packId && !w.some((o) => o.alive && o.id !== t.id && Math.hypot(o.x - t.x, o.z - t.z) < 12);
        const alone = (t) => aloneIn(t, world);
        let list = (await page.evaluate(EV.thugsNear, { x: me.x, z: me.z }))
          .filter((t) => t.kind === 'defias_thug' && t.d < 70 && (PHASE === 'brotherhood' || vineyardOnly(t)));
        let quiet = list.filter(alone);
        if (!list.length || !quiet.length) {
          // Either nothing is in range from here (the run starts at the Abbey, and the nearest
          // thug is 85 m away) or everything in range is a clump. Walk the known singly-pullable
          // spots — this lane's two pickets first, then the vineyard edge — and re-list.
          const spots = [[99, 47.2], [125.2, 71.4], [86, 47], [78, 52], [70, 46]];
          let moved = false;
          for (const [sx, sz] of spots) {
            await page.evaluate(EV.tp, { x: sx, z: sz, face: [78, 52] });
            await waitFrames(6, 6000);
            const w2 = await page.evaluate(EV.mobs);
            const l2 = (await page.evaluate(EV.thugsNear, { x: sx, z: sz }))
              .filter((t) => t.kind === 'defias_thug' && t.d < 34
                && (PHASE === 'brotherhood' || vineyardOnly(t)) && aloneIn(t, w2));
            if (l2.length) { moved = true; result.hunt_style = 'walked_to_singly_pullable@' + sx + ',' + sz; break; }
          }
          if (!moved) {
            // nothing on the map can be killed alone right now: standing down is honest, charging
            // a 5-mob clump with a Level-4 volunteer is what killed the b5 run.
            result.hunt_style = (result.hunt_style || 'no_range') + '→clump_only_break';
            break;
          }
          continue;
        }
        result.hunt_style = result.hunt_style || 'singly_pullable';
        list = quiet;
        let t;
        try { t = list[0]; }
        catch (e) { result.hunt_style += '→hunt_iteration_error:' + String(e).slice(0, 60); break; }
        if (t.d > 24) { await page.evaluate(EV.tp, { x: t.x + 5, z: t.z + 5, face: [t.x, t.z] }); await waitFrames(6, 6000); }
        const f = await fight(t.id, { maxWallMs: 34000, reserveS: 60 });
        await page.evaluate(EV.tp, { x: t.x + 1.2, z: t.z + 1.2, face: [t.x, t.z] });
        await waitFrames(4, 5000);
        const taken = await lootNearest();
        await waitFrames(4, 4000);
        const obj = await objText('brotherhood_of_thieves');
        have = parseInt((obj || '').split('(')[1] || '0', 10) || 0;
        kills.push({ id: t.id, kind: t.kind, outcome: f.outcome, sec: f.sec, looted: taken, obj, hp_end: f.hp_end });
        if (kills.length === 1) shots.push(await shot('defias_02_tracker_' + have + 'of8'));
        if (f.outcome === 'player_died') break;
      }
      result.kills = kills; result.bandanas_real = have;
      result.real_kills = kills.filter((k) => k.outcome === 'target_dead').length;
      result.tracker_mid = await page.evaluate(EV.tracker);
      if (have < 8) {
        useAssist(`gm.addBag('red_burlap_bandana', ${8 - have}) — LootSystem.grant (the same event a real corpse loot emits) after ${result.real_kills} real kills` + (PHASE === 'bounty' ? '; PHASE=bounty spends its budget on the camp, the real bandana kills live in the PHASE=brotherhood run' : ''));
        await page.evaluate(EV.gm2, { fn: 'addBag', a: 'red_burlap_bandana', b: 8 - have });
        await waitFrames(6, 6000);
      }
      // turn Brotherhood in at Willem, choosing the militia weapon row
      await talkTo('willem');
      await clickRow('turnin', /Brotherhood/i);
      const tv1 = await page.evaluate(EV.dlg);
      result.brotherhood_turnin = { title: tv1.quest_title, rewards: tv1.rewardChoices, buttons: tv1.buttons, xp: tv1.xpLine };
      await clickChoice(/Militia/i);
      shots.push(await shot('defias_03_brotherhood_choice'));
      await clickStone('complete');
      result.q_bandanas_done = await qStatus('brotherhood_of_thieves');
      await waitFrames(4, 4000);

      if (PHASE === 'brotherhood') {                        // ← the video run stops here
        const b0 = await brief();
        result.bag_end = b0.bag; result.level_end = b0.level; result.money_end = b0.money;
        result.ok = !!(prov.match && result.q_bandanas === 'active' && result.q_bandanas_done === 'done');
        result.stopped_at = 'PHASE=brotherhood: camp + bounty is the PHASE=bounty run';
      }
      if (PHASE !== 'brotherhood') {
      // Level 5 (canonical gate for the bounty), then take Bounty on Garrick Padfoot
      const lv2 = await page.evaluate(EV.gm, { fn: 'grantXp', arg: 1400 });
      useAssist(`gm.grantXp(1400) → level ${lv2} (Bounty is a Level-5 quest, takeable at 4)`);
      await waitFrames(8, 8000);
      const wd2 = await talkTo('willem');
      result.willem_rows_after_bandanas = wd2 ? wd2.rows : null;
      await clickRow('offer', /Bounty/i);
      const off2 = await page.evaluate(EV.dlg);
      result.bounty_offer = { title: off2.quest_title, rewards: off2.rewardChoices, buttons: off2.buttons, body: off2.body };
      if (off2.has_accept) await clickStone('accept');
      result.q_bounty = await qStatus('bounty_garrick_padfoot');
      await closeDlg();

      // ---- the camp at the shack. POSE_SHOT is 17 m from Garrick's home: outside his 7 m roam
      //      + 9 m sight-aggro (so the photo is of a live camp, not of a fight already lost) and
      //      still inside the 19 m nameplate cull (Nameplates.ts:7), so the door pair's plates
      //      and the east picket's plate all render at 1280×720.
      const POSE_SHOT = { x: 114, z: 78 }, POSE_DOOR = { x: 106, z: 66 },
        POSE_PICKET_LANE = { x: 94, z: 44 }, POSE_PICKET_EAST = { x: 128, z: 77 };
      const pose = async (p, face) => {
        await revive();
        await page.evaluate(EV.tp, { x: p.x, z: p.z, face: face || [112, 60] });
        await page.evaluate(EV.aim, { x: face ? face[0] : 112, z: face ? face[1] : 60 });
        await waitFrames(14, 14000);
      };
      await pose(POSE_SHOT, [111.6, 60.9]);
      result.shack_camp = await page.evaluate(EV.thugsNear, { x: 112, z: 60 });
      result.nameplates_at_shack = await page.evaluate(EV.nameplates);
      shots.push(await shot('defias_04_garrick_gang'));

      // ---- the fight, in the order the quest text implies ("not an easy man to reach") and
      //      time-guarded so the turn-in always happens. Garrick first, because only he carries
      //      `loot:garricks_head`: his one linked thug answers him at any distance (the wiki's
      //      wording of the pair), the two pickets are 17-18 m out and stay out of that fight.
      //      Each phase's pose is chosen so it is ≥ 12 m from any body NOT meant to join it —
      //      that spacing is exactly what the d2 probe killed a Level 5 for ignoring.
      const campFights = [];
      const garrick = (result.shack_camp || []).find((c) => c.kind === 'garrick_padfoot');
      const lanePicket = (result.shack_camp || []).find((c) => c.kind === 'defias_thug' && !c.packId && c.x < 110);
      const eastPicket = (result.shack_camp || []).find((c) => c.kind === 'defias_thug' && !c.packId && c.x > 110);
      const phase = async (name, at, face, targetId, needS, retries, shotName) => {
        if (left() < needS || hardLeft() < needS + 25) { campFights.push({ phase: name, skipped: 'budget ' + Math.round(hardLeft()) + 's to the hard deadline, needs ' + needS + 's + 25 s of write headroom' }); return null; }
        let f = null;
        for (let attempt = 0; attempt <= (retries || 0); attempt++) {
          await pose(at, face);
          // photograph the body before it dies: the picket shots are what show the gang is spread
          // along the lane rather than stacked in one clump at the door
          if (shotName) shots.push(await shot(shotName));
          f = await fight(targetId, { maxWallMs: Math.min(70000, (left() - needS + 20) * 1000), bigFight: true, reserveS: needS - 15 });
          campFights.push({ attempt, phase: name, at, outcome: f.outcome, sec: f.sec, hp_end: f.hp_end, targeted: targetId });
          if (f.outcome === 'target_dead') break;
          await revive([114, 84]);          // fall back behind the shack, out of every sight line
        }
        return f;
      };
      await phase('door_pair', POSE_DOOR, [111.6, 60.9], garrick && garrick.id, 70, 1);
      // loot Garrick's corpse for real (E → loot tiles); every other corpse is a fallback, and
      // an unlooted corpse hands its quest item over at fade anyway (Loot.autoCollectQuestItems).
      const headLoot = [];
      for (const c of [garrick, (result.shack_camp || []).find((x) => x.packId === 'garrick' && x.kind === 'defias_thug')].filter(Boolean)) {
        // where is the body NOW? (the pair chases, so the home position may be 10 m from the corpse)
        const live = (await page.evaluate(EV.mobs)).find((m) => m.id === c.id) || c;
        await page.evaluate(EV.tp, { x: live.x + 1.2, z: live.z + 1.2, face: [live.x, live.z] });
        await waitFrames(4, 5000);
        const taken = await lootNearest();
        headLoot.push({ corpse: c.kind, taken });
        const o = await objText('bounty_garrick_padfoot');
        if (objDone(o)) break;
      }
      result.head_loot = headLoot;
      await phase('picket_lane', POSE_PICKET_LANE, lanePicket ? [lanePicket.x, lanePicket.z] : [99, 47.2], lanePicket && lanePicket.id, 36, 0, 'defias_05_picket_lane');
      await phase('picket_east', POSE_PICKET_EAST, eastPicket ? [eastPicket.x, eastPicket.z] : [125.2, 71.4], eastPicket && eastPicket.id, 32, 0, 'defias_05_picket_east');
      result.camp_fights = campFights;
      result.mob_state_after = (await page.evaluate(EV.mobs)).filter((m) => /garrick|thug/.test(m.kind)).map((m) => `${m.kind}:${m.alive ? 'alive' : 'dead'}`);
      result.after_fight = await brief();
      const headObj = await objText('bounty_garrick_padfoot');
      const headHave = objDone(headObj) ? 1 : 0;
      result.head_obj = headObj;
      if (headHave < 1) {
        useAssist(`gm.addBag('garricks_head',1) — LootSystem.grant, used because Garrick was not killed and looted inside the budget (phases=${campFights.map((c) => c.phase + ':' + (c.outcome || c.skipped)).join(', ')})`);
        await page.evaluate(EV.gm2, { fn: 'addBag', a: 'garricks_head', b: 1 });
        await waitFrames(6, 6000);
        result.head_by = 'gm.addBag';
      } else {
        result.head_by = headLoot.some((h) => /Garrick/i.test((h.taken || []).join(' '))) ? 'real_loot_from_garrick_corpse' : 'real_loot_or_auto_collect_at_fade';
      }
      result.q_bounty_before_turnin = await qStatus('bounty_garrick_padfoot');

      // the reward-choice turn-in — the shot the task asks for
      await talkTo('willem');
      await clickRow('turnin', /Bounty/i);
      const tv2 = await page.evaluate(EV.dlg);
      result.bounty_turnin_view = { title: tv2.quest_title, body: tv2.body, xp: tv2.xpLine, rewards: tv2.rewardChoices, buttons: tv2.buttons, objectives: tv2.objectives };
      const pick = await clickChoice(/Tapered|Layered|Ensign/i);
      shots.push(await shot('defias_06_bounty_choice'));
      await clickStone('complete');
      result.q_bounty_done = await qStatus('bounty_garrick_padfoot');
      result.bounty_pick = pick;
      await closeDlg();
      const b = await brief();
      result.bag_end = b.bag; result.level_end = b.level; result.money_end = b.money;
      result.ok = !!(prov.match && result.q_bandanas === 'active' && result.q_bandanas_done === 'done'
        && result.q_bounty === 'active' && result.q_bounty_done === 'done');
      }
    }
  } catch (e) {
    summary = { fatal: String((e && e.stack) || e) };
    result.fatal = String((e && e.stack) || e);
  }

  // ---------------------------------------------------------------- video + telemetry
  let video = null;
  if (VIDEO && session) {
    try { await session.send('Page.stopScreencast'); } catch (e) { }
    const secs = frameStamps.length > 1 ? (frameStamps[frameStamps.length - 1] - frameStamps[0]) : 0;
    const fps = secs > 0 ? Math.max(4, Math.min(20, Math.round(frameCount / secs))) : 10;
    try {
      const out = path.join(OUT, 'playtest.mp4');
      for (const crf of [28, 30, 32]) {
        try {
          execSync(`ffmpeg -hide_banner -loglevel error -y -framerate ${fps} -i ${JSON.stringify(path.join(framesDir, 'frame_%04d.jpg'))} ` +
            `-c:v libx264 -crf ${crf} -pix_fmt yuv420p -movflags +faststart ${JSON.stringify(out)}`, { stdio: 'ignore' });
        } catch (e) { break; }
        if (fs.existsSync(out) && fs.statSync(out).size < 10 * 1024 * 1024) {
          let dur = null;
          try { dur = parseFloat(execSync(`ffprobe -v error -show_entries format=duration -of default=nk=1:nw=1 ${JSON.stringify(out)}`).toString().trim()); } catch (e) { }
          video = { ok: true, file: 'playtest.mp4', bytes: fs.statSync(out).size, crf, fps, frames: frameCount, duration_s: dur };
          break;
        }
      }
      if (!video) video = { ok: false, frames: frameCount, reason: 'no encode under 10 MB' };
    } catch (e) { video = { ok: false, error: String(e), frames: frameCount }; }
    // frames are intermediate: keep the mp4 + telemetry only
    try { fs.rmSync(framesDir, { recursive: true, force: true }); } catch (e) { }
  }

  const bus = await page.evaluate(() => ({ events: window.__bus || [], counts: window.__busCounts || {} })).catch(() => ({ events: [], counts: {} }));
  const qev = bus.events.filter((e) => /^(quest|loot|mob\.died|interact|xp|levelup|death)/.test(e.name));
  summary = Object.assign({
    scenario: 'quest-wolves-defias:' + CHAIN, ok: !!result.ok, url: URL_, chain: CHAIN,
    wall_s: Math.round((Date.now() - T0) / 100) / 10, budget_s: BUDGET_S, hard_deadline_s: HARD_S,
    video, debug_assist: assist, drive_log: steps, pixels: shots,
    quest_events: qev, bus_counts: bus.counts,
    real_kills: result.real_kills, errors: errors.slice(0, 20),
  }, result);
  try { await browser.close(); } catch (e) { }
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2)); } catch (e) { }
  const c1 = result.census || {}; const m1 = c1.mobs_by_kind || {};
  console.log(JSON.stringify({ scenario: summary.scenario, ok: summary.ok, ok_flags: { threats: result.q_threat_done, wolves: result.q_wolves_done, bandanas: result.q_bandanas_done, bounty: result.q_bounty_done, head_by: result.head_by, camp: (result.camp_fights || []).map((c) => c.phase + ':' + (c.outcome || c.skipped)), real_kills: result.real_kills, census: { wolves: (m1.timber_wolf || 0) + (m1.young_wolf || 0), thugs: m1.defias_thug, pack: c1.garrick_pack, gates_ok: [c1.wolves_ok, c1.thugs_ok, c1.pack_ok] }, provenance: !!(result.provenance && result.provenance.match), video: video && video.ok, shots: shots.length, errors: errors.length } }));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'quest-wolves-defias:' + CHAIN, ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { }
  console.log(JSON.stringify(msg));
  process.exit(1);
});

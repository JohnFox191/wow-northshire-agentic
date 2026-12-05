#!/usr/bin/env node
/**
 * save_selftest.cjs — proves src/state/save.ts + src/ui/SavePrompt.ts work IN ISOLATION, headless.
 * Lane ui-vfx/B. Companion to docs/SAVE_WIRING_REQUEST.md.
 *
 * HOW IT IS BUILT (the task allowed "a tiny vite entry OR import the module directly"; this is the
 * second one, so nothing about the live game can make it fail):
 *   1. `esbuild` (already installed as a Vite dependency) bundles a scratch entry —
 *      /tmp/opencode/ui-vfx/save/entry.mjs, which THIS file writes on every run — that imports the
 *      real `src/state/save.ts`, the real `src/ui/SavePrompt.ts` and the REAL `src/core/EventBus.ts`
 *      by absolute path. Type-only imports (three's types, state/types) are erased; `three` itself
 *      does get pulled in through Runtime.ts's value import, but nothing here ever touches WebGL.
 *   2. A tiny in-process http server serves that scratch directory on 127.0.0.1:4363 (lane-allowed
 *      port range 4363-4365), plus `/ui.css` mapped READ-ONLY to the repo's src/ui.css so the resume
 *      card is screenshotted in its real frame language. localStorage needs a real origin → server,
 *      not file://.
 *   3. Chromium (/usr/bin/chromium + the same SwiftShader flags as tools/gameplay_smoke.cjs) loads
 *      selftest.html. A fake Game facade (real EventBus + stub player/world) is built in-page.
 *   4. The reload is a REAL `page.reload()`: a fresh module instance reading the same localStorage,
 *      which is exactly what a browser refresh does. Assertions run in Node, not in the page.
 *
 * What it proves (see the PASS/FAIL table it prints):
 *   A capture → persist: bus storm → blob on disk with the right level/xp/hp/quests/bag/money/pos
 *   B resume: fresh instance finds the blob, the SavePrompt card auto-appends with correct copy,
 *     clicking Resume hydrates level/xp/hp/hpMax/money/bag/quest state/position into NEW host objects
 *   C anti-clobber + delete: an ignored prompt cannot clobber the save; Delete is confirm-twice
 *   D degraded hosts: today's QuestSystem (no forceStatus) and a host with no setters at all warn
 *     and tell the player instead of throwing or silently erasing quest data
 *   E hostile data: damaged JSON, a foreign `v`, and a missing position are all handled
 *   F pure math + boot-card gate + teardown
 *
 * Director evidence ruling honoured: ONE chromium instance at a time, always closed in a finally,
 * stills + DOM oracles only, and NO fps numbers anywhere in the output.
 *
 * Usage:  node tools/save_selftest.cjs [--keep] [--port 4363] [--json out.json]
 * Exit code is non-zero if any assertion fails.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const REPO = path.resolve(__dirname, '..');
const SCRATCH = process.env.SAVE_SELFTEST_DIR || '/tmp/opencode/ui-vfx/save';
const PORT = +(process.env.PORT || (process.argv.find((a) => a.startsWith('--port')) || '').split('=')[1] || 4363);
const JSON_OUT = (process.argv.find((a) => a.startsWith('--json')) || '').split('=')[1] || path.join(SCRATCH, 'save_selftest.json');
const KEEP = process.argv.includes('--keep');
const UI_CSS = path.join(REPO, 'src', 'ui.css');

// ───────────────────────────────────────────────────────────── results plumbing
const results = [];
function ck(name, ok, info) {
  results.push({ name, ok: !!ok, info: info === undefined ? '' : String(info) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info === undefined ? '' : '  → ' + JSON.stringify(info)}`);
}
const wait = (page, ms) => page.waitForTimeout(ms);
const ev = (page, fn, arg) => page.evaluate(fn, arg);

// ───────────────────────────────────────────────────────────────── scratch entry
// NOTE: no backticks and no ${...} inside ENTRY_SRC — the whole thing is one JS template literal
// here so it can interpolate REPO. Plain string concatenation everywhere inside the page code.
const ENTRY_SRC = `
import { SaveSystem, makeCombatSaveHost, readSaveHeader, deleteSaveBlob, normalizeXp, shiftXpToLevel,
         xpNeedAt, hpMaxForLevel, parseSaveData, SAVE_KEY, LEVEL_CAP, XP_CAP, SAVE_HP_PER_LEVEL }
  from '${REPO}/src/state/save.ts';
import { SavePrompt } from '${REPO}/src/ui/SavePrompt.ts';
import { EventBus } from '${REPO}/src/core/EventBus.ts';
import { LANDMARKS } from '${REPO}/src/data/layout.ts';
import { XP_TO_NEXT } from '${REPO}/src/data/xpCurve.ts';

const q = new URLSearchParams(location.search);
const chat = [];
// Storage spy: the G-phase proof is "we never touched the key", which has to be measured on
// Storage.prototype, not inferred from peek() (peek is our own bookkeeping; this is the truth).
window.__SPY__ = { reads: 0, writes: 0, removes: 0 };
const gp = Storage.prototype.getItem, sp = Storage.prototype.setItem, rp = Storage.prototype.removeItem;
Storage.prototype.getItem = function (k) { if (k === SAVE_KEY) window.__SPY__.reads++; return gp.call(this, k); };
Storage.prototype.setItem = function (k, v) { if (k === SAVE_KEY) window.__SPY__.writes++; return sp.call(this, k, v); };
Storage.prototype.removeItem = function (k) { if (k === SAVE_KEY) window.__SPY__.removes++; return rp.call(this, k); };
// stand-in for the playtest surface src/ui/Runtime.ts installs in the real game, so the save
// lever merge (and its .peek() QA oracle) is exercised here too
window.__WOW_DEBUG__ = window.__WOW_DEBUG__ || {};
let game = null, sys = null, prompt = null, combatLike = null, lootLike = null, quests = null;
let lastBoot = null;

function fakePlayer() {
  const position = { x: LANDMARKS.spawn.pos.x, y: 0, z: LANDMARKS.spawn.pos.z,
    set: function (a, b, c) { this.x = a; this.y = b; this.z = c; } };
  return { position: position, yaw: LANDMARKS.spawn.yaw };
}
// x above 160 is deliberately unwalkable so the fallback path has something to fall back from
function fakeWorld() {
  return { heightAt: function (x) { return 6.5 + x * 0.01; },
           isWalkable: function (x) { return !(x > 160); } };
}
function fakeQuests(kind) {
  const states = new Map(), progress = new Map();
  const o = {
    states: states, progress: progress, forceCalls: [], seedCalls: [],
    status: function (k) { return states.has(k) ? states.get(k) : 'locked'; },
    activeList: function () {
      const out = [];
      states.forEach(function (s, k) { if (s === 'active' || s === 'completable') out.push({ internal: k }); });
      return out;
    },
    doneCount: function () { let n = 0; states.forEach(function (s) { if (s === 'done') n++; }); return n; },
    hasForce: false, hasSeed: false,
  };
  // kind 'full'  = QuestSystem WITH the requested forceStatus/seedProgress seam (docs §5.2)
  // kind 'today' = QuestSystem EXACTLY AS THIS BRANCH HAS IT TODAY (no setters) → must degrade
  if (kind === 'full') {
    o.hasForce = true; o.hasSeed = true;
    o.forceStatus = function (k, s) { o.forceCalls.push(k + '=' + s); states.set(k, s); if (!progress.has(k)) progress.set(k, {}); return true; };
    o.seedProgress = function (k, p) { o.seedCalls.push(k + ':' + JSON.stringify(p)); progress.set(k, Object.assign({}, progress.get(k) || {}, p)); return true; };
  }
  return o;
}

function boot(kind, opts) {
  if (prompt) { prompt.dispose(); prompt = null; }
  if (sys) { sys.dispose(); sys = null; }
  chat.length = 0;
  game = { bus: new EventBus(), player: fakePlayer(), world: fakeWorld(), headless: true, time: 0,
           quality: { grass: true, fps: 60, lowFx: false, tier: 'full' } };
  game.bus.on('chat', function (p) { chat.push(p.text); });
  const o = Object.assign({ autosaveMs: 3000, debounceMs: 60, posMs: 100,
    ignoreExisting: q.get('nosave') === '1' }, opts || {});
  if (o.gate === true && !document.getElementById('boot-card')) {
    const bc = document.createElement('div'); bc.id = 'boot-card';
    bc.textContent = 'Click to begin'; document.getElementById('ui-root').appendChild(bc);
  }
  sys = new SaveSystem(game, o);
  combatLike = { level: 1, xp: 0, playerHp: 100, playerHpMax: 100 };
  lootLike = { bag: [], moneyCopper: 0 };
  quests = fakeQuests(kind === 'today' || kind === 'bare' ? 'today' : 'full');
  if (kind === 'bare') { sys.injectCombat({}); }
  else if (kind === 'nobag') {
    // every combat seam EXCEPT the bag one — the B25-class blind spot the Director flagged
    sys.injectCombat({ setXpAndLevel: function () {}, setHp: function () {}, setMoney: function () {} });
  }
  else if (kind === 'smallbag') {
    lootLike.bagCapacity = 6;                       // the shape Loot.ts gets if it publishes a field
    sys.injectCombat(makeCombatSaveHost(combatLike, lootLike));
  }
  else if (kind === 'smallbagopts') {
    sys.injectCombat(makeCombatSaveHost(combatLike, lootLike, { bagCapacity: 6 }));   // §5.5 wiring
  }
  else { sys.injectCombat(makeCombatSaveHost(combatLike, lootLike)); }
  sys.injectQuests(quests);
  sys.init(game);
  const noGate = !(o && o.gate === true);
  prompt = SavePrompt.init({ save: sys, immediate: noGate });
  lastBoot = kind;
  return true;
}

// mirrors what the real CombatSystem would have done to its own fields by the time the bus settles
function storm() {
  const b = game.bus;
  b.emit('xp.gained', { amount: 900, total: 900, level: 2 });
  b.emit('xp.gained', { amount: 1350, total: 1350, level: 3 });
  b.emit('levelup', { level: 4 });
  combatLike.level = 4; combatLike.xp = 250;
  combatLike.playerHpMax = 100 + 3 * SAVE_HP_PER_LEVEL; combatLike.playerHp = 62;
  b.emit('health.changed', { hp: 62, max: combatLike.playerHpMax });
  b.emit('quest.accepted', { quest: 'a_threat_within' });
  b.emit('quest.progress', { quest: 'a_threat_within', counter: 'interact:mcbride', have: 1, need: 1 });
  b.emit('quest.completable', { quest: 'a_threat_within' });
  b.emit('quest.turnedIn', { quest: 'a_threat_within', xp: 400, money: 0 });
  b.emit('quest.accepted', { quest: 'kobold_camp_cleanup' });
  b.emit('quest.progress', { quest: 'kobold_camp_cleanup', counter: 'kill:kobold_vermin', have: 8, need: 8 });
  b.emit('quest.turnedIn', { quest: 'kobold_camp_cleanup', xp: 750, money: 100 });
  b.emit('quest.accepted', { quest: 'wolves_across_the_border' });
  b.emit('quest.progress', { quest: 'wolves_across_the_border', counter: 'loot:tough_wolf_meat', have: 8, need: 8 });
  b.emit('quest.completable', { quest: 'wolves_across_the_border' });
  b.emit('quest.accepted', { quest: 'investigate_echo_ridge' });
  b.emit('quest.progress', { quest: 'investigate_echo_ridge', counter: 'kill:kobold_worker', have: 6, need: 10 });
  b.emit('loot.acquired', { item: { id: 'tough_wolf_meat', name: 'Tough Wolf Meat' }, count: 8 });
  b.emit('loot.acquired', { item: { id: 'kobold_scalp', name: 'Candle-Singed Pelt' }, count: 3 });
  b.emit('loot.acquired', { item: { id: 'small_wooden_hammer', name: 'Small Wooden Hammer' }, count: 1 });
  b.emit('money.gained', { copper: 100 });
  b.emit('money.gained', { copper: 23 });
  b.emit('mob.died', { kind: 'timber_wolf', npcId: 'w1', pos: { x: 0, y: 0, z: 0 }, handle: {} });
  b.emit('mob.died', { kind: 'timber_wolf', npcId: 'w2', pos: { x: 0, y: 0, z: 0 }, handle: {} });
  b.emit('mob.died', { kind: 'timber_wolf', npcId: 'w3', pos: { x: 0, y: 0, z: 0 }, handle: {} });
  b.emit('player.moved', { pos: { x: -45.25, y: 4, z: 88.5 }, yaw: 1.234, moving: true });
  lootLike.bag = [{ item: 'tough_wolf_meat', count: 8 }, { item: 'kobold_scalp', count: 3 }, { item: 'small_wooden_hammer', count: 1 }];
  lootLike.moneyCopper = 123;
  for (let i = 0; i < 3; i++) sys.update(2.5, i);
  return sys.current();
}

function promptState() {
  const node = document.getElementById('save-prompt');
  if (!node) return { exists: false };
  const t = function (sel) { const n = node.querySelector(sel); return n ? n.textContent.trim() : null; };
  const rows = {};
  node.querySelectorAll('.save-stats b').forEach(function (b, i) {
    rows[b.textContent.trim()] = node.querySelectorAll('.save-stats span')[i].textContent.trim();
  });
  return {
    exists: true,
    visible: !node.classList.contains('hidden') && node.offsetParent !== null,
    inUiRoot: node.parentElement ? node.parentElement.id : null,
    title: t('.pane-title'),
    name: t('.save-name'),
    cls: t('.save-class'),
    levelBadge: t('.save-lvl'),
    rows: rows,
    quote: t('.save-quote'),
    resumeLabel: t('#save-resume'),
    deleteLabel: t('#save-delete'),
    confirmLabel: t('#save-confirm-delete'),
    keepLabel: t('#save-cancel-delete'),
    warn: t('.save-warn'),
    styleTag: !!document.getElementById('save-prompt-css'),
  };
}

function hosts() {
  const qs = {}; quests.states.forEach(function (v, k) { qs[k] = v; });
  const qp = {}; quests.progress.forEach(function (v, k) { qp[k] = v; });
  return {
    boot: lastBoot,
    level: combatLike.level, xp: combatLike.xp, playerHp: combatLike.playerHp, playerHpMax: combatLike.playerHpMax,
    moneyCopper: lootLike.moneyCopper, bag: lootLike.bag,
    questStates: qs, questProgress: qp, forceCalls: quests.forceCalls, seedCalls: quests.seedCalls,
    hasForce: quests.hasForce, hasSeed: quests.hasSeed,
    player: { x: game.player.position.x, y: game.player.position.y, z: game.player.position.z, yaw: game.player.yaw },
  };
}

window.__SAVE_TEST__ = {
  SAVE_KEY: SAVE_KEY, LEVEL_CAP: LEVEL_CAP, XP_CAP: XP_CAP,
  boot: boot, storm: storm, chat: function () { return chat.slice(); },
  flush: function () { window.__northshireSave.save(); return (localStorage.getItem(SAVE_KEY) || '').length; },
  blob: function () { return localStorage.getItem(SAVE_KEY); },
  parsed: function () { return readSaveHeader(); },
  plant: function (raw) { localStorage.setItem(SAVE_KEY, raw); return raw; },
  plantObj: function (o) { localStorage.setItem(SAVE_KEY, JSON.stringify(o)); return o; },
  clear: function () { localStorage.removeItem(SAVE_KEY); return true; },
  peek: function () { return window.__northshireSave.peek(); },
  apply: function (o) { return sys.applyNow(o || {}); },
  emitSave: function (src) { game.bus.emit('save.request', { source: src || 'menu' }); return true; },
  prompt: promptState, hosts: hosts,
  click: function (id) { const n = document.getElementById(id); if (!n) return false; n.click(); return true; },
  gateOn: function () { const c = document.getElementById('boot-card'); if (c) c.classList.add('done'); return true; },
  hasBootCard: function () { return !!document.getElementById('boot-card'); },
  debugHandle: function () { return typeof window.__northshireSave === 'object' ? Object.keys(window.__northshireSave) : null; },
  spy: function () { return { reads: window.__SPY__.reads, writes: window.__SPY__.writes, removes: window.__SPY__.removes }; },
  wow: function () {
    const d = window.__WOW_DEBUG__ || {}; const lever = d.save;
    return { type: typeof lever, callable: typeof lever === 'function',
      hasPeek: typeof (lever && lever.peek) === 'function',
      peekIgnored: (lever && lever.peek) ? lever.peek().ignored : 'MISSING',
      saveIgnoredType: typeof d.saveIgnored, saveIgnored: d.saveIgnored };
  },
  disposeAll: function () { if (prompt) { prompt.dispose(); prompt = null; } if (sys) { sys.dispose(); sys = null; }
    return { handle: typeof window.__northshireSave, node: !!document.getElementById('save-prompt'), style: !!document.getElementById('save-prompt-css') }; },
  math: function () {
    return {
      curve: XP_TO_NEXT.slice(),
      need: [1, 2, 3, 4, 5, 6, 7].map(function (l) { return xpNeedAt(l); }),
      hpMax: [1, 2, 3, 4, 5, 6].map(function (l) { return hpMaxForLevel(l); }),
      norm: [normalizeXp(1, 0), normalizeXp(1, 400), normalizeXp(2, 749), normalizeXp(2, 1150),
             normalizeXp(6, 999999), normalizeXp(0, -5)],
      shift: [shiftXpToLevel(4, 2, 250), shiftXpToLevel(2, 4, 250), shiftXpToLevel(3, 3, 100)],
      validate: {
        badJson: parseSaveData('{not json'),
        foreign: validateFixture({ v: 2, level: 9 }),
        missingPos: validateFixture({ v: 1, level: 3, xp: 10 }),
        outOfRange: validateFixture({ v: 1, level: 99, xp: -3, bag: [{ item: 'x', count: '4' }], money: 1e12 }),
      },
    };
  },
};
function validateFixture(o) { return window.__SAVE_TEST__.parsedFixture ? null : parseSaveData(JSON.stringify(o)); }
boot(q.get('boot') || 'full', q.get('gate') === '1' ? { gate: true } : undefined);
`;

const HTML_SRC = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>save selftest — src/state/save.ts + src/ui/SavePrompt.ts</title>
<link rel="stylesheet" href="/ui.css"/>
<style>
  body { background: #10140d; }
  /* stand-in for the real valley so the card is screenshotted over something */
  #backdrop { position: fixed; inset: 0; background: radial-gradient(ellipse at 50% 38%, #3d5a2c 0%, #1c2814 55%, #0a0d07 100%); }
  /* the boot-card stand-in for the gate test: same id, no .done until the test adds it */
  #boot-card { position: absolute; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center;
               background: #070806; color: #f0e6c8; font-size: 20px; }
</style></head>
<body>
<div id="backdrop"></div>
<div id="ui-root"></div>
<script type="module" src="/selftest.mjs"></script>
</body></html>`;

// ───────────────────────────────────────────────────────────────────── server
function startServer(dir) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const url = (req.url || '/').split('?')[0];
      let file = null, type = 'text/plain; charset=utf-8';
      if (url === '/' || url === '/selftest.html') { file = path.join(dir, 'selftest.html'); type = 'text/html; charset=utf-8'; }
      else if (url === '/selftest.mjs') { file = path.join(dir, 'selftest.mjs'); type = 'text/javascript; charset=utf-8'; }
      else if (url === '/ui.css') { file = UI_CSS; type = 'text/css; charset=utf-8'; }
      if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }   // chromium probes it
      if (!file || !fs.existsSync(file)) { res.writeHead(404); res.end('nope'); return; }
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(fs.readFileSync(file));
    });
    srv.once('error', reject);
    srv.listen(PORT, '127.0.0.1', () => resolve(srv));
  });
}

(async () => {
  fs.mkdirSync(SCRATCH, { recursive: true });
  fs.writeFileSync(path.join(SCRATCH, 'selftest.html'), HTML_SRC);
  fs.writeFileSync(path.join(SCRATCH, 'entry.mjs'), ENTRY_SRC);

  // 1) bundle the real modules (esbuild ships with vite — no new dependency)
  const esbuild = require(path.join(REPO, 'node_modules', 'esbuild'));
  const t0 = Date.now();
  await esbuild.build({
    entryPoints: [path.join(SCRATCH, 'entry.mjs')],
    bundle: true, format: 'esm', target: 'es2020', platform: 'browser',
    outfile: path.join(SCRATCH, 'selftest.mjs'), logLevel: 'warning',
  });
  const bundleBytes = fs.statSync(path.join(SCRATCH, 'selftest.mjs')).size;
  ck('build: esbuild bundled save.ts + SavePrompt.ts + real EventBus', bundleBytes > 10_000,
    `${(bundleBytes / 1024) | 0} KB in ${Date.now() - t0} ms`);

  const server = await startServer(SCRATCH);
  const BASE = `http://127.0.0.1:${PORT}/selftest.html`;
  let browser = null;
  try {
    browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') pageErrors.push('console: ' + m.text()); });

    // ══════════ PHASE A — capture + persist on a virgin origin ══════════
    await page.goto(BASE, { waitUntil: 'load' });
    await wait(page, 350);
    ck('A0 storage starts empty', (await ev(page, () => window.__SAVE_TEST__.blob())) === null);
    ck('A1 no resume card when nothing is on disk',
      (await ev(page, () => window.__SAVE_TEST__.prompt().exists)) === false);
    const dbg = await ev(page, () => window.__SAVE_TEST__.debugHandle());
    ck('A2 __northshireSave debug lever installed', Array.isArray(dbg) && dbg.includes('setHosts'), dbg && dbg.length);

    const stormSnap = await ev(page, () => window.__SAVE_TEST__.storm());
    ck('A3 bus storm → level 4 / 250 in-level xp', stormSnap.level === 4 && stormSnap.xp === 250,
      `L${stormSnap.level} +${stormSnap.xp}`);
    ck('A4 storm quests split done vs active',
      stormSnap.completed.length === 2 && stormSnap.active.length === 2,
      `${stormSnap.completed.length} done / ${stormSnap.active.length} active`);
    ck('A5a hot path throttles position sampling (player.moved never writes per-event)',
      stormSnap.pos.x === -12 && stormSnap.pos.y === 52, JSON.stringify(stormSnap.pos));
    ck('A6 bag + purse captured', stormSnap.bag.length === 3 && stormSnap.money === 123,
      `${stormSnap.bag.length} slots / ${stormSnap.money}c`);
    await wait(page, 500);                                  // 60 ms debounce + 3 s autosave both fire
    const rawBytes = await ev(page, () => window.__SAVE_TEST__.flush());
    ck('A7 explicit flush wrote the blob', rawBytes > 200, `${rawBytes} B`);
    const diskA = await ev(page, () => window.__SAVE_TEST__.parsed());
    ck('A5b write() force-samples the position from the borrowed payload (P2-2 safe)',
      diskA.pos.x === -45.25 && diskA.pos.y === 88.5 && diskA.pos.yaw === 1.234, JSON.stringify(diskA.pos));
    ck('A8 blob on disk re-validates at the same level', diskA && diskA.level === 4 && diskA.xp === 250,
      diskA && `L${diskA.level}`);
    ck('A9 kills + playtime recorded',
      diskA && diskA.kills.timber_wolf === 3 && diskA.playtime >= 7, `3 wolves / ${diskA && diskA.playtime}s`);
    const peekA = await ev(page, () => window.__SAVE_TEST__.peek());
    ck('A10 peek reports ok storage + both hosts', peekA.storage === 'ok' && peekA.hostCombat && peekA.hostQuests,
      `${peekA.storage} ${peekA.bytes}B`);

    // ══════════ PHASE B — REAL reload, then Resume through the card ══════════
    await page.reload({ waitUntil: 'load' });
    await wait(page, 400);
    const pend = await ev(page, () => window.__SAVE_TEST__.prompt().rows);
    const pendData = await ev(page, () => window.__SAVE_TEST__.peek().has);
    ck('B1 fresh module instance found the save (pending)', pendData === true);
    const ps = await ev(page, () => window.__SAVE_TEST__.prompt());
    ck('B2 SavePrompt self-appended into #ui-root and is visible',
      ps.exists && ps.visible && ps.inUiRoot === 'ui-root', ps.inUiRoot);
    ck('B3 card copy: title / name / class line / level badge',
      /Resume This Character\?/.test(ps.title || '') && ps.name === 'Northshire Volunteer'
      && /Warrior · Level 4/.test(ps.cls || '') && ps.levelBadge === '4', ps.cls);
    ck('B4 card copy: quests + bag + purse + save stamp',
      ps.rows['Quests completed'] === '2' && ps.rows['Quests in progress'] === '2'
      && ps.rows['Bag'] === '12 item(s)' && /Silver/.test(ps.rows['Purse']) && /ago|just now/.test(ps.rows['Saved']),
      JSON.stringify(ps.rows));
    ck('B5 buttons are Resume + Delete, .stone-btn frame language',
      ps.resumeLabel === 'Resume' && ps.deleteLabel === 'Delete' && ps.styleTag === true);
    await page.screenshot({ path: path.join(SCRATCH, 'save_prompt.png') });

    const beforeResume = await ev(page, () => window.__SAVE_TEST__.hosts());
    ck('B6 pre-resume hosts are still a fresh Level 1 (nothing applied yet)',
      beforeResume.level === 1 && beforeResume.moneyCopper === 0 && Object.keys(beforeResume.questStates).length === 0);
    ck('B7 anti-clobber: the adopted Level 4 snapshot survived a Level-1 session so far',
      (await ev(page, () => window.__SAVE_TEST__.peek().data)).level === 4);

    ck('B8 Resume button click registered', await ev(page, () => window.__SAVE_TEST__.click('save-resume')));
    await wait(page, 250);
    const h = await ev(page, () => window.__SAVE_TEST__.hosts());
    ck('B9 level + in-level xp hydrated through setXpAndLevel', h.level === 4 && h.xp === 250, `L${h.level} +${h.xp}`);
    ck('B10 max hp rebuilt from the HP mirror (100 + 3×22)', h.playerHpMax === 166 && h.playerHp >= 62,
      `${h.playerHp}/${h.playerHpMax}`);
    ck('B11 purse + bag hydrated (unknown ids would be filtered out)',
      h.moneyCopper === 123 && h.bag.length === 3 && h.bag[0].count === 8, `${h.moneyCopper}c/${h.bag.length} slots`);
    ck('B12 completed quests planted as done (forceStatus)',
      h.questStates.a_threat_within === 'done' && h.questStates.kobold_camp_cleanup === 'done',
      h.forceCalls.slice(0, 2).join(' '));
    ck('B13 full objective ⇒ restored as completable, partial ⇒ active',
      h.questStates.wolves_across_the_border === 'completable' && h.questStates.investigate_echo_ridge === 'active',
      [h.questStates.wolves_across_the_border, h.questStates.investigate_echo_ridge].join('/'));
    ck('B14 seedProgress put 6/10 back on the tracker, not 0/10',
      h.questProgress.investigate_echo_ridge && h.questProgress.investigate_echo_ridge['kill:kobold_worker'] === 6,
      JSON.stringify(h.questProgress.investigate_echo_ridge));
    ck('B15 position teleported with terrain height re-derived',
      Math.abs(h.player.x + 45.25) < 1e-6 && Math.abs(h.player.z - 88.5) < 1e-6 && Math.abs(h.player.y - (6.5 - 0.4525)) < 1e-6,
      JSON.stringify(h.player));
    ck('B16 yaw restored', Math.abs(h.player.yaw - 1.234) < 1e-6, h.player.yaw);
    const chatB = await ev(page, () => window.__SAVE_TEST__.chat());
    ck('B17 restore announced in chat, once',
      chatB.some((t) => /Progress restored — Level 4, 2 quest\(s\) completed\./.test(t)), chatB.length);
    ck('B18 card hidden and removed after the choice',
      (await ev(page, () => window.__SAVE_TEST__.prompt().exists)) === false);
    const roundBytes = await ev(page, () => window.__SAVE_TEST__.flush());
    const diskB = await ev(page, () => window.__SAVE_TEST__.parsed());
    ck('B19 post-restore write round-trips identically (no spawn-position regression)',
      diskB.level === 4 && diskB.xp === 250 && diskB.money === 123 && diskB.pos.x === -45.25
      && diskB.pos.y === 88.5 && Math.abs(diskB.pos.yaw - 1.234) < 1e-6,
      `${roundBytes} B pos=${JSON.stringify(diskB.pos)} L${diskB.level}:${diskB.xp}`);

    // ══════════ PHASE C — reload again, then Delete (confirm-twice) ══════════
    await page.reload({ waitUntil: 'load' });
    await wait(page, 400);
    ck('C1 save is still Level 4 on the third boot', (await ev(page, () => window.__SAVE_TEST__.parsed())).level === 4);
    ck('C2 Delete asks for confirmation before destroying anything',
      await ev(page, () => { window.__SAVE_TEST__.click('save-delete'); return true; })
      && (await ev(page, () => window.__SAVE_TEST__.prompt().confirmLabel)) === 'Delete forever'
      && (await ev(page, () => window.__SAVE_TEST__.blob())) !== null);
    await page.screenshot({ path: path.join(SCRATCH, 'save_prompt_confirm.png') });
    ck('C3 "Keep" restores the two specced buttons without wiping',
      await ev(page, () => window.__SAVE_TEST__.click('save-cancel-delete'))
      && (await ev(page, () => window.__SAVE_TEST__.prompt().resumeLabel)) === 'Resume'
      && (await ev(page, () => window.__SAVE_TEST__.blob())) !== null);
    await ev(page, () => window.__SAVE_TEST__.click('save-delete'));
    await ev(page, () => window.__SAVE_TEST__.click('save-confirm-delete'));
    await wait(page, 200);
    ck('C4 Delete forever wipes storage and leaves the card',
      (await ev(page, () => window.__SAVE_TEST__.blob())) === null
      && (await ev(page, () => window.__SAVE_TEST__.prompt().exists)) === false);
    ck('C5 wipe says so, and the session continues fresh',
      (await ev(page, () => window.__SAVE_TEST__.chat())).some((t) => /Save data cleared/.test(t))
      && (await ev(page, () => window.__SAVE_TEST__.peek().data)).level === 1);

    // ══════════ PHASE D — degraded hosts (today's QuestSystem, and no setters) ══════════
    // Silence the live session FIRST: a page that is still running legitimately flushes on
    // navigation (that is the design), so planting a fixture over it needs the levers off.
    await ev(page, () => window.__SAVE_TEST__.disposeAll());
    await ev(page, () => window.__SAVE_TEST__.plantObj({
      v: 1, level: 5, xp: 120, hp: 88, pos: { x: 10, y: 20, yaw: 0.5 },
      completed: ['a_threat_within', 'kobold_camp_cleanup'],
      active: [{ quest: 'wolves_across_the_border', progress: { 'loot:tough_wolf_meat': 4 } }],
      bag: [{ item: 'kobold_scalp', count: 2 }], money: 55, kills: { timber_wolf: 1 }, playtime: 30, savedAt: Date.now(),
    }));
    await page.goto(`${BASE}?boot=today`, { waitUntil: 'load' });
    await wait(page, 400);
    const hostsD0 = await ev(page, () => window.__SAVE_TEST__.hosts());
    ck('D1 today-shaped QuestSystem (no forceStatus/seedProgress) detected',
      hostsD0.hasForce === false && hostsD0.hasSeed === false && hostsD0.forceCalls.length === 0);
    const appliedToday = await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 120);
    const diagD = await ev(page, () => ({ hosts: window.__SAVE_TEST__.hosts(), peek: window.__SAVE_TEST__.peek() }));
    const warnD = await ev(page, () => window.__SAVE_TEST__.peek().warnings);
    const chatD = await ev(page, () => window.__SAVE_TEST__.chat());
    ck('D2 applyNow still succeeds (level/xp/bag DO come back)', appliedToday === true
      && diagD.hosts.level === 5 && diagD.hosts.moneyCopper === 55,
      `applied=${appliedToday} L${diagD.hosts.level}:${diagD.hosts.xp} ${diagD.hosts.moneyCopper}c has=${diagD.peek.has}`);
    ck('D3 missing quest seam is a recorded warning, not a crash',
      warnD.some((w) => /no forceStatus/.test(w)), warnD.length);
    ck('D4 the player is told once that quests stayed behind',
      chatD.filter((t) => /quests could not be restored/i.test(t)).length === 1);
    ck('D5 degrade did NOT erase the saved quest book',
      diagD.peek.data.completed.length === 2 && diagD.peek.data.active.length === 1
      && diagD.peek.data.active[0].progress['loot:tough_wolf_meat'] === 4,
      JSON.stringify(diagD.peek.data.completed) + ' / ' + JSON.stringify(diagD.peek.data.active));
    await ev(page, () => window.__SAVE_TEST__.boot('bare'));
    await wait(page, 120);
    const bareApplied = await ev(page, () => window.__SAVE_TEST__.apply());
    const warnBare = await ev(page, () => window.__SAVE_TEST__.peek().warnings);
    ck('D6 a combat host with NO setters degrades loudly instead of throwing',
      bareApplied === true && warnBare.some((w) => /grantXp\/setXpAndLevel|not hydrated/.test(w)),
      warnBare.slice(-1)[0]);
    ck('D7 no page errors through phases A–D', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));

    // ══════════ PHASE E — hostile / damaged data ══════════
    await ev(page, () => window.__SAVE_TEST__.plant('{ "v": 1, "level": 4, oops'));
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await wait(page, 150);
    ck('E1 damaged JSON is dropped, never applied', (await ev(page, () => window.__SAVE_TEST__.blob())) === null
      && (await ev(page, () => window.__SAVE_TEST__.peek().has)) === false);
    ck('E2 damaged-blob notice reaches the chat once',
      (await ev(page, () => window.__SAVE_TEST__.chat())).some((t) => /unreadable/i.test(t)));
    const foreign = { v: 2, level: 9, xp: 0, pos: { x: 0, y: 0, yaw: 0 }, completed: [], active: [], bag: [], money: 0, kills: {}, playtime: 0, savedAt: 1 };
    await ev(page, (f) => window.__SAVE_TEST__.plantObj(f), foreign);
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await wait(page, 150);
    const rawE3 = await ev(page, () => window.__SAVE_TEST__.blob());
    ck('E3 a foreign save version is left on the shelf for a future migrator',
      typeof rawE3 === 'string' && rawE3.includes('"v":2') && rawE3.includes('"level":9'),
      rawE3 && rawE3.slice(0, 24));
    ck('E4 foreign version is not applied and the player is told',
      (await ev(page, () => window.__SAVE_TEST__.peek().has)) === false
      && (await ev(page, () => window.__SAVE_TEST__.chat())).some((t) => /failed validation/i.test(t)));
    await ev(page, () => window.__SAVE_TEST__.plantObj({ v: 1, level: 3, xp: 10, completed: [], active: [], bag: [], money: 0, kills: {}, playtime: 0, savedAt: Date.now() }));
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 150);
    const posE = await ev(page, () => window.__SAVE_TEST__.hosts().player);
    ck('E5 a save with no position lands on the Abbey spawn, not at 0,0',
      Math.abs(posE.x + 12) < 1e-6 && Math.abs(posE.z - 52) < 1e-6, JSON.stringify(posE));
    await ev(page, () => window.__SAVE_TEST__.plantObj({
      v: 1, level: 5, xp: 0, pos: { x: 175, y: 40, yaw: 0 }, completed: [], active: [], bag: [], money: 0, kills: {}, playtime: 0, savedAt: Date.now(),
    }));
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 150);
    const posF = await ev(page, () => window.__SAVE_TEST__.hosts().player);
    ck('E6 an unwalkable saved position falls back to the spawn (world rebuilt under it)',
      Math.abs(posF.x + 12) < 1e-6 && Math.abs(posF.z - 52) < 1e-6, JSON.stringify(posF));
    ck('E7 the fallback is recorded as a warning',
      (await ev(page, () => window.__SAVE_TEST__.peek().warnings)).some((w) => /unwalkable/.test(w)));

    // ══════════ PHASE F — pure math, boot-card gate, teardown ══════════
    const m = await ev(page, () => window.__SAVE_TEST__.math());
    ck('F1 xp curve + steps match src/data/xpCurve.ts exactly',
      JSON.stringify(m.curve) === JSON.stringify([400, 750, 1100, 1400, 1950, 2650])
      && JSON.stringify(m.need.slice(0, 6)) === JSON.stringify(m.curve),
      'curve=' + JSON.stringify(m.curve) + ' need=' + JSON.stringify(m.need));
    // Playwright hands Infinity back as a real number, so test the semantics, not the serialization
    ck('F1b past the top of the curve there is no next step (need(7) is not finite → never level 7)',
      !Number.isFinite(m.need[6]) || m.need[6] === null, 'typeof=' + typeof m.need[6] + ' json=' + JSON.stringify(m.need[6]));
    ck('F2 normalizeXp spends whole levels and clamps at the cap',
      m.norm[0].level === 1 && m.norm[1].level === 2 && m.norm[1].xp === 0 && m.norm[2].level === 2
      && m.norm[2].xp === 749 && m.norm[3].level === 3 && m.norm[3].xp === 400
      && m.norm[4].level === 6 && m.norm[5].level === 1, JSON.stringify(m.norm.map((n) => `L${n.level}:${n.xp}`)));
    ck('F3 shiftXpToLevel re-expresses xp without inventing progress',
      m.shift[0] === 2100   // L4+250 measured from the bottom of L2 = 750 + 1100 + 250
      && m.shift[1] === 0   // L2+250 measured from L4 can never be negative
      && m.shift[2] === 100, // same level is the identity
      JSON.stringify(m.shift));
    ck('F4 hp mirror is 100 + (L-1)×22 for the whole curve',
      JSON.stringify(m.hpMax) === JSON.stringify([100, 122, 144, 166, 188, 210]), JSON.stringify(m.hpMax));
    ck('F5 validate repairs junk (level 99→cap, negative xp→0, money clamp, bag count coercion)',
      m.validate.badJson === null && m.validate.foreign === null
      && m.validate.missingPos.pos.x === -12 && m.validate.outOfRange.level === 6
      && m.validate.outOfRange.money === 99999999 && m.validate.outOfRange.bag[0].count === 4,
      `L${m.validate.outOfRange.level}`);

    // the outgoing page legitimately flushes on pagehide (that IS the design) — dispose it first so
    // what we plant is provably what the nosave run found (or rather, deliberately did not look at)
    await ev(page, () => window.__SAVE_TEST__.disposeAll());
    await ev(page, () => window.__SAVE_TEST__.disposeAll());
    await ev(page, () => window.__SAVE_TEST__.clear());
    await ev(page, () => window.__SAVE_TEST__.plantObj({ v: 1, level: 2, xp: 0, pos: { x: -12, y: 52, yaw: 3.14 }, completed: [], active: [], bag: [], money: 0, kills: {}, playtime: 0, savedAt: Date.now() }));
    await page.goto(`${BASE}?gate=1`, { waitUntil: 'load' });
    await wait(page, 500);
    ck('F6 boot-card gate: the prompt waits while BootCard is still up',
      (await ev(page, () => window.__SAVE_TEST__.hasBootCard())) === true
      && (await ev(page, () => window.__SAVE_TEST__.prompt().visible)) !== true);
    await ev(page, () => window.__SAVE_TEST__.gateOn());
    await wait(page, 700);
    ck('F7 prompt reveals the moment the boot card is dismissed',
      (await ev(page, () => window.__SAVE_TEST__.prompt().visible)) === true);
    const gone = await ev(page, () => window.__SAVE_TEST__.disposeAll());
    ck('F8 teardown removes node + style + window handle and unsubscribes',
      gone.node === false && gone.style === false && gone.handle === 'undefined', JSON.stringify(gone));
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await wait(page, 300);
    const dup = await ev(page, () => ({ cards: document.querySelectorAll('#save-prompt').length,
      style: document.querySelectorAll('#save-prompt-css').length }));
    ck('F9 re-boot after teardown re-installs exactly one card + one style tag',
      dup.cards === 1 && dup.style === 1, JSON.stringify(dup));
    ck('F10 zero page errors for the whole run', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

    // ══════════ PHASE G — the ?nosave=1 isolation contract (docs §4.1) ══════════
    const gLever = await ev(page, () => window.__SAVE_TEST__.wow());
    ck('G0 __WOW_DEBUG__.save is a callable lever with .peek() attached',
      gLever.callable && gLever.hasPeek && gLever.peekIgnored === false && gLever.saveIgnored === false,
      `${gLever.type} saveIgnored:${gLever.saveIgnoredType}`);
    // leave a Level-4 character on disk, THEN boot a nosave page from a fresh module instance
    await ev(page, () => window.__SAVE_TEST__.clear());
    await ev(page, () => window.__SAVE_TEST__.plantObj({
      v: 1, level: 4, xp: 250, hp: 62, pos: { x: -45.25, y: 88.5, yaw: 1.234 },
      completed: ['a_threat_within', 'kobold_camp_cleanup'], active: [], bag: [{ item: 'kobold_scalp', count: 2 }],
      money: 123, kills: { timber_wolf: 3 }, playtime: 60, savedAt: Date.now(),
    }));
    await ev(page, () => window.__SAVE_TEST__.disposeAll());   // F9 re-booted: kill it before it flushes
    const beforeG = await ev(page, () => window.__SAVE_TEST__.blob());
    await page.goto(`${BASE}?nosave=1`, { waitUntil: 'load' });
    await wait(page, 450);
    const peekG = await ev(page, () => window.__SAVE_TEST__.peek());
    const spyG = await ev(page, () => window.__SAVE_TEST__.spy());
    const fleet = await ev(page, () => window.__WOW_DEBUG__.save.peek().ignored === true
      && !document.getElementById('save-prompt'));
    ck('G1 ?nosave=1 → peek().ignored === true (boolean, never undefined)',
      peekG.ignored === true && typeof peekG.ignored === 'boolean');
    ck('G2 the Director\u2019s fleet assertion passes verbatim', fleet === true);
    ck('G3 no getItem AND no setItem on our key (spy on Storage.prototype)',
      peekG.reads === 0 && peekG.writes === 0 && spyG.reads === 0 && spyG.writes === 0,
      `spy ${JSON.stringify(spyG)}`);
    ck('G4 no save-prompt node was ever created',
      (await ev(page, () => !!document.getElementById('save-prompt'))) === false);
    const afterG = await ev(page, () => window.__SAVE_TEST__.blob());
    ck('G5 the stored character is untouched by a nosave run', afterG === beforeG,
      `before=${beforeG && beforeG.slice(0, 30)} after=${afterG && afterG.slice(0, 30)}`);
    ck('G6 …and it is not adopted either (pending empty, level stays 1 in memory)',
      peekG.has === false && peekG.data.level === 1);
    await page.goto(`${BASE}`, { waitUntil: 'load' });
    await wait(page, 400);
    const peekD = await ev(page, () => window.__SAVE_TEST__.peek());
    const spyD = await ev(page, () => window.__SAVE_TEST__.spy());
    ck('G7 default context (no param): ignored === false and the save IS read',
      peekD.ignored === false && peekD.reads >= 1 && spyD.reads >= 1, `reads ${peekD.reads}`);
    const psD = await ev(page, () => window.__SAVE_TEST__.prompt());
    ck('G8 default context finds the Level 4 character and shows the card',
      peekD.has === true && peekD.data.level === 4 && psD.visible === true,
      `has=${peekD.has} L${peekD.data.level} card=${JSON.stringify(psD.exists)}/${JSON.stringify(psD.visible)}`);
    ck('G9 explicit save writes in the default context',
      (await ev(page, () => { window.__northshireSave.save(); return window.__SAVE_TEST__.spy().writes; })) >= 1);
    await page.goto(`${BASE}?nosave=1`, { waitUntil: 'load' });
    await wait(page, 350);
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await ev(page, () => window.__SAVE_TEST__.emitSave('menu'));
    await wait(page, 120);
    const chatG = await ev(page, () => window.__SAVE_TEST__.chat());
    const dbgG = await ev(page, () => window.__SAVE_TEST__.debugHandle());
    ck('G9b the debug lever is still installed under ?nosave=1', Array.isArray(dbgG) && dbgG.includes('ignored'));
    ck('G9c an explicit save under ?nosave=1 says so honestly instead of faking success',
      chatG.some((t) => /Saving is switched off for this session/.test(t))
      && (await ev(page, () => window.__SAVE_TEST__.spy().writes)) === 0);

    // ══════════ PHASE H — bag capacity is the HOST's number, and a missing seam is loud ══════════
    // 9 stacks (4 quest items + 5 junk) against a 6-slot bag: the old code sliced at its own
    // MAX_BAG_ENTRIES=64 and quietly handed Loot 9 entries Loot can neither show nor store.
    const nineBag = [
      { item: 'tough_wolf_meat', count: 8 }, { item: 'small_wooden_hammer', count: 1 },
      { item: 'kobold_scalp', count: 3 }, { item: 'red_burlap_bandana', count: 5 },
      { item: 'militia_dagger', count: 1 }, { item: 'garricks_head', count: 1 },
      { item: 'ensign_cloak', count: 1 }, { item: 'millys_harvest', count: 8 },
      { item: 'layered_tunic', count: 1 },
    ];
    const nineSave = {
      v: 1, level: 5, xp: 100, hp: 150, pos: { x: 0, y: 10, yaw: 0 },
      completed: [], active: [], bag: nineBag, money: 99, kills: {}, playtime: 10, savedAt: Date.now(),
    };
    await ev(page, () => window.__SAVE_TEST__.disposeAll());
    await page.goto(BASE, { waitUntil: 'load' });
    await wait(page, 300);
    await ev(page, () => window.__SAVE_TEST__.disposeAll());
    await ev(page, (b) => window.__SAVE_TEST__.plantObj(b), nineSave);
    await ev(page, () => window.__SAVE_TEST__.boot('full'));
    await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 150);
    const hrCeil = await ev(page, () => window.__SAVE_TEST__.peek().lastRestore);
    ck('H1 no host capacity → clamps at the 64 storage ceiling and SAYS so in lastRestore',
      hrCeil.capacitySource === 'ceiling' && hrCeil.bagClampedTo === 64 && hrCeil.droppedEntries === 0
      && hrCeil.bagEntries === 9 && hrCeil.bagRestored === 9 && hrCeil.seams.bag === 'setBag',
      JSON.stringify({ src: hrCeil.capacitySource, to: hrCeil.bagClampedTo, drop: hrCeil.droppedEntries }));
    const snCeil = await ev(page, () => window.__SAVE_TEST__.peek().sentinels.filter((x) => x.seam === 'CombatSaveHost.bagCapacity'));
    ck('H2 the ceiling fallback leaves a named sentinel (no capacity published → visible, §5.5)',
      snCeil.length >= 1 && /MAX_BAG_ENTRIES/.test(snCeil[snCeil.length - 1].fellBackTo || ''),
      snCeil[0] && snCeil[0].fellBackTo && snCeil[0].fellBackTo.slice(0, 46));
    await ev(page, () => window.__SAVE_TEST__.boot('smallbag'));
    await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 150);
    const hrHost = await ev(page, () => window.__SAVE_TEST__.peek().lastRestore);
    const hostsH = await ev(page, () => window.__SAVE_TEST__.hosts());
    ck('H3 host-reported capacity 6 wins over the 64 ceiling',
      hrHost.capacitySource === 'host' && hrHost.bagClampedTo === 6 && hrHost.bagRestored === 6,
      JSON.stringify({ src: hrHost.capacitySource, to: hrHost.bagClampedTo, got: hostsH.bag.length }));
    ck('H4 the clamp drops exactly the 3 overflow stacks and names them',
      hrHost.droppedEntries === 3 && hrHost.dropped.length === 3 && hrHost.dropped.every((n) => /×/.test(n)),
      JSON.stringify(hrHost.dropped));
    ck('H5 quest items are the ones kept (a lost bounty head costs a chain, a tunic costs nothing)',
      ['tough_wolf_meat', 'red_burlap_bandana', 'garricks_head', 'millys_harvest'].every((id) => hostsH.bag.some((b) => b.item === id))
      && hrHost.dropped.every((n) => !/tough_wolf_meat|red_burlap_bandana|garricks_head|millys_harvest/.test(n)),
      hostsH.bag.map((b) => b.item).join(','));
    const warnH = await ev(page, () => window.__SAVE_TEST__.peek().warnings);
    ck('H6 the clamp is a loud warn in the exact specced wording',
      warnH.some((w) => /^bag restored: 9 entries clamped to 6 \(capacity\) — dropped 3: /.test(w)),
      warnH.filter((w) => /bag restored/.test(w))[0]);
    const chatH = await ev(page, () => window.__SAVE_TEST__.chat());
    ck('H7 the player hears it too, not only the console',
      chatH.some((t) => /Your bags hold 6 stacks — 3 items from your save could not fit/.test(t)));
    const snH = await ev(page, () => window.__SAVE_TEST__.peek().sentinels.filter((x) => x.seam === 'CombatSaveHost.setBag'));
    ck('H8 a B27-R sentinel records the clamp and what we fell back to',
      snH.some((x) => x.ok === false && x.reason === 'handled' && /clamped to 6 \(host\)/.test(x.fellBackTo || '')),
      JSON.stringify(snH.map((x) => `${x.ok}/${x.reason}`)));
    await ev(page, () => window.__SAVE_TEST__.boot('smallbagopts'));
    await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 120);
    const hrOpts = await ev(page, () => window.__SAVE_TEST__.peek().lastRestore);
    ck('H9 the §5.5 wiring path (makeCombatSaveHost opts.bagCapacity) clamps the same way',
      hrOpts.capacitySource === 'host' && hrOpts.bagClampedTo === 6 && hrOpts.droppedEntries === 3);
    await ev(page, () => window.__SAVE_TEST__.boot('nobag'));
    await ev(page, () => window.__SAVE_TEST__.apply());
    await wait(page, 120);
    const hrNo = await ev(page, () => window.__SAVE_TEST__.peek().lastRestore);
    const snNo = await ev(page, () => window.__SAVE_TEST__.peek().sentinels.filter((x) => x.seam === 'CombatSaveHost.setBag' && x.ok === false));
    const warnNo = await ev(page, () => window.__SAVE_TEST__.peek().warnings);
    ck('H10 a host WITHOUT setBag is now a named seam-missing sentinel (was silent)',
      snNo.some((x) => x.reason === 'seam-missing' && x.seam === 'CombatSaveHost.setBag'),
      JSON.stringify(snNo.map((x) => x.reason)));
    ck('H11 …with its own loud warn and the lastRestore seam named missing',
      warnNo.some((w) => /bag not restored: host has no setBag seam — 9 saved stack\(s\) stayed on the shelf/.test(w))
      && hrNo.seams.bag === 'missing', warnNo.filter((w) => /setBag seam/.test(w))[0]);
    ck('H12 the bag really was not delivered to that host (no fake success)',
      (await ev(page, () => window.__SAVE_TEST__.hosts().bag)).length === 0);
    ck('H13 every other seam still reports itself by name in the same report',
      hrNo.seams.xp === 'setXpAndLevel' && hrNo.seams.money === 'setMoney' && hrNo.seams.hp === 'setHp',
      JSON.stringify(hrNo.seams));
    ck('H14 no page errors through phases G–H', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));

  } finally {
    if (browser) await browser.close();          // Director ruling: never leave a chromium behind
    server.close();
  }

  const failed = results.filter((r) => !r.ok);
  const passed = results.length - failed.length;
  console.log('\n────────────────── save_selftest ──────────────────');
  console.log(`${passed}/${results.length} assertions passed` + (failed.length ? ` — FAILED: ${failed.map((f) => f.name).join(', ')}` : ''));
  console.log('────────────────────────────────────────────────────');
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.info ? '  → ' + r.info : ''}`);
  fs.writeFileSync(JSON_OUT, JSON.stringify({ when: new Date().toISOString(), passed, total: results.length, results }, null, 2));
  console.log(`\nwrote ${JSON_OUT}`);
  if (!KEEP) {
    for (const f of ['entry.mjs', 'selftest.mjs', 'selftest.html']) { try { fs.unlinkSync(path.join(SCRATCH, f)); } catch { /* keep going */ } }
    console.log(`scratch harness removed (screenshots stay in ${SCRATCH}; pass --keep to keep the bundle)`);
  }
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SELFTEST CRASH', e); process.exit(2); });

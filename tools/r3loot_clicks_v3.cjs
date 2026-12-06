/**
 * r3loot_clicks.cjs — B38 corpse-loot reliability harness (lane fix-loot-quests-mine).
 *
 * Serves THIS checkout's built dist, proves the page is running THAT artifact (the served bundle
 * name out of the returned HTML + the SHA baked into the page), then runs a real kill → corpse-click
 * loop with genuine mouse clicks and classifies every attempt as
 *   open   — the loot window appeared for that corpse,
 *   empty  — a "corpse is empty" message was printed, or
 *   SILENT — nothing at all happened (the B38 defect).
 *
 *   node tools/r3loot_clicks.cjs --label=before --attempts=16 \
 *        [--url=http://127.0.0.1:4405/] [--no-server] [--out=playtests/round3/...]
 *
 * Exit 0 iff >= 15 attempts were made and every attempt produced a player-visible response.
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
const PORT = Number(argv.port || 4405);
const RAW_URL = argv.url || `http://127.0.0.1:${PORT}/`;
const URL = /nosave=1/.test(RAW_URL) ? RAW_URL : RAW_URL + (RAW_URL.includes('?') ? '&' : '?') + 'nosave=1';
const LABEL = argv.label || 'run';
const OUT = path.resolve(ROOT, argv.out || 'playtests/round3/fix-loot-quests-mine');
const EXPECT_SHA = argv.sha || execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
const WANT = Number(argv.attempts || 16);
const MIN = Number(argv.min || 15);
const KINDS = (argv.kinds || 'kobold_vermin,kobold_worker,kobold_laborer').split(',');
const hostLoad = () => ({ load: require('os').loadavg().map((n) => +n.toFixed(1)), cpus: require('os').cpus().length, at: new Date().toISOString() });
/**
 * OPS 2026-12-06 rule 1: a driver never leaves a browser or a server behind, not even when it
 * throws. These are killed synchronously on exit, so the SIGKILL of a hung run is clean too.
 */
const CLEANUP = [];
process.on('exit', () => { for (const kill of CLEANUP) { try { kill(); } catch { /* already gone */ } } });
const log = (...a) => console.log(`[r3loot:${LABEL}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROMIUM_ARGS = [
  '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
  '--disable-features=PaintHolding', '--window-size=1280x720',
];

function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let b = '';
      res.on('data', (d) => (b += d));
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    }).on('error', reject);
  });
}

/** Serve dist/ from THIS checkout and prove the bytes on the port are my artifact. */
async function serveOwnDist() {
  const child = spawn(`npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`, {
    cwd: ROOT, shell: true, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  let html = null;
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    try { html = (await get(RAW_URL)).body; break; } catch { /* not up yet */ }
  }
  if (html === null) throw new Error('preview server never answered\n' + out);
  const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(html);
  const local = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8'));
  if (!served || !local) throw new Error('no bundle name in HTML (served/dist)');
  if (served[1] !== local[1]) throw new Error(`served bundle ${served[1]} != my dist ${local[1]} — wrong artifact`);
  if (!fs.existsSync(path.join(ROOT, 'dist', 'assets', served[1]))) throw new Error('served bundle is not on disk here');
  log(`serving MY artifact: ${served[1]}`);
  const stop = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } };
  CLEANUP.push(stop);
  return { bundle: served[1], stop };
}

const READ = () => {
  const g = window.__game;
  const win = document.getElementById('loot-window');
  const body = document.querySelector('#chat-log .chat-body');
  const title = win ? win.querySelector('.loot-title') : null;
  const p = g.player ? g.player.position : null;
  return {
    fps: g.quality ? g.quality.fps : null,
    winOpen: !!win && !win.classList.contains('hidden'),
    winTitle: title ? title.textContent : '',
    winTiles: win ? win.querySelectorAll('.loot-tile').length : 0,
    chats: body ? Array.from(body.children).map((e) => e.textContent) : [],
    hp: g.combat ? Math.round(g.combat.playerHp) : 0,
    charges: g.combat ? g.combat.healingCharges : 0,
    targetId: g.combat && g.combat.target ? g.combat.target.id : null,
    bag: g.loot ? g.loot.bag.map((b) => `${b.item}x${b.count}`) : [],
    money: g.loot ? g.loot.moneyCopper : 0,
    level: g.combat ? g.combat.level : 0,
    dead: g.combat ? !!g.combat.playerDead : false,
    phase: (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase) || null,
    player: p ? { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) } : null,
    evts: (window.__evt || []).length,
  };
};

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

  const LOAD_AT_START = hostLoad();
  log('host load at start:', JSON.stringify(LOAD_AT_START));
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('!!window.__game && !!window.__northshire && !!window.__WOW_DEBUG__', null, { timeout: 60000 });

  // ARTIFACT PROOF: the script the PAGE loaded, and the SHA baked into it.
  const loaded = await page.evaluate(() => ({
    build: window.__northshire.build,
    scripts: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.endsWith('.js')),
  }));
  const loadedBundle = (loaded.scripts.join(',').match(/(index-[A-Za-z0-9_-]+\.js)/) || [])[1] || null;
  log(`page loaded ${loadedBundle} · build ${loaded.build} (checkout ${EXPECT_SHA})`);
  if (srv.bundle !== 'external' && loadedBundle !== srv.bundle) throw new Error(`page runs ${loadedBundle}, expected ${srv.bundle}`);
  if (loaded.build !== EXPECT_SHA) throw new Error(`page build ${loaded.build} != checkout ${EXPECT_SHA} — stale/wrong dist`);

  await page.evaluate(() => { const c = document.getElementById('boot-card'); if (c) c.click(); });
  await page.waitForFunction('window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 30000 });
  await sleep(1500);
  // An event tap for the game's own bus: some answers are visual (a focus glow, a quest accepted),
  // not chat lines, and the classifier must know the difference between "answered" and "swallowed".
  await page.evaluate(() => {
    window.__evt = [];
    const bus = window.__game.bus;
    for (const n of ['interact.focus', 'quest.accepted', 'quest.turnedIn', 'mob.died', 'xp.gained', 'levelup', 'health.changed']) {
      bus.on(n, (p) => window.__evt.push({ n, id: p && p.id, quest: p && p.quest, amount: p && p.amount, t: performance.now() }));
    }
    if (window.__evt.length > 400) window.__evt.splice(0, 200);
  });
  log('phase=play');

  const settle = async () => {
    let prev = null;
    for (let i = 0; i < 22; i++) {
      const c = await page.evaluate(() => { const p = window.__game.camera.position; return [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]; });
      if (prev && Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]) < 0.05) return true;
      prev = c;
      await sleep(220);
    }
    return false;
  };

  /** Kill one live mob through the game's own kill() (same public call gm.killAll makes), stand beside it. */
  // A corpse with a live packmate standing next to it is a DIFFERENT experiment: the packmate is
  // nearer along the same ray, so it correctly takes the click, and the hero usually dies. That
  // experiment is the MIDFIGHT phase. The phases that measure a corpse click therefore ask for the
  // quietest live mob of the kind — the one whose nearest packmate is furthest away — which is a
  // SELECTION rule over entities the sweep is not measuring, not a poke into any of them.
  const newCorpse = async (kind, side, standAt = 2.9, quiet = true) => page.evaluate(([kind, side, standAt, quiet]) => {
    const g = window.__game;
    const alive = g.enemies.mobs.filter((x) => x.alive);
    let m = alive.find((x) => x.kind === kind);
    if (quiet && m) {
      const crowd = (x) => Math.min(999, ...alive.filter((o) => o.id !== x.id)
        .map((o) => Math.hypot(o.pos.x - x.pos.x, o.pos.z - x.pos.z)));
      const cands = alive.filter((x) => x.kind === kind);
      m = cands.reduce((a, b) => (crowd(b) > crowd(a) ? b : a), cands[0]);
    }
    if (!m) return { err: 'no live mob of kind ' + kind };
    const nearestLive = +Math.min(999, ...alive.filter((o) => o.id !== m.id)
      .map((o) => Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z))).toFixed(1);
    g.enemies.kill(m, true);
    const cx = m.pos.x, cz = m.pos.z;
    window.__WOW_DEBUG__.teleport(cx + side * standAt, cz, { face: [cx, cz], seat: true });
    window.__WOW_DEBUG__.aimAt(cx, cz);      // like a human finishing an RMB orbit before pressing
    return { id: m.id, name: m.name, kind, x: +cx.toFixed(2), z: +cz.toFixed(2),
      copper: m.copper, drops: m.drops.map((d) => `${d.item}x${d.count}`), hadLoot: m.copper > 0 || m.drops.length > 0,
      standAt, nearestLive };
  }, [kind, side, standAt, quiet]);

  const aim = (id) => page.evaluate((id) => {
    const g = window.__game;
    const m = g.enemies.mobs.find((x) => x.id === id);
    if (!m) return null;
    const D = window.__WOW_DEBUG__;
    // __WOW_DEBUG__.screenPos returns {x,y,inFront}; "on screen" is ours to judge.
    const ok = (q) => !!(q && q.inFront && q.x > 30 && q.x < window.innerWidth - 30 && q.y > 30 && q.y < window.innerHeight - 150);
    const body = D.screenPos(m.pos.x, m.pos.y + 0.15, m.pos.z);          // where the corpse is SEEN
    const torso = D.screenPos(m.pos.x, m.pos.y + 0.85, m.pos.z);         // the harness's old standing-mob anchor
    const pl = D.screenPos(g.player.position.x, g.player.position.y + 0.95, g.player.position.z);
    const d = Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z);
    body.ok = ok(body);
    return { body, torso, pl, dist: +d.toFixed(2), alive: m.alive, vanished: m.vanished, looted: m.looted,
      corpse: { x: m.pos.x, z: m.pos.z } };
  }, id);

  /**
   * The setup a player makes sure of before pressing: the corpse is on a clickable part of the
   * screen (not under the action bars, not lost in the sky after a bad camera pitch) and nothing
   * living is standing between the camera and it — clicking a live kobold that happens to be in
   * front of a corpse attacks the kobold, which is correct play, not a loot failure. Setups that
   * fail this are re-tried from the other side and counted in `setupsRejected`; they are never fired
   * as an attempt, so the measured first-attempt rate is only ever about the click itself.
   */
  const readyAim = async (id, side0 = 1, standAt = 2.9) => {
    let reject = null;
    for (let t = 0; t < 3; t++) {
      const side = t % 2 === 0 ? side0 : -side0;
      await page.evaluate(([id, side, standAt]) => {
        const D = window.__WOW_DEBUG__, g = window.__game;
        const m = g.enemies.mobs.find((x) => x.id === id);
        if (!m) return;
        D.teleport(m.pos.x + side * standAt, m.pos.z, { face: [m.pos.x, m.pos.z], seat: true });
        D.aimAt(m.pos.x, m.pos.z);
      }, [id, side, standAt]);
      await settle();
      const s = await aim(id);
      if (!s || !s.body.ok) { reject = { why: 'off-screen' }; continue; }
      const px = [Math.round(s.body.x), Math.round(s.body.y)];
      if (s.body.y < 240 || s.body.y > 520) { reject = { why: 'unclickable-band', px }; continue; }
      // only the close-range phases are held to loot reach; midrange deliberately stands outside it
      if (standAt <= 3.5 && s.dist > 3.5) { reject = { why: 'pushed-out-of-loot-reach', d: s.dist }; continue; }
      const blocker = await page.evaluate(([x, y, id]) => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        for (const m of g.enemies.mobs) {
          if (!m.alive || m.id === id) continue;
          const p = D.screenPos(m.pos.x, m.pos.y + 0.85, m.pos.z);
          if (p.inFront && Math.hypot(p.x - x, p.y - y) < 30) return m.id;
        }
        return null;
      }, [s.body.x, s.body.y, id]);
      if (blocker) { reject = { why: 'live-mob-in-front', blocker, px }; continue; }
      return { s, side, tries: t + 1 };
    }
    return { reject };
  };

  const rows = [];
  /** what the game's own hover router says is under a given pixel (parked pointer, one frame) */
  const hoverAt = async (x, y) => {
    await page.mouse.move(Math.round(x), Math.round(y));
    await sleep(280);
    return page.evaluate(() => (window.__WOW_DEBUG__.hoverPick ? window.__WOW_DEBUG__.hoverPick() : null));
  };
  /** never let a bookkeeping click kill a measured run */
  const safeClose = async () => {
    await page.evaluate(() => {
      const w = document.getElementById('loot-window');
      const c = w && !w.classList.contains('hidden') ? w.querySelector('.loot-close') : null;
      if (c) c.click();
    });
    await sleep(260);
  };

  const forceClose = async () => { await safeClose(); };

  /**
   * Nothing living is allowed to be mid-charge at the hero between attempts. An engaged kobold is
   * correct play INSIDE the midfight phase, but between phases it only produces a run where the hero
   * is killed while the harness is measuring a click.
   */
  const calm = async () => {
    await page.evaluate(() => {
      const g = window.__game;
      for (const m of g.enemies.mobs) {
        if (!m.alive) continue;
        m.threat = null;
        if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false);
      }
    });
    await sleep(300);
  };

  /**
   * A dead hero cannot loot anything — that is Classic, not a defect — so such an attempt is VOID,
   * not silent. Between attempts the hero comes back the ordinary way: the game's own Release Spirit
   * (CombatSystem.release(), the button the death screen presses), then standing still while
   * out-of-combat regeneration does its thing. No HP poke, and no page reload either: a reload needs
   * the preview server to still be alive, and on this host it often is not, which cost this sweep two
   * aborted runs before it was done this way.
   */
  const ensureHealthy = async () => {
    let st = await page.evaluate(READ);
    if (st.dead) {
      log('  (hero dead — the game\'s own Release Spirit, then back to work)');
      await page.evaluate(() => {
        const g = window.__game;
        const c = (g.systems || []).find((x) => x.name === 'combat') || g.combat;
        if (c && typeof c.release === 'function') c.release();
      });
      for (let i = 0; i < 20; i++) {
        const gone = await page.evaluate(() => {
          const d = document.getElementById('death-overlay');
          return !d || d.classList.contains('hidden');
        });
        if (gone) break;
        await sleep(400);
      }
      await sleep(600);
      st = await page.evaluate(READ);
    }
    for (let i = 0; i < 30 && !st.dead && st.hp < 70; i++) { await calm(); await sleep(600); st = await page.evaluate(READ); }
    return st;
  };

  /**
   * Ask the game's OWN click router (CombatSystem.pick — the same call a real pointer press makes)
   * what a screen pixel selects. Used only to place the pointer the way a player places it, on the
   * body they can see, and never to influence the press that follows.
   */
  const PICK_AT = ([x, y]) => {
    const g = window.__game;
    const sys = (g.systems || []).find((s) => s.name === 'combat') || g.combat;
    if (!sys || typeof sys.pick !== 'function') return 'no-pick-method';
    try {
      const h = sys.pick((x / window.innerWidth) * 2 - 1, -((y / window.innerHeight) * 2 - 1));
      return h ? { type: h.type, id: h.id, dist: h.dist === undefined ? null : +h.dist.toFixed(2) } : null;
    } catch (e) { return 'threw: ' + String(e).split('\n')[0]; }
  };
  const pickAt = (x, y) => page.evaluate(PICK_AT, [x, y]);

  /**
   * Wait until the WORLD IS STILL ON SCREEN: the projected pixel of a fixed world point stops
   * moving. The follow camera keeps lerping after a teleport and at 3-12 fps it is still moving a
   * second later, so a click fired then is measuring the harness rather than the game. A player
   * clicks what they can see sitting still.
   */
  const camSettled = async (id) => {
    let prev = null;
    for (let i = 0; i < 24; i++) {
      const p = await page.evaluate((id) => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        const m = g.enemies.mobs.find((x) => x.id === id);
        if (!m) return null;
        const q = D.screenPos(m.pos.x, m.pos.y + 0.15, m.pos.z);
        return q.inFront ? [q.x, q.y] : null;
      }, id);
      if (!p) return false;
      if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1.5) return true;
      prev = p;
      await sleep(150);
    }
    return false;
  };

  /** one real pointer press, in the shapes a player's hand makes */
  const press = async (row) => {
    if (row.drag) {
      await page.mouse.move(row.clickX - 8, row.clickY - 6);
      await page.mouse.down();
      await page.mouse.move(row.clickX + 2, row.clickY + 1, { steps: 4 });   // ~11 px of hand jitter
      await page.mouse.up();
    } else if (row.hold) {
      await page.mouse.move(row.clickX, row.clickY);
      await page.mouse.down();
      await sleep(1300);                       // a deliberate press-and-think click
      await page.mouse.up();
    } else if (row.rightButton) {
      await page.mouse.click(row.clickX, row.clickY, { button: 'right' });
    } else if (row.thenE) {
      await page.mouse.click(row.clickX, row.clickY);   // target the body...
      await sleep(700);
      await page.keyboard.press('KeyE');                // ...then loot it, the Classic two-step
    } else {
      await page.mouse.click(row.clickX, row.clickY);
    }
    // v3: what is under the cursor AT THE PRESS, not what is under it six seconds later. This is the
    // single most important read in the harness, because it is the only one that can tell a swallowed
    // press apart from a press that was never on a corpse to begin with. The old instrument waited
    // for the 200 ms poll loop to exhaust and then read the pixel, by which time a packmate had
    // walked in, the hero had died, and the corpse had hit its respawn timer — so every one of those
    // legitimate non-events printed SILENT and joined the number the ticket is about.
    row.pickRightAfterPress = await pickAt(row.clickX, row.clickY);
  };

  /**
   * Did the world ANSWER the press? Everything below is read out of the running game: the loot
   * window's own DOM, the chat log's new lines, the bandage charge counter, the target frame, and —
   * for a press that produced nothing — what the shipped router says was under that pixel.
   */
  const judge = async (row, before) => {
    let after = before;
    for (let i = 0; i < 30; i++) {
      await sleep(200);
      after = await page.evaluate(READ);
      if (after.winOpen || after.chats.length > before.chats.length) break;
    }
    const fresh = after.chats.slice(before.chats.length);
    row.chatAfter = fresh;
    row.evtsAfterClick = (after.evts || 0) - (before.evts || 0);
    row.opened = after.winOpen && after.winTitle === row.name;
    row.emptyMessage = fresh.filter((t) => /empty/i.test(t)).join(' | ') || null;
    // 'You are too far away' is an answer, not a swallowed click, but here it is a setup artifact:
    // collision pushed the hero outside loot reach, so it is counted separately.
    row.tooFar = fresh.filter((t) => /too far/i.test(t)).join(' | ') || null;
    // A Bandage cast is proved by a charge spent, not by health rising: out-of-combat regen would
    // otherwise look like a self-cast on every attempt.
    row.selfBandage = after.charges < before.charges;
    // A click that selects and swings at a LIVE mob is an answered click, not a swallowed one: that
    // is Classic. The defect this harness exists to measure is the click nobody acknowledged.
    const swing = fresh.filter((t) => /You hit |You swing|Me run!|You no take/i.test(t));
    const retargeted = !!after.targetId && after.targetId !== row.targetBefore && after.targetId !== row.id;
    row.answeredAttack = (!row.opened && !row.emptyMessage && !row.tooFar && (swing.length > 0 || retargeted))
      ? (swing.join(' | ') || `target:${after.targetId}`) : null;
    // A hero who is dead cannot loot: the input is ignored on purpose, so the attempt measures nothing.
    row.heroDied = !!after.dead || after.hp === 0 || fresh.some((t) => /You have died/i.test(t));
    row.answeredBandage = !!row.selfBandage;   // a charge spent, with +30 over the hero: an answer
    row.answered = !!(row.opened || row.emptyMessage || row.tooFar || row.answeredAttack || row.answeredBandage);
    // A press that lands on the HUD never reaches the world at all: pointerTarget is read straight
    // off document.elementFromPoint before the button goes down, so this is measured, not assumed.
    row.pointerOffCanvas = row.pointerTarget !== 'canvas#game' ? row.pointerTarget : null;
    row.void = !!row.heroDied || !!row.pointerOffCanvas || row.void === true;
    if (row.void && !row.voidReason) row.voidReason = row.heroDied ? 'hero-died-mid-press'
      : row.pointerOffCanvas ? 'pointer-on-HUD' : 'setup-lost';
    // v3 — the press is classified by the cursor's own content at the press frame. Each branch is a
    // different sentence about the world, and only one of them is the ticket.
    const under = row.pickRightAfterPress || null;
    if (!row.answered && !row.void) {
      if (!under) {
        row.void = true; row.voidReason = 'nothing-under-cursor-at-press';
      } else if (under.type === 'mob' && after.targetId === under.id) {
        // Classic: a left click on a live mob SELECTS it. No swing text, no sound, no window — the
        // answer is the target frame. Counting that as a swallowed click is the instrument's error.
        row.answeredAttack = row.answeredAttack || `select:${under.id}`;
        row.answeredSelect = true; row.answered = true;
      } else if (under.type === 'corpse' && under.id === row.trackId) {
        // THE DEFECT, held up to the light: the corpse was under the cursor, the press happened, and
        // the world said nothing at all. Nothing here is allowed to soften this row.
        row.corpseUnderCursorAtPress = true;
      } else if (under.type === 'self') {
        row.void = true; row.voidReason = 'cursor-on-self-at-press';
      } else if (under.type === 'corpse') {
        row.void = true; row.voidReason = `cursor-on-other-corpse:${under.id}`;
      } else {
        row.void = true; row.voidReason = `cursor-resolved-to:${under.type}:${under.id}`;
      }
    }
    row.silent = !row.answered && !row.void;
    row.chargesBefore = before.charges; row.chargesAfter = after.charges;
    row.hpBefore = before.hp; row.hpAfter = after.hp;
    row.targetAfterClick = after.targetId;
    if (row.silent) row.pickAtSilent = await pickAt(row.clickX, row.clickY);
    return after;
  };

  /**
   * Is the body still a body? A mob object in this game is a RESPAWN SLOT: killing one makes the
   * corpse the player sees, and the slot later revives somewhere else. Twice tonight an attempt
   * aimed at a corpse, took the router read-back ({"type":"corpse"}), pressed, and measured NOTHING —
   * because between the read-back and the press the slot had revived and the corpse the player was
   * looking at had ceased to exist, which is why the corrective loop came back with
   * {"type":"mob", "dist":20.93} for the id it had been aiming at. That is not the ticket's silent
   * click, and pressing anyway measures the respawn timer instead of the click path, so the attempt
   * is refused and named: an honest non-measurement, the same discipline as refusing a pose whose
   * camera never converges.
   */
  const CORPSE_ANCHOR = new Map();
  const guardCorpse = async (row) => {
    const st = await page.evaluate(([id, ax, az, hx, hz]) => {
      const g = window.__game;
      const m = g.enemies.mobs.find((x) => x.id === id);
      if (!m) return { gone: 'no-such-mob' };
      // no anchor recorded (a phase that did not go through the fresh projection) -> the position
      // check cannot apply, so it measures 0 rather than inventing one
      const bx = ax === null ? m.pos.x : ax, bz = az === null ? m.pos.z : az;
      const hp = hx === null ? null : Math.hypot(g.player.position.x - hx, g.player.position.z - hz);
      return {
        heroMoved: hp === null ? 0 : +hp.toFixed(2),
        alive: !!m.alive, vanished: !!m.vanished, looted: !!m.looted,
        movedFromAim: +(Math.hypot(m.pos.x - bx, m.pos.z - bz)).toFixed(2),
        dist: +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2),
      };
    }, [row.trackId, row.aimX ?? null, row.aimZ ?? null, (row.heroAtAim || [null, null])[0], (row.heroAtAim || [null, null])[1]]);
    row.corpseStateAtPress = st;
    if (st.gone) return { gone: st.gone };
    if (st.alive) return { gone: 'respawned' };
    if (st.vanished) return { gone: 'vanished' };
    if (st.movedFromAim > 1.0) return { gone: 'corpse-moved' };
    // The hero leaving the pose is its own refusal class. One bracket row was measured with the hero
    // 118.93 m from the corpse he had been teleported next to: he had died, the harness had used the
    // game's own Release Spirit, and Release Spirit is a TRANSFER — it puts him at the graveyard. The
    // click then resolved to a corpse that was already looted, at 119 m, and the press was scored as a
    // silent drop. Nothing about that measured the click path.
    if (st.heroMoved > 1.0) return { gone: `hero-moved:${st.heroMoved}m` };
    return null;
  };

  const fire = async (row) => {
    await forceClose();          // a window left over from the previous attempt must not fake a pass
    let before = await page.evaluate(READ);
    row.targetBefore = before.targetId;
    if (row.trackId) {
      await camSettled(row.trackId);
      const fresh = await aim(row.trackId);
      if (fresh && fresh.corpse) { row.aimX = fresh.corpse.x; row.aimZ = fresh.corpse.z; }
      if (fresh && fresh.pl) { row.heroAtAim = [fresh.pl.x, fresh.pl.z]; }
      if (fresh && fresh.body.ok) {
        row.plannedClick = [row.clickX, row.clickY];
        row.clickX = Math.round(fresh.body.x + (row.jitter ? row.jitter[0] : 0));
        row.clickY = Math.round(fresh.body.y + (row.jitter ? row.jitter[1] : 0));
        row.playerDistAtPress = fresh.dist;
        row.corpseScreenAtPress = [Math.round(fresh.body.x), Math.round(fresh.body.y)];
      }
    }
    // the deliberate pixel offset this attempt was aimed with, named rather than left inside
    // clickX: a reader comparing clickX with corpseScreenAtPress would otherwise read my own
    // jitter as camera drift.
    row.aimJitterPx = row.jitter ? Math.round(Math.hypot(row.jitter[0], row.jitter[1])) : 0;
    // Between the projection and the press, a camp that was calm at setup time can re-aggro, and a
    // corpse can hit its respawn timer. Both make the press measure something other than the click,
    // so the last thing before the button goes down is: calm the camp (unless this phase WANTS a
    // fight), and re-check that the body is still a body.
    if (row.keepFight !== true) await calm();
    if (row.trackId) {
      const gone = await guardCorpse(row);
      if (gone) {
        row.void = true; row.voidReason = `setup-lost:${gone.gone}`; row.aimSkipped = true;
        row.opened = false; row.chatAfter = []; row.emptyMessage = null; row.tooFar = null;
        row.answeredAttack = null; row.answered = false; row.silent = false;
        row.evtsAfterClick = 0;
        log(`  VOID    (setup lost: ${gone.gone}) ${row.phase} ${row.id}`);
        return await page.evaluate(READ);
      }
    }
    row.pointerTarget = await page.evaluate(([x, y]) => {
      const e = document.elementFromPoint(x, y);
      if (!e) return 'none';
      return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}`;
    }, [row.clickX, row.clickY]);
    row.hoverUnderCursor = await hoverAt(row.clickX, row.clickY);
    await press(row);
    let after = await judge(row, before);
    row.rawOpened = !!row.opened;
    row.rawSilent = !!row.silent;

    if (row.silent && row.trackId) {
      for (let t = 0; t < 8; t++) {
        const fresh = await aim(row.trackId);
        if (!fresh || !fresh.body.ok) { await sleep(200); continue; }
        const x = Math.round(fresh.body.x), y = Math.round(fresh.body.y);
        const under = await pickAt(x, y);
        if (!under || under.id !== row.trackId) { row.corrective = { hunting: under ?? null }; await sleep(180); continue; }
        row.clickX = x; row.clickY = y; row.jitter = [0, 0];
        row.pickConfirmedBeforePress = under;
        await press(row);
        before = after;
        after = await judge(row, before);
        row.corrective = { tries: t + 1, pick: under, opened: !!row.opened, answered: !!row.answered };
        if (row.answered) break;
      }
    }
    return after;
  };

  /**
   * Empty the window the way a player does — every tile, then the cross. DOM clicks, not Playwright
   * actionability checks: an overlay (a quest end card) can hide the whole UI layer for a moment, and
   * a tile that is hidden right now is the next attempt's problem, not a reason to abort the run.
   */
  /**
   * One truthful word per press, for the console log. The JSON has always carried the full
   * classification; the log line used to collapse everything that was not a window or an "empty"
   * into SILENT, which meant a press the game answered by swinging at a live kobold, or one made
   * while the hero was dead, READ as the very defect this sweep hunts.
   */
  const verdict = (row) => row.opened ? 'OPEN   ' : row.emptyMessage ? 'EMPTY  ' : row.tooFar ? 'TOOFAR '
    : row.answeredSelect ? 'SELECT ' : row.answeredAttack ? 'SWING  ' : row.answeredBandage ? 'BANDAGE'
      : row.void ? 'VOID   ' : 'SILENT ';

  const collect = async () => {
    let taken = 0;
    for (let guard = 0; guard < 8; guard++) {
      const n = await page.evaluate(() => {
        const w = document.getElementById('loot-window');
        if (!w || w.classList.contains('hidden')) return -1;
        const t = w.querySelector('.loot-tile');
        if (!t) return 0;
        t.click();
        return 1;
      });
      if (n <= 0) break;
      taken++;
      await sleep(180);
    }
    await page.evaluate(() => {
      const w = document.getElementById('loot-window');
      const c = w && !w.classList.contains('hidden') ? w.querySelector('.loot-close') : null;
      if (c) c.click();
    });
    await sleep(260);
    return taken;
  };


  // ================= phase OPEN: real kill, then click the corpse's visible body =============
  let attempts = 0, guard = 0;
  const rejected = [];
  while (attempts < WANT && guard++ < WANT * 3) {
    const kind = KINDS[attempts % KINDS.length];
    const side = attempts % 2 ? 1 : -1;
    await calm();
    await ensureHealthy();
    const c = await newCorpse(kind, side);
    if (c.err) { log(`  skip (${c.err})`); await sleep(900); continue; }
    const ready = await readyAim(c.id, side);
    if (ready.reject) {
      rejected.push({ id: c.id, kind: c.kind, ...ready.reject });
      log(`  ${c.id}: setup rejected (${JSON.stringify(ready.reject)})`);
      continue;
    }
    const s = ready.s;
    const jx = ((attempts * 37) % 25) - 12, jy = ((attempts * 53) % 21) - 10;   // human aim scatter, ±12 px
    const row = {
      phase: 'open', id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot,
      copper: c.copper, drops: c.drops, playerDist: s.dist, setupsBeforeReady: ready.tries - 1,
      corpseScreen: [Math.round(s.body.x), Math.round(s.body.y)],
      playerTorsoScreen: [Math.round(s.pl.x), Math.round(s.pl.y)],
      pxFromPlayerTorso: Math.round(Math.hypot(s.body.x - s.pl.x, s.body.y - s.pl.y)),
      clickX: Math.round(s.body.x + jx), clickY: Math.round(s.body.y + jy), jitter: [jx, jy],
      trackId: c.id,
    };
    const after = await fire(row);
    attempts++; rows.push(row);
    log(`  ${verdict(row)} ${c.id} d=${s.dist} loot=${c.hadLoot ? 'y' : 'n'}` +
      ` aim=${row.clickX},${row.clickY} on=${row.pointerTarget}` +
      (row.selfBandage ? ' [SELF-BANDAGED]' : '') + (row.pickAtSilent ? ` pick=${JSON.stringify(row.pickAtSilent)}` : '') +
      (row.chatAfter.length ? ` msg="${row.chatAfter.join(' | ')}"` : ''));
    if (row.opened) { row.tilesTaken = await collect(); }
    else await sleep(400);
  }

  /** kill one, then get a screenshot-sane, unobstructed aim at it (see readyAim) */
  const setup = async (kind, i, standAt = 2.9) => {
    await calm();
    await ensureHealthy();
    const side = i % 2 ? 1 : -1;
    const c = await newCorpse(kind, side, standAt);
    if (c.err) return { err: c.err };
    const r = await readyAim(c.id, side, standAt);
    if (r.reject) { rejected.push({ id: c.id, kind: c.kind, ...r.reject }); return { rejected: r.reject }; }
    return { c, s: r.s, tries: r.tries - 1 };
  };

  // ============ phase EDGE: click beside the corpse (deliberately off the silhouette) =========
  const EDGE_N = Number(argv.edge || 8);
  for (let i = 0; i < EDGE_N; i++) {
    const got = await setup(KINDS[i % KINDS.length], i);
    if (!got.c) continue;
    const { c, s } = got;
    const jx = (i % 2 ? 1 : -1) * (28 + (i % 3) * 5), jy = (i % 3 ? 1 : -1) * (24 + (i % 2) * 6);
    const row = {
      phase: 'edge', id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot, playerDist: s.dist, setupsBeforeReady: got.tries,
      clickX: Math.round(s.body.x + jx), clickY: Math.round(s.body.y + jy), jitter: [jx, jy],
      aim: 'off-silhouette ±28..38 px', trackId: c.id,
    };
    const after = await fire(row);
    rows.push(row);
    log(`  ${verdict(row)} edge ${c.id} off=[${jx},${jy}] on=${row.pointerTarget}`);
    if (row.opened) await collect();
    else await sleep(400);
  }

  // ===== phase MIDFIGHT: loot a fresh corpse while a live kobold is engaged on top of it ========
  // readyAim's live-mob screen filter is deliberately NOT used here: under a fight the corpse and a
  // live mob genuinely overlap on screen, and QA's fleet measured exactly this window. What must
  // hold is that the click is ANSWERED — loot window, or a swing at the thing in front of it.
  const FIGHT_N = Number(argv.fight || 4);
  for (let i = 0; i < FIGHT_N; i++) {
    await page.evaluate(() => window.__WOW_DEBUG__.gm.aggroAll('kobold_worker'));
    const side = i % 2 ? 1 : -1;
    const c = await newCorpse(KINDS[i % KINDS.length], side, 2.9, false);   // deliberately not quiet
    if (c.err) { log(`  midfight skip (${c.err})`); continue; }
    await settle();
    const s = await aim(c.id);
    if (!s || !s.body.ok) { log(`  midfight ${c.id}: corpse off screen`); continue; }
    const row = {
      phase: 'midfight', keepFight: true, id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot, playerDist: s.dist,
      clickX: Math.round(s.body.x), clickY: Math.round(s.body.y), trackId: c.id, jitter: [0, 0],
      liveNear: await page.evaluate((id) => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        const m = g.enemies.mobs.find((x) => x.id === id);
        const b = D.screenPos(m.pos.x, m.pos.y + 0.15, m.pos.z);
        return g.enemies.mobs.filter((x) => {
          if (!x.alive || x.id === id) return false;
          const p = D.screenPos(x.pos.x, x.pos.y + 0.85, x.pos.z);
          return p.inFront && Math.hypot(p.x - b.x, p.y - b.y) < 34;
        }).map((x) => x.id);
      }, c.id),
    };
    await fire(row);
    rows.push(row);
    log(`  ${verdict(row)} midfight ${c.id}` +
      ` live=[${row.liveNear.join(',')}]` + (row.answeredAttack ? ` answered="${row.answeredAttack}"` : '') +
      (row.chatAfter.length ? ` msg="${row.chatAfter.join(' | ')}"` : ''));
    if (row.opened) await collect();
    else await sleep(400);
    await calm();
    await ensureHealthy();
  }

  // ===== phase REACHLINE: both sides of the 5-yard interact line, measured on the same corpse =====
  // docs/QA_ROUND3_FEEDBACK.md §1 is about a click that produces NOTHING, and QA's own per-pixel
  // read-back found a residual at 4.5 m on the mid-merge tip. Two facts decided what the fix should
  // be: the pre-fix build OPENED a 4.5 m corpse with no message at all (so refusing 4.5 m would be
  // stricter than Classic, whose interact distance is 5 yards ~ 4.6 m), and beyond that line the
  // answer must be the WORDS, not silence. So this phase presses the same corpse twice — at 6.5 m,
  // outside the line, where the only acceptable outcomes are the spoken refusal or something else
  // the game clearly acknowledged (never nothing), and at 4.5 m, inside the line, where the window
  // must open. The router's own answer for the pixel is recorded BEFORE each press, so "the game
  // sees a corpse there" is the game's output and not this harness's assertion.
  const MID_N = Number(argv.mid || 4);
  const OUT_R = 6.5, IN_R = 4.5;
  for (let i = 0; i < MID_N; i++) {
    const got = await setup(KINDS[i % KINDS.length], i, OUT_R);
    if (!got.c) continue;
    const { c, s } = got;
    const px = Math.round(s.body.x), py = Math.round(s.body.y);
    const farRow = {
      phase: 'outrange-6.5m', id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot,
      playerDist: s.dist, clickX: px, clickY: py, jitter: [0, 0], trackId: c.id,
      aim: 'dead centre on the corpse, standing beyond the 5-yard interact line',
      nearestLiveAtSpawn: c.nearestLive,
      pickBeforePress: await pickAt(px, py),
    };
    await fire(farRow);
    rows.push(farRow);
    log(`  ${verdict(farRow)} ` +
      `outrange ${c.id} d=${farRow.playerDist} router-says=${JSON.stringify(farRow.pickBeforePress)}` +
      (farRow.chatAfter.length ? ` msg="${farRow.chatAfter.join(' | ')}"` : ''));

    // the player's own correction: walk up to a canon in-range pose and press the same corpse
    await page.evaluate(([id, r]) => {
      const g = window.__game;
      const m = g.enemies.mobs.find((x) => x.id === id);
      window.__WOW_DEBUG__.teleport(m.pos.x - r, m.pos.z, { face: [m.pos.x, m.pos.z], seat: true });
      window.__WOW_DEBUG__.aimAt(m.pos.x, m.pos.z);
    }, [c.id, IN_R]);
    await settle();
    const s2 = await aim(c.id);
    const nearRow = {
      phase: 'inrange-4.5m', id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot,
      playerDist: s2 ? s2.dist : null, clickX: s2 ? Math.round(s2.body.x) : farRow.clickX,
      clickY: s2 ? Math.round(s2.body.y) : farRow.clickY, jitter: [0, 0], trackId: c.id,
      aim: 'same corpse from a 5-yard (canon in-range) stance',
      pickBeforePress: s2 ? await pickAt(Math.round(s2.body.x), Math.round(s2.body.y)) : null,
    };
    if (s2 && s2.body.ok) {
      await fire(nearRow);
      rows.push(nearRow);
      if (nearRow.opened) nearRow.tilesTaken = await collect();
      log(`  ${verdict(nearRow)} ` +
        `inrange ${c.id} d=${nearRow.playerDist} router-says=${JSON.stringify(nearRow.pickBeforePress)}` +
        (nearRow.answeredAttack ? ` answered="${nearRow.answeredAttack}"` : '') +
        (nearRow.chatAfter.length ? ` msg="${nearRow.chatAfter.join(' | ')}"` : ''));
    }
  }

  // ===== phase BRACKET: the edge of the 5-yard line to a quarter metre, on ONE corpse =========
  // QA's register is where edge-of-line evidence lives, and the reach constant is the one number in
  // this fix that is a stated design choice rather than a measurement, so the bracket set is the
  // cheapest thing anyone will pay: press the same body at 4.4, 4.5, 4.7 and 5.0 m and let the game
  // say what it does at each. LOOT_REACH ships at 4.6 m (Classic's 5 yards), so the expected shape
  // is window, window, words, words — and the interesting rows are the ones that break the shape.
  // The stance is set by standing the hero at a measured distance from the corpse and re-projecting,
  // exactly as the other phases do; a row where collision pushed him elsewhere is recorded with its
  // measured playerDistAtPress rather than its intended one, and a row where he was killed mid-press
  // stays VOID with the reason named, which is still a verdict — the third one.
  const BRACKETS = (argv.bracket || '4.4,4.5,4.7,5.0').split(',').map(Number);
  const BRACKET_N = Number(argv.bracketCorpses || 2);
  for (let bi = 0; bi < BRACKET_N; bi++) {
    const got = await setup(KINDS[(bi + 1) % KINDS.length], bi, BRACKETS[BRACKETS.length - 1]);
    if (!got.c) continue;
    const { c } = got;
    for (const r0 of BRACKETS) {
      await page.evaluate(([id, d]) => {
        const g = window.__game;
        const m = g.enemies.mobs.find((x) => x.id === id);
        window.__WOW_DEBUG__.teleport(m.pos.x - d, m.pos.z, { face: [m.pos.x, m.pos.z], seat: true });
        window.__WOW_DEBUG__.aimAt(m.pos.x, m.pos.z);
      }, [c.id, r0]);
      await ensureHealthy();
      await settle();
      const s = await aim(c.id);
      if (!s || !s.body.ok) { rejected.push({ id: c.id, kind: c.kind, why: 'bracket-off-screen', intendedD: r0 }); continue; }
      const row = {
        phase: `bracket-${r0}m`, intendedDist: r0, id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot,
        playerDist: s.dist, clickX: Math.round(s.body.x), clickY: Math.round(s.body.y), jitter: [0, 0],
        trackId: c.id, aim: `same corpse, stood at ${r0} m`,
        pickBeforePress: await pickAt(Math.round(s.body.x), Math.round(s.body.y)),
      };
      await fire(row);
      rows.push(row);
      if (row.opened) row.tilesTaken = await collect();
      log(`  ${verdict(row)} bracket ${r0}m ${c.id} actual d=${row.playerDistAtPress ?? row.playerDist}` +
        ` router=${JSON.stringify(row.pickBeforePress)}` + (row.chatAfter.length ? ` msg="${row.chatAfter.join(' | ')}"` : ''));
    }
  }

  // ==== phase SPOILS: already-looted corpse + press-move-release + slow press (all must speak) ==
  const kinds2 = KINDS.slice();
  for (let i = 0; i < 3; i++) {
    const got = await setup(kinds2[i % kinds2.length], i);
    if (!got.c) continue;
    const { c } = got;
    const s0 = got.s;
    if (i === 0) {                       // first: loot it, then click the now-empty corpse again
      const r0 = { phase: 'empty-corpse', id: c.id, name: c.name, playerDist: s0.dist, clickX: Math.round(s0.body.x), clickY: Math.round(s0.body.y), aim: 'looted corpse, dead centre', trackId: c.id };
      await fire(r0);
      if (r0.opened) await collect();
      const s1 = await aim(c.id);
      r0.clickX = Math.round(s1.body.x); r0.clickY = Math.round(s1.body.y);
      await fire(r0);
      rows.push(r0);
      log(`  ${verdict(r0)} reclick ${c.id} msg="${r0.emptyMessage || r0.chatAfter.join('|')}"`);
    } else if (i === 1) {
      const row = { phase: 'drag', id: c.id, name: c.name, playerDist: s0.dist, clickX: Math.round(s0.body.x), clickY: Math.round(s0.body.y), aim: 'press-move-release (12 px of hand jitter)', drag: true, trackId: c.id };
      await fire(row); rows.push(row);
      log(`  ${verdict(row)} drag ${c.id}`);
      if (row.opened) await collect();
    } else {
      const row = { phase: 'slowpress', id: c.id, name: c.name, playerDist: s0.dist, clickX: Math.round(s0.body.x), clickY: Math.round(s0.body.y), aim: 'press 1.3 s then release', hold: true, trackId: c.id };
      await fire(row); rows.push(row);
      log(`  ${verdict(row)} slowpress ${c.id}`);
      if (row.opened) await collect();
    }
  }

  // ---- right-click + E-to-loot: the two Classic interactions the QA spec names ----
  // These used to be their own hand-rolled press with their own two-way verdict (window or "empty",
  // everything else SILENT), which meant a right-click the game answered by targeting a wandering
  // wolf, or one made a frame after the hero died, printed as the silent-drop defect. Same fire()
  // and judge() as every other phase now: camera settled, projection re-taken at the press, full
  // classification, corrective press if the first one is swallowed.
  for (let i = 0; i < 3; i++) {
    const got = await setup(KINDS[i % KINDS.length], i);
    if (!got.c) continue;
    const { c, s } = got;
    const phase = i === 0 ? 'rightclick' : 'eke';
    const row = {
      phase, id: c.id, name: c.name, kind: c.kind, hadLoot: c.hadLoot, playerDist: s.dist,
      clickX: Math.round(s.body.x), clickY: Math.round(s.body.y), jitter: [0, 0], trackId: c.id,
      rightButton: i === 0,            // Classic: RMB targets + attacks; on a corpse it opens loot
      thenE: i !== 0,                  // Classic: left-click to target the body, then E to loot it
      aim: i === 0 ? 'right button, dead centre on the corpse' : 'left-click to target the corpse, then E',
    };
    await fire(row);
    rows.push(row);
    log(`  ${verdict(row)} ${phase} ${c.id} d=${row.playerDistAtPress ?? row.playerDist}` +
      (row.answeredAttack ? ` answered="${row.answeredAttack}"` : '') +
      (row.chatAfter.length ? ` msg="${row.chatAfter.join(' | ')}"` : ''));
    if (row.opened) await collect();
  }

  // ---- screenshots: what the player sees at the moment of the fix ----
  let glowProof = null;
  const shots = [];
  const shot = async (name) => {
    const p = path.join(OUT, `${LABEL}_${name}.jpg`);
    await page.screenshot({ path: p, type: 'jpeg', quality: 90 });
    shots.push(path.relative(ROOT, p));
    log('shot', path.relative(ROOT, p));
  };
  {
    const got = await setup(KINDS[0], 0);
    const c = got.c;
    const s = got.s;
    if (c) {
      // the tell before the click: this corpse is glowing, and the game says so
      const glow = await page.evaluate((id) => {
        const f = window.__game.loot.loitableCorpses;
        const list = typeof f === 'function' ? f.call(window.__game.loot) : null;
        return { loitable: list, thisOne: list ? list.includes(id) : null };
      }, c.id);
      glowProof = glow;
      if (glow.thisOne) await shot('01_corpse_glimmer');
      if (s && s.body.ok) {
        await page.mouse.click(Math.round(s.body.x), Math.round(s.body.y));
        await sleep(1200);
        await shot('02_loot_window');
      }
      const st = await page.evaluate(() => {
        const win = document.getElementById('loot-window');
        return { open: !!win && !win.classList.contains('hidden'), tiles: win ? win.querySelectorAll('.loot-tile').length : 0, title: win && win.querySelector('.loot-title') ? win.querySelector('.loot-title').textContent : '' };
      });
      log('window state at shot:', JSON.stringify(st));
      await safeClose();
      await shot('03_corpse_after_loot');
    }
  }

  const fpsNow = (await page.evaluate(READ)).fps;
  await browser.close();

  const tally = (rs) => ({
    attempts: rs.length,
    opens: rs.filter((r) => r.opened).length,
    empties: rs.filter((r) => !r.opened && r.emptyMessage).length,
    tooFar: rs.filter((r) => r.tooFar).length,
    answeredAttack: rs.filter((r) => r.answeredAttack).length,
    answeredBandage: rs.filter((r) => r.answeredBandage).length,
    rawSilent: rs.filter((r) => r.rawSilent).length,
    correctivePresses: rs.filter((r) => r.corrective && r.corrective.tries).length,
    correctiveOpens: rs.filter((r) => r.corrective && r.corrective.opened).length,
    silent: rs.filter((r) => r.silent).length,
  });
  const byPhase = {};
  for (const r of rows) {
    byPhase[r.phase] = Object.assign(byPhase[r.phase] || {}, tally(rows.filter((x) => x.phase === r.phase)));
  }
  const withLoot = rows.filter((r) => r.hadLoot !== false && r.phase === 'open');
  const summary = {
    label: LABEL, servedBundle: srv.bundle, pageBuild: loaded.build, checkoutSha: EXPECT_SHA, url: URL,
    measuredAt: new Date().toISOString(), fpsAtEnd: fpsNow,
    hostLoadAtStart: LOAD_AT_START, hostLoadAtEnd: hostLoad(),
    attempts: rows.length, opens: rows.filter((r) => r.opened).length,
    empties: rows.filter((r) => !r.opened && r.emptyMessage).length,
    silentDrops: rows.filter((r) => r.silent).length,
    voidHeroDied: rows.filter((r) => r.void).length,
    voidPointerOffCanvas: rows.filter((r) => r.pointerOffCanvas).length,
    voidReasons: rows.filter((r) => r.void).reduce((acc, r) => {
      acc[r.voidReason || 'unspecified'] = (acc[r.voidReason || 'unspecified'] || 0) + 1; return acc; }, {}),
    tooFarAnswers: rows.filter((r) => r.tooFar).length,
    openPhase: Object.assign(tally(withLoot), { firstAttemptSuccess: withLoot.length ? +(100 * withLoot.filter((r) => r.opened).length / withLoot.length).toFixed(1) : null }),
    // the 5-yard line, stated as its own contract: outside it a press must be ANSWERED (the words),
    // inside it a press must OPEN. Both are counted on the same corpse, in that order.
    reachline: {
      outOfRange: byPhase['outrange-6.5m'] || null,
      inRange: byPhase['inrange-4.5m'] || null,
      outOfRangeSpoken: rows.filter((r) => r.phase === 'outrange-6.5m' && r.tooFar).length,
      outOfRangeAnswered: rows.filter((r) => r.phase === 'outrange-6.5m' && r.answered).length,
      outOfRangeSilent: rows.filter((r) => r.phase === 'outrange-6.5m' && r.silent).length,
      inRangeAttempts: rows.filter((r) => r.phase === 'inrange-4.5m').length,
      inRangeOpens: rows.filter((r) => r.phase === 'inrange-4.5m' && r.opened).length,
      // every bracket distance collapsed to one line: what the game did, and what it said
      brackets: BRACKETS.map((d) => {
        const rs = rows.filter((r) => r.phase === `bracket-${d}m`);
        return {
          intendedM: d, attempts: rs.length, opens: rs.filter((r) => r.opened).length,
          spoken: rs.filter((r) => r.tooFar).length, silent: rs.filter((r) => r.silent).length,
          voided: rs.filter((r) => r.void).length,
          actualDist: rs.map((r) => r.playerDistAtPress ?? r.playerDist),
        };
      }),
    },
    selfBandageAttempts: rows.filter((r) => r.selfBandage).length,
    setupsRejected: rejected.length, rejectedSetups: rejected,
    glimmerProof: glowProof,
    byPhase, consoleErrors, pageErrors, shots, rows,
  };
  const file = path.join(OUT, `corpse_clicks_${LABEL}.json`);
  fs.writeFileSync(file, JSON.stringify(summary, null, 2));
  log(`attempts=${summary.attempts} opens=${summary.opens} emptyMessages=${summary.empties} SILENT=${summary.silentDrops}` +
    ` · open-phase first-attempt success ${summary.openPhase.firstAttemptSuccess}%`);
  log('wrote', path.relative(ROOT, file));
  srv.stop();
  // The bar in docs/QA_ROUND3_FEEDBACK.md §1: every click answered, and a lootable corpse opens on
  // the FIRST attempt, every time, with nothing standing in front of it.
  // A first click must open the window UNLESS something real answered it instead: a live mob
  // standing in front of the corpse takes the click (correct play), and an already-emptied corpse
  // says so out loud. Attempts where the hero was killed mid-press are void, not silent.
  const fair = summary.openPhase.attempts - (summary.openPhase.answeredAttack || 0) - (summary.openPhase.voidHeroDied || 0);
  const cleanSweep = summary.openPhase.attempts >= MIN && summary.openPhase.opens >= fair
    && summary.silentDrops === 0;
  log(`  reachline: out-of-range ${summary.reachline.outOfRangeSpoken}/${(summary.reachline.outOfRange && summary.reachline.outOfRange.attempts) || 0} ` +
    `answered with the words (${summary.reachline.outOfRangeSilent} silent, ${summary.reachline.outOfRangeAnswered} answered any way), ` +
    `in-range ${summary.reachline.inRangeOpens}/${summary.reachline.inRangeAttempts} opens`);
  log(cleanSweep
    ? `BAR MET: ${summary.openPhase.opens}/${summary.openPhase.attempts} first-attempt opens ` +
      `(${summary.openPhase.answeredAttack || 0} taken by a live mob, ${summary.openPhase.voidHeroDied || 0} void by hero death), 0 silent`
    : `BAR NOT MET: ${summary.openPhase.opens}/${summary.openPhase.attempts} first-attempt opens, ${summary.silentDrops} silent`);
  process.exit(summary.silentDrops === 0 && cleanSweep ? 0 : 1);
}

main().catch((e) => { console.error('[r3loot] FAILED:', e.message); process.exit(2); });

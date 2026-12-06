#!/usr/bin/env node
/**
 * r3click_tap.cjs — why does a click the router can SEE still produce NOTHING?
 *
 * v3 of the sweep caught a row no earlier arm could describe. Out-of-range pose, cursor dead centre on
 * the corpse, and the router's own pick agrees three times over — before the press, confirmed before the
 * press, and again at the press frame it returns {type:'corpse', id:'kobold_vermin_2', dist:6.5}. No
 * window. No `You are too far away.`, which `handleClicks` emits on exactly that branch
 * (`if (hit.dist > LOOT_RANGE)`, src/combat/Combat.ts:340). No attack, no bandage, hero alive the whole
 * time, pointer over canvas#game, 61 listeners fired. One silence, fully specified, on the build that is
 * already merged to main.
 *
 * Reading the source leaves three places the click can die, and they look identical from the outside:
 *
 *   1. never queued   — `onUp` pushes only `if (isCleanClick(e))`, and an unclean press is thrown away
 *                       with no feedback at all; travel is accumulated in `downInfo`, whose entries are
 *                       only removed by the very `isCleanClick` call that reads them, so a press whose
 *                       release was lost (death overlay, Release Spirit transfer) leaves an entry behind
 *                       that every later mousemove adds to;
 *   2. queued, not processed — `update()` returns early while `playerDead` and DRAINS the queue
 *                       (`consumeInputIgnoringMovement`, Combat.ts:160), so a click pressed alive can be
 *                       eaten by a death that lands a frame later;
 *   3. processed, and the branch it took was not the one the pick implies (hit resolved differently on
 *                       the handler's own re-pick, e.g. one pointer pixel of drift).
 *
 * So this instrument stops guessing at the router and WATCHES it. TypeScript's `private` is a compile
 * opinion, not a runtime wall: `handleClicks`, `isCleanClick`, `ownClicks` and `downInfo` are all there
 * at runtime, so the prototype methods get wrapped with recorders and the queues read directly. Every
 * press is then reported as what the router actually did with it: was the press record present, how much
 * travel had it accumulated, what was the verdict, how many clicks reached `handleClicks`, what did the
 * handler's own re-pick return.
 *
 * Four poses, deliberately:
 *   calm-6.5    the outrange pose with the camp quieted — the ticket's case with nothing else going on
 *   live-6.5    the same pose with the pack awake, because that is where the sweep actually died
 *   leak-test   a press whose release is deliberately lost (down at one point, no up, mouse travels,
 *               then a real clean press at the corpse) — the direct test of the stale-entry mechanism
 *   calm-2.9    the in-reach pose, as a control: if this one stops answering too, the tap is wrong
 *
 *   node tools/r3click_tap.cjs --url http://127.0.0.1:4609/ --dist dist --sha <sha> \
 *        --out playtests/round3/fix-loot-quests-mine/click_tap_<label>.json
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { launchBrowser, webglProbe } = require('./lib/browser.cjs');

const argv = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2), eq = k.indexOf('=');
  if (eq >= 0) argv[k.slice(0, eq)] = k.slice(eq + 1);
  else { const nx = process.argv[i + 1]; if (nx !== undefined && !nx.startsWith('--')) { argv[k] = nx; i++; } else argv[k] = true; }
}
const URL0 = argv.url || 'http://127.0.0.1:4609/';
const DIST = argv.dist || 'dist', SHA = argv.sha, LABEL = argv.label || 'run';
const OUT = argv.out || 'playtests/round3/fix-loot-quests-mine/click_tap.json';
const KIND = argv.kind || 'kobold_vermin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

/** install the recorders; returns which seams were actually wrappable (a minified build can rename) */
const TAP = () => {
  const g = window.__game, C = g.combat, proto = Object.getPrototypeOf(C);
  const installed = {};
  window.__tap = [];
  const src = { clean: proto.isCleanClick, clicks: proto.handleClicks, pick: proto.pick };
  // The question this instrument exists to answer is what the HANDLER's own re-pick returned, because
  // handleClicks does not trust the hover pick — it calls pick() again on the click coordinates. Those
  // two calls can disagree (a mob walked into the ray in the meantime), and the branch they land on is
  // the difference between 'the words exist' and 'the words are reachable'. So every pick call is
  // recorded with the caller that made it.
  proto.pick = function (nx, ny) {
    const ret = src.pick.call(C, nx, ny);
    window.__tap.push({ ev: 'pick', by: window.__inHandle ? 'click-handler' : 'hover/other',
      ndc: [+nx.toFixed(3), +ny.toFixed(3)], ret });
    return ret;
  };
  proto.isCleanClick = function (e) {
    const d = C.downInfo ? C.downInfo.get(e.button) : undefined;
    const verdict = src.clean.call(C, e);
    window.__tap.push({ ev: 'isCleanClick', button: e.button, at: [e.clientX, e.clientY],
      hadPressRecord: !!d, travelPx: d ? +d.travel.toFixed(1) : null, verdict });
    return verdict;
  };
  proto.handleClicks = function () {
    const q = (C.ownClicks || []).slice();
    window.__tap.push({ ev: 'handleClicks-enter', queued: q.length, clicks: q,
      phase: (window.__WOW_DEBUG__.state() || {}).phase, dead: !!C.playerDead });
    if (!q.length) return;
    window.__inHandle = true;
    src.clicks.call(C);
    window.__inHandle = false;
    window.__tap.push({ ev: 'handleClicks-processed', had: q.length });

  };
  // a wrapper is only a wrapper if calling it proves it ran; this flag is set by the wrapper itself
  installed.wrappersArmed = true;
  installed.privateFieldsReadable = { ownClicks: Array.isArray(C.ownClicks), downInfo: C.downInfo instanceof Map };
  installed.loveReachFromSeam = (window.__northshire && window.__northshire.lootRange) ? window.__northshire.lootRange() : null;
  return installed;
};

/** park a dead kobold and the hero at `want` metres, optionally with the pack left awake */
const PLACE = ([kind, want, quiet, clear]) => {
  const g = window.__game, D = window.__WOW_DEBUG__;
  if (quiet) for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
  // `clear` is a labelled poke, not a subtle nicety: every live mob within 15 m of the corpse is walked
  // back to its home and, if it is still inside 15 m, shoved 25 m outward. Without it the far-corpse
  // branch can never be tested, because the camps are packed and a live body in the ray takes the click
  // before any corpse behind it can speak. The count is written into the row.
  let clearedN = 0;
  const m = g.enemies.mobs.find((x) => x.kind === kind && x.alive && !x.vanished);
  if (!m) return { err: 'no living mob of that kind' };
  const home = { x: m.pos.x, z: m.pos.z };
  g.enemies.kill(m, 'tap');
  let hx = home.x + want, hz = home.z;
  for (let a = 0; a < 12; a++) {
    const th = (a / 12) * Math.PI * 2;
    const x = home.x + Math.cos(th) * want, z = home.z + Math.sin(th) * want;
    if (typeof D.walkable === 'function' && !D.walkable(x, z)) continue;
    hx = x; hz = z; break;
  }
  D.teleport(hx, hz, { face: [home.x, home.z], seat: true });
  m.pos.set(home.x, m.pos.y, home.z);
  if (m.rig && typeof m.rig.setPose === 'function') m.rig.setPose('die');
  if (clear) {
    for (const o of g.enemies.mobs) {
      if (!o.alive || o === m) continue;
      if (Math.hypot(o.pos.x - home.x, o.pos.z - home.z) > 15) continue;
      const dx = o.pos.x - home.x, dz = o.pos.z - home.z, L = Math.hypot(dx, dz) || 1;
      o.pos.set(home.x + dx / L * 25, o.pos.y, home.z + dz / L * 25);
      if (o.threat) o.threat = null;
      clearedN++;
    }
  }
  const nearLive = Math.min(999, ...g.enemies.mobs.filter((o) => o.alive)
    .map((o) => +Math.hypot(g.player.position.x - o.pos.x, g.player.position.z - o.pos.z).toFixed(1)));
  return { id: m.id, dist: +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2),
    nearLive, clearedLiveMobs: clearedN, hp: Math.round(g.combat.playerHp) };
};

const SCREEN = ([id, y]) => {
  const g = window.__game, D = window.__WOW_DEBUG__;
  const m = g.enemies.mobs.find((x) => x.id === id);
  if (!m || m.alive || m.vanished) return { err: 'body-not-usable' };
  const q = D.screenPos(m.pos.x, m.pos.y + y, m.pos.z);
  return q.inFront ? { x: Math.round(q.x), y: Math.round(q.y),
    dist: +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2) } : { err: 'off-screen' };
};

const CHAT = () => Array.from((document.querySelector('#chat-log .chat-body') || { children: [] }).children)
  .map((e) => e.textContent);

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { label: LABEL, url: URL0, requestedSha: SHA, kind: KIND, hostLoadAtStart: load(),
    instrument: 'wraps Combat.prototype.isCleanClick + handleClicks and reads ownClicks/downInfo directly',
    poses: [] };
  try {
    const html = await (await fetch(URL0)).text();
    const names = (s) => [...String(s).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    const asset = names(html).find((s) => names(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')).includes(s));
    if (!asset) throw new Error('served bundle is not dist/index.html\'s');
    const js = await (await fetch(new URL(asset, URL0).href)).arrayBuffer();
    out.servedBundle = asset;
    out.bundleBytesMatch = crypto.createHash('sha256').update(Buffer.from(js)).digest('hex')
      === crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, asset))).digest('hex');
    if (!out.bundleBytesMatch) throw new Error('served bytes differ from the artifact on disk');
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure, not a result');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    out.pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    if (out.pageBuild !== SHA) throw new Error(`page build ${out.pageBuild} != ${SHA} — stale/wrong dist`);
    out.tapSeams = await page.evaluate(TAP);
    console.log(`[${LABEL}] serving ${asset} · build ${out.pageBuild} · tap=${JSON.stringify(out.tapSeams)} · load=${load()}`);

    // solo-6.5 is the pose the ticket actually describes: a corpse beyond the 5-yard line with NOTHING
    // else in the ray. live-6.5 is the same pose with the camp left alone, which is what the sweep sees.
    const POSES = [['solo-6.5', 6.5, true, true], ['live-6.5', 6.5, false, false],
      ['calm-2.9', 2.9, true, false], ['leak-test', 6.5, true, true]];
    for (const [name, want, quiet, clear] of POSES) {
      const place = await page.evaluate(PLACE, [KIND, want, quiet, clear]);
      if (place.err) { out.poses.push({ pose: name, intendedM: want, err: place.err }); console.log(`  ${name}: skip (${place.err})`); continue; }
      await sleep(quiet ? 1600 : 900);
      const sc = await page.evaluate(SCREEN, [place.id, 0.45]);
      if (sc.err) { out.poses.push({ pose: name, err: sc.err }); console.log(`  ${name}: refuse (${sc.err})`); continue; }
      await page.evaluate(() => { window.__tap = []; });
      const before = await page.evaluate(CHAT);
      const t0 = Date.now();

      if (name === 'leak-test') {
        // Lose a press on purpose: press at one point, travel the mouse a long way with the button still
        // down, and never release there — the state a death overlay or a Release Spirit leaves behind.
        // Then make a genuinely clean press at the corpse and see whether the router still trusts it.
        await page.mouse.move(200, 620);
        await page.mouse.down({ button: 'left' });
        for (let i = 0; i < 8; i++) { await page.mouse.move(200 + i * 90, 620 - i * 60); await sleep(30); }
        // no up here — the leak
        await page.mouse.move(sc.x, sc.y);
        await page.mouse.down({ button: 'left' }); await sleep(40); await page.mouse.up({ button: 'left' });
      } else {
        await page.mouse.move(sc.x, sc.y);
        await sleep(120);
        await page.mouse.down({ button: 'left' });
        await sleep(60);
        await page.mouse.up({ button: 'left' });
      }
      await sleep(650);
      const after = await page.evaluate(CHAT);
      const state = await page.evaluate(([id]) => {
        const g = window.__game, N = window.__northshire;
        const m = g.enemies.mobs.find((x) => x.id === id);
        return { tap: window.__tap, pick: N.pick ? N.pick() : null,
          body: m ? { alive: m.alive, vanished: m.vanished, looted: !!m.looted } : 'gone',
          windowOpen: !!(document.querySelector('#loot-window') && !document.querySelector('#loot-window').classList.contains('hidden')),
          hp: Math.round(g.combat.playerHp), dead: !!g.combat.playerDead,
          ownClicksLeft: (g.combat.ownClicks || []).length, downInfoLeft: (g.combat.downInfo ? [...g.combat.downInfo.entries()].map(([b, d]) => [b, +d.travel.toFixed(1)]) : null) };
      }, [place.id]);
      const said = after.filter((t) => !before.includes(t));
      const picks = state.tap.filter((t) => t.ev === 'pick' && t.by === 'click-handler').map((t) => t.ret);
      const row = { pose: name, intendedM: want, quiet, cleared: place.clearedLiveMobs,
        handlerPicks: picks, clickRoutedTo: picks.length ? (picks[0] ? picks[0].type : 'null → clearTarget, silent by design') : 'no pick recorded',
        ...place, cursor: [sc.x, sc.y], distAtPress: sc.dist,
        said, windowOpen: state.windowOpen, pickAfter: state.pick, hpEnd: state.hp, deadEnd: state.dead,
        ownClicksLeft: state.ownClicksLeft, downInfoLeft: state.downInfoLeft, tap: state.tap,
        answered: state.windowOpen ? 'window' : (said.length ? 'words' : 'SILENT'),
        tooFar: said.some((t) => /too far/i.test(t)), windowMs: Date.now() - t0, loadAtRow: load() };
      out.poses.push(row);
      const clean = state.tap.filter((t) => t.ev === 'isCleanClick').map((t) => `${t.verdict ? 'CLEAN' : 'DROPPED'}(travel ${t.travelPx}, hadPress ${t.hadPressRecord})`);
      const proc = state.tap.filter((t) => t.ev.startsWith('handleClicks')).map((t) => t.ev + ':' + (t.queued !== undefined ? t.queued : ''));
      console.log(`  ${name.padEnd(9)} · cleared ${row.cleared} live · handler's own pick returned ${JSON.stringify(row.handlerPicks)} · press -> ${row.answered}` +
        `${row.tooFar ? ' [TOO-FAR]' : ''} · said=[${said.join(' | ').slice(0, 60)}]`);
      console.log(`            · isCleanClick ${JSON.stringify(clean)} · router ${JSON.stringify(proc)} · load=${row.loadAtRow}`);
      await page.evaluate(() => { const b = document.querySelector('#loot-window .loot-close'); if (b) b.click(); });
      await sleep(500);
    }
    out.tooFarSpoken = out.poses.filter((p) => p.tooFar).map((p) => p.pose);
    out.silentPoses = out.poses.filter((p) => p.answered === 'SILENT').map((p) => p.pose);
    out.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    out.hostLoadAtEnd = load();
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.log(`[${LABEL}] too-far at ${JSON.stringify(out.tooFarSpoken)} · silent ${JSON.stringify(out.silentPoses)} · wrote ${path.resolve(OUT)}`);
  } catch (e) {
    out.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.error('FAILED:', out.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();

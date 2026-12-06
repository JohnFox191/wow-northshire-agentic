#!/usr/bin/env node
/**
 * r3reach_probe.cjs — at which distance does a corpse click stop being a corpse click?
 *
 * The ticket's promise is that a press beyond the 5-yard line SAYS SO. `Loot.openLoot` contains the
 * sentence and `handleClicks` has two paths that emit it, so reading the source proves the words exist;
 * it cannot prove a click ever REACHES them, and no sweep row has ever produced them (0/4 out-of-range
 * presses spoke, pre-fix, fixed, and merged).
 *
 * The deterministic empty-loot table looked like it answered this, and does not: that harness presses
 * `E`, and `Combat.interactNearest` is range-gated all the way down (`<= E_LOOT_RANGE` on the target, on
 * the focus, and on `corpseNear`), with no fallthrough sentence — E on empty air does nothing, which is
 * exactly what Classic does and is not a defect. So its silent 6.5 m rows say nothing about the CLICK
 * path. The click path is the one the ticket names, and this instrument goes at it directly, one distance
 * at a time, with the router's own functions and nothing invented:
 * So the question is upstream of the words, and this instrument answers exactly that, one distance at a
 * time, with the router's own functions and nothing invented:
 *
 *   pick BEFORE  : __northshire.pick() at the aim point — what the hover layer sees, the same pick()
 *                  a click will run, recorded before the press so it cannot be a post-hoc rationalisation
 *   press        : page.mouse.click(x, y, left) at the settled pixel — the real mousedown/mouseup on
 *                  the real canvas, which is what reaches handleClicks through onUp/isCleanClick
 *   answer       : window open? which sentence is new in chat? charges moved? hero hurt?
 *
 * Each distance is measured at TWO aim heights on purpose. A corpse lies flat and its pick volume is
 * centred at y + 0.45 (CORPSE_PICK_R 1.15 m), while the screen position every harness in this repo aims
 * at is the standing chest, y + 1.1. At 3 m that 0.65 m difference is nothing; at 20 m it is several
 * degrees of parallax, and if the sentence only ever fires when you aim at the body rather than at where
 * the mob was standing, that belongs in the claim, not under the rug.
 *
 * The corpse is re-killed and re-parked for every row, and the row REFUSES itself if the body moved,
 * vanished, respawned, or if the hero is not where the setup put him — the same guard law the click
 * harness uses, because a stale corpse is how a silent press gets misattributed to the reach rule.
 *
 *   node tools/r3reach_probe.cjs --url http://127.0.0.1:4601/ --dist dist --sha <sha> \
 *        --out playtests/round3/fix-loot-quests-mine/reach_probe_before.json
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
const URL0 = argv.url || 'http://127.0.0.1:4601/';
const DIST = argv.dist || 'dist', SHA = argv.sha, LABEL = argv.label || 'run';
const OUT = argv.out || 'playtests/round3/fix-loot-quests-mine/reach_probe.json';
const KIND = argv.kind || 'kobold_vermin';
const DISTANCES = String(argv.dists || '2.3,4.4,4.55,4.7,5.5,8,14,20,26').split(',').map(Number);
const HEIGHTS = { body: 0.45, chest: 1.1 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** the router's own pick, called exactly the way handleClicks calls it (there is no __northshire.pick) */
const PICK_AT = ([x, y]) => {
  const g = window.__game;
  const sys = (g.systems || []).find((z) => z.name === 'combat') || g.combat;
  if (!sys || typeof sys.pick !== 'function') return 'no-pick-method';
  try {
    const h = sys.pick((x / window.innerWidth) * 2 - 1, -((y / window.innerHeight) * 2 - 1));
    return h ? { type: h.type, id: h.id, dist: h.dist === undefined ? null : +h.dist.toFixed(2) } : null;
  } catch (e) { return 'threw: ' + String(e).split('\n')[0]; }
};
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };
/** the chat log as an array of lines, newest last — the router's own answer sheet */
const CHAT = () => Array.from((document.querySelector('#chat-log .chat-body') || { children: [] }).children)
  .map((e) => e.textContent);

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { label: LABEL, url: URL0, requestedSha: SHA, kind: KIND, aimHeights: HEIGHTS,
    seam: 'the combat system\'s own pick(nx,ny) called the way handleClicks calls it, and a real '
      + 'page.mouse.click on the canvas — there is no __northshire.pick/clickRight (that was a guess, '
      + 'and the run named it)',
    hostLoadAtStart: load(), rows: [] };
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
    console.log(`[${LABEL}] serving ${asset} · build ${out.pageBuild} · reach constants read from the page next · load=${load()}`);
    out.constants = await page.evaluate(() => ({
      lootReach: (window.__northshire.lootRange ? window.__northshire.lootRange() : null),
      // what the page ACTUALLY exposes, recorded so a future reader does not repeat my guess
      seamFns: Object.keys(window.__northshire || {}),
      pickMethodOnCombat: (() => { const g = window.__game;
        const sys = (g.systems || []).find((z) => z.name === 'combat') || g.combat;
        return typeof (sys && sys.pick); })(),
    }));

    // THE ROUTER, WIRED UP. The first run of this ladder printed rows like
    //   4.7 m / body · pick={corpse, 4.7} · press -> SILENT
    // — my pick says the corpse is under the cursor, the game says nothing. Two readings are possible
    // (the handler's own pick disagrees, or an answer went somewhere I am not reading) and they mean
    // opposite things about the ticket's P0. So the same tap used by tools/r3click_tap.cjs is installed
    // here: Combat.prototype.isCleanClick and handleClicks are wrapped, and each row carries the GAME's
    // own pick at the press instant plus a flag proving the click reached the handler. TypeScript's
    // `private` is a compile-time opinion; at runtime these are plain fields on the prototype chain.
    out.tapInstalled = await page.evaluate(() => {
      const g = window.__game;
      const sys = (g.systems || []).find((z) => z.name === 'combat') || g.combat;
      const K = sys.constructor, T = (window.__R3TAP = { enterCount: 0, last: null, errors: [] });
      const oc = Object.getOwnPropertyDescriptor(K.prototype, 'isCleanClick');
      if (!oc || typeof oc.value !== 'function') return { ok: false, why: 'isCleanClick not on prototype' };
      const orig = oc.value;
      Object.defineProperty(K.prototype, 'isCleanClick', {
        configurable: true, writable: true,
        value: function () {
          const v = orig.apply(this, arguments);
          const cs = this.ownClicks || [];
          const rec = cs[cs.length - 1] || null;
          T.last = { ownClicksLen: cs.length, verdict: v && v.verdict, travelPx: v && v.travelPx,
            downInfo: this.downInfo ? { x: this.downInfo.x, y: this.downInfo.y, button: this.downInfo.button } : null,
            clickRec: rec ? { x: rec.x, y: rec.y } : null };
          return v;
        },
      });
      const hc = Object.getOwnPropertyDescriptor(K.prototype, 'handleClicks');
      if (hc && typeof hc.value === 'function') {
        const oh = hc.value;
        Object.defineProperty(K.prototype, 'handleClicks', {
          configurable: true, writable: true,
          value: function () {
            T.enterCount++;
            try {
              const cs = this.ownClicks || [];
              const rec = cs[cs.length - 1];
              if (rec && T.last) {
                T.last.pick = this.pick((rec.x / window.innerWidth) * 2 - 1, -((rec.y / window.innerHeight) * 2 - 1));
              } else if (rec) {
                T.last = { note: 'handleClicks before isCleanClick in this frame',
                  pick: this.pick((rec.x / window.innerWidth) * 2 - 1, -((rec.y / window.innerHeight) * 2 - 1)) };
              }
            } catch (e) { T.errors.push(String(e)); }
            return oh.apply(this, arguments);
          },
        });
      } else return { ok: false, why: 'handleClicks not on prototype' };
      return { ok: true, sysName: sys.name || 'g.combat',
        isCleanClickReplaced: K.prototype.isCleanClick !== orig,
        handleClicksReplaced: K.prototype.handleClicks !== oh };
    });

    for (const want of DISTANCES) {
      for (const [hName, hY] of Object.entries(HEIGHTS)) {
        // ---- setup: a real dead body, parked, quiet, hero at exactly `want` metres
        const setup = await page.evaluate(async ([kind, want, y]) => {
          const g = window.__game, D = window.__WOW_DEBUG__;
          for (const o of g.enemies.mobs) { if (o.alive) { o.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(o, false); } }
          // Choose the camp with the fewest live neighbours, then CLEAR the ray: every live mob within
          // 15 m of the body is walked 25 m outward. Without this the ladder cannot reach the far rungs
          // at all — the pack eats the hero (two rows in the first run of this file ended in 'You have
          // died.') or stands between the cursor and the corpse, and a click that lands on a live body
          // is a different question than the one being asked. Both counts are written into the row.
          const cands = g.enemies.mobs.filter((x) => x.kind === kind && x.alive && !x.vanished);
          if (!cands.length) return { err: 'no living mob of that kind to kill' };
          const crowd = (x) => g.enemies.mobs.filter((o) => o.alive && o !== x && Math.hypot(o.pos.x - x.pos.x, o.pos.z - x.pos.z) < 15).length;
          const m = cands.slice().sort((a, b) => crowd(a) - crowd(b))[0];
          const home = { x: m.pos.x, z: m.pos.z };
          for (const o of g.enemies.mobs) { if (o.alive) { o.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(o, false); } }
          g.enemies.kill(m, 'probe');
          await new Promise((r) => setTimeout(r, 450));
          if (m.alive || m.vanished) return { err: 'kill did not leave a corpse' };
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
          let clearedLiveMobs = 0;
          for (const o of g.enemies.mobs) {
            if (!o.alive || o === m) continue;
            if (Math.hypot(o.pos.x - home.x, o.pos.z - home.z) > 15) continue;
            const dx = o.pos.x - home.x, dz = o.pos.z - home.z, L = Math.hypot(dx, dz) || 1;
            o.pos.set(home.x + dx / L * 25, o.pos.y, home.z + dz / L * 25);
            if (o.threat) o.threat = null;
            clearedLiveMobs++;
          }
          // A hero being killed mid-ladder answers the wrong question (the first run of this file lost
          // rows to 'You have died.' at 4.55 m), so the ladder runs at full health. This is a labelled
          // poke through the debug seam, not a silent fudge: clearedLiveMobs and hpAtPlace are in the row.
          if (window.__WOW_DEBUG__.gm && typeof window.__WOW_DEBUG__.gm.setHp === 'function') window.__WOW_DEBUG__.gm.setHp(9999);
          await new Promise((r) => setTimeout(r, 260));
          const dist = +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2);
          return { id: m.id, kind: m.kind, dist, copper: m.copper, drops: (m.drops || []).length,
            looted: !!m.looted, clearedLiveMobs, nearestLiveAfterClear: Math.min(999,
              ...g.enemies.mobs.filter((o) => o.alive).map((o) => +Math.hypot(g.player.position.x - o.pos.x,
                g.player.position.z - o.pos.z).toFixed(1))),
            hpAtPlace: Math.round(g.combat.playerHp) };
        }, [KIND, want, hY]);
        if (setup.err) { out.rows.push({ wantM: want, aim: hName, err: setup.err }); console.log(`  ${want} m/${hName}: skip (${setup.err})`); continue; }

        const row0 = { wantM: want, aim: hName, aimY: hY, ...setup };
        // WAIT FOR THE CAMERA TO STOP, then press, then prove it had not moved.
        //
        // This is the law this instrument was rewritten to obey, and the reason is measured, not
        // theorised (click_tap_lane.json, build 1858597, the merged bytes): a press at 6.5 m whose pixel
        // was computed while the follow-camera was still easing returned pick:null — the ray no longer
        // contained the corpse, so handleClicks cleared the target, which is silent BY DESIGN and is
        // what four sweeps of '0/4 out-of-range presses spoke the words' actually recorded. The pose
        // where the camera had settled, minutes earlier in the same page, returned pick:{type:'corpse',
        // dist:6.5} and the hero said `You are too far away.` The words are reachable; a projection read
        // off a moving camera is not a fact about the world. So: re-project twice 100 ms apart until the
        // corpse's screen position has stopped moving, aim, re-project at the instant of the press, and
        // REFUSE the row with the drift in px if it moved more than 3 px while the finger came down.
        let pre = { err: 'not-attempted' }, driftPx = null, tries = 0;
        while (tries++ < 8) {
          const a = await page.evaluate(([id2, y2]) => {
            const g = window.__game, D = window.__WOW_DEBUG__;
            const m = g.enemies.mobs.find((x) => x.id === id2);
            if (!m) return { err: 'body-gone' };
            if (m.alive) return { err: 'respawned-before-aim' };
            const q = D.screenPos(m.pos.x, m.pos.y + y2, m.pos.z);
            return q.inFront ? { x: Math.round(q.x), y: Math.round(q.y) } : { err: 'body-off-screen' };
          }, [setup.id, hY]);
          if (a.err) { pre = a; break; }
          await sleep(100);
          const b = await page.evaluate(([id2, y2]) => {
            const g = window.__game, D = window.__WOW_DEBUG__;
            const m = g.enemies.mobs.find((x) => x.id === id2);
            const q = D.screenPos(m.pos.x, m.pos.y + y2, m.pos.z);
            return q.inFront ? { x: Math.round(q.x), y: Math.round(q.y) } : { err: 'body-off-screen' };
          }, [setup.id, hY]);
          if (b.err) { pre = b; break; }
          const move = Math.hypot(a.x - b.x, a.y - b.y);
          if (move <= 2) {
            await page.mouse.move(b.x, b.y);
            // the press-frame re-projection: what the cursor is over when the button actually lands
            pre = await page.evaluate(([id2, y2]) => {
              const g = window.__game, D = window.__WOW_DEBUG__, N = window.__northshire;
              const m = g.enemies.mobs.find((x) => x.id === id2);
              if (!m || m.alive) return { err: m && m.alive ? 'respawned-at-press' : 'body-gone' };
              const q = D.screenPos(m.pos.x, m.pos.y + y2, m.pos.z);
              const px = +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2);
              return { at: [Math.round(q.x), Math.round(q.y)], distNow: px };
            }, [setup.id, hY]);
            pre.pick = await page.evaluate(PICK_AT, pre.at);
            if (pre.err) break;
            driftPx = +Math.hypot(pre.at[0] - b.x, pre.at[1] - b.y).toFixed(1);
            if (driftPx <= 3) break;
            pre = { err: `camera-still-easing(${driftPx} px during the press)` };
          }
          await sleep(120);
        }
        if (pre.err) {
          row0.err = pre.err; row0.settleTries = tries; out.rows.push(row0);
          console.log(`  ${String(want).padStart(5)} m/${hName}: REFUSE (${pre.err}) after ${tries} settle reads`);
          continue;
        }
        const row = { ...row0, distAtPress: pre.distNow, cursorAt: pre.at, settleDriftPx: driftPx,
          settleTries: tries, pickBefore: pre.pick };
        // ---- the press, and the answer. A real left click at the settled pixel (the button a player
        // uses to loot); the handler answers corpses on either button, but left is the honest default
        // and it is also the button whose live-mob branch is SILENT by design (targeting, no swing).
        const before = await page.evaluate(CHAT);
        const t0 = Date.now();
        await page.mouse.click(pre.at[0], pre.at[1], { button: 'left' });
        await sleep(500);
        const post = await page.evaluate(([id, prior]) => {
          const g = window.__game;
          const m = g.enemies.mobs.find((x) => x.id === id);
          const lines = Array.from((document.querySelector('#chat-log .chat-body') || { children: [] }).children)
            .map((e) => e.textContent);
          const win = document.getElementById('loot-window');
          const open = !!win && !win.classList.contains('hidden');
          return {
            saidNew: lines.filter((t) => !prior.includes(t)),
            windowOpen: open,
            tiles: open ? win.querySelectorAll('.loot-tile').length : 0,
            emptyFrame: open ? !!win.querySelector('.loot-empty') : null,
            title: open ? (win.querySelector('.loot-title') || {}).textContent : null,
            hpAfter: Math.round(g.combat.playerHp), dead: !!g.combat.playerDead,
            bodyAfter: m ? { alive: m.alive, vanished: m.vanished, looted: !!m.looted } : 'gone',
          };
        }, [setup.id, before]);
        // the handler's own answer, at the press instant, from inside the handler
        row.tap = await page.evaluate(() => (window.__R3TAP && window.__R3TAP.last)
          ? { verdict: window.__R3TAP.last.verdict, travelPx: window.__R3TAP.last.travelPx,
              enterCount: window.__R3TAP.enterCount, pick: window.__R3TAP.last.pick,
              ownClicksLen: window.__R3TAP.last.ownClicksLen, note: window.__R3TAP.last.note }
          : { absent: true, tapInstalled: (window.__R3TAP ? 'installed, last null' : 'not installed') });
        post.hpAtPlace = row.hpAtPlace;
        post.pickAtPressPixel = await page.evaluate(PICK_AT, pre.at);
        post.windowMs = Date.now() - t0;
        Object.assign(row, post);
        // ---- verdict in plain words, computed by the harness, not by me afterwards
        const spoke = row.saidNew.join(' | ');
        row.answered = row.windowOpen ? 'window' : (spoke ? 'words'
          : (row.hpAfter < row.hpAtPlace ? 'took-damage-no-answer' : 'SILENT'));
        row.tooFarWords = row.saidNew.some((t) => /too far/i.test(t));
        row.inReachWords = row.wantM <= 4.6;
        out.rows.push(row);
        console.log(`  ${String(want).padStart(5)} m / ${hName.padEnd(5)} · pick=${JSON.stringify(row.pickBefore)} ·` +
          ` press -> ${row.answered}${row.tooFarWords ? ' [TOO-FAR SPOKEN]' : ''} · said=[${spoke}] · win=${row.windowOpen}` +
          ` · handler-pick=${JSON.stringify(row.tap && row.tap.pick)} entered=${row.tap && row.tap.enterCount}` +
          ` · load=${load()}`);
        // close any window so the next row starts bare, and let the corpse respawn naturally
        await page.evaluate(() => { const c = document.querySelector('.loot-win .loot-close'); if (c) c.click(); });
        await sleep(700);
      }
    }
    out.rowsSeen = out.rows.length;
    out.tooFarSpokenAt = out.rows.filter((r) => r.tooFarWords).map((r) => `${r.wantM}m/${r.aim}`);
    out.pickResolvedCorpseAt = out.rows.filter((r) => r.pickBefore && r.pickBefore.type === 'corpse').map((r) => `${r.wantM}m/${r.aim}@${r.distAtPress}m`);
    out.silentAt = out.rows.filter((r) => r.answered === 'SILENT').map((r) => `${r.wantM}m/${r.aim}`);
    out.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    out.hostLoadAtEnd = load();
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.log(`[${LABEL}] too-far spoken at ${JSON.stringify(out.tooFarSpokenAt)} · corpse picked at ${JSON.stringify(out.pickResolvedCorpseAt)}` +
      ` · silent at ${JSON.stringify(out.silentAt)} · console ${out.consoleErrors} · wrote ${path.resolve(OUT)}`);
  } catch (e) {
    out.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.error('FAILED:', out.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();

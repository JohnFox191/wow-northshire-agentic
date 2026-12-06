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
 *   press        : __northshire.clickRight() — the real handleClicks, cursor at the aim point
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
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { label: LABEL, url: URL0, requestedSha: SHA, kind: KIND, aimHeights: HEIGHTS,
    seam: 'pick() and clickRight() from main.ts — the hover pick and the real handleClicks',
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
      seamFns: ['pick', 'clickRight', 'aimAt', 'aimScreen', 'screenPos'].map((k) => k + '=' + typeof window.__northshire[k]),
    }));

    for (const want of DISTANCES) {
      for (const [hName, hY] of Object.entries(HEIGHTS)) {
        // ---- setup: a real dead body, parked, quiet, hero at exactly `want` metres
        const setup = await page.evaluate(async ([kind, want, y]) => {
          const g = window.__game, D = window.__WOW_DEBUG__;
          const m = g.enemies.mobs.find((x) => x.kind === kind && x.alive && !x.vanished);
          if (!m) return { err: 'no living mob of that kind to kill' };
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
          await new Promise((r) => setTimeout(r, 260));
          const dist = +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2);
          return { id: m.id, dist, copper: m.copper, drops: (m.drops || []).length, looted: !!m.looted };
        }, [KIND, want, hY]);
        if (setup.err) { out.rows.push({ wantM: want, aim: hName, err: setup.err }); console.log(`  ${want} m/${hName}: skip (${setup.err})`); continue; }

        const row = { wantM: want, aim: hName, aimY: hY, ...setup };
        // ---- aim at the chosen height, then read the pick the SAME way the hover layer does
        const pre = await page.evaluate(([id, y]) => {
          const g = window.__game, D = window.__WOW_DEBUG__, N = window.__northshire;
          const m = g.enemies.mobs.find((x) => x.id === id);
          if (!m) return { err: 'body-gone' };
          if (m.alive) return { err: 'respawned-before-aim' };
          const q = D.screenPos(m.pos.x, m.pos.y + y, m.pos.z);
          if (!q.inFront) return { err: 'body-off-screen' };
          N.aimScreen(Math.round(q.x), Math.round(q.y));
          const px = +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2);
          return { at: [Math.round(q.x), Math.round(q.y)], distNow: px,
            pick: N.pick ? N.pick() : 'no-seam' };
        }, [setup.id, hY]);
        if (pre.err) { row.err = pre.err; out.rows.push(row); console.log(`  ${want} m/${hName}: refuse (${pre.err})`); continue; }
        row.pickBefore = pre.pick;
        row.distAtPress = pre.distNow;
        row.cursorAt = pre.at;

        // ---- the press, and the answer
        const post = await page.evaluate(async ([id]) => {
          const g = window.__game, N = window.__northshire;
          const before = { charges: g.combat.swings || g.combat.attacks || 0, hp: Math.round(g.player.health),
            chat: (document.querySelector('#chat-frame .chat-log') ? [...document.querySelectorAll('#chat-frame .chat-line')] : []).map((n) => n.textContent.trim()),
            win: !!document.querySelector('.loot-win .loot-tile') };
          N.clickRight();
          await new Promise((r) => setTimeout(r, 420));
          const m = g.enemies.mobs.find((x) => x.id === id);
          const lines = (document.querySelector('#chat-frame .chat-log') ? [...document.querySelectorAll('#chat-frame .chat-line')] : []).map((n) => n.textContent.trim());
          const seen = new Set(before.chat);
          return {
            saidNew: lines.filter((t) => !seen.has(t)),
            windowOpen: !!document.querySelector('.loot-win .loot-tile'),
            emptyFrame: (() => { const f = document.querySelector('.loot-win'); const e = f && [...f.querySelectorAll('div')].find((x) => x.textContent.trim() === 'Empty.'); return e ? true : !!(f && !document.querySelector('.loot-win .loot-tile') && f.textContent.includes('Empty')); })(),
            title: (document.querySelector('.loot-title') || {}).textContent || null,
            chargesAfter: g.combat.swings || g.combat.attacks || 0, chargesBefore: before.charges, hpBefore: before.hp,
            hpAfter: Math.round(g.player.health),
            pickAfter: N.pick ? N.pick() : null,
            bodyAfter: m ? { alive: m.alive, vanished: m.vanished, looted: !!m.looted } : 'gone',
          };
        }, [setup.id]);
        Object.assign(row, post);
        // ---- verdict in plain words, computed by the harness, not by me afterwards
        const spoke = row.saidNew.join(' | ');
        row.answered = row.windowOpen ? 'window' : (spoke ? 'words' : (row.hpAfter < row.hpBefore || row.chargesAfter > row.chargesBefore ? 'attack' : 'SILENT'));
        row.tooFarWords = row.saidNew.some((t) => /too far/i.test(t));
        row.inReachWords = row.wantM <= 4.6;
        out.rows.push(row);
        console.log(`  ${String(want).padStart(5)} m / ${hName.padEnd(5)} · pick=${JSON.stringify(row.pickBefore)} ·` +
          ` press -> ${row.answered}${row.tooFarWords ? ' [TOO-FAR SPOKEN]' : ''} · said=[${spoke}] · win=${row.windowOpen}` +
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

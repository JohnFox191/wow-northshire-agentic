#!/usr/bin/env node
/**
 * r3e_probe.cjs — why did `E` not open the loot window in the shipped smoke?
 *
 * tools/gameplay_smoke.cjs kills a mob, stands 1.6 m off its corpse on both axes (~2.26 m away, well
 * inside the 4.6 m interact line) and presses E, expecting the loot window. On my tip that check
 * printed FAIL, and there are exactly three ways that can be honest: the corpse was not where the
 * driver thought (respawn/vanish), something nearer had a stronger claim on E (a harvest crate is, by
 * design, allowed to win when it is closer), or the key path is broken. This prints which, from the
 * live game, instead of arguing about it.
 *
 *   node tools/r3e_probe.cjs --url http://127.0.0.1:4488/ --dist dist --sha 1858597 --out <json>
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { launchBrowser, webglProbe } = require('./lib/browser.cjs');

const argv = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2);
  const eq = k.indexOf('=');
  if (eq >= 0) argv[k.slice(0, eq)] = k.slice(eq + 1);
  else {
    const nx = process.argv[i + 1];
    if (nx !== undefined && !nx.startsWith('--')) { argv[k] = nx; i++; } else argv[k] = true;
  }
}
const URL0 = argv.url || 'http://127.0.0.1:4488/';
const DIST = argv.dist || 'dist', SHA = argv.sha;
const OUT = argv.out || 'playtests/round3/fix-loot-quests-mine/e_probe.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { url: URL0, requestedSha: SHA, hostLoad: load(), steps: [] };
  const step = (o) => { out.steps.push(o); console.log(' ', JSON.stringify(o)); };
  try {
    const html = await (await fetch(URL0)).text();
    const names = (s) => [...String(s).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    const asset = names(html).find((s) => names(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')).includes(s));
    if (!asset) throw new Error('served bundle is not dist/index.html\'s');
    const js = await (await fetch(new URL(asset, URL0).href)).arrayBuffer();
    out.servedBundle = asset;
    out.bundleBytesMatch = crypto.createHash('sha256').update(Buffer.from(js)).digest('hex')
      === crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, asset))).digest('hex');
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    out.pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    if (out.pageBuild !== SHA) throw new Error(`page build ${out.pageBuild} != ${SHA}`);
    step({ step: 'boot', ok: true });

    // repeat the smoke's own shape three times: kill, stand 1.6/1.6 off the body, press E
    for (let i = 0; i < 3; i++) {
      const setup = await page.evaluate(() => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
        const live = g.enemies.mobs.filter((m) => m.alive);
        // pick the body furthest from any harvest crate, so the crate claim cannot hide the answer,
        // and record a second attempt on the NEAREST-to-crate body for the opposite case
        const crateAt = (x, z) => Math.min(999, ...(g.loot?.crates ?? []).filter((c) => !c.taken)
          .map((c) => Math.hypot(c.pos.x - x, c.pos.z - z)));
        const quiet = live.slice().sort((a, b) => crateAt(b.pos.x, b.pos.z) - crateAt(a.pos.x, a.pos.z))[0];
        if (!quiet) return { err: 'no live mob' };
        g.enemies.kill(quiet, true);
        D.teleport(quiet.pos.x + 1.6, quiet.pos.z + 1.6, { face: [quiet.pos.x, quiet.pos.z], seat: true });
        D.aimAt(quiet.pos.x, quiet.pos.z);
        return { id: quiet.id, name: quiet.name, crateDist: +crateAt(quiet.pos.x, quiet.pos.z).toFixed(2),
          copper: quiet.copper, drops: quiet.drops.length };
      });
      // --delay: the shipped smoke lets several seconds (screenshots, other checks, waits) sit
      // between the kill and the E press, so a second body may have left its slot by then. The delay
      // option reproduces that spacing instead of measuring a best case.
      await sleep(Number(argv.delay || 1200));
      const before = await page.evaluate(() => {
        const g = window.__game, p = g.player.position;
        const win = document.getElementById('loot-window');
        const near = (x, z) => +Math.hypot(p.x - x, p.z - z).toFixed(2);
        const body = g.enemies.mobs.filter((x) => !x.alive && !x.vanished)
          .map((x) => ({ id: x.id, d: near(x.pos.x, x.pos.z), looted: !!x.looted })).sort((a, b) => a.d - b.d);
        const crates = (g.loot?.crates ?? []).filter((c) => !c.taken).map((c) => ({ id: c.id, d: near(c.pos.x, c.pos.z) })).sort((a, b) => a.d - b.d);
        return {
          bodyDist: body[0] ? body[0].d : null, nearestBody: body[0] || null,
          crateDist: crates[0] ? crates[0].d : null, nearestCrate: crates[0] || null,
          winOpen: !!win && !win.classList.contains('hidden'),
          chats: (document.querySelector('#chat-log .chat-body') || { children: [] }),
          chat: Array.from((document.querySelector('#chat-log .chat-body') || { children: [] }).children).map((e) => e.textContent).slice(-3),
          hp: Math.round(g.combat.playerHp), dead: !!g.combat.playerDead,
        };
      });
      await page.keyboard.press('e');
      await sleep(900);
      const after = await page.evaluate(() => {
        const g = window.__game;
        const win = document.getElementById('loot-window');
        return {
          winOpen: !!win && !win.classList.contains('hidden'),
          winTitle: win && !win.classList.contains('hidden') ? (win.querySelector('.loot-title') || {}).textContent : null,
          tiles: win ? win.querySelectorAll('.loot-tile').length : 0,
          chat: Array.from((document.querySelector('#chat-log .chat-body') || { children: [] }).children).map((e) => e.textContent).slice(-3),
        };
      });
      step({ step: `press_e_${i}`, killed: setup.id ?? setup.err, name: setup.name, lootAtSpawn: (setup.copper || 0) + setup.drops,
        crateDistAtKill: setup.crateDist, corpseDistAtPress: before.bodyDist, nearestBody: before.nearestBody,
        nearestCrate: before.nearestCrate, deadHero: before.dead, windowBefore: before.winOpen,
        windowAfter: after.winOpen, title: after.winTitle, tiles: after.tiles, chat: after.chat });
      if (after.winOpen) { await page.evaluate(() => { const b = document.querySelector('#loot-window .loot-close'); if (b) b.click(); }); }
    }
    out.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    out.errors = collectors.consoleErrors.slice(0, 4).concat(collectors.pageErrors.slice(0, 4));
    out.loadAtEnd = load();
    out.verdict = {
      presses: out.steps.filter((s) => String(s.step).startsWith('press_e')).length,
      windows: out.steps.filter((s) => s.windowAfter).length,
      anyCrateNearerThanCorpse: out.steps.some((s) => s.nearestCrate && s.nearestBody && s.nearestCrate.d < s.nearestBody.d),
    };
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.log('wrote', path.resolve(OUT), JSON.stringify(out.verdict));
  } catch (e) {
    out.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.error('FAILED:', out.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();

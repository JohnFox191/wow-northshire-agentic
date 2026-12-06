#!/usr/bin/env node
/**
 * r3empty_loot.cjs — the full answer table for pressing E at a corpse, measured not argued.
 *
 * The shipped smoke's "E on a corpse opens the loot window" check failed on the lane tip, and the
 * cause was in my own code rather than in the smoke: openLoot collapsed "you have not opened this
 * body yet" with "you already did", so a mob that rolled zero copper and zero drops got a chat
 * sentence instead of the loot frame — even though Loot.ts contains an 'Empty.' frame for exactly
 * that case, sitting unreachable behind the guard. The rule this table enforces:
 *
 *   in reach, unlooted, has loot   -> WINDOW with tiles (copper is its OWN tile: 42c + 1 item = 2)
 *   in reach, unlooted, empty roll -> WINDOW with the 'Empty.' frame   <- the case that was broken
 *   in reach, already looted       -> no window, the sentence
 *   out of reach, any kind         -> no window, and NO sentence either: E is range-gated with no
 *                                     fallthrough, so E on empty air is silent, exactly as in Classic.
 *                                     "You are too far away." is a CLICK-path sentence (handleClicks)
 *                                     and is chased by r3reach_probe.cjs, not asserted here.
 *   close the empty window, press  -> now it IS looted, so the sentence   (the loop closes)
 *
 * Two expectations in the first version of this table were wrong and both were only findable by
 * measuring: the tile count forgot copper is a tile of its own (so a correct build scored FAIL), and
 * the three out-of-reach rows asserted /too far/i against the E key, which does not speak at all.
 * The committed `empty_loot_{before,after}.json` pair carries those FAILs; the case that the table
 * exists to settle — in-reach empty roll, sentence on the merged artifact vs the visible 'Empty.'
 * frame on the fix — is unaffected by either.
 *
 * Every case sets the mob's loot/looted flags directly, because the case is about the state of the
 * corpse, not about the roll; the press itself is a real keyboard 'e' through the real key path, and
 * the hero is released and calmed before each one, because a dead hero cannot loot and a corpse
 * eaten by a respawn timer measures the timer (rule 18's entity refusal).
 *
 *   node tools/r3empty_loot.cjs --url http://127.0.0.1:4591/ --dist dist --sha <sha> \
 *        --out playtests/round3/fix-loot-quests-mine/empty_loot_<label>.json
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
const URL0 = argv.url || 'http://127.0.0.1:4591/';
const DIST = argv.dist || 'dist', SHA = argv.sha;
const OUT = argv.out || 'playtests/round3/fix-loot-quests-mine/empty_loot.json';
const LABEL = argv.label || 'run';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

/** what the screen and the world say right now */
const READ = () => {
  const g = window.__game, p = g.player.position;
  const win = document.getElementById('loot-window');
  const open = !!win && !win.classList.contains('hidden');
  const chat = Array.from((document.querySelector('#chat-log .chat-body') || { children: [] }).children)
    .map((e) => e.textContent).slice(-4);
  return {
    open, title: open ? (win.querySelector('.loot-title') || {}).textContent : null,
    tiles: open ? win.querySelectorAll('.loot-tile').length : 0,
    emptyFrame: open ? !!win.querySelector('.loot-empty') : null,
    chat, hp: Math.round(g.combat.playerHp), dead: !!g.combat.playerDead,
    copper: g.player.copper, bag: (g.player.bag || []).length,
    reach: (() => { const m = g.__case; if (!m) return null;
      return +Math.hypot(p.x - m.pos.x, p.z - m.pos.z).toFixed(2); })(),
    // WHY an E press can be silent without anything being wrong: interactNearest is range-gated all the
    // way down (E_LOOT_RANGE on the target, on the corpse focus, and on corpseNear) and has no
    // fallthrough sentence, so E pressed with nothing in reach is Classic's E on empty air. These two
    // numbers are what let a row say that instead of leaving 'SILENT' hanging there.
    nearestCorpseM: (() => { let bd = 999;
      for (const m of g.enemies.mobs) { if (m.alive || m.vanished) continue;
        const d = Math.hypot(p.x - m.pos.x, p.z - m.pos.z); if (d < bd) bd = d; }
      return +bd.toFixed(2); })(),
    targetIsCorpse: (() => { const t = g.combat.target;
      return !!t && !t.alive && !t.vanished; })(),
  };
};

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { label: LABEL, url: URL0, requestedSha: SHA, hostLoadAtStart: load(), cases: [] };
  const log = (...a) => console.log('[r3empty:' + LABEL + ']', ...a);
  const calm = () => page.evaluate(() => {
    const g = window.__game;
    for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
  });
  const healthy = async () => {
    for (let i = 0; i < 20; i++) {
      const st = await page.evaluate(READ);
      if (!st.dead && st.hp >= 70) return st;
      await page.evaluate(() => {
        const g = window.__game;
        const c = (g.systems || []).find((x) => x.name === 'combat') || g.combat;
        if (st.dead && c && typeof c.release === 'function') c.release();
        for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
      });
      for (let j = 0; j < 15; j++) {
        const gone = await page.evaluate(() => {
          const d = document.getElementById('death-overlay'); return !d || d.classList.contains('hidden');
        });
        if (gone) break;
        await sleep(400);
      }
      await sleep(500);
    }
    return page.evaluate(READ);
  };

  const CASES = [
    // tiles is not the drop count. The loot window gives copper its OWN tile, so a corpse holding
    // 42 copper and one item shows TWO — which the first version of this table asserted as 1, scoring
    // a correct build FAIL on the one case that is supposed to be uncontroversial. Both arms of the
    // committed pair carry that FAIL; it is arithmetic in the harness, identical on both sides, and it
    // is named in the README rather than quietly recomputed.
    { name: 'in-reach unlooted with loot', d: 2.3, loot: 'some', looted: false, want: { window: true, tiles: 2, empty: false } },
    { name: 'in-reach unlooted EMPTY roll', d: 2.3, loot: 'none', looted: false, want: { window: true, tiles: 0, empty: true } },
    { name: 'in-reach already looted', d: 2.3, loot: 'none', looted: true, want: { window: false, says: /empty/i } },
    // The three 6.5 m rows deliberately assert NOTHING about words. This harness presses E, and E is
    // range-gated with no fallthrough sentence (Combat.interactNearest), so silence is the correct
    // answer for the key. The 5-yard words belong to the CLICK path and are chased by
    // r3reach_probe.cjs; asserting /too far/i here measured the wrong key and produced three FAILs
    // against behaviour that is right.
    { name: 'out-of-reach unlooted with loot', d: 6.5, loot: 'some', looted: false, want: { window: false }, ePathNote: 'E is range-gated: silence here is correct (see interactNearest)' },
    { name: 'out-of-reach unlooted EMPTY roll', d: 6.5, loot: 'none', looted: false, want: { window: false }, ePathNote: 'E is range-gated: silence here is correct (see interactNearest)' },
    { name: 'out-of-reach already looted', d: 6.5, loot: 'none', looted: true, want: { window: false }, ePathNote: 'E is range-gated: silence here is correct (see interactNearest)' },
  ];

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
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1&tier=minimal&scale=0.55', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure, not a result');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    out.pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    if (out.pageBuild !== SHA) throw new Error(`page build ${out.pageBuild} != ${SHA} — stale/wrong dist`);
    log(`serving ${asset} · build ${out.pageBuild} · load=${load()}`);

    for (const c of CASES) {
      await healthy();
      const setup = await page.evaluate(([d, lootKind, looted]) => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
        const w = document.getElementById('loot-window'); if (w) w.classList.add('hidden');
        const live = g.enemies.mobs.filter((m) => m.alive && !m.looted);
        // a body whose camp is quietest, so a packmate neither steals the E nor kills the hero
        const near = (x) => Math.min(999, ...live.filter((o) => o !== x).map((o) => Math.hypot(o.pos.x - x.pos.x, o.pos.z - x.pos.z)));
        const pick = live.sort((a, b) => near(b) - near(a))[0];
        if (!pick) return { err: 'no live mob' };
        g.enemies.kill(pick, true);
        if (lootKind === 'none') { pick.copper = 0; pick.drops = []; }
        else { pick.copper = 42; if (!pick.drops.length) pick.drops = [{ item: 'rough_coarse_boots', count: 1 }]; }
        pick.looted = !!looted;
        pick.vanished = false;
        g.__case = pick;   // the row's subject, so READ can report the true distance at press time
        D.teleport(pick.pos.x + d * 0.7071, pick.pos.z + d * 0.7071, { face: [pick.pos.x, pick.pos.z], seat: true });
        D.aimAt(pick.pos.x, pick.pos.z);
        return { id: pick.id, name: pick.name, copper: pick.copper, drops: pick.drops.length,
          looted: !!pick.looted, dist: +Math.hypot(g.player.position.x - pick.pos.x, g.player.position.z - pick.pos.z).toFixed(2) };
      }, [c.d, c.loot, c.looted]);
      if (setup.err) { out.cases.push({ case: c.name, err: setup.err }); log(`  ${c.name}: skip (${setup.err})`); continue; }
      await sleep(700);
      await calm();
      const before = await page.evaluate(READ);
      await page.keyboard.press('e');
      await sleep(700);
      const after = await page.evaluate(READ);
      const row = { case: c.name, expect: c.want, setup, distAtPress: after.reach, heroDeadAtPress: before.dead,
        nearestCorpseAtPress: after.nearestCorpseM, targetIsCorpseAtPress: after.targetIsCorpse,
        ePathNote: c.ePathNote,
        windowBefore: before.open, window: after.open, tiles: after.tiles, emptyFrame: after.emptyFrame,
        title: after.title, chat: after.chat.slice(-2), newest: after.chat[after.chat.length - 1] || '' };
      // the newest chat line AFTER the press is the answer; a line from before it is not the answer
      row.saidNew = after.chat.filter((t) => !before.chat.includes(t));
      const w = c.want;
      row.pass = !row.heroDeadAtPress && after.open === w.window
        && (w.tiles === undefined || after.tiles === w.tiles)
        && (w.empty === undefined || !!after.emptyFrame === w.empty)
        && (w.says === undefined || row.saidNew.some((t) => w.says.test(t)));
      out.cases.push(row);
      log(`  ${row.pass ? 'PASS' : 'FAIL'} ${c.name}: window=${after.open} tiles=${after.tiles} emptyFrame=${after.emptyFrame}` +
        ` at ${after.reach} m · said=${JSON.stringify(row.saidNew)} · load=${load()}`);
      if (after.open) {
        await page.evaluate(() => { const b = document.querySelector('#loot-window .loot-close'); if (b) b.click(); });
        await sleep(400);
      }
      out.cases[out.cases.length - 1].closedOk = await page.evaluate(() => {
        const w = document.getElementById('loot-window');
        const m = window.__game.__case;
        return { windowGone: !w || w.classList.contains('hidden'), subjectLooted: !!m.looted };
      });
      // The empty frame is an INTERACTION, so closing it must spend the corpse: the next press on the
      // same body has to be the already-looted sentence rather than the same empty frame forever.
      if (c.name === 'in-reach unlooted EMPTY roll' && after.open) {
        await page.keyboard.press('e');
        await sleep(600);
        const re = await page.evaluate(READ);
        const said = re.chat.filter((t) => !after.chat.includes(t));
        row.repress = { window: re.open, said };
        row.repressPass = !re.open && said.some((t) => /empty/i.test(t));
        log(`    re-press after closing the empty frame: window=${re.open} said=${JSON.stringify(said)} ` +
          `${row.repressPass ? 'PASS' : 'FAIL'}`);
        if (re.open) await page.evaluate(() => { const b = document.querySelector('#loot-window .loot-close'); if (b) b.click(); });
      }
      await page.evaluate(() => { window.__game.__case = null; });
    }
    out.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    out.errors = collectors.consoleErrors.slice(0, 4).concat(collectors.pageErrors.slice(0, 4));
    const rows = out.cases.filter((r) => !r.err);
    out.verdict = { cases: rows.length, passed: rows.filter((r) => r.pass).length,
      repressPass: rows.filter((r) => r.repressPass !== undefined).every((r) => r.repressPass),
      consoleErrors: out.consoleErrors, hostLoadAtEnd: load() };
    out.hostLoadAtEnd = load();
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    log('wrote', path.resolve(OUT), JSON.stringify(out.verdict));
    if (out.verdict.passed !== rows.length) process.exitCode = 1;
  } catch (e) {
    out.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.error('FAILED:', out.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();

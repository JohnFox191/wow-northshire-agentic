// cfa_swing_probe.cjs — ONE swing landing on the combat-feel head: does anything reach #floaters?
// ---------------------------------------------------------------------------
// Coordinator hold (2026-12-05): combat-feel-abilities deletes main's damage/hit/heal floaters
// (RT.floaters call sites in Combat/Enemy replaced by `combat.hit` bus emits) and the consumer,
// src/ui/combatText.ts, is still a do-nothing skeleton. This probe lands real swings and counts
// `document.querySelectorAll('#floaters > *').length` — MAX over a window of 100 ms samples
// after the first observed hp drop — so the perf lane doubles as existence evidence for combat
// feedback WITHOUT changing the idle-sample basis of the perf table (this row lives OUTSIDE it).
// Drive pattern from tools/combat_probe.cjs + gameplay_smoke (keys resolved from
// __WOW_DEBUG__.gm.keys(), never a guessed literal). No ?text=off variant: no param parses that
// toggle in this tree (grep-verified) — reported as not-supported, not skipped silently.
// Contract: node cfa_swing_probe.cjs <URL> <OUT_DIR> -> ONE JSON line + telemetry.json.
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = (() => {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable');
})();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const t0 = Date.now();

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const out = { scenario: 'cfa_swing_probe', url: URL_, clock_utc: new Date().toISOString(), text_off_support: 'no param in this tree (grep-verified)' };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      // swing/hit counter off the live bus: a player swing that CONNECTS is the landing signal,
      // never inferred from hp timing. The bus is grabbed at first game appearance.
      window.__sw = { s: 0, h: 0, hooked: false };
      const grab = setInterval(() => {
        const g = window.__game;
        if (g && g.bus && typeof g.bus.on === 'function') {
          clearInterval(grab); window.__sw.hooked = true;
          g.bus.on('combat.swing', (e) => { if (e && e.source === 'player') { window.__sw.s++; if (e.hit) window.__sw.h++; } });
        }
      }, 250);
      setTimeout(() => clearInterval(grab), 30000);
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(2200);
    try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { /* */ }
    let st = null; const tR = Date.now();
    while (Date.now() - tR < 60000) {
      st = await page.evaluate(() => { try { const s = window.__WOW_DEBUG__.state(); return { phase: s.phase, level: s.level }; } catch (e) { return null; } }).catch(() => null);
      if (st && st.phase === 'play') break;
      await page.waitForTimeout(400);
    }
    out.phase_play = !!(st && st.phase === 'play');
    // nearest easy mob (same selector as combat_probe.cjs)
    const m = await page.evaluate(() => {
      const list = window.__WOW_DEBUG__.state().mobs.filter((x) => x.alive && /Kobold Vermin|Young Wolf/.test(x.name));
      list.sort((a, b) => a.dist - b.dist); return list[0] || null;
    });
    out.mob = m ? { name: m.name, level: m.level, hp: m.hp } : null;
    if (!m) throw new Error('no Kobold Vermin/Young Wolf mob in list');
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.9, z + 1.0), [m.x, m.z]);
    await page.waitForTimeout(600);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    let tgt = await page.evaluate(() => window.__WOW_DEBUG__.state().target);
    out.target_at_tab = tgt ? `${tgt.name} ${Math.round(tgt.hp)}/${Math.round(tgt.maxHp)}` : null;
    // auto-attack key from the LIVE table (fallback only if the seam lacks keys())
    const kk = await page.evaluate(() => {
      try { const t = window.__WOW_DEBUG__.gm.keys(); const a = t.find((x) => x.id === 'auto_attack'); return a ? { code: a.code, resolved: true } : { code: 'Digit6', resolved: false }; }
      catch (e) { return { code: 'Digit6', resolved: false, why: String(e).slice(0, 80) }; }
    });
    out.auto_attack_key = kk;
    await page.keyboard.press(kk.code);           // ONE press: it is a switch (never pressed twice)
    // baseline right after Tab+press (the previous run found hp already moved by read time)
    const base = await page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); return { hp: s.target ? s.target.hp : null, kills: s.stats.kills, ph: s.player.hp }; }).catch(() => null);
    out.baseline = base ? { target_hp: base.hp, kills: base.kills, player_hp: base.ph } : null;
    // strike key for self-defence: a level-1 player standing next to a kobold DIES (run 1:
    // player_hp 0, no landing observed). Cast heroic strike when rage allows, like smoke does.
    const strike = await page.evaluate(() => {
      try { const t = window.__WOW_DEBUG__.gm.keys(); const a = t.find((x) => /heroic_strike|strike/i.test(x.id + x.name)); return a ? { code: a.code, id: a.id, resolved: true } : null; }
      catch (e) { return null; }
    });
    out.strike_key = strike;
    // wait for a LANDED swing = bus hit counter > 0 OR target hp < fresh baseline OR kills up (max 75 s)
    let landed = false;
    const tL = Date.now();
    let deathWatch = 0;
    while (Date.now() - tL < 75000) {
      const s = await page.evaluate(() => {
        const x = window.__WOW_DEBUG__.state();
        return { hp: x.target ? x.target.hp : null, kills: x.stats.kills, ph: x.player.hp, rage: x.player.rage, sw: window.__sw };
      }).catch(() => null);
      if (!s) { await page.waitForTimeout(400); continue; }
      if ((s.sw && s.sw.h > 0) || (base && s.hp != null && base.hp != null && s.hp < base.hp) || (base && s.kills > base.kills)) { landed = true; break; }
      if (strike && s.rage >= 10) await page.keyboard.press(strike.code).catch(() => { /* */ });
      if (s.ph <= 0) { deathWatch++; if (deathWatch > 2) { out.player_died_before_landing = true; break; } }
      await page.waitForTimeout(400);
    }
    out.swing_landed = landed;
    out.swings_and_hits = await page.evaluate(() => window.__sw).catch(() => null);
    out.first_landed_after_s = r1((Date.now() - tL) / 1000);
    // floaters_seen: MAX over 8 s of 100 ms samples of VISIBLE children (pool nodes sit in the
    // DOM permanently with display:none; raw `#floaters > *` counts pool size, not feedback).
    const samples = await page.evaluate(async () => {
      const arr = [];
      for (let i = 0; i < 80; i++) {
        const kids = Array.from(document.querySelectorAll('#floaters > *'));
        arr.push(kids.filter((n) => n.style.display !== 'none').length);
        await new Promise((res) => setTimeout(res, 100));
      }
      return arr;
    });
    const rawPool = await page.evaluate(() => document.querySelectorAll('#floaters > *').length).catch(() => null);
    out.floaters_seen = Math.max(0, ...samples);           // VISIBLE children (display!=none)
    out.floaters_seen_raw_pool = rawPool;                  // pool size incl. display:none nodes
    out.samples_first_20 = samples.slice(0, 20);
    const fin = await page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); return { target: s.target ? { name: s.target.name, hp: Math.round(s.target.hp), maxHp: Math.round(s.target.maxHp) } : null, kills: s.stats.kills, player_hp: Math.round(s.player.hp) }; }).catch(() => null);
    out.final = fin;
    out.hp_drop_observed = fin && fin.target && base && base.hp != null ? Math.round(base.hp - fin.target.hp) : (fin && base && fin.kills > base.kills ? 'mob died' : null);
    await page.screenshot({ path: path.join(OUT, 'still_combat_probe.jpg'), type: 'jpeg', quality: 88 });
    out.errors = errors;
    out.ok = !!out.phase_play && !!out.swing_landed;
    out.duration_s = r1((Date.now() - t0) / 1000);
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out));
    process.exitCode = out.ok ? 0 : 1;
    await ctx.close().catch(() => { /* */ });
  } catch (e) {
    out.ok = false; out.error = String((e && e.stack) || e);
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2)); } catch (e2) { /* */ }
    console.log(JSON.stringify(out));
    process.exitCode = 1;
  } finally { try { await browser.close(); } catch (e) { /* */ } }
})();

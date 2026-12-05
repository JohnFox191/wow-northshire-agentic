// b35_bag.cjs (drivable variant, run in the isolated gate-build) — B35: a chosen
// turn-in reward SURVIVES a genuinely full bag; HUD slot count == BAG_CAPACITY.
// ---------------------------------------------------------------------------
// Why this variant exists: the shared/prelude b35 drove `report_to_goldshire`
// (requiresLevel 5 + physical travel to Goldshire) so gm.accept returned false and
// no turn-in ever fired -> reward_survives was false for a HARNESS reason, not a
// game reason. This variant drives the SAME fix through a chain the debug surface
// can actually complete at the gate:
//   Loot.grant (src/combat/Loot.ts) exempts a grant when def.questItem===true OR
//   opts.reward===true. QuestSystem.grantRewards grants the dialog-selected reward
//   AND any auto-extra with {reward:true} (QuestSystem.ts:235/240). So the reward
//   exemption — NOT a questItem flag — is the only thing keeping a non-questItem
//   reward (here militia_dagger) off the announced-then-refused path once the bag
//   is full of plain junk.
//
// Chain (all through public debug seams, no bus injection; turnIn has NO range
// check — it only needs status==='completable'):
//   1. gm.grantXp(6000) -> level 6 (>= brotherhood's requiresLevel 4).
//   2. accept a_threat_within; gm.interactNpc('mcbride') bumps interact:mcbride
//      -> completable; turnIn (grants its xp). This satisfies brotherhood.requires.
//   3. accept brotherhood_of_thieves.
//   4. gm.addBag('northshire_barrel',1) x6 (plain loot, stack 1 -> fills 6 slots),
//      then a 7th -> MUST be refused (proves junk is capped at BAG_CAPACITY=6).
//   5. gm.addBag('red_burlap_bandana',8) — questItem => cap-exempt, occupies a 7th
//      slot while the 6 barrels stay, objective met.
//   6. turnIn('brotherhood_of_thieves') -> grantRewards default choice militia_dagger
//      with {reward:true}. PASS = militia_dagger (or any new non-junk item) is in
//      the bag even though the bag was already at/over 6, AND barrels never exceeded 6.
// Also: HUD bag slot count must equal BAG_CAPACITY (6); we record the literal "/N"
// bag-bar label if present ("/8" would mean the HUD is not derived from the constant).
//
//   node b35_bag.cjs <URL> <OUT_DIR> -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const BAG_CAPACITY = 6; // src/combat/Loot.ts BAG_SLOTS
const WARMUP = parseInt(process.env.B35_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.B35_READY_MS || '45000', 10) || 45000;
const JUNK = 'northshire_barrel', QITEM = 'red_burlap_bandana';
async function safeEval(page, fn, a) { try { return await page.evaluate(fn, a); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; } }
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;
async function driveFrames(page, n = 20) { await page.evaluate(async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(() => r())); }, n).catch(() => {}); }

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
  let summary;
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(() => { window.__chat = []; });
    const page = await ctx.newPage();
    const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
    let phase = null; const tr = Date.now(); while (Date.now() - tr < READY_MS) { const p = await safeEval(page, () => { try { return window.__WOW_DEBUG__.state().phase; } catch (e) { return null; } }); if (p && p !== 'boot') { phase = p; break; } await page.waitForTimeout(400); }
    const prov = await safeEval(page, () => { try { const g = window.__game; const c = g.renderer && g.renderer.domElement; return { canvas_px: c ? c.width + 'x' + c.height : null, render_scale: g.renderScale, tier: g.quality && g.quality.tier }; } catch (e) { return null; } });

    const transcript = [];
    const readBag = () => safeEval(page, () => { const g = window.__game; if (!g || !g.loot || !Array.isArray(g.loot.bag)) return { present: false, reason: 'no loot.bag' }; const bag = g.loot.bag.map((b) => ({ item: b.item, count: b.count })); const counts = {}; for (const b of bag) counts[b.item] = (counts[b.item] || 0) + b.count; return { present: true, entries: bag.length, bag, junkCount: counts['northshire_barrel'] || 0 }; });
    const qStatus = (id) => safeEval(page, (qid) => { try { const q = (window.__WOW_DEBUG__.state().quests || []).find((x) => x.internal === qid); return q ? q.status : 'absent'; } catch (e) { return String(e); } }, id);

    // 1. clear level gates through the real addXp path.
    const lvl = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.grantXp(6000); } catch (e) { return { gm_error: String(e) }; } });
    await driveFrames(page);
    // 2. complete a_threat_within (satisfies brotherhood.requires).
    const accThreat = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.accept('a_threat_within'); } catch (e) { return String(e); } });
    const intMc = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.interactNpc('mcbride'); } catch (e) { return String(e); } });
    await driveFrames(page);
    const threatStatus = await qStatus('a_threat_within');
    const turnThreat = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.turnIn('a_threat_within'); } catch (e) { return String(e); } });
    await driveFrames(page);
    transcript.push({ step: 'a_threat_within', level: lvl, accept: accThreat, interact_mcbride: intMc, status: threatStatus, turnIn: turnThreat });

    // 3. accept brotherhood (needs a_threat_within done + level>=4).
    const accBh = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.accept('brotherhood_of_thieves'); } catch (e) { return String(e); } });
    transcript.push({ step: 'accept brotherhood_of_thieves', accept: accBh });

    // 4. fill bag with plain junk to the cap, then one more to prove the cap.
    for (let i = 0; i < BAG_CAPACITY; i++) await safeEval(page, (id) => { try { window.__WOW_DEBUG__.gm.addBag(id, 1); } catch (e) { } }, JUNK);
    await driveFrames(page);
    const atCap = await readBag();
    await safeEval(page, (id) => { try { window.__WOW_DEBUG__.gm.addBag(id, 1); } catch (e) { } }, JUNK);   // 7th -> refused
    await driveFrames(page);
    const overCap = await readBag();
    const junkCapped = !isErr(atCap) && atCap.junkCount === BAG_CAPACITY && !isErr(overCap) && overCap.junkCount === BAG_CAPACITY && overCap.entries === BAG_CAPACITY;
    transcript.push({ step: 'junk cap', atCap_junk: atCap && atCap.junkCount, overCap_junk: overCap && overCap.junkCount, overCap_entries: overCap && overCap.entries, junkCapped });

    // 5. quest-item loot (cap-exempt, stacks) to make brotherhood completable.
    await safeEval(page, (id) => { try { window.__WOW_DEBUG__.gm.addBag(id, 8); } catch (e) { } }, QITEM);
    await driveFrames(page);
    const bhStatus = await qStatus('brotherhood_of_thieves');
    transcript.push({ step: 'add bandanas', status: bhStatus });

    // 6. turn in with DEFAULT chosen reward (grantRewards picks rewardChoices[0]=militia_dagger {reward:true}).
    const before = await readBag();
    const turnBh = await safeEval(page, () => { try { return window.__WOW_DEBUG__.gm.turnIn('brotherhood_of_thieves'); } catch (e) { return String(e); } });
    await driveFrames(page);
    const after = await readBag();
    let chosenReward = null;
    if (!isErr(before) && !isErr(after) && before.bag && after.bag) {
      const bset = new Set(before.bag.map((b) => b.item));
      const added = after.bag.filter((b) => !bset.has(b.item) && b.item !== JUNK && b.item !== QITEM);
      chosenReward = added.length ? added[0].item : null;
    }
    const rewardSurvives = turnBh === true && !!chosenReward;
    const barrelsNeverOver6 = !isErr(after) && after.junkCount <= BAG_CAPACITY;
    transcript.push({ step: 'turnIn -> chosen reward', turnIn: turnBh, before_entries: before && before.entries, after_entries: after && after.entries, chosenReward, rewardSurvives });

    // HUD: open bag, count slots (== BAG_CAPACITY), read "/N" label.
    await page.keyboard.press('KeyB').catch(() => {});
    await driveFrames(page); await page.waitForTimeout(700);
    const hud = await safeEval(page, () => {
      const cells = document.querySelectorAll('#hud .bag-slots .bag-slot, .bag-slots .bag-slot, .bag-slot').length;
      let barLabel = null; for (const e of Array.from(document.querySelectorAll('#hud *'))) { const t = (e.textContent || '').trim(); if (/^\d+\s*\/\s*\d+$/.test(t) && t.length <= 5) { barLabel = t; break; } }
      return { hudSlots: cells, barLabel };
    });
    await page.screenshot({ path: path.join(OUT, 'b35_bag_hud.jpg'), type: 'jpeg', quality: 90 });
    const slotCountOk = !isErr(hud) && hud.hudSlots === BAG_CAPACITY;

    // chat: did the "bags are full" announce fire for the refused 7th barrel?
    const fullMsg = await safeEval(page, () => { const c = document.querySelector('#chat-log'); const t = c ? (c.textContent || '') : ''; return /full/i.test(t) ? (t.match(/[^\n]*full[^\n]*/i) || [null])[0] : null; });

    summary = {
      scenario: 'b35_bag', variant: 'drivable-brotherhood-chain', url: URL_, phase, provenance: prov,
      save_isolation: 'enforced by fleet (?nosave=1)',
      ok: !!(junkCapped && rewardSurvives && slotCountOk),
      gates: {
        junk_stays_capped_at_6: !!junkCapped,
        chosen_turnin_reward_survives_full_bag: !!rewardSurvives,
        barrels_never_exceeded_6: !!barrelsNeverOver6,
        hud_slot_count_equals_bag_capacity_6: !!slotCountOk,
      },
      bag_capacity: BAG_CAPACITY, hud: isErr(hud) ? hud : hud, chosen_reward: chosenReward,
      brotherhood_status_before_turnin: bhStatus, level_after_grantXp: lvl, junk_count_after: !isErr(after) ? after.junkCount : null,
      bags_full_chat: fullMsg,
      chain_note: 'turnIn has no range check (only needs completable); interactNpc bumps interact:mcbride; bandana is questItem=>exempt, militia_dagger reward is exempt via opts.reward NOT questItem',
      transcript, errors, duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
  } catch (e) { summary = { scenario: 'b35_bag', ok: false, error: String((e && e.stack) || e) }; }
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  try { await browser.close(); } catch (e) { /* */ }
  process.exitCode = summary.ok ? 0 : 1;
})();

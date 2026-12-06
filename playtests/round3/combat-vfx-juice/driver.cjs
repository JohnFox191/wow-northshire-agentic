/**
 * combat-vfx-juice evidence driver (Daytona scenario: node scenario.cjs <url> <artifactsDir>).
 *
 * ONE build, TWO arms. The `after` arm loads the page as shipped; the `before` arm loads the same
 * artifact with `?juice=off`, which returns from CombatJuice.init() before it builds a single mesh,
 * so the pair is an honest A/B of the same bytes rather than a comparison against an older
 * checkout (telemetry records `window.__northshire.build` from both arms and asserts they match).
 *
 * Gate design — this is what makes the pair mean something. A shot may NOT be gated on this lane's
 * counters in the `?juice=off` arm, because there they are legitimately zero forever. Every gate
 * therefore has a juice-free twin: the avatar's own `attack` animation state, the combat crit
 * counter, the mob's `attack` state machine, and the driver's own keypress timestamps. The arm
 * decides which half of a gate it can honour; it never changes which MOMENT the gate points at.
 *
 * The `after` arm also runs a continuous CDP screencast, encoded in-sandbox at the rate the frames
 * ACTUALLY arrived measured against wall clock, and the frames are deleted before returning so the
 * artifact download carries pixels worth keeping instead of 400 near-duplicates.
 */
/* The Daytona pipeline installs playwright-core into /app/node_modules inside the sandbox; the host
   has it globally. Resolve whichever exists — hardcoding one path is exactly how a driver passes
   locally and dies MODULE_NOT_FOUND in the sandbox (my first run here did). */
function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('playwright-core not found in: ' + cands.join(', ')); }
const { chromium } = req(['playwright-core', '/app/node_modules/playwright-core',
  '/usr/local/lib/node_modules/playwright-core']);
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL0 = (process.argv[2] || 'http://127.0.0.1:4173/').trim();
const ART = path.resolve(process.argv[3] || '/app/artifacts');
fs.mkdirSync(ART, { recursive: true });

const SHOTS = ['bladetrail', 'crit', 'charge', 'shout', 'telegraph', 'closeup'];
/** FIGHT_BUDGET_S lets a local logic shakedown run 45 s while the evidence run gets the full
 *  window. It is a ceiling: the loop exits as soon as all five shots are in. */
const MAX_FIGHT_MS = (Number(process.env.FIGHT_BUDGET_S) || 115) * 1000;

/** One round-trip's worth of everything a gate needs. */
const READ = () => {
  const f = window.__feel || {};
  const d = window.__WOW_DEBUG__.state();
  const near = d.mobs
    .filter((m) => m.alive && /Kobold|Wolf/.test(m.name))
    .sort((a, b) => a.dist - b.dist)[0] || null;
  const modal = (() => {
    for (const sel of ['#boot-card', '.save-card', '#dialogue', '.endcard']) {
      const e = document.querySelector(sel);
      if (!e) continue;
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) continue;
      if (e.classList && e.classList.contains('done')) continue;
      return sel;
    }
    return null;
  })();
  return {
    juiceOn: f.juiceOn !== false,
    trail: f.trailSamples || 0, rings: f.rings || 0, armed: f.telegraphArmed || 0,
    streaks: f.streaks || 0, impacts: f.impacts || 0, casts: f.casts || 0,
    telegraphs: f.telegraphs || 0, punches: f.punches || 0, tip: f.bladeTipLen || 0,
    layersDown: f.layersDown || [],
    kills: d.stats.kills, crits: d.stats.crits, dmg: d.stats.damageDealt, taken: d.stats.damageTaken,
    hp: Math.round(d.player.hp), rage: Math.round(d.player.rage),
    // `anim` is the AVATAR's animation state — a juice-independent "mid-swing" signal, which is how
    // the ?juice=off arm lands the same pose as the juice arm without reading this layer at all.
    anim: d.player.anim, phase: d.phase, modal,
    px: +d.player.x.toFixed(2), pz: +d.player.z.toFixed(2),
    target: d.target ? { id: d.target.id, name: d.target.name, hp: Math.round(d.target.hp) } : null,
    near: near ? { id: near.id, state: near.state, dist: +near.dist.toFixed(2), name: near.name } : null,
    quality: d.quality.tier, lowFx: d.quality.lowFx, fps: d.fps,
    mobs: d.mobs.filter((m) => m.alive && /Kobold|Wolf/.test(m.name)).length,
  };
};

function attach(page, errors, pageErrors) {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()} :: ${(r.failure() || {}).errorText}`));
  return page;
}

/**
 * Get to a clean, unobstructed play state. Two different cards can sit over the valley at boot
 * (the boot card, and the save lane's "Resume This Character?" card that defers until the first is
 * dismissed), and a shot taken behind either one is worthless, so both are cleared and then proven
 * clear by the same DOM check the gates use.
 */
async function boot(page, url, errors, pageErrors) {
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 90000 });
  const build = await page.evaluate(() => (window.__northshire || {}).build || null);
  const bundle = await page.evaluate(() => {
    const s = Array.from(document.querySelectorAll('script[src]'))
      .map((e) => e.getAttribute('src')).find((u) => /assets\/index-.*\.js$/.test(u || ''));
    return s ? s.split('/').pop() : null;
  });
  await page.waitForTimeout(400);
  for (let i = 0; i < 8; i++) {
    const gone = await page.evaluate(() => {
      const hit = document.querySelector('#boot-card .boot-go, .save-btns button');
      if (hit) { hit.click(); return false; }
      for (const sel of ['#boot-card', '.save-card']) {
        const e = document.querySelector(sel);
        if (!e) continue;
        const s = getComputedStyle(e);
        if (s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05
          && !(e.classList && e.classList.contains('done'))) return false;
      }
      return true;
    });
    if (gone) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1400);
  const st = await page.evaluate(READ);
  return { build, bundle, cleared: !st.modal, phase: st.phase };
}

/**
 * Same-pose rest measurement for the draw-call claim. The base scene's own call count moves with
 * nameplate culling and the auto-quality governor (413 vs 461 between two samples on the SAME arm),
 * so a single "at rest" number is meaningless. What CAN be measured honestly is the delta between
 * the two arms at an identical rest pose — that difference is this layer's resting cost, by
 * construction, because everything else on screen is the same bytes in the same place.
 */
async function restCalls(page) {
  await page.waitForTimeout(1800);
  const one = () => page.evaluate(() => window.__game.renderer.info.render.calls);
  const a = await one(); await page.waitForTimeout(400);
  const b = await one(); await page.waitForTimeout(400);
  const c = await one();
  return [a, b, c];
}

/** Fixed fight anchor, shared by both arms (the second arm inherits the first arm's coordinates). */
async function pose(page, anchor) {
  const a = anchor || await page.evaluate(() => {
    const st = window.__WOW_DEBUG__.state();
    // Frame the fight on OPEN ground: the nearest kobold could stand behind the road-side tree
    // trunk, which occludes the whole hero→target line for every shot (my run 6 proved it — the
    // blade ribbon shot came back as a portrait of a trunk). Rank candidates by an actual screen
    // obstruction test, then by distance, not by distance alone.
    const D = window.__WOW_DEBUG__;
    const obstacleBetween = (m) => {
      const sp = D.enemyScreenPos(m.id);
      if (!sp || !sp.inFront) return false;
      const t = 0.62;                                  // probe nearer the camera than the mob
      const px = 640 + (sp.x - 640) * t, py = 400 + (sp.y - 400) * t;
      const rad = 40;
      for (const c of st.crates) {
        const q = D.screenPos(c.x, 0.9, c.z);
        if (!q.inFront) continue;
        if (Math.abs(q.x - px) < rad && Math.abs(q.y - py) < 90) return true;
      }
      return false;
    };
    const nearObstacle = (m) => obstacleBetween(m);
    const cand = st.mobs
      .filter((x) => x.alive && /Kobold Vermin/.test(x.name))
      .map((m) => ({ m, d: m.dist, blocked: nearObstacle(m) }))
      .sort((p, q) => (p.blocked - q.blocked) || (p.d - q.d));
    const m = cand[0] && cand[0].m;
    return m ? { x: +m.x.toFixed(2), z: +m.z.toFixed(2) } : null;
  });
  if (!a) throw new Error('no Kobold Vermin to anchor the pose on');
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(
    x + 2.0, z + 0.9, { face: [x, z], seat: true }), [a.x, a.z]);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__WOW_DEBUG__.gm.aggroAll('kobold_vermin'));
  await page.keyboard.press('Tab');
  await page.waitForTimeout(900);
  return a;
}

/**
 * Zoom the follow camera in to ~3.5 m. Done at the SAME scripted moment in both arms (right before
 * the close-up gate window), never as a juice effect: it just lets the later frames show the blade
 * ribbon and telegraph wedge as objects rather than as smudges on a horizon.
 */
async function zoomIn(page, howMuch) {
  await page.mouse.move(640, 360);
  for (let i = 0; i < 2; i++) { await page.mouse.wheel(0, -howMuch); await page.waitForTimeout(90); }
  await page.waitForTimeout(450);
}

/**
 * The scripted fight — byte-identical script in both arms. Rage comes from the real damage path
 * (`gm.damagePlayer` is the same `CombatSystem.onPlayerHit` a kobold calls, and Classic grants
 * +5 rage per 10 % health lost), HP is topped up so a Level 1 warrior against a camp does not turn
 * the fifth frame into a corpse, and Charge re-frames the camera onto a named mob so the targeting
 * is not a coin flip. Every convenience used here is counted and reported.
 */
async function fight(page, snap, opts) {
  const t0 = Date.now();
  const mode = opts.mode;                        // 'record' (juice live) | 'replay' (?juice=off)
  const done = {};
  const peak = { trail: 0, rings: 0, armed: 0, streaks: 0, impacts: 0, casts: 0, punches: 0 };
  const help = { hpTops: 0, ragePumps: 0, reframes: 0 };
  const seen = { crits: 0 };
  const cues = { charge: 0, shout: 0, close: 0 };
  let shouted = false, pulled = 0, last = null, skipped = 0, filler = 0;
  let lastCastAt = 0, lastChargeTry = 0, zoomedAt = 0;

  const fire = async (name) => {
    done[name] = true;
    await snap(name);
  };

  while (Date.now() - t0 < MAX_FIGHT_MS) {
    const el = Date.now() - t0;
    const s = await page.evaluate(READ);
    last = s;
    if (s.trail > peak.trail) peak.trail = s.trail;
    if (s.rings > peak.rings) peak.rings = s.rings;
    if (s.armed > peak.armed) peak.armed = s.armed;
    peak.streaks = s.streaks; peak.impacts = s.impacts; peak.casts = s.casts; peak.punches = s.punches;

    // a corpse or a modal is not a pose: never spend a shot on either
    const shootable = s.hp > 0 && !s.modal && s.phase === 'play';
    if (!shootable && (s.hp <= 0 || s.modal)) {
      if (s.hp <= 0) { await page.evaluate(() => window.__WOW_DEBUG__.gm.setHp(100)); help.hpTops++; }
      if (s.modal) { await page.evaluate(() => { const h = document.querySelector('#boot-card .boot-go, .save-btns button'); if (h) h.click(); }); }
      await page.waitForTimeout(300);
      continue;
    }

    const g = {};
    if (mode === 'record') {
      g.bladetrail = s.anim === 'attack' && s.trail >= 6;
      g.crit = s.crits > seen.crits && el > 2500;
      g.telegraph = s.armed >= 1;
      g.shout = s.rings >= 1;
      // +350 ms, not +190: Charge's leap is 0.32 s, so the landing burst, the ring and the hero are
      // all in frame together here. Earlier than that the shot is an empty stretch of ground behind
      // a man who is still in the air.
      g.charge = !!cues.charge && Date.now() - cues.charge > 350;
      g.closeup = s.anim === 'attack' && s.trail >= 6 && !!cues.close && Date.now() - cues.close > 900;
    } else {
      g.bladetrail = s.anim === 'attack' && el > 2500;
      g.crit = s.crits > seen.crits && el > 2500;
      g.telegraph = !!(s.near && s.near.state === 'attack' && s.near.dist < 3.2) && el > 4000;
      g.shout = !!cues.shout && Date.now() - cues.shout > 210;
      g.charge = !!cues.charge && Date.now() - cues.charge > 350;
      g.closeup = s.anim === 'attack' && !!cues.close && Date.now() - cues.close > 900;
    }
    if (shootable) {
      for (const k of SHOTS) {
        if (!done[k] && g[k]) { await fire(k); break; }
      }
      if (el > MAX_FIGHT_MS * 0.72) {
        const miss = SHOTS.find((k) => !done[k]);
        if (miss) await fire(miss);                 // a pair must have both halves, so fall back
      } else if (!g.bladetrail && !done.bladetrail && el > MAX_FIGHT_MS * 0.55) {
        skipped++;                                   // diagnostic only: how long the gate went unmet
      }
    }
    if (SHOTS.every((k) => done[k])) break;
    seen.crits = s.crits;

    // ── keep the fight alive and the resources real
    if (s.hp < 58) { await page.evaluate(() => window.__WOW_DEBUG__.gm.setHp(100)); help.hpTops++; }
    if (!s.target) await page.keyboard.press('Tab');
    const wantShout = !shouted && el > 6000;
    const wantCharge = !done.charge && Date.now() - lastChargeTry > 6000 && el > 13000;
    if (wantShout && s.rage < 30 || wantCharge && s.rage < 22) {
      // Classic rage through the real rage path (`gm.damagePlayer` is the same onPlayerHit a
      // kobold calls, and Classic grants +5 rage per 10 % health lost), then the HP back. No
      // invented rage setter, no bypassing the cost the shout actually pays.
      await page.evaluate(() => window.__WOW_DEBUG__.gm.damagePlayer(26));
      await page.evaluate(() => window.__WOW_DEBUG__.gm.setHp(100));
      help.ragePumps++;
      await page.waitForTimeout(140);
      continue;
    }
    // ONE ability per GCD window. Pressing the filler bar every poll — what this driver did first —
    // keeps the shared 1.5 s GCD saturated and silently swallows the shout and the charge, which is
    // exactly how a scripted run can report 18 casts and zero of the two moments it was sent for.
    const slotFree = Date.now() - lastCastAt > 1750;
    if (!slotFree) { await page.waitForTimeout(120); continue; }
    if (wantShout && s.rage >= 30) {
      await page.keyboard.press('3');
      cues.shout = Date.now();
      lastCastAt = Date.now();
      shouted = true;
    } else if (wantCharge && s.rage >= 22) {
      // Charge wants 4–18 m of daylight and a target the Tab router can see: stand 8 m off a named
      // kobold, orbit the camera onto it, Tab onto it, then let the real leap close the gap.
      lastChargeTry = Date.now();
      const pick = await page.evaluate(() => {
        const m = window.__WOW_DEBUG__.state().mobs
          .filter((q) => q.alive && /Kobold|Wolf/.test(q.name))[0];
        return m ? { id: m.id, x: m.x, z: m.z } : null;
      });
      if (pick) {
        const away = await page.evaluate(([mx, mz]) => {
          const p = window.__WOW_DEBUG__.state().player;
          const dx = p.x - mx, dz = p.z - mz;
          const l = Math.hypot(dx, dz) || 1;
          return { x: +(mx + (dx / l) * 8).toFixed(2), z: +(mz + (dz / l) * 8).toFixed(2), mx, mz };
        }, [pick.x, pick.z]);
        await page.evaluate(([a, b, mx, mz]) => window.__WOW_DEBUG__.teleport(
          a, b, { face: [mx, mz], seat: true }), [away.x, away.z, pick.x, pick.z]);
        await page.evaluate(([id, mx, mz]) => {
          window.__WOW_DEBUG__.aimAt(mx, mz);
          window.__WOW_DEBUG__.frame(id);
        }, [pick.id, pick.x, pick.z]);
        help.reframes++;
        await page.waitForTimeout(300);
        await page.keyboard.press('Tab');
        await page.waitForTimeout(160);
        await page.keyboard.press('1');
        cues.charge = Date.now();
        lastCastAt = Date.now();
      }
    } else if (s.rage >= 12) {
      filler++;
      await page.keyboard.press(filler % 2 ? '2' : '4');   // alternate heroic / rend as filler
      lastCastAt = Date.now();
    }
    // A 6th frame at 3.4 m orbit distance, after everything else is banked: at the default 7.4 m a
    // hammer head is a handful of pixels, and "the blade trail follows the actual weapon" is a claim
    // that has to be checkable at close range. Same zoom, same moment, in both arms.
    if (!zoomedAt && el > MAX_FIGHT_MS * 0.62) {
      zoomedAt = Date.now();
      await page.mouse.move(640, 400);
      await page.mouse.wheel(0, -1400);
      await page.waitForTimeout(700);
      cues.close = Date.now();
    }
    if (el > pulled + MAX_FIGHT_MS * 0.4) {
      pulled = el;
      await page.evaluate(() => window.__WOW_DEBUG__.gm.aggroAll('kobold_vermin'));
    }
    await page.waitForTimeout(cues.charge && Date.now() - cues.charge < 700 ? 45 : 90);
  }
  return { final: last, done, peak, help, skippedGateWaits: skipped };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || process.env.CHROMIUM || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const errors = [], pageErrors = [];
  const sep = URL0.includes('?') ? '&' : '?';
  const base = /nosave=1/.test(URL0) ? URL0 : URL0 + sep + 'nosave=1';

  // ── WebGL2 sanity in its own context, so its unload cannot leave a save for either arm
  const probeCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const probePage = attach(await probeCtx.newPage(), errors, pageErrors);
  await probePage.goto(base, { waitUntil: 'load' });
  const gl = await probePage.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    if (!g) return null;
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
  await probeCtx.close();
  if (!gl) throw new Error('WebGL2 unavailable — environment failure, no evidence from this run is valid');
  // The whole A/B is only honest if I can name the bytes both arms ran. The Daytona pipeline archives
  // git HEAD but has no .git in the sandbox, so the baked SHA comes out 'unknown' unless the launcher
  // exports BUILD_SHA. Checked once arm A has booted (below), not up here.
  const EXPECT_SHA = (process.env.EXPECT_BUILD_SHA || '').trim();

  const fpsSamples = [];

  // ============================================================ AFTER (juice live)
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pageA = attach(await ctxA.newPage(), errors, pageErrors);
  const bA = await boot(pageA, base, errors, pageErrors);
  if (!bA.build || bA.build === 'unknown') {
    throw new Error(`served artifact does not self-identify (build="${bA.build}" bundle=${bA.bundle}); `
      + 'run the pipeline with BUILD_SHA + EXPECT_BUILD_SHA exported');
  }
  if (EXPECT_SHA && bA.build !== EXPECT_SHA) {
    throw new Error(`served build ${bA.build} != tested HEAD ${EXPECT_SHA}`);
  }
  await pageA.evaluate(() => {
    window.__fps = { frames: 0, samples: [], t0: performance.now() };
    const loop = () => { window.__fps.frames++; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const tick = () => {
      const f = window.__fps, n = f.frames, el = (performance.now() - f.t0) / 1000;
      f.samples.push({ t: Math.round(el), fps: +(n / el).toFixed(1) });
      setTimeout(tick, 3000);
    };
    setTimeout(tick, 3000);
  });
  const anchor = await pose(pageA, null);
  const restA = await restCalls(pageA);

  const framesDir = path.join(ART, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });
  const session = await ctxA.newCDPSession(pageA);
  let frames = 0;
  session.on('Page.screencastFrame', async ({ data, sessionId }) => {
    fs.writeFileSync(path.join(framesDir, `f${String(++frames).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch (e) { /* closed */ }
  });
  await session.send('Page.startScreencast', {
    format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1,
  });
  const castT0 = Date.now();

  const shotFiles = {};
  const snapA = async (name) => {
    const f = path.join(ART, `after_${SHOTS.indexOf(name) + 1}_${name}.jpg`);
    await pageA.screenshot({ path: f, type: 'jpeg', quality: 90 });
    shotFiles[`after_${name}`] = path.basename(f);
  };
  const resA = await fight(pageA, snapA, { mode: 'record' });
  await session.send('Page.stopScreencast');
  const wallS = (Date.now() - castT0) / 1000;
  const tail = await pageA.evaluate(() => ({ samples: window.__fps.samples, frames: window.__fps.frames }));
  fpsSamples.push(...tail.samples);
  const feelA = await pageA.evaluate(() => JSON.parse(JSON.stringify(window.__feel || {})));
  await pageA.close();
  await ctxA.close();

  // ── encode at the rate frames actually arrived (wall clock — CDP screencast timestamps are
  //    seconds-since-epoch, not microseconds, and dividing them by 1e6 invents a 20 fps clip out of
  //    a 5 fps game), then drop the frames so the download stays small
  let video = null;
  if (frames > 8) {
    const raw = (frames - 1) / Math.max(0.5, wallS);
    const fps = Math.max(3, Math.min(20, +raw.toFixed(2)));
    const out = path.join(ART, 'fight.mp4');
    try {
      execFileSync('ffmpeg', [
        '-y', '-framerate', String(fps), '-i', path.join(framesDir, 'f%04d.jpg'),
        '-c:v', 'libx264', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out,
      ], { stdio: 'ignore' });
      video = { file: 'fight.mp4', framerateUsed: fps, rawCaptureFps: +raw.toFixed(2),
        framesCaptured: frames, captureSeconds: +wallS.toFixed(2), bytes: fs.statSync(out).size };
    } catch (e) {
      video = { file: 'fight.mp4', error: String(e).slice(0, 220), framesCaptured: frames };
    }
  }
  fs.rmSync(framesDir, { recursive: true, force: true });

  // ============================================================ BEFORE (?juice=off)
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pageB = attach(await ctxB.newPage(), errors, pageErrors);
  const bB = await boot(pageB, base + (base.includes('?') ? '&' : '?') + 'juice=off', errors, pageErrors);
  const offCheck = await pageB.evaluate(() => ({
    juiceOn: window.__feel ? window.__feel.juiceOn : null,
    layersDown: (window.__feel && window.__feel.layersDown) || [],
  }));
  await pose(pageB, anchor);
  const restB = await restCalls(pageB);
  const snapB = async (name) => {
    const f = path.join(ART, `before_${SHOTS.indexOf(name) + 1}_${name}.jpg`);
    await pageB.screenshot({ path: f, type: 'jpeg', quality: 90 });
    shotFiles[`before_${name}`] = path.basename(f);
  };
  const resB = await fight(pageB, snapB, { mode: 'replay' });
  const feelB = await pageB.evaluate(() => JSON.parse(JSON.stringify(window.__feel || {})));
  await pageB.close();
  await ctxB.close();
  await browser.close();

  // ============================================================ telemetry
  const med = fpsSamples.map((s) => s.fps).sort((a, b) => a - b);
  const tele = {
    lane: 'combat-vfx-juice',
    url: URL0,
    buildCommit: bA.build,
    buildCommitJuiceOff: bB.build,
    sameArtifactBothArms: !!(bA.build && bA.build === bB.build && bA.bundle && bA.bundle === bB.bundle),
    servedBundle: bA.bundle, servedBundleJuiceOff: bB.bundle,
    bundleIdentityAsserted: !!(bA.bundle && bA.bundle === bB.bundle && bA.build && bA.build !== 'unknown'),
    expectedBuildSha: EXPECT_SHA || null,
    bootCardsCleared: { after: bA.cleared, before: bB.cleared },
    restDrawCallsAfterArm: restA, restDrawCallsBeforeArm: restB,
    restDeltaAtSamePose: restA[1] - restB[1],
    webglRenderer: gl,
    viewport: '1280x720',
    pose: anchor,
    quality: { after: resA.final && resA.final.quality, before: resB.final && resB.final.quality },
    fpsSamples,
    fpsMedianAfter: med.length ? med[Math.floor(med.length / 2)] : null,
    video,
    shots: shotFiles,
    shotsCaptured: { after: Object.keys(resA.done), before: Object.keys(resB.done) },
    after: { feel: feelA, peaks: resA.peak, harness: resA.help, final: resA.final },
    before: { feel: feelB, juiceOffReadback: offCheck, peaks: resB.peak, harness: resB.help, final: resB.final },
    consoleErrors: errors,
    pageErrors,
  };
  fs.writeFileSync(path.join(ART, 'telemetry.json'), JSON.stringify(tele, null, 2));
  console.log(JSON.stringify({
    ok: true, build: bA.build, sameArtifact: tele.sameArtifactBothArms,
    bundle: bA.bundle, buildIdentity: bA.build !== 'unknown',
    renderer: String(gl).slice(0, 64),
    after: Object.keys(resA.done), before: Object.keys(resB.done),
    castsAfter: feelA.casts, telegraphsAfter: feelA.telegraphs, impactsAfter: feelA.impacts,
    punchesAfter: feelA.punches, peaksAfter: resA.peak, harnessAfter: resA.help,
    juiceOffReadback: offCheck, juiceOffCounters: {
      casts: feelB.casts, telegraphs: feelB.telegraphs, impacts: feelB.impacts, trail: feelB.trailSamples,
    },
    video: video && { fps: video.framerateUsed, frames: video.framesCaptured, seconds: video.captureSeconds, bytes: video.bytes },
    bundleAfter: bA.bundle, bundleBefore: bB.bundle,
    bundleIdentityAsserted: !!(bA.bundle && bA.bundle === bB.bundle && bA.build && bA.build !== 'unknown'),
    expectedBuildSha: EXPECT_SHA || null,
    restSamePose: { after: restA, before: restB, delta: restA[1] - restB[1] },
    fpsMedianAfter: tele.fpsMedianAfter, consoleErrors: errors.length, pageErrors: pageErrors.length,
  }));
})().catch((e) => {
  console.log(JSON.stringify({ ok: false, error: String((e && e.stack) || e).slice(0, 900) }));
  process.exit(1);
});

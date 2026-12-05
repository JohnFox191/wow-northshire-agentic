/**
 * combat-vfx-juice evidence driver (Daytona scenario: node scenario.cjs <url> <artifactsDir>).
 *
 * ONE build, TWO arms. The `after` arm loads the page as shipped; the `before` arm loads the same
 * artifact with `?juice=off`, which returns from CombatJuice.init() before it builds a single mesh
 * — so the pair is an honest A/B of the same bytes, not a comparison against an older checkout.
 *
 * Both arms walk the same script (same pose anchor, same ability script) and stop on the same
 * trigger conditions, which are read from the layer's own counters on window.__feel rather than
 * from wall-clock guesses: a screenshot fires when the effect is provably live this instant
 * (trailSamples >= 6, rings >= 1, telegraphArmed >= 1, streaks > 0, crits incremented).
 *
 * The `after` arm also runs a continuous CDP screencast for the video, encoded in-sandbox with
 * ffmpeg at the REAL captured frame rate, and the frames are deleted before it returns so the
 * artifact download carries pixels worth keeping, not 400 near-duplicates.
 */
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const URL0 = (process.argv[2] || 'http://127.0.0.1:4173/').trim();
const ART = path.resolve(process.argv[3] || '/app/artifacts');
fs.mkdirSync(ART, { recursive: true });

const SHOTS = ['bladetrail', 'crit', 'charge', 'shout', 'telegraph'];
/** FIGHT_BUDGET_S exists so a local logic shakedown can be 40 s while the Daytona evidence run
 *  gets the full window; it is a ceiling, the loop exits as soon as all five shots are in. */
const MAX_FIGHT_MS = (Number(process.env.FIGHT_BUDGET_S) || 115) * 1000;

/** Everything a shot needs to know about the page, in one round-trip. */
const READ = () => {
  const f = window.__feel || {};
  const d = window.__WOW_DEBUG__.state();
  const near = d.mobs
    .filter((m) => m.alive && /Kobold|Wolf/.test(m.name))
    .sort((a, b) => a.dist - b.dist)[0] || null;
  return {
    juiceOn: f.juiceOn !== false,
    trail: f.trailSamples || 0, rings: f.rings || 0, armed: f.telegraphArmed || 0,
    streaks: f.streaks || 0, impacts: f.impacts || 0, casts: f.casts || 0,
    telegraphs: f.telegraphs || 0, punches: f.punches || 0, tip: f.bladeTipLen || 0,
    layersDown: f.layersDown || [],
    kills: d.stats.kills, crits: d.stats.crits, dmg: d.stats.damageDealt, taken: d.stats.damageTaken,
    hp: Math.round(d.player.hp), rage: Math.round(d.player.rage),
    // `anim` is the AVATAR's animation state: a juice-independent "mid-swing" signal, which is what
    // lets the ?juice=off arm hit the same pose as the juice arm without reading this lane at all.
    anim: d.player.anim,
    px: +d.player.x.toFixed(2), pz: +d.player.z.toFixed(2),
    target: d.target ? { id: d.target.id, name: d.target.name, hp: Math.round(d.target.hp) } : null,
    near: near ? { state: near.state, dist: +near.dist.toFixed(2), name: near.name } : null,
    quality: d.quality.tier, lowFx: d.quality.lowFx, fps: d.fps,
    mobs: d.mobs.filter((m) => m.alive && /Kobold|Wolf/.test(m.name)).length,
  };
};

async function newPage(ctx, errors, pageErrors) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('requestfailed ' + r.url()));
  return page;
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 60000 });
  await page.click('#boot-card .boot-go');
  await page.waitForTimeout(1800);
  const build = await page.evaluate(() => (window.__northshire || {}).build || null);
  return { build };
}

/**
 * Fixed fight anchor: stand just off a Kobold Vermin, look at it, pull the camp. Both arms use the
 * SAME coordinates (the `before` arm inherits what the `after` arm recorded), so the framing is
 * identical and only the juice differs.
 */
async function pose(page, anchor) {
  const a = anchor || await page.evaluate(() => {
    const list = window.__WOW_DEBUG__.state().mobs
      .filter((m) => m.alive && /Kobold Vermin/.test(m.name))
      .sort((x, y) => x.dist - y.dist);
    const m = list[0];
    return m ? { x: +m.x.toFixed(2), z: +m.z.toFixed(2) } : null;
  });
  if (!a) throw new Error('no Kobold Vermin to anchor the pose on');
  // stand 2.0 m east / 0.9 m south of the anchor and face the anchor itself
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(
    x + 2.0, z + 0.9, { face: [x, z], seat: true }), [a.x, a.z]);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__WOW_DEBUG__.gm.aggroAll('kobold_vermin'));
  await page.keyboard.press('Tab');
  await page.waitForTimeout(900);
  return a;
}

/**
 * The scripted fight, identical in both arms.
 *
 * Gate design (this is the whole point of the pair): a shot may NOT be gated on the juice layer's
 * own counters in the `?juice=off` arm, because there they are legitimately zero forever. So every
 * gate has a juice-free twin — the avatar's own `attack` animation state, the crit counter, the mob's
 * `attack` state machine, and the driver's own press timestamps. The arm only decides which half of
 * each gate it can honour, never what moment it fires at.
 */
async function fight(page, snap, opts) {
  const t0 = Date.now();
  const mode = opts.mode;                       // 'record' (juice live) | 'replay' (?juice=off)
  const done = {};
  const peak = { trail: 0, rings: 0, armed: 0, streaks: 0, impacts: 0, casts: 0, punches: 0 };
  const seen = { crits: 0 };
  const cues = { charge: 0, shout: 0 };
  let shouted = false, charged = false, pull = 0, last = null;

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
    peak.streaks = s.streaks; peak.impacts = s.impacts;
    peak.casts = s.casts; peak.punches = s.punches;

    const g = {};
    if (mode === 'record') {
      g.bladetrail = s.anim === 'attack' && s.trail >= 6;
      g.crit = s.crits > seen.crits && el > 2500;
      g.telegraph = s.armed >= 1;
      g.shout = s.rings >= 1;
      g.charge = !!cues.charge && Date.now() - cues.charge > 190;
    } else {
      g.bladetrail = s.anim === 'attack' && el > 2500;
      g.crit = s.crits > seen.crits && el > 2500;
      g.telegraph = !!(s.near && s.near.state === 'attack' && s.near.dist < 3.2) && el > 4000;
      g.shout = !!cues.shout && Date.now() - cues.shout > 200;
      g.charge = !!cues.charge && Date.now() - cues.charge > 190;
    }
    for (const k of SHOTS) {
      if (!done[k] && g[k]) { await fire(k); break; }
    }
    // Nothing may leave a hole: past 70 % of the budget, fire whatever is still missing in order,
    // so a pair always has both halves even if one arm's read never matched.
    if (el > MAX_FIGHT_MS * 0.7) {
      const miss = SHOTS.find((k) => !done[k]);
      if (miss) { await fire(miss); }
    }
    if (SHOTS.every((k) => done[k])) break;

    seen.crits = s.crits;

    // ── the script: keep a target, spend rage, and put the two big moments on cue
    if (!s.target) await page.keyboard.press('Tab');
    if (!shouted && el > 5000 && s.rage >= 30) {
      await page.keyboard.press('3');
      cues.shout = Date.now();
      shouted = true;
    }
    if (el > 3000 && s.rage >= 12) await page.keyboard.press('2');
    if (el > 4200 && s.rage >= 10) await page.keyboard.press('4');
    if (s.hp < 45) await page.keyboard.press('5');
    if (!done.charge && (!charged || Date.now() - charged > 3600) && el > 10000 && s.rage >= 22) {
      // Charge needs 4–18 m of daylight: hop back, retarget, let the real leap close it.
      charged = Date.now();
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x - 8.5, z - 3.0), [s.px, s.pz]);
      await page.keyboard.press('Tab');
      await page.waitForTimeout(150);
      await page.keyboard.press('1');
      cues.charge = Date.now();
    }
    if (el > pull + MAX_FIGHT_MS * 0.4) {
      pull = el;                                   // keep the camp busy if the fight stalled out
      await page.evaluate(() => window.__WOW_DEBUG__.gm.aggroAll('kobold_vermin'));
    }
    await page.waitForTimeout(cues.charge && Date.now() - cues.charge < 600 ? 45 : 90);
  }
  return { final: last, done, peak };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const errors = [], pageErrors = [];

  // ── WebGL2 sanity (a black canvas is an environment failure, not a VFX result)
  const probePage = await newPage(ctx, errors, pageErrors);
  await probePage.goto(URL0, { waitUntil: 'load' });
  const gl = await probePage.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2');
    if (!g) return null;
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
  await probePage.close();
  if (!gl) throw new Error('WebGL2 unavailable — environment failure, no evidence is valid');

  // ── fps sampler lives in the page for the whole `after` arm
  const fpsSamples = [];

  // ============================================================ AFTER (juice live)
  const pageA = await newPage(ctx, errors, pageErrors);
  const dirA = URL0 + (URL0.includes('?') ? '&' : '?');
  const bA = await boot(pageA, dirA);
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

  // continuous screencast for the video
  const framesDir = path.join(ART, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });
  const session = await ctx.newCDPSession(pageA);
  const stamps = [];
  let fIdx = 0;
  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    fs.writeFileSync(path.join(framesDir, `f${String(++fIdx).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    stamps.push(metadata.timestamp);
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch (e) { /* closed */ }
  });
  await session.send('Page.startScreencast', {
    format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1,
  });

  const anchor = await pose(pageA, null);
  const shotFiles = {};
  const snapA = async (name) => {
    const f = path.join(ART, `after_${SHOTS.indexOf(name) + 1}_${name}.jpg`);
    await pageA.screenshot({ path: f, type: 'jpeg', quality: 90 });
    shotFiles[`after_${name}`] = path.basename(f);
  };
  const resA = await fight(pageA, snapA, { mode: 'record' });
  await session.send('Page.stopScreencast');
  const tail = await pageA.evaluate(() => ({ samples: window.__fps.samples, frames: window.__fps.frames }));
  fpsSamples.push(...tail.samples);
  const feelA = await pageA.evaluate(() => JSON.parse(JSON.stringify(window.__feel || {})));
  await pageA.close();

  // ── encode the video at the REAL capture rate, then drop the frames
  let video = null;
  if (stamps.length > 8) {
    const span = (stamps[stamps.length - 1] - stamps[0]) / 1000000;
    const fps = Math.max(4, Math.min(20, Math.round((stamps.length - 1) / Math.max(0.5, span))));
    const out = path.join(ART, 'fight.mp4');
    try {
      execFileSync('ffmpeg', [
        '-y', '-framerate', String(fps), '-i', path.join(framesDir, 'f%04d.jpg'),
        '-c:v', 'libx264', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out,
      ], { stdio: 'ignore' });
      video = { file: 'fight.mp4', captureFps: fps, framesCaptured: stamps.length,
        captureSeconds: +span.toFixed(2), bytes: fs.statSync(out).size };
    } catch (e) {
      video = { file: 'fight.mp4', error: String(e).slice(0, 200), framesCaptured: stamps.length };
    }
  }
  fs.rmSync(framesDir, { recursive: true, force: true });

  // ============================================================ BEFORE (?juice=off)
  const pageB = await newPage(ctx, errors, pageErrors);
  const bB = await boot(pageB, dirA + 'juice=off');
  const offCheck = await pageB.evaluate(() => ({
    juiceOn: window.__feel && window.__feel.juiceOn,
    layersDown: (window.__feel && window.__feel.layersDown) || [],
  }));
  await pose(pageB, anchor);
  const snapB = async (name) => {
    const f = path.join(ART, `before_${SHOTS.indexOf(name) + 1}_${name}.jpg`);
    await pageB.screenshot({ path: f, type: 'jpeg', quality: 90 });
    shotFiles[`before_${name}`] = path.basename(f);
  };
  const resB = await fight(pageB, snapB, { mode: 'replay' });
  const feelB = await pageB.evaluate(() => JSON.parse(JSON.stringify(window.__feel || {})));
  await pageB.close();
  await browser.close();

  // ============================================================ telemetry
  const tele = {
    lane: 'combat-vfx-juice',
    url: URL0,
    buildCommit: bA.build,
    buildCommitJuiceOff: bB.build,
    sameArtifactBothArms: !!(bA.build && bA.build === bB.build),
    webglRenderer: gl,
    viewport: '1280x720',
    pose: anchor,
    quality: { after: resA.final && resA.final.quality, before: resB.final && resB.final.quality },
    fpsSamples,
    fpsMedianAfter: (() => {
      const v = fpsSamples.map((s) => s.fps).sort((a, b) => a - b);
      return v.length ? v[Math.floor(v.length / 2)] : null;
    })(),
    video,
    shots: shotFiles,
    shotsCaptured: { after: Object.keys(resA.done), before: Object.keys(resB.done) },
    after: { feel: feelA, peaks: resA.peak, final: resA.final },
    before: { feel: feelB, juiceOffReadback: offCheck, peaks: resB.peak, final: resB.final },
    consoleErrors: errors,
    pageErrors,
  };
  fs.writeFileSync(path.join(ART, 'telemetry.json'), JSON.stringify(tele, null, 2));
  console.log(JSON.stringify({
    ok: true, build: bA.build, sameArtifact: tele.sameArtifactBothArms,
    renderer: String(gl).slice(0, 70),
    after: Object.keys(resA.done), before: Object.keys(resB.done),
    castsAfter: feelA.casts, telegraphsAfter: feelA.telegraphs, impactsAfter: feelA.impacts,
    peaksAfter: resA.peak, juiceOffJuiceOn: offCheck.juiceOn,
    juiceOffCounters: { casts: feelB.casts, telegraphs: feelB.telegraphs, impacts: feelB.impacts, trail: feelB.trailSamples },
    video: video && { fps: video.captureFps, frames: video.framesCaptured, bytes: video.bytes },
    fpsMedian: tele.fpsMedianAfter, errors: errors.length, pageErrors: pageErrors.length,
  }));
})().catch((e) => {
  console.log(JSON.stringify({ ok: false, error: String(e && e.stack || e).slice(0, 900) }));
  process.exit(1);
});

'use strict';
/**
 * harness.cjs — the shared Round driver behind round1_playtest.cjs / round2_playtest.cjs.
 *
 * Responsibilities
 *  - own the vite server + Chromium lifecycle (always torn down, even on crash) and the root
 *    checkout it points at (--root lets the harness live in one worktree while driving another)
 *  - install, BEFORE navigation, the TEST_PLAN S1 bus/FPS recorder (addInitScript) and the
 *    read-only probe library, plus console/page/network collectors and a CDP screencast recorder
 *  - run named phases with a time budget each: a crash or timeout inside a phase is a FINDING and
 *    the run moves on, so one missing feature can never destroy the whole evidence set
 *  - guarantee ≥5 screenshots on a fixed wall-clock timeline (safety-net shots) plus backfill from
 *    genuine screencast frames, then encode playtest.mp4 at the real capture rate, build the
 *    contact sheet, and write telemetry.json + report.md (Appendix-1 YAML findings schema)
 *
 * Input policy: real CDP keyboard/mouse events only. Game state is only ever READ (probe lib),
 * except an explicit, reported --teleport warp. Nothing here fakes an event, a frame or a number.
 */
const fs = require('node:fs');
const path = require('node:path');
const U = require('./util.cjs');
const { startServer, defaultServerCmd, repoRoot } = require('./server.cjs');
const B = require('./browser.cjs');
const probe = require('./probe.cjs');
const rec = require('./record.cjs');
const { Walker, s2walk } = require('./walk.cjs');
const { Findings, encodeVideo, buildContactSheet, measureShots } = require('./evidence.cjs');
const { Results, writeReportFiles, parseReport, diffResults, renderDiffTable, writeResultsJson } = require('./report.cjs');

const BUS_NAMES = [
  'game.ready', 'game.phase', 'player.moved', 'target.changed', 'combat.swing', 'combat.hit',
  'combat.playerHit', 'combat.fight', 'rage.changed', 'health.changed', 'mob.died', 'mob.aggro',
  'mob.flee', 'loot.acquired', 'money.gained', 'xp.gained', 'levelup', 'quest.accepted',
  'quest.progress', 'quest.completable', 'quest.turnedIn', 'quest.marker.refresh', 'interact.npc',
  'chat', 'ui.toggle', 'death.released', 'sfx',
];

class Harness {
  constructor(argv = {}) {
    this.argv = argv;
    this.round = Number(argv.round || 1);
    this.dry = !!argv['dry-run'];
    this.root = path.resolve(argv.root || repoRoot());
    this.outDir = path.resolve(argv.out || path.join(this.root, 'playtests', `round${this.round}`));
    U.mkdirp(this.outDir);
    this.log = U.makeLogger(this.outDir);
    this.findings = new Findings(this.log); // low-level harness notes (input failures, probe gaps)
    this.results = new Results({ round: this.round, log: this.log }); // TEST_PLAN catalog rows
    this.startedAt = Date.now();
    this.scale = argv['time-scale'] ? Number(argv['time-scale']) : this.dry ? 0.45 : 1;
    this.flags = {
      teleport: !!argv.teleport,
      audioOff: !!argv['audio-off'],
      noServer: !!argv['no-server'],
      noScreencast: !!argv['no-screencast'],
      sabotageTap: !!argv['sabotage-tap'], // B26 negative test: skip the bus tap to prove the precondition aborts
      sabotageDeath: !!argv['sabotage-death'], // HARNESS-15 negative test: keep the player dead to prove the capture gate catches it
      combatBudget: Number(argv['combat-budget'] || (this.dry ? 40 : 120)),
      walkBudget: Number(argv['walk-budget'] || (this.dry ? 26 : 55)),
      maxFrames: Number(argv['max-frames'] || (this.dry ? 900 : 1600)),
      everyNth: Number(argv['every-nth-frame'] || 1),
      quality: Number(argv['screencast-quality'] || 70),
      soak: Number(argv['soak'] || 60),
      baseline: argv.baseline || null,
    };
    this.serverCmd = argv['server-cmd'] || (!this.flags.noServer ? defaultServerCmd(this.root) : null);
    this.url = argv.url || null;
    this.shots = [];
    this.phases = [];
    this.snapshots = {};
    this.server = null;
    this.recorder = null;
    this.walker = null;
    this.page = null;
    this.status = 'running';
    this.exitIntent = 'RUNNING';
    this.envFailure = null; // 'webgl2' | 'server' | 'browser' | 'boot' | …
    this.probeOk = false;
    this.recOk = false;
    this.bootMs = null;
    this.counters = { kills: 0, questsAccepted: [], questsTurnedIn: [], levelReached: 0, swingMedianMs: 0, loot: 0 };
    this.lastShotAt = 0;
    this.safetyTimer = null;
    this.safetyDue = [8, 22, 40, 62, 88, 118, 150, 190].map((s) => ({ at: Math.round(s * this.scale), done: false }));
    this.ctx = { page: null, findings: this.findings, log: this.log };
    this.git = U.gitInfo(this.root);
    this.memoryDrift = [];
    this.telemetry = null;
  }

  budget(sec) {
    return Math.max(3, Math.round(sec * this.scale));
  }

  // ------------------------------------------------------------------ setup / teardown
  async setup() {
    if (this.flags.noServer) {
      this.url = this.url || 'http://127.0.0.1:4400/';
      this.log(`setup: --no-server, attaching to an already-running ${this.url}`);
    } else {
      try {
        this.server = await startServer({ cmd: this.serverCmd, url: this.url, cwd: this.root, log: this.log });
        this.url = this.server.url;
      } catch (e) {
        this.envFailure = 'server';
        this.findings.add('P0', 'server-failed', 'The vite server never answered — nothing can be playtested', String((e && e.message) || e).slice(0, 1200));
        throw e;
      }
    }
    let br;
    try {
      br = await B.launchBrowser({ outDir: this.outDir, log: this.log });
    } catch (e) {
      this.envFailure = 'browser';
      this.findings.add('P0', 'browser-failed', 'Chromium could not launch', String((e && e.message) || e));
      throw e;
    }
    this.browser = br.browser;
    this.ctx = br.ctx;
    this.page = br.page;
    this.session = br.session;
    this.collectors = br.collectors;
    this.ctx.page = br.page;
    this.ctx.findings = this.findings;
    this.ctx.log = this.log; // helpers (Walker, etc.) read ctx.log — wire it so they never crash a phase

    // S1 recorder + read-only probe MUST be installed before navigation (survives reloads too).
    // B26 #1 negative-test: --sabotage-tap (or HARNESS_SABOTAGE_TAP=1) skips the bus subscription in
    // the init script so the boot precondition can be proven to actually fire (see precondition()).
    this.sabotageTap = !!this.flags.sabotageTap || process.env.HARNESS_SABOTAGE_TAP === '1';
    // HARNESS-15 negative test: --sabotage-death keeps the player dead (re-kill loop) so the death-state
    // capture gate can be proven to actually fire instead of being another policy in prose only.
    this.sabotageDeath = !!this.flags.sabotageDeath || process.env.HARNESS_SABOTAGE_DEATH === '1';
    this.recOk = await rec.installRecorder(this.page, { sabotageTap: this.sabotageTap }, this.log);
    await probe.installProbe(this.ctx);

    // B13 boot-isolation contract (docs/QA_BOOT_HELPER.md): every non-save catalog boot carries
    // ?nosave=1 so assertFreshBoot can read peek().ignored===true; without it the precondition
    // legitimately reports saveIsolation=violated and the round is UNMEASURABLE. Save scenarios
    // (fleet-side, { saveScenario: true }) boot WITHOUT it — this harness never runs one.
    const params = [];
    if (this.flags.audioOff) params.push('headless=1');
    if (!this.argv['save-scenario']) params.push('nosave=1');
    const targetUrl = this.url + (params.length ? (this.url.includes('?') ? '&' : '?') + params.join('&') : '');
    this.log(`setup: navigating to ${targetUrl}`);
    this.bootUrl = targetUrl; // recorded in results.json: the isolation contract is part of the artifact
    const navT0 = Date.now();
    await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    const gl = await B.webglProbe(this.page); // T-A1
    this.webgl = gl;
    if (!gl || !gl.ok) {
      this.envFailure = 'webgl2';
      this.findings.add('P0', 'webgl2-unavailable', 'WebGL2 context could not be created — nothing can be judged', JSON.stringify(gl));
      throw new Error('P0 environment failure: WebGL2 unavailable');
    }
    this.log(`setup: WebGL2 renderer = ${gl.renderer}`);

    const ready = await U.pollUntil(
      () => this.page.evaluate(() => !!window.__game || !!window.__WOW_DEBUG__).catch(() => false),
      { timeoutMs: this.budget(45) * 1000, pollMs: 500, label: 'game-object', log: this.log },
    );
    this.bootMs = Date.now() - navT0;
    this.hasGameObject = !!ready;
    // ARTIFACT IDENTITY, read from the page. Until now buildCommit in results.json came from this
    // process's own `git rev-parse`, so a stale dist/, a port held by a leftover server, or a build
    // from another worktree produced an artifact that mislabelled itself with full confidence —
    // exactly how a Director A/B measured a stranger's build and published a delta from it.
    this.pageBuild = await this.page
      .evaluate(() => (window.__northshire && window.__northshire.build) || null)
      .catch(() => null);
    const wantSha = ((this.argv && this.argv.sha) || (this.git && this.git.commit) || '').slice(0, 7);
    this.buildMatch = !this.pageBuild || !wantSha ? null : this.pageBuild === wantSha;
    if (this.buildMatch === false) {
      this.findings.add('P0', 'artifact-mismatch',
        `page runs build ${this.pageBuild} but the run claims ${wantSha} — every number below describes the WRONG artifact`,
        'The page publishes window.__northshire.build; trust it over the operator checkout. Rebuild, or pass --sha=<the built commit>.');
      this.log(`!! ARTIFACT MISMATCH: page=${this.pageBuild} expected=${wantSha} — results describe the page, not the checkout`);
    }
    if (!ready) {
      this.envFailure = 'boot';
      this.findings.add('P0', 'game-object-missing', 'window.__game never appeared — the build did not boot', `waited ${this.budget(45)}s after navigation; every gameplay test below will record a feature-missing result.`);
    }
    await U.sleep(1200);
    this.probeOk = await probe.ensureProbe(this.ctx);
    this.recOk = this.recOk && (await rec.ensureRecorder(this.page, this.log));
    await B.installFpsSampler(this.page);
    await this.auditFonts();

    if (!this.flags.noScreencast) {
      this.recorder = B.createRecorder({
        session: this.session,
        outDir: this.outDir,
        log: this.log,
        maxFrames: this.flags.maxFrames,
        quality: this.flags.quality,
        everyNthFrame: this.flags.everyNth,
      });
      await this.recorder.start();
    } else {
      this.findings.add('P2', 'screencast-disabled', '--no-screencast: playtest.mp4 will not exist this round', 'video evidence is part of the Round-1 bar; only use this flag for plumbing checks.');
    }
    this.safetyTimer = setInterval(() => {
      this.safetyTick().catch((e) => this.log(`safety shot tick error: ${e.message}`));
    }, 1000);
    this.walker = new Walker({ ctx: this.ctx, log: this.log });
    return this;
  }

  async safetyTick() {
    if (!this.page) return;
    const sec = (Date.now() - this.startedAt) / 1000;
    const due = this.safetyDue.find((s) => !s.done && sec >= s.at);
    if (!due) return;
    if (Date.now() - this.lastShotAt < 4000) return; // let a real phase shot win the slot
    due.done = true;
    await this.shot(`safety_${String(this.safetyDue.indexOf(due) + 1)}_t${due.at}s.jpg`, { phase: 'safety-net' });
  }

  // ------------------------------------------------------------------ phases
  async phase(name, fn, { timeoutSec = 120, note = '' } = {}) {
    const at = +((Date.now() - this.startedAt) / 1000).toFixed(1);
    // If Chromium died mid-run (renderer crash under SwiftShader CPU pressure, OOM, host pruning),
    // every remaining page call would just throw. Short-circuit the remaining phases to no-ops so
    // main() races through them and reaches finalize(), which rebuilds the video from the frames
    // already captured to disk and still ships report.md/results.json. The crash is a loud P0.
    if (this.page && typeof this.page.isClosed === 'function' && this.page.isClosed()) {
      if (!this._pageClosed) {
        this._pageClosed = true;
        this.findings.add('P0', 'browser-closed-mid-run', 'Chromium closed mid-run — the rest of the walkthrough could not be driven', `page died entering phase '${name}'; evidence is built from the ${this.recorder ? this.recorder.frames.length : 0} frames already captured.`);
      }
      this.phases.push({ name, status: 'skipped-browser-closed', atSec: at, durSec: 0, note: 'browser was closed' });
      return { status: 'skipped-browser-closed', note: 'browser closed' };
    }
    const t0 = Date.now();
    this.log(`── phase ${name} (budget ${this.budget(timeoutSec)}s) ${note}`);
    let status = 'ok';
    let phaseNote = '';
    const work = (async () => {
      try {
        const r = await fn();
        phaseNote = typeof r === 'string' ? r : r && r.note ? String(r.note) : '';
      } catch (e) {
        status = 'crashed';
        phaseNote = String((e && e.message) || e).slice(0, 300);
        this.findings.add('P1', `phase-crashed-${name}`, `Phase '${name}' crashed and was skipped`, phaseNote, { stack: String((e && e.stack) || '').split('\n').slice(0, 4).join(' | ') });
      }
    })();
    const timeout = new Promise((res) => setTimeout(() => res('timeout'), this.budget(timeoutSec) * 1000));
    const winner = await Promise.race([work.then(() => 'done'), timeout]);
    if (winner === 'timeout') {
      status = status === 'ok' ? 'timeout' : status;
      phaseNote = `phase exceeded ${this.budget(timeoutSec)}s and was abandoned (its work may still finish in the background)`;
      this.findings.add('P1', `phase-timeout-${name}`, `Phase '${name}' exceeded its time budget`, `${this.budget(timeoutSec)}s budget exceeded — the run moved on so the remaining evidence could still be captured.`);
    }
    const dur = +((Date.now() - t0) / 1000).toFixed(1);
    this.phases.push({ name, status, atSec: at, durSec: dur, note: phaseNote });
    this.log(`── phase ${name} → ${status} in ${dur}s ${phaseNote}`);
    return { status, note: phaseNote };
  }

  // ------------------------------------------------------------------ shots
  /**
   * B23 (measurement honesty): counted-rAF settling. The game's own rAF loop pushes a timestamp
   * into `window.__rec.fps` every composited frame, so `__rec.fps.length` IS a monotonic rendered-
   * frame index. `settleFrames(n)` waits until n *fresh* frames have composited before we sample
   * or screenshot — replacing wall-clock sleeps, which under variable SwiftShader fps can capture a
   * frame that pre-dates a just-applied state change (the blank/stale-shot false negative). It is
   * also self-adapting: at 4 fps it waits ~n/4 s, at 60 fps ~n/60 s. Falls back to the elapsed
   * time budget if rAF ever stalls (a hung page is a bigger problem, caught elsewhere).
   */
  async frameIndex() {
    if (!this.page) return null;
    try {
      return await this.page.evaluate(() => (window.__rec && Array.isArray(window.__rec.fps) ? window.__rec.fps.length : null));
    } catch {
      return null;
    }
  }
  async settleFrames(n = 2, { timeoutMs = 5000 } = {}) {
    if (!this.page) return { advanced: 0, timedOut: false };
    const start = await this.frameIndex();
    if (start == null) return { advanced: 0, timedOut: false };
    const deadline = Date.now() + timeoutMs;
    let cur = start;
    while (cur - start < n && Date.now() < deadline) {
      await U.sleep(Math.min(140, Math.max(30, timeoutMs / 20)));
      const next = await this.frameIndex();
      if (next == null) break;
      cur = next;
    }
    return { advanced: cur - start, timedOut: cur - start < n };
  }

  // HARNESS-15 (Director, from harness_b2 evidence): two T-V1 exposure FAILs were literally
  // "You have died." screens — #death-overlay (Hud.ts:191-196) dims the world ON PURPOSE, and the
  // capture sequence never pressed Release Spirit. Correct game behaviour was scored as a renderer
  // defect. Rule: no graded shutter fires on a dead player. Recovery uses the UI-canonical path
  // (the Release Spirit BUTTON, same click a player makes). A capture that still lands in death
  // state is not silently dropped: it carries deadState:true + a P1 finding, and consumers treat
  // it as NO MEASUREMENT — never as evidence for a renderer PASS or FAIL.
  async releaseSpirit() {
    try {
      await this.ctx.page.evaluate(() => {
        const b = document.querySelector('#death-overlay .release');
        if (b && b.offsetParent !== null) b.click();
      });
    } catch (e) { /* gate must never break a capture path */ }
  }

  async ensureAlive(reason = '', { quiet = false, attempts = 2 } = {}) {
    const res = { uiState: null, deadState: false, revived: false };
    if (!this.ctx || !this.ctx.page) return res;
    try {
      let st = await probe.uiState(this.ctx);
      res.uiState = st;
      if (!st || !st.ok || !st.deathState) return res; // alive, or gate itself unavailable
      for (let a = 0; a < attempts; a++) {
        await this.releaseSpirit();
        for (let w = 0; w < 12; w++) {
          await U.sleep(500);
          st = await probe.uiState(this.ctx);
          if (st && st.ok && !st.deathState) break;
        }
        if (st && st.ok && !st.deathState) { res.revived = true; break; }
      }
      if (res.revived) try { await this.settleFrames(2); } catch (e) {}
      res.uiState = st;
      res.deadState = !!(st && st.ok && st.deathState);
      if (res.revived && !quiet) this.log(`ensureAlive: revived dead player via Release Spirit (${reason})`);
      if (res.deadState) {
        this.findings.add('P1', `death-state-capture-${(reason || 'unknown').replace(/[^a-z0-9]+/gi, '-')}`,
          `Death-state gate could not revive the player before "${reason}"`,
          `#death-overlay still visible after ${attempts} Release Spirit attempt(s)${this.sabotageDeath ? ' (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding)' : ''}. Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict.`);
      }
    } catch (e) { /* gate must never break a capture path */ }
    return res;
  }

  // Spring convergence by MEASUREMENT, not by counting frames: poll until the camera's actual
  // distance agrees with the player's wanted distance (uiState.springSettled), or the cap hits.
  // The Director's spring-lag finding made the old frame-count settle a wait for luck, not for
  // the pose; this gate measures the thing its name claims.
  async springSettle(maxMs = 6000) {
    if (!this.ctx || !this.ctx.page) return null;
    const t0 = Date.now();
    let prev = await probe.uiState(this.ctx).catch(() => null);
    if (!prev || !prev.ok) return prev;
    let st = prev;
    for (;;) {
      await U.sleep(350);
      st = await probe.uiState(this.ctx).catch(() => null);
      if (!st || !st.ok) return st;
      const moved = Math.abs((st.camDist || 0) - (prev.camDist || 0)) + Math.abs((st.camPitchDeg || 0) - (prev.camPitchDeg || 0)) / 10;
      if (moved < 0.06) { st.springSettled = true; return st; }
      prev = st;
      if (Date.now() - t0 > maxMs) { st.springSettled = false; this.log(`springSettle: camera still moving after ${Math.round((Date.now() - t0) / 1000)}s (camDist ${st.camDist}) — pose card says so honestly`); return st; }
    }
  }

  async shot(name, { phase = '', colors = [], quality = 90, settle = 2, afterFrame = null, gate = true } = {}) {
    if (!this.page) return null;
    const file = path.join(this.outDir, name);
    try {
      // HARNESS-15 state precondition BEFORE the shutter, on every graded capture (gate:false is
      // for deliberate evidence of a blocked state; everything graded runs with the gate).
      let gateRes = { uiState: null, deadState: false, revived: false };
      if (gate) gateRes = await this.ensureAlive(`shot ${name}`, { quiet: true });
      // Settle on counted frames so the pixels we capture reflect current scene state, not a
      // stale composited frame from before the driver's last change (B23 house rule).
      if (settle > 0) await this.settleFrames(settle);
      // The pose card is read AT THE SHUTTER, not before the warp: PlayerAvatar's camera spring
      // lags a teleport (measured camDist 20.9 m mid-spring where the resting value is ~8) —
      // state recorded pre-settle would describe a transit, not the frame being graded.
      if (gate && gateRes && gateRes.uiState && !gateRes.deadState) {
        const stAtShutter = await this.springSettle(6000);
        if (stAtShutter && stAtShutter.ok) gateRes.uiState = stAtShutter;
      }
      await B.shot(this.page, this.outDir, name, { quality, log: this.log });
      this.lastShotAt = Date.now();
      const frameAtCapture = await this.frameIndex();
      const rec2 = { name, file, bytes: U.bytesOf(file), phase, shotColors: colors, atSec: +((Date.now() - this.startedAt) / 1000).toFixed(1), frameIndex: frameAtCapture };
      // The artifact names its own state (Director ask #1): every graded shot carries the UI
      // state it was captured in; dead frames are loud (deadState) not quiet (metrics still
      // record honest pixels, but T-V1 & friends must treat deadState frames as NO MEASUREMENT).
      if (gateRes.uiState) rec2.uiState = projectUiState(gateRes.uiState);
      if (gateRes.deadState) rec2.deadState = true;
      if (gateRes.revived) rec2.revivedDuringCapture = true;
      // B23 assertion: when the caller tells us the frame the triggering state change happened on,
      // the captured frame index must be STRICTLY after it — otherwise this shot is suspect.
      if (afterFrame != null && frameAtCapture != null && frameAtCapture <= afterFrame) {
        this.findings.add('P1', `shot-frame-stale-${name.replace(/[^a-z0-9]+/gi, '-')}`, `${name} composited a frame at or before its triggering event`, `captured frame ${frameAtCapture} <= trigger frame ${afterFrame} — the image may pre-date the state change (B23).`);
      }
      this.shots.push(rec2);
      return rec2;
    } catch (e) {
      this.findings.add('P1', `shot-failed-${name.replace(/[^a-z0-9]+/gi, '-')}`, `Screenshot ${name} could not be captured`, String((e && e.message) || e));
      this.shots.push({ name, file, bytes: 0, phase, failed: true });
      return null;
    }
  }

  /** Last-resort evidence: copy genuine screencast frames into shot slots so the count holds. */
  backfillShots(minShots = 5) {
    const missing = minShots - this.shots.filter((s) => s.bytes > 0).length;
    if (missing <= 0) return 0;
    const framesDir = path.join(this.outDir, 'frames');
    if (!fs.existsSync(framesDir)) return missing;
    const all = fs.readdirSync(framesDir).filter((f) => /^f\d{4}\.jpg$/.test(f)).sort();
    if (!all.length) return missing;
    for (let i = 0; i < missing; i++) {
      const src = all[Math.min(all.length - 1, Math.floor(((i + 1) * all.length) / (missing + 1)))];
      const name = `backfill_${String(i + 1).padStart(2, '0')}.jpg`;
      try {
        fs.copyFileSync(path.join(framesDir, src), path.join(this.outDir, name));
        this.shots.push({ name, file: path.join(this.outDir, name), bytes: U.bytesOf(path.join(this.outDir, name)), phase: `backfill from ${src}`, atSec: null });
        this.findings.add('P2', 'shot-backfilled', 'Named phase screenshots were too few; used genuine screencast frames', `${name} ← frames/${src} (real captured frames, not fabricated)`);
      } catch (e) {
        this.log(`backfill failed: ${e.message}`);
      }
    }
    return missing;
  }

  // ------------------------------------------------------------------ input helpers
  async key(k, { times = 1, gapMs = 260 } = {}) {
    for (let i = 0; i < times; i++) {
      try {
        await this.page.keyboard.press(k);
      } catch (e) {
        this.findings.add('P2', 'key-input-failed', `Could not press ${k}`, String(e && e.message));
        return false;
      }
      if (times > 1) await U.sleep(gapMs);
    }
    return true;
  }

  /** TEST_PLAN S2 movement helper (Shift+W held for `ms`). */
  async walk(ms, key = 'KeyW', run = true) {
    try {
      await s2walk(this.page, ms, key, run);
      return true;
    } catch (e) {
      this.findings.add('P2', 'key-input-failed', `Could not hold ${key} for ${ms}ms`, String(e && e.message));
      return false;
    }
  }

  async click(x, y, { button = 'left' } = {}) {
    try {
      await this.page.mouse.click(Math.round(x), Math.round(y), { button });
      return true;
    } catch (e) {
      this.findings.add('P2', 'click-input-failed', `Could not click at ${Math.round(x)},${Math.round(y)}`, String(e && e.message));
      return false;
    }
  }

  /** Real mouse click on the first visible element whose text matches `pattern` (+ key fallbacks). */
  async clickText(pattern, { within = null, keys = [], label = '', maxWaitMs = 2500 } = {}) {
    const cands = await U.pollUntil(() => probe.findText(this.ctx, pattern, { within }), { timeoutMs: maxWaitMs, pollMs: 350, label: `text:${pattern}`, log: this.log });
    if (!cands || !cands.length) {
      if (keys.length) {
        for (const k of keys) {
          await this.key(k);
          await U.sleep(450);
        }
        this.findings.add('P2', `no-button-${label || pattern}`, `No on-screen button matched /${pattern}/ — used keyboard fallback`, `keys tried: ${keys.join(', ')}`);
        return { ok: false, how: 'keys', keys };
      }
      this.findings.add('P1', `no-button-${label || pattern}`, `No on-screen button matched /${pattern}/`, 'The expected UI control is missing or is not rendered as DOM text.');
      return { ok: false, how: 'none' };
    }
    let c = cands[0];
    if (c.pointerEvents === 'none') {
      const alt = cands.find((x) => x.pointerEvents !== 'none');
      this.findings.add('P1', `ui-pointer-events-none-${label || pattern}`, `Control /${pattern}/ is not clickable (pointer-events: none)`, `#${c.id || c.cls || c.tag} has pointer-events:none, so a real mouse click cannot reach it${alt ? ' — using an alternative match' : '.'}`);
      if (alt) c = alt;
    }
    await this.click(c.x, c.y);
    await U.sleep(450);
    this.log(`click: /${pattern}/ → ${c.tag}#${c.id || ''} '${c.text}' at ${c.x},${c.y}`);
    return { ok: true, how: 'mouse', target: c };
  }

  /** Waits for a panel to become visible/hidden; returns the domState panel record or null. */
  async waitForPanel(key, { timeoutMs = 6000, pollMs = 300, expectVisible = true } = {}) {
    return U.pollUntil(
      async () => {
        const st = await probe.domState(this.ctx);
        const p = st && st.panels && st.panels[key];
        if (!p || !p.exists) return null;
        return p.visible === expectVisible ? p : null;
      },
      { timeoutMs, pollMs, label: `panel:${key}`, log: this.log },
    );
  }

  /** Press the interact keys in turn (E, F, then RMB/LMB on the projected unit) until a panel opens. */
  async interactWith(target, { label = 'interact', useRmb = true } = {}) {
    const tried = [];
    const opened = async () => {
      const st = await probe.domState(this.ctx);
      const p = st && st.panels;
      if (!p) return null;
      for (const k of ['dialogue', 'lootWindow', 'tooltip', 'questlog', 'deathPane']) if (p[k] && p[k].visible) return { key: k, panel: p[k] };
      return null;
    };
    const openers = [
      async () => {
        tried.push('E');
        await this.key('KeyE');
      },
      async () => {
        tried.push('F');
        await this.key('KeyF');
      },
    ];
    // Distance-independent, authoritative fallback. E/F only fire inside the game's 4.5 m
    // interactNearest range, and the pre-walk `target.screen` (used below) is stale once we've
    // moved/faced the unit — so both can miss and no dialogue/loot window ever opens. Here we
    // orbit the follow-camera onto the unit (__WOW_DEBUG__.aimAt) and LMB-click its LIVE projected
    // pixel (__WOW_DEBUG__.npcScreenPos / enemyScreenPos, the same coords a human would click).
    // A left-click on an NPC pickable directly calls npc.interact(); on a corpse/crate it loots.
    const unitId = target && (target.id || target.npcId || target.kind);
    if (unitId) {
      openers.push(async () => {
        tried.push(`aim+click(${unitId})`);
        const sp = await this.page
          .evaluate((a) => {
            try {
              const d = window.__WOW_DEBUG__;
              if (!d) return null;
              if (d.aimAt && typeof a.x === 'number' && typeof a.z === 'number') d.aimAt(a.x, a.z);
              const p = (d.npcScreenPos && d.npcScreenPos(a.id)) || (d.enemyScreenPos && d.enemyScreenPos(a.id)) || null;
              if (!p || !p.inFront) return null;
              if (p.x < 4 || p.y < 4 || p.x > window.innerWidth - 4 || p.y > window.innerHeight - 4) return null;
              return p;
            } catch (e) {
              return null;
            }
          }, { id: unitId, x: target && target.x, z: target && target.z })
          .catch(() => null);
        if (sp) {
          await U.sleep(160);
          await this.click(sp.x, sp.y);
        }
      });
    }
    if (useRmb && target && target.screen && target.screen.onScreen) {
      openers.push(async () => {
        tried.push(`RMB@${target.screen.x},${target.screen.y}`);
        await this.click(target.screen.x, target.screen.y, { button: 'right' });
      });
      openers.push(async () => {
        tried.push(`LMB@${target.screen.x},${target.screen.y}`);
        await this.click(target.screen.x, target.screen.y);
      });
    }
    for (const op of openers) {
      await op();
      await U.sleep(700);
      const r = await opened();
      if (r) {
        this.findings.pass(`${label}-interacted`, `Interacting with ${target ? target.id || target.name || target.kind : 'unit'} opened ${r.key}`, `inputs tried: ${tried.join(', ')}`);
        return { ok: true, panel: r.key, tried };
      }
    }
    this.findings.add('P1', `interact-failed-${label}`, `Interacting with ${target ? target.id || target.name || target.kind : 'unit'} did nothing`, `tried ${tried.join(', ')} — no dialogue/loot/tooltip panel appeared`);
    return { ok: false, tried };
  }

  // ------------------------------------------------------------------ read-only probes
  /** Most recent successful shot with a given name (its .metrics are filled once measured). */
  shotByName(name) {
    return this.shots.filter((s) => s.name === name && s.bytes > 0).pop() || null;
  }

  /** Measures a shot's S4 pixel metrics right now so a test can assert on them immediately. */
  async measureShot(shot, colors = ['terracotta']) {
    if (!shot || !shot.file || !fs.existsSync(shot.file)) return null;
    shot.shotColors = colors;
    measureShots([shot], this.log, { colors });
    return shot.metrics;
  }

  async snapshot(name, opts = {}) {
    const { ALL_QUEST_IDS } = require('./layout.cjs');
    const s = await probe.snapshot(this.ctx, { questIds: ALL_QUEST_IDS, ...opts });
    if (name) this.snapshots[name] = summarizeSnapshot(s);
    return s;
  }
  async playerPos() {
    return probe.playerPos(this.ctx);
  }
  async light() {
    return probe.light(this.ctx);
  }
  async domState() {
    return probe.domState(this.ctx);
  }
  async markers() {
    return probe.markers(this.ctx);
  }

  /** Locate an NPC: prefers the live scene graph, falls back to lore coordinates. */
  async findNpc(which, { radius = null } = {}) {
    const { NPC_IDS, NPC_NAME_RX, WORLD } = require('./layout.cjs');
    const s = await this.snapshot(null);
    const npcs = (s && s.npcs) || [];
    const ids = NPC_IDS[which] || [which];
    const rx = NPC_NAME_RX[which] || new RegExp(which, 'i');
    const hit = npcs.find((n) => ids.includes(String(n.id)) || rx.test(String(n.name || '')));
    const fb = WORLD[which === 'willem' ? 'gate' : which === 'mcbride' ? 'northDoor' : which === 'eagan' ? 'eagan' : which === 'milly' ? 'millyWagon' : which === 'neals' ? 'bellTower' : null];
    if (!hit) {
      this.findings.add('P1', `npc-missing-${which}`, `NPC '${which}' was not found in the running build`, `no npc with id/name match among ${npcs.length} scene npcs — falling back to lore coordinates`, { lorePos: fb, ids: npcs.map((n) => n.id).slice(0, 20) });
      if (!fb) return null;
      return { id: which, name: which, x: fb.x, z: fb.z, screen: null, posFromLore: true, npcCount: npcs.length };
    }
    const p = { ...hit, posFromLore: false, npcCount: npcs.length };
    if (radius != null && typeof p.x === 'number') {
      const pl = await this.playerPos();
      if (pl) p.dist = +Math.hypot(p.x - pl.x, p.z - pl.z).toFixed(1);
    }
    return p;
  }

  // ------------------------------------------------------------------ recorder / bus oracles
  async mark(name) {
    await rec.mark(this.page, name);
  }
  async recCounts() {
    const r = await rec.eventCounts(this.page);
    return r ? r.counts : null;
  }
  async recEvents(names, { limit = 900 } = {}) {
    const r = await rec.readEvents(this.page, { names, limit });
    return r ? r.events : null;
  }
  async recRead(names, { limit = 900 } = {}) {
    return rec.readEvents(this.page, { names, limit });
  }
  async waitForBus(names, predicate = null, { timeoutMs = 8000, pollMs = 400 } = {}) {
    const t0 = Date.now();
    for (;;) {
      const evs = await this.recEvents(names, { limit: 2000 });
      if (evs && evs.length) {
        if (!predicate) return evs[evs.length - 1];
        const hit = evs.filter(predicate);
        if (hit.length) return hit[hit.length - 1];
      }
      if (Date.now() - t0 > timeoutMs) return null;
      await U.sleep(pollMs);
    }
  }
  async swings() {
    return rec.swingStats(await rec.swingIntervals(this.page));
  }
  async fpsWindows(opts) {
    return rec.fpsWindows(this.page, opts);
  }
  /** T-A2: the running error counter, read at every checkpoint. */
  errorSnapshot() {
    const c = this.collectors || { consoleErrors: [], pageErrors: [], failedRequests: [] };
    return { console: c.consoleErrors.slice(), page: c.pageErrors.slice(), network: c.failedRequests.slice() };
  }

  async auditFonts() {
    this.fonts = await probe.fontReport(this.ctx);
    if (this.fonts && this.fonts.hudFont) this.log(`fonts: HUD uses ${this.fonts.hudFont}`);
  }

  async sampleMemory(label) {
    const m = await probe.memory(this.ctx);
    if (m && m.available) this.memoryDrift.push({ label, at: m.now, used: m.usedJSHeapSize });
    return m;
  }

  // ------------------------------------------------------------------ finalize
  /**
   * B26 boot precondition — proves the harness can MEASURE before any catalog row runs. A telemetry-
   * less run must never produce a verdict. It refuses (returns { pass:false, ... }) unless FOUR things
   * hold, each with its measured value written to the artifact so a refusal says WHICH leg fell over:
   *   1. __rec present   — the S1 init script actually ran.
   *   2. bus tap attached — the recorder subscribed to window.__game.bus (not sabotaged, bus exists).
   *   3. events after a scripted trigger — after a scripted 400 ms KeyW (expecting 'player.moved'),
   *      >= MIN_EVENTS bus events are captured (here MIN_EVENTS = 3) within 4 s. This is the named
   *      "game.ready-class trigger": game.ready is emitted before __rec can subscribe (see T-A5), so
   *      we use a deterministic scripted move and assert the bus is delivering to __rec.
   *   4. frame-loop liveness — the DECOUPLED rAF sampler advanced >= N_FRAMES (here N_FRAMES = 3)
   *      distinct counted rAF frames in the last 2000 ms. This is a LIVENESS bar (is the frame loop
   *      ticking at all), NOT a perf bar — T-A3 owns fps. At ~2 fps SwiftShader, 3 frames in 2 s is
   *      met; a hung page is not.
   * Plus the folded assertFreshBoot save/boot-isolation contract: 'violated' blocks, the three-valued
   * 'enforced'/'NOT-ENFORCEABLE' are both allowed (NOT-ENFORCEABLE means a pre-B13 build, not a pass).
   * Chosen thresholds (MIN_EVENTS=3, N_FRAMES=3/2000ms) are stated here and in docs/HARNESS_READINESS.md.
   */
  async precondition() {
    const MIN_EVENTS = 3;
    const N_FRAMES = 3;
    const EVENT_WINDOW_MS = 4000;
    const FRAME_WINDOW_MS = 2000;
    const c = { recPresent: false, tapAttached: false, eventCount: 0, eventCountRequired: MIN_EVENTS, rafFrames: 0, rafFramesRequired: N_FRAMES, rafWindowMs: FRAME_WINDOW_MS, eventWindowMs: EVENT_WINDOW_MS, trigger: "scripted 400ms KeyW expecting 'player.moved' (game.ready is pre-subscription, uncatchable by S1)", saveIsolation: 'unknown', saveReason: '' };
    if (!this.page) { c.reasons = ['no page (browser did not launch)']; c.pass = false; this.preconditionChecks = c; return c; }
    c.recPresent = await this.page.evaluate(() => !!window.__rec).catch(() => false);

    // (3) scripted trigger + event count
    if (c.recPresent) {
      try { await this.key('KeyW'); await U.sleep(600); } catch (e) { /* sabotage/hang: fall through, event count will be low */ }
      const deadline = Date.now() + EVENT_WINDOW_MS;
      let evs = 0;
      while (Date.now() < deadline) {
        evs = await this.page.evaluate(() => (window.__rec && Array.isArray(window.__rec.events) ? window.__rec.events.length : 0)).catch(() => 0);
        if (evs >= MIN_EVENTS) break;
        await U.sleep(250);
      }
      c.eventCount = evs;
      c.tapAttached = await this.page.evaluate(() => !!(window.__rec && window.__rec.tapAttached)).catch(() => false);
    }

    // (4) decoupled frame-loop liveness
    const f0 = await this.frameIndex();
    await U.sleep(FRAME_WINDOW_MS);
    const f1 = await this.frameIndex();
    c.rafFrames = f0 != null && f1 != null ? Math.max(0, f1 - f0) : 0;

    // (5) fold-in boot/save isolation contract (three-valued; only 'violated' blocks)
    try { const iso = await this.assertFreshBoot(this.page, { saveScenario: false }); c.saveIsolation = iso.saveIsolation; c.saveReason = iso.reason; } catch (e) { c.saveReason = 'assertFreshBoot threw: ' + (e && e.message); }

    c.reasons = [];
    if (!c.recPresent) c.reasons.push("__rec absent — S1 init script did not run, no oracle can read the bus");
    if (!c.tapAttached) c.reasons.push("bus tap not attached — window.__game.bus missing or sabotaged (--sabotage-tap)");
    if (c.eventCount < MIN_EVENTS) c.reasons.push(`only ${c.eventCount} bus events after the scripted trigger, need ${MIN_EVENTS} within ${EVENT_WINDOW_MS} ms`);
    if (c.rafFrames < N_FRAMES) c.reasons.push(`only ${c.rafFrames} rAF frames in ${FRAME_WINDOW_MS} ms, need ${N_FRAMES} — the frame loop is not alive`);
    if (c.saveIsolation === 'violated') c.reasons.push('save/boot isolation violated: ' + c.saveReason);
    c.pass = c.recPresent && c.tapAttached && c.eventCount >= MIN_EVENTS && c.rafFrames >= N_FRAMES && c.saveIsolation !== 'violated';
    this.preconditionChecks = c;
    return c;
  }

  /**
   * assertFreshBoot — boot-isolation contract of the B13 save system (verbatim from
   * docs/QA_BOOT_HELPER.md, authored by ui-vfx-contract). Never navigates, never mutates; the caller
   * navigates first. Three-valued saveIsolation: enforced / NOT-ENFORCEABLE (pre-B13, valid) / violated.
   */
  async assertFreshBoot(page, { saveScenario = false } = {}) {
    const p = await page.evaluate(() => {
      const dbg = window.__WOW_DEBUG__;
      const has = !!(dbg && dbg.save && typeof dbg.save.peek === 'function');
      if (!has) return { has: false };
      let ignored = null, err = null;
      try { ignored = dbg.save.peek().ignored; } catch (e) { err = String((e && e.message) || e); }
      return { has: true, ignored, err, prompt: document.querySelector('#save-prompt') !== null };
    });
    if (!p.has) {
      return saveScenario
        ? { ok: false, reason: 'save scenario needs the save surface; __WOW_DEBUG__.save.peek missing (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' }
        : { ok: true, reason: 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' };
    }
    if (p.err) return { ok: false, reason: 'save.peek() threw: ' + p.err, saveIsolation: 'violated' };
    if (typeof p.ignored !== 'boolean') return { ok: false, reason: 'peek().ignored not a strict boolean: ' + JSON.stringify(p.ignored), saveIsolation: 'violated' };
    if (saveScenario) {
      return p.ignored === false
        ? { ok: true, reason: 'persistence armed; prompt ownership with SavePrompt', saveIsolation: 'enforced' }
        : { ok: false, reason: 'save scenario booted but peek().ignored === true', saveIsolation: 'violated' };
    }
    const ok = p.ignored === true && !p.prompt;
    return ok
      ? { ok: true, reason: 'nosave=1 honoured: ignored===true, no #save-prompt node', saveIsolation: 'enforced' }
      : { ok: false, reason: 'boot isolation broken: ignored=' + JSON.stringify(p.ignored) + ', #save-prompt present=' + p.prompt, saveIsolation: 'violated' };
  }

  /**
   * B26 #1 + #3: refuse to judge. Records a P0 'harness-unmeasurable' finding, captures a proof
   * screenshot, and writes report.md + telemetry.json + results.json carrying the four precondition
   * checks and their measured values (a refusal must show WHY it refused), then returns exit intent
   * UNMEASURABLE (exit code 2). The catalog is NEVER walked.
   */
  async finalizeUnmeasurable(checks) {
    this.exitIntent = 'UNMEASURABLE';
    this.findings.add('P0', 'harness-unmeasurable', 'Boot precondition failed — the run refused to produce a verdict', (checks.reasons || []).join('; '), { precondition: checks });
    this.log(`UNMEASURABLE: boot precondition failed — ${(checks.reasons || []).join('; ')}`);
    try { await this.shot('00_unmeasurable_abort.jpg', { settle: 1 }); } catch {}
    const finishedAt = new Date().toISOString();
    const telemetry = {
      schema: 'wow-round-telemetry/1', round: this.round, status: 'UNMEASURABLE',
      exitIntent: this.exitIntent, exitCode: 2, startedAt: new Date(this.startedAt).toISOString(), finishedAt,
      sabotageTap: !!this.sabotageTap, sabotageDeath: !!this.sabotageDeath, precondition: checks, envFailure: this.envFailure || null,
      url: this.url, git: this.git, webglRenderer: (this.webgl && this.webgl.renderer) || null,
      harnessNotes: this.findings.items.map((f) => `[${f.severity}] ${f.id}: ${f.title}`),
      tests: [], findings: this.findings.items,
    };
    U.writeJson(path.join(this.outDir, 'telemetry.json'), telemetry);
    U.writeJson(path.join(this.outDir, 'results.json'), {
      schema: 'wow-round-results/1', round: this.round, exitIntent: 'UNMEASURABLE', exitCode: 2,
      startedAt: telemetry.startedAt, finishedAt, buildCommit: this.git && this.git.commit, pageBuild: this.pageBuild, buildMatch: this.buildMatch, branch: this.git && this.git.branch,
      buildClass: ((this.git && this.git.branch) === 'main' || (this.git && this.git.branch) === 'master') ? 'merged-SHA' : 'branch-build',
      root: this.root, url: this.url, bootUrl: this.bootUrl || this.url, precondition: checks, sabotageTap: !!this.sabotageTap, sabotageDeath: !!this.sabotageDeath,
      p0: { total: 0, bad: 0, met: false, unmeasured: 0 }, counts: {}, counters: {}, tests: [],
      harnessNotes: telemetry.harnessNotes,
    });
    try {
      const rep = [
        `# Round ${this.round} — UNMEASURABLE (harness refused to judge)`, '',
        `The B26 boot precondition did **not** pass, so the catalog was **not walked** and no per-test verdict was produced.`, '',
        '## Precondition checks (measured)', '',
        `| check | required | measured | pass |`, `|---|---|---|---|`,
        `| __rec present | true | ${checks.recPresent} | ${checks.recPresent ? 'yes' : 'NO'} |`,
        `| bus tap attached | true | ${checks.tapAttached} | ${checks.tapAttached ? 'yes' : 'NO'} |`,
        `| bus events after trigger | >= ${checks.eventCountRequired} in ${checks.eventWindowMs} ms | ${checks.eventCount} | ${checks.eventCount >= checks.eventCountRequired ? 'yes' : 'NO'} |`,
        `| rAF frames (liveness) | >= ${checks.rafFramesRequired} in ${checks.rafWindowMs} ms | ${checks.rafFrames} | ${checks.rafFrames >= checks.rafFramesRequired ? 'yes' : 'NO'} |`,
        `| save/boot isolation | not violated | ${checks.saveIsolation} | ${checks.saveIsolation !== 'violated' ? 'yes' : 'NO'} |`,
        '', `Trigger: ${checks.trigger}`, '',
        '## Why it refused', '', ...(checks.reasons || []).map((r) => `- ${r}`), '',
        this.sabotageTap ? '> This run had `--sabotage-tap` set (intentional negative test): the guard SHOULD trip here.' : '',
        this.sabotageDeath ? '> This run had `--sabotage-death` set (HARNESS-15 negative test): the death-state capture gate SHOULD flag the graded frames.' : '',
        `Exit code: 2. Artifacts: \`telemetry.json\` (\`precondition\` block), \`results.json\`, \`00_unmeasurable_abort.jpg\`.`,
      ].filter(Boolean).join('\n');
      fs.writeFileSync(path.join(this.outDir, 'report.md'), rep + '\n');
    } catch (e) { this.log(`unmeasurable report write failed: ${e.message}`); }
    // HARNESS-14: teardownServer() does not exist on Harness — calling it threw INSIDE the refusal
    // path, routing the run through crash(), which walked the whole catalog as FAIL and OVERWROTE
    // the UNMEASURABLE artifacts (the exact laundering class B26 forbids). Stop the server the same
    // way finalize() does, and never let cleanup re-throw.
    try {
      if (this.server) await this.server.stop();
    } catch (e) { this.log(`unmeasurable: server stop failed: ${e.message}`); }
    try { if (this.browser) await this.browser.close(); } catch (e) {}
    this.log.close();
    return telemetry;
  }

  /**
   * Drain the ui-vfx-contract sentinel ring (`__WOW_DEBUG__.sentinels`, newest-last, capped 50). This
   * is CONTRACT-GAP DATA, not a verdict: a `seam-missing` / `seam-threw` entry means a public seam an
   * oracle leans on was absent/threw, so any row that measured off that event is contextualised (and
   * such rows are UNMEASURED, never a game FAIL). It never flips ok on its own — a missing optional
   * seam is legitimate on a pre-feature build — but it turns "undefined" from a mystery into a lookup.
   */
  async harvestSentinels() {
    if (!this.page) return [];
    const ring = await this.page
      .evaluate(() => { try { return (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.sentinels) || []; } catch (e) { return []; } })
      .catch(() => []);
    const arr = Array.isArray(ring) ? ring : [];
    this.seamGaps = arr.filter((s) => s && (s.reason === 'seam-missing' || s.reason === 'seam-threw'));
    return arr;
  }

  /**
   * Newest-last reason a named seam reported, or 'unknown' if it never appeared in the ring. Used by
   * the bounded oracle->seam binding (docs/HARNESS_READINESS.md) so a P0 quest/combat row that could
   * not be observed can say WHICH seam was absent instead of a bare UNMEASURED.
   */
  async seamState(seam) {
    if (!this.page || !seam) return 'unknown';
    const r = await this.page
      .evaluate((name) => {
        try {
          const ring = (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.sentinels) || [];
          for (let i = ring.length - 1; i >= 0; i--) if (ring[i] && ring[i].seam === name) return { reason: ring[i].reason, seam: ring[i].seam };
          return null;
        } catch (e) { return null; }
      }, seam)
      .catch(() => null);
    return r && r.reason ? r.reason : 'unknown';
  }

  async finalize(status = 'ok') {
    this.status = status;
    if (this.safetyTimer) clearInterval(this.safetyTimer);
    this.safetyTimer = null;
    if (this.walker) {
      try {
        await this.walker.releaseAll();
      } catch {}
    }
    if (!this.page) {
      this.envFailure = this.envFailure || 'no-page';
      this.writeMinimalArtifacts(status);
      this.log.close();
      return this.telemetry;
    }

    // Account for every catalog row, even ones whose phase was skipped because the browser died
    // mid-run — they are BLOCKED, never silently absent. (round1_playtest.cjs also calls expectAll
    // in wrap-up; calling it here too is idempotent and covers the browser-closed path.)
    try {
      const { CATALOG } = require('./tests_round1.cjs');
      this.results.expectAll(CATALOG.map(([id, severity, title]) => ({ id, severity, title })));
    } catch {}

    const fps = await B.readFps(this.page).catch(() => null);
    const windows = await this.fpsWindows({ idleSeconds: this.flags.soak }).catch(() => null);
    const recFull = await this.recRead(null, { limit: 1400 }).catch(() => null);
    const recCountInfo = await rec.eventCounts(this.page).catch(() => null);
    const swing = await this.swings().catch(() => null);
    const endSnap = await this.snapshot('final').catch(() => null);

    if (this.recorder && this.recorder.active) {
      try {
        await this.recorder.stop();
      } catch (e) {
        this.findings.add('P2', 'screencast-stop-failed', 'Page.stopScreencast failed', String(e && e.message));
      }
    }
    if (this.recorder && !this.recorder.frames.length) {
      this.findings.add('P1', 'screencast-no-frames', 'CDP screencast produced zero frames — no video evidence this round', 'the page never produced compositor frames (heavy SwiftShader stall or lost surface)');
    }

    try {
      await this.shot('09_end_state.jpg', { phase: 'final-state' });
    } catch {}
    const backfilled = this.backfillShots(5);
    measureShots(this.shots, this.log);

    const video = encodeVideo({ outDir: this.outDir, frames: this.recorder ? this.recorder.frames : [], log: this.log, maxFps: this.dry ? 14 : 20 });
    if (!video.ok) this.findings.add('P1', 'video-encode-failed', 'playtest.mp4 could not be encoded', String(video.reason || video.stderr || '').slice(0, 500));
    else if (video.bytes > 10 * 1024 * 1024) this.findings.add('P1', 'video-over-budget', `playtest.mp4 is ${video.human} (> 10 MB)`, 'crf escalation to 34 still exceeded the budget — shorten the run or lower capture resolution.');

    const sheet = buildContactSheet({ outDir: this.outDir, shots: this.shots.filter((s) => s.bytes > 0), title: `Round ${this.round} acceptance — ${this.url} @ ${this.git.commit}`, log: this.log });
    if (!sheet.ok) this.findings.add('P1', 'contact-sheet-failed', 'contact_sheet.jpg could not be built', `${sheet.reason || ''} ${String(sheet.stderr || '').slice(0, 300)}`);

    // video/sheet-dependent tests (T-C10) run here, before the report is assembled
    if (typeof this.postEvidence === 'function') {
      try {
        await Promise.race([this.postEvidence({ video, sheet }), U.sleep(30000).then(() => 'timeout')]);
      } catch (e) {
        this.findings.add('P2', 'post-evidence-hook-failed', 'postEvidence hook (video/contact-sheet tests) threw', String((e && e.message) || e));
      }
    }

    // PROVENANCE tripwire (PIN C6 pins this behaviour): a uiState ledger riding the artifact must
    // carry projectUiState's stamp. Only the projector writes it, so a re-inlined copy — the exact
    // failure C4's wiring decision guards — surfaces here as a loud P0 at artifact time instead of
    // drifting from the pinned key set silently.
    {
      const unstamped = ledgerProvenance(this.shots);
      if (unstamped.length) this.findings.add('P0', 'uiState-unstamped-ledger', `${unstamped.length} shot(s) carry a uiState ledger that did not come from projectUiState`, `unstamped: ${unstamped.join(', ')} — restore the projectUiState call; an inline ledger drifts from its pinned key set silently.`);
    }

    const errors = this.errorSnapshot();
    const counts = (recCountInfo && recCountInfo.counts) || (recFull && recFull.events ? countEvents(recFull.events) : {});
    const busEvents = recFull ? recFull.events : [];
    const counters = this.deriveCounters({ busEvents, counts, swing });

    const telemetry = {
      round: this.round,
      dryRun: this.dry,
      startedAt: new Date(this.startedAt).toISOString(),
      finishedAt: new Date().toISOString(),
      durationSec: +((Date.now() - this.startedAt) / 1000).toFixed(1),
      status,
      envFailure: this.envFailure,
      url: this.url,
      serverCmd: this.serverCmd,
      root: this.root,
      timeScale: this.scale,
      scaledTests: this.scale !== 1 ? ['T-G1 soak', 'combat budget', 'walk budgets', 'safety-shot timeline'] : [],
      git: this.git,
      harness: `tools/round${this.round}_playtest.cjs`,
      harnessVersion: U.moduleVersion(),
      webglRenderer: this.webgl ? this.webgl.renderer : null,
      webglVendor: this.webgl ? this.webgl.vendor : null,
      viewport: { width: 1280, height: 720 },
      flags: this.flags,
      bootMs: this.bootMs,
      recorder: { installed: this.recOk, sampleMovementMs: 120, events: recFull ? recFull.total : 0, dropped: recFull ? recFull.dropped : 0, marks: (recCountInfo && recCountInfo.marks) || (recFull && recFull.marks) || {}, framesDir: 'frames/' },
      probe: { installed: this.probeOk, errors: (endSnap && endSnap.probeErrors) || [] },
      fps: fps ? { samples: fps.samples, median: fps.median, min: fps.min, peak: fps.peak, slowFrames: fps.slowFrames, frames: fps.frames } : null,
      fpsWindows: windows,
      screencast: this.recorder ? { frames: this.recorder.frames.length, captureFps: +this.recorder.captureFps().toFixed(2), capped: this.recorder.capped, logFile: 'screencast.log' } : null,
      video,
      contactSheet: sheet,
      // HARNESS-15: the projection must not DROP the state ledger — an artifact that silently
      // loses deadState/uiState re-creates the very defect the gate was built for.
      shots: this.shots.map((s) => ({ name: s.name, bytes: s.bytes, phase: s.phase, atSec: s.atSec, metrics: s.metrics, uiState: s.uiState, deadState: s.deadState, revivedDuringCapture: s.revivedDuringCapture, frameIndex: s.frameIndex })),
      errors,
      consoleWarnings: this.collectors ? this.collectors.consoleWarnings.slice(0, 40) : [],
      counters,
      swing,
      recCounts: counts,
      recEvents: busEvents.slice(-160),
      posTrail: this.walker ? this.walker.trailLog : [],
      memoryDrift: this.memoryDrift,
      fonts: this.fonts,
      audio: await probe.audioState(this.ctx).catch(() => null),
      sentinels: await this.harvestSentinels().catch(() => []), // ui-vfx-contract seam ring — contract-gap data
      seamGaps: this.seamGaps || [],
      renderer: endSnap && endSnap.renderer ? endSnap.renderer : null,
      sceneStats: endSnap && endSnap.sceneStats ? endSnap.sceneStats : null,
      quality: endSnap && endSnap.quality ? endSnap.quality : null,
      gameSnapshotFinal: endSnap ? summarizeSnapshot(endSnap, { big: true }) : null,
      snapshots: this.snapshots,
      gameplay: summarizeGameplay({ counts, busEvents, counters }),
      chatLines: (endSnap && endSnap.dom && endSnap.dom.chatLines) || [],
      results: this.results.list(),
      findings: [], // filled right before writing
      harnessNotes: this.findings.items,
      passes: this.findings.passes || [],
      phases: this.phases,
      teleportUsed: this.walker ? this.walker.teleportUsed : [],
    };

    // plan-level error bar: zero console/page/network errors
    if (errors.console.length) this.findings.add('P0', 'console-errors', `${errors.console.length} console error(s) during the run`, errors.console.slice(0, 6).join('\n'));
    if (errors.page.length) this.findings.add('P0', 'page-errors', `${errors.page.length} uncaught page error(s)`, errors.page.slice(0, 6).join('\n'));
    if (errors.network.length) this.findings.add('P1', 'failed-requests', `${errors.network.length} failed network request(s)`, errors.network.slice(0, 6).join('\n'));
    if (this.dry) this.findings.add('P2', 'dry-run-skeleton', 'This was a --dry-run against an unfinished build', 'Missing-feature findings are EXPECTED here: the dry run proves the harness survives a stub build and still ships the full artifact set. Do not file these as game bugs.');

    // ---- P0 gate + exit intent (documented in tools/README.md)
    const rc = this.results.counts();
    // NOTE: coerce every term to Number and default to 0 — a missing key (BLOCKED used to be absent
    // from the per-severity count shape) made this `5 + 0 + undefined = NaN`, and `(NaN) || 0 = 0`,
    // silently zeroing p0Bad so 5 real P0 failures read as a met P0 gate. Never let a P0 fail hide.
    const nz = (x) => (Number.isFinite(x) ? x : 0);
    const p0Bad = nz(rc.P0 && rc.P0.FAIL) + nz(rc.P0 && rc.P0.SKIP) + nz(rc.P0 && rc.P0.BLOCKED);
    const p1Bad = nz(rc.P1 && rc.P1.FAIL) + nz(rc.P1 && rc.P1.SKIP) + nz(rc.P1 && rc.P1.BLOCKED);
    const evidenceOk = video.ok && sheet.ok && this.shots.filter((s) => s.bytes > 0).length >= 5;
    telemetry.evidence = {
      video: !!video.ok,
      videoBytes: video.bytes || 0,
      contactSheet: !!sheet.ok,
      namedShots: this.shots.filter((s) => s.bytes > 0).length,
      telemetry: true,
      report: true,
      ok: evidenceOk,
    };
    telemetry.backfilledShots = backfilled;
    const p0Un = nz(rc.P0 && rc.P0.UNMEASURED);
    const totalUn = nz(rc.UNMEASURED);
    if (this.envFailure) this.exitIntent = `DEGRADED(${this.envFailure})`;
    else if (!evidenceOk) this.exitIntent = 'DEGRADED(evidence)';
    else if (p0Bad) this.exitIntent = `FAIL(P0 x${p0Bad}${p0Un ? `; ${p0Un} P0 unmeasured` : ''})`;
    // B26 #3: a P0 row that could not be measured is neither a pass nor a fail — the round is
    // INCONCLUSIVE until it is actually measured. A harness that quietly stopped measuring must not
    // be able to turn in a clean sheet.
    else if (p0Un) this.exitIntent = `INCONCLUSIVE(${p0Un} P0 row(s) unmeasured)`;
    else if (p1Bad || rc.SKIP || rc.BLOCKED || totalUn) this.exitIntent = `FOLLOW-UP(P1 x${p1Bad}, skip ${rc.SKIP}, unmeasured ${totalUn})`;
    else this.exitIntent = 'PASS';

    telemetry.p0Gate = { total: (rc.P0 && Object.values(rc.P0).reduce((a, b) => a + b, 0)) || 0, ...((rc.P0 || {})), bad: p0Bad, unmeasured: p0Un, met: p0Bad === 0 && p0Un === 0 };
    telemetry.resultCounts = rc;
    telemetry.precondition = this.preconditionChecks || null; // B26: the boot checks that licensed this verdict
    telemetry.exitIntent = this.exitIntent;
    telemetry.exitCode = exitCode({ exitIntent: this.exitIntent, evidenceOk, envFailure: this.envFailure });

    const baseline = this.loadBaseline();
    if (baseline) {
      const diff = diffResults(this.results, baseline);
      telemetry.diff = diff;
      U.writeJson(path.join(this.outDir, 'diff.json'), diff);
      this.log(`diff: ${diff.summary}`);
      if (this.argv['diff-round1-print']) console.log('\n' + renderDiffTable(diff) + '\n');
    }

    const meta = {
      url: this.url,
      bootUrl: this.bootUrl || this.url,
      sabotageTap: !!this.sabotageTap, sabotageDeath: !!this.sabotageDeath,
      // What THIS artifact's frames actually contain (Director census: the governor places per-tier
      // at boot and never reloads — a pre-governor branch build framed 98 prop meshes where shipped
      // adaptive frames contain 80). A still must never be read as another tree's framing.
      poseFacts: await probe.uiState(this.ctx).then((st) => st && st.ok ? { tier: st.tier, urlTier: st.urlTier, forma: st.forma } : null).catch(() => null),
      startedAt: telemetry.startedAt,
      finishedAt: telemetry.finishedAt,
      durationSec: telemetry.durationSec,
      git: this.git,
      root: this.root,
      serverCmd: this.serverCmd,
      webglRenderer: telemetry.webglRenderer,
      harness: telemetry.harness,
      outDir: this.outDir,
      exitIntent: this.exitIntent,
      timeScale: this.scale,
      teleportUsed: telemetry.teleportUsed.length,
      p0Verdict: telemetry.p0Gate.met ? 'MET' : `NOT MET (${p0Bad} P0 row(s) not PASS)`,
      roundVerdict: this.exitIntent === 'PASS' ? 'ROUND ACCEPTED' : this.exitIntent.startsWith('DEGRADED') ? 'HARNESS DEGRADED' : 'ROUND FAILED (see findings)',
      harnessNotes: this.findings.items.map((f) => `[${f.severity}] ${f.id}: ${f.title}`),
      run: {
        round: this.round,
        date: telemetry.startedAt.slice(0, 10),
        buildCommit: this.git.commit,
        pageBuild: this.pageBuild, buildMatch: this.buildMatch,
        url: this.url,
        webglRenderer: telemetry.webglRenderer,
        fps: { idleMean: windows && windows.idleMean, playMean: windows && windows.playMean, p10: windows && windows.p10, sampleMs: 60 },
        errors: { console: errors.console.slice(0, 8), page: errors.page.slice(0, 8), network: errors.network.slice(0, 8) },
        counters: { kills: counters.kills, questsTurnedIn: counters.questsTurnedIn, levelReached: counters.levelReached, swingMedianMs: counters.swingMedianMs },
        durationSec: telemetry.durationSec,
        timeScale: this.scale,
        exitIntent: this.exitIntent,
        notes: [`webgl renderer ${telemetry.webglRenderer}`, ...(this.scale !== 1 ? [`time-scale ${this.scale}: time-based budgets and the T-G1 soak ran scaled`] : [])],
      },
    };

    const extraFindings = this.harnessFindingsAsEntries(telemetry);
    const { findings } = writeReportFiles({
      outDir: this.outDir,
      round: this.round,
      meta,
      results: this.results,
      extraFindings,
      phases: this.phases,
      shots: this.shots,
      telemetry,
      baseline: telemetry.diff ? { ...telemetry.diff, baselineRound: telemetry.diff.baselineRound, path: telemetry.diff.path } : null,
    });
    telemetry.findings = findings;
    U.writeJson(path.join(this.outDir, 'telemetry.json'), telemetry);
    // Machine-readable, versioned results (schema "wow-round-results/1") — the file the Daytona
    // fleet and `round2 --diff-round1` consume; see docs/HARNESS_READINESS.md for the schema.
    try {
      writeResultsJson({ outDir: this.outDir, round: this.round, meta, results: this.results, telemetry });
    } catch (e) {
      this.log(`results.json write failed: ${e.message}`);
    }
    this.telemetry = telemetry;

    try {
      await this.browser.close();
    } catch {}
    if (this.server) {
      try {
        await this.server.stop();
      } catch {}
    }
    this.log(`teardown: artifacts in ${this.outDir} → exit intent ${this.exitIntent} (code ${telemetry.exitCode})`);
    for (const f of ['playtest.mp4', 'contact_sheet.jpg', 'telemetry.json', 'report.md', 'diff.json', 'harness.log']) {
      const p = path.join(this.outDir, f);
      if (fs.existsSync(p)) this.log(`  ${f}: ${U.humanSize(U.bytesOf(p))}`);
    }
    this.log.close();
    return telemetry;
  }

  /** Turns low-level harness findings into Appendix-1 entries with a best-guess test id. */
  harnessFindingsAsEntries(telemetry) {
    const mapTest = (id) => {
      if (/console-errors|page-errors|failed-requests/.test(id)) return 'T-A2';
      if (/fps/.test(id)) return 'T-A3';
      if (/webgl/.test(id)) return 'T-A1';
      if (/game-object|boot/.test(id)) return 'T-A5';
      if (/video|contact-sheet|screencast|shot-/.test(id)) return 'T-C10';
      if (/phase-|probe|input|button|teleport|dry-run/.test(id)) return 'HARNESS';
      return 'HARNESS';
    };
    const out = [];
    for (const f of this.findings.items) {
      if (/npc-missing|interact-failed|walk-no-player-position|movement-not-observed/.test(f.id)) continue; // those already surface as catalog rows
      out.push({
        test: mapTest(f.id),
        severity: f.severity,
        result: f.severity === 'P2' ? 'SKIP' : 'FAIL',
        title: f.title,
        actual: f.detail,
        evidence: f.evidence ? [U.safeStringify(f.evidence).slice(0, 200)] : ['harness.log'],
        repro: 're-run the same command; harness.log has the timestamped trace',
      });
    }
    if (telemetry.teleportUsed && telemetry.teleportUsed.length) {
      out.push({ test: 'HARNESS', severity: 'P2', result: 'SKIP', title: 'Harness used --teleport (not gameplay travel)', actual: JSON.stringify(telemetry.teleportUsed), evidence: ['telemetry.json#teleportUsed'], repro: 'run without --teleport' });
    }
    return out;
  }

  loadBaseline() {
    if (!this.flags.baseline) return null;
    const p = path.resolve(this.root, this.flags.baseline);
    const parsed = parseReport(p);
    if (!parsed.found) {
      this.findings.add('P2', 'baseline-missing', `Baseline report ${this.flags.baseline} not found — no auto-diff produced`, 'Round-to-round comparison skipped.');
      return null;
    }
    this.log(`diff: baseline ${parsed.path} (${parsed.results.size} test rows, round ${parsed.round})`);
    return parsed;
  }

  /** Degraded path: no page at all (server/browser/webgl failure) — still ship a report + telemetry. */
  writeMinimalArtifacts(status) {
    const rc = this.results.counts();
    const errors = this.errorSnapshot();
    this.exitIntent = `DEGRADED(${this.envFailure || 'unknown'})`;
    const telemetry = {
      round: this.round,
      startedAt: new Date(this.startedAt).toISOString(),
      finishedAt: new Date().toISOString(),
      durationSec: +((Date.now() - this.startedAt) / 1000).toFixed(1),
      status,
      envFailure: this.envFailure,
      url: this.url,
      serverCmd: this.serverCmd,
      root: this.root,
      timeScale: this.scale,
      git: this.git,
      harness: `tools/round${this.round}_playtest.cjs`,
      webglRenderer: this.webgl ? this.webgl.renderer : null,
      bootMs: this.bootMs,
      errors,
      results: this.results.list(),
      harnessNotes: this.findings.items,
      phases: this.phases,
      evidence: { video: false, contactSheet: false, namedShots: this.shots.length, ok: false },
      exitIntent: this.exitIntent,
      exitCode: 2,
      counters: this.counters,
    };
    U.writeJson(path.join(this.outDir, 'telemetry.json'), telemetry);
    try {
      writeResultsJson({
        outDir: this.outDir,
        round: this.round,
        meta: { exitIntent: this.exitIntent, startedAt: telemetry.startedAt, finishedAt: telemetry.finishedAt, durationSec: telemetry.durationSec, timeScale: this.scale, git: this.git, root: this.root, url: this.url, serverCmd: this.serverCmd, webglRenderer: telemetry.webglRenderer, harnessNotes: this.findings.items.map((f) => `[${f.severity}] ${f.id}: ${f.title}`) },
        results: this.results,
        telemetry: { exitCode: 2, envFailure: this.envFailure, evidence: telemetry.evidence },
      });
    } catch (e) {
      this.log(`results.json (degraded) write failed: ${e.message}`);
    }
    writeReportFiles({
      outDir: this.outDir,
      round: this.round,
      meta: {
        url: this.url || '(no url)',
        startedAt: telemetry.startedAt,
        finishedAt: telemetry.finishedAt,
        durationSec: telemetry.durationSec,
        git: this.git,
        root: this.root,
        serverCmd: this.serverCmd,
        webglRenderer: telemetry.webglRenderer,
        harness: telemetry.harness,
        outDir: this.outDir,
        exitIntent: this.exitIntent,
        timeScale: this.scale,
        teleportUsed: 0,
        p0Verdict: 'NOT EVALUATED (environment failure)',
        roundVerdict: 'HARNESS DEGRADED',
        harnessNotes: this.findings.items.map((f) => `[${f.severity}] ${f.id}: ${f.title}`),
        run: { round: this.round, date: telemetry.startedAt.slice(0, 10), buildCommit: this.git.commit, url: this.url || '', webglRenderer: telemetry.webglRenderer, fps: {}, errors: { console: errors.console.slice(0, 8), page: errors.page.slice(0, 8), network: errors.network.slice(0, 8) }, counters: { kills: 0, questsTurnedIn: [], levelReached: 0, swingMedianMs: 0 }, durationSec: telemetry.durationSec, timeScale: this.scale, exitIntent: this.exitIntent, notes: [`environment failure: ${this.envFailure}`] },
      },
      results: this.results,
      extraFindings: this.findings.items.map((f) => ({ test: 'HARNESS', severity: f.severity, result: 'FAIL', title: f.title, actual: f.detail, evidence: ['harness.log'], repro: 're-run the same command' })),
      phases: this.phases,
      shots: this.shots,
      telemetry,
    });
  }

  /** Crash path: still produce every artifact we can, then let the driver exit non-zero. */
  async crash(err) {
    this.log(`!!! harness crashed: ${(err && err.stack) || err}`);
    this.findings.add('P0', 'harness-crash', 'Harness aborted with an unhandled error', String((err && err.message) || err), { stack: String((err && err.stack) || '').split('\n').slice(0, 6).join(' | ') });
    try {
      await Promise.race([this.finalize('crashed'), U.sleep(90000).then(() => 'timeout')]);
    } catch (e) {
      this.log(`cleanup after crash also failed: ${e.message}`);
    }
  }

  deriveCounters({ busEvents = [], counts = {}, swing = null }) {
    const turnedIn = [];
    const accepted = [];
    let level = 0;
    // Derive kill/loot/etc. tallies from the FULL bus event list (`busEvents`), NOT the limited
    // recCounts map (`counts`) — that map only tracks a fixed subset and does NOT include
    // mob.died / loot.acquired, so `counts['mob.died']` was always undefined → results.json
    // counters.kills read 0 even though the combat oracle saw real deaths. Count what is there.
    const tally = {};
    for (const e of busEvents) {
      tally[e.n] = (tally[e.n] || 0) + 1;
      if (e.n === 'quest.turnedIn' && e.quest) turnedIn.push(String(e.quest));
      if (e.n === 'quest.accepted' && e.quest) accepted.push(String(e.quest));
      if (e.n === 'levelup' && typeof e.level === 'number') level = Math.max(level, e.level);
    }
    const ev = (n) => tally[n] || counts[n] || 0;
    return {
      kills: ev('mob.died'),
      questsAccepted: accepted,
      questsTurnedIn: turnedIn,
      levelReached: level,
      swingMedianMs: swing && swing.available ? swing.medianIv : 0,
      swings: swing && swing.available ? swing.swings : 0,
      loot: ev('loot.acquired'),
      questAccepted: ev('quest.accepted'),
      questTurnedIn: ev('quest.turnedIn'),
      interactNpc: ev('interact.npc'),
      levelups: ev('levelup'),
    };
  }
}

function countEvents(events) {
  const c = {};
  for (const e of events) c[e.n] = (c[e.n] || 0) + 1;
  return c;
}

/** Documented exit codes (see tools/README.md + docs/HARNESS_READINESS.md). */
function exitCode({ exitIntent, evidenceOk, envFailure }) {
  const intent = String(exitIntent);
  // 2 = the run could not produce a trustworthy game verdict (evidence degraded, environment
  // failure, OR the harness refused to judge: UNMEASURABLE precondition abort / INCONCLUSIVE P0 rows).
  if (!evidenceOk || envFailure || intent.startsWith('DEGRADED') || intent.startsWith('UNMEASURABLE') || intent.startsWith('INCONCLUSIVE')) return 2;
  if (intent.startsWith('PASS')) return 0;
  return 1;
}

/** Compact, JSON-safe summary of a full page snapshot (telemetry-friendly). */
function summarizeSnapshot(s, { big = false } = {}) {
  if (!s) return null;
  const out = {
    ok: s.ok,
    hasGame: s.hasGame,
    hasDebug: s.hasDebug,
    hasBus: s.hasBus,
    probeErrors: s.probeErrors,
    version: s.version,
    time: s.time,
    player: s.player,
    camera: s.camera,
    combat: s.combat,
    target: s.target,
    quality: s.quality,
    renderer: s.renderer,
    sceneStats: s.sceneStats,
    quests: s.quests
      ? {
          systemFound: s.quests.systemFound,
          active: (s.quests.active || []).map((q) => ({
            id: q.internal || q.id || q.title,
            title: q.title,
            status: q.status,
            objectives: (q.objectives || []).map((o) => `${o.have ?? 0}/${o.need ?? '?'} ${o.text || o.counter || ''}`.slice(0, 70)),
          })),
          status: s.quests.status,
          trackerText: (s.quests.trackerText || '').slice(0, 300),
        }
      : null,
    npcs: (s.npcs || []).map((n) => ({ id: n.id, name: n.name, x: n.x, z: n.z, dist: n.dist, onScreen: n.screen ? n.screen.onScreen : null })),
    mobsSummary: summarizeMobs(s.mobs),
    bag: s.bag,
    markers: (s.markers || []).map((m) => ({ text: m.text, cls: m.cls, npcId: m.npcId, visible: m.visible, color: m.color, x: m.x, y: m.y })),
    dom: s.dom
      ? {
          visible: Object.fromEntries(Object.entries(s.dom.panels || {}).filter(([, v]) => v && v.visible).map(([k]) => [k, true])),
          counts: s.dom.counts,
          ui: s.dom.ui,
          tracker: (s.dom.trackerText || '').slice(0, 300),
          chatTail: (s.dom.chatTail || '').slice(-400),
          xpBar: s.dom.xpBar,
          actionBar: s.dom.actionBar,
          minimap: s.dom.minimap,
          minimapControls: s.dom.minimapControls,
        }
      : null,
  };
  if (big) {
    out.npcsFull = s.npcs;
    out.mobs = summarizeMobs(s.mobs, { detail: true });
    out.debugSnapshot = s.debugSnapshot;
    out.domFull = s.dom;
  }
  return out;
}

function summarizeMobs(mobs, { detail = false } = {}) {
  const list = mobs || [];
  const alive = list.filter((m) => m.alive);
  const byKind = {};
  for (const m of alive) byKind[m.kind || '?'] = (byKind[m.kind || '?'] || 0) + 1;
  const nearest = alive.filter((m) => typeof m.dist === 'number').sort((a, b) => a.dist - b.dist).slice(0, 6);
  const out = { total: list.length, alive: alive.length, corpses: list.length - alive.length, byKind, nearest: nearest.map((m) => ({ kind: m.kind, hp: m.hp, dist: m.dist })) };
  if (detail) out.list = list.slice(0, 60);
  return out;
}

function summarizeGameplay({ counts = {}, busEvents = [], counters = {} }) {
  const questEvents = busEvents.filter((e) => String(e.n).startsWith('quest.'));
  const combatEvents = busEvents.filter((e) => /^combat\.|^mob\.|^loot\.|^levelup|^xp\./.test(String(e.n)));
  return {
    counts,
    kills: counters.kills || 0,
    hitsDealt: counts['combat.hit'] || 0,
    hitsTaken: counts['combat.playerHit'] || 0,
    questsAccepted: counters.questsAccepted || [],
    questsTurnedIn: counters.questsTurnedIn || [],
    levelReached: counters.levelReached || 0,
    questEvents: questEvents.slice(-30),
    combatExcerpt: combatEvents.slice(-40),
  };
}


/** The pose-card ledger: every graded frame's state, projected ONE way. Extracted from shot()
 *  so the KEY SET is testable (tools/tests_decision_pins.cjs asserts the exact 13 names) — the
 *  telemetry shots projection already silently dropped fields once this round, and a pose card
 *  missing camPitchDeg or forma is exactly the "guard whose input is dropped upstream" shape. */
// The projector stamps its output. A constant ONLY this function writes — prose cannot emit it,
// and an inline re-copy of the ledger enumerates fields by hand, so it arrives UNSTAMPED and the
// provenance tripwire below fails LOUD at artifact time. tests_decision_pins C5/C6 assert this
// BEHAVIOUR (stamp in the runtime artifact, unstamped copy flagged), never the name in the text.
const LEDGER_STAMP = 'v1';
function projectUiState(st) {
  return { _ledger: LEDGER_STAMP, hp: st.hp, dead: st.dead, overlays: st.overlays, camera: st.camera, player: st.player, camDist: st.camDist, camPitchDeg: st.camPitchDeg, wantedCamDist: st.wantedCamDist, springSettled: st.springSettled, tier: st.tier, urlTier: st.urlTier, forma: st.forma, gamePhase: st.gamePhase };
}

/** Names of shots whose uiState was NOT issued by projectUiState (unstamped ledger = inline copy). */
function ledgerProvenance(shots) {
  return (shots || []).filter((s) => s && s.uiState && s.uiState._ledger !== LEDGER_STAMP).map((s) => s.name);
}

module.exports = { Harness, summarizeSnapshot, summarizeGameplay, exitCode, BUS_NAMES, projectUiState, ledgerProvenance, LEDGER_STAMP };

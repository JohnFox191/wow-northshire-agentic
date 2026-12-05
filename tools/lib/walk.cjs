'use strict';
/**
 * walk.cjs — real-input locomotion driver.
 *
 * Only genuine keyboard/mouse events are injected (page.keyboard / page.mouse), never a state
 * poke. Because the camera yaw is not part of the frozen contract, the driver MEASURES the
 * world-space direction each movement key produces (tap key → read position delta) and derives
 * camera-relative offsets from that, so it converges whatever the game's internal convention is.
 * A closed-loop RMB drag learns the camera's yaw-per-pixel the same way.
 *
 * If the build exposes no player position, or movement does not move the avatar, the walk fails
 * softly: a finding is recorded and the caller can still run a scripted key recipe so the video
 * shows genuine travel attempts.
 */
const { clamp, sleep } = require('./util.cjs');
const probe = require('./probe.cjs');

/**
 * TEST_PLAN S2 movement helper, kept near-verbatim (down Shift → down key → wait → up):
 *   async function walk(ms, key='w', run=true){ if(run) await page.keyboard.down('Shift'); … }
 * Key names are CDP `code`s so the same helper works for strafing.
 */
async function s2walk(page, ms, key = 'KeyW', run = true) {
  if (run) await page.keyboard.down('Shift');
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
  if (run) await page.keyboard.up('Shift');
}

const shortAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

class Walker {
  constructor({ ctx, opts = {}, log } = {}) {
    this.ctx = ctx;
    this.page = ctx.page;
    this.log = log || (ctx && ctx.log) || ((...a) => console.log(...a));
    this.findings = ctx.findings || { add() {}, pass() {} };
    this.opts = { orbit: true, run: true, tapMs: 550, settleMs: 260, orbitAt: { x: 640, y: 150 }, ...opts };
    this.held = new Set();
    this.trailLog = [];
    this.t0 = Date.now();
    this.basis = null; // {wOffset,dOffset,source,wMag,dMag}
    this.yawPerPixel = -0.0035; // skeleton default; re-learned at runtime
    this.orbitBroken = false;
    this.teleportUsed = [];
  }

  async pos() {
    return probe.playerPos(this.ctx);
  }

  async setKeys(keys) {
    const want = new Set(keys);
    for (const k of this.held) {
      if (!want.has(k)) {
        try {
          await this.page.keyboard.up(k);
        } catch (e) {
          this.log(`walk: key up ${k} failed: ${e.message}`);
        }
      }
    }
    for (const k of want) {
      if (!this.held.has(k)) {
        try {
          await this.page.keyboard.down(k);
        } catch (e) {
          this.log(`walk: key down ${k} failed: ${e.message}`);
        }
      }
    }
    this.held = want;
  }

  async releaseAll() {
    await this.setKeys([]);
  }

  /** Tap one movement key and measure the resulting world-space delta. */
  async measureKey(key, { dist = 'w', ms } = {}) {
    const before = await this.pos();
    if (!before || before.x == null) return null;
    await this.setKeys([key]);
    await sleep(ms || this.opts.tapMs);
    await this.setKeys([]);
    await sleep(this.opts.settleMs);
    const after = await this.pos();
    if (!after || after.x == null) return null;
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    const mag = Math.hypot(dx, dz);
    return { key, dx, dz, mag, camYaw: after.camYaw ?? before.camYaw ?? null, from: before, to: after };
  }

  /**
   * Calibrate how W and D translate into world movement.
   * Returns { wAngle, dAngle, camYaw, source } where angles are atan2(x, z) world headings.
   */
  async calibrate({ label = 'calibrate' } = {}) {
    if (this.basis) return this.basis;
    const p0 = await this.pos();
    const fwd = await this.measureKey('KeyW');
    const side = await this.measureKey('KeyD');
    if (!fwd || !side) {
      this.findings.add(
        'P1',
        'walk-no-player-position',
        'Player position is not readable, so smart walking is impossible',
        'window.__game.player.position (or __WOW_DEBUG__) did not expose a position — the harness falls back to scripted key recipes only.',
        { label },
      );
      this.basis = { wAngle: p0 && p0.camYaw != null ? p0.camYaw : Math.PI, dAngle: (p0 && p0.camYaw != null ? p0.camYaw : Math.PI) - Math.PI / 2, camYaw: p0 ? p0.camYaw : null, source: 'default', wMag: 0, dMag: 0 };
      return this.basis;
    }
    const camYaw = fwd.camYaw ?? side.camYaw ?? null;
    const wMag = fwd.mag;
    const dMag = side.mag;
    if (wMag < 0.25) {
      this.findings.add(
        'P1',
        'movement-not-observed',
        'Holding W did not move the player',
        `key tap 'KeyW' for ${this.opts.tapMs}ms produced a ${wMag.toFixed(2)} m delta (expected 2–6 m)`,
        { from: fwd.from, to: fwd.to },
      );
    }
    if (dMag < 0.15) {
      this.findings.add('P2', 'strafe-not-observed', 'Holding D barely moved the player', `${dMag.toFixed(2)} m delta while strafing — steering may be coarse.`);
    }
    this.basis = {
      wAngle: Math.atan2(fwd.dx, fwd.dz),
      dAngle: Math.atan2(side.dx, side.dz),
      camYaw,
      wMag,
      dMag,
      source: wMag >= 0.25 ? 'measured' : 'measured-degenerate',
    };
    if (camYaw != null) {
      this.basis.wOffset = shortAngle(this.basis.wAngle - camYaw);
      this.basis.dOffset = shortAngle(this.basis.dAngle - camYaw);
    }
    this.log(`walk: calibrated W→${(this.basis.wAngle * 57.3).toFixed(0)}° D→${(this.basis.dAngle * 57.3).toFixed(0)}° (|W|=${wMag.toFixed(1)}m |D|=${dMag.toFixed(1)}m, ${this.basis.source})`);
    return this.basis;
  }

  /** Current world heading of W / D given the live camera yaw (offsets are stable). */
  async keyAngles(camYaw) {
    const b = await this.calibrate();
    if (camYaw == null || b.wOffset == null) return { wAngle: b.wAngle, dAngle: b.dAngle };
    return { wAngle: camYaw + b.wOffset, dAngle: camYaw + b.dOffset };
  }

  /** Closed-loop RMB drag so the camera faces the travel direction (real mouse events). */
  async orbitToHeading(desiredAngle, { maxDrags = 5, tolRad = 0.32 } = {}) {
    if (!this.opts.orbit || this.orbitBroken) return null;
    let lastErr = null;
    for (let i = 0; i < maxDrags; i++) {
      const p = await this.pos();
      if (!p || p.camYaw == null) return null;
      const ang = await this.keyAngles(p.camYaw);
      const err = shortAngle(desiredAngle - ang.wAngle);
      lastErr = err;
      if (Math.abs(err) <= tolRad) return err;
      const dxTotal = clamp(err / (this.yawPerPixel || -0.0035), -700, 700);
      const { x, y } = this.opts.orbitAt;
      const before = await this.pos();
      try {
        await this.page.mouse.move(x, y);
        await this.page.mouse.down({ button: 'right' });
        const steps = 6;
        for (let s = 1; s <= steps; s++) await this.page.mouse.move(x + (dxTotal * s) / steps, y);
        await this.page.mouse.up({ button: 'right' });
      } catch (e) {
        this.findings.add('P2', 'orbit-input-failed', 'Camera drag could not be dispatched', String(e && e.message));
        this.orbitBroken = true;
        return null;
      }
      await sleep(160);
      const after = await this.pos();
      if (before && after && before.camYaw != null && after.camYaw != null) {
        const dyaw = shortAngle(after.camYaw - before.camYaw);
        if (Math.abs(dyaw) > 0.02 && Math.abs(dxTotal) > 2) {
          this.yawPerPixel = clamp(dyaw / dxTotal, -0.05, 0.05);
        } else if (i === maxDrags - 1 && Math.abs(err) > tolRad) {
          this.orbitBroken = true;
          this.findings.add(
            'P1',
            'camera-orbit-ineffective',
            'Right-mouse drag does not rotate the camera',
            `dragged ${Math.round(dxTotal)} px horizontally; camera yaw changed ${(shortAngle(after.camYaw - before.camYaw) * 57.3).toFixed(1)}°. Without camera control the harness can only strafe (A/D), which looks wrong on video.`,
            { before: before.camYaw, after: after.camYaw },
          );
        }
      }
    }
    return lastErr;
  }

  /** Zoom the follow camera (real wheel events). */
  async zoom(deltaY, steps = 3) {
    try {
      await this.page.mouse.move(640, 400);
      for (let i = 0; i < steps; i++) {
        await this.page.mouse.wheel(0, deltaY);
        await sleep(120);
      }
      return true;
    } catch (e) {
      this.findings.add('P2', 'wheel-input-failed', 'Wheel zoom input failed', String(e && e.message));
      return false;
    }
  }

  /**
   * Walk to a world coordinate using genuine WASD(+Shift) keystrokes, re-aiming ~3×/s.
   * @returns {ok, dist, seconds, reason}
   */
  async towards(tx, tz, { maxSec = 40, arrive = 3.5, label = 'walk', orbit = true, slow = false, stallSec = 9 } = {}) {
    const t0 = Date.now();
    await this.calibrate();
    let best = Infinity;
    let lastProgress = Date.now();
    let lastTrail = 0;
    let started = await this.pos();
    if (!started || started.x == null) {
      return { ok: false, reason: 'no-player-position', dist: null, seconds: 0 };
    }
    best = Math.hypot(tx - started.x, tz - started.z);
    let nudge = 0;
    for (;;) {
      const p = await this.pos();
      if (!p || p.x == null) break;
      const dist = Math.hypot(tx - p.x, tz - p.z);
      if (dist <= arrive) {
        await this.setKeys([]);
        const secs = +((Date.now() - t0) / 1000).toFixed(1);
        this.log(`walk: ${label} arrived (${dist.toFixed(1)} m in ${secs}s)`);
        return { ok: true, dist, seconds: secs };
      }
      if (dist < best - 0.6) {
        best = dist;
        lastProgress = Date.now();
      }
      const elapsed = (Date.now() - t0) / 1000;
      if (Date.now() - lastTrail > 1000) {
        lastTrail = Date.now();
        this.trailLog.push({ t: this.nowSec(), label: `${label}:walk`, x: p.x, z: p.z, distToTarget: +dist.toFixed(1) });
        if (this.trailLog.length > 500) this.trailLog.shift();
      }
      if (Date.now() - t0 > maxSec * 1000) {
        await this.setKeys([]);
        this.findings.add('P2', `walk-incomplete-${label}`, `Walk '${label}' timed out before arriving`, `stopped ${dist.toFixed(1)} m from target after ${elapsed.toFixed(0)} s (best ${best.toFixed(1)} m)`, { label, dist: +dist.toFixed(1) });
        return { ok: false, reason: 'timeout', dist: +dist.toFixed(1), seconds: +elapsed.toFixed(1) };
      }
      const dirAngle = Math.atan2(tx - p.x, tz - p.z);
      if (orbit) await this.orbitToHeading(dirAngle);
      const live = await this.pos();
      const ang = await this.keyAngles(live ? live.camYaw : p.camYaw);
      const W = { x: Math.sin(ang.wAngle), z: Math.cos(ang.wAngle) };
      const D = { x: Math.sin(ang.dAngle), z: Math.cos(ang.dAngle) };
      const dir = { x: (tx - p.x) / (dist || 1), z: (tz - p.z) / (dist || 1) };
      const f = dir.x * W.x + dir.z * W.z;
      const r = dir.x * D.x + dir.z * D.z;
      const keys = [];
      if (f > 0.25) keys.push('KeyW');
      else if (f < -0.25) keys.push('KeyS');
      if (r > 0.3) keys.push('KeyD');
      else if (r < -0.3) keys.push('KeyA');
      if (!slow && this.opts.run && dist > 12 && f > 0.25) keys.push('ShiftLeft');
      // stalled? wiggle sideways to get around props instead of grinding into them
      if (Date.now() - lastProgress > stallSec * 1000 && nudge < 6) {
        nudge++;
        await this.setKeys([nudge % 2 ? 'KeyA' : 'KeyD', 'KeyW']);
        await sleep(900);
        continue;
      }
      await this.setKeys(keys);
      await sleep(slow ? 260 : 320);
    }
    await this.setKeys([]);
    return { ok: false, reason: 'pos-lost', dist: null, seconds: +((Date.now() - t0) / 1000).toFixed(1) };
  }

  /** Guaranteed travel fallback: fixed key recipe (also used when position is unreadable). */
  async scripted(recipe, label = 'scripted') {
    const t0 = Date.now();
    for (const step of recipe || []) {
      await this.setKeys(step.keys);
      await sleep(step.ms);
    }
    await this.setKeys([]);
    const p = await this.pos();
    const secs = +((Date.now() - t0) / 1000).toFixed(1);
    this.log(`walk: scripted '${label}' done (${secs}s, pos ${p ? `${p.x},${p.z}` : 'unknown'})`);
    return { seconds: secs, pos: p };
  }

  /** Records the current position into the telemetry trail. */
  async trail(label = '') {
    const p = await this.pos();
    if (p && p.x != null) {
      this.trailLog.push({ t: this.nowSec(), label, x: p.x, z: p.z, camYaw: p.camYaw ?? null });
      if (this.trailLog.length > 500) this.trailLog.shift();
    }
    return p;
  }

  nowSec() {
    return +((Date.now() - (this.t0 || Date.now())) / 1000).toFixed(1);
  }

  /**
   * TEST_PLAN T-C4 / T-C7 style travel: short 1.5 s hops (re-aiming the camera between them)
   * until an in-world condition holds, e.g. `p => p.z >= 22 && p.z <= 34 && Math.abs(p.x) < 8`.
   * Uses only real keystrokes; a stall (position not changing) is reported, never hung on.
   */
  async hopUntil(predicate, { maxSec = 25, hopMs = 1500, key = 'KeyW', run = true, label = 'hop', orbit = true, towards = null } = {}) {
    const t0 = Date.now();
    const first = await this.pos();
    this.trailLog.push({ t: this.nowSec(), label: `${label}:start`, x: first ? first.x : null, z: first ? first.z : null });
    let stalls = 0;
    let last = await this.pos();
    for (;;) {
      const p = await this.pos();
      if (!p || p.x == null) {
        this.findings.add('P1', `hop-no-position-${label}`, `Hop travel '${label}' cannot verify progress`, 'the build exposes no readable player position, so hop travel is blind.');
        return { ok: false, reason: 'no-player-position', seconds: +((Date.now() - t0) / 1000).toFixed(1) };
      }
      let done = false;
      try {
        done = !!(await predicate(p));
      } catch (e) {
        this.log(`hopUntil ${label}: predicate error ${e.message}`);
      }
      if (done) {
        await this.setKeys([]);
        this.trailLog.push({ t: this.nowSec(), label: `${label}:arrived`, x: p.x, z: p.z });
        const secs = +((Date.now() - t0) / 1000).toFixed(1);
        this.log(`walk: ${label} condition met at (${p.x},${p.z}) in ${secs}s`);
        return { ok: true, seconds: secs, pos: p };
      }
      if (Date.now() - t0 > maxSec * 1000) {
        await this.setKeys([]);
        this.findings.add('P2', `hop-incomplete-${label}`, `Hop travel '${label}' timed out`, `after ${maxSec}s position is (${p.x},${p.z}) and the condition was never met`);
        return { ok: false, reason: 'timeout', seconds: +maxSec, pos: p };
      }
      if (last && last.x != null && Math.hypot(p.x - last.x, p.z - last.z) < 0.4) stalls++;
      else stalls = 0;
      last = p;
      if (stalls >= 3) {
        await this.setKeys([]);
        this.findings.add('P1', `hop-stalled-${label}`, `Hop travel '${label}' stalled (player not moving)`, `three consecutive hops moved <0.4 m at (${p.x},${p.z}) — movement input is ignored or the avatar is blocked`);
        return { ok: false, reason: 'stalled', seconds: +((Date.now() - t0) / 1000).toFixed(1), pos: p };
      }
      if (orbit && towards) await this.orbitToHeading(Math.atan2(towards[0] - p.x, towards[1] - p.z));
      await this.setKeys(run ? ['ShiftLeft', key] : [key]);
      await sleep(hopMs);
      await this.setKeys([]);
      await sleep(120);
      await this.trail(label);
    }
  }

  /** Face a specific world point without moving (used before NPC interactions / combat).
   *  KEYSTROKE/DRIVE orbit verified against live camYaw — NOT the debug seam: __WOW_DEBUG__
   *  exposes no face() (Director 2026-12-05: face is a teleport OPTION, yaw-only is aimAt()), and
   *  a silent no-op here would make every "named pose + face(target)" label a lie. A failed orbit
   *  is now LOUD. */
  async face(tx, tz) {
    const p = await this.pos();
    if (!p || p.x == null) return false;
    const r = await this.orbitToHeading(Math.atan2(tx - p.x, tz - p.z));
    if (r === null) this.findings.add('P2', `face-failed-${Math.round(tx)}-${Math.round(tz)}`, `Could not command facing toward (${tx},${tz}) — orbit seam broken/unavailable`, 'every downstream "face(...)" pose label from here on is aspirational; the artifact must not pretend otherwise (camYaw was NOT verified to reach the target).');
    return r !== null;
  }

  /** Explicit, logged state warp — only with --teleport. */
  async teleport(x, z, reason = '') {
    const how = await probe.teleport(this.ctx, x, z);
    this.teleportUsed.push({ x, z, how: how || 'unavailable', reason });
    if (!how || String(how).startsWith('error')) {
      this.findings.add('P2', 'teleport-unavailable', '--teleport was requested but the game exposes no teleport', String(how || 'no teleport/setPosition/warp on __game.player or __WOW_DEBUG__'));
      return false;
    }
    this.findings.add('P2', 'harness-teleport-used', 'Harness teleported the player (flagged, not gameplay physics)', `via ${how} to (${x},${z}) — ${reason}`);
    await sleep(400);
    return true;
  }
}

module.exports = { Walker, s2walk, shortAngle };

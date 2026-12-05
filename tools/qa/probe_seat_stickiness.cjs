"use strict";
/*
 * probe_seat_stickiness.cjs — measure the framing trap the Director found, on the GATE build.
 *
 * teleport(x,z,{seat:true}) and frame(id) both write camPitch = 0.32 / camDist = 8.2
 * (Runtime.ts:379-391). The claim to test is not that it moves — it is that it is STICKY: every later
 * plain teleport keeps the seated framing, and nothing in the seam returns it. That matters for QA
 * because a scenario that seats once, early, silently shoots every subsequent still at a different
 * elevation than the one it believes it used.
 *
 * So: measure resting, seat once, then do exactly what my stills row does (plain teleports with
 * {face}) and read the elevation after each. Read it from the camera's world forward vector AFTER
 * settled frames — two errors this lane already made: reading between frames, and treating the
 * camera's local +Z as forward.
 */
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(process.argv[2] + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 120000 }).catch(() => {});
  const frames = async (n) => { for (let i = 0; i < n; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {}); };
  await frames(40);

  const read = () => page.evaluate(() => {
    const g = window.__game;
    const cam = g && g.camera; const p = g && g.player;
    if (!cam) return { error: 'no camera' };
    cam.updateMatrixWorld(true);
    const e = cam.matrixWorld.elements;
    const f = { x: -e[8], y: -e[9], z: -e[10] };            // cameras look down local -Z
    const len = Math.hypot(f.x, f.y, f.z) || 1;
    const av = { camPitch: p && p.camPitch, camDist: p && p.camDist, camYaw: p && p.camYaw };
    return { elevation_deg: +(-Math.asin(f.y / len) * 180 / Math.PI).toFixed(2),   // positive = looking DOWN
             cam_height_m: +cam.position.y.toFixed(2),
             cam_pitch_written: av.camPitch != null ? +av.camPitch.toFixed(4) : null,
             cam_dist_written: av.camDist != null ? +av.camDist.toFixed(2) : null };
  }).catch((e) => ({ error: String(e) }));

  const steps = [];
  const step = async (label, fn) => {
    const r = await page.evaluate(fn).catch((e) => ({ error: String(e) }));
    await frames(12);
    steps.push({ step: label, command: r, camera: await read() });
  };

  steps.push({ step: 'rest', command: null, camera: await read() });
  // what my stills row actually does: yaw-only teleports
  await step('teleport + face (no seat) #1', () => { window.__WOW_DEBUG__.teleport(8, -78, { face: [8, -100] }); return { at: [8, -78] }; });
  await step('teleport + face (no seat) #2', () => { window.__WOW_DEBUG__.teleport(8, -125, { face: [6.5, -129.6] }); return { at: [8, -125] }; });
  await step('aimAt only', () => { const s = window.__WOW_DEBUG__.state().player; window.__WOW_DEBUG__.aimAt(s.x + 30, s.z); return {}; });
  // THE TRAP: one seat, then nothing but plain teleports afterwards
  await step('teleport WITH seat: true (once)', () => { window.__WOW_DEBUG__.teleport(8, -78, { face: [8, -100], seat: true }); return { seat: true }; });
  await step('plain 2-arg teleport after seating', () => { window.__WOW_DEBUG__.teleport(8, -125); return { args: 2 }; });
  await step('face-only teleport after seating', () => { window.__WOW_DEBUG__.teleport(-14, -72, { face: [-14, -90] }); return { face: true }; });
  await step('aimAt after seating', () => { const s = window.__WOW_DEBUG__.state().player; window.__WOW_DEBUG__.aimAt(s.x, s.z + 40); return {}; });
  // can the seam put it back?
  await step('try seat:false / pitch 0 via seam', () => {
    const out = {};
    try { window.__WOW_DEBUG__.teleport(8, -78, { face: [8, -100], seat: false }); out.seat_false = true; } catch (e) { out.seat_false_err = String(e).slice(0, 40); }
    return out;
  });
  await step('frame(mobId) — the other seating path', () => {
    const s = window.__WOW_DEBUG__.state(); const m = (s.mobs || []).find((x) => x.alive);
    if (!m || typeof window.__WOW_DEBUG__.frame !== 'function') return { frame_present: typeof window.__WOW_DEBUG__.frame, mob: m ? m.id : null };
    return { frame_returned: window.__WOW_DEBUG__.frame(m.id), mob: m.id };
  });

  const elev = steps.map((s) => s.camera && s.camera.elevation_deg);
  console.log(JSON.stringify({
    steps,
    resting_elevation_deg: elev[0],
    elevation_after_one_seat: elev[4],
    sticky: elev[4] != null && elev[5] === elev[4] && elev[6] === elev[4] && elev[7] === elev[4],
    yaw_only_calls_change_elevation: elev[1] === elev[0] && elev[2] === elev[0] && elev[3] === elev[0],
    seam_can_return_to_rest: elev[8] === elev[0],
    note: 'elevation_deg is positive when looking DOWN. If sticky is true, any scenario that seats once '
      + 'and then shoots stills is reporting poses it did not get, and the only field that would reveal '
      + 'it is per-pose elevation, which the stills row did not previously record.',
    errors: errors.slice(0, 2),
  }, null, 1));
  await b.close();
})();

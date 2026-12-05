"use strict";
/*
 * probe_pitch.cjs — can the camera look up, or is the pitch fixed by the follow rig?
 *
 * First version of this file read cam.matrixWorld synchronously right after issuing the aim command
 * and reported "pitch never moves". That was wrong on its own terms: the camera is a follow rig that
 * recomputes inside the frame loop, so reading between frames measures the previous frame. Every
 * conclusion here is therefore taken AFTER the game has run frames, and the sign is taken from the
 * camera's local -Z (three.js cameras look down -Z; reading +col2 reports a 14-degree DOWNWARD
 * camera as upward, which would invert the whole finding).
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
  for (let i = 0; i < 40; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {});

  const frames = async (n) => { for (let i = 0; i < n; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {}); };

  const readCam = () => page.evaluate(() => {
    const g = window.__game;
    const cam = g && (g.camera || (g.renderer && g.camera) || (g.world && g.world.camera));
    if (!cam) return { error: 'no camera handle; __game keys: ' + Object.keys(g || {}).join(',') };
    cam.updateMatrixWorld(true);
    const e = cam.matrixWorld.elements;
    const f = { x: -e[8], y: -e[9], z: -e[10] };              // camera forward is local -Z
    const len = Math.hypot(f.x, f.y, f.z) || 1;
    return { pitch_deg: +(Math.asin(f.y / len) * 180 / Math.PI).toFixed(2),
             yaw_deg: +(Math.atan2(f.x, f.z) * 180 / Math.PI).toFixed(1),
             forward: [+(f.x / len).toFixed(2), +(f.y / len).toFixed(2), +(f.z / len).toFixed(2)],
             cam_pos: [+cam.position.x.toFixed(1), +cam.position.y.toFixed(2), +cam.position.z.toFixed(1)],
             rotation_x: +cam.rotation.x.toFixed(4), rotation_y: +cam.rotation.y.toFixed(4), type: cam.type };
  }).catch((e) => ({ error: String(e) }));

  const aim = (dx, dz, up) => page.evaluate(([a, c, u]) => {
    const D = window.__WOW_DEBUG__; const s = D.state(); const p = s.player;
    const tx = p.x + a, tz = p.z + c;
    let ret = null;
    try { ret = D.teleport(p.x, p.z, { face: [tx, tz] }); } catch (e) {}
    try { D.aimAt(tx, tz); } catch (e) {}
    // the rig may also expose a pitch directly; try the obvious names without assuming they exist
    try { if (typeof window.__game.cameraPitch === 'number') window.__game.cameraPitch = u; } catch (e) {}
    try { if (window.__game.rig && typeof window.__game.rig.setPitch === 'function') window.__game.rig.setPitch(u); } catch (e) {}
    return { commanded_face: [Math.round(tx), Math.round(tz)], commanded_up: u, teleport_returned: typeof ret };
  }, [dx, dz, up]).catch((e) => ({ error: String(e) }));

  const rest = await readCam();
  const sweep = [];
  for (const [dx, dz, up] of [[30, 0, 0], [30, 0, 15], [30, 0, 45], [30, 0, 70], [0, 30, 0], [30, 30, 45]]) {
    const cmd = await aim(dx, dz, up);
    await frames(12);                                  // let the follow rig actually run
    const got = await readCam();
    sweep.push({ command: cmd, after_12_frames: got });
  }
  console.log(JSON.stringify({ rest_camera: rest, aim_sweep: sweep, errors: errors.slice(0, 3),
    how_to_read: 'pitch_deg is the camera world forward (local -Z) elevation after 12 settled frames; '
      + 'negative looks down. If pitch_deg is identical for every command, the rig fixes the pitch and '
      + 'no aim call available to a driver can raise it — which decides whether sky-side geometry is '
      + 'observable in normal play at all.' }, null, 1));
  await b.close();
})();

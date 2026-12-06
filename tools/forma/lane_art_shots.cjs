/**
 * lane_art_shots.cjs — art-forma-characters evidence driver.
 *
 * Usage: node tools/forma/lane_art_shots.cjs <url> <outDir> [--video]
 *
 * Asserts the SERVED bundle is the one this checkout just built (reads the bundle name out of
 * the returned HTML and compares it to dist/index.html) before taking a single measurement,
 * then poses the live game through window.__WOW_DEBUG__ + the avatar's own spring-camera
 * fields and writes full 1280x720 JPEGs:
 *   hero_behind, hero_behind_close, hero_three_quarter, hero_walk,
 *   npc_willem, npc_mcbride, mob_kobold, mob_defias,
 *   abbey_nave_south, abbey_nave_north, abbey_chancel, abbey_rotunda
 * With --video it also records one continuous 24 s clip (idle -> walk -> swing -> loot-ready)
 * as frames, which the caller encodes with ffmpeg.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const BASE = (process.argv[2] || 'http://127.0.0.1:4199/').replace(/\/$/, '');
const OUT = process.argv[3] || '/tmp/opencode/forma-lane/shots';
const VIDEO = process.argv.includes('--video');

/** The bundle this checkout just built (dist/index.html), used as the artifact fingerprint. */
function localBundle() {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'dist', 'index.html'), 'utf8');
  const m = html.match(/assets\/[\w.-]+\.js/);
  return m ? m[0] : null;
}

/** Read the bundle name out of the SERVED HTML — a 200 only proves a port answers. */
function servedBundle(url) {
  const client = url.startsWith('https:') ? https : require('http');
  return new Promise((resolve, reject) => {
    client.get(url, (res) => {
      let buf = '';
      res.on('data', (c) => (buf += c));
      res.on('end', () => {
        const m = buf.match(/assets\/[\w.-]+\.js/);
        resolve(m ? m[0] : null);
      });
    }).on('error', reject);
  });
}

// label, player x, z, hero yaw (rad), camYaw offset from hero yaw, camPitch, camDist
const HERO_VIEWS = [
  ['hero_behind', 0, 21, Math.PI, 0, 0.22, 6.2],
  ['hero_behind_close', 0, 21, Math.PI, 0, 0.14, 3.1],
  ['hero_three_quarter', 0, 21, Math.PI, 2.15, 0.2, 4.0],
  ['hero_behind_low', 0, 21, Math.PI, 0.35, 0.05, 4.4],
];
// label, player offset from the target along its facing (m), lateral offset, camDist, camPitch
const UNIT_VIEWS = [
  ['npc_willem', 'npc:willem', 2.7, 1.1, 2.6, 0.11],
  ['npc_mcbride', 'npc:mcbride', 2.7, -1.1, 2.6, 0.11],
  ['mob_kobold', 'mob:kobold', 2.3, 0.9, 2.3, 0.06],
  ['mob_defias', 'mob:defias', 3.4, -1.4, 2.8, 0.11],
];
// label, player x, z, aim x, aim z, camDist, camPitch
const INTERIOR_VIEWS = [
  ['abbey_nave_south', 0, 9, 0, -8, 5.2, 0.24],
  ['abbey_chancel', 0, -2, 0, -14, 5.2, 0.2],
  ['abbey_nave_north', 0, -11, 0, 14, 5.6, 0.22],
  ['abbey_rotunda', 0, 3, 4, -2, 4.6, 0.2],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const want = localBundle();
  const got = await servedBundle(BASE + '/?nosave=1');
  const artifact = { localBundle: want, servedBundle: got, match: !!(want && got && want === got) };
  if (!artifact.match) {
    console.error('ARTIFACT MISMATCH — refusing to measure', JSON.stringify(artifact));
    process.exit(2);
  }
  console.log('artifact OK:', JSON.stringify(artifact));

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + '/?nosave=1', { waitUntil: 'networkidle' });
  await page.waitForTimeout(3500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1500);
  const ready = await page.evaluate(() => !!(window.__WOW_DEBUG__ && window.__game && window.__game.player));
  if (!ready) { console.error('NO __WOW_DEBUG__/__game.player'); await browser.close(); process.exit(1); }

  const pose = (px, pz, yaw, camYawOff, pitch, dist) => page.evaluate(([px, pz, yaw, off, pitch, dist]) => {
    const p = window.__game.player;
    window.__WOW_DEBUG__.teleport(px, pz);
    p.yaw = yaw;
    p.object3d.rotation.y = yaw;
    const c = p;
    c.camYaw = yaw + off;
    c.camPitch = pitch;
    c.camDist = dist;
  }, [px, pz, yaw, camYawOff, pitch, dist]);

  const shots = [];
  const settle = async (label, note) => {
    await page.waitForTimeout(2600);
    const st = await page.evaluate(() => {
      const s = window.__WOW_DEBUG__.state();
      return { fps: s.fps, player: s.player, tier: s.quality.tier };
    });
    await page.screenshot({ path: path.join(OUT, `${label}.jpg`), type: 'jpeg', quality: 92 });
    shots.push({ label, note, fps: st.fps, player: st.player });
    console.log(`shot ${label} fps=${st.fps}`);
  };

  // ---- hero framing
  for (const [label, px, pz, yaw, off, pitch, dist] of HERO_VIEWS) {
    await pose(px, pz, yaw, off, pitch, dist);
    await settle(label, 'hero pose');
  }

  // ---- unit portraits: find a target, stand in front of it, and frame the TARGET alone. The
  // hero's own mesh is switched off for these frames (and back on right after) because the whole
  // point of the shot is the unit's silhouette — with the hero in the foreground, Deputy Willem
  // was invisible behind his own sign post in the round-3 after-pass. Noted in the shot meta.
  for (const [label, sel, ahead, lateral, dist, pitch] of UNIT_VIEWS) {
    const t = await page.evaluate(([sel]) => {
      const [kind, key] = sel.split(':');
      const s = window.__WOW_DEBUG__.state();
      if (kind === 'npc') {
        const n = s.npcs.find((n) => n.id.startsWith(key));
        return n ? { x: n.x, z: n.z, name: n.name } : null;
      }
      const m = s.mobs.find((m) => m.alive && m.kind.startsWith(key) && m.state !== 'dead');
      return m ? { x: m.x, z: m.z, name: m.name } : null;
    }, [sel]);
    if (!t) { console.log(`skip ${label}: no target`); continue; }
    // stand `ahead` m in front of the unit along the unit's own facing-ish axis (0 for NPCs whose
    // facing is unknown to the snapshot: fall back to +Z, which is where every NPC is authored).
    const px = t.x + lateral, pz = t.z + ahead;
    const yaw = Math.atan2(t.x - px, t.z - pz);
    await page.evaluate(() => { window.__game.player.object3d.visible = false; });
    await pose(px, pz, yaw, 0, pitch, dist);
    await settle(label, `target ${t.name} @${t.x},${t.z} — hero mesh hidden for unit framing`);
    await page.evaluate(() => { window.__game.player.object3d.visible = true; });
  }

  // ---- abbey interior
  for (const [label, px, pz, ax, az, dist, pitch] of INTERIOR_VIEWS) {
    await pose(px, pz, Math.atan2(ax - px, az - pz), 0, pitch, dist);
    await settle(label, 'interior');
  }

  // ---- optional motion clip: idle -> walk away -> attack swing, continuous frames
  if (VIDEO) {
    const clip = path.join(OUT, 'clip');
    fs.mkdirSync(clip, { recursive: true });
    await pose(0, 21, Math.PI, 0, 0.2, 5.4);
    await page.waitForTimeout(2200);
    let n = 0;
    const grab = async () => {
      await page.screenshot({ path: path.join(clip, `f${String(n++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 88 });
    };
    await grab();
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(400); await grab(); }
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(300);
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.__game.player.playAttackAnim());
      for (let j = 0; j < 4; j++) { await page.waitForTimeout(120); await grab(); }
      await page.waitForTimeout(300);
    }
    for (let i = 0; i < 4; i++) { await page.waitForTimeout(400); await grab(); }
    console.log(`clip frames=${n}`);
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'shots_meta.json'), JSON.stringify({ artifact, shots, errors }, null, 1));
  console.log(JSON.stringify({ ok: true, shots: shots.length, errors: errors.length, fps: shots.map((s) => s.fps) }));
})().catch((e) => { console.error('SHOTS FAIL', e); process.exit(1); });

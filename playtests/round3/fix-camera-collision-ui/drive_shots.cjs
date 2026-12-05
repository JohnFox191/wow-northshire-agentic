// fix-camera-collision-ui lane evidence driver (round 3).
// usage: node drive_shots.cjs <url> <outDir> <tag>   (tag = before|after)
// Captures: (A) plaza sign-sweep approaching the arch, (B) parapet/wall route,
// (C) chat after a forced quality change (All tab + Info tab if present),
// (D) kobold-camp nameplates with a 4+ mob pack.
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL = process.argv[2];
const OUT = process.argv[3];
const TAG = process.argv[4] || 'shot';
fs.mkdirSync(OUT, { recursive: true });

const VIEWS = [
  // A — abbey gate sign: stand on the plaza facing the portal arch; the follow
  // camera lags ~7 m south = right into the NORTHSHIRE gate board (z ~28.4).
  ['A_plaza_z22', 0, 22, 0, 16],
  ['A_plaza_z21', 0, 21, 0, 16],
  ['A_plaza_z20', 0, 20, 0, 16],
  ['A_gate_walk_n', 0, 24, 0, 12],
  // B — parapet / wall route (deck-level stone bands on the terrace)
  ['B_parapet_s', 0, 25.7, -12, 25.7],
  ['B_wall_band_e', 20.9, 4, 20.9, -8],
  ['B_wall_band_w', -20.9, 8, -20.9, 20],
  ['B_stair_lip', 0, 26.6, 0, 21],
  ['B_north_band', -10, -16.1, -10, -10],
];

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctxb = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctxb.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3500);
  await page.mouse.click(640, 360);           // dismiss boot card
  await page.waitForTimeout(1500);
  const ok = await page.evaluate(() => typeof window.__WOW_DEBUG__?.teleport === 'function');
  if (!ok) { console.error('NO __WOW_DEBUG__.teleport'); await browser.close(); process.exit(1); }

  const tele = async (x, z, ax, az) => page.evaluate(([x, z, ax, az]) => {
    window.__WOW_DEBUG__.teleport(x, z);
    window.__WOW_DEBUG__.aimAt(ax, az);
  }, [x, z, ax, az]);

  const telemetry = { url: URL, tag: TAG, views: [], errors };

  for (const [label, px, pz, ax, az] of VIEWS) {
    await tele(px, pz, ax, az);
    await page.waitForTimeout(3600);          // SwiftShader: let the follow camera settle
    const p = await page.evaluate(() => {
      const s = window.__WOW_DEBUG__.player(); const c = window.__WOW_DEBUG__.state().camera;
      return { px: +s.x.toFixed(2), pz: +s.z.toFixed(2), py: +s.y.toFixed(2),
        cx: +c.x.toFixed(2), cy: +c.y.toFixed(2), cz: +c.z.toFixed(2) };
    });
    telemetry.views.push({ label, ...p });
    await page.screenshot({ path: path.join(OUT, `${TAG}_${label}.jpg`), type: 'jpeg', quality: 90 });
  }

  // C — chat after a REAL governor change (forced through the live setTier API)
  await tele(0, 22, 0, 16);
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__game.setTier('low'));
  await page.waitForTimeout(1200);
  const chatText = await page.evaluate(() => (document.querySelector('#chat-log .chat-body')?.innerText || ''));
  await page.screenshot({ path: path.join(OUT, `${TAG}_C_chat_all.jpg`), type: 'jpeg', quality: 90 });
  // Info tab (post-fix builds only)
  const infoBtn = await page.$('.chat-tab[data-tab="info"]');
  if (infoBtn) {
    await infoBtn.click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, `${TAG}_C_chat_info.jpg`), type: 'jpeg', quality: 90 });
  }
  const chatText2 = await page.evaluate(() => (document.querySelector('#chat-log .chat-body')?.innerText || ''));
  telemetry.chat = { afterSetTier_visibleAll: chatText, afterInfo_visibleTab: chatText2,
    autoQualityInAll: /Auto-quality/.test(chatText), infoTabPresent: !!infoBtn };

  // D — kobold camp pack: wake the camp so 4+ plates are live, then frame it
  await page.evaluate(() => window.__WOW_DEBUG__.gm.aggroAll('kobold'));
  await tele(-14, -60, -14, -72);
  await page.waitForTimeout(4200);
  const plateCount = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#nameplates .np')).filter((e) => !e.classList.contains('hidden')).length);
  await page.screenshot({ path: path.join(OUT, `${TAG}_D_camp_plates.jpg`), type: 'jpeg', quality: 90 });
  // with a hard target (Tab) for the emphasis shot
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, `${TAG}_D_camp_targeted.jpg`), type: 'jpeg', quality: 90 });
  telemetry.plateCount = plateCount;

  await browser.close();
  fs.writeFileSync(path.join(OUT, `${TAG}_telemetry.json`), JSON.stringify(telemetry, null, 1));
  console.log(JSON.stringify({ ok: true, tag: TAG, plates: plateCount, chat: telemetry.chat, errors: errors.length }, null, 1));
})().catch((e) => { console.error('DRIVER FAIL', e); process.exit(1); });

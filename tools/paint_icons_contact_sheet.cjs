#!/usr/bin/env node
'use strict';
/**
 * Procedural icon contact sheet — the visual proof for src/art/paint/**.
 *
 * Boots the real game under vite (port 4360 by default, or reuses a server that is
 * already up), then inside that page `await import('/src/ui/icons.ts')` and renders
 * every `ALL_ICON_KEYS` member (plus any extra painter key that is not an IconKey)
 * at 36 px, at 144 px, and in three quality-border tints. Every canvas is written as
 * its own PNG under /tmp/opencode/ui-vfx/icons/ and montage stitches ONE labelled
 * sheet into docs/references/icon_sheet.png.
 *
 *   node tools/paint_icons_contact_sheet.cjs [--port 4360] [--no-server] [--sizes 36,144]
 *
 * Rules honoured from the lane brief: one chromium instance only, always closed in a
 * finally; only OUR OWN vite child is ever signalled; no `vite build` (dist/ is shared).
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const cp = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.ICON_OUT || '/tmp/opencode/ui-vfx/icons';
const SHEET = process.env.ICON_SHEET || path.join(ROOT, 'docs', 'references', 'icon_sheet.png');
const BG = '#0e1013';
const LABEL_FILL = '#cbb98f';
const TITLE_FILL = '#e8d9b0';
const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
const FONT_B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

const argv = (() => {
  const a = {};
  for (let i = 2; i < process.argv.length; i++) {
    const t = process.argv[i];
    if (t === '--no-server') a.noServer = true;
    else if (t === '--port') a.port = Number(process.argv[++i]);
    else if (t === '--sizes') a.sizes = process.argv[++i].split(',').map(Number);
    else a[t.replace(/^--/, '')] = true;
  }
  return a;
})();
const PORT = argv.port || Number(process.env.ICON_PORT || 4360);
const SIZES = argv.sizes && argv.sizes.length ? argv.sizes : [36, 144];
const QUALITIES = [1, 2, 3];
const QUALITY_KEYS = ['sword', 'potion', 'shield', 'tunic', 'coin', 'scroll'];
const QUALITY_SIZE = 64;
const URL = `http://127.0.0.1:${PORT}/`;

const log = (...a) => console.log('[icons]', ...a);

function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.createConnection({ port, host: '127.0.0.1' });
    const done = (v) => { s.destroy(); resolve(v); };
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    s.setTimeout(1500, () => done(false));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startVite() {
  if (await portOpen(PORT)) { log(`reusing the server already on :${PORT}`); return null; }
  if (argv.noServer) throw new Error(`nothing is listening on :${PORT} and --no-server was passed`);
  const logFile = path.join(OUT, 'vite.log');
  // spawn the vite bin directly: `npx vite` leaves the real server orphaned when we
  // signal our child, and the brief says only OUR own server may be left behind.
  const sink = fs.createWriteStream(logFile, { flags: 'w' });
  const child = cp.spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT,
    env: { ...process.env, FORCE_COLOR: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.pipe(sink);
  child.stderr.pipe(sink);
  child.on('exit', () => sink.end());
  for (let t = 0; t < 120; t++) {
    if (child.exitCode !== null) throw new Error(`vite exited early (${child.exitCode}) — see ${logFile}`);
    if (await portOpen(PORT)) { log(`vite up on :${PORT} after ${t * 1000}ms`); return child; }
    await sleep(1000);
  }
  child.kill('SIGKILL');
  throw new Error(`vite never bound :${PORT} — see ${logFile}`);
}

function run(bin, args) {
  const r = cp.spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${bin} failed (${r.status}): ${(r.stderr || r.stdout || '').split('\n').slice(0, 6).join(' | ')}`);
  return (r.stdout || '').trim();
}

function widthOf(file) {
  return Number(run('identify', ['-format', '%w %h', file]).split(' ')[0]);
}

function caption(text, width, pointSize, font, fill) {
  const f = path.join(OUT, `_title_${pointSize}_${Math.random().toString(36).slice(2, 7)}.png`);
  run('convert', ['-size', `${width}x${Math.round(pointSize * 2.4)}`, '-background', BG, '-fill', fill,
    '-font', font, '-pointsize', String(pointSize), '-gravity', 'West', 'caption:' + text, f]);
  return f;
}

/**
 * `cell` is the forced tile size. Pass null to let montage size each tile to its
 * label — required for the 36 px band, where a 36 px tile makes the labels collide
 * into one unreadable strip (a labelled row nobody can read is not evidence).
 */
function montage(files, out, { tile, cell, pointSize = 12, pad = 7, label = true }) {
  const geometry = cell ? `${cell}x${cell}+${pad}+${pad + 9}` : `+${pad}+${pad + 9}`;
  run('montage', [label ? '-label' : '-label', label ? '%t' : ' ', '-tile', tile, '-geometry', geometry,
    '-background', BG, '-fill', LABEL_FILL, '-font', FONT, '-pointsize', String(pointSize),
    ...files, out]);
}

/** Pad every band to the same width so -append cannot grow the sheet sideways. */
function evenWidth(files) {
  const w = Math.max(...files.map(widthOf));
  files.forEach((f, i) => {
    run('convert', [f, '-background', BG, '-gravity', 'center', '-extent', `${w}x${heightOf(f)}`, files[i]]);
  });
  return w;
}
function heightOf(file) {
  return Number(run('identify', ['-format', '%w %h', file]).split(' ')[1]);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(path.dirname(SHEET), { recursive: true });
  let server = null;
  let browser = null;
  let exitCode = 0;
  const report = { url: URL, out: OUT, sheet: SHEET, iconKeys: [], painterKeys: [], extraKeys: [], unmapped: [], consoleErrors: [], written: 0 };
  try {
    server = await startVite();
    browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
    });
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => report.consoleErrors.push(String(e)));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 180000 });

    const payload = await page.evaluate(async (cfg) => {
      const icons = await import('/src/ui/icons.ts');
      const items = await import('/src/art/paint/items.ts');
      const keys = icons.ALL_ICON_KEYS.slice();
      const painterKeys = Array.from(items.ICON_KEYS);
      const extraKeys = painterKeys.filter((k) => keys.indexOf(k) < 0);
      const shots = [];
      const shoot = (name, key, size, quality) => {
        const cv = document.createElement('canvas');
        icons.paintIcon(cv, key, size, quality);
        shots.push({ name, key, size, quality, url: cv.toDataURL('image/png') });
      };
      for (const size of cfg.sizes) for (const key of keys) shoot(`${key}_${size}px`, key, size, -1);
      for (const size of cfg.sizes) for (const key of extraKeys) shoot(`${key}_${size}px`, key, size, -1);
      for (const q of cfg.qualities) for (const key of cfg.qualityKeys) shoot(`${key}_${cfg.qualitySize}px_q${q}`, key, cfg.qualitySize, q);
      return {
        keys, painterKeys, extraKeys, shots,
        mapped: keys.map((k) => ({ key: k, painter: icons.paintKeyFor(k) })),
        selfTest: (() => {
          // the painter for an unknown key must fall back rather than throw
          const cv = document.createElement('canvas');
          icons.paintIcon(cv, 'no_such_icon', 36, -1);
          return cv.width === 36 && cv.height === 36;
        })(),
      };
    }, { sizes: SIZES, qualities: QUALITIES, qualityKeys: QUALITY_KEYS, qualitySize: QUALITY_SIZE });

    report.iconKeys = payload.keys;
    report.painterKeys = payload.painterKeys;
    report.extraKeys = payload.extraKeys;
    report.unmapped = payload.mapped.filter((m) => payload.painterKeys.indexOf(m.painter) < 0);
    if (!payload.selfTest) throw new Error('unknown-key fallback did not paint a 36 px canvas');

    for (const s of payload.shots) {
      const b64 = s.url.slice(s.url.indexOf(',') + 1);
      fs.writeFileSync(path.join(OUT, `${s.name}.png`), Buffer.from(b64, 'base64'));
      report.written++;
    }
    log(`rendered ${report.written} canvases → ${OUT}`);
    if (report.unmapped.length) log(`UNMAPPED keys (painter falls back to generic): ${report.unmapped.map((u) => `${u.key}→${u.painter}`).join(', ')}`);

    const name = (k, size) => path.join(OUT, `${k}_${size}px.png`);
    const bands = [];
    for (const size of SIZES) {
      const files = payload.keys.map((k) => name(k, size)).concat(payload.extraKeys.map((k) => name(k, size)));
      const band = path.join(OUT, `_band_${size}px.png`);
      // Small tiles must be sized by their LABEL (cell: null): forcing a 36 px tile
      // makes montage overlap the captions into one unreadable strip.
      montage(files, band, {
        tile: size <= 48 ? '10x' : '6x',
        cell: size <= 48 ? null : String(size),
        pointSize: size <= 48 ? 9 : 13,
        pad: size <= 48 ? 24 : 8,
      });
      bands.push([
        size <= 48
          ? `BAND ${size} px — the acceptance band: all ${payload.keys.length} IconKeys at the real bag/loot slot size`
          : `BAND ${size} px — the same keys at 4× so the painting can be judged: massing, 3-4 tonal steps, one glint (${payload.extraKeys.length} extra painter keys: ${payload.extraKeys.join(', ') || 'none — every painter is an IconKey'})`,
        band,
      ]);
    }
    const qFiles = [];
    for (const q of QUALITIES) for (const k of QUALITY_KEYS) qFiles.push(path.join(OUT, `${k}_${QUALITY_SIZE}px_q${q}.png`));
    const qBand = path.join(OUT, '_band_quality.png');
    montage(qFiles, qBand, { tile: '6x', cell: null, pointSize: 9, pad: 16 });
    bands.push([`QUALITY BORDER TINT (paintIcon's optional 4th argument) at ${QUALITY_SIZE} px — row 1 common q1 white, row 2 uncommon q2 green #1eff00, row 3 rare q3 blue #40c0ff`, qBand]);

    // The acceptance band: no labels at all, native 36 px. Anything that needs its
    // caption to be recognised has failed, so this row is printed last, unlabelled.
    if (SIZES.indexOf(36) >= 0) {
      const files = payload.keys.map((k) => name(k, 36)).concat(payload.extraKeys.map((k) => name(k, 36)));
      const blind = path.join(OUT, '_band_blind36.png');
      montage(files, blind, { tile: '10x', cell: '36', pad: 4, label: false });
      bands.push(['BLIND CHECK — 36 px, native scale, NO labels. Read left→right: meat, bandana, head, hammer…', blind]);
    }

    const width = Math.max(...bands.map(([, f]) => widthOf(f)));
    const parts = [caption(`procedural icon sheet — src/ui/icons.ts over src/art/paint (${payload.keys.length} IconKeys, ${payload.painterKeys.length} painters)`, width, 22, FONT_B, TITLE_FILL)];
    for (const [title, band] of bands) {
      parts.push(caption(title, width, 14, FONT, LABEL_FILL));
      parts.push(band);
    }
    evenWidth(parts);
    run('convert', ['-background', BG, ...parts, '-append', '-bordercolor', BG, '-border', '14x14', '-depth', '8', '-strip', SHEET]);

    report.sheetSize = run('identify', ['-format', '%wx%h', SHEET]);
    report.sheetBytes = fs.statSync(SHEET).size;
    report.consoleErrors = report.consoleErrors.slice(0, 12);
    log(`sheet → ${SHEET} ${report.sheetSize} ${(report.sheetBytes / 1024).toFixed(0)} KiB`);
    if (report.consoleErrors.length) log(`page errors seen: ${report.consoleErrors.join(' ;; ')}`);
    exitCode = report.unmapped.length ? 2 : 0;
  } catch (e) {
    console.error('[icons] FAIL', (e && e.stack) || e);
    exitCode = 1;
  } finally {
    if (browser) { try { await browser.close(); } catch (e) { log('browser close failed:', e.message); } }
    if (server) { try { server.kill('SIGKILL'); log('stopped our own vite child'); } catch (e) { log('kill failed:', e.message); } }
  }
  // Emit once the browser and vite are both gone, then leave: the vite stdout pipe
  // otherwise keeps the loop alive for ever after a successful run.
  process.stdout.write(JSON.stringify({ ...report, sheet: SHEET }, null, 2) + '\n', () => process.exit(exitCode));
})();

#!/usr/bin/env node
/**
 * r3served_assert.cjs — makes a measurement row self-proving (QA rule, 2026-12-06).
 *
 * A row that says "6.6 fps" is worthless unless the row proves it measured the build it claims.
 * This reads the RETURNED HTML (not the local file) to learn which bundle the server is handing out,
 * fetches those bytes over HTTP, compares their sha256 with the local dist file, reads the build
 * string the page itself reports, and records the server process identity plus host loadavg. Write
 * one of these per row, next to the row's telemetry.
 *
 *   node tools/r3served_assert.cjs --port=4411 --dist=/tmp/opencode/main-abd1a97/dist \
 *        --sha=abd1a97 --out=<row dir>/served_assert.json --row=main_r1
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const a = {};
for (const s of process.argv.slice(2)) {
  const m = s.match(/^--([^=]+)(?:=(.*))?$/);
  if (m) a[m[1]] = m[2] === undefined ? true : m[2];
}
const PORT = Number(a.port), DIST = a.dist, SHA = a.sha, OUT = a.out, ROW = a.row || 'row';
if (!PORT || !DIST || !SHA || !OUT) {
  console.error('need --port --dist --sha --out [--row]');
  process.exit(2);
}
const BASE = `http://127.0.0.1:${PORT}/`;
const assets = (html) => [...String(html).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const load = () => require('os').loadavg().map((n) => +n.toFixed(2));

/** who is listening on this port, and when did that process start — so two rows can prove they
 *  talked to the SAME server instance rather than a stranger that took the port over mid-pair */
function serverIdentity(port) {
  try {
    const out = execSync(`ss -ltnp 2>/dev/null | grep -m1 ':${port} ' || true`, { encoding: 'utf8' });
    const pid = (out.match(/pid=(\d+)/) || [])[1] || null;
    if (!pid) return { pid: null, raw: out.trim() || null };
    const etimes = Number(execSync(`ps -o etimes= -p ${pid}`, { encoding: 'utf8' }).trim()) || null;
    const args = execSync(`ps -o args= -p ${pid}`, { encoding: 'utf8' }).trim();
    return { pid, runningSecondsAtAssert: etimes, args: args.slice(0, 160) };
  } catch (e) { return { pid: null, error: String(e).split('\n')[0] }; }
}

(async () => {
  const html = await (await fetch(BASE)).text();
  const served = assets(html);
  const local = assets(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
  const asset = served.find((s) => local.includes(s)) || null;
  const rec = {
    row: ROW, url: BASE, expectedGitSha: SHA, at: new Date().toISOString(),
    loadavg: load(), server: serverIdentity(PORT),
    served_html_sha256: sha(Buffer.from(html)),
    served_assets: served, dist_assets: local, matched_asset: asset,
    served_index_html_equals_dist_index_html: sha(Buffer.from(html)) === sha(fs.readFileSync(path.join(DIST, 'index.html'))),
  };
  if (asset) {
    const servedJs = Buffer.from(await (await fetch(new URL(asset, BASE))).arrayBuffer());
    rec.asset_sha256_served = sha(servedJs);
    rec.asset_sha256_dist = sha(fs.readFileSync(path.join(DIST, asset)));
    rec.asset_bytes_served = servedJs.length;
    rec.asset_bytes_dist = fs.statSync(path.join(DIST, asset)).size;
    rec.assert_bundle_bytes_match = rec.asset_sha256_served === rec.asset_sha256_dist;
  }
  // and what the page itself says it is
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(BASE + '?nosave=1', { waitUntil: 'load', timeout: 90000 });
    rec.page_build = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    rec.executed_bundles = await page.evaluate(() =>
      [...performance.getEntriesByType('resource')].map((r) => r.name).filter((n) => /assets\/index-[^"]+\.js/.test(n))
        .map((n) => n.split('/').pop()));
    await page.close();
  } finally { await browser.close(); }

  rec.page_build_matches_expected_sha = !!rec.page_build && rec.page_build.startsWith(SHA.slice(0, 7));
  rec.self_proving = !!(asset && rec.assert_bundle_bytes_match && rec.served_index_html_equals_dist_index_html
    && rec.page_build_matches_expected_sha);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(rec, null, 2) + '\n');
  console.log(`[${ROW}] ${asset || 'NO MATCHING ASSET'} served=${rec.asset_sha256_served ? rec.asset_sha256_served.slice(0, 12) : '-'} ` +
    `dist=${rec.asset_sha256_dist ? rec.asset_sha256_dist.slice(0, 12) : '-'} page_build=${rec.page_build} ` +
    `self_proving=${rec.self_proving} pid=${rec.server.pid} load=${JSON.stringify(rec.loadavg)}`);
  process.exit(rec.self_proving ? 0 : 1);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(2); });

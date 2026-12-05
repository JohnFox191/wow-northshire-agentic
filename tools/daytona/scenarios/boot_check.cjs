// boot_check.cjs — ROUND-2 ACCEPTANCE-GATE boot row.
// ---------------------------------------------------------------------------
// Catalog contract for `boot`: fresh boot, 0 console + 0 page errors,
// window.__game present, AND a `formaProps` scene group with >0 meshes.
// The formaProps assertion exists because a boot crash shipped at one SHA that
// left __game UNASSIGNED with tsc=0 and a green build (docs/REVIEW_ROUND_1 +
// commit a3c8916/5175bea): a green BUILD proves nothing about the live scene,
// so we read the live scene graph. Forma instances fill ASYNC via
// ModelLibrary GLTF load, so we poll the group until it has meshes (or time out
// and report 0 — which is a finding, never a silent pass).
//
// Fleet rule honoured: the URL the fleet hands us already carries ?nosave=1
// (fleet.py injects it in the detached path). We echo the boot_url we actually
// received and record save_isolation via assertFreshBoot so the field is PRESENT
// on this row. drainSentinels + bundleProvenance (FLEET-7) ride along.
//
//   node boot_check.cjs [URL] [OUT_DIR] -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path');
const { execSync } = require('child_process');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];

async function safeEval(page, fn, a) { try { return await page.evaluate(fn, a); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; } }
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;

async function assertFreshBoot(page, opts) {
  const o = opts || {};
  const p = await page.evaluate(() => {
    const dbg = window.__WOW_DEBUG__;
    const has = !!(dbg && dbg.save && typeof dbg.save.peek === 'function');
    if (!has) return { has: false };
    let ignored = null, err = null;
    try { ignored = dbg.save.peek().ignored; } catch (e) { err = String((e && e.message) || e); }
    return { has: true, ignored, err, prompt: document.querySelector('#save-prompt') !== null };
  });
  if (!p.has) return o.saveScenario ? { ok: false, reason: 'save scenario needs save surface (pre-B13)', saveIsolation: 'NOT-ENFORCEABLE' } : { ok: true, reason: 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' };
  if (p.err) return { ok: false, reason: 'save.peek() threw: ' + p.err, saveIsolation: 'violated' };
  if (typeof p.ignored !== 'boolean') return { ok: false, reason: 'ignored not boolean: ' + JSON.stringify(p.ignored), saveIsolation: 'violated' };
  if (o.saveScenario) return p.ignored === false ? { ok: true, reason: 'persistence armed', saveIsolation: 'enforced' } : { ok: false, reason: 'save booted but ignored===true', saveIsolation: 'violated' };
  const ok = p.ignored === true && !p.prompt;
  return ok ? { ok: true, reason: 'nosave=1 honoured; no #save-prompt', saveIsolation: 'enforced' } : { ok: false, reason: 'boot isolation broken: ignored=' + JSON.stringify(p.ignored) + ' prompt=' + p.prompt, saveIsolation: 'violated' };
}
async function drainSentinels(page) {
  try {
    const r = await page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !Array.isArray(d.sentinels)) return { present: false, rows: [] };
      return { present: true, rows: d.sentinels.map((s) => ({ ok: !!(s && s.ok), reason: s && s.reason, seam: s && s.seam, fellBackTo: (s && s.fellBackTo) || null })) };
    });
    if (!r.present) return { sentinels: 'NOT-ENFORCEABLE (no __WOW_DEBUG__.sentinels at this SHA)', sentinel_rows: [] };
    const bad = (r.rows || []).filter((x) => x && (!x.ok || x.reason === 'seam-missing' || x.reason === 'seam-threw'));
    return { sentinels: bad.length ? 'GAPS (' + bad.length + ' of ' + r.rows.length + ')' : (r.rows.length ? 'clean' : 'present-and-empty'), sentinel_rows: r.rows, sentinel_gaps: bad };
  } catch (e) { return { sentinels: 'harvest-failed: ' + String((e && e.message) || e).slice(0, 120), sentinel_rows: [] }; }
}
// FLEET-7 provenance: the bundle the PAGE executed must be a file this sandbox built.
async function bundleProvenance(page) {
  let served = null, pageError = null;
  try { const html = await page.content(); served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop()))); } catch (e) { pageError = String((e && e.message) || e); }
  let ownDist = []; try { ownDist = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) { /* not fleet layout */ }
  const match = ownDist.length === 0 ? 'unknown (no /app/dist here)' : (served && served.length > 0 && served.every((f) => ownDist.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH');
  return { served_bundle: served, own_dist_bundle: ownDist, served_matches_own_dist: match, page_read_error: pageError };
}
function pickIm() { for (const b of ['magick', 'convert']) { try { execSync(`command -v ${b}`, { stdio: 'ignore' }); return b; } catch (e) { /* next */ } } return null; }
function pixelStats(im, file) { if (!im) return null; try { const r = execSync(`${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`).toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0); return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 }; } catch (e) { return { stats_error: String(e).slice(0, 120) }; } }

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS });
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await ctx.newPage();
    const errors = { console: [], page: [] };
    page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });
    page.on('pageerror', (e) => errors.page.push(String(e).slice(0, 300)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(parseInt(process.env.WARMUP || '2500', 10) || 2500);
    try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
    await page.waitForTimeout(1500);

    // GL probe (P0 env gate)
    const gl = await safeEval(page, () => { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); if (!g) return null; const d = g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); });

    const inspect = await safeEval(page, () => {
      const g = window.__game, d = window.__WOW_DEBUG__;
      let st = null; try { st = d && d.state ? d.state() : null; } catch (e) { /* */ }
      return {
        game_present: !!g, bus_present: !!(g && g.bus), debug_present: !!d,
        phase: st ? st.phase : null, version: (window.__northshire && window.__northshire.version) || null,
        debug_keys: d ? Object.keys(d) : [],
        level: st && st.player ? st.player.level : null,
        bag: st && st.bag ? st.bag.length : null,
        quality_tier_runtime: g && g.quality ? g.quality.tier : null,
        game_time_sim_s: g ? (typeof g.time === 'number' ? Math.round(g.time * 1e4) / 1e4 : null) : null,
      };
    });

    // formaProps group with >0 meshes — polled (async GLTF fill-in). Report counts.
    let forma = null;
    const formaT0 = Date.now();
    for (;;) {
      forma = await safeEval(page, () => {
        const g = window.__game; if (!g || !g.scene) return { present: false, reason: 'no scene' };
        let grp = null; for (const c of g.scene.children) if (c && c.name === 'formaProps') { grp = c; break; }
        if (!grp) return { present: false, reason: "no scene child named 'formaProps'" };
        let meshes = 0, visibleMeshes = 0, children = 0; const tags = [];
        grp.traverse((o) => { const m = o; const isMesh = m.isMesh === true || m.isInstancedMesh === true || m.isPoints === true || m.isLine === true; if (isMesh) { meshes++; if (m.visible) visibleMeshes++; } });
        grp.children.forEach((ch) => { children++; if (ch.name) tags.push(ch.name.slice(0, 60)); });
        return { present: true, meshes, visibleMeshes, children, tags };
      });
      if (isErr(forma) || (forma && forma.meshes > 0) || Date.now() - formaT0 > (parseInt(process.env.FORMA_WAIT_MS || '20000', 10))) break;
      await page.waitForTimeout(500);
    }

    const bootIso = await assertFreshBoot(page).catch(() => ({ saveIsolation: 'harvest-failed' }));
    const sent = await drainSentinels(page).catch(() => ({ sentinels: 'harvest-failed' }));
    const prov = await bundleProvenance(page).catch(() => ({}));

    const rawPath = path.join(OUT, 'boot.png');
    await page.screenshot({ path: rawPath });
    await page.screenshot({ path: path.join(OUT, 'boot.jpg'), type: 'jpeg', quality: 90 });
    const im = pickIm();
    const px = im ? pixelStats(im, rawPath) : { stats_error: 'no imagemagick' };

    const errorsTotal = (errors.console.length + errors.page.length);
    const formaOk = !!forma && forma.present === true && (forma.meshes > 0);
    const rendered = !!px && (px.spread >= 0.25 || px.std >= 2) && px.mean >= 0.02 && px.mean <= 0.98;
    const provenanceOk = !(prov && prov.served_matches_own_dist === 'MISMATCH');

    const summary = {
      scenario: 'boot', ok: inspect && inspect.game_present && errorsTotal === 0 && formaOk && !!gl && rendered && provenanceOk,
      gates: {
        game_present: !!(inspect && inspect.game_present),
        zero_console_errors: errors.console.length === 0, zero_page_errors: errors.page.length === 0,
        formaProps_group_with_meshes: formaOk, webgl2: !!gl, rendered_real_pixels: rendered,
        bundle_provenance: provenanceOk,
      },
      webglRenderer: gl, formaProps: forma,
      save_isolation: bootIso ? bootIso.saveIsolation : 'not-recorded',
      boot_isolation_reason: bootIso ? bootIso.reason : null,
      sentinels: sent ? sent.sentinels : 'not-harvested',
      sentinel_rows: sent ? (sent.sentinel_rows || []) : [],
      served_matches_own_dist: prov ? prov.served_matches_own_dist : 'unknown',
      pixels: px, inspect,
      console_errors: errors.console, page_errors: errors.page,
      boot_url: URL_, duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
    process.exit(summary.ok ? 0 : 1);
  } catch (e) {
    const msg = { scenario: 'boot', ok: false, error: String((e && e.stack) || e) };
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* */ }
    console.log(JSON.stringify(msg)); process.exit(1);
  } finally { try { await browser.close(); } catch (e) { /* */ } }
})();

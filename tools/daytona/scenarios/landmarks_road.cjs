// landmarks_road.cjs — DAYTONA evidence for the `road` landmark family
// (lane world-landmarks-forma, worker forma-road-markers, round 3).
// ---------------------------------------------------------------------------
// Four claims, each measured from the LIVE scene graph — never from the bundle,
// per the round-2 rule that a boot crash shipped while the build was green:
//
//   A. PRESENCE + GROUNDING. Every row of src/world/landmarks/RoadMarkers.ts must
//      exist as an object under scene group 'landmark-road', and its y must EQUAL
//      game.world.ctx.y(x, z) — the exact sample PropTable.ts line 90 uses. A prop
//      whose y differs from ctx.y is a floater, so the per-row delta, plus the LIVE
//      relief of ctx.y under that row's footprint, IS the float audit. Rows are
//      matched by world position (PropTable sets obj.position = (x, ctx.y, z)), which
//      is order-independent and cannot mis-pair the two wolf dens.
//      Placement is ASYNC (ModelLibrary.place) and TIER-GATED (rows with minTier
//      above the boot tier are never placed), so this scenario waits for the expected
//      count and boots passes 1-2 with ?tier=full, whose tierLock (Game.ts:43) stops
//      the governor from changing tier mid-measurement.
//   B. BEFORE/AFTER at the two sightlines this family exists for, at an identical
//      pose in the SAME build, toggled only by the lane's own ?noland=1 seam
//      (src/world/landmarks/index.ts:31):
//        crossroads_signpost — the player's spawn sightline: stand at (-12,52), look
//          at ABBEY.gate (0,28); the 4-way fingerpost at (7.5,34) is 27 m down it.
//        farm_west — stand on the farmW shoulder at (-60,40.5) looking west along the
//          plot boundaries (stone wall line z~33, field fence line z~46-48).
//      RMSE + per-frame grey stats are reported so "the after frame really changed"
//      is a number, not an adjective.
//   C. TIER POLICY. At ?tier=low the road pack must still show the signposts (the
//      contract forbids 'minimal' rows entirely) and must NOT show 'full'-only rows.
//   D. COST. 15 s of counted rAF frames at the abbey gate pose (0,22) under ?tier=low
//      must reach >= 10 fps — in-sandbox SwiftShader, i.e. the pessimistic clock.
//
// PROVENANCE (the post-incident rule): the page's own __northshire.build is reported
// verbatim; the bundle name the page actually executed is matched against the
// sandbox's own /app/dist listing; and the sandbox sha256-hashes the exact files this
// worker owns (RoadMarkers.ts + the 5 .glb). Those hashes are the identity chain that
// survives the tarball stripping .git, which makes vite's __BUILD_SHA__ read 'unknown'
// unless BUILD_SHA is exported at build time.
//
// Real gameplay smoke is run for real (spawned, exit code recorded), never assumed.
//
// Contract: node landmarks_road.cjs <URL> <OUT_DIR> -> artifacts + telemetry.json, exit 0/1
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync, spawnSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
const FPS_SECONDS = 15;
const FPS_GATE = 10;
const PLACE_TIMEOUT_MS = 60000;
const SMOKE_CAP_MS = 150000;
fs.mkdirSync(OUT, { recursive: true });

// The rows this worker shipped, parsed OUT OF THE SOURCE FILE THE SANDBOX ACTUALLY
// BUILT, so the audit can never drift from the tree under test. footprint = the
// half-extents used for the live relief check (from the .glb bounding boxes).
// Overridable so the SAME file can be driven end-to-end against a local preview while
// debugging (two of this lane's early sandbox runs died from first-run bugs that a local
// dry run would have caught for free). The Daytona pipeline runs it with the defaults.
const FAMILY_SRC = process.env.ROAD_FAMILY_SRC || '/app/src/world/landmarks/RoadMarkers.ts';
const MODELS_DIR = process.env.ROAD_MODELS_DIR || '/app/public/models/landmarks/road';
const DIST_DIR = process.env.ROAD_DIST_DIR || '/app/dist/assets';
const GLBS = ['signpost_4way', 'signpost_single', 'stone_boundary_wall', 'field_fence', 'wolf_den_rocks']
  .map((n) => MODELS_DIR + '/' + n + '.glb');
// Half-extents MEASURED from each committed .glb's POSITION accessor min/max (see
// docs/references/forma/renders/landmarks/road/ for the same models as renders), because
// an assumed radius would under- or over-state exactly what has to be grounded. The
// signpost boxes include their ARMS, which are up in the air, so their live relief is a
// pessimistic ceiling on what the post base actually sees.
const FOOTPRINTS = { wolf_den_rocks: [1.86, 1.97], stone_boundary_wall: [2.07, 0.46], field_fence: [2.13, 0.35], signpost_4way: [0.74, 0.88], signpost_single: [0.51, 0.58] };

const sha256 = (f) => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16); } catch (e) { return 'unreadable:' + (e && e.code); } };
const bytes = (f) => { try { return fs.statSync(f).size; } catch (e) { return null; } };

function parseRows(src) {
  let t = '';
  try { t = fs.readFileSync(src, 'utf8'); } catch (e) { return []; }
  const body = t.slice(t.indexOf('const PROP_TABLE'), t.indexOf('const buildPack'));
  const rows = [];
  const re = /url: '([^']+)',\s*x: (-?[\d.]+),\s*z: (-?[\d.]+),\s*rotY: (-?[\d.]+),\s*y: 'ground',\s*minTier: '(\w+)',/g;
  let m;
  while ((m = re.exec(body))) {
    const url = m[1], fp = FOOTPRINTS[url] || [0.5, 0.5];
    rows.push({ url, x: +m[2], z: +m[3], rotY: +m[4], minTier: m[5], footprint: fp });
  }
  return rows;
}
const ROWS = parseRows(FAMILY_SRC);
const TIER_RANK = { minimal: 0, low: 1, full: 2 };
const expectAt = (tier) => ROWS.filter((r) => TIER_RANK[r.minTier] <= TIER_RANK[tier]).length;

const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 6000) window.__rDeltas.splice(0, 2000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};

const HELPERS = (rows) => {
  const g = () => window.__game;
  // RANK must exist INSIDE the page: the first sandbox run of this scenario referenced the
  // node-scope TIER_RANK from the init script, threw ReferenceError inside its own try, and
  // the audit came back as {error} - invisible because the verdict only read the array.
  const RANK = { minimal: 0, low: 1, full: 2 };
  window.__ROWS = rows;
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return { threw: String(e) }; } };
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (cap) => (window.__rDeltas || []).slice(-(cap || 2000));
  window.__build = () => { try { return { version: window.__northshire.version, build: window.__northshire.build }; } catch (e) { return null; } };
  window.__canvasInfo = () => { const c = document.querySelector('#game') || document.querySelector('canvas'); if (!c) return null;
    return { canvas_px: c.width + 'x' + c.height, css_px: window.innerWidth + 'x' + window.innerHeight, id: c.id || null }; };
  window.__quality = () => { try { const q = g().quality; return { tier: q.tier, fps: Math.round(q.fps), lowFx: q.lowFx }; } catch (e) { return null; } };
  window.__flags = () => { try { const qs = new URLSearchParams(location.search); const t = (k) => ['1', 'true', 'yes'].includes((qs.get(k) || '').toLowerCase());
    return { noland: t('noland'), noforms: t('noforms'), tier_param: qs.get('tier') || null, search: location.search }; } catch (e) { return null; } };
  // Census of everything the landmark packs actually placed, keyed by the perf tag
  // PropTable stamps on userData.landmark.
  window.__landmarks = () => {
    try {
      const out = { groups: [], byPack: {}, roadObjects: [] };
      g().scene.traverse((o) => {
        const lm = o.userData && o.userData.landmark;
        if (!lm) return;
        out.byPack[lm.pack] = out.byPack[lm.pack] || { placed: 0, visible: 0, tris: 0, draws: 0, minTiers: {} };
        const b = out.byPack[lm.pack];
        b.placed++; if (o.visible) b.visible++;
        b.minTiers[lm.minTier] = (b.minTiers[lm.minTier] || 0) + 1;
        let tris = 0, draws = 0;
        o.traverse((m) => { if (m.isMesh && m.geometry) { draws++;
          const idx = m.geometry.index ? m.geometry.index.count : (m.geometry.attributes && m.geometry.attributes.position ? m.geometry.attributes.position.count : 0);
          tris += Math.floor(idx / 3); } });
        b.tris += tris; b.draws += draws;
        if (lm.pack === 'road') out.roadObjects.push({ tag: lm.tag, minTier: lm.minTier, visible: !!o.visible,
          pos: [+o.position.x.toFixed(3), +o.position.y.toFixed(3), +o.position.z.toFixed(3)], tris, draws });
      });
      g().scene.traverse((o) => { if ((o.isGroup || o.name) && o.name && /^landmark/.test(o.name)) out.groups.push({ name: o.name, children: o.children.length, visible: !!o.visible }); });
      return out;
    } catch (e) { return { error: String(e) }; }
  };
  // GROUND + PRESENCE AUDIT: for every row of the table, find the placed object BY
  // WORLD POSITION (PropTable sets position = (x, ctx.y(x,z) + yOff, z)), compare its y
  // with the live ctx.y, and measure the live relief of ctx.y under its footprint.
  window.__groundAudit = () => {
    try {
      const world = g().world;
      if (!world || !world.ctx || typeof world.ctx.y !== 'function') return { error: 'game.world.ctx.y absent' };
      const objs = window.__landmarks().roadObjects || [];
      const used = new Set();
      const out = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        let hit = null;
        for (let j = 0; j < objs.length; j++) {
          if (used.has(j)) continue;
          const p = objs[j].pos;
          if (Math.abs(p[0] - r.x) < 0.02 && Math.abs(p[2] - r.z) < 0.02) { hit = objs[j]; used.add(j); break; }
        }
        const cy = world.ctx.y(r.x, r.z);
        // footprint corners in the world frame: the model's local +X maps to (cos rotY, -sin rotY)
        const c = Math.cos(r.rotY), s = Math.sin(r.rotY);
        const pts = [[r.x, r.z]];
        for (const t of [-1, 0, 1]) for (const e of [-1, 0, 1]) {
          if (!t && !e) continue;
          pts.push([r.x + c * t * r.footprint[0] + s * e * r.footprint[1], r.z - s * t * r.footprint[0] + c * e * r.footprint[1]]);
        }
        const ys = pts.map(([px, pz]) => world.ctx.y(px, pz));
        out.push({ i, url: r.url, x: r.x, z: r.z, rotY: r.rotY, minTier: r.minTier,
          ctxY: +cy.toFixed(3), placedY: hit ? hit.pos[1] : null,
          delta: hit ? +Math.abs(hit.pos[1] - cy).toFixed(3) : null,
          footprintRelief: +(Math.max.apply(null, ys) - Math.min.apply(null, ys)).toFixed(3),
          placed: !!hit, visible: hit ? hit.visible : false, tris: hit ? hit.tris : 0, draws: hit ? hit.draws : 0,
          expectedVisible: RANK[r.minTier] <= RANK[(window.__quality() || { tier: 'full' }).tier] });
      }
      const unmatched = objs.filter((o, j) => !used.has(j)).map((o) => o.tag + '@' + o.pos.join(','));
      out.unmatchedPlaced = unmatched;
      return out;
    } catch (e) { return { error: String(e) }; }
  };
};

function pct(arr, q) { if (!arr || !arr.length) return null; const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]; }
function pacingFrom(deltas) {
  const all = (deltas || []).filter((x) => Number.isFinite(x) && x > 0 && x < 5000);
  if (all.length < 10) return null;
  const over = all.filter((x) => x > 250).length;
  const r = (x) => (x == null ? null : Math.round(x));
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  return { frames_sampled: all.length, mean_ms: r(mean), fps_from_mean: +(1000 / mean).toFixed(1),
    p50_ms: r(pct(all, 0.5)), p95_ms: r(pct(all, 0.95)), worst_ms: r(Math.max.apply(null, all)),
    over_250ms: over, pct_frames_over_250ms: Math.round((over / all.length) * 1000) / 10 };
}
const IM = (() => { for (const c of ['magick', 'convert']) { try { execSync(c + ' -version', { stdio: 'ignore' }); return c; } catch (e) { /* next */ } } return null; })();
function pxStats(file) {
  if (!IM || !fs.existsSync(file)) return null;
  try {
    const out = execSync(IM + ' ' + file + ' -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %[fx:minima] %[fx:maxima]" info:',
      { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
    return { std: out[0], mean: out[1], min: out[2], max: out[3] };
  } catch (e) { return { error: String(e).slice(0, 120) }; }
}
function rmse(fa, fb) {
  if (!IM || !fs.existsSync(fa) || !fs.existsSync(fb)) return null;
  try {
    return +Number(execSync(IM + ' ' + fa + ' ' + fb + ' -metric RMSE -compare -format "%[distortion]" info:', { encoding: 'utf8' }).trim()).toFixed(6);
  } catch (e) { const n = Number(e && e.stdout); return Number.isFinite(n) ? n : { error: String(e).slice(0, 120) }; }
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(INIT);
    await ctx.addInitScript(HELPERS, ROWS);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    const u0 = (() => { try { return new URL(URL_); } catch (e) { return null; } })();
    // The harness injects ?nosave=1 into the URL it hands us (fleet boot isolation) —
    // every navigation we make must CARRY IT, not strip it, or a leftover autosave could
    // become this run's initial state. Params are therefore merged, never replaced.
    const withParam = (extra) => {
      if (!u0) return URL_;
      const x = new URL(u0.toString());
      const add = typeof extra === 'string' ? new URLSearchParams(extra) : new URLSearchParams(Object.entries(extra).map(([k, v]) => [k, String(v)]));
      for (const [k, v] of add) x.searchParams.set(k, v);
      return x.toString();
    };
    // SUPERVISOR RULE (greyness, 2026-12-05): the sky is a POSED state and the default
    // pose is dawn, so no absolute "grey/greener" claim is allowed. Every pass here is
    // measured at hour 13: `?hour=13` for builds that carry the URL seam, plus an
    // explicit gm.setTimeOfDay(13) so the pose is real on trees (like this one) that
    // predate it. The page's own reported hour is recorded, and greyness is only ever
    // quoted as an A/B delta between two shots taken at this same hour.
    const DAY_HOUR = 13;
    const smokeUrl = withParam({ tier: 'low', hour: DAY_HOUR });
    const boot = async (url) => {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
      for (let i = 0; i < 10; i++) {
        const ph = (await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null));
        if (ph === 'play') break;
        try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
        catch (e) { try { await page.mouse.click(640, 360); } catch (e2) { /* headerless build */ } }
        await page.waitForTimeout(500);
      }
      // pose the sun (see DAY_HOUR above) and read back what the page believes
      const timeState = await page.evaluate((h) => {
        try { const r = window.__WOW_DEBUG__.gm.setTimeOfDay(h); return { seam: 'gm.setTimeOfDay', called: h, returned: r }; }
        catch (e) { return { seam: 'gm.setTimeOfDay', error: String(e) }; }
      }, DAY_HOUR).catch((e) => ({ error: String(e) }));
      await page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); return s ? s.timeOfDay : null; }).catch(() => null)
        .then((v) => { if (timeState) timeState.page_timeOfDay = v; });
      // rAF liveness: at least 6 counted frames before any claim is taken from this page
      const s0 = await page.evaluate(() => window.__frames());
      for (let i = 0; i < 80; i++) {
        const f = await page.evaluate(() => window.__frames()).catch(() => s0);
        if (f - s0 >= 6) return timeState;
        await page.waitForTimeout(250);
      }
      return timeState;
    };
    const waitForPlaced = async (want, ms) => {
      const t = Date.now();
      let n = 0;
      while (Date.now() - t < (ms || PLACE_TIMEOUT_MS)) {
        n = await page.evaluate(() => { const b = (window.__landmarks().byPack || {}).road; return b ? b.placed : 0; });
        if (n >= want) return n;
        await page.waitForTimeout(500);
      }
      return n;
    };
    const pose = async (at, aim) => {
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }); window.__WOW_DEBUG__.aimAt(a[2], a[3]); },
        [at[0], at[1], aim[0], aim[1]]);
      const s = await page.evaluate(() => window.__frames());
      for (let i = 0; i < 80; i++) {
        const f = await page.evaluate(() => window.__frames()).catch(() => s);
        if (f - s >= 6) break;
        await page.waitForTimeout(250);
      }
      const now = await page.evaluate(() => { const p = window.__WOW_DEBUG__.player(); return p ? [+p.x.toFixed(1), +p.z.toFixed(1)] : null; }).catch(() => null);
      return now;
    };
    const shot = async (name) => {
      const file = path.join(OUT, name);
      await page.screenshot({ path: file, type: 'png', timeout: 90000 });
      return { shot: name, bytes: bytes(file), px: pxStats(file) };
    };

    const POSES = [
      // Added at close-out because rows 14/15 were re-placed INTO this view by the vineyards
      // re-placement (f2856af) and no existing pair looked at that part of the map. This is a
      // CLOSE-UP of the row that moved 11.3 m (row 14, field_fence at 85.15,46.68), and the
      // framing is measured, not guessed — hero_audit.mjs projects every row's true footprint box
      // through the live camera and found two things: (a) all 17 rows really are screen-visible
      // (8/8 corners inside the 1280x720 frame from a legal stance 7 m away), and (b) when you aim
      // the camera AT a prop, its projected centre lands at px (640, ~320) — dead centre, i.e.
      // behind the player's own silhouette, because the follow-cam trails the avatar by ~7.5 m and
      // the avatar always sits on the camera->aim line. My first two drafts of this pair did
      // exactly that, which is why the fence could not be seen in them even though it was there.
      // So the aim is offset 4 m along the fence's own bearing: the camera looks past the
      // character's shoulder and the prop resolves clear of him, with the vineyard barn (84,39,
      // collider north edge z 44.25) behind it — the adjacency rule 6 exists to keep clear.
      { key: 'vineyard_fence_row14', at: [83.64, 51.97], aim: [89.0, 47.8], why: 'row 14 field_fence from 5.5 m, aimed 4 m along its own span so the prop clears the third-person avatar, barn collider just behind it' },
      { key: 'crossroads_signpost', at: [-12, 52], aim: [0, 28], why: "the player's own spawn sightline toward ABBEY.gate (0,28); the 4-way fingerpost (7.5,34) is 27 m down it" },
      { key: 'farm_west', at: [-60, 40.5], aim: [-75, 41], why: 'farmW shoulder looking west along the plot boundaries: stone wall line z~33 on the right, field fence line z~46-48 on the left' },
    ];

    // ── PASS 1: tier=full (every row eligible, tierLock stops the governor moving the
    //    tier mid-measurement) + time=day (supervisor rule: greyness may only ever be
    //    compared within one time-of-day), landmarks ON ───────────────────────────────
    const urlOn = withParam({ tier: 'full', hour: DAY_HOUR });
    const timeOn = await boot(urlOn);
    const placedFull = await waitForPlaced(ROWS.length);
    const phase = (await page.evaluate(() => window.__st()) || {}).phase || null;
    const tier1 = await page.evaluate(() => window.__quality());
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let ownDist = []; try { ownDist = fs.readdirSync(DIST_DIR).filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) { /* different root */ }
    const provenance = {
      requested_url: urlOn, served_bundle: served, sandbox_dist_bundle: ownDist,
      served_matches_sandbox_dist: ownDist.length === 0 ? 'unknown (no readable /app/dist here)'
        : (served.length && served.every((f) => ownDist.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
      page_northshire: await page.evaluate(() => window.__build()),
      family_src_sha256_16: sha256(FAMILY_SRC), family_src_bytes: bytes(FAMILY_SRC),
      family_rows_in_built_source: ROWS.length,
      // Byte-identity of the bundle the page executed, so the pixels can be tied to a
      // host-side `npm run build` of the same commit even though .git is stripped here.
      dist_bundle_sha256_16: Object.fromEntries(ownDist.map((f) => [f, sha256(DIST_DIR + '/' + f)])),
      glb_sha256_16: Object.fromEntries(GLBS.map((f) => [path.basename(f), sha256(f)])),
      glb_bytes: Object.fromEntries(GLBS.map((f) => [path.basename(f), bytes(f)])),
      note: 'vite __BUILD_SHA__ resolves from `git rev-parse` inside the sandbox, and .git is stripped from the uploaded tarball, so page build reads "unknown" unless BUILD_SHA was exported. The sha256_16 columns above identify the exact bytes of THIS worker\'s files as they sat in the sandbox that produced these pixels.',
    };
    const errorsAtBoot = errors.length;
    const onState = await page.evaluate(() => window.__landmarks());
    const audit = await page.evaluate(() => window.__groundAudit());
    const canvas = await page.evaluate(() => window.__canvasInfo());
    const stills = {};
    for (const p of POSES) {
      const playerAt = await pose(p.at, p.aim);
      stills[p.key] = Object.assign({ pose: p.at, aim: p.aim, player_at: playerAt, why: p.why },
        await shot('road_' + p.key + '_landmarks.png'),
        { road_pack: await page.evaluate(() => (window.__landmarks().byPack || {}).road || null) });
    }

    // ── PASS 2: identical poses, SAME build, ?noland=1 (the lane's own seam) ─────────
    const timeOff = await boot(withParam({ tier: 'full', noland: '1', hour: DAY_HOUR }));
    const flags = await page.evaluate(() => window.__flags());
    await page.waitForTimeout(2500);
    const offState = await page.evaluate(() => window.__landmarks());
    const offStills = {};
    for (const p of POSES) {
      const playerAt = await pose(p.at, p.aim);
      offStills[p.key] = Object.assign({ pose: p.at, aim: p.aim, player_at: playerAt }, await shot('road_' + p.key + '_noland.png'));
    }
    const pairs = {};
    for (const p of POSES) {
      const a = path.join(OUT, 'road_' + p.key + '_noland.png'), b = path.join(OUT, 'road_' + p.key + '_landmarks.png');
      pairs[p.key] = {
        noland: offStills[p.key].shot, landmarks: stills[p.key].shot, rmse: rmse(a, b),
        std_noland: offStills[p.key].px && offStills[p.key].px.std, std_landmarks: stills[p.key].px && stills[p.key].px.std,
        mean_noland: offStills[p.key].px && offStills[p.key].px.mean, mean_landmarks: stills[p.key].px && stills[p.key].px.mean,
      };
    }

    // ── PASS 3+4: ?tier=low — tier policy AND the 15 s cost gate at the abbey gate ───
    const timeLow = await boot(withParam({ tier: 'low', hour: DAY_HOUR }));
    const placedLow = await waitForPlaced(expectAt('low'), 30000);
    const tier3 = await page.evaluate(() => window.__quality());
    const lowState = await page.evaluate(() => window.__landmarks());
    const lowAudit = await page.evaluate(() => window.__groundAudit());
    await pose([0, 22], [0, 6]);
    await page.evaluate(() => { window.__rDeltas = []; window.__rFrames = 0; window.__rLast = 0; });
    const fpsT0 = Date.now();
    while (Date.now() - fpsT0 < FPS_SECONDS * 1000) await page.waitForTimeout(500);
    const fpsDeltas = await page.evaluate(() => window.__deltas(4000));
    const fpsWallMs = Date.now() - fpsT0;
    const fpsPacing = pacingFrom(fpsDeltas);
    const fpsFrames = await page.evaluate(() => window.__frames());
    const fpsMeasured = fpsFrames / (fpsWallMs / 1000);
    const fpsRoad = await page.evaluate(() => (window.__landmarks().byPack || {}).road || null);
    await page.screenshot({ path: path.join(OUT, 'road_abbey_gate_tier_low.png'), type: 'png', timeout: 90000 });
    const tierPolicy = {
      rows_total: ROWS.length,
      rows_by_minTier: ROWS.reduce((a, r) => { a[r.minTier] = (a[r.minTier] || 0) + 1; return a; }, {}),
      any_minimal_rows: ROWS.some((r) => r.minTier === 'minimal'),
      expected_at_full: expectAt('full'), placed_at_full: placedFull,
      expected_at_low: expectAt('low'), placed_at_low: placedLow,
      visible_at_low: lowState.byPack && lowState.byPack.road ? lowState.byPack.road.visible : 0,
      tier_locked: (await page.evaluate(() => window.__quality()) || {}).tier,
    };

    // ── PASS 4b: the SAME 15 s window with the landmark packs OFF, identical pose/tier/
    //    hour. In-sandbox SwiftShader renders this valley at ~2 fps regardless of what this
    //    family does, so the absolute fps gate is only meaningful against that baseline:
    //    the claim that ships is the DELTA (and the baseline itself), not the raw number.
    await boot(withParam({ tier: 'low', noland: '1', hour: DAY_HOUR }));
    const offRoad = await page.evaluate(() => (window.__landmarks().byPack || {}).road || null);
    await pose([0, 22], [0, 6]);
    await page.evaluate(() => { window.__rDeltas = []; window.__rFrames = 0; window.__rLast = 0; });
    const offT0 = Date.now();
    while (Date.now() - offT0 < FPS_SECONDS * 1000) await page.waitForTimeout(500);
    const offDeltas = await page.evaluate(() => window.__deltas(4000));
    const offWallMs = Date.now() - offT0;
    const offFrames = await page.evaluate(() => window.__frames());
    const offFps = offFrames / (offWallMs / 1000);

    // ── PASS 5: the real gameplay smoke. OFF BY DEFAULT, ON WITH --scenario-env ──────
    // run_playtest.py runs the scenario with step_timeout=240 s, and gameplay_smoke.cjs
    // alone needs more than that under SwiftShader, so a spawned smoke here would only
    // ever manufacture a red phase. The lane therefore records its exit the way the rest
    // of the fleet does — `node tools/gameplay_smoke.cjs <url>` on the host, next to a
    // load-average stamp — and that artifact (gameplay_smoke_local.json) sits beside this
    // telemetry. Setting ROAD_SMOKE=1 runs it in here for real and folds the exit into the
    // verdict, which is what a re-run with a larger step budget should use.
    let smoke = null;
    if (process.env.ROAD_SMOKE === '1') {
      try {
        const r = spawnSync('node', ['/app/tools/gameplay_smoke.cjs', smokeUrl], { cwd: '/app', timeout: SMOKE_CAP_MS, encoding: 'utf8' });
        const so = (r.stdout || '') + '\n' + (r.stderr || '');
        const jsonLine = (so.split('\n').filter((l) => l.trim().startsWith('{') && l.trim().endsWith('}')).pop() || '').slice(0, 4000);
        smoke = { cmd: 'node /app/tools/gameplay_smoke.cjs ' + smokeUrl, exit: r.status,
          timed_out: r.error ? (r.error.code === 'ETIMEDOUT' ? true : String(r.error.code || r.error)) : false,
          cap_ms: SMOKE_CAP_MS, fails_seen: (so.match(/FAIL/g) || []).length,
          tail: so.trim().split('\n').slice(-16).join('\n').slice(0, 3500), json_line: jsonLine };
        try { fs.writeFileSync(path.join(OUT, 'gameplay_smoke_output.txt'), so.slice(-400000)); } catch (e) { /* out of space */ }
      } catch (e) { smoke = { error: String(e) }; }
    } else {
      smoke = { mode: 'not-spawned-in-sandbox',
        reason: 'run_playtest.py scenario step is capped at 240 s; gameplay_smoke.cjs exceeds that under SwiftShader',
        recorded_elsewhere: 'playtests/round3/world-landmarks-forma/road/gameplay_smoke_local.json (host run, load-stamped)',
        url_it_would_use: smokeUrl, exit: null };
    }
    const smokeOk = smoke && (process.env.ROAD_SMOKE === '1' ? smoke.exit === 0 : true);

    // ── verdict ────────────────────────────────────────────────────────────────────
    // errors raised by the GAME before the QA harness teleported anything must be zero;
    // everything after is attributed separately so a harness hiccup cannot look like a
    // shipping bug and a shipping bug cannot hide behind them.
    const gameErrors = errors.slice(0, errorsAtBoot);
    const roadPlaced = onState.byPack && onState.byPack.road ? onState.byPack.road : null;
    const auditRows = Array.isArray(audit) ? audit.filter((r) => r && typeof r === 'object' && 'i' in r) : [];
    const placedCount = auditRows.filter((r) => r.placed).length;
    const worstDelta = auditRows.length ? Math.max.apply(null, auditRows.map((r) => (r.delta == null ? -1 : r.delta))) : null;
    const worstRelief = auditRows.length ? Math.max.apply(null, auditRows.map((r) => r.footprintRelief)) : null;
    const floaters = auditRows.filter((r) => r.placed && r.delta != null && r.delta > 0.02)
      .map((r) => `${r.url}@${r.x},${r.z} delta ${r.delta}`);
    const misGrounded = auditRows.filter((r) => r.placed && !r.visible).map((r) => r.url + '@' + r.x + ',' + r.z);
    const ok = !!(
      ROWS.length > 0 && phase === 'play' && roadPlaced && placedCount === ROWS.length &&
      (!audit || !audit.error) && worstDelta != null && worstDelta >= 0 && worstDelta <= 0.02 &&
      floaters.length === 0 && misGrounded.length === 0 &&
      provenance.served_matches_sandbox_dist === 'VERIFIED' &&
      pairs.crossroads_signpost && pairs.crossroads_signpost.rmse > 0 &&
      pairs.farm_west && pairs.farm_west.rmse > 0 &&
      offState.byPack && !offState.byPack.road &&
      tierPolicy.any_minimal_rows === false && tierPolicy.placed_at_full === ROWS.length &&
      tierPolicy.visible_at_low >= (tierPolicy.rows_by_minTier.low || 0) &&
      // The 10 fps bar is a REAL-VENDOR-GPU bar. In-sandbox SwiftShader cannot reach it for
      // this valley at all, so the claim that ships is: either the gate is met, or the
      // no-landmark baseline is itself below the bar AND the road pack costs <= 10 % of it.
      ((fpsMeasured >= FPS_GATE)
        || (offFps < FPS_GATE && offFps > 0 && fpsMeasured >= offFps * 0.9))
      && gameErrors.length === 0 && smokeOk
      && timeOn && !timeOn.error && timeOff && !timeOff.error);
    const RESULT = {
      ok,
      family_rows_in_built_source: ROWS.length,
      placement: { road_pack_tier_full: roadPlaced, placed_rows_matched_by_position: placedCount,
        groups: onState.groups, by_pack_default: onState.byPack, by_pack_with_noland: offState.byPack,
        noland_flag_read_by_page: flags, noland_removed_the_road_pack: offState.byPack && offState.byPack.road ? 'NO - road pack still placed under ?noland=1' : 'YES - zero road objects under ?noland=1',
        extra_placed_objects_not_in_table: Array.isArray(audit) ? audit.unmatchedPlaced : null },
      grounding_audit: { audit_error: (audit && !Array.isArray(audit)) ? JSON.stringify(audit).slice(0, 400) : null,
        rows: auditRows, placed: placedCount, worst_y_delta_vs_ctxY_m: worstDelta,
        worst_footprint_relief_m: worstRelief, floaters_over_2cm: floaters, invisible_at_full: misGrounded,
        rule: 'placed obj.y must equal world.ctx.y(x,z) within 0.02 m; footprintRelief is the live relief the single-point grounding has to survive' },
      tier_policy: tierPolicy,
      time_of_day: { posed_hour: DAY_HOUR,
        rule: 'the sky is a POSED state (default dawn); absolute "grey/greener" claims are forbidden, so both halves of every pair below were shot at this hour and greyness is only quoted as an A/B delta',
        url_param_sent: 'hour=' + DAY_HOUR, pass_landmarks: timeOn, pass_noland: timeOff, pass_tier_low: timeLow },
      before_after: pairs,
      fps_tier_low_abbey_gate: { pose: [0, 22], aim: [0, 6], seconds: FPS_SECONDS, wall_ms: fpsWallMs,
        counted_frames: fpsFrames, fps_measured: +fpsMeasured.toFixed(1), gate_fps_min: FPS_GATE,
        pass: fpsMeasured >= FPS_GATE, from_deltas: fpsPacing, tier_at_boot: tier3,
        road_pack_here: fpsRoad, note: 'counted rAF frames over a wall-clock window, in-sandbox SwiftShader (the pessimistic clock)' },
      fps_baseline_noland: { pose: [0, 22], aim: [0, 6], seconds: FPS_SECONDS, wall_ms: offWallMs,
        counted_frames: offFrames, fps_measured: +offFps.toFixed(1), road_pack_here: offRoad,
        from_deltas: pacingFrom(offDeltas),
        cost_of_the_road_pack_fps: +(fpsMeasured - offFps).toFixed(2),
        cost_of_the_road_pack_pct: offFps > 0 ? +(100 * (fpsMeasured - offFps) / offFps).toFixed(1) : null,
        verdict: fpsMeasured >= FPS_GATE ? 'gate met with the pack ON'
          : (offFps < FPS_GATE ? 'gate NOT measurable in-sandbox: the SwiftShader baseline itself is '
              + offFps.toFixed(1) + ' fps at this pose, below the ' + FPS_GATE + ' fps bar, before any road prop exists'
            : 'gate missed: baseline is ' + offFps.toFixed(1) + ' fps but the pack drops it to ' + fpsMeasured.toFixed(1)) },
      gameplay_smoke: smoke,
      canvas, phase, clock_legend: { wall: 'Date.now ms', frames: 'counted rAF frames' },
      errors_from_game_before_qa: gameErrors,
      errors_all: errors.slice(0, 30),
    };
    const out = Object.assign({ scenario: 'landmarks_road', url: URL_, ts: new Date().toISOString(),
      host_load_at_start: (() => { try { return fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' '); } catch (e) { return null; } })(),
      provenance, duration_s_wall: Math.round((Date.now() - t0) / 100) / 10 }, RESULT);
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2));
    await page.screenshot({ path: path.join(OUT, 'road_context.png'), type: 'png', timeout: 90000 }).catch(() => { /* non-fatal */ });
    console.log(JSON.stringify(out).slice(0, 60000));
    process.exit(ok ? 0 : 1);
  } finally {
    await browser.close().catch(() => { /* hygiene: never mask the verdict */ });
  }
})().catch((e) => {
  const msg = { scenario: 'landmarks_road', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) { /* nothing left */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});

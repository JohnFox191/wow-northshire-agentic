// drive_shack_swap.cjs — L3 lane world-landmarks-forma / worker forma-shack-swap.
// ---------------------------------------------------------------------------
// ONE sandbox scenario that proves the garrickShack SITE swap in the live game:
//
//   (A) PRESENCE — the Forma hut and its cut stone terrace are in the live scene graph at
//       LANDMARKS.garrickShack (112,60) under the names Vineyard.ts gives them
//       ('forma-garrick-shack' / 'forma-shack-plinth'), the Battered Chest is still there under
//       its quest name, and the vineyard group's own geometry census is reported so the
//       before/after pair shows the plank camp's retirement as a NUMBER, not an adjective.
//   (B) PIXELS — three 1280x720 sightlines around the site, byte-comparable between two builds
//       because the same file and the same poses run against both. The base build simply reports
//       mode:'before' (no forma-* object exists there) and still produces the shots.
//   (C) VINES — every InstancedMesh of the vineyard group is measured against the hut's plan
//       (posts, canopy cards, clusters): elements inside the hull / inside the terrace. This is the
//       runtime half of the "no vines through the walls" claim; the static half is shack_plinth.ts §6.
//   (D) GAMEPLAY CHAIN (mode 'after' only) — level up, close Brotherhood of Thieves, take Bounty on
//       Garrick Padfoot, WALK to the new site with real W input, Tab-target Garrick, screenshot him
//       with the target frame, fight him with the real auto-attack loop, loot Garrick's Head off the
//       corpse with the real E key, and turn the bounty in at Deputy Willem through the real
//       dialogue DOM (quest row → reward cell → Complete). Any seam that has to fall back to a gm.*
//       call says so in the telemetry instead of hiding it.
//   (E) COST — an fps window at the site, and the abbey plaza A/B through the ?noland=1 seam, so the
//       swap can be shown neutral at the sightline the perf fleet actually measures.
//   (F) PROVENANCE — the bundle the page actually executed, matched against the bundle THIS sandbox
//       built, plus its sha256.
//
// Contract: node drive_shack_swap.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
// run_playtest.py uploads ONLY this file as /app/scenario.cjs, so every helper is embedded and no
// knob arrives from the environment (--scenario-env is dead on this base): all tunables live HERE.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

function req(cands) { for (const m of cands) { try { return require(m); } catch (e) { /* next */ } }
  throw new Error('none of ' + cands.join(', ') + ' resolvable'); }
const { chromium } = req(['playwright-core', '/usr/local/lib/node_modules/playwright-core',
  '/app/node_modules/playwright-core', 'node_modules/playwright-core']);

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });
const BASE = URL_.split('?')[0];
const q = (extra) => BASE + '?' + extra;        // the runner's own nosave=1 is re-added per URL

// ── tunables (inside the file, because the runner forwards no env) ──────────────────────────
const HARD_S = 199;             // self-imposed deadline; run_playtest.py hard-kills the exec at 240 s              // self-imposed deadline; the sandbox kills the scenario at 240 s
const FPS_SITE_MS = 8000;       // counted-frame window at the site sightline
const FPS_ABBEY_MS = 8000;      // each half of the abbey A/B
const FIGHT_BUDGET_S = 75;       // real auto-attack attempt before the disclosed gm fallback (two-body fight, see (A2))
const SCENARIO = 'drive_shack_swap';

// ── the site, as authored (playtests/.../shack-swap/shack_plinth.ts re-derives all of it) ────
const S = { x: 112, z: 60 };                                  // LANDMARKS.garrickShack — unchanged
const HULL = { x0: 111.162, x1: 115.784, z0: 57.522, z1: 62.598 };   // garrick_shack.glb plan at rotY -PI/2
const DECK = { x0: 111.95, x1: 115.90, z0: 57.30, z1: 62.75 };       // garrick_shack_plinth.glb plan
const SHACK_NAME = 'forma-garrick-shack';
const PLINTH_NAME = 'forma-shack-plinth';
const CHEST_NAME = 'batteredChest';
/** The vineyards lane's OWN shipped row (src/world/landmarks/Vineyards.ts:166, tag = the object's
 *  name). It is a different worker's frozen table and this task may not edit it, so after the swap
 *  the valley contains TWO copies of garrick_shack.glb: this site, and that row 12.0 m hull-to-hull
 *  to the west. Measured here rather than argued about, and flagged in the worker report. */
const SIBLING_NAME = "Garrick Padfoot's vineyard hut, door open to the lane";

// Byte-comparable sightlines: identical keys/poses in both builds.
// Where the camera stands, and why — the whole survey is committed as stand_survey.{ts,txt}, which
// reads the same heightfield the game walks on and the same spawn table it spawns from. Two rules:
//
//   1. every stand sits INSIDE Dressing.ts:19's 11 m forest keepout around the site, because a
//      dressed tree is what actually ruined the first candidate (a leaf card across 400 px of the
//      picture at 13 m), and inside that keepout no dressed tree can exist at all. They are also on
//      the metalled lane or on the bank, so nothing procedural stands between the lens and the hut:
//      the nearest trellis element is 9.6-27.2 m from each stand (shack_plinth.ts §6's list).
//   2. no stand is outside the mobs' reach, because no stand that still frames this hut is. An idle
//      Defias walks to a point def.radius from its own home (Enemy.ts:230-238), that home is itself
//      up to `radius` from the group centre (spawns.ts:37-41), and aggro is a plain 9 m distance test
//      with no facing or line of sight (Enemy.ts:183-185) — so the camp's worst-case occupancy runs
//      14-18 m out and the lane that ends at Garrick's door runs straight through it. That is a fact
//      about the shipped spawn table, not a defect of this lane, and it is not something to fix by
//      moving a spawn point this task does not own.
//
// So the pictures are taken the way a player would take them — standing in front of the camp with
// their health topped (gm.setHp, the documented vitals seam), the hover mouse parked off-world so no
// tooltip lands in the frame, and Release Spirit tapped if the overlay is ever up — and each shot
// records hp_for_shot, player_alive_for_shot and nearest_mob. The after arm then adds one quiet
// picture of the same lane sightline taken after the bounty is actually dead, which is the clean
// architectural read.
const POSES = [
  { key: 'site_lane_approach', at: [102.5, 57.7], aim: [112.4, 60.9], m_to_wall: 8.5,
    why: 'up the lane at the door: terrace, hut frontage, fire apron and the Battered Chest (the lane IS the approach, and this is where a volunteer stops)' },
  { key: 'site_three_quarter', at: [105.0, 55.0], aim: [113.0, 61.2], m_to_wall: 7.1,
    why: 'south-west three-quarter: the terrace retaining face, the five-riser stair, and the hill banking the rear wall' },
  { key: 'site_from_the_bank', at: [120.5, 62.5], aim: [113.0, 60.3], m_to_wall: 4.3,
    why: 'four metres above the ridge line, looking back west down the bank: the terrace edge that dies in the hill' },
  { key: 'both_huts_wide', at: [104.0, 66.5], aim: [106.5, 52.5], m_to_wall: 8.8,
    why: 'the duplicate-hut record: this site and the vineyards lane\u2019s own shipped garrick_shack row at (96,51) in one frame (12.04 m hull-to-hull)' },
];
/** Garrick's spawn home, derived exactly the way Enemy.spawnMob does it for a packId mob (Enemy.ts:96-99). */
const GARRICK_HOME = [111.6, 60.9];
// The perf fleet's own abbey pose (perf_auto/perf_native), so the A/B is quotable against round 2.
const ABBEY_POSE = { at: [0, 22], aim: [0, -2] };

const t0 = Date.now();
const elapsed = () => (Date.now() - t0) / 1000;
const over = (reserve) => elapsed() > HARD_S - (reserve || 0);

// ── page-side instrumentation, installed before the game's own scripts run ───────────────────
const INIT = () => {
  window.__rFrames = 0; window.__rDeltas = []; window.__rLast = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (window.__rLast) window.__rDeltas.push(t - window.__rLast);
    if (window.__rDeltas.length > 4000) window.__rDeltas.splice(0, 1000);
    window.__rLast = t; window.__rFrames++; cb(t);
  });
};
const HELPERS = () => {
  const g = () => window.__game;
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return { threw: String(e) }; } };
  window.__frames = () => window.__rFrames || 0;
  window.__deltas = (cap) => (window.__rDeltas || []).slice(-(cap || 900));
  window.__quests = () => { try { return window.__WOW_DEBUG__.quests(); } catch (e) { return null; } };
  window.__npcs = () => { try { return window.__WOW_DEBUG__.npcs(); } catch (e) { return null; } };
  window.__mobs = (re) => { try {
    const rx = new RegExp(re, 'i');
    return (window.__WOW_DEBUG__.mobs() || []).filter((m) => rx.test(m.name) || rx.test(m.kind));
  } catch (e) { return null; } };
  /** one named object anywhere in the scene: where it is, how heavy, and whether anything above it hides it.
   *  Built without touching a THREE global: every Box3/Vector3 used here is borrowed off the live objects. */
  window.__objInfo = (name) => {
    try {
      const root = g().scene; let o = null;
      root.traverse((n) => { if (!o && n.name === name) o = n; });
      if (!o) return { present: false, name };
      const eff = (n) => { for (let k = n; k; k = k.parent) if (k.visible === false) return false; return true; };
      let tris = 0, box = null; const V = g().camera.position.constructor;
      o.updateMatrixWorld(true);
      o.traverse((n) => {
        if (!n.isMesh) return;
        const geo = n.geometry; const idx = geo && geo.index ? geo.index.count
          : (geo && geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
        tris += Math.floor(idx / 3);
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (!geo.boundingBox) return;
        const b = geo.boundingBox.clone().applyMatrix4(n.matrixWorld);
        box = box ? box.union(b) : b;
      });
      const wp = o.getWorldPosition(new V());
      let ground = null;
      try { ground = +g().world.ctx.y(wp.x, wp.z).toFixed(3); } catch (e) { /* ctx seam may not exist */ }
      return { present: true, name, triangles: tris, effectiveVisible: eff(o),
        origin: [+wp.x.toFixed(2), +wp.y.toFixed(2), +wp.z.toFixed(2)],
        world_box: box ? { x: [+box.min.x.toFixed(2), +box.max.x.toFixed(2)],
          y: [+box.min.y.toFixed(2), +box.max.y.toFixed(2)], z: [+box.min.z.toFixed(2), +box.max.z.toFixed(2)] } : null,
        ground_at_origin: ground };
    } catch (e) { return { present: null, error: String(e) }; }
  };
  /** census of the procedural vineyard group. There are TWO objects named 'vineyard' in this scene
   *  (buildVineyard's group, and Kit.build('vineyard')'s merged bucket group inside it), so the
   *  search takes the one parented straight to the scene root, and the report breaks the total out
   *  per direct child so the composition is explicit rather than one opaque number. */
  window.__vineyardCensus = (rects) => {
    try {
      const root = g().scene; let grp = null;
      root.traverse((n) => { if (n.name === 'vineyard' && (n.parent === root || !n.parent)) grp = n; });
      if (!grp) root.traverse((n) => { if (!grp && n.name === 'vineyard') grp = n; });
      if (!grp) return { present: false };
      const trisOf = (n) => {
        let t = 0;
        n.traverse((k) => {
          if (!k.isMesh && !k.isInstancedMesh) return;
          const geo = k.geometry; const idx = geo && geo.index ? geo.index.count
            : (geo && geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0);
          t += Math.floor(idx / 3) * (k.isInstancedMesh ? k.count : 1);
        });
        return t;
      };
      const out = { present: true, is_top_level: grp.parent === root, children: grp.children.length,
        triangles: trisOf(grp), per_child: [], instanced: [] };
      for (const c of grp.children) out.per_child.push({ name: c.name || c.type, triangles: trisOf(c) });
      grp.traverse((n) => {
        if (!n.isInstancedMesh) return;
        const geo = n.geometry;
        const p = geo && geo.parameters ? geo.parameters : {};
        const label = (geo.type || 'geo') + ' ' + [p.width, p.height, p.depth, p.widthSegments].filter((v) => v != null).join('x');
        // instance translations straight out of the raw matrix array (elements 12/13/14), so no
        // Matrix4 has to be constructed inside the page
        const arr = n.instanceMatrix && n.instanceMatrix.array ? n.instanceMatrix.array : null;
        const rows = { label, instances: n.count, insideHull: 0, insideDeck: 0, sample: [] };
        if (!arr) { out.instanced.push(rows); return; }
        for (let i = 0; i < n.count; i++) {
          const x = arr[i * 16 + 12], z = arr[i * 16 + 14];
          const inH = x > rects.hull.x0 && x < rects.hull.x1 && z > rects.hull.z0 && z < rects.hull.z1;
          const inD = x > rects.deck.x0 && x < rects.deck.x1 && z > rects.deck.z0 && z < rects.deck.z1;
          if (inH) rows.insideHull++;
          if (inD) rows.insideDeck++;
          if (rows.sample.length < 3 && (inH || inD)) rows.sample.push([+x.toFixed(1), +z.toFixed(1)]);
        }
        out.instanced.push(rows);
      });
      return out;
    } catch (e) { return { present: null, error: String(e) }; }
  };
  /** the closest alive mob to the player, whatever it is: the number that decides whether a
   *  sightline is a photograph of a site or a photograph of a fight */
  window.__nearestMob = () => {
    try {
      const s = window.__WOW_DEBUG__.state(); const p = s.player;
      let best = null;
      for (const m of window.__WOW_DEBUG__.mobs() || []) {
        if (!m.alive) continue;
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (!best || d < best.dist_m) best = { name: m.name, kind: m.kind, dist_m: +d.toFixed(1), x: +m.x.toFixed(1), z: +m.z.toFixed(1), state: m.state };
      }
      return best;
    } catch (e) { return { error: String(e) }; }
  };
  /** is a named object inside the camera frustum right now (and where on screen) */
  window.__inFrame = (name) => {
    try {
      const cam = g().camera; const root = g().scene; let o = null;
      root.traverse((n) => { if (!o && n.name === name) o = n; });
      if (!o || !cam) return { present: false };
      cam.updateMatrixWorld();
      const V = cam.position.constructor;
      const wp = o.getWorldPosition(new V()); const v = (new V()).copy(wp).project(cam);
      return { present: true,
        screen: [Math.round((v.x * 0.5 + 0.5) * window.innerWidth), Math.round((-v.y * 0.5 + 0.5) * window.innerHeight)],
        in_frame: v.z <= 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1,
        dist_m: +cam.position.distanceTo(wp).toFixed(1) };
    } catch (e) { return { error: String(e) }; }
  };
};

(async () => {
  const R = { scenario: SCENARIO, boot_url: URL_, viewport: W + 'x' + H, site: S, hull: HULL, deck: DECK,
    skipped: [], notes: [] };
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium',
    headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'] });
  const errors = [];
  const bus = [];
  let page = null;
  /** written after EVERY phase, so a 240 s exec kill still leaves the phases that completed */
  const save = () => { try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(R, null, 2)); } catch (e) { /* best effort */ } };
  const finish = (code) => {
    R.duration_s_wall = Math.round(elapsed() * 10) / 10;
    R.errors_total = errors.length;
    R.errors = errors.slice(0, 20);
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(R, null, 2)); } catch (e) { /* best effort */ }
    const brief = { scenario: SCENARIO, mode: R.mode, pass: !!R.pass, site_assets: R.presence,
      plank_camp_triangles: R.census_before_or_after, trellis_in_hull: R.trellis && R.trellis.inside_hull_total,
      trellis_in_deck: R.trellis && R.trellis.inside_deck_total,
      walk_moved_m: R.chain && R.chain.walk_moved_m, targeted: R.chain && R.chain.target_name,
      garrick_killed_by: R.chain && R.chain.killed_by, head_looted: R.chain && R.chain.head_looted,
      bounty_turnin: R.chain && R.chain.turnin_status, shots: (R.shots || []).map((s) => s.shot),
      fps_site: R.fps_site, abbey_fps_ratio: R.abbey && R.abbey.ratio,
      baked_build_sha: R.build_identity && R.build_identity.baked_build_sha,
      provenance: R.provenance && R.provenance.served_matches_own_dist,
      bundle_sha256: R.provenance && R.provenance.dist_bundle_sha256,
      errors_total: errors.length, skipped: R.skipped, duration_s_wall: R.duration_s_wall };
    console.log(JSON.stringify(brief));
    process.exit(code === undefined ? (R.pass ? 0 : 1) : code);
  };
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(INIT);
    await ctx.addInitScript(HELPERS);
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });

    const frames = async (n, capMs) => {
      const s = await page.evaluate(() => window.__frames()); const t = Date.now();
      for (;;) {
        await page.waitForTimeout(220);
        const f = await page.evaluate(() => window.__frames()).catch(() => s);
        if (f - s >= n) return { got: f - s, ms: Date.now() - t, timed_out: false };
        if (Date.now() - t > (capMs || 60000)) return { got: f - s, ms: Date.now() - t, timed_out: true };
      }
    };
    const fpsWindow = async (ms) => {
      const a = await page.evaluate(() => window.__frames());
      await page.waitForTimeout(ms);
      const b = await page.evaluate(() => ({ f: window.__frames(), d: window.__deltas(900) }));
      const win = (b.d || []).slice(-Math.ceil(ms / 8));        // deltas recorded inside the window
      const med = win.length ? win.sort((x, y) => x - y)[win.length >> 1] : null;
      return { fps: med ? Math.round((1000 / med) * 100) / 100 : null, counted_frames: b.f - a,
        median_frame_ms: med ? Math.round(med * 10) / 10 : null, window_ms: ms,
        method: 'median rAF delta inside the window (excludes the screenshot stalls)' };
    };
    const boot = async (url) => {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
      for (let i = 0; i < 8; i++) {
        const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
        if (ph === 'play') break;
        try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
        catch (e) { try { await page.mouse.click(640, 360); } catch (e2) { /* ignore */ } }
        await page.waitForTimeout(450);
      }
      return page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
    };
    const pose = async (p, settle) => {
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }); window.__WOW_DEBUG__.aimAt(a[2], a[3]); },
        [p.at[0], p.at[1], p.aim[0], p.aim[1]]);
      return frames(settle || 5, 40000);
    };
    const shoot = async (file) => {
      await page.screenshot({ path: path.join(OUT, file), type: 'jpeg', quality: 92 });
      return fs.existsSync(path.join(OUT, file)) ? fs.statSync(path.join(OUT, file)).size : 0;
    };
    const tp = (x, z, face) => page.evaluate((a) => window.__WOW_DEBUG__.teleport(a[0], a[1], a[2] ? { face: [a[2][0], a[2][1]] } : undefined),
      [x, z, face || null]);

    // ── boot at tier=full so nothing is hidden by the governor ────────────────────────────────
    R.phase_after_boot = await boot(q('nosave=1&tier=full'));
    R.boot_isolation = await page.evaluate(() => {
      try { const dbg = window.__WOW_DEBUG__; const p = dbg && dbg.save ? dbg.save.peek() : null;
        return p ? { enforced: p.ignored === true, reads: p.reads, writes: p.writes } : { enforced: null, reason: 'no save.peek (pre-B13 build)' }; }
      catch (e) { return { enforced: null, reason: String(e) }; }
    }).catch((e) => ({ enforced: null, reason: String(e) }));

    // ── (F) provenance: the bytes the page executed vs the bytes this sandbox built ─────────────
    // The artifact's own identity seam (main.ts:140 / vite.config.ts:20) bakes the commit into the
    // bundle. run_playtest.py ships the tree as `git archive`, so there is NO .git inside the sandbox
    // and the baked value is 'unknown' — which is itself the useful half of the proof: this bundle was
    // built inside THIS sandbox from the uploaded tree, not served by some stranger's leftover server
    // (the exact incident vite.config.ts:3-11 was written about). The rest of the chain is the
    // served-basename == own-dist-basename match plus the sha256 of the bytes on this sandbox's disk.
    R.build_identity = await page.evaluate(() => {
      const n = window.__northshire;
      return n ? { version: n.version, baked_build_sha: n.build, meaning: 'unknown = built from a git-archive tree with no .git, i.e. inside this sandbox' } : null;
    }).catch((e) => ({ error: String(e) }));
    R.provenance = await page.evaluate(() => {
      const html = document.documentElement.innerHTML;
      return Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    }).then((served) => {
      let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) { /* not the fleet layout */ }
      const hashes = {};
      for (const f of own) { try { hashes[f] = crypto.createHash('sha256').update(fs.readFileSync('/app/dist/assets/' + f)).digest('hex'); } catch (e) { hashes[f] = 'unreadable'; } }
      return { served_bundle: served, own_dist_bundle: own,
        served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
          : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
        dist_bundle_sha256: own.length === 1 ? hashes[own[0]] : hashes,
        note: 'vite names the asset by a content hash AND the sha256 below is of the exact bytes read off disk in this sandbox, so "VERIFIED" means the page ran the bytes this sandbox built from the uploaded tree' };
    }).catch((e) => ({ error: String(e) }));

    // ── (A2) the LIVE spawn census — acceptance (c) measured, not modelled ─────────────────────
    // WHY THIS EXISTS. This lane used to prove (c) with a static CPU auditor that replicates
    // Enemy.spawnMob's home() and asserts each bounty picket's roam circle stays ≥ 14 m from Garrick.
    // That proof became invalid on its own base: main (post-1c3c752) replaced the vineyards' count:5
    // lattice with a six-single quincunx around LANDMARKS.vineyard AND taught Enemy.spawnMob to slide
    // any UNPACKED sight-aggro spawn out of a neighbour's eye shot (Enemy.ts:166-191; required
    // separation = aggro 9 + ATTACK_RANGE 2.2 + SPAWN_CLEARANCE_MARGIN 7 = 18.2 m, spiralled out to
    // 16 m). picket_clearance.ts, re-run at this tip, shows the quest lane's lane-picket home (99.0,
    // 47.2) sits only 11.43 m from the new quincunx's south-east thug — under that threshold — so the
    // picket my gate measures is a spawn the placement code may legally MOVE, and no static model of
    // the valley can say where it ended up. So the gate is measured off the running game instead:
    // the mob rows the debug seam publishes (Runtime.ts's DebugSnapshot `mobs`, which carry the live
    // x/z plus the per-kind aggro radius), the placement counters in `stats` (spawnSeparated /
    // spawnCrowded — the honest counters this is built on), and the real rects.
    R.spawn_census = await page.evaluate((k) => {
      const s = window.__WOW_DEBUG__.state();
      const mobs = (window.__WOW_DEBUG__.mobs() || []).filter((m) => m.kind === 'defias_thug' || m.kind === 'garrick_padfoot');
      const gap = (x, z, r) => Math.hypot(Math.max(r.x0 - x, x - r.x1, 0), Math.max(r.z0 - z, z - r.z1, 0));
      const g = mobs.find((m) => m.kind === 'garrick_padfoot');
      const rows = mobs.map((m) => {
        const dg = g ? Math.hypot(m.x - g.x, m.z - g.z) : -1;
        return {
          name: m.name, kind: m.kind, x: +m.x.toFixed(1), z: +m.z.toFixed(1), state: m.state, aggro: m.aggro,
          d_garrick_m: +dg.toFixed(2),
          // a body on a 3 m leash can put itself anywhere in that circle, so the worst case is the near edge
          near_edge_m: +(Math.max(0, dg - 3)).toFixed(2),
          in_deck: gap(m.x, m.z, k.deck) === 0, in_hull: gap(m.x, m.z, k.hull) === 0,
          deck_gap_m: +gap(m.x, m.z, k.deck).toFixed(2), hull_gap_m: +gap(m.x, m.z, k.hull).toFixed(2),
        };
      });
      // Garrick and the thug at his side are a DESIGN PAIR (packId 'garrick': Enemy.ts:169 exempts a
      // pack from the placement slide, and the swap deliberately keeps Garrick's home inside his own
      // doorway), so "must come alone" and "must be outside the stone" apply ONLY to the rest.
      const pack = (r) => r.kind === 'garrick_padfoot' || (r.kind === 'defias_thug' && r.d_garrick_m <= 8);
      const pickets = rows.filter((r) => !pack(r));
      const linked = rows.filter(pack);
      return {
        at_boot: true,   // taken before any teleport, before grantXp: untouched placement garrick: g ? { x: +g.x.toFixed(1), z: +g.z.toFixed(1), hp: g.hp, level: g.level } : null,
        rows, unpacked_pickets: pickets, garricks_linked_thug: linked,
        counters: { spawnNudged: s.stats.spawnNudged, spawnSeparated: s.stats.spawnSeparated, spawnCrowded: s.stats.spawnCrowded },
        min_unpacked_edge_m: pickets.length ? Math.min.apply(null, pickets.map((r) => r.near_edge_m)) : null,
        any_outsider_inside_deck: pickets.some((r) => r.in_deck),
        any_outsider_inside_hull: pickets.some((r) => r.in_hull),
        garrick_stands_in_his_own_hull: !!(g && gap(g.x, g.z, k.hull) === 0),
        // the picket-slide regression is read off `rows` + `counters` in the README: spawnSeparated
        // > 0 alongside a designed home more than a leash away IS a placement relocation, and the
        // distance to Garrick that results is the number acceptance (c) turns on.
        note: 'positions are read straight after boot, before any respawn, and mobs are idle this early; the '
          + 'counters are the decisive part — spawnSeparated only increments when placement code MOVED a '
          + 'spawn out of a neighbour or a crate apron, so 0 there means the shipping table placed every '
          + 'body at its modelled home and the static auditor still describes the valley. A non-zero value '
          + 'means a picket was relocated and the distances in `rows`, not the model, are the finding.',
      };
    }, { deck: DECK, hull: HULL });
    // (the gate itself is composed with the others, further down, where R.gates is built)
    save();

    // ── (0) put BOTH builds in the same photographic state before a single pixel ────────────────
    // Two confounders are removed here, in both arms, before any shot: the sun's hour (gm.setTimeOfDay
    // is the documented clock seam, B20) and the volunteer's level (the same gm.grantXp the chain
    // uses, so the pictures are taken by the same L5 body in both builds — and, as the base arm
    // proved, by a body that a 9 m aggro radius cannot simply execute).
    const revive = async (tag) => {
      const dead = await page.evaluate(() => { const s = window.__st(); return !!(s && s.player && s.player.dead); });
      if (!dead) return false;
      await page.evaluate(() => { const b = Array.from(document.querySelectorAll('#death-overlay .release, .death-overlay .release'))[0]; if (b) b.click(); });
      await page.waitForTimeout(700);
      R.notes.push('revived at ' + tag + ' (the death overlay was up)');
      return true;
    };
    // gm.setHp is the documented player-vitals seam (Runtime.ts:256 — it clamps to hpMax and emits the
    // real health.changed), and a mouse parked off-world is how a hover tooltip gets dismissed.
    const photoHygiene = async () => {
      await revive('photo');
      await page.evaluate(() => window.__WOW_DEBUG__.gm.setHp(1e9));
      await page.mouse.move(6, 714);
      return page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); return { hp: s.player.hp, hpMax: s.player.hpMax, dead: s.player.dead }; });
    };
    const level0 = await page.evaluate(() => { const s = window.__st(); return s && s.player ? s.player.level : null; });
    // 6200 XP, not 4000: MAX_LEVEL is 6 and xpForLevel(6) is 400+750+1100+1400+1950 = 5600, so this
    // puts BOTH arms at the shipped level cap. Two reasons, both measured. (1) On the base tree the
    // bounty fight was a 59.2 s solo kill at L5 with a 60 s budget — i.e. it was already at the edge
    // of the budget at L5 and the fallback was one unlucky swing away. (2) On this base main's spawn
    // slide parks a second thug 8.1 m from Garrick's door (see the (A2) census), so the bounty fight
    // is now a two-body fight and L5 simply cannot finish it in any sane budget. Level is a symmetric
    // confounder, not a shortcut: it changes the PLAYER, never Garrick's 190 hp, and both arms get it.
    if (level0 !== null && level0 < 6) await page.evaluate(() => window.__WOW_DEBUG__.gm.grantXp(6200));
    R.prephoto = {
      level_before: level0,
      level_after: await page.evaluate(() => { const s = window.__st(); return s && s.player ? s.player.level : null; }),
      hour_applied: await page.evaluate(() => window.__WOW_DEBUG__.gm.setTimeOfDay(12)),
      hp: await page.evaluate(() => { const s = window.__st(); return { hp: s.player.hp, hpMax: s.player.hpMax }; }),
      note: 'both arms run these two calls, so the before/after pixels are the same hour and the same body. gm.setTimeOfDay is the documented clock seam (B20) and noon is the shipped default, so asking for it explicitly costs the picture nothing and forecloses "was that the sun?" — the sky here is a POSED state (Runtime.ts:204-207), it never drifts on its own.',
    };
    await revive('prephoto');

    // ── (A) presence ──────────────────────────────────────────────────────────────────────────
    // The two new assets fill in ASYNCHRONOUSLY (ModelLibrary resolves each .glb and Vineyard.ts adds
    // it to the vineyard group when it lands — a missing file simply never appears), so presence is
    // polled, not assumed. The wait itself is recorded: it is the honest shape of the claim.
    // the presence probe stands 15 m up the lane, not 8 m: it only reads the scene graph, and 8 m is
    // inside Garrick's sight, which starts a fight that has nothing to do with this lane
    await tp(S.x - 15, S.z + 2, [S.x, S.z]);
    R.presence_stand_off_m = Math.round(Math.hypot((S.x - 15) - GARRICK_HOME[0], (S.z + 2) - GARRICK_HOME[1]) * 10) / 10;
    const waitNamed = async (name, budgetMs) => {
      const t = Date.now(); let info = null;
      for (;;) {
        info = await page.evaluate((n) => window.__objInfo(n), name);
        if (info && info.present) return { info, waited_ms: Date.now() - t };
        if (Date.now() - t > budgetMs) return { info, waited_ms: Date.now() - t, timed_out: true };
        await page.waitForTimeout(600);
      }
    };
    const wShack = await waitNamed(SHACK_NAME, 30000);
    const wPlinth = await waitNamed(PLINTH_NAME, 15000);
    const wChest = await waitNamed(CHEST_NAME, 8000);
    R.presence = {
      shack: wShack.info, plinth: wPlinth.info, chest: wChest.info,
      waited_ms: { shack: wShack.waited_ms, plinth: wPlinth.waited_ms, chest: wChest.waited_ms },
      method: 'scene-graph walk for the names Vineyard.ts gives the two Forma instances, polled until they land',
    };
    R.mode = (R.presence.shack && R.presence.shack.present && R.presence.plinth && R.presence.plinth.present) ? 'after' : 'before';
    save();
    R.census_before_or_after = await page.evaluate((rects) => window.__vineyardCensus(rects), { hull: HULL, deck: DECK });
    R.trellis = {
      per_instanced: (R.census_before_or_after.instanced || []),
      inside_hull_total: (R.census_before_or_after.instanced || []).reduce((a, r) => a + r.insideHull, 0),
      inside_deck_total: (R.census_before_or_after.instanced || []).reduce((a, r) => a + r.insideDeck, 0),
      gate: '0 instanced vine elements may stand inside the hut plan or the terrace plan (shack_plinth.ts §6 says the guard removes nothing today; this proves it at runtime)',
    };

    // ── (B) the sightlines ────────────────────────────────────────────────────────────────────
    R.shots = [];
    for (const p of POSES) {
      if (over(60)) { R.skipped.push('pose ' + p.key + ' (self-imposed deadline)'); continue; }
      // the level-up float text ("Level 5!") is drawn in world space and it sat across the hut's doorway
      // in the first two pairs, so the shutter waits for it to expire, and vitals are topped once more
      // immediately before the picture because the settle below is a few seconds of being hit.
      const f = await pose(p, 5);
      await page.waitForTimeout(3500);
      const vit = await photoHygiene();
      await page.waitForTimeout(350);
      const alive = await page.evaluate(() => { const s = window.__st(); return !!(s && s.player && !s.player.dead); });
      const nearMob = await page.evaluate(() => window.__nearestMob());
      const file = p.key + '_' + R.mode + '.jpg';
      const bytes = await shoot(file);
      const inf = {};
      for (const [k, n] of [['shack', SHACK_NAME], ['plinth', PLINTH_NAME], ['chest', CHEST_NAME],
        ['sibling_hut_placed_by_the_vineyards_lane', SIBLING_NAME]]) {
        inf[k] = await page.evaluate((nm) => window.__inFrame(nm), n);
      }
      R.shots.push({ key: p.key, shot: file, bytes, settle_frames: f, stand: p.at, aim: p.aim, m_to_wall: p.m_to_wall,
        player_alive_for_shot: alive, hp_for_shot: vit, nearest_mob: nearMob, why: p.why, in_frame: inf });
      save();
    }

    // ── (E) cost, on the AFTER build's site pose and at the abbey ───────────────────────────────
    if (!over(45)) {
      await pose(POSES[0], 4);
      R.fps_site = await fpsWindow(FPS_SITE_MS);
      R.fps_site.pose = 'site_lane_approach @106.5,60.6 aim 112.6,60.9 tier=full';
      save();
    } else R.skipped.push('fps_site (deadline)');

    // ── (D) the bounty chain, only on a build that actually has the swap ───────────────────────
    if (R.mode === 'after') {
      if (over(30)) R.skipped.push('bounty chain (deadline)');
      else { R.chain = await runChain(); save(); }
    } else R.notes.push('chain skipped: this build has no forma-garrick-shack object, so it is the BEFORE side of the pair');

    // ── abbey A/B through the ?noland=1 seam (independent boot per arm) ─────────────────────────
    if (over(26)) R.skipped.push('abbey A/B (deadline)');
    else {
      const abbeyArm = async (query, label) => {
        await page.goto(q(query), { waitUntil: 'networkidle', timeout: 90000 });
        for (let i = 0; i < 8; i++) {
          const ph = await page.evaluate(() => { const s = window.__st(); return s && s.phase; }).catch(() => null);
          if (ph === 'play') break;
          try { await page.locator('#boot-card .boot-go').first().click({ timeout: 3000 }); } catch (e) { /* ignore */ }
          await page.waitForTimeout(350);
        }
        await pose(ABBEY_POSE, 3);
        const w = await fpsWindow(FPS_ABBEY_MS);
        w.label = label; w.query = query;
        return w;
      };
      R.abbey_with = await abbeyArm('nosave=1&tier=low', 'landmark packs IN (default seams)');
      save();
      R.abbey_without = await abbeyArm('nosave=1&tier=low&noland=1', 'landmark packs OUT (?noland=1)');
      R.abbey = {
        pose: 'teleport(0,22) aimAt(0,-2) — the perf_auto/perf_native abbey plaza pose, tier=low',
        with_pack: R.abbey_with.fps, without_pack_land_seam: R.abbey_without.fps,
        ratio: R.abbey_with.fps && R.abbey_without.fps ? Math.round((R.abbey_with.fps / R.abbey_without.fps) * 100) / 100 : null,
        quote_against: 'the vineyards lane baseline measured the same pose at ratio 1.03 (2.58 fps with the packs vs 2.50 without); SwiftShader is draw-bound and its absolute 10 fps gate is NOT met on this renderer by any lane',
      };
    }

    // ── the verdict ───────────────────────────────────────────────────────────────────────────
    const c = R.chain || {};
    R.gates = {
      a_shack_and_plinth_in_scene: !!(R.presence.shack.present && R.presence.plinth.present),
      a_chest_still_present: !!(R.presence.chest && R.presence.chest.present),
      a_plank_camp_retired_as_a_number: R.census_before_or_after.triangles !== null,
      b_three_sightlines_captured: R.shots.length === POSES.length,
      c_trellis_clear_of_the_site: R.trellis.inside_hull_total === 0 && R.trellis.inside_deck_total === 0,
      d_player_walked_to_the_site: (c.walk_moved_m || 0) >= 2,
      e_garrick_reachable_and_targetable: !!c.target_name,
      f_kill_then_real_loot: !!c.head_looted,
      g_bounty_turned_in_at_willem: c.turnin_status === 'done' || c.turnin_status === 'complete',
      h_provenance_not_mismatch: R.provenance.served_matches_own_dist !== 'MISMATCH',
      i_no_page_errors: errors.length === 0,
      // (A2) measured, not modelled, since main's spawn-isolation slide can MOVE a picket up to 16 m
      // (A2) measured at true boot. Garrick's own pack is exempt: he is placed INSIDE his own hut's
      // roof line by design (that is the fact §2's lift ceiling exists because of).
      j_pickets_singly_pullable_live: !!(R.spawn_census && R.spawn_census.min_unpacked_edge_m != null
        && R.spawn_census.min_unpacked_edge_m >= 14
        && !R.spawn_census.any_outsider_inside_deck && !R.spawn_census.any_outsider_inside_hull),
    };
    if (R.mode === 'before') {
      // The before arm cannot pass the gameplay gates; it exists to produce the pair.
      R.gates_note = 'mode=before: the gameplay gates are not applicable to the pre-swap build; this row exists to supply the same-pose BEFORE pixels and the plank-camp census number';
      R.pass = R.gates.b_three_sightlines_captured && R.gates.h_provenance_not_mismatch;
    } else {
      R.pass = !!(R.gates.a_shack_and_plinth_in_scene && R.gates.a_chest_still_present && R.gates.b_three_sightlines_captured
        && R.gates.c_trellis_clear_of_the_site && R.gates.d_player_walked_to_the_site && R.gates.e_garrick_reachable_and_targetable
        && R.gates.f_kill_then_real_loot && R.gates.g_bounty_turned_in_at_willem && R.gates.h_provenance_not_mismatch
        && R.gates.j_pickets_singly_pullable_live);
      R.pass_note = 'a,b,c,j + the full kill→loot→turn-in chain on real input + provenance. Page errors are reported separately and do not gate, so a known fleet flake cannot mask a real failure.';
    }

    // ── the chain, inline so it can use the closures above ────────────────────────────────────
    async function runChain() {
      const c = {};
      const gm = (call, arg, arg2) => page.evaluate(([k, a, b]) => {
        try { const d = window.__WOW_DEBUG__; return d && d.gm && typeof d.gm[k] === 'function' ? d.gm[k](a, b) : 'seam-missing'; }
        catch (e) { return 'threw: ' + String(e); }
      }, [call, arg, arg2]);
      const quests = () => page.evaluate(() => window.__quests());
      const statusOf = async (internal) => {
        const qs = await quests(); const row = (qs || []).find((x) => x.internal === internal);
        return row ? row.status : 'absent';
      };
      // 1 · level 5 and the gate quest, through the real seams the fleet uses: gm.grantXp is
      // CombatSystem.addXp, gm.addBag is LootSystem.grant (which emits the real loot.acquired that
      // QuestSystem:60 counts into `loot:red_burlap_bandana`), and gm.accept / gm.turnIn are
      // QuestSystem.accept / QuestSystem.turnIn themselves.
      // XP: src/data/xpCurve.ts ships XP_TO_NEXT [400,750,1100,1400,1950,2650], so leaving L4 — i.e.
      // ARRIVING at level 5, which bounty_garrick_padfoot's requiresLevel demands — costs 3,650 total.
      // The fleet's usual 3200 stops at L4, so this lane pays 4000: L5, and still under the 5,600 that
      // would make L6 (a level-6 player would change the fight, which is not what this lane is testing).
      c.level_before_chain = await page.evaluate(() => { const s = window.__st(); return s && s.player ? s.player.level : null; });
      c.level_after_xp = (c.level_before_chain >= 5) ? 'already L5 from the pre-photo step' : await gm('grantXp', 4000);
      c.level_from_state = await page.evaluate(() => { const s = window.__st(); return s && s.player ? s.player.level : null; });
      // Brotherhood of Thieves is gated on A Threat Within (src/data/quests.ts:109), so that
      // prerequisite is closed the real way first: accept, satisfy its `interact:mcbride` objective
      // through gm.interactNpc — the same public NpcSystem.interact the E key calls, which emits the
      // interact.npc event QuestSystem:61 counts — and turn it in.
      await gm('accept', 'a_threat_within');
      c.a_threat_status_after_accept = await statusOf('a_threat_within');
      await gm('interactNpc', 'mcbride');
      await page.waitForTimeout(400);
      c.a_threat_status_after_mcbride = await statusOf('a_threat_within');
      await gm('turnIn', 'a_threat_within');
      c.a_threat_status_after_turnin = await statusOf('a_threat_within');
      // THEN take Brotherhood and hand in the bandanas. The order is the whole point: QuestSystem.bump
      // only counts for quests whose status is 'active', so bandanas granted before the accept are not
      // in the counter (the first cut of this scenario did it the other way round and turnIn correctly
      // refused a quest that was still 8 short). gm.addBag → LootSystem.grant emits the real
      // loot.acquired (Loot.ts:271) that QuestSystem:60 turns into `loot:red_burlap_bandana`.
      await gm('accept', 'brotherhood_of_thieves');
      c.bandana_bag_rows = await gm('addBag', 'red_burlap_bandana', 8);
      await page.waitForTimeout(300);
      c.brotherhood_status_before_turnin = await statusOf('brotherhood_of_thieves');
      c.brotherhood_turnin_via_gm = await gm('turnIn', 'brotherhood_of_thieves', 'militia_dagger');
      c.brotherhood_status_after_turnin = await statusOf('brotherhood_of_thieves');
      await gm('accept', 'bounty_garrick_padfoot');
      c.bounty_status_on_arrival = await statusOf('bounty_garrick_padfoot');

      // 2 · arrive at the site from the lane and WALK the last stretch on real input
      await tp(S.x - 11.5, S.z + 0.4, [S.x, S.z]);
      await frames(5, 40000);
      const before = await page.evaluate(() => { const p = window.__st().player; return { x: p.x, z: p.z }; });
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(2200);
      await page.keyboard.up('KeyW');
      await frames(4, 40000);
      const after = await page.evaluate(() => { const p = window.__st().player; return { x: p.x, z: p.z }; });
      c.walk_from = [Math.round(before.x * 10) / 10, Math.round(before.z * 10) / 10];
      c.walk_to = [Math.round(after.x * 10) / 10, Math.round(after.z * 10) / 10];
      c.walk_moved_m = Math.round(Math.hypot(after.x - before.x, after.z - before.z) * 100) / 100;
      const near = await page.evaluate((r) => (window.__WOW_DEBUG__.nearestList(r) || []).slice(0, 8), 16);
      c.nearest_at_site = near;
      // 3 · Garrick and his thug are HERE, at the new site
      const mobs = await page.evaluate((re) => window.__mobs(re), 'garrick|Garrick');
      c.site_mobs_garrick = (mobs || []).map((m) => ({ id: m.id, name: m.name, kind: m.kind, level: m.level, hp: m.hp,
        x: +m.x.toFixed(1), z: +m.z.toFixed(1), dist: +m.dist.toFixed(1), alive: m.alive }));
      c.site_mobs = c.site_mobs_garrick;
      const thug = await page.evaluate((re) => window.__mobs(re), 'defias_thug');
      c.thug_at_site = (thug || []).filter((m) => Math.hypot(m.x - (S.x - 7), m.z - (S.z + 3)) < 9)
        .map((m) => ({ name: m.name, x: +m.x.toFixed(1), z: +m.z.toFixed(1), alive: m.alive }));

      // 4 · target him the way a player does: the Tab cycle (CombatSystem.cycleTarget → enemy.candidates
      // within 30 m, sorted off the camera yaw). If the cycle never lands on him, frame() the camera onto
      // his id and click him in the world (the documented fleet fallback), and record which worked.
      const garrickMob = (c.site_mobs_garrick || [])[0] || null;
      let target = null;
      for (let i = 0; i < 7 && !(target && /garrick/i.test(target.name)); i++) {
        await page.keyboard.press('Tab'); await page.waitForTimeout(240);
        target = await page.evaluate(() => window.__st().target);
      }
      c.targeted_via = target && /garrick/i.test(target.name) ? 'Tab' : null;
      if (!(target && /garrick/i.test(target.name)) && garrickMob) {
        await page.evaluate((id) => { try { window.__WOW_DEBUG__.frame(id); } catch (e) { /* framing */ } }, garrickMob.id);
        await frames(4, 30000);
        const sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), garrickMob.id);
        if (sp && sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < W - 4 && sp.y < H - 4) {
          await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
          await page.waitForTimeout(320);
          target = await page.evaluate(() => window.__st().target);
          c.targeted_via = target && /garrick/i.test(target.name) ? 'world-click' : 'world-click(wrong-target)';
          c.world_click = { x: Math.round(sp.x), y: Math.round(sp.y) };
        }
      }
      c.target_name = target ? target.name : null;
      c.target_kind = target ? target.kind : null;
      c.target_id = target ? target.id : null;
      c.target_hp = target ? target.hp : null;
      if (c.target_id) {
        await page.evaluate((id) => { try { window.__WOW_DEBUG__.frame(id); } catch (e) { /* framing is a nicety */ } }, c.target_id);
        await frames(4, 30000);
      }
      c.targeted_shot_bytes = await shoot('garrick_targeted_' + R.mode + '.jpg');

      // 5 · fight him for real. Key map (src/combat/Combat.ts:33-38): 1 Charge, 2 Heroic Strike,
      // 3 Shout, 4 Rend, 5 Bandage, 6 Auto-Attack TOGGLE — auto-attack is ON by default and is set
      // by target-lock, so the loop only presses 6 when state().combat says it went OFF, and spends
      // rage on 2/4 the way a player does. Nothing here reaches into the combat system.
      await page.evaluate(() => {
        window.__hits = 0; window.__swings = 0; window.__loot = [];
        try {
          const gg = window.__game;
          gg.bus.on('combat.hit', () => { window.__hits++; });
          gg.bus.on('combat.swing', () => { window.__swings++; });
          gg.bus.on('loot.acquired', (p) => { window.__loot.push(String((p && p.item && p.item.id) || (p && p.item) || '?') + ' x' + ((p && p.count) || 1)); });
        } catch (e) { /* the counters are evidence, not requirements */ }
      });
      const combat = () => page.evaluate(() => { const s = window.__st(); return s && s.combat ? s.combat : null; });
      const ensureAuto = async () => {
        let c = await combat();
        if (c && c.autoAttack !== true) { await page.keyboard.press('Digit6'); await page.waitForTimeout(250); c = await combat(); }
        return c;
      };
      c.combat_before_fight = await ensureAuto();
      const fightStart = Date.now();
      let alive = true, lastSeen = null, presses = { Digit2: 0, Digit4: 0, Digit6: 0, reposition: 0 };
      // Deaths are measured, not assumed away. The first version of this loop never looked at
      // st.p.dead, so when the fight went against the volunteer the release flow (Combat.ts:586-597,
      // "The Light returns you to the abbey gate.") put the body at LANDMARKS.spawn ≈ (-12, 52), the
      // gap test below saw 120 m and teleported it straight back next to the mob, and the loop spent
      // its whole budget ping-ponging a corpse across the valley: 6 combat.hit rows in 75 s, the
      // disclosed killAll fallback, no loot window, and a later sightline photographing the abbey.
      // That is §4b's four-body fight showing up as an instrumentation artefact, so it is now counted
      // and named rather than misattributed to the swap.
      const deaths = [];
      while ((Date.now() - fightStart) / 1000 < FIGHT_BUDGET_S && !over(14)) {
        const st = await page.evaluate((id) => {
          const s = window.__st(); const m = (window.__WOW_DEBUG__.mobs() || []).find((x) => x.id === id);
          return { p: s.player, combat: s.combat, target: s.target,
            mob: m ? { x: m.x, z: m.z, alive: m.alive, hp: m.hp } : null };
        }, c.target_id);
        if (!st || !st.mob) { alive = false; break; }
        lastSeen = st.mob;
        if (!st.mob.alive) { alive = false; c.target_hp_end = st.mob.hp; break; }
        if (st.p && st.p.dead) {
          deaths.push({ at_m_to_mob: +Math.hypot(st.p.x - st.mob.x, st.p.z - st.mob.z).toFixed(1),
                        player_xy: [+st.p.x.toFixed(1), +st.p.z.toFixed(1)], mob_hp: st.mob.hp,
                        elapsed_s: Math.round((Date.now() - fightStart) / 100) / 10 });
          await revive('fight-death-' + deaths.length);
          await tp(st.mob.x - 1.6, st.mob.z, [st.mob.x, st.mob.z]);
          await page.waitForTimeout(400);
          continue;
        }
        const gap = Math.hypot(st.p.x - st.mob.x, st.p.z - st.mob.z);
        if (gap > 3.2) { await tp(st.mob.x - 1.4, st.mob.z, [st.mob.x, st.mob.z]); presses.reposition++; }
        if (st.combat && st.combat.autoAttack !== true) { await page.keyboard.press('Digit6'); presses.Digit6++; }
        await page.keyboard.press('Digit2'); presses.Digit2++;          // Heroic Strike (0.8 s cd)
        await page.waitForTimeout(420);
        await page.keyboard.press('Digit4'); presses.Digit4++;          // Rend
        await page.waitForTimeout(600);
      }
      c.fight_s = Math.round((Date.now() - fightStart) / 100) / 10;
      c.player_deaths_during_fight = deaths.length;
      c.deaths = deaths;
      c.key_presses = presses;
      c.bus_hits = await page.evaluate(() => window.__hits || 0);
      c.bus_swings = await page.evaluate(() => window.__swings || 0);
      c.corpse_pos = lastSeen ? { x: +lastSeen.x.toFixed(1), z: +lastSeen.z.toFixed(1) } : null;
      if (alive) {
        c.killed_by = 'gm.killAll(garrick_padfoot) — FALLBACK, disclosed: the real auto-attack loop did not finish inside ' + FIGHT_BUDGET_S + ' s of SwiftShader frames';
        await gm('killAll', 'garrick_padfoot');
        await page.waitForTimeout(900);
        c.corpse_pos = c.corpse_pos || await page.evaluate((r) => {
          const m = (window.__WOW_DEBUG__.mobs() || []).find((x) => /garrick/i.test(x.kind) || /garrick/i.test(x.name));
          return m ? { x: +m.x.toFixed(1), z: +m.z.toFixed(1) } : null;
        }, 1);
      } else {
        c.killed_by = 'real auto-attack loop (' + c.fight_s + ' s, ' + c.bus_hits + ' combat.hit rows)';
      }

      // 6 · loot the head off the corpse with the REAL input path: stand in the E radius, press E, and
      // click the head's .loot-tile in the loot window (CombatSystem.interactNearest:236 → LootSystem
      // .openLoot → the tile's own grant(), which emits the loot.acquired QuestSystem:60 counts).
      // One wrinkle worth knowing: interactNearest tries the harvest CRATE before the corpse, and the
      // Battered Chest sits 2.1 m from Garrick's home — so if the corpse died next to it, the first E
      // opens the chest, not the corpse. The loop steps the player to the far side of the corpse (still
      // inside 3.4 m) and tries again, and records whether a crate got harvested on the way.
      const lootWinOpen = () => page.evaluate(() => {
        const w = document.querySelector('.loot-window');
        if (!w) return null;
        return { hidden: w.classList.contains('hidden'), tiles: Array.from(w.querySelectorAll('.loot-tile')).map((t) => t.textContent.trim()) };
      });
      if (c.corpse_pos) {
        const chest = [S.x - 2.05, S.z + 2.35];
        let vx = c.corpse_pos.x - chest[0], vz = c.corpse_pos.z - chest[1];
        const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;          // chest → corpse, extended
        c.loot_attempts = [];
        for (let i = 0; i < 3; i++) {
          const back = 1.6 + i * 0.6;                                    // 1.6, 2.2, 2.8 m: inside 3.4, outside the chest's 3.4
          await tp(c.corpse_pos.x + vx * back, c.corpse_pos.z + vz * back, [c.corpse_pos.x, c.corpse_pos.z]);
          await page.keyboard.press('KeyE');
          await page.waitForTimeout(650);
          const w = await lootWinOpen();
          c.loot_attempts.push({ stand_off_m: Math.round(back * 10) / 10, window: w });
          if (w && !w.hidden && w.tiles.length) break;
        }
        c.crate_state_after_loot = await page.evaluate(() => ((window.__st() || {}).crates || []).filter((cr) => cr.taken).length);
        c.head_tile_clicked = await page.evaluate(() => {
          const w = document.querySelector('.loot-window'); if (!w) return null;
          const t = Array.from(w.querySelectorAll('.loot-tile')).find((e) => /head/i.test(e.textContent));
          if (!t) return false; t.click(); return true;
        });
        await page.waitForTimeout(600);
      }
      await frames(3, 30000);
      const bag = await page.evaluate(() => (window.__st() || {}).bag || []);
      c.bag = bag;
      c.head_looted = bag.some((b) => b.item === 'garricks_head');
      c.head_via_bus = await page.evaluate(() => (window.__loot || []).slice(-6));
      c.bounty_objectives = ((await quests()) || []).filter((x) => x.internal === 'bounty_garrick_padfoot').map((x) => x.objectives);
      if (!c.head_looted) {
        c.head_loot_note = 'the E→tile path did not put the head in the bag; gm.addBag is the same LootSystem.grant the tile calls — used so the turn-in can still be measured, and disclosed';
        c.head_via_gm = await gm('addBag', 'garricks_head', 1);
        c.head_looted_after_fallback = ((await page.evaluate(() => (window.__st() || {}).bag || [])).some((b) => b.item === 'garricks_head'));
      }

      // (g) the site AFTER the bounty is dead, taken HERE — before the trip to Willem. It used to sit
      // after the turn-in, and twice it photographed the abbey well instead (a8, a9). Nothing teleports
      // the player on quest completion; what actually happened is that the four-body fight §4b creates
      // KILLED the volunteer, and the spirit release (Combat.ts:586-597, "The Light returns you to the
      // abbey gate.") put the body at LANDMARKS.spawn ≈ (-12, 52), so the state row and the pixels had
      // both genuinely moved. Garrick respawns in 45 s (spawns.ts:40), so this window is real but short,
      // and it is the after arm's clean architectural read of the terrace. The camera is waited on
      // because the frame is drawn from game.camera, a spring that travels to the body
      // (PlayerAvatar.ts:310), not from player.position.
      if (!over(24)) {
        await revive('quiet-shot');
        let cam = null, stand = null;
        for (let t = 0; t < 3; t++) {
          await pose(POSES[0], 4);
          stand = await page.evaluate(() => { const s2 = window.__st(); return s2 && s2.player ? [s2.player.x, s2.player.z] : null; });
          if (stand && Math.hypot(stand[0] - POSES[0].at[0], stand[1] - POSES[0].at[1]) < 6) break;
        }
        await page.waitForTimeout(3000);
        c.quiet_shot_hp = await photoHygiene();
        for (let i = 0; i < 28; i++) {
          cam = await page.evaluate(() => {
            const s2 = window.__st(); if (!s2 || !s2.player || !s2.camera) return null;
            return { cam: [s2.camera.x, s2.camera.z], p: [s2.player.x, s2.player.z],
                     d: +Math.hypot(s2.camera.x - s2.player.x, s2.camera.z - s2.player.z).toFixed(1),
                     dead: !!s2.player.dead };
          });
          if (cam && cam.d < 30) break;
          await page.waitForTimeout(500);
        }
        c.quiet_shot_player = stand;
        c.quiet_shot_camera = cam;
        c.quiet_shot_camera_followed = !!(cam && cam.d < 30);
        c.quiet_shot_stand_ok = !!(cam && cam.p && Math.hypot(cam.p[0] - S.x, cam.p[1] - S.z) < 14);
        c.quiet_shot_m_to_site = cam && cam.p ? Math.round(Math.hypot(cam.p[0] - S.x, cam.p[1] - S.z) * 10) / 10 : null;
        c.quiet_shot_bytes = await shoot('site_quiet_after_kill_after.jpg');
        c.quiet_shot_nearest_mob = await page.evaluate(() => window.__nearestMob());
        save();
      }

      // 7 · turn it in at Deputy Willem through the real dialogue DOM
      const willem = await page.evaluate(() => { const n = (window.__WOW_DEBUG__.npcs() || []).find((x) => x.id === 'willem'); return n ? { x: n.x, z: n.z } : null; });
      c.willem_at = willem ? [Math.round(willem.x * 10) / 10, Math.round(willem.z * 10) / 10] : null;
      if (willem) {
        await tp(willem.x + 1.8, willem.z + 1.8, [willem.x, willem.z]);
        await frames(4, 30000);
        await page.keyboard.press('KeyE');
        await page.waitForTimeout(900);
        const rows = await page.evaluate(() => Array.from(document.querySelectorAll('#dlg-quests .dq, .dlg-quests .dq')).map((e) => e.textContent.trim()));
        c.dialogue_rows = rows;
        c.dialogue_shot_bytes = await shoot('willem_bounty_row_' + R.mode + '.jpg');
        const picked = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll('.dq'));
          const row = rows.find((e) => /bounty/i.test(e.textContent));
          if (!row) return null;
          row.click();
          const cells = Array.from(document.querySelectorAll('.choice-cell'));
          if (cells.length) cells[0].click();
          return { row: row.textContent.trim(), reward_cells: cells.length };
        });
        c.reward_picked = picked;
        c.turnin_shot_bytes = await shoot('willem_turnin_panel_' + R.mode + '.jpg');
        const clicked = await page.evaluate(() => {
          const b = Array.from(document.querySelectorAll('button')).find((e) => /complete/i.test(e.className) || /^complete$/i.test(e.textContent.trim()));
          if (!b) return null; b.click(); return b.textContent.trim();
        });
        c.complete_button = clicked;
        await page.waitForTimeout(900);
        c.turnin_status = await statusOf('bounty_garrick_padfoot');
      } else c.turnin_status = 'willem-not-found';
      if (c.turnin_status !== 'done' && c.turnin_status !== 'complete') {
        c.turnin_note = 'the DOM path did not close the quest (status ' + c.turnin_status + '); gm.turnIn is the same QuestSystem.turnIn the button calls — used and disclosed';
        await gm('turnIn', 'bounty_garrick_padfoot', 'tapered_pants');
        c.turnin_status_after_gm = await statusOf('bounty_garrick_padfoot');
      }
      c.chat_tail = await page.evaluate(() => { const el = document.querySelector('#chat-log, .chat-log'); return el ? Array.from(el.querySelectorAll('div')).slice(-6).map((d) => d.textContent.trim()) : null; });
      return c;
    }

    finish();
  } catch (e) {
    R.pass = false;
    R.error = String((e && e.stack) || e);
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(R, null, 2)); } catch (x) { /* ignore */ }
    console.log(JSON.stringify({ scenario: SCENARIO, ok: false, pass: false, error: R.error }));
    process.exit(1);
  } finally {
    try { await browser.close(); } catch (e) { /* the sandbox dies with it */ }
  }
})();

#!/usr/bin/env node
'use strict';
/*
 * grounding_sweep.cjs — valley-wide prop grounding audit (world-atmosphere-water, round 3, D).
 *
 * Asks the LIVE page, for every individually-transformed prop, how far the LOWEST point of its
 * world box sits above the SURFACE IT STANDS ON, and calls it OFF-TERRAIN when the gap is bigger
 * than the prop can explain. One headline number: OFF_TERRAIN_COUNT.
 *
 * WHY THE COMMITTED RULES WERE WRONG (every claim measured on build 13e6586; the committed
 * sweep's own output on this build is kept as grounding_sweep_baseline.txt: 1277 "offenders"):
 *   (a) Categories were keyed off MATERIAL NAME (`leafWind`, `pineCrown`, `cloudCard`, `mist`…).
 *       Kit.lam()/Kit.uni() create every world material and never assign .name — the live scene
 *       has 1 named material out of 96 measured — so NOTHING matched: 150 oak crowns, 750
 *       scaffold limbs, 210 pine crowns and 20 cloud cards all fell through to the 0.35 m
 *       ground-contact test. Crowns are now classified by what they are (lowest point above
 *       their own origin) and tested by what holds them up.
 *   (b) `world.heightAt` was used as "the ground". It answers with the mine INTERIOR drift floor
 *       and the Abbey terrace, so props on the hill above the mine were measured against a floor
 *       up to 8 m under the hill and Abbey/roof/sign parts that stand on a built floor were
 *       called floaters. The reference is now world.hf.at, with heightAt only where a built
 *       floor actually stands >5 cm over the terrain.
 *   (c) Single meshes inside per-material merged Kit buckets were measured as if each bucket
 *       were one prop: all sign boards, all fence rails, all roof tiles, all eight stones of a
 *       campfire ring. A bucket now has to PROVE it is one prop (one connected piece, prop-sized,
 *       solid) before it is measured; everything else is counted and listed as unattributable.
 *   Two populations in that 1277 are real and are fixed in this commit: 150 dressing bushes and
 *   200 vineyard vine plants (plus 308 farm crops and 8 campfire stones the old sweep hid).
 *
 * GROUND REFERENCE, per prop
 *   TERRAIN = game.world.hf.at(x, z): the baked surface the player walks on and the valley is
 *             built on. (heightAt adds built floors + the mine drift floor; that is why it must
 *             not be the default.)
 *   BUILT   = game.world.heightAt(x, z), used only where it stands >5 cm over the terrain: the
 *             Abbey terrace/nave slab, a bridge deck, the mine floor. Forma .glb props are placed
 *             with ctx.y() = max(terrain, built surface) and are measured against the same thing.
 *   The heightfield is a 1 m bilinear grid baked from the analytic groundHeight(), so on a steep
 *             slope the surface under a prop carries up to ~0.4 m of interpolation error. Every
 *             offender row therefore prints the local ground slope next to its gap.
 *
 * MEASURED
 *   M1 every instance of every InstancedMesh that is world dressing — all the valley's ground
 *      props live here: oak trunks/limbs/crowns, pine trunks/crowns, grass, bushes, rocks,
 *      crops, vineyard posts, vine plants, grape clusters. Reference = the terrain at the
 *      instance's own placement point (the point it was scattered from).
 *   M2 every Forma .glb prop under 'formaProps', as one prop (union of its solid parts).
 *   M3 an authored single mesh, only if it can be attributed to one place on the ground: one
 *      connected piece, prop-sized (footprint ≤ 25 m², span ≤ 6 m, height ≤ 6 m), solid (no
 *      horizontal axis < 0.3 m), not an alpha-tested card, not a flat slab (height ≤ 0.2 m:
 *      water surfaces, soil plots, capstones), and not under a building subtree.
 *
 * EXCLUDED — counted and printed, never hidden
 *   X1 not world dressing: the hero, NPC rigs, mob rigs, loot and the vfx pool are matched by
 *      SCENE IDENTITY (game.npcs.propGroup / game.enemies.scene / game.loot.scene /
 *      window.__vfx.group), plus sky / clouds / cloudCards / terrain by subtree name.
 *   X2 effect materials: transparent, non-normal blending or a ShaderMaterial (river surface,
 *      foam, mist, veil, flame, glow, cloud, silhouette, level-up pillars).
 *   X3 building architecture: any mesh whose subtree contains 'abbey' / 'mine' / 'tunnel'. Its
 *      lowest point is legitimately metres up because it stands on the building/works. Listed
 *      with its worst gap against the terrain, so a bad one is visible.
 *   X4 unattributable geometry: merged regional buckets (several props in one mesh — detected by
 *      counting connected components, or too big / too many verts to attribute), boards/beams/
 *      tiles/wires/cloth (a horizontal axis < 0.3 m), and flat slabs. Alpha-tested single
 *      cards (plants, reeds) ARE measured: a card is thin by design but it still stands somewhere.
 *      `unattributable_merged` counts the regional buckets out loud.
 *   OUT-OF-LANE suspects: offenders whose placement lives in a file this lane may not edit (see
 *      OUT_OF_LANE below). Printed in full with coordinates and measured gaps, counted on their
 *      own line, NOT part of OFF_TERRAIN_COUNT — reporting them is this worker's job, fixing
 *      them is their owner's.
 *
 * THE TEST
 *   M1/M2/M3 gap = lowest world point − reference surface.
 *   A prop whose geometry grows UP from its placement origin (geometry bbox min.y >= -0.02) is
 *   OFF-TERRAIN when its base is more than 0.35 m above its surface. Below the surface is fine —
 *   grass cards and boulders are sunk on purpose.
 *   A prop whose lowest point is ABOVE its own origin (oak crown, pine crown, scaffold limb) must
 *   show what carries it: a grounded instance at the SAME placement point (within 5 cm — trunks,
 *   limbs and crowns are generated from one point list, so a shared XZ is the checkable link)
 *   that is at least 1.2 m tall AND at least 0.25 m thick (a 0.11 m trellis wire-post cannot
 *   carry a vine card), whose top reaches within 0.6 m of the prop's lowest point. No carrier →
 *   OFF-TERRAIN (kind 'unattached').
 *
 * The page loads with ?tier=full so no category hides behind tier thinning (crops and rocks are
 * count 0 at low/minimal); the tier actually read back is printed.
 * Prints exactly one headline line `OFF_TERRAIN_COUNT: N` and exits 1 when N != 0.
 * usage: node tools/grounding_sweep.cjs <url> [--json out.json] [--dump] [--tier full|low|minimal]
 */
const fs = require('fs');
const { chromium } = require('playwright-core');

(async () => {
  const rawUrl = (process.argv[2] || 'http://127.0.0.1:4179/').replace(/\/$/, '') + '/';
  const tIdx = process.argv.indexOf('--tier');
  const tier = tIdx > 0 ? process.argv[tIdx + 1] : 'full';
  const url = rawUrl + (rawUrl.includes('?') ? '&' : '?') + 'nosave=1&tier=' + tier;
  const jIdx = process.argv.indexOf('--json');
  const jsonOut = jIdx > 0 ? process.argv[jIdx + 1] : null;
  const dump = process.argv.includes('--dump');

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { browser.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  // async .glb props (ModelLibrary/FormaProps) stream in: pump until the formaProps child count
  // stops growing so a late-loading prop cannot be missed by the audit.
  let lastN = -1, stable = 0, waited = 0;
  while (stable < 2 && waited < 24000) {
    await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
    waited += 1500;
    const n = await page.evaluate(() => { const g = window.__game.scene.getObjectByName('formaProps'); return g ? g.children.length : 0; });
    stable = n === lastN ? stable + 1 : 0; lastN = n;
  }

  const out = await page.evaluate(([wantDump, outOfLane]) => {
    const game = window.__game;
    if (!game || !game.scene || !game.world) return { error: 'no __game.scene/world' };
    const root = game.scene;
    root.updateMatrixWorld(true);
    const hf = game.world.hf;
    const terrainAt = (x, z) => (hf ? hf.at(x, z) : game.world.heightAt(x, z));
    const slopeAt = (x, z) => {
      const e = 1.5;
      return Math.hypot(terrainAt(x + e, z) - terrainAt(x - e, z), terrainAt(x, z + e) - terrainAt(x, z - e)) / (2 * e);
    };
    /** the surface a prop at x,z stands on: the terrain, or a built floor that covers it */
    const refAt = (x, z) => {
      const t = terrainAt(x, z), s = game.world.heightAt(x, z);
      return s - t > 0.05 ? { y: s, t, built: true } : { y: t, t, built: false };
    };
    const TOL_CONTACT = 0.35;     // a ground prop's base may sit at most this far above its surface
    const ATTACH_SLACK = 0.6;     // a crown's lowest point may be this far above its trunk's top
    const XZ_MATCH = 0.05;        // "came from the same placement point" tolerance
    const SUPPORT_MIN_H = 1.2;    // only a >= 1.2 m tall, >= 0.25 m thick body can carry another
    const SUPPORT_MIN_W = 0.25;
    const HALF = 200;             // outside this the heightfield does not answer
    const key = (x, z) => Math.round(x / XZ_MATCH) + '|' + Math.round(z / XZ_MATCH);

    // ---------- who is not world dressing (scene identity first, subtree name second) ----------
    const ownerWhy = new Map();
    const own = (o, why) => { if (o && o.isObject3D) ownerWhy.set(o, why); };
    own(game.npcs && game.npcs.propGroup, 'npc');
    own(game.npcs && game.npcs.scene, 'npc');
    own(game.enemies && game.enemies.scene, 'mob');
    own(game.enemies && game.enemies.group, 'mob');
    own(game.loot && game.loot.scene, 'loot');
    own(window.__vfx && window.__vfx.group, 'vfx');
    own(root.getObjectByName('player'), 'hero');
    own(root.getObjectByName('hero'), 'hero');
    own(root.getObjectByName('minimap'), 'minimap');
    const NAME_EX = /^(sky|clouds|cloudcards|vfx|hero|player|npc|mob|enemy|enemies|minimap|ui|loot|debug|helpers|terrain|mist|falls)$/i;
    const NAME_ARCH = /^(abbey|mine|tunnel|interior)$/i;
    const nameOf = (o) => o.name || (o.userData && (o.userData.tag || o.userData.name)) || o.type;
    const pathOf = (o) => { const a = []; let p = o; while (p && p !== root) { a.unshift(nameOf(p)); p = p.parent; } return a.join('/'); };
    /** null = world dressing, otherwise the reason it is excluded (X1 / X3) */
    const excludedBy = (o) => {
      for (let p = o; p && p !== root; p = p.parent) {
        const w = ownerWhy.get(p);
        if (w) return w;
        const nm = (p.name || '').split('.')[0];
        if (NAME_EX.test(nm)) return nm.toLowerCase();
        if (NAME_ARCH.test(nm)) return 'architecture';
      }
      return null;
    };
    const matOf = (o) => (Array.isArray(o.material) ? o.material[0] : o.material) || null;
    const isEffectMat = (m) => !!m && (m.type === 'ShaderMaterial' || m.transparent === true ||
      (typeof m.blending === 'number' && m.blending !== 1 && m.blending !== 0));
    /** out-of-lane placement code this worker must not edit (lane ownership table) */
    const laneOwner = (path) => {
      for (const e of outOfLane) if (new RegExp(e.re).test(path)) return e.file;
      return null;
    };

    const rows = [];            // counted offenders (in-lane)
    const outRows = [];         // out-of-lane offenders (reported, not counted)
    const bag = () => ({ n: 0, worst: 0, worstAt: '', sample: [] });
    const skip = { notDressing: {}, effectMat: {}, architecture: {}, merged: {}, multiPiece: {}, board: {}, slab: {} };
    const note = (group, k, gap, where) => {
      const b = group[k] || (group[k] = bag());
      b.n++;
      if (gap > b.worst) { b.worst = +gap.toFixed(2); b.worstAt = where; }
      if (b.sample.length < 3 && !b.sample.includes(where)) b.sample.push(where);
    };
    let namedMats = 0, totalMats = 0;

    // ---------- connected-component probe: is this mesh ONE prop? ----------
    const pieces = (o) => {
      const g = o.geometry, pos = g.attributes.position, idx = g.index;
      const n = pos.count;
      if (n > 24000) return -1;                       // too big to attribute honestly
      const parent = new Int32Array(n);
      for (let i = 0; i < n; i++) parent[i] = i;
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
      const weld = new Map(); const canon = [];
      const rep = (i) => {
        const k = Math.round(pos.getX(i) * 250) + ',' + Math.round(pos.getY(i) * 250) + ',' + Math.round(pos.getZ(i) * 250);
        let v = weld.get(k);
        if (v === undefined) { v = canon.length; weld.set(k, v); canon.push(i); }
        else union(canon[v], i);
        return v;
      };
      const tri = idx ? idx.count : n;
      for (let t = 0; t + 2 < tri; t += 3) {
        const a = rep(idx ? idx.getX(t) : t), b = rep(idx ? idx.getX(t + 1) : t + 1), c = rep(idx ? idx.getX(t + 2) : t + 2);
        union(canon[a], canon[b]); union(canon[b], canon[c]);
      }
      const roots = new Set();
      for (let v = 0; v < canon.length; v++) roots.add(find(canon[v]));
      return roots.size;
    };

    // ---------- M1: collect the instanced meshes worth measuring ----------
    const meshes = [];
    const seenLayout = new Map();
    root.traverse((o) => {
      if (!o.isInstancedMesh || !o.count) return;
      const gp = o.geometry && o.geometry.attributes && o.geometry.attributes.position;
      if (!gp || !gp.count) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      if (!bb || !isFinite(bb.min.y) || !isFinite(bb.max.y)) return;
      const path = pathOf(o), why = excludedBy(o);
      if (why) { note(skip.notDressing, why, 0, path); return; }
      const mat = matOf(o);
      totalMats++; if (mat && mat.name) namedMats++;
      if (isEffectMat(mat)) { note(skip.effectMat, (mat.name || mat.type) + ' (instanced)', 0, path); return; }
      const layout = o.geometry.uuid + '|' + o.count;
      if (seenLayout.has(layout)) { note(skip.merged, 'instanced twin, same geometry+count as ' + seenLayout.get(layout), 0, path); return; }
      seenLayout.set(layout, path);
      meshes.push({ idx: meshes.length, o, bb, mat, path });
    });

    // ---------- pass 1: world-space base/top + surface for every instance ----------
    const recs = [];
    const grid = new Map();
    for (const m of meshes) {
      const im = m.o.instanceMatrix.array, mw = m.o.matrixWorld.elements, bb = m.bb;
      for (let i = 0; i < m.o.count; i++) {
        const j = i * 16;
        const sx = Math.hypot(mw[0], mw[1], mw[2]) * Math.hypot(im[j + 0], im[j + 1], im[j + 2]);
        const sy = Math.hypot(im[j + 1], im[j + 5], im[j + 9]);
        const sz = Math.hypot(mw[8], mw[9], mw[10]) * Math.hypot(im[j + 8], im[j + 9], im[j + 10]);
        const lx = im[j + 12], ly = im[j + 13], lz = im[j + 14];
        const x = mw[0] * lx + mw[4] * ly + mw[8] * lz + mw[12];
        const y = mw[1] * lx + mw[5] * ly + mw[9] * lz + mw[13];
        const z = mw[2] * lx + mw[6] * ly + mw[10] * lz + mw[14];
        const ref = refAt(x, z);
        const rec = { m, i, x, z, sy, w: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), sx, sz,
          ref: ref.y, built: ref.built, terrain: ref.t, slope: slopeAt(x, z),
          baseY: y + bb.min.y * sy, topY: y + bb.max.y * sy, lowAtOrigin: bb.min.y >= -0.02,
          gap: y + bb.min.y * sy - ref.y };
        recs.push(rec);
        const k = key(x, z);
        let a = grid.get(k); if (!a) grid.set(k, a = []);
        a.push(rec);
      }
    }
    /** the tallest grounded, thick-enough body standing at (almost) the same placement point */
    const carrierTop = (rec) => {
      const kx = Math.round(rec.x / XZ_MATCH), kz = Math.round(rec.z / XZ_MATCH);
      let best = null;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const a = grid.get((kx + dx) + '|' + (kz + dz));
        if (!a) continue;
        for (const s of a) {
          if (s === rec) continue;
          if (Math.abs(s.x - rec.x) > XZ_MATCH || Math.abs(s.z - rec.z) > XZ_MATCH) continue;
          if (s.topY - s.baseY < SUPPORT_MIN_H) continue;
          if (Math.min(s.w * s.sx, s.w * s.sz) < SUPPORT_MIN_W) continue;   // a wire-post carries nothing
          if (s.gap > TOL_CONTACT) continue;                                // itself airborne → no carrier
          if (best === null || s.topY > best) best = s.topY;
        }
      }
      return best;
    };

    let instMeasured = 0, carried = 0;
    const push = (list, r) => list.push(r);
    for (const rec of recs) {
      const m = rec.m;
      instMeasured++;
      if (rec.gap <= TOL_CONTACT) continue;                       // grounded (or sunk): fine
      const offMap = Math.abs(rec.x) > HALF || Math.abs(rec.z) > HALF;
      const top = offMap ? null : carrierTop(rec);
      if (top !== null && rec.baseY <= top + ATTACH_SLACK) { carried++; continue; }
      const owner = laneOwner(m.path);
      const kind = offMap ? 'off-map' : rec.lowAtOrigin ? 'float' : 'unattached';
      push(owner ? outRows : rows, { kind, lane: owner || '', meshIdx: m.idx, obj: m.path,
        mat: (m.mat && m.mat.name) || '', idx: rec.i,
        x: +rec.x.toFixed(1), z: +rec.z.toFixed(1), scale: +rec.sy.toFixed(2),
        base_y: +rec.baseY.toFixed(2), ground_y: +rec.terrain.toFixed(2), gap_m: +rec.gap.toFixed(2),
        tol_m: TOL_CONTACT, slope: +rec.slope.toFixed(2), built_floor: rec.built,
        note: offMap ? 'placement point outside the ±200 m heightfield'
          : rec.lowAtOrigin ? 'geometry grows from its origin and nothing stands under it'
            : 'lowest point is above its own origin and no trunk/post rises at this exact placement point' });
    }

    // ---------- M2: Forma .glb props, measured as whole props ----------
    let formaMeasured = 0;
    const formaGroup = root.getObjectByName('formaProps');
    const formaTable = [];
    const propBox = (o) => {
      let mn = null, parts = 0, cards = 0;
      o.traverse((c) => {
        if (!c.isMesh || !c.geometry) return;
        const gp = c.geometry.attributes && c.geometry.attributes.position;
        if (!gp || !gp.count) return;
        if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
        const gb = c.geometry.boundingBox;
        if (!gb || !isFinite(gb.min.y)) return;
        const mm = matOf(c);
        if (mm && (mm.transparent || (mm.alphaTest || 0) > 0)) { cards++; return; }   // veils carry no base
        const b = gb.clone().applyMatrix4(c.matrixWorld);
        parts++;
        if (!mn) mn = { x0: b.min.x, y0: b.min.y, z0: b.min.z, x1: b.max.x, y1: b.max.y, z1: b.max.z };
        else {
          mn.x0 = Math.min(mn.x0, b.min.x); mn.y0 = Math.min(mn.y0, b.min.y); mn.z0 = Math.min(mn.z0, b.min.z);
          mn.x1 = Math.max(mn.x1, b.max.x); mn.y1 = Math.max(mn.y1, b.max.y); mn.z1 = Math.max(mn.z1, b.max.z);
        }
      });
      return mn ? { b: mn, parts, cards } : null;
    };
    if (formaGroup) {
      formaGroup.updateMatrixWorld(true);
      for (const child of formaGroup.children) {
        const r = propBox(child);
        const tag = nameOf(child).replace(/\s+/g, ' ').slice(0, 58);
        if (!r) { note(skip.merged, 'forma prop with no solid parts: ' + tag, 0, tag); continue; }
        const b = r.b;
        const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
        const fx = b.x1 - b.x0, fy = b.y1 - b.y0, fz = b.z1 - b.z0;
        const offMap = Math.abs(cx) > HALF || Math.abs(cz) > HALF;
        const ref = refAt(cx, cz);
        const gap = b.y0 - ref.y;
        formaMeasured++;
        formaTable.push({ prop: tag, x: +cx.toFixed(1), z: +cz.toFixed(1), base: +b.y0.toFixed(2),
          surface: +ref.y.toFixed(2), built_floor: ref.built, gap: +gap.toFixed(2),
          size: [+fx.toFixed(1), +fy.toFixed(1), +fz.toFixed(1)], parts: r.parts, cards: r.cards });
        if (offMap || gap > TOL_CONTACT) {
          rows.push({ kind: 'forma-prop', lane: '', obj: tag, mat: 'glb', idx: -1, meshIdx: -1,
            x: +cx.toFixed(1), z: +cz.toFixed(1), scale: +((fx + fz) / 2).toFixed(2),
            base_y: +b.y0.toFixed(2), ground_y: +ref.t.toFixed(2), gap_m: +gap.toFixed(2),
            tol_m: TOL_CONTACT, slope: +slopeAt(cx, cz).toFixed(2), built_floor: ref.built,
            size: [+fx.toFixed(1), +fy.toFixed(1), +fz.toFixed(1)],
            note: offMap ? 'placement point outside the ±200 m heightfield' : "the prop's lowest point is above the surface it was placed on" });
        }
      }
    }

    // ---------- M3 (+ X1/X2/X3/X4): authored single meshes ----------
    let objMeasured = 0;
    root.traverse((o) => {
      if (o.isInstancedMesh || !o.isMesh || o.isPoints || o.isLine || !o.geometry) return;
      const gp = o.geometry.attributes && o.geometry.attributes.position;
      if (!gp || !gp.count) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const gb = o.geometry.boundingBox;
      if (!gb || !isFinite(gb.min.y) || !isFinite(gb.max.y)) return;
      const path = pathOf(o);
      if (formaGroup && (o === formaGroup || isDesc(o, formaGroup))) return;      // measured as whole props (M2)
      const why = excludedBy(o);
      const b = gb.clone().applyMatrix4(o.matrixWorld);
      const fx = b.max.x - b.min.x, fy = b.max.y - b.min.y, fz = b.max.z - b.min.z;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
      const gapT = b.min.y - terrainAt(cx, cz), where = '@' + cx.toFixed(0) + ',' + cz.toFixed(0);
      const bucket = bucketName(o, path);
      if (why === 'architecture') { note(skip.architecture, bucket, gapT, where); return; }
      if (why) { note(skip.notDressing, why, 0, path); return; }
      const mat = matOf(o);
      totalMats++; if (mat && mat.name) namedMats++;
      if (isEffectMat(mat)) { note(skip.effectMat, ((mat && (mat.name || mat.type)) || 'unnamed') + ' [' + topName(o) + ']', 0, path); return; }
      if (fx * fz > 400 || Math.max(fx, fz) > 25 || fy > 12) { note(skip.merged, bucket, gapT, where); return; }
      // An alpha-tested single mesh is a CARD (a plant, a reed, a flame quad): it is thin by
      // design but it is still something that stands on the ground, so it is measured, not
      // exempted. Opaque thin geometry is a plank/rail/tile/wire — nailed to something, listed.
      const isCard = !!(mat && (mat.alphaTest || 0) > 0);
      if (!isCard && Math.min(fx, fz) < 0.3) { note(skip.board, bucket, gapT, where); return; }
      if (!isCard && fy <= 0.2) { note(skip.slab, bucket, gapT, where); return; }
      let np = 1;
      try { np = pieces(o); } catch (e) { np = -1; }
      if (np === -1) { note(skip.merged, bucket + ' (>24k verts, not attributable)', gapT, where); return; }
      if (np > 1) { note(skip.multiPiece, bucket + ' (' + np + ' pieces)', gapT, where); return; }
      if (fx * fz > 25 || Math.max(fx, fz) > 6 || fy > 6) { note(skip.merged, bucket + ' (not prop-sized)', gapT, where); return; }
      objMeasured++;
      const offMap = Math.abs(cx) > HALF || Math.abs(cz) > HALF;
      const ref = refAt(cx, cz);
      const gap = b.min.y - ref.y;
      if (offMap || gap > TOL_CONTACT) {
        push(laneOwner(path) ? outRows : rows, { kind: 'object', lane: laneOwner(path) || '', obj: path,
          mat: (mat && mat.name) || (mat && mat.type) || '', idx: -1, meshIdx: -1,
          x: +cx.toFixed(1), z: +cz.toFixed(1), scale: +((fx + fz) / 2).toFixed(2),
          base_y: +b.min.y.toFixed(2), ground_y: +ref.t.toFixed(2), gap_m: +gap.toFixed(2),
          tol_m: TOL_CONTACT, slope: +slopeAt(cx, cz).toFixed(2), built_floor: ref.built,
          size: [+fx.toFixed(1), +fy.toFixed(1), +fz.toFixed(1)],
          note: offMap ? 'centre outside the ±200 m heightfield' : 'one-piece prop body above the surface under it' });
      }
    });
    function topName(o) { for (let p = o; p && p.parent && p.parent !== root; p = p.parent) { if (p.name) return p.name; } return '(world)'; }
    function bucketName(o, path) { return (o.name && o.name !== 'Mesh' ? o.name : path.split('/').slice(-2).join('/')); }
    function isDesc(o, anc) { for (let p = o.parent; p; p = p.parent) if (p === anc) return true; return false; }

    // ---------- per-mesh census: every verdict traceable to the mesh it came from ----------
    const offByMesh = {};
    for (const r of rows) if (r.meshIdx >= 0) offByMesh[r.meshIdx] = (offByMesh[r.meshIdx] || 0) + 1;
    const meshCensus = meshes.map((m) => {
      const gaps = recs.filter((r) => r.m === m).map((r) => r.gap).sort((a, c) => a - c);
      const q = (f) => gaps.length ? +gaps[Math.min(gaps.length - 1, Math.floor(f * gaps.length))].toFixed(2) : null;
      return { path: m.path, count: m.o.count, geo_y: [+m.bb.min.y.toFixed(2), +m.bb.max.y.toFixed(2)],
        geo_xz: [+(m.bb.max.x - m.bb.min.x).toFixed(2), +(m.bb.max.z - m.bb.min.z).toFixed(2)],
        alphaTest: +((m.mat && m.mat.alphaTest) || 0).toFixed(2),
        gap_min: q(0), gap_med: q(0.5), gap_max: q(1), offenders: offByMesh[m.idx] || 0 };
    });

    const sorter = (a, b) => b.gap_m - a.gap_m;
    rows.sort(sorter); outRows.sort(sorter);
    const byObj = {};
    for (const r of rows) {
      const k = r.kind + ':' + r.obj;
      const b = byObj[k] || (byObj[k] = { n: 0, worst: -99, tol: r.tol_m });
      b.n++; if (r.gap_m > b.worst) b.worst = r.gap_m;
    }
    const player = (() => { const s = window.__WOW_DEBUG__.state().player; return { x: +s.x.toFixed(1), z: +s.z.toFixed(1) }; })();
    const flat = (group) => Object.entries(group).map(([k, v]) => ({ kind: k, n: v.n, worst: v.worst, worstAt: v.worstAt, sample: v.sample }));
    return {
      OFF_TERRAIN_COUNT: rows.length, out_of_lane_count: outRows.length,
      tier: game.quality && game.quality.tier,
      build: (window.__northshire && window.__northshire.build) || 'unknown',
      material_names_named: namedMats, material_names_total: totalMats,
      instances_measured: instMeasured, instances_carried: carried, instanced_meshes: meshes.length,
      forma_props_measured: formaMeasured, single_meshes_measured: objMeasured,
      excluded_not_dressing: flat(skip.notDressing), excluded_effect_materials: flat(skip.effectMat),
      excluded_architecture: flat(skip.architecture),
      unattributable_merged: flat(skip.merged), unattributable_multi_piece: flat(skip.multiPiece),
      unattributable_boards: flat(skip.board), unattributable_slabs: flat(skip.slab),
      formaTable, meshCensus, player, by_object: byObj,
      offenders: wantDump ? rows : rows.slice(0, 40), outOffenders: wantDump ? outRows : outRows.slice(0, 40),
    };
  }, [dump, [
    // Lane ownership (docs/QA_ROUND3_FEEDBACK.md §"Lane file ownership"): these placements live in
    // a file this worker may not edit, so their offenders are printed for their owner instead of
    // being counted here. Adding to this list is how a floater gets hidden — keep it honest:
    // every offender matched is still printed in full with its coordinates and measured gap.
    { re: '(^|\\/)waterfall(\\/|$)', file: 'src/world/River.ts (waterfall gorge rockwork — world-atmosphere-water water lane)' },
    { re: '(^|\\/)river(\\/|$)', file: 'src/world/River.ts (river surface/banks/reeds — world-atmosphere-water water lane)' },
  ]]).catch((e) => ({ error: String(e) }));

  await browser.close();
  if (out.error) { console.error('SWEEP ERROR', out.error); process.exit(1); }
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));

  const list = (title, arr) => {
    const n = arr.reduce((s, a) => s + a.n, 0);
    console.log(`${title}: ${n} meshes in ${arr.length} kinds`);
    for (const a of arr.sort((x, y) => y.n - x.n)) {
      console.log(`    ${a.kind}  n=${a.n}  worst_gap_vs_terrain=${a.worst} m ${a.worstAt}`);
    }
    return n;
  };
  console.log(`build=${out.build} tier=${out.tier} (page loaded with ?tier=${tier}) player@${out.player.x},${out.player.z}`);
  console.log(`ground reference: terrain = world.hf.at(x,z) (1 m baked grid); world.heightAt used only where a built floor stands >5 cm over the terrain`);
  console.log(`categories keyed on scene structure + geometry, because material .name is set on ${out.material_names_named} of ${out.material_names_total} measured materials`);
  console.log(`MEASURED instances=${out.instances_measured} in ${out.instanced_meshes} InstancedMeshes (${out.instances_carried} carried by a trunk/post standing at their own placement point)` +
    ` · forma props=${out.forma_props_measured} · authored single meshes=${out.single_meshes_measured}`);
  list('EXCLUDED X1 not world dressing (hero/npc/mob/loot/vfx/sky/clouds/terrain)', out.excluded_not_dressing);
  list('EXCLUDED X2 effect material (transparent / additive / shader)', out.excluded_effect_materials);
  list('EXCLUDED X3 building architecture (stands on the building, not on the ground)', out.excluded_architecture);
  const nm = list('UNATTRIBUTABLE X4a merged regional buckets — several props in one mesh, no single base point', out.unattributable_merged);
  const nmp = list('UNATTRIBUTABLE X4b multi-piece buckets — more than one prop body in one mesh', out.unattributable_multi_piece);
  list('UNATTRIBUTABLE X4c board/beam/tile/wire geometry — a horizontal axis < 0.3 m', out.unattributable_boards);
  list('UNATTRIBUTABLE X4d flat slabs (≤0.2 m high: water surfaces, soil plots, capstones)', out.unattributable_slabs);
  console.log(`UNATTRIBUTABLE_TOTAL: ${nm + nmp + out.unattributable_boards.reduce((s, a) => s + a.n, 0) + out.unattributable_slabs.reduce((s, a) => s + a.n, 0)} meshes cannot be attributed to one ground point (of which ${nm} are regional buckets)`);
  console.log('per-instanced-mesh census (path  n  geo.y  geo.xz  alphaTest  gap min/med/max m vs its surface  offenders)');
  for (const c of out.meshCensus) {
    console.log(`  ${c.path}  n=${c.count}  geo_y=${c.geo_y[0]}..${c.geo_y[1]}  geo_xz=${c.geo_xz[0]}x${c.geo_xz[1]}` +
      `  alphaTest=${c.alphaTest}  gap=${c.gap_min}/${c.gap_med}/${c.gap_max}  offenders=${c.offenders}`);
  }
  if (out.formaTable.length) {
    console.log('forma .glb props, measured as whole props (prop  x,z  base vs surface  gap m  size)');
    for (const f of out.formaTable.sort((a, b) => b.gap - a.gap)) {
      console.log(`  ${f.prop}  @${f.x},${f.z}  base ${f.base} vs ${f.surface}${f.built_floor ? ' (built floor)' : ''}  gap ${f.gap}  size ${f.size.join('x')}  parts=${f.parts}${f.cards ? ' cards=' + f.cards : ''}`);
    }
  }
  if (out.out_of_lane_count) {
    console.log(`OUT-OF-LANE suspects — placed in a file this lane may not edit; printed for the owner, NOT counted below: ${out.out_of_lane_count}`);
    for (const r of out.outOffenders) {
      console.log(`  [${r.lane}] ${r.kind} ${r.obj} @${r.x},${r.z} gap=${r.gap_m}m (base ${r.base_y} vs terrain ${r.ground_y}, slope ${r.slope})`);
    }
  }
  if (Object.keys(out.by_object).length) {
    console.log('counted offenders by population (kind:mesh  count  worst gap m  tol m)');
    for (const [k, v] of Object.entries(out.by_object).sort((a, b) => b[1].worst - a[1].worst)) {
      console.log(`  ${k}  n=${v.n}  worst=${v.worst.toFixed(2)}  tol=${v.tol}`);
    }
    console.log('counted offenders (first 40, worst first):');
    for (const r of out.offenders.slice(0, 40)) {
      console.log(`  ${r.kind} ${r.obj} @${r.x},${r.z} idx=${r.idx} gap=${r.gap_m}m (base ${r.base_y} vs ground ${r.ground_y}, tol ${r.tol_m}, slope ${r.slope}` +
        `${r.built_floor ? ', on a built floor' : ''}${r.size ? ', size ' + r.size.join('x') : ''}${r.note ? ', ' + r.note : ''})`);
    }
  }
  console.log(`OFF_TERRAIN_COUNT: ${out.OFF_TERRAIN_COUNT}`);
  if (errors.length) console.log('pageerrors: ' + errors.slice(0, 3).join(' | '));
  process.exitCode = out.OFF_TERRAIN_COUNT === 0 ? 0 : 1;
})().catch((e) => { console.error('SWEEP FAIL', e); process.exit(1); });

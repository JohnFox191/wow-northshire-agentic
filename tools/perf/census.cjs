#!/usr/bin/env node
// census.cjs — fast, load-tolerant SCENE-GRAPH census (no fps timing needed: draw
// calls / triangles / object counts are structural, so a 2 s settle per scene is
// enough). Reports per-scene renderer.info (actual per-frame draw calls, geometries,
// textures, programs) AND the byTopLevel split so we can see whether the draw-call
// cost lives in world props, off-limits entities, or vfx.
// Usage: node census.cjs [URL] [OUT] ; env TIER=full|low|minimal|auto
const fs = require('fs');
const path = require('path');
const { launch, SCENES, withQuery, VP } = require('./lib.cjs');

const URL_ = process.argv[2] || 'http://127.0.0.1:4380/';
const OUT = process.argv[3] || '/tmp/opencode/perf-render/census';
fs.mkdirSync(OUT, { recursive: true });
const TIER = process.env.TIER || 'full';

function url(base) {
  if (TIER === 'auto') return base;
  return withQuery(withQuery(base, 'tier', TIER), 'lock', '1');
}

(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: VP.width, height: VP.height } });
  // Reuse the exact census function (kept in sync with lib.cjs INIT_SCRIPT).
  await ctx.addInitScript(() => {
    // (kept in sync with lib.cjs INIT_SCRIPT __sceneCensus)
    window.__sceneCensus = () => {
      const g = window.__game; if (!g || !g.scene) return null;
      const byMaterial = new Map(); let objects = 0, instanced = 0, instanceTotal = 0, visible = 0;
      g.scene.traverse((o) => { objects++; if (!o.visible) return; visible++;
        const isInst = o.isInstancedMesh === true; if (!(o.isMesh || isInst)) return;
        const geo = o.geometry; const pos = geo && geo.getAttribute ? geo.getAttribute('position') : null;
        const verts = pos ? pos.count : 0; const idx = geo && geo.getIndex ? geo.getIndex() : null;
        const tris = (idx ? idx.count / 3 : verts / 3); const count = isInst ? o.count : 1;
        instanced += isInst ? 1 : 0; instanceTotal += isInst ? count : 0;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { const key = (m && (m.name || m.uuid || m.type)) || 'anon';
          const e = byMaterial.get(key) || { material: key, draws: 0, tris: 0, instances: 0, transparent: !!(m && m.transparent) };
          e.draws++; e.tris += tris * count; e.instances += count; byMaterial.set(key, e); }
      });
      const byTopLevel = [];
      const measure = (child) => { let draws = 0, tris = 0, objs = 0;
        child.traverse((o) => { objs++; const isM = o.isMesh || o.isInstancedMesh || o.isPoints || o.isLine; if (!isM || !o.visible) return;
          const count = o.isInstancedMesh ? o.count : 1; const gp = o.geometry && o.geometry.getAttribute ? o.geometry.getAttribute('position') : null;
          const idx = o.geometry && o.geometry.getIndex ? o.geometry.getIndex() : null;
          draws += Array.isArray(o.material) ? o.material.length : 1; tris += (idx ? idx.count / 3 : (gp ? gp.count / 3 : 0)) * count; });
        return { draws, tris, objects: objs }; };
      const pushChild = (child, label) => { const m = measure(child); if (m.draws || m.tris) byTopLevel.push({ child: label, draws: m.draws, tris: Math.round(m.tris), objects: m.objects }); };
      for (const child of g.scene.children) {
        const direct = child.children || [];
        if (child.type === 'Group' && direct.length >= 4) {
          // descend one level: the world group's feature sub-groups (abbey/mine/vineyard/…)
          for (const gc of direct) { const gm = measure(gc); if (gm.draws || gm.tris) pushChild(gc, (child.name || 'world') + '/' + (gc.name || gc.type)); }
          pushChild(child, '@world-total');
        } else pushChild(child, child.name || child.type);
      }
      byTopLevel.sort((a, b) => b.draws - a.draws);
      return { objects, visible, instancedMeshes: instanced, instancesTotal: instanceTotal,
        materialGroups: [...byMaterial.values()].sort((a, b) => b.draws - a.draws).slice(0, 16),
        byTopLevel: byTopLevel.slice(0, 24) };
    };
  });
  const page = await ctx.newPage();
  await page.goto(url(URL_), { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.mouse.click(VP.width / 2, VP.height / 2);
  await page.waitForTimeout(600);

  const out = { url: URL_, tier: TIER, scenes: {} };
  for (const scene of SCENES) {
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x, z), [scene.x, scene.z]);
    if (scene.look) await page.evaluate(([x, z]) => window.__WOW_DEBUG__.aimAt(x, z), scene.look);
    if (scene.aggro) await page.evaluate((k) => window.__WOW_DEBUG__.gm.aggroAll(k), scene.aggro);
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => { const r = window.__game.renderer; const i = r.info; return { calls: i.render.calls, tris: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : null, tier: r && window.__game.quality.tier }; });
    const census = await page.evaluate(() => window.__sceneCensus());
    out.scenes[scene.name] = { info, census };
    process.stdout.write(`  ${scene.name.padEnd(18)} calls=${String(info.calls).padStart(4)} tris=${String(info.tris).padStart(7)} geo=${info.geometries} tex=${info.textures} prog=${info.programs} | objects=${census.objects} visible=${census.visible}\n`);
    fs.writeFileSync(path.join(OUT, 'census.json'), JSON.stringify(out, null, 2));
  }
  await browser.close();
  // Aggregate byTopLevel across scenes (same structure everywhere):
  const agg = {};
  for (const s of Object.values(out.scenes)) for (const b of s.census.byTopLevel) { agg[b.child] = agg[b.child] || { draws: 0, tris: 0, objects: 0 }; agg[b.child].draws += b.draws; agg[b.child].tris += b.tris; agg[b.child].objects += b.objects; }
  const aggSorted = Object.entries(agg).map(([k, v]) => ({ child: k, ...v })).sort((a, b) => b.draws - a.draws);
  out.drawCallAttribution = aggSorted;
  fs.writeFileSync(path.join(OUT, 'census.json'), JSON.stringify(out, null, 2));
  console.log('\n=== draw-call attribution (summed across 6 scenes, structural) ===');
  for (const a of aggSorted) console.log(`  ${a.child.padEnd(28)} draws=${a.draws}\ttris=${a.tris}\tobjects=${a.objects}`);
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });

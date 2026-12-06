// Contract: node tools/qa/indoors_census.cjs <URL> [args] -> does isWalkable even apply indoors? samples the mine floor and the stuck labourer ring.
// From the gameplay-data lane (H-10 / HOOK-SNAP / spawn-band work, docs/GAMEPLAY_AUDIT.md 11i-11j).
// Reads the game through window.__WOW_DEBUG__ and, for spatial questions, window.__game.world
// (the shipped predicates) -- these never re-derive geometry, because a probe that recomputes
// the answer instead of asking the seam is how B38 was once closed falsely.
// Resolved with a fallback so the probe runs both where playwright-core is a local dependency (the fleet
// sandboxes) and where it is only installed globally (this dev host): the bare specifier matches the
// convention of tools/qa/probe_surface.cjs, the absolute path matches tools/gameplay_smoke.cjs.
const pw = (() => { try { return require('playwright-core'); }
  catch (e) { return require('/usr/local/lib/node_modules/playwright-core'); } })();
const { chromium } = pw;
let __browser;   // OPS hygiene: the browser is closed in a finally on EVERY path
(async () => {
  const b = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--remote-allow-origins=*'] });
  const p = await (await b.newContext({ viewport:{width:1280,height:720} })).newPage();
  const U = (process.argv[2] || 'http://127.0.0.1:4173/')
    + (/nosave=1/.test(process.argv[2] || '') ? '' : '?nosave=1');
  await p.goto(U, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__WOW_DEBUG__ && window.__game && window.__game.world, null, { timeout: 90000 });
  const r = await p.evaluate(async () => {
    const S=()=>window.__WOW_DEBUG__.state(), W=()=>window.__game.world;
    const sleep=(ms)=>new Promise(x=>setTimeout(x,ms)); const wall=()=>Date.now();
    document.querySelector('#boot-card .boot-go').click();
    let t=wall(); while (S().phase!=='play' && wall()-t<90000) await sleep(200);
    const out={};
    const laborers = S().mobs.filter(m=>m.alive && m.kind==='kobold_laborer');
    out.laborers = laborers.map(m=>({ id:m.id, x:m.x, z:m.z, walk:W().isWalkable(m.x,m.z), indoors:W().isIndoors(m.x,m.z) }));
    const stuck = out.laborers.find(l=>!l.walk);
    if (stuck) {
      const ring=[];
      for(let i=0;i<8;i++){const a=i/8*Math.PI*2;
        for (const rad of [1,1.5,2]) { const nx=stuck.x+Math.cos(a)*rad, nz=stuck.z+Math.sin(a)*rad;
          ring.push({rad, walk:W().isWalkable(nx,nz), indoors:W().isIndoors(nx,nz)}); }}
      out.stuckRing = { id: stuck.id, bothWalkAndIndoors: ring.filter(r=>r.walk&&r.indoors).length,
        walkOnly: ring.filter(r=>r.walk&&!r.indoors).length, neither: ring.filter(r=>!r.walk&&!r.indoors).length,
        walkNotIndoors: ring.filter(r=>r.walk&&!r.indoors).slice(0,2) };
    }
    // and the general question: do indoor cells ever come back walkable?
    let walkIn=0, walkOut=0, totIn=0;
    for(let i=0;i<400;i++){const x=8+(Math.random()-0.5)*30, z=-125+(Math.random()-0.5)*30;
      const ind=W().isIndoors(x,z); if(ind) totIn++; if(W().isWalkable(x,z)){ if(ind) walkIn++; else walkOut++; }}
    out.mineSample = { sampledIndoors: totIn, walkableAndIndoors: walkIn, walkableOutdoors: walkOut };
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
})().catch(e=>{console.log('ERR '+e.message);process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });

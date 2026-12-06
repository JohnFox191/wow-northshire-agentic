// Contract: node tools/qa/census.cjs <URL> [args] -> per-kind census of unwalkable mob spawns, with indoors + ring detail for the stranded ones.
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
    const byKind={};
    for (const m of S().mobs) {
      if (!m.alive) continue;
      const k=byKind[m.kind]=byKind[m.kind]||{n:0,unwalkable:0,ids:[]};
      k.n++;
      const ok=W().isWalkable(m.x,m.z)===true;
      if(!ok){k.unwalkable++; k.indoors=W().isIndoors(m.x,m.z);
        let ring=0; for(let i=0;i<8;i++){const a=i/8*Math.PI*2; if(W().isWalkable(m.x+Math.cos(a)*1.5,m.z+Math.sin(a)*1.5)) ring++;}
        k.ids.push(`${m.id}@${m.x},${m.z} ring1.5=${ring}/24 indoors=${k.indoors}`);}
    }
    return byKind;
  });
  for (const [k,v] of Object.entries(r)) if (v.unwalkable) console.log(`${k}: ${v.unwalkable}/${v.n} unwalkable  ${v.ids.join(' | ')}`);
  console.log('--- kinds with all-walkable spawns:', Object.entries(r).filter(([,v])=>!v.unwalkable).map(([k,v])=>`${k}:${v.n}`).join(' '));
})().catch(e=>{console.log('ERR '+e.message);process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });

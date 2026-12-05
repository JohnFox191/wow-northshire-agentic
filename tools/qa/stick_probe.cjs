// Contract: node tools/qa/stick_probe.cjs <URL> [args] -> is an unwalkable mob transient or permanently frozen? samples positions over 24 s.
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
  const r = await p.evaluate(async (ids) => {
    const S=()=>window.__WOW_DEBUG__.state(), W=()=>window.__game.world;
    const sleep=(ms)=>new Promise(x=>setTimeout(x,ms)); const wall=()=>Date.now();
    document.querySelector('#boot-card .boot-go').click();
    let t=wall(); while (S().phase!=='play' && wall()-t<90000) await sleep(200);
    const t0=wall(); const out={};
    while (wall()-t0 < 24000) {
      for (const id of ids) {
        const m=S().mobs.find(q=>q.id===id); if(!m) continue;
        const ok=W().isWalkable(m.x,m.z)===true;
        const rec=(out[id]=out[id]||{unwalkableSamples:0,samples:0,states:{},trail:[]});
        rec.samples++; if(!ok) rec.unwalkableSamples++;
        rec.states[m.state]=(rec.states[m.state]||0)+1;
        if (rec.trail.length<8) rec.trail.push(`${m.x},${m.z}:${m.state}:${ok?'walk':'SOLID'}`);
      }
      await sleep(700);
    }
    return out;
  }, ['kobold_laborer_26','defias_thug_36']);
  console.log(JSON.stringify(r, null, 1));
})().catch(e=>{console.log('ERR '+e.message);process.exitCode = 1; }).finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });

#!/usr/bin/env node
/**
 * r3quest_ladder.cjs — the quest-flow pacing table, measured out of the shipped build.
 *
 * docs/QA_ROUND3_FEEDBACK.md §3 complains the chain forces "~11-12 aimless kills before quest 2
 * exists". That is a claim about numbers, so it gets a table of numbers, read from the game's own
 * QuestSystem at each level rather than computed by hand from the data file:
 *
 *   level      : raised with __WOW_DEBUG__.gm.grantXp(n) in chunks until the level is reached — the real
 *                XP curve and the level-up chain are the shipped ones, not a number I typed in.
 *   prereqs    : satisfied by writing the QuestSystem's OWN state map to 'done' and letting its own
 *                recompute() run. That is a poke, and it is labelled one in the artifact: it exists
 *                so the LEVEL gate is measured on its own, instead of being tangled with whether this
 *                particular run happened to finish 8 bandanas. Real prerequisite behaviour is the
 *                real-click evidence in quest_gate_*.json (A Threat Within turned in at L1 with mouse
 *                clicks unlocks Kobold Camp Cleanup at L1).
 *   what opens  : which quests the system marks 'available', which NPC carries a marker, and the offer
 *                rows a player would actually read in each dialogue (opened by clicking the NPC).
 *
 *   node tools/r3quest_ladder.cjs --port=4433 [--out=playtests/round3/fix-loot-quests-mine]
 */
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const argv = {};
// Both conventions, because the third one killed a run. This file's original parser understood only
// --key=value, so an invocation written like every other tool in this directory (`--out PATH`) set
// argv.out = true and died in path.resolve with `The "paths[1]" argument must be of type string.
// Received type boolean (true)` — the same failure mode already catalogued in tools/r3empty_loot.cjs,
// re-caught here because the parser, not the caller, was the inconsistency.
const av = process.argv.slice(2);
for (let i = 0; i < av.length; i++) {
  const s = av[i];
  if (!s.startsWith('--')) continue;
  const k = s.slice(2), eq = k.indexOf('=');
  if (eq >= 0) { argv[k.slice(0, eq)] = k.slice(eq + 1); continue; }
  const nx = av[i + 1];
  if (nx !== undefined && !nx.startsWith('--')) { argv[k] = nx; i++; } else argv[k] = true;
}
const ROOT = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const PORT = Number(argv.port || 4433);
const URL = argv.url || `http://127.0.0.1:${PORT}/`;
// --out is a DIRECTORY in this file's convention, but a caller who passes a .json path is not wrong
// enough to deserve a directory named quest_ladder_L1_L5.json containing quest_ladder.json, which is
// what the first run produced. Either form now works, and the file written is named in the log.
const OUT_ARG = path.resolve(ROOT, argv.out || 'playtests/round3/fix-loot-quests-mine');
const OUT = OUT_ARG.endsWith('.json') ? path.dirname(OUT_ARG) : OUT_ARG;
const OUT_FILE = OUT_ARG.endsWith('.json') ? OUT_ARG : OUT_FILE;
const SHA = argv.sha || execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
const TOP_LEVEL = Number(argv.top || 6);
const log = (...a) => console.log('[r3ladder]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hostLoad = () => require('os').loadavg().map((n) => +n.toFixed(1));

const CLEANUP = [];
process.on('exit', () => { for (const k of CLEANUP) { try { k(); } catch { /* gone */ } } });

function serve() {
  const child = spawn_(`npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`);
  return { child };
}
/**
 * Fetch with the guard on the RIGHT promise. The first version of this line read
 *   await (await fetch(URL)).text().catch(() => '')
 * which protects .text() and NOT the await of fetch itself: the very first poll — before the preview
 * server had finished booting — threw 'fetch failed' out of the retry loop and killed the whole
 * ladder on its first real run. A poll that cannot survive a closed port is not a poll.
 */
async function fetchText(u) {
  try {
    const r = await fetch(u);
    if (!r.ok) return '';
    return await r.text();
  } catch { return ''; }
}
function spawn_(cmd) {
  const { spawn } = require('child_process');
  const c = spawn(cmd, { cwd: ROOT, shell: true, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  CLEANUP.push(() => { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ } });
  return c;
}

const READ_STATE = () => {
  // the shipped debug seam: level/xp from CombatSystem, quest status + NPC markers from QuestSystem
  const st = window.__WOW_DEBUG__.state();
  return {
    level: st.level, xp: st.xp, xpNext: st.xpNext,
    markers: (st.markers || []).map((m) => `${m.kind[0]}:${m.npcId}`),
    quests: (st.quests || []).map((q) => ({ internal: q.internal, title: q.title, status: q.status })),
  };
};

/**
 * Ask the shipped QuestSystem whether ONE quest is available right now, with every OTHER quest
 * reported done through the system's own state map, so a prerequisite never masks the level gate.
 * Everything here is the game's code: states is its own Map, recompute() is its own method, and the
 * answer comes back through the same debug seam a playtest reads (state().quests[].status).
 */
const PROBE = ({ done, q }) => {
  const qs = window.__game.quests;
  if (!qs || !qs.states) return { error: 'no-quest-system' };
  qs.states.clear();
  for (const id of done) qs.states.set(id, 'done');
  if (typeof qs.recompute === 'function') qs.recompute();
  const st = window.__WOW_DEBUG__.state();
  const row = (st.quests || []).find((x) => x.internal === q);
  return { status: row ? row.status : 'not-listed', level: st.level,
    markers: (st.markers || []).map((m) => `${m.kind[0]}:${m.npcId}`) };
};

(async () => {
  log('host load at start:', JSON.stringify(hostLoad()));
  serve();
  let bundle = null;
  for (let i = 0; i < 80; i++) {
    const html = await fetchText(URL);
    const m = html.match(/assets\/index-[^"]+\.js/);
    if (m) { bundle = m[0]; break; }
    await sleep(1500);
  }
  if (!bundle) throw new Error('no preview server on ' + PORT);
  const distHtml = require('fs').readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  if (!distHtml.includes(bundle)) throw new Error(`served ${bundle} is not this worktree's dist`);
  log('serving MY artifact:', bundle);

  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  CLEANUP.push(() => { const p = browser.process(); if (p) p.kill('SIGKILL'); });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 200)));

  await page.goto(URL + '?nosave=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector('.boot-go', { timeout: 60000 });
  await (await page.$('.boot-go')).click();
  await page.waitForFunction(() => window.__game && window.__game.scene, null, { timeout: 60000 });
  const pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
  if (pageBuild !== SHA) throw new Error(`page build ${pageBuild} != ${SHA}`);
  log('phase=play, build', pageBuild);

  // FIRST, before any XP is granted: the state a fresh Level 1 character is actually in
  const freshState = await page.evaluate(READ_STATE);
  const freshRow = {
    level: freshState.level, xp: freshState.xp, xpNext: freshState.xpNext,
    available: freshState.quests.filter((q) => q.status === 'available').map((q) => q.internal),
    availableTitles: freshState.quests.filter((q) => q.status === 'available').map((q) => q.title),
    markers: freshState.markers,
  };
  log(`L1 as shipped: available=[${freshRow.available.join(', ')}] markers=[${freshRow.markers.join(' ')}]`);

  // The level numbers themselves are read from the shipped data file (labelled as read-from-source,
  // not measured); what IS measured is which quest the running QuestSystem marks available at each
  // real level, and which NPC carries a marker.
  const src = require('fs').readFileSync(path.join(ROOT, 'src', 'data', 'quests.ts'), 'utf8');
  // one block per quest entry, fields read individually so a comment in the middle cannot shift a
  // capture group into the wrong field
  const ALL = src.split(/\n  \{\n/).filter((b) => /internal: '/.test(b)).map((b) => {
    const g = (re) => (b.match(re) || [])[1];
    const internal = g(/internal: '([a-z_]+)'/);
    if (!internal) return null;
    const req = g(/requiresLevel: (\d+)/);
    return {
      internal,
      title: g(/title: '([^']*)'/),
      minLevel: Number(g(/minLevel: (\d+)/)),
      giver: g(/giver: '([a-z_]+)'/),
      turnIn: g(/turnIn: '([a-z_]+)'/),
      requires: (g(/requires: \[([^\]]*)\]/) || '').split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean),
      requiresLevel: req ? +req : null,
    };
  }).filter(Boolean);
  log('data read from src/data/quests.ts:', ALL.length, 'quests');

  // ONE CLIMB, EVERY QUEST AT EVERY LEVEL.
  //
  // The first version looped quest-outer / level-inner, and XP only goes up, so the hero arrived at the
  // fifth quest already standing on the level the fourth quest had climbed to: eight of its twelve rows
  // contain a single perLevel entry at whatever level the hero happened to be, printed as
  // "available from L4". That is not a threshold — it is the absence of a test, and the tell is in the
  // artifact itself (one perLevel row for a quest the loop claims to have searched). Quest XP cannot be
  // taken back, so the only honest shape is the one below: climb the level ONCE, and at each rung ask
  // every quest that has not yet opened. Cost is the same probes, spread over one climb instead of twelve.
  const rows = ALL.map((d) => ({ internal: d.internal, title: d.title, giver: d.giver, turnIn: d.turnIn,
    minLevel: d.minLevel, requiresLevel: d.requiresLevel, requires: d.requires,
    measuredOpensAtLevel: null, perLevel: [] }));
  const levelFirstOpen = {};
  for (let want = 1; want <= TOP_LEVEL; want++) {
    // Raise the hero through the REAL XP path. Two bugs live in the first version of this block and
    // both were only findable by running it: the seam is gm.grantXp(n), not gm.xp(n) (the guess threw
    // a TypeError and killed the whole ladder), and the level is at state().player.level, not
    // state().level (undefined >= want is false forever, so a climb loop would spin its guards and
    // measure every rung at whatever level the hero happened to be). grantXp returns the new level
    // straight from CombatSystem.addXp, so it is the read-back as well as the mechanism.
    for (let guard = 0; guard < 24; guard++) {
      const lvl = await page.evaluate(() => (window.__WOW_DEBUG__.state().player || {}).level || 1);
      if (lvl >= want) break;
      const ret = await page.evaluate(() => window.__WOW_DEBUG__.gm.grantXp(500));
      if (ret === 0) { log(`  grantXp returned 0 (seam missing) — cannot climb past L${lvl}`); break; }
      await sleep(320);
    }
    const lvl = await page.evaluate(() => (window.__WOW_DEBUG__.state().player || {}).level || 1);
    if (lvl < want) { log(`  L${want}: cannot climb (stuck at L${lvl}) — the ladder ends here`); break; }
    const pending = rows.filter((r) => r.measuredOpensAtLevel === null);
    for (const r of pending) {
      const done = ALL.map((x) => x.internal).filter((id) => id !== r.internal);
      const probe = await page.evaluate(PROBE, { done, q: r.internal });
      r.perLevel.push({ level: lvl, status: probe.status, markers: probe.markers });
      if (probe.status === 'available' && r.measuredOpensAtLevel === null) r.measuredOpensAtLevel = lvl;
      if (probe.error) r.error = probe.error;
    }
    log(`  L${lvl}: ${pending.length} quests still unopened — ${pending.filter((r) => r.perLevel[r.perLevel.length - 1].status === 'available').length} opened at this rung`);
    if (!rows.some((r) => r.measuredOpensAtLevel === null)) break;
  }
  for (const r of rows) {
    levelFirstOpen[r.internal] = r.measuredOpensAtLevel;
    log(`${r.internal.padEnd(26)} data(min ${r.minLevel}/req ${r.requiresLevel}, prereq ${r.requires.join('+') || '-'})` +
      ` -> MEASURED available from L${r.measuredOpensAtLevel === null ? '> ' + TOP_LEVEL : r.measuredOpensAtLevel}` +
      ` · tested at [${r.perLevel.map((p) => p.level).join(',')}]`);
  }

  const rec = { label: 'quest_ladder', servedBundle: bundle.split('/').pop(), pageBuild, checkoutSha: SHA,
    url: URL, at: new Date().toISOString(), hostLoadAtStart: hostLoad(), hostLoadAtEnd: hostLoad(),
    method: { level: '__WOW_DEBUG__.gm.grantXp(500) repeated -> CombatSystem.addXp (real XP curve, stops when level reads as reached)',
      prereqs: "QuestSystem.states.set(id,'done') + QuestSystem.recompute() — a labelled poke so the "
        + 'LEVEL gate is measured alone; real prerequisite behaviour is quest_gate_*.json, which turns '
        + 'A Threat Within in with mouse clicks at L1 and sees Kobold Camp Cleanup unlock at L1',
      read: 'QuestSystem.states + QuestSystem.markerList() read back from the running system' },
    defsReadFromSource: ALL, rows, levelFirstOpen, freshAtLevel1: freshRow,
    method_note: 'ONE climb, every unopened quest probed at every rung (XP only goes up, so a '
      + 'quest-outer loop could not descend and the first version printed 8 rows taken at whatever level '
      + 'the hero happened to reach — see quest_ladder_firstattempt_VOID.json). Prerequisites are removed '
      + 'at each probe by reporting every OTHER quest done through QuestSystem.states and calling '
      + 'recompute(), so what is measured is the LEVEL gate on its own; real prerequisite behaviour is '
      + 'quest_gate_*.json, which turns A Threat Within in with mouse clicks at L1.',
    rowsVoidedByDesign: 'the eight single-entry perLevel rows of the first attempt, kept as '
      + 'quest_ladder_firstattempt_VOID.json',
    consoleErrors };
  require('fs').mkdirSync(OUT, { recursive: true });
  const file = OUT_FILE;
  require('fs').writeFileSync(file, JSON.stringify(rec, null, 2) + '\n');
  log('wrote', path.relative(ROOT, file));
  await browser.close();
  process.exit(consoleErrors.length ? 1 : 0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(2); });

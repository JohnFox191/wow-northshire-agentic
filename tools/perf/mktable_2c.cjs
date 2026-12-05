// mktable_2c.cjs — render docs/PERF_OVERDRAW_KILLCURE.md tables from ladder_2c telemetry.json.
// Two replicas are averaged per rung and the replica spread is printed, because an effect that
// does not replicate in a second sandbox is noise, not a finding.
//   node mktable_2c.cjs <telemetry.json ...>
const fs = require('fs');

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node mktable_2c.cjs <telemetry.json ...>'); process.exit(1); }
const arts = files.map((f) => ({ file: f, t: JSON.parse(fs.readFileSync(f, 'utf8')) }));
const bad = arts.filter((a) => !a.t.ok || !a.t.admissible_for_fps);
for (const b of bad) console.error(`WARNING: ${b.file} is NOT admissible (ok=${b.t.ok} admissible=${b.t.admissible_for_fps}) reason=${b.t.inadmissible_reason}`);

const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const md = (v, d = 1) => (v == null ? '—' : typeof v === 'number' ? v.toFixed(d) : String(v));
const sgn = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + r1(v));

// merge rungs by id across artifacts
const byId = new Map();
for (const { t } of arts) {
  if (!t.rungs) continue;
  for (const r of t.rungs) {
    const e = byId.get(r.id) || { id: r.id, kind: r.kind, label: r.label, enforceable: true, rows: [] };
    e.rows.push({ t, r });
    e.enforceable = e.enforceable && r.enforceable !== false;
    byId.set(r.id, e);
  }
}
const ids = [...byId.keys()];
const base = arts[0].t.rungs.find((r) => r.kind === 'baseline');
const anchor = arts[0].t.rungs.find((r) => r.id === 'C_allbg');

const agg = (e) => {
  const rs = e.rows.map((x) => x.r);
  const f = (k) => rs.map((r) => r[k]).filter((v) => v != null);
  const clean = (a) => a.filter((v) => v != null && !Number.isNaN(v));
  const mean = (a) => { const c = clean(a); return c.length ? c.reduce((x, y) => x + y, 0) / c.length : null; };
  const fps = f('fps_mean');
  // deltas are computed WITHIN each replica (each row against its own artifact's baseline) and
  // then averaged: a replica-to-replica offset of 0.3-0.5 fps must never masquerade as an effect.
  const perReplicaDeltas = (key, scale = 1) => e.rows.map(({ t, r }) => {
    const b0 = (t.rungs || []).find((x) => x.kind === 'baseline');
    if (!b0 || r[key] == null || b0[key] == null) return null;
    return (r[key] - b0[key]) * scale;
  }).filter((v) => v != null);
  const dcalls = perReplicaDeltas('lastFrameCalls');
  const dtris = perReplicaDeltas('lastFrameTris');
  const dfps = perReplicaDeltas('fps_mean');
  return {
    id: e.id, kind: e.kind, label: e.label, enforceable: e.enforceable, n: rs.length,
    groups: mean(f('hidden').map((h) => h.flippedGroupsOrMeshes)),
    drawables: mean(f('hidden').map((h) => h.drawablesHidden)),
    structTris: mean(f('hidden').map((h) => h.trisRemovedStructural)),
    fps: mean(fps), fpsMin: fps.length ? Math.min(...fps) : null, fpsMax: fps.length ? Math.max(...fps) : null,
    samples: f('fps_samples').join('/'),
    dFps: mean(dfps), dCalls: mean(dcalls), dTris: mean(dtris),
    layers: mean(f('coverage').map((c) => c.coverageTotal)),
    dLayers: e.rows.map(({ t, r }) => { const b0 = (t.rungs || []).find((x) => x.kind === 'baseline'); return r.coverage && b0.coverage ? r.coverage.coverageTotal - b0.coverage.coverageTotal : null; }).filter((v) => v != null).reduce((a2, b2, i2, arr) => arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null, null),
    p95: mean(f('frame_ms').map((m) => m.p95)), pct: mean(f('frame_ms').map((m) => m.pctOver250_max)),
    mpx: mean(f('effectiveMpx')),
  };
};
const rows = ids.map((id) => agg(byId.get(id)));
const cats = rows.filter((x) => x.kind === 'category' || x.kind === 'decisive');
const anchorRow = rows.find((x) => x.id === 'C_allbg');
const bRow = rows.find((x) => x.id === base.id);

const head = arts[0].t;
console.log(`<!-- build ${head.build?.sha?.slice(0, 12)} · ${head.build?.branch} · dirty=${head.build?.worktree_dirty} · bundle ${rows.length ? (head.rungs[0]?.bundle ?? head.asserts[0]?.bundle) : '?'} · env ${head.build?.env_kind} · snapshots ${(head.asserts || []).length ? '' : ''} -->`);
for (const { t, file } of arts) {
  console.log(`| artifact | ok | admissible | env_kind | sha | sandbox | bundle | tier | buf | mpx | samples/rung |`);
  console.log(`|---|---|---|---|---|---|---|---|---|---|---|`);
  const a0 = (t.asserts || [])[0] || {};
  console.log(`| ${file.split('/').slice(-2).join('/')} | ${t.ok} | ${t.admissible_for_fps} | ${t.build?.env_kind} | ${(t.build?.sha || '').slice(0, 12)} | ${t.build?.sandbox_id} | ${a0.bundle} | ${a0.tier} | ${(a0.buf || []).join('×')} | ${t.rungs?.[0]?.effectiveMpx} | ${t.rungs?.[0]?.fps_samples?.length} |`);
}
console.log('');
console.log(`| rung | enforced | obj / drawables hidden | structural tris removed | Δ calls (measured) | Δ tris (measured) | Δ layers/px | fps per replica | Δfps | p95 ms | %>250ms |`);
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(`| **${r.id}** ${r.label} | ${r.enforceable ? 'yes' : '*n/a*'} | ${md(r.groups, 0)} / ${md(r.drawables, 0)} | ${md(r.structTris, 0)} | ${sgn(r.dCalls)} | ${sgn(r.dTris)} | ${sgn(r.dLayers, 2)} | ${md(r.fps, 1)} (${r.samples}) | ${sgn(r.dFps)} | ${md(r.p95, 1)} | ${md(r.pct, 1)} |`);
}
console.log('');
if (bRow && anchorRow) {
  const gain = (anchorRow.fps ?? 0) - (bRow.fps ?? 0);
  console.log(`anchor gain (sky+river+dressing+forma): ${sgn(gain)} fps @${head.floor_locked} (from ${md(bRow.fps, 1)} to ${md(anchorRow.fps, 1)})`);
  const ranked = cats.slice().sort((a, b) => (b.dFps ?? -99) - (a.dFps ?? -99));
  console.log('');
  console.log('| category (hidden alone) | Δfps | share of anchor gain | Δcalls | Δtris | verdict |');
  console.log('|---|---|---|---|---|---|');
  for (const c of ranked) {
    const share = Math.abs(gain) >= 0.5 ? Math.round((c.dFps ?? 0) / gain * 100) : null;
    const verdict = c.dFps == null ? 'no data' : Math.abs(c.dFps) <= 0.4 ? 'inside noise' : c.dFps > 0 ? 'cost centre' : 'cost ADDED (impossible; suspect)';
    console.log(`| ${c.label} | ${sgn(c.dFps)} | ${share == null ? '—' : share + '%'} | ${sgn(c.dCalls)} | ${sgn(c.dTris)} | ${verdict} |`);
  }
  const dec = ranked.filter((c) => c.kind === 'decisive');
  const dsum = dec.reduce((s, x) => s + (x.dFps || 0), 0);
  console.log('');
  console.log(`decisive pair (abbey chunks + terrain) Δfps sum = ${sgn(dsum)}; share of anchor = ${Math.abs(gain) >= 0.5 ? Math.round(dsum / gain * 100) + '%' : 'n/a (anchor inside noise)'}`);
  console.log(`replica noise band from the two baseline rungs: ${arts.map((a) => (a.t.decomposition?.fps_noise_band_from_repeat_rung?.spread ?? '?')).join(', ')}`);
}

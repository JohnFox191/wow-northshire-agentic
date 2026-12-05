#!/usr/bin/env node
// mktable.cjs — render a fps_local telemetry.json into a markdown scene×condition table.
// Usage: node mktable.cjs <telemetry.json>
const fs = require('fs');
const t = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const R = t.results || {};
const scenes = [];
for (const k of Object.keys(R)) { const s = k.split('/')[0]; if (!scenes.includes(s)) scenes.push(s); }
const conds = [];
for (const k of Object.keys(R)) { const c = k.split('/')[1]; if (!conds.includes(c)) conds.push(c); }
const g = (k, path) => { const r = R[k]; if (!r) return ''; try { return path.reduce((o, p) => (o == null ? o : o[p]), r); } catch { return ''; } };
let out = '| scene | ' + conds.join(' | ') + ' |\n';
out += '|---|' + conds.map(() => '---|').join('') + '\n';
const row = (label, fn) => `| **${label}** | ` + conds.map((c) => scenes.map((s) => fn(`${s}/${c}`, s)).join(' · ') + ' |');
// One block of rows.
const rows = [];
rows.push(['fps', (k) => g(k, ['fps'])]);
rows.push(['p50 ms', (k) => g(k, ['frame_ms', 'p50'])]);
rows.push(['draws', (k) => g(k, ['renderer_info', 'calls'])]);
rows.push(['fps/Mpix', (k) => g(k, ['fps_per_mpix'])]);
for (const [label, fn] of rows) {
  out += `| ${label} | ` + conds.map((c) => scenes.map((s) => fn(`${s}/${c}`)).join(' · ')).join(' | ') + ' |\n';
}
// header scene order line
out = `Scenes: ${scenes.join(', ')}\n\n` + out;
const gate = t.merge_gate ? `\nmerge_gate: worst=${t.merge_gate.worst_sample_fps} pass=${t.merge_gate.pass}\n` : '';
console.log(out + gate);

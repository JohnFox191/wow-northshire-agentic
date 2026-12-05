'use strict';
/**
 * evidence.cjs — findings registry, video encoding, contact sheets, telemetry + report writers.
 * Everything here is honest bookkeeping over artifacts that were really captured; nothing is
 * synthesised when a capture failed (it is recorded as a finding instead).
 */
const fs = require('node:fs');
const path = require('node:path');
const { runShell, imageMetrics, bytesOf, humanSize, ffprobe, mkdirp, writeJson, clamp } = require('./util.cjs');

const SEVERITY_ORDER = ['P0', 'P1', 'P2'];

class Findings {
  constructor(log = console.log) {
    this.items = [];
    this.index = new Map();
    this.log = log;
  }

  /** @param {'P0'|'P1'|'P2'|'auto'} sev */
  add(sev, id, title, detail = '', evidence = null) {
    if (sev === 'auto') sev = /missing|crash|cannot|failed|broken|unavailable/i.test(title + id) ? 'P1' : 'P2';
    const severity = SEVERITY_ORDER.includes(sev) ? sev : 'P2';
    if (this.index.has(id)) {
      const it = this.index.get(id);
      it.count++;
      if (SEVERITY_ORDER.indexOf(severity) < SEVERITY_ORDER.indexOf(it.severity)) it.severity = severity;
      if (detail && !it.details.includes(detail)) it.details.push(detail);
      return it;
    }
    const item = {
      severity,
      id,
      title,
      detail: String(detail || '').slice(0, 2000),
      details: detail ? [String(detail).slice(0, 1500)] : [],
      evidence: evidence == null ? null : safeObj(evidence),
      count: 1,
      at: new Date().toISOString().slice(11, 19),
    };
    this.items.push(item);
    this.index.set(id, item);
    this.log(`FINDING [${severity}] ${id} — ${title}${detail ? ` (${String(detail).slice(0, 160)})` : ''}`);
    return item;
  }

  /** Positive evidence is just as valuable: record "this worked" for the report. */
  pass(id, title, detail = '') {
    this.passes = this.passes || [];
    this.passes.push({ id, title, detail: String(detail || '').slice(0, 600) });
    this.log(`PASS     ${id} — ${title}${detail ? ` (${String(detail).slice(0, 160)})` : ''}`);
  }

  has(id) {
    return this.index.has(id);
  }
  get(id) {
    return this.index.get(id);
  }
  ids() {
    return this.items.map((i) => i.id);
  }
  count(sev) {
    return this.items.filter((i) => i.severity === sev).length;
  }
  bySeverity(sev) {
    return this.items.filter((i) => i.severity === sev);
  }
}

function safeObj(v) {
  try {
    return JSON.parse(JSON.stringify(v));
  } catch {
    return String(v);
  }
}

/**
 * Encode <outDir>/frames/f####.jpg into playtest.mp4 at the REAL capture rate.
 * crf escalation per the skill: 28 → 30 → 34 until under maxMB.
 */
function encodeVideo({ outDir, frames, log, minFps = 4, maxFps = 20, maxMB = 10, spanSec = null }) {
  const framesDir = path.join(outDir, 'frames');
  const out = path.join(outDir, 'playtest.mp4');
  const count = fs.existsSync(framesDir) ? fs.readdirSync(framesDir).filter((f) => /^f\d{4}\.jpg$/.test(f)).length : 0;
  if (!count) {
    log('video: no screencast frames — skipping encode (recorded as finding by caller)');
    return { ok: false, reason: 'no-frames', frames: 0 };
  }
  let seconds = spanSec;
  if ((!seconds || !Number.isFinite(seconds)) && frames && frames.length > 1) {
    seconds = frames[frames.length - 1].docT - frames[0].docT;
  }
  let fps = seconds && seconds > 0.5 ? count / seconds : 0;
  if (!fps) fps = 8; // fallback if timestamps are unusable; noted in telemetry
  fps = clamp(Math.round(fps * 10) / 10, minFps, maxFps);
  log(`video: ${count} frames / ${(seconds || 0).toFixed(1)}s → encoding at ${fps} fps (clamped ${minFps}–${maxFps})`);

  let last = null;
  for (const crf of [28, 30, 34]) {
    const cmd =
      `ffmpeg -y -framerate ${fps} -i ${JSON.stringify(path.join(framesDir, 'f%04d.jpg'))} ` +
      `-c:v libx264 -crf ${crf} -preset veryfast -pix_fmt yuv420p -movflags +faststart ${JSON.stringify(out)}`;
    const r = runShell(cmd, { timeout: 300000 });
    if (!r.ok) {
      log(`video: ffmpeg crf ${crf} failed: ${r.stderr.split('\n').slice(-3).join(' / ')}`);
      last = { ok: false, reason: 'ffmpeg-failed', crf, stderr: r.stderr.split('\n').slice(-6).join('\n'), frames: count, fps };
      continue;
    }
    const size = bytesOf(out);
    const probe = ffprobe(out);
    const dur = probe && probe.format ? Number(probe.format.duration) : null;
    last = { ok: true, crf, fps, frames: count, bytes: size, human: humanSize(size), durationSec: dur, captureSeconds: seconds ? +seconds.toFixed(1) : null };
    log(`video: encoded crf ${crf} → ${humanSize(size)} (${dur ? dur.toFixed(1) + 's' : '?'} of playback)`);
    if (size <= maxMB * 1024 * 1024) break;
    log(`video: over ${maxMB} MB budget — escalating crf`);
  }
  return last;
}

/**
 * contact_sheet.jpg = labelled key-moment shots on top, a sampled screencast strip below.
 * Also leaves contact_sheet_shots.jpg + frame_strip.jpg for close inspection.
 */
function buildContactSheet({ outDir, shots, title, log, maxStripTiles = 24, stripTile = '320x180' }) {
  const named = (shots || []).filter((s) => s && s.file && fs.existsSync(s.file));
  if (!named.length) {
    log('contact sheet: no shots available');
    return { ok: false, reason: 'no-shots' };
  }
  const sheetShots = path.join(outDir, 'contact_sheet_shots.jpg');
  const cols = named.length <= 3 ? 2 : 3;
  const labelShots = `-label '%t'`;
  const cmd1 =
    `montage ${named.map((s) => JSON.stringify(s.file)).join(' ')} ${labelShots} ` +
    `-tile ${cols}x${Math.ceil(named.length / cols)} -geometry 620x349+8+8 -background '#14100c' ` +
    `-font DejaVu-Sans -pointsize 22 -fill '#f0e6c8' -title ${JSON.stringify(title || 'key moments')} ${JSON.stringify(sheetShots)}`;
  const r1 = runShell(cmd1, { timeout: 120000 });
  if (!r1.ok) log(`contact sheet: shots montage failed: ${r1.stderr.split('\n').slice(-2).join(' / ')}`);

  // frame strip: every Nth screencast frame
  const framesDir = path.join(outDir, 'frames');
  let strip = null;
  let step = 0;
  if (fs.existsSync(framesDir)) {
    const all = fs.readdirSync(framesDir).filter((f) => /^f\d{4}\.jpg$/.test(f)).sort();
    if (all.length >= 6) {
      step = Math.max(1, Math.ceil(all.length / maxStripTiles));
      const picked = all.filter((_, i) => i % step === 0).slice(0, maxStripTiles).map((f) => JSON.stringify(path.join(framesDir, f)));
      const stripCols = 8;
      const cmd2 =
        `montage ${picked.join(' ')} -label '%t' -tile ${stripCols}x${Math.ceil(picked.length / stripCols)} ` +
        `-geometry ${stripTile}+4+4 -background '#14100c' -font DejaVu-Sans -pointsize 16 -fill '#9aa7b5' ${JSON.stringify(path.join(outDir, 'frame_strip.jpg'))}`;
      const r2 = runShell(cmd2, { timeout: 120000 });
      if (r2.ok) strip = path.join(outDir, 'frame_strip.jpg');
      else log(`contact sheet: frame strip failed: ${r2.stderr.split('\n').slice(-2).join(' / ')}`);
    }
  }

  const final = path.join(outDir, 'contact_sheet.jpg');
  if (strip && fs.existsSync(sheetShots)) {
    const w = runShell(`identify -format "%w" ${JSON.stringify(sheetShots)}`, { timeout: 30000 });
    const width = w.ok ? w.stdout.trim() : '1900';
    const cmd3 =
      `convert ${JSON.stringify(strip)} -resize ${width}x ${JSON.stringify(path.join(outDir, '_strip_resized.jpg'))} && ` +
      `convert ${JSON.stringify(sheetShots)} ${JSON.stringify(path.join(outDir, '_strip_resized.jpg'))} -background '#14100c' -append ${JSON.stringify(final)}`;
    const r3 = runShell(cmd3, { timeout: 180000 });
    if (!r3.ok) log(`contact sheet: combine failed, falling back to shots sheet (${r3.stderr.split('\n').slice(-2).join(' / ')})`);
    try {
      fs.unlinkSync(path.join(outDir, '_strip_resized.jpg'));
    } catch {}
  }
  if (!fs.existsSync(final) && fs.existsSync(sheetShots)) fs.copyFileSync(sheetShots, final);
  if (!fs.existsSync(final)) return { ok: false, reason: 'montage-failed', stderr: (r1.stderr || '').slice(-500) };

  const size = bytesOf(final);
  if (size > 8 * 1024 * 1024) runShell(`convert ${JSON.stringify(final)} -quality 70 ${JSON.stringify(final)}`, { timeout: 120000 });
  const info = runShell(`identify -format "%wx%h" ${JSON.stringify(final)}`, { timeout: 30000 });
  log(`contact sheet: ${humanSize(bytesOf(final))} ${info.ok ? info.stdout.trim() : ''} (strip step every ${step || '-'} frames)`);
  return { ok: true, file: final, bytes: bytesOf(final), shotsUsed: named.length, stripStep: step };
}

/**
 * Adds REAL ImageMagick metrics to each shot record (TEST_PLAN S4): full-frame gray σ,
 * upper-band σ, sky-band σ and the named colour-pixel oracles the §B/§D tests assert on.
 */
function measureShots(shots, log, { colors = ['terracotta'] } = {}) {
  const { measureShotS4 } = require('./record.cjs');
  for (const s of shots || []) {
    if (!s.file || !fs.existsSync(s.file)) {
      s.metrics = null;
      continue;
    }
    s.metrics = measureShotS4(s.file, s.shotColors && s.shotColors.length ? s.shotColors : colors);
    const m = s.metrics;
    const parts = [];
    if (m.full) parts.push('σ=' + m.full.stddev.toFixed(1), 'mean=' + (m.full.mean * 100).toFixed(0) + '%');
    if (m.sky) parts.push('sky=' + m.sky.stddev.toFixed(1));
    if (m.colors) for (const [k, v] of Object.entries(m.colors)) parts.push(k + '=' + v + 'px');
    log('metrics: ' + s.name + ' ' + parts.join(' '));
  }
  return shots;
}

/** telemetry.json writer (kept tiny; the payload is assembled by the harness). */
function writeTelemetry(outDir, telemetry) {
  const p = writeJson(path.join(outDir, 'telemetry.json'), telemetry);
  return p;
}

module.exports = {
  Findings,
  encodeVideo,
  buildContactSheet,
  measureShots,
  writeTelemetry,
  mkdirp,
};

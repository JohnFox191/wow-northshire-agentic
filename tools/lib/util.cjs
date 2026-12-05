'use strict';
/**
 * util.cjs — tiny shared helpers for the playtest harnesses.
 * Node 22, CommonJS, no deps beyond node:*.
 */
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const T0 = Date.now();

/** Timestamped logger: writes to stdout AND (optionally) a log file. */
function makeLogger(outDir, fileName = 'harness.log') {
  let stream = null;
  let filePath = null;
  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    filePath = path.join(outDir, fileName);
    stream = fs.createWriteStream(filePath, { flags: 'a' });
  }
  const log = (...args) => {
    const el = ((Date.now() - T0) / 1000).toFixed(1).padStart(7, ' ');
    const wall = new Date().toISOString().slice(11, 23);
    const line = `[${wall} +${el}s] ${args
      .map((a) => (typeof a === 'string' ? a : safeStringify(a)))
      .join(' ')}`;
    console.log(line);
    if (stream) stream.write(line + '\n');
  };
  log.file = filePath;
  log.close = () => {
    try {
      stream && stream.end();
    } catch {}
  };
  return log;
}

function safeStringify(v) {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function mkdirp(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

function writeJson(p, obj) {
  mkdirp(path.dirname(p));
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
  return p;
}

function readJsonSafe(p, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

function readTextSafe(p, fallback = '') {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return fallback;
  }
}

/** Run a command with a shell string, capture stdout/stderr. Never throws. */
function runShell(cmd, { timeout = 120000, cwd } = {}) {
  try {
    const out = cp.execSync(cmd, { encoding: 'utf8', timeout, cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, stdout: out, stderr: '' };
  } catch (e) {
    return { ok: false, stdout: e.stdout || '', stderr: (e.stderr || '') + String(e.message || e), code: e.status };
  }
}

/**
 * ImageMagick pixel metrics for a JPEG/PNG. Returns null when the tool is unavailable.
 *
 * SCALE NOTE: `%[fx:standard_deviation]` and `%[fx:mean]` are normalised to 0..1 by ImageMagick,
 * but the TEST_PLAN S4 oracles assert thresholds such as "gray σ > 2", "sky σ > 1.5" and
 * "minimap σ > 5" that are written against the ABSOLUTE 0..255 luminance scale (a real frame is
 * ~38–74, a truly flat/blank frame is ~0). A 0..1 σ can never exceed 1, so comparing it to 2 would
 * fail EVERY real frame. We therefore report `stddev` on the 0..255 scale (raw × 255) so the
 * harness oracles match the plan's intent, and keep `mean` as the 0..1 fraction (the report shows
 * it as a percentage). Verified against ground truth: a flat xc() image → σ=0, the rendered abbey
 * hero shot → σ≈38, the wide valley shot → σ≈74.
 */
function imageMetrics(file, { crop } = {}) {
  const spec = crop ? `-crop ${crop} +repage` : '';
  const cmd = `convert ${JSON.stringify(file)} ${spec} -colorspace Gray -format "%[fx:standard_deviation] %[fx:mean] %w %h" info:`;
  const r = runShell(cmd, { timeout: 20000 });
  if (!r.ok) return null;
  const parts = r.stdout.trim().split(/\s+/);
  const [std, mean, w, h] = parts;
  return {
    stddev: Math.round(Number(std) * 255 * 100) / 100, // 0..255 absolute luminance scale (S4 oracles)
    stddevNorm: Number(std), // raw 0..1 ImageMagick value, kept for reference
    mean: Number(mean), // 0..1 fraction
    width: Number(w),
    height: Number(h),
    crop: crop || null,
  };
}

function bytesOf(p) {
  try {
    return fs.statSync(p).size;
  } catch {
    return 0;
  }
}

function humanSize(b) {
  if (!b && b !== 0) return '?';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}

function ffprobe(file) {
  const r = runShell(
    `ffprobe -v error -show_entries format=duration,size -show_entries stream=nb_frames,width,height,codec_name -of json ${JSON.stringify(file)}`,
    { timeout: 30000 },
  );
  if (!r.ok) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

function gitInfo(cwd) {
  const head = runShell('git rev-parse --short HEAD', { cwd });
  const branch = runShell('git rev-parse --abbrev-ref HEAD', { cwd });
  const dirty = runShell('git status --porcelain', { cwd });
  return {
    commit: head.ok ? head.stdout.trim() : 'unknown',
    branch: branch.ok ? branch.stdout.trim() : 'unknown',
    dirty: dirty.ok ? dirty.stdout.trim().split('\n').filter(Boolean).length : -1,
  };
}

/** Very small argv parser: --key value, --key=value, --flag. */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const body = a.slice(2);
    if (body.includes('=')) {
      const [k, v] = body.split(/=(.*)/s);
      out[k] = v;
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      out[body] = argv[++i];
    } else {
      out[body] = true;
    }
  }
  return out;
}

/** Poll an async predicate. Returns the first truthy value or null on timeout. Never throws. */
async function pollUntil(fn, { timeoutMs = 10000, pollMs = 400, label = '', log = () => {} } = {}) {
  const t0 = Date.now();
  for (;;) {
    let v = null;
    try {
      v = await fn();
    } catch (e) {
      log(`poll ${label} error: ${e && e.message}`);
    }
    if (v) return v;
    if (Date.now() - t0 > timeoutMs) return null;
    await sleep(pollMs);
  }
}

const dist2 = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

// ------------------------------------------------------------------ stats (TEST_PLAN §A3 / S3)
const mean = (a) => (a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Median of a copy (does not mutate). Empty → 0 (callers test .length themselves). */
function median(a) {
  if (!a || !a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

/** Linear-interpolated percentile (p in 0..1). */
function percentile(a, p) {
  if (!a || !a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  const idx = clamp(p, 0, 1) * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

/** Rolling-window FPS over a raw rAF timestamp array (TEST_PLAN T-A3 formula, default 60 frames). */
function rollingFps(timestamps, window = 60) {
  const W = [];
  const t = (timestamps || []).filter((x) => typeof x === 'number' && Number.isFinite(x));
  for (let i = window; i < t.length; i++) {
    const dt = t[i] - t[i - window];
    if (dt > 0) W.push(+((window * 1000) / dt).toFixed(2));
  }
  return W;
}

// ------------------------------------------------------------------ YAML emission helpers
/** Quote a scalar for YAML only when needed; keeps the report readable. */
function yamlScalar(v) {
  if (v === null || v === undefined) return '""';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (s === '') return '""';
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(s) || /: /.test(s) || / #/.test(s) || /["']/.test(s)) {
    return JSON.stringify(s);
  }
  return s;
}

/** Multi-line text as a YAML block scalar with the given indent. */
function yamlBlock(text, indent = 6) {
  const pad = ' '.repeat(indent);
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l, i, arr) => l.trim() !== '' || (i > 0 && i < arr.length - 1));
  if (!lines.length) return '""';
  return '|\n' + lines.map((l) => pad + l).join('\n');
}

function moduleVersion() {
  return 'harness-3d-r2';
}

module.exports = {
  T0,
  mean,
  median,
  percentile,
  rollingFps,
  yamlScalar,
  yamlBlock,
  moduleVersion,
  makeLogger,
  sleep,
  clamp,
  mkdirp,
  writeJson,
  readJsonSafe,
  readTextSafe,
  runShell,
  imageMetrics,
  bytesOf,
  humanSize,
  ffprobe,
  gitInfo,
  parseArgs,
  pollUntil,
  dist2,
  safeStringify,
};

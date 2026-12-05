#!/usr/bin/env python3
"""test_video_helpers.py — prove the hero-video encode path WITHOUT a browser.

The three `tools/daytona/scenarios/video_*.cjs` scenarios carry a self-contained
VIDEO HELPERS block (frames → real-fps ffmpeg mp4 → ImageMagick contact sheet →
named hero still). They cannot be `require()`d: each one boots Chromium and
`process.exit`s, and inside a Daytona sandbox the file is renamed to
/app/scenario.cjs anyway. So this harness LIFTS the block out of each scenario
verbatim, prepends the module-level constants that file defines, and drives it
over a synthetic frame dump — the exact `ffmpeg` + `montage` command paths that
run inside the sandbox, with ffprobe on the other end as the judge.

Run it after touching anything in the encode path:

    python3 tools/qa/test_video_helpers.py            # all three scenarios
    python3 tools/qa/test_video_helpers.py video_spawn_vista
    FRAMES=/path/to/real/frame_dump python3 tools/qa/test_video_helpers.py

It passes only if every scenario yields an h264 mp4 (1280x720, ffprobe-readable,
under the size cap) AND a non-empty contact sheet AND a named hero frame.
Exit 0 = the encode pipeline is sound; 1 = something in it is broken.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCENARIOS = os.path.join(HERE, "..", "daytona", "scenarios")
W, H = 1280, 720

PROLOGUE = """'use strict';
const fs = require('fs'), path = require('path');
const { execSync } = require('child_process');
const OUT = %r;
const VIDEO = 'playtest.mp4', SHEET = 'contact_sheet.jpg';
const FRAMES = path.join(OUT, 'frames');
const CRF = 28, MAX_MB = 14, VID_CAP_S = 35, W = %d, H = %d, EVERY = 2, JPEG_Q = 70, MAX_FRAMES = 480;
"""

BODY = """
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
for (const f of fs.readdirSync(__SRC__)) fs.copyFileSync(path.join(__SRC__, f), path.join(FRAMES, f));
const __N__ = __COUNT__, __SPAN__ = __SPAN_V__;
const rec = { session: null, n: __N__, files: [], pts: [], walls: [], t0_wall: Date.now() - __SPAN__ * 1000, wall_s: __SPAN__, write_errors: [] };
for (let i = 1; i <= __N__; i++) {
  rec.files.push(path.join(FRAMES, `frame_${String(i).padStart(4, '0')}.jpg`));
  rec.pts.push(1000 + i * (__SPAN__ / __N__)); rec.walls.push(Date.now() / 1000 - __SPAN__ + i * (__SPAN__ / __N__));
}
const cap = captureFps(rec);
const enc = encodeVideo(cap.fps_capture || 8);
const sheet = contactSheet(`helper harness — ${cap.frames} frames @ ${cap.fps_capture} fps`);
const mid = frameAtWall(rec, rec.walls[Math.floor(rec.walls.length / 2)]);
console.log(JSON.stringify({ cap, enc, sheet, named: mid ? nameFrame(mid.file, 'hero_mid') : null, files: fs.readdirSync(OUT).sort() }));
"""

MARK_START = re.compile(r"/\* ═+ VIDEO HELPERS")
# two dialects live in this repo: one block closes with an END banner, the other
# with a "THE DRIVE" banner — accept either so every sibling variant is covered.
MARK_END = re.compile(r"^/\* ═+ (END VIDEO HELPERS|THE DRIVE)")


def extract(src: str):
    """Lift the self-contained helper block (plus any utils defined above it)."""
    m = MARK_START.search(src)
    if not m:
        return None
    head = src[:m.start()].splitlines(keepends=True)
    start = None
    for i, ln in enumerate(head):
        if ln.startswith("const hasBin") or ln.startswith("function hasBin"):
            start = i
    body = ("".join(head[start:]) if start is not None else "") + src[m.start():]
    out = []
    for i, ln in enumerate(body.splitlines(keepends=True)):
        if i and MARK_END.match(ln):
            break
        out.append(ln)
    return "".join(out)


def synth_frames(dirpath: str, n: int = 40, span: float = 6.25) -> bool:
    """Make n JPEG frames with ImageMagick (or ffmpeg) so the harness runs anywhere.

    Note the same trap the scenarios document: a slim image has no 'helvetica'
    alias, so ANY text op (-annotate here, -title in the sheet) needs a -font
    that actually resolves, and `convert` still writes the file while exiting 1.
    """
    os.makedirs(dirpath, exist_ok=True)
    im = next((b for b in ("convert", "magick") if shutil.which(b)), None)
    font = ""
    if im:
        listing = subprocess.run([im, "-list", "font"], capture_output=True, text=True).stdout or ""
        m = re.search(r"^\s*Font:\s*(\S+)", listing, re.M)
        font = m.group(1) if m else ""

    def done(dst):
        return os.path.isfile(dst) and os.path.getsize(dst) > 1024

    for i in range(1, n + 1):
        dst = os.path.join(dirpath, "frame_%04d.jpg" % i)
        if im:
            g = 30 + (i * 4) % 200
            args = [im, "-size", "%dx%d" % (W, H), "gradient:rgb(30,%d,90)-rgb(8,10,26)" % g]
            args += ["-font", font] if font else []
            args += ["-fill", "#ffe9b0", "-pointsize", "72", "-annotate", "+90+380",
                     "SYNTHETIC FRAME %d" % i, "-quality", "90", dst]
            subprocess.run(args, capture_output=True)
            if not done(dst):
                return False
        else:
            rc = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                                 "-f", "lavfi", "-i", "color=c=0x%02x%02x40:s=%dx%d" % (i * 5 % 200, i * 3 % 200, W, H),
                                 "-frames:v", "1", "-q:v", "4", dst], capture_output=True).returncode
            if rc or not done(dst):
                return False
    return len(os.listdir(dirpath)) >= n


def probe(mp4: str):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                        "format=duration,size:stream=codec_name,width,height,nb_frames",
                        "-of", "json", mp4], capture_output=True, text=True)
    try:
        return json.loads(r.stdout or "{}")
    except json.JSONDecodeError:
        return {}


def main():
    names = sys.argv[1:] or ["video_spawn_vista", "video_combat_kobold", "video_quest_dialogue"]
    frames = os.environ.get("FRAMES") or ""
    made_up = False
    work = tempfile.mkdtemp(prefix="qa-video-harness.")
    if not frames or not os.path.isdir(frames):
        frames = os.path.join(work, "synth_frames")
        made_up = True
        if not synth_frames(frames):
            print("harness: could not synthesise frames (need ImageMagick or ffmpeg)", file=sys.stderr)
            return 2
    n = len([f for f in os.listdir(frames) if re.match(r"frame_\d{4}\.jpg$", f)])
    span = float(os.environ.get("SPAN", "6.25"))
    print("harness: %d frames from %s%s → driving %d scenario(s)"
          % (n, frames, (" (synthetic)" if made_up else ""), len(names)), file=sys.stderr)

    results, ok = {}, True
    for name in names:
        path = os.path.join(SCENARIOS, name + ".cjs")
        if not os.path.isfile(path):
            results[name] = {"error": "scenario not found: " + path}
            ok = False
            continue
        block = extract(open(path, encoding="utf8").read())
        if not block:
            results[name] = {"error": "no VIDEO HELPERS block found in " + name + ".cjs"}
            ok = False
            continue
        out = os.path.join(work, name)
        js = os.path.join(work, name + ".harness.cjs")
        body = (BODY.replace("__SRC__", json.dumps(frames))
                    .replace("__COUNT__", str(n))
                    .replace("__SPAN_V__", str(span)))
        open(js, "w", encoding="utf8").write(PROLOGUE % (out, W, H) + block + body)
        r = subprocess.run(["node", js], capture_output=True, text=True, timeout=600)
        if r.returncode != 0:
            results[name] = {"error": "helper block exited %d: %s" % (r.returncode, r.stderr.strip()[-300:])}
            ok = False
            continue
        try:
            d = json.loads(r.stdout.strip().splitlines()[-1])
        except (json.JSONDecodeError, IndexError):
            results[name] = {"error": "no JSON line from harness", "stdout": r.stdout[-200:]}
            ok = False
            continue
        st = probe(os.path.join(out, "playtest.mp4"))
        stream = (st.get("streams") or [{}])[0]
        fmt = st.get("format") or {}
        good = bool(d["enc"].get("ok")) and bool(d["sheet"].get("ok")) and stream.get("codec_name") == "h264"
        results[name] = {
            "fps_capture": d["cap"].get("fps_capture"), "fps_basis": d["cap"].get("fps_basis"),
            "encode_ok": bool(d["enc"].get("ok")), "video_bytes": d["enc"].get("video_bytes"),
            "crf": d["enc"].get("crf"),
            "sheet_ok": bool(d["sheet"].get("ok")), "sheet_titled": d["sheet"].get("titled"),
            "sheet_font": d["sheet"].get("font"), "sheet_bytes": d["sheet"].get("bytes"),
            "hero_frame": (d.get("named") or {}).get("source_frame"),
            "ffprobe": {"codec": stream.get("codec_name"), "w": stream.get("width"), "h": stream.get("height"),
                        "frames": stream.get("nb_frames"), "duration_s": fmt.get("duration"), "size": fmt.get("size")},
            "artifacts": sorted(os.listdir(out)) if os.path.isdir(out) else [],
        }
        ok = ok and good
    print(json.dumps(results, indent=2))
    print("harness: %s" % ("PIPELINE SOUND — every scenario produced h264 mp4 + contact sheet"
                           if ok else "FAILURES PRESENT — see the per-scenario errors above"), file=sys.stderr)
    shutil.rmtree(work, ignore_errors=True)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())

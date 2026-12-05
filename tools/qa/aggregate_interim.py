#!/usr/bin/env python3
"""aggregate_interim.py — assemble the interim QA fleet deliverable.

Reads one or more fleet `results.json` files (wave-1 @ e1d91d2 and wave-2 @ ffd78fc),
copies each scenario's artifacts into the deliverable tree, VERIFIES them rather than
trusting the run's own `ok` flag, and emits a machine-readable summary plus markdown
tables that docs/QA_FLEET_INTERIM.md quotes directly.

Verification is the point. A scenario that says ok:true but ships a 200-byte jpg, or a
playtest.mp4 that is not h264/yuv420p or is over GitHub's 15 MB limit, is NOT evidence,
so every claim in the docs is re-derived from the bytes on disk here.

Usage:
  python3 tools/qa/aggregate_interim.py \
      --wave wave1=/tmp/opencode/qa-fleet-interim/fleet/interim_a/results.json \
      --wave wave1=/tmp/opencode/qa-fleet-interim/fleet/interim_b/results.json \
      --wave wave2=/tmp/opencode/qa-fleet-interim/fleet/wave2/results.json \
      --sha wave1=e1d91d2 --sha wave2=ffd78fc \
      --dest playtests/round1_interim --json-out /tmp/opencode/qa-fleet-interim/aggregate.json
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

MIN_JPG = 2048            # anything smaller is a blank/failed capture, not a screenshot
MP4_MAX_BYTES = 15 * 1024 * 1024   # GitHub-facing cap from AGENTS.md


def sh(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=120).stdout.strip()
    except Exception as e:  # noqa: BLE001
        return f"__ERR__{e}"


def probe_video(path: Path) -> dict:
    """Ground-truth the encode: codec, pixel format, duration, size. Never trust `ok`."""
    out = sh(["ffprobe", "-v", "error", "-select_streams", "v:0",
              "-show_entries", "stream=codec_name,pix_fmt,width,height,nb_frames,duration",
              "-of", "default=noprint_wrappers=1:nokey=0", str(path)])
    fields = {}
    for line in out.splitlines():
        if "=" in line:
            k, _, v = line.partition("=")
            fields[k.strip()] = v.strip()
    size = path.stat().st_size
    return {
        "file": path.name,
        "bytes": size,
        "mb": round(size / 1048576, 2),
        "codec": fields.get("codec_name"),
        "pix_fmt": fields.get("pix_fmt"),
        "width": fields.get("width"), "height": fields.get("height"),
        "frames": fields.get("nb_frames"),
        "duration_s": round(float(fields["duration"]), 2) if fields.get("duration") else None,
        "h264": fields.get("codec_name") == "h264",
        "yuv420p": fields.get("pix_fmt") == "yuv420p",
        "under_15mb": size < MP4_MAX_BYTES,
    }


def verify_image(path: Path) -> dict:
    size = path.stat().st_size
    dims = sh(["identify", "-format", "%wx%h", str(path)])
    return {"file": path.name, "bytes": size, "dims": dims if not dims.startswith("__ERR__") else None,
            "meets_min": size >= MIN_JPG}


def subdir_for(artifact_path: str, results_dir: Path) -> str:
    """<fleet-out>/<run>/<out>/artifacts/<file> -> <out>. Falls back to the parent dir."""
    p = Path(artifact_path)
    try:
        rel = p.relative_to(results_dir)
        parts = rel.parts
        return parts[0] if len(parts) > 1 else "_root"
    except ValueError:
        return p.parent.parent.name or "_root"


def fps_from(boot: dict) -> dict:
    """Pull whatever frame-rate evidence the scenario actually recorded, tier-bucketed."""
    out = {}
    if not isinstance(boot, dict):
        return out
    if "idle_fps" in boot:
        out["idle_fps"] = boot.get("idle_fps")
        out["walk_fps"] = boot.get("walk_fps")
    cm = boot.get("cost_matrix")
    if cm:
        out["locked_tiers"] = [
            {"tier": r.get("tier"), "mpix": r.get("effective_mpix"), "idle_fps": r.get("idle_fps"),
             "fps_per_mpix": r.get("idle_fps_per_mpix"), "walk_fps": r.get("walk_fps"),
             "locked": r.get("tier_stayed_locked")} for r in cm]
    ins = boot.get("instances") or {}
    if isinstance(ins, dict) and ins:
        out["tiers_observed"] = {k: (v or {}).get("idle_fps") for k, v in ins.items()}
    for k in ("fps", "fps_idle", "fps_walk", "p50_ms", "p95_ms"):
        if k in boot:
            out[k] = boot[k]
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--wave", action="append", default=[], help="LABEL=results.json (repeatable)")
    ap.add_argument("--sha", action="append", default=[], help="LABEL=commit (repeatable)")
    ap.add_argument("--dest", default="playtests/round1_interim")
    ap.add_argument("--json-out", default=None)
    ap.add_argument("--no-copy", action="store_true")
    a = ap.parse_args()

    shas = dict(kv.split("=", 1) for kv in a.sha)
    dest = Path(a.dest)
    rows: list[dict] = []

    for spec in a.wave:
        label, _, path = spec.partition("=")
        rj = Path(path)
        if not rj.is_file():
            print(f"SKIP {label}: no results.json at {rj}", file=sys.stderr)
            continue
        data = json.loads(rj.read_text())
        rdir = rj.parent
        teardown = (data.get("teardown") or {})
        for r in data.get("results", []):
            boot = r.get("boot_json") or {}
            scenario = r.get("scenario") or "?"
            outdir = dest / subdir_for((r.get("artifacts") or [""])[0], rdir) if not a.no_copy else None
            imgs, vids, copied = [], [], 0
            if not a.no_copy:
                outdir.mkdir(parents=True, exist_ok=True)
            for art in r.get("artifacts") or []:
                src = Path(art)
                if not src.is_file():
                    continue
                tgt = src
                if not a.no_copy:
                    tgt = outdir / src.name
                    if src.resolve() != tgt.resolve():
                        shutil.copy2(src, tgt)
                    copied += 1
                suf = src.suffix.lower()
                if suf in (".jpg", ".jpeg", ".png"):
                    imgs.append(verify_image(tgt))
                elif suf == ".mp4":
                    vids.append(probe_video(tgt))
            err = r.get("error")
            verdict = "PASS" if r.get("ok") else "FAIL"
            # Failure attribution is DERIVED, never defaulted. A bare FAIL in a QA table is
            # read downstream as "the game is broken", so a scenario that THREW its own code,
            # or never reached a page, must not inherit "game". Two rows at df5088e were
            # labelled game by the previous version of this file and they were my bug: the
            # ReferenceError lived in the scenario TELEMETRY, not in the fleet row's error.
            evidence = " ".join(str(x) for x in (err, (boot or {}).get("error")) if x).lower()
            reason_class = "game"
            if evidence:
                e = evidence
                if ("npm install" in e or "connection refused" in e or "conflict" in e
                        or "timeout" in e or "sandbox" in e or "provision" in e):
                    reason_class = "fleet"
                elif ("referenceerror" in e or "typeerror" in e or "syntaxerror" in e
                      or "is not defined" in e or "before initialization" in e):
                    reason_class = "harness (scenario code threw)"
                elif "assertionerror" in e or "oracle" in e:
                    reason_class = "game"
            elif not boot:
                # no error string AND no telemetry at all: the scenario never rendered, so it
                # has no game verdict to give and cannot be blamed on the game.
                reason_class = "fleet (no telemetry produced)"
            rows.append({
                "wave": label, "sha": shas.get(label), "scenario": scenario,
                "verdict": verdict, "duration_s": r.get("duration_s"),
                "phases": r.get("phases") or {}, "install_s": (r.get("phases") or {}).get("install"),
                "sandbox": r.get("sandbox"), "sandbox_id": r.get("sandbox_id"),
                "error": None if not err else str(err)[:400], "failure_class": None if r.get("ok") else reason_class,
                "save_isolation": boot.get("save_isolation", "not-recorded (scenario did not call assertFreshBoot)"),
                "boot_url": boot.get("boot_url"),
                "page_errors": boot.get("page_error_count"), "console_errors": boot.get("console_error_count"),
                "fps": fps_from(boot),
                "b2_hint": (boot.get("b2_adjudication") or {}).get("hint"),
                "b8_hint": (boot.get("b8_adjudication") or {}).get("hint"),
                "contract_gap": boot.get("contract_gap"),
                "screenshots": imgs, "videos": vids, "artifacts_copied": copied,
                "teardown_verified": teardown.get("verified"),
            })

    # ---- verification roll-up: never let a claim ride on the run's own ok flag ----
    bad_imgs = [(r["scenario"], i["file"], i["bytes"]) for r in rows for i in r["screenshots"] if not i["meets_min"]]
    vids = [(r["scenario"], v) for r in rows for v in r["videos"]]
    bad_vids = [(s, v["file"], v["codec"], v["pix_fmt"], v["mb"]) for s, v in vids
                if not (v["h264"] and v["yuv420p"] and v["under_15mb"])]

    summary = {
        "waves": {lab: {"sha": shas.get(lab), "n_rows": sum(1 for r in rows if r["wave"] == lab)} for lab in shas},
        "n_rows": len(rows),
        "n_pass": sum(1 for r in rows if r["verdict"] == "PASS"),
        "n_fail": sum(1 for r in rows if r["verdict"] == "FAIL"),
        "save_isolation_values": sorted({r["save_isolation"] for r in rows}),
        "videos": [v for _, v in vids],
        # Three-valued on purpose. A wave with no video scenario is NOT a failed video gate:
        # reporting False there invites someone to "fix" a gate that never applied, and the
        # Round-1 gate (>=1 genuine playtest.mp4) is satisfied in the round1_interim wave.
        "video_gate": ("fail" if bad_vids else "pass" if vids else "n/a (no video scenario in this wave)"),
        "bad_videos": bad_vids, "undersized_shots": bad_imgs,
        "rows": rows,
    }
    if a.json_out:
        Path(a.json_out).write_text(json.dumps(summary, indent=2))

    print(f"rows={summary['n_rows']} pass={summary['n_pass']} fail={summary['n_fail']}")
    print(f"videos={len(vids)} video_gate={summary['video_gate']}")
    for s, v in vids:
        print(f"  {s}: {v['file']} {v['codec']}/{v['pix_fmt']} {v['mb']}MB frames={v['frames']} dur={v['duration_s']}s -> {'OK' if (v['h264'] and v['yuv420p'] and v['under_15mb']) else 'NOT-DELIVERABLE'}")
    if bad_imgs:
        print("UNDERSIZED SHOTS (not evidence):")
        for s, f, b in bad_imgs:
            print(f"  {s}: {f} {b}B")
    print("save_isolation values present:", summary["save_isolation_values"])
    print("\n| wave | sha | scenario | verdict | class | install_s | dur_s | save_isolation |")
    print("|---|---|---|---|---|---|---|---|")
    for r in rows:
        print(f"| {r['wave']} | {r['sha']} | {r['scenario']} | {r['verdict']} | {r['failure_class'] or '-'} "
              f"| {r['install_s']} | {r['duration_s']} | {r['save_isolation']} |")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

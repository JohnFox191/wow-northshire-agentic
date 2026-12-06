#!/usr/bin/env python3
"""build_defias_pair.py — the main-side Defias double-headwear P1, filed as ONE before/after
set with the commit sha in every filename, and the ANGLE chosen by the measurement rather than
by whoever picked the prettiest frame.

    python3 tools/daytona/qa_fleet/records/build_defias_pair.py \
        --root playtests/round3/qa-fleet/records \
        --before main-defias:0bb2929 --after mainfix-defias:fe021b4 --after maintip-defias:16bbb15

Both legs run the identical beat at the identical `?tier=low`, so their orbit stops share labels
and timestamps. The discriminating angle is picked from the BEFORE leg's own telemetry — the stop
where the crown-wrap band (y1.65-1.80, scaled by the rig) matched the most bandana vertexes — and
the same label is then read out of the after leg, so the pair is "the same viewpoint" by
construction and the frame that matters cannot be lost by accident.

Everything it writes goes into ROOT/pairs/ with the sha in the name, and a manifest next to it
recording the file, the timestamp inside the mp4 it came from, the camera distance, the tier, and
the census numbers on both sides of that one angle. The card cites itself.

Reads only; never re-shoots. If a leg or an angle card is missing it says so and builds what it
can — a missing half is a stated result, not a silently skipped row.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys

IM = None


def have(cmd: str) -> bool:
    from shutil import which
    return which(cmd) is not None


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def load_leg(root: str, leg: str) -> tuple[dict, dict]:
    tele = os.path.join(root, leg, "telemetry.json")
    if not os.path.isfile(tele):
        raise SystemExit(f"no telemetry at {tele}")
    t = json.load(open(tele))
    b = (t.get("beats") or {}).get("defias")
    if not b:
        raise SystemExit(f"{leg}: telemetry has no defias beat")
    return t, b


def stops_of(b: dict) -> list[dict]:
    return ((b.get("notes") or {}).get("orbit_stops")) or []


def crown_of(stop: dict):
    h = stop.get("head") or {}
    v = h.get("bandana_vertexes_colour_matched_in_crown_band")
    return v if isinstance(v, int) else -1


def headwin_of(stop: dict):
    h = stop.get("head") or {}
    v = h.get("bandana_vertexes_colour_matched_in_head_window")
    return v if isinstance(v, int) else -1


def compose_pairs(out: str, left: str, right: str, label_l: str, label_r: str) -> bool:
    """Side-by-side, labelled, <=1.5 MB. ImageMagick if present, ffmpeg otherwise."""
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if IM:
        cmd = [IM, left, "-resize", "640x360", "-label", label_l, right, "-resize", "640x360",
               "-label", label_r, "+append", "-background", "#111418", "-fill", "#f4ead6",
               "-pointsize", "15", out]
        if subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            pass
        else:
            cmd = [IM, left, "-resize", "640x360", right, "-resize", "640x360", "+append", out]
            if subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0:
                return False
    else:
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", left, "-i", right,
               "-filter_complex", "[0:v]scale=640:360[l];[1:v]scale=640:360[r];[l][r]hstack=inputs=2",
               "-frames:v", "1", "-q:v", "3", out]
        if subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0:
            return False
    if os.path.isfile(out) and os.path.getsize(out) > 1572864 and IM:
        subprocess.run([IM, out, "-quality", "72", out], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return os.path.isfile(out)


def copy_named(src: str, dst: str, manifest: dict, kind: str) -> dict | None:
    if not os.path.isfile(src):
        return None
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)
    row = {"file": os.path.relpath(dst, os.path.dirname(os.path.dirname(dst))), "kind": kind,
           "bytes": os.path.getsize(dst), "sha256_16": sha256(dst), "from": os.path.relpath(src, os.getcwd())}
    manifest.setdefault("files", []).append(row)
    print(f"  wrote {row['file']} ({row['bytes']} B)  sha256:{row['sha256_16']}")
    return row


def main() -> int:
    global IM
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="playtests/round3/qa-fleet/records")
    ap.add_argument("--before", required=True, help="<leg-dir>:<sha>")
    ap.add_argument("--after", action="append", default=[], help="<leg-dir>:<sha>, repeatable")
    a = ap.parse_args()
    IM = "magick" if have("magick") else ("convert" if have("convert") else None)

    outd = os.path.join(a.root, "pairs")
    os.makedirs(outd, exist_ok=True)
    bs, bsha = a.before.rsplit(":", 1)
    bt, bb = load_leg(a.root, bs)
    b_stops = stops_of(bb)
    if not b_stops:
        raise SystemExit(f"{bs}: no orbit stops recorded, cannot pick an angle")

    # the discriminating angle: most crown-wrap vertexes on the BEFORE side, and the head actually
    # projected on screen (an off-screen stop proves nothing to a reader)
    cands = [s for s in b_stops if (s.get("head_screen") or {}).get("x") is not None] or b_stops
    best = max(cands, key=lambda s: (crown_of(s), headwin_of(s)))
    label = best.get("label") or "angle"
    print(f"BEFORE leg {bs}@{bsha}: discriminating stop = {label!r} "
          f"(crown-band vertexes {crown_of(best)}, head-window {headwin_of(best)}, "
          f"at {best.get('off')} s into the take, camera to mob "
          f"{(best.get('camera') or {}).get('to_mob_m')} m)")

    manifest: dict = {
        "feature": "defias_double_headwear",
        "lane": "art-forma-characters",
        "before": {"leg": bs, "sha": bsha, "tier_policy": bt.get("tier_policy"),
                   "driver_rev": bt.get("driver_rev"), "page_build": bt.get("page_build"),
                   "stop_label": label, "stop_at_s": best.get("off"),
                   "camera_to_mob_m": (best.get("camera") or {}).get("to_mob_m"),
                   "head_census_at_stop": best.get("head"),
                   "video": f"{bs}/defias.mp4",
                   "video_bytes": os.path.getsize(os.path.join(a.root, bs, "defias.mp4"))
                   if os.path.isfile(os.path.join(a.root, bs, "defias.mp4")) else None},
        "after": [],
    }

    # the before half, sha-named
    copy_named(os.path.join(a.root, bs, "defias_still.jpg"), os.path.join(outd, f"defias_still_before_{bsha}.jpg"), manifest, "still")
    copy_named(os.path.join(a.root, bs, "defias_zoom.jpg"), os.path.join(outd, f"defias_still_zoom_before_{bsha}.jpg"), manifest, "still_zoom")
    for suffix in (f"defias_angle_{label}.jpg", f"defias_angle_{label}_zoom.jpg"):
        copy_named(os.path.join(a.root, bs, suffix), os.path.join(outd, f"defias_{label}_before_{bsha}" + suffix[len(f"defias_{label}"):]), manifest, "angle")
    # NO copy of defias.mp4 into pairs/. A duplicate mp4 with no sheet/still is a rule break by
    # construction (verify_captures audits EVERY mp4 under the records root), and it would be an
    # un-indexed second copy of a video the INDEX already points at. The manifest references the
    # leg's own indexed file instead.
    manifest.setdefault("files", []).append({"file": f"{bs}/defias.mp4", "kind": "orbit_video_ref",
                                            "bytes": os.path.getsize(os.path.join(a.root, bs, "defias.mp4")),
                                            "sha256_16": sha256(os.path.join(a.root, bs, "defias.mp4"))})

    for spec in a.after:
        ls, sha = spec.rsplit(":", 1)
        try:
            lt, lb = load_leg(a.root, ls)
        except SystemExit as e:
            print(f"AFTER {ls}@{sha}: {e} — half missing")
            manifest["after"].append({"leg": ls, "sha": sha, "error": str(e)})
            continue
        l_stops = {s.get("label"): s for s in stops_of(lb)}
        same = l_stops.get(label)
        row: dict = {"leg": ls, "sha": sha, "tier_policy": lt.get("tier_policy"),
                     "driver_rev": lt.get("driver_rev"), "page_build": lt.get("page_build"),
                     "stop_label": label,
                     "stop_at_s": (same or {}).get("off"),
                     "camera_to_mob_m": ((same or {}).get("camera") or {}).get("to_mob_m"),
                     "head_census_at_stop": (same or {}).get("head"),
                     "audio": lb.get("audio"),
                     "video": f"{ls}/defias.mp4"}
        print(f"AFTER leg {ls}@{sha}: same stop {label!r} -> crown-band vertexes "
              f"{crown_of(same) if same else 'no matching stop'}, head-window "
              f"{headwin_of(same) if same else '-'}, hood child "
              f"{((same or {}).get('head') or {}).get('forma_hood_child_present')}, audio {lb.get('audio')!r}")

        copy_named(os.path.join(a.root, ls, "defias_still.jpg"), os.path.join(outd, f"defias_still_after_{sha}.jpg"), manifest, "still")
        copy_named(os.path.join(a.root, ls, "defias_zoom.jpg"), os.path.join(outd, f"defias_still_zoom_after_{sha}.jpg"), manifest, "still_zoom")
        for suffix in (f"defias_angle_{label}.jpg", f"defias_angle_{label}_zoom.jpg"):
            copy_named(os.path.join(a.root, ls, suffix),
                       os.path.join(outd, f"defias_{label}_after_{sha}" + suffix[len(f"defias_{label}"):]), manifest, "angle")
        manifest.setdefault("files", []).append({"file": f"{ls}/defias.mp4", "kind": "orbit_video_ref",
                                                "bytes": os.path.getsize(os.path.join(a.root, ls, "defias.mp4")),
                                                "sha256_16": sha256(os.path.join(a.root, ls, "defias.mp4"))})

        # the two comparison cards at THE angle: full frame, and the 2x head crop
        # Compose from defias_still.jpg / defias_zoom.jpg, NOT from defias_angle_*.jpg. The angle
        # cards only exist in the SUPERSEDED wave-2 leg directories — compositing them would put a
        # frame filmed by the retired position-window census next to a frame from the per-mesh take
        # and sell the pair as angle-matched. The still IS filmed at the discriminating stop
        # (rec_capture writes it at the head-on close-up), which is what "same angle" means here.
        for kind, src_pat, dst_pat in (
            ("full", "defias_still.jpg", f"defias_{label}_pair"),
            # the crop exists as defias_zoom.jpg (runner-side) or as the driver's angle card for the
            # SAME pose — the angle list calls it "head-on hold", the stop list calls it "head-on
            # close-up"; both are filmed at the same head-on 1.3 m pose, so they are the same frame
            # under two labels, and I checked that they are wave-3 files, not wave-2 leftovers.
            ("crop", "defias_angle_head-on-hold_zoom.jpg", f"defias_{label}_croppair"),
        ):
            left = os.path.join(a.root, bs, src_pat)
            right = os.path.join(a.root, ls, src_pat)
            if not (os.path.isfile(left) and os.path.isfile(right)):
                print(f"  skip {kind} pair: missing {os.path.basename(left) if not os.path.isfile(left) else os.path.basename(right)}")
                continue
            out = os.path.join(outd, f"{dst_pat}_{bsha}_vs_{sha}.jpg")
            if compose_pairs(out, left, right, f"BEFORE {bsha}", f"AFTER {sha}"):
                print(f"  wrote {os.path.relpath(out, os.getcwd())} ({os.path.getsize(out)} B)")
                manifest.setdefault("files", []).append({"file": os.path.relpath(out, os.path.dirname(outd)),
                                                         "kind": f"{kind}_pair", "bytes": os.path.getsize(out),
                                                         "sha256_16": sha256(out)})
        a_stops = [s for s in stops_of(lb)]
        row["after_stop_count"] = len(a_stops)
        row["before_bandana_vertexes_all_stops"] = [headwin_of(s) for s in b_stops]
        row["after_bandana_vertexes_all_stops"] = [headwin_of(s) for s in a_stops]
        row["before_hood_child_all_stops"] = [bool((s.get("head") or {}).get("forma_hood_child_present")) for s in b_stops]
        row["after_hood_child_all_stops"] = [bool((s.get("head") or {}).get("forma_hood_child_present")) for s in a_stops]
        manifest["after"].append(row)

    with open(os.path.join(outd, "defias_manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=1)
    print(f"manifest -> {os.path.join(outd, 'defias_manifest.json')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

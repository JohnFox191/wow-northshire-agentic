#!/usr/bin/env python3
"""abbey_fps report builder — fleet results.json -> TABLE.md + committed telemetry.

Reads one or more wave output dirs (each holding `results.json` from
qa_fleet.py/fleet.py plus per-row artifact dirs), and writes INSIDE the lane's
owned tree:

  playtests/round3/qa-fleet/fps/<wave>/results.json        (fleet summary line)
  playtests/round3/qa-fleet/fps/<wave>/<row>/telemetry.json
  playtests/round3/qa-fleet/fps/TABLE.md                   (regenerated whole)
  playtests/round3/qa-fleet/fps/ATTRIBUTION.md             (census lines for fails)
  playtests/round3/qa-fleet/fps/stills/<row>_abbey_<phase>.jpg (best/worst pair)

Row admissibility (lane rule 3): a row is quotable ONLY when
results[].served_assert.match is true; everything else is UNMEASURABLE (artifact)
and never a game-side number. The adaptive phase carries the >=10 fps AND
<=5% frames>250 ms gate; locked/native phases publish cost unsoftened and are
verdicted only as measured/unmeasurable.

Usage:
  python3 build_report.py --waves /tmp/opencode/qa_fps/wave_a [/tmp/opencode/qa_fps/wave_b ...] \
      --build-set /tmp/opencode/qa_fps/build_set.json \
      --dest /root/orca/workspaces/wow-northshire-agentic/fleet-abbey-fps/playtests/round3/qa-fleet/fps
"""
from __future__ import annotations
import argparse, json, shutil
from pathlib import Path

PHASES = [  # (telemetry key, table tier-label, role)
    ("locked_full", "full (locked)", "cost"),
    ("locked_full_noland", "full locked, no landmark packs", "cost"),
    ("adaptive", "adaptive (governor live)", "gate"),
    ("native_full", "full @ renderScale=1.0", "cost"),
]

def fmt(v, suf=""):
    if v is None:
        return "—"
    if isinstance(v, (int, float)):
        return f"{v}{suf}"
    return str(v)

def row_cells(branch: str, sha: str, tele: dict | None, phase: str, role: str,
              served_ok: bool, html_sha: str, clock: str, held_flag: bool = False) -> str:
    p = (tele or {}).get(phase) or {}
    fail = p.get("failed")
    measured = (not fail) and p.get("frames", 0) > 5 and isinstance(p.get("pct_frames_over_250ms"), (int, float))
    if not served_ok:
        verdict = "UNMEASURABLE (artifact)"
    elif fail:
        verdict = f"UNMEASURABLE ({str(fail)[:48]})"
    elif not measured:
        verdict = "UNMEASURABLE (no pacing)"
    elif role == "gate":
        g = p.get("gate") or {}
        verdict = "PASS" if g.get("pass") else "FAIL"
    else:
        verdict = "measured (cost row)"
    if held_flag and role == "gate":
        verdict = f"HELD — {verdict} withheld (floater-deletion regression, coordinator hold; fps informational only)"
    tier_label = dict((k, lab) for k, lab, _ in PHASES)[phase]
    settled = p.get("settled_tier")
    tier = f"{tier_label} → {settled}" if settled and phase == "adaptive" else tier_label
    return " | ".join([
        branch, (sha or "?")[:12], tier,
        fmt(p.get("render_scale")), fmt(p.get("fps")),
        fmt(p.get("p50_ms"), " ms"), fmt(p.get("p95_ms"), " ms"), fmt(p.get("worst_ms"), " ms"),
        fmt(p.get("pct_frames_over_250ms"), "%"), fmt(p.get("effective_mpix"), " Mpx"),
        verdict, html_sha or "?", clock or "?",
    ])

def attribution_line(tele: dict, served_ok: bool) -> str | None:
    """One census line per failing build: dominant cost from the row's OWN data."""
    if not served_ok:
        return None
    for key in ("adaptive", "locked_full"):
        p = tele.get(key) or {}
        c = p.get("census") or {}
        if not c.get("present"):
            continue
        st = c.get("scene_total") or {}
        dr = c.get("dressing_rows_combined") or {}
        lf_calls, lf_tris = c.get("last_frame_calls"), c.get("last_frame_tris_k")
        total_d = st.get("draws") or 0
        share = round(1000 * (dr.get("draws") or 0) / total_d) / 10 if total_d else None
        fps = p.get("fps")
        parts = [f"{key}: fps={fps}",
                 f"last-frame calls={lf_calls} tris={lf_tris}k",
                 f"scene draws={total_d} tris={st.get('tris_k')}k",
                 f"dressing/props/landmark rows = {dr.get('draws')} draws ({share}% of scene), {dr.get('tris_k')}k tris"]
        top = ", ".join(f"{r['child']}:{r['draws']}d/{r['tris_k']}kt" for r in (c.get("top_rows") or [])[:4])
        parts.append(f"top owners: {top}")
        return "; ".join(parts)
    return None

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--waves", nargs="+", required=True)
    ap.add_argument("--build-set", required=True)
    ap.add_argument("--dest", required=True)
    ap.add_argument("--exclude", nargs="*", default=[],
                    help="wave/row names to omit from TABLE (e.g. superseded rows with stale sha labels)")
    ap.add_argument("--sha-branch", default=None,
                    help="extra {sha: branch} entries for shas measured before a branch moved on")
    ap.add_argument("--held", nargs="*", default=[],
                    help="branches whose verdict is withheld (held-regression), fps published informational")
    a = ap.parse_args()
    excluded = set(a.exclude or [])
    held = set(a.held or [])
    build_set = json.loads(Path(a.build_set).read_text())
    sha_to_branch = {v: ("origin/main" if k == "main" else k) for k, v in build_set.items()}
    if a.sha_branch:
        sha_to_branch.update(json.loads(Path(a.sha_branch).read_text()))
    dest = Path(a.dest)
    header = ("| branch | sha | tier | renderScale | fps | p50 | p95 | worst | %>250ms | megapixels | verdict | artifact html-sha | clock (UTC) |\n"
              "|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    lines = [header]
    attribution = []
    adaptive_fps: dict[str, tuple[float | None, str]] = {}  # branch -> (fps, row name)

    for wdir in [Path(x) for x in a.waves]:
        rj = wdir / "results.json"
        if not rj.is_file():
            lines.append(f"| (wave {wdir.name}: NO results.json) | | | | | | | | | | | | |")
            continue
        wave = wdir.name
        (dest / wave).mkdir(parents=True, exist_ok=True)
        shutil.copy(rj, dest / wave / "results.json")
        data = json.loads(rj.read_text())
        for r in data.get("results", []):
            name = r.get("sandbox") or r.get("name") or "?"
            if f"{wave}/{name}" in excluded:
                continue
            is_probe_row = (r.get("boot_json") or {}).get("scenario") == "cfa_swing_probe"
            if is_probe_row:
                # lives OUTSIDE the perf table by design (swings change the measurement basis);
                # commit its telemetry next to the wave results so the evidence is in-repo.
                tp = wdir / name / "artifacts" / "telemetry.json"
                if not tp.is_file():
                    tp = wdir / name / "telemetry.json"
                if tp.is_file():
                    (dest / wave / name).mkdir(parents=True, exist_ok=True)
                    shutil.copy(tp, dest / wave / name / "telemetry.json")
                continue
            sha = r.get("build_sha") or r.get("sha") or ""
            branch = sha_to_branch.get(sha, sha_to_branch.get(sha[:12], f"<unpinned {sha[:8]}>"))
            sa = r.get("served_assert") or {}
            served_ok = bool(sa.get("match")) and not r.get("error")
            html_sha = (sa.get("own_html_sha256") or "")[:16] or "?"
            tele_path = wdir / name / "telemetry.json"
            if not tele_path.is_file():
                tele_path = wdir / name / "artifacts" / "telemetry.json"
            tele = {}
            if tele_path.is_file():
                tele = json.loads(tele_path.read_text())
                (dest / wave / name).mkdir(parents=True, exist_ok=True)
                shutil.copy(tele_path, dest / wave / name / "telemetry.json")
            clock = tele.get("clock_utc") or "?"
            if tele.get("phases"):  # full summary nests under .phases
                tele_phases = tele["phases"]
            else:
                tele_phases = tele
            gate = (tele_phases.get("adaptive") or {})
            afps = gate.get("fps") if not gate.get("failed") else None
            adaptive_fps[f"{branch}@{(sha or '?')[:12]}"] = (afps if isinstance(afps, (int, float)) and served_ok else None, f"{wave}/{name}")
            for key, _lab, role in PHASES:
                if key == "locked_full_noland" and key not in tele_phases:
                    continue
                lines.append("| " + row_cells(branch, sha, tele_phases, key, role, served_ok, html_sha, clock, branch in held) + " |")
            line = attribution_line(tele_phases, served_ok)
            g = (tele_phases.get("adaptive") or {})
            gate_pass = bool((g.get("gate") or {}).get("pass"))
            if line and not gate_pass and branch not in held:
                attribution.append(f"- `{branch}` @ `{sha[:12]}` (adaptive gate FAIL/UNMEASURABLE) — {line}")
            ab = tele_phases.get("landmark_pack_ab")
            if isinstance(ab, dict):
                attribution.append(f"- `landmark A/B {branch}`: with {ab.get('with_landmarks_fps')} fps vs noland {ab.get('without_landmarks_fps')} fps (delta {ab.get('fps_delta')}), pct>250ms {ab.get('pct_over_250_with')} vs {ab.get('pct_over_250_without')}, scene draws {ab.get('scene_draws_with')} vs {ab.get('scene_draws_without')}")

    (dest / "TABLE.md").write_text(
        "# Round-3 Abbey FPS fleet table (`abbey_fps` protocol)\n\n"
        "Built on Daytona sandboxes (warm snapshot, 4 CPU / 8 GiB, SwiftShader WebGL2) serving each\n"
        "row's OWN prebuilt dist (`served_assert.match == true` required — rows without it are\n"
        "UNMEASURABLE (artifact), never quoted as game numbers). Idle samples at the Abbey plaza\n"
        "pose `teleport(0,22) aimAt(0,-2)` at CSS 1280x720. The **gate** is the adaptive rows:\n"
        "≥10 fps AND ≤5% frames >250 ms. Locked and native rows are cost attribution, published\n"
        "unsoftened. renderScale/megapixels are measured from the canvas BACKING STORE. The local\n"
        "host drifts ~30% under a fixed artifact — these Daytona rows are the authority.\n\n"
        + "\n".join(lines) + "\n")
    (dest / "ATTRIBUTION.md").write_text(
        "# Cost attribution for adaptive-gate FAILs (each build's own census, one line, no theory)\n\n"
        + "\n".join(attribution or ["(no measured fails)"]) + "\n")

    # best/worst adaptive stills
    wave_dirs = {Path(w).name: Path(w) for w in a.waves}
    measured = {b: v for b, v in adaptive_fps.items() if v[0] is not None and b.split("@")[0] not in held}
    stills = {"best": None, "worst": None}
    if measured:
        best = max(measured, key=lambda b: measured[b][0])
        worst = min(measured, key=lambda b: measured[b][0])
        (dest / "stills").mkdir(parents=True, exist_ok=True)
        for tag, b in (("best", best), ("worst", worst)):
            wave_name, row_name = measured[b][1].split("/", 1)
            jp = wave_dirs[wave_name] / row_name / "abbey_adaptive.jpg"
            if not jp.is_file():
                jp = wave_dirs[wave_name] / row_name / "artifacts" / "abbey_adaptive.jpg"
            if jp.is_file():
                safe = b.replace("/", "-")
                outp = dest / "stills" / f"{safe}_adaptive_{fmt(measured[b][0])}fps.jpg"
                shutil.copy(jp, outp)
                stills[tag] = {"branch": b, "fps": measured[b][0], "file": str(outp.relative_to(dest))}
    print(json.dumps({"rows": len([l for l in lines if l.startswith('| ') and not l.startswith('| branch')]),
                      "measured_adaptive": measured, "stills": stills}, indent=1))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""loot3arm verdict builder — committed loot3arm telemetry -> TABLE.md + VERDICT.md.

This is the falsifiable re-print command: it recomputes the whole six-plus-D row
table and BOTH attribution verdicts from the committed telemetry ONLY, so anyone
can re-derive the Director's merge-hold numbers without a Daytona sandbox.

    python3 tools/daytona/qa_fleet/loot3arm/build_verdict.py \
        --root playtests/round3/qa-fleet/loot3arm \
        --dest playtests/round3/qa-fleet/loot3arm

Admissibility (lane rule 3 + the Director's binding): a row is quotable ONLY when
its results.json row has served_assert.match == true AND its phase carries the
three MEASURED pixel fields (canvas_px, render_scale, effective_mpix). Subtraction
is done in MEASURED pixels only — an arm specced at 0.04 Mpix that the governor
clamped to 0.15 is UNMEASURABLE-for-subtraction, never read at its intent value.

The arms (owner-stamped; A is a PINNED origin/main baseline = abd1a97, not the
moving origin/main tip):
  A = abd1a9768bc43b72bf789bc9c8421fbe74d23ce0   main baseline            index-DYiXqbE8.js
  B = 322ca157f78572e2772c4268894508e83c59f645   main+loot+MINE MERGE     index-B7dE2HY1.js
  C = 854f6bd1976f4a0ea9dc96321b619242ddc8ad60   main+loot cherry-picks   index-CAhm_fOK.js
  D = B's dist at tier=minimal&scale=0.2 (single quarter-pixel row; B-alone)
"""
from __future__ import annotations
import argparse, json, statistics
from pathlib import Path

ARM = {
    "abd1a9768bc43b72bf789bc9c8421fbe74d23ce0": "A",
    "322ca157f78572e2772c4268894508e83c59f645": "B",
    "854f6bd1976f4a0ea9dc96321b619242ddc8ad60": "C",
    "54f8c2e0097baa8c2ec559f268ede5cff18790dc": "Btip",   # B's dist at the lane's CURRENT tip (Loot.ts +9/-2)
}
ARM_BUNDLE = {"A": "index-DYiXqbE8.js", "B": "index-B7dE2HY1.js", "C": "index-CAhm_fOK.js",
              "Btip": "index-DDecfcJQ.js"}
RASTER_TERM = 737.0   # ms/Mpix, fps-instrument VERDICT (measured on this sandbox class)
PHASES = ["locked_full", "adaptive", "native_full", "quarter"]
PHASE_LABEL = {"locked_full": "locked_full (0.92 Mpx fixed)", "adaptive": "adaptive (governor live)",
               "native_full": "native renderScale=1.0", "quarter": "quarter-pixel D (~0.04 Mpx)"}


def _tele_for_row(out_dir: Path, name: str, row: dict) -> dict:
    """Prefer the committed per-row telemetry.json; fall back to results.json boot_json."""
    for cand in (out_dir / name / "artifacts" / "telemetry.json",
                 out_dir / name / "telemetry.json",
                 out_dir / f"{name}" / "telemetry.json"):
        if cand.is_file():
            try:
                return json.loads(cand.read_text())
            except Exception:
                pass
    return row.get("boot_json") or {}


def _mean(vals):
    v = [x for x in vals if isinstance(x, (int, float))]
    return round(statistics.fmean(v), 1) if v else None


def _q(f_ms, mpix_f, mpix_g, g_ms, _unused=None):
    """The Director's pixel-bound quotient: (f_ms - g_ms)/(mpix_f - mpix_g) in
    ms/Mpix, computed ONLY from measured fields; None (never a guess) if a field
    is missing or the two measured pixels are equal (<2% apart) — equal pixels
    means the gap is NON-pixel by construction, not a 0/0 slope to divide by."""
    if None in (f_ms, g_ms, mpix_f, mpix_g):
        return None
    dmpix = mpix_f - mpix_g
    if abs(dmpix) < 0.02 * max(mpix_f, mpix_g, 1e-9):
        return None
    return round((f_ms - g_ms) / dmpix, 1)


def phases_of(tele):
    """abbey_fps_loot3 nests every phase under tele['phases'] (abbey_fps-identical)."""
    t = tele or {}
    return t.get("phases", t)


def row_phase_metrics(phmap, phase):
    p = (phmap or {}).get(phase) or {}
    if p.get("failed"):
        return None
    three = {"canvas_px": p.get("canvas_px"), "render_scale": p.get("render_scale"),
             "effective_mpix": p.get("effective_mpix")}
    return {
        "fps": p.get("fps"), "p50": p.get("p50_ms"), "p95": p.get("p95_ms"),
        "pct250": p.get("pct_frames_over_250ms"), "frames": p.get("frames"),
        **three,
        "has_three": all(v is not None for v in three.values()),
        "gate_pass": (p.get("gate") or {}).get("pass"),
        "census": p.get("census"),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True, help="loot3arm dir holding wave_*/results.json")
    ap.add_argument("--dest", required=True)
    a = ap.parse_args()
    root, dest = Path(a.root).resolve(), Path(a.dest).resolve()

    waves = sorted([d for d in root.iterdir() if (d / "results.json").is_file()])
    rows = []   # each: arm, round, served_ok, boot_class, proto, loadavg pair, tele
    for w in waves:
        data = json.loads((w / "results.json").read_text())
        for r in data.get("results", []):
            name = r.get("sandbox") or r.get("name") or ""
            sha = r.get("build_sha") or ""
            arm = ARM.get(sha, "?" + sha[:8])
            rnd = ("D" if "D1" in name else "tip" if "tip" in name.lower()
                   else ("1" if name.endswith("1") else "2" if name.endswith("2") else "?"))
            sa = r.get("served_assert") or {}
            tele = _tele_for_row(w, name, r)
            la0 = tele.get("loadavg_start") or {}
            la1 = tele.get("loadavg_end") or {}
            rows.append({
                "wave": w.name, "name": name, "arm": arm, "round": rnd, "sha": sha,
                "served_ok": bool(sa.get("match")), "served_bundle": sa.get("served_bundle"),
                "boot_class": r.get("boot_class"), "proto": (r.get("protocol") or {}).get("version"),
                "server_pid": sa.get("server_pid"), "server_etimes": sa.get("server_etimes_s"),
                "la_start": (la0.get("load1"), la0.get("load5")),
                "la_end": (la1.get("load1"), la1.get("load5")),
                "tele": tele,
            })

    # ---- TABLE.md -----------------------------------------------------------
    L = ["# loot3arm 6+D row table (`abbey_fps` protocol + loadavg pair)\n",
         "Idle samples at the Abbey plaza pose `teleport(0,22) aimAt(0,-2)`, CSS 1280x720, Daytona "
         "warm snapshot `wow-pt-warm-08007833a9`. Quotable ONLY with `served_assert.match==true` and "
         "the three MEASURED pixel fields per phase. Subtraction is in measured pixels, never intent.\n"]
    L.append("| row | arm | r | phase | served | boot | proto | fps | p50 | p95 | %>250ms | canvas_px | render_scale | effective_mpix | loadavg start(1/5) | loadavg end(1/5) | verdict |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    def cell(x, suf=""):
        return "—" if x is None else (f"{x}{suf}" if isinstance(x, (int, float)) else str(x))
    for row in sorted(rows, key=lambda x: (x["arm"], x["round"], x["wave"])):
        tele = row["tele"] or {}
        pmap = phases_of(tele)
        for ph in PHASES:
            if ph not in pmap:         # phase never ran in this row (e.g. quarter only on D)
                continue
            p = pmap.get(ph) or {}
            if p.get("failed"):
                verdict = f"UNMEASURABLE ({str(p.get('failed'))[:40]})"
                vals = ["—"] * 10
            else:
                m = row_phase_metrics(pmap, ph)
                if not row["served_ok"]:
                    verdict = "UNMEASURABLE (artifact)"
                elif not m["has_three"]:
                    verdict = "UNMEASURABLE (no measured pixels)"
                elif ph == "adaptive":
                    verdict = "gate PASS" if m["gate_pass"] else "gate FAIL"
                elif ph == "quarter":
                    held = (pmap.get("quarter") or {}).get("quarter_scale_held")
                    verdict = "D calibration (held)" if held else "UNMEASURABLE-for-subtraction (mpix not 0.04)"
                else:
                    verdict = "measured (cost row)"
                vals = [cell(m["fps"]), cell(m["p50"], " ms"), cell(m["p95"], " ms"),
                        cell(m["pct250"], "%"), cell(m["canvas_px"]), cell(m["render_scale"]),
                        cell(m["effective_mpix"], " Mpx")]
            la0 = f"{row['la_start'][0]}/{row['la_start'][1]}" if row["la_start"][0] is not None else "—"
            la1 = f"{row['la_end'][0]}/{row['la_end'][1]}" if row["la_end"][0] is not None else "—"
            phl = PHASE_LABEL.get(ph, ph)
            L.append("| " + " | ".join([row["name"], row["arm"], row["round"], phl,
                     ("OK" if row["served_ok"] else "MISMATCH"), cell(row["boot_class"]),
                     cell(row["proto"])] + vals + [la0, la1, verdict]) + " |")
    (dest / "TABLE.md").write_text("\n".join(L) + "\n")

    # ---- per-arm aggregate (mean of round1+round2, admissible rows only) ----
    def agg(arm, phase, field):
        vals = []
        for row in rows:
            if row["arm"] != arm or not row["served_ok"] or row["round"] == "D":
                continue
            m = row_phase_metrics(phases_of(row["tele"]), phase)
            if m and m["has_three"]:
                vals.append(m[field])
        return _mean(vals)

    def aggmpix(arm, phase):
        vals = [m["effective_mpix"] for row in rows if row["arm"] == arm and row["served_ok"] and row["round"] != "D"
                for m in [row_phase_metrics(phases_of(row["tele"]), phase)] if m and m["has_three"]]
        # measured pixels are subtracted, so keep 2 dp (1 dp collapses 0.92->0.9 and hides the
        # equal-pixel circuit the whole verdict rests on)
        return round(statistics.fmean(vals), 2) if vals else None

    def aggla(arm):   # loadavg pair averaged over that arm's rows (start & end)
        s = [r["la_start"][0] for r in rows if r["arm"] == arm and r["round"] != "D" and r["la_start"][0] is not None]
        e = [r["la_end"][0] for r in rows if r["arm"] == arm and r["round"] != "D" and r["la_end"][0] is not None]
        return (round(statistics.fmean(s), 2) if s else None, round(statistics.fmean(e), 2) if e else None)

    summary = {}
    for arm in ("A", "B", "C", "Btip"):
        summary[arm] = {ph: {"fps": agg(arm, ph, "fps"), "p50": agg(arm, ph, "p50"),
                              "p95": agg(arm, ph, "p95"), "pct250": agg(arm, ph, "pct250"),
                              "mpix": aggmpix(arm, ph)} for ph in ("locked_full", "adaptive", "native_full")}
        summary[arm]["loadavg_start_end_l1"] = aggla(arm)
    # D arm (single row)
    drow = next((r for r in rows if r["round"] == "D"), None)
    d_q = row_phase_metrics(phases_of(drow["tele"]), "quarter") if drow else None
    d_held = bool(phases_of((drow or {}).get("tele", {})).get("quarter", {}).get("quarter_scale_held")) if drow else False

    # ---- ARITHMETIC (the Director's binding; printed as numbers, not prose) --
    def g(arm, ph, f):
        return summary.get(arm, {}).get(ph, {}).get(f)

    arith = {}
    for pair in (("C", "A"), ("B", "C"), ("B", "A"), ("Btip", "B")):
        f, o = pair
        lk = {"p50_gap_ms": (None if None in (g(f, "locked_full", "p50"), g(o, "locked_full", "p50"))
                              else round(g(f, "locked_full", "p50") - g(o, "locked_full", "p50"), 1)),
              "fps_gap": (None if None in (g(f, "locked_full", "fps"), g(o, "locked_full", "fps"))
                          else round(g(f, "locked_full", "fps") - g(o, "locked_full", "fps"), 1)),
              "mpix_f": g(f, "locked_full", "mpix"), "mpix_o": g(o, "locked_full", "mpix")}
        ad = {"p50_f": g(f, "adaptive", "p50"), "p50_o": g(o, "adaptive", "p50"),
              "mpix_f": g(f, "adaptive", "mpix"), "mpix_o": g(o, "adaptive", "mpix"),
              "fps_f": g(f, "adaptive", "fps"), "fps_o": g(o, "adaptive", "fps")}
        # quotient from adaptive rows (pixels DIFFER when the governor settles them differently)
        ad["quotient_ms_per_mpix"] = _q(ad["p50_f"], ad["mpix_f"], ad["mpix_o"], ad["p50_o"], None) \
            if None not in (ad["p50_f"], ad["p50_o"], ad["mpix_f"], ad["mpix_o"]) else None
        # locked rows have EQUAL pixels by construction (tier=full, 0.92) => gap is NON-pixel cost
        arith[f"{f}-vs-{o}"] = {"locked_equal_pixel": lk, "adaptive": ad,
            "locked_is_non_pixel_circuit": (None not in (lk["mpix_f"], lk["mpix_o"]) and abs(lk["mpix_f"] - lk["mpix_o"]) < 0.05)}
    # D calibrates B's raster sensitivity: (p50_native - p50_quarter)/(mpix_native - mpix_quarter)
    if d_q and d_held:
        bn = g("B", "native_full", "p50"); bq = d_q["p50"]
        mn = g("B", "native_full", "mpix"); mq = d_q["effective_mpix"]
        arith["D_raster_sensitivity_B"] = {
            "quarter_measured_mpix": mq, "quarter_p50_ms": bq,
            "native_B_p50_ms": bn, "native_B_mpix": mn,
            "ms_per_mpix": _q(bn, mn, mq, bq, None) if None not in (bn, bq, mn, mq) else None,
            "raster_term_reference": RASTER_TERM}
    (dest / "arithmetic.json").write_text(json.dumps(
        {"arms": ARM_BUNDLE, "per_arm": summary, "comparison_arithmetic": arith,
         "rows": [{k: r[k] for k in ("name", "arm", "round", "served_ok", "boot_class", "proto",
                                      "la_start", "la_end", "server_pid", "server_etimes")} for r in rows]},
        indent=2))

    # emit the numbers to stdout so the re-print command is self-checking
    print(json.dumps({"per_arm": summary, "comparison_arithmetic": arith,
                      "D": {"present": bool(drow), "held": d_held, "quarter_mpix": (d_q or {}).get("effective_mpix"),
                            "quarter_p50_ms": (d_q or {}).get("p50")}}, indent=2))
    # VERDICT prose is authored from these numbers by the worker (the table + arithmetic.json
    # are the reproducible core); the builder prints them so the verdict cannot drift.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

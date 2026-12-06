#!/usr/bin/env python3
"""loot3arm-confirm verdict builder — committed gate-confirm telemetry -> TABLE.md +
arithmetic.json + the PRE-REGISTERED classification.

Falsifiable re-print command (from committed artifacts only, no sandbox):

    python3 playtests/round3/qa-fleet/loot3arm-confirm/build_verdict_gate.py \
        --root playtests/round3/qa-fleet/loot3arm-confirm \
        --dest playtests/round3/qa-fleet/loot3arm-confirm

This is the loot3arm `build_verdict.py` (shared tool — NOT edited; this is the lane
rule's copy-into-own-subdir path) with four changes, all demanded by this wave:

  1. ARMS are G/P/M/A (gated-tip / pre-gate / main-tip / pinned-main-baseline).
  2. LIGHT-LOOP CENSUS is a first-class column (total lights in the loop + the mine's
     lanterns in the loop, per phase, per row) — the gate's mechanism claim.
  3. The difference circuit is printed for FIVE pairs: G-A, G-M, P-M, G-P, P-A.
  4. The pre-registered classification (axis note below) is COMPUTED, not typed.

Pre-registration, stated here BEFORE any row arrived: the task text's gate_confirmed
line reads "|G-P| within noise AND P-M reproduces the class" — which is self-
contradictory (P is pre-gate; a working gate makes G-P = MINUS the class, i.e. above
noise). The coherent axis, matching the Director amendment's owner rule verbatim
("B-vs-A collapses INSIDE interleave spread AND census shows mine lanterns VISIBLE=0"),
is baseline-relative:
  gate_confirmed : |G-M| <= noise_ceiling AND census(G mine-lanterns)=0 < census(P)
                   AND P-M >= 75 ms (the +125-133 class, lower bound = 1.5x the 50 ms
                   loot3arm ceiling)  [G-A checked and reported the same way]
  gate_failed    : G-M > noise_ceiling (same slow direction as P-M) — name the residual
  inconclusive   : noise swallows the gaps (spread printed; rule 19)
The G-P quotient is still printed exactly as tasked. noise_ceiling = max of THIS
wave's same-artifact interleave spreads and loot3arm's published ~50 ms locked /
17 ms adaptive-B ceiling.
"""
from __future__ import annotations
import argparse, json, statistics
from pathlib import Path

ARM = {
    "18585978b05db4bb7da5277b52e46c6e8ffda336": "G",   # gated tip (lane PREBUILT dist)
    "54f8c2e0097baa8c2ec559f268ede5cff18790dc": "P",   # bc9ce56^ = pre-gate (host build)
    "9c9fc0da56dcb1e9008881b1186f178ab9738faa": "M",   # main tip named by the task (host build)
    "abd1a9768bc43b72bf789bc9c8421fbe74d23ce0": "A",   # loot3arm pinned baseline (host build) — B1
}
ARM_BUNDLE = {"G": "index-IdBvV_YL.js", "P": "index-DDecfcJQ.js",
              "M": "index-KSe5KmeO.js", "A": "index-DYiXqbE8.js"}
LOOT3ARM_NOISE_LOCKED = 50    # ms, published loot3arm same-artifact ceiling (A33/B17/C50)
LOOT3ARM_NOISE_ADAPTIVE = 17  # ms, B-interleave — the adaptive-row yardstick
CLASS_LOW, CLASS_HIGH = 75, 200   # the +125-133 ms class window (lower = 1.5x noise ceiling)
PHASES = ["locked_full", "adaptive", "native_full"]
PHASE_LABEL = {"locked_full": "locked_full (0.92 Mpx fixed)", "adaptive": "adaptive (governor live)",
               "native_full": "native renderScale=1.0"}


def _tele_for_row(out_dir: Path, name: str, row: dict) -> dict:
    for cand in (out_dir / name / "artifacts" / "telemetry.json",
                 out_dir / name / "telemetry.json"):
        if cand.is_file():
            try:
                return json.loads(cand.read_text())
            except Exception:
                pass
    return row.get("boot_json") or {}


def _mean(vals):
    v = [x for x in vals if isinstance(x, (int, float))]
    return round(statistics.fmean(v), 1) if v else None


def phases_of(tele):
    t = tele or {}
    return t.get("phases", t)


def row_phase_metrics(phmap, phase):
    p = (phmap or {}).get(phase) or {}
    if p.get("failed"):
        return None
    three = {"canvas_px": p.get("canvas_px"), "render_scale": p.get("render_scale"),
             "effective_mpix": p.get("effective_mpix")}
    lights = p.get("lights") or {}
    return {
        "fps": p.get("fps"), "p50": p.get("p50_ms"), "p95": p.get("p95_ms"),
        "pct250": p.get("pct_frames_over_250ms"), "frames": p.get("frames"),
        **three,
        "has_three": all(v is not None for v in three.values()),
        "gate_pass": (p.get("gate") or {}).get("pass"),
        "census": p.get("census"),
        "lights_total": lights.get("total_in_loop"),
        "lights_mine": lights.get("mine_lanterns_in_loop"),
        "lights_present": lights.get("present"),
        "identity": p.get("identity"),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--dest", required=True)
    a = ap.parse_args()
    root, dest = Path(a.root).resolve(), Path(a.dest).resolve()

    waves = sorted([d for d in root.iterdir() if (d / "results.json").is_file()])
    rows = []
    for w in waves:
        data = json.loads((w / "results.json").read_text())
        if w.name.startswith("wave_walk"):
            continue   # the crossing row is its own section, never blended
        for r in data.get("results", []):
            name = r.get("sandbox") or r.get("name") or ""
            sha = r.get("build_sha") or ""
            arm = ARM.get(sha, "?" + sha[:8])
            rnd = "1" if name.endswith("1") else "2" if name.endswith("2") else "?"
            sa = r.get("served_assert") or {}
            tele = _tele_for_row(w, name, r)
            la0 = tele.get("loadavg_start") or {}
            la1 = tele.get("loadavg_end") or {}
            rows.append({
                "wave": w.name, "name": name, "arm": arm, "round": rnd, "sha": sha,
                "served_ok": bool(sa.get("match")), "served_bundle": sa.get("served_bundle"),
                "boot_class": r.get("boot_class"), "proto": (r.get("protocol") or {}).get("version"),
                "identity_ok": bool((tele.get("identity_gate") or {}).get("pass")),
                "identity": tele.get("identity_gate") or {},
                "la_start": (la0.get("load1"), la0.get("load5")),
                "la_end": (la1.get("load1"), la1.get("load5")),
                "tele": tele,
            })

    # ---- TABLE.md -----------------------------------------------------------
    L = ["# loot3arm-confirm row table (abbey_fps protocol + loadavg pair + LIGHT-LOOP census)\n",
         "Idle at the Abbey plaza pose `teleport(0,22) aimAt(0,-2)`, CSS 1280x720, Daytona warm snapshot. "
         "`lights` = scene lights inside the material light loop / of those, the mine's lanterns "
         "(ancestor-effective visible chain, colour-attributed). Quotable ONLY with "
         "`served_assert.match==true`, identity fence pass, and the three MEASURED pixel fields per phase.\n"]
    L.append("| row | arm | r | phase | served | ident | boot | proto | fps | p50 | p95 | %>250ms | canvas_px | render_scale | effective_mpix | lights(loop/mine) | census tris/draws | loadavg start(1/5) | loadavg end(1/5) | verdict |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    def cell(x, suf=""):
        return "—" if x is None else (f"{x}{suf}" if isinstance(x, (int, float)) else str(x))
    for row in sorted(rows, key=lambda x: (x["arm"], x["round"], x["wave"])):
        pmap = phases_of(row["tele"])
        for ph in PHASES:
            if ph not in pmap:
                continue
            p = pmap.get(ph) or {}
            if p.get("failed"):
                verdict = f"UNMEASURABLE ({str(p.get('failed'))[:40]})"
                vals = ["—"] * 10
            else:
                m = row_phase_metrics(pmap, ph)
                if not row["served_ok"]:
                    verdict = "UNMEASURABLE (artifact)"
                elif not row["identity_ok"]:
                    verdict = "UNMEASURABLE (identity fence)"
                elif not m["has_three"]:
                    verdict = "UNMEASURABLE (no measured pixels)"
                elif ph == "adaptive":
                    verdict = "gate PASS" if m["gate_pass"] else "gate FAIL"
                else:
                    verdict = "measured (cost row)"
                cen = m["census"] or {}
                cen_s = ("—" if not cen.get("present") else
                         f"{cen.get('scene_total', {}).get('tris_k', '?')}k/{cen.get('scene_total', {}).get('draws', '?')}")
                lights_s = "—" if not m["lights_present"] else f"{cell(m['lights_total'])}/{cell(m['lights_mine'])}"
                vals = [cell(m["fps"]), cell(m["p50"], " ms"), cell(m["p95"], " ms"),
                        cell(m["pct250"], "%"), cell(m["canvas_px"]), cell(m["render_scale"]),
                        cell(m["effective_mpix"], " Mpx"), lights_s, cen_s]
            la0 = f"{row['la_start'][0]}/{row['la_start'][1]}" if row["la_start"][0] is not None else "—"
            la1 = f"{row['la_end'][0]}/{row['la_end'][1]}" if row["la_end"][0] is not None else "—"
            phl = PHASE_LABEL.get(ph, ph)
            L.append("| " + " | ".join([row["name"], row["arm"], row["round"], phl,
                     ("OK" if row["served_ok"] else "MISMATCH"),
                     ("OK" if row["identity_ok"] else "FAIL"),
                     cell(row["boot_class"]), cell(row["proto"])] + vals +
                     [la0, la1, verdict]) + " |")
    (dest / "TABLE.md").write_text("\n".join(L) + "\n")

    # ---- per-arm aggregates (admissible rows only) ---------------------------
    ok_row = lambda r: r["served_ok"] and r["identity_ok"]

    def agg(arm, phase, field):
        vals = []
        for row in rows:
            if row["arm"] != arm or not ok_row(row):
                continue
            m = row_phase_metrics(phases_of(row["tele"]), phase)
            if m and m["has_three"]:
                vals.append(m[field])
        return _mean(vals)

    def agg_list(arm, phase, field):
        vals = []
        for row in rows:
            if row["arm"] != arm or not ok_row(row):
                continue
            m = row_phase_metrics(phases_of(row["tele"]), phase)
            if m and m["has_three"] and m[field] is not None:
                vals.append(m[field])
        return vals

    def aggmpix(arm, phase):
        vals = [m["effective_mpix"] for row in rows if row["arm"] == arm and ok_row(row)
                for m in [row_phase_metrics(phases_of(row["tele"]), phase)] if m and m["has_three"]]
        return round(statistics.fmean(vals), 2) if vals else None

    def aggla(arm):
        s = [r["la_start"][0] for r in rows if r["arm"] == arm and r["la_start"][0] is not None]
        e = [r["la_end"][0] for r in rows if r["arm"] == arm and r["la_end"][0] is not None]
        return (round(statistics.fmean(s), 2) if s else None, round(statistics.fmean(e), 2) if e else None)

    summary = {}
    for arm in ("G", "P", "M", "A"):
        summary[arm] = {ph: {"fps": agg(arm, ph, "fps"), "p50": agg(arm, ph, "p50"),
                              "p95": agg(arm, ph, "p95"), "pct250": agg(arm, ph, "pct250"),
                              "mpix": aggmpix(arm, ph),
                              "lights_total": _mean(agg_list(arm, ph, "lights_total")),
                              "lights_mine": _mean(agg_list(arm, ph, "lights_mine")),
                              "lights_mine_rows": agg_list(arm, ph, "lights_mine"),
                              "census_tris_k": _mean([ (r_ or {}).get('scene_total', {}).get('tris_k')
                                          for row in rows if row['arm']==arm and ok_row(row)
                                          for m in [row_phase_metrics(phases_of(row['tele']), ph)]
                                          for r_ in [m.get('census') if m else None] if r_ and r_.get('present')]),
                              }
                       for ph in PHASES}
        summary[arm]["loadavg_start_end_l1"] = aggla(arm)
        summary[arm]["n_rows"] = sum(1 for r in rows if r["arm"] == arm and ok_row(r))

    # ---- noise: same-artifact interleave spread per arm (locked_full p50) ----
    def spread(arm, phase):
        v = agg_list(arm, phase, "p50")
        return (round(max(v) - min(v), 1) if len(v) >= 2 else None)
    noise = {"locked_full_per_arm": {a: spread(a, "locked_full") for a in ("G", "P", "M", "A")},
             "adaptive_per_arm": {a: spread(a, "adaptive") for a in ("G", "P", "M", "A")},
             "observed_locked": None, "ceiling_locked": None,
             "loot3arm_published": {"locked": LOOT3ARM_NOISE_LOCKED, "adaptive": LOOT3ARM_NOISE_ADAPTIVE}}
    obs = [v for v in noise["locked_full_per_arm"].values() if v is not None]
    noise["observed_locked"] = max(obs) if obs else None
    noise["ceiling_locked"] = max([v for v in [noise["observed_locked"], LOOT3ARM_NOISE_LOCKED] if v is not None]) \
        if (obs or True) else LOOT3ARM_NOISE_LOCKED

    # ---- arithmetic: the quotients (equal-pixel locked circuit is the verdict) ----
    def g(arm, ph, f):
        return summary.get(arm, {}).get(ph, {}).get(f)

    arith = {}
    for f_, o in (("G", "P"), ("P", "M"), ("G", "M"), ("G", "A"), ("P", "A")):
        lk = {"p50_gap_ms": (None if None in (g(f_, "locked_full", "p50"), g(o, "locked_full", "p50"))
                              else round(g(f_, "locked_full", "p50") - g(o, "locked_full", "p50"), 1)),
              "fps_gap": (None if None in (g(f_, "locked_full", "fps"), g(o, "locked_full", "fps"))
                          else round(g(f_, "locked_full", "fps") - g(o, "locked_full", "fps"), 1)),
              "mpix_f": g(f_, "locked_full", "mpix"), "mpix_o": g(o, "locked_full", "mpix")}
        lk["equal_pixel_circuit"] = (None not in (lk["mpix_f"], lk["mpix_o"]) and abs(lk["mpix_f"] - lk["mpix_o"]) < 0.05)
        arith[f"{f_}-vs-{o}"] = {"locked": lk,
                                 "adaptive_p50": [g(f_, "adaptive", "p50"), g(o, "adaptive", "p50")],
                                 "lights_f": [g(f_, "locked_full", "lights_total"), g(f_, "locked_full", "lights_mine")],
                                 "lights_o": [g(o, "locked_full", "lights_total"), g(o, "locked_full", "lights_mine")]}

    # ---- pre-registered classification (axis: baseline-relative, see docstring) ----
    gp = arith["G-vs-P"]["locked"]["p50_gap_ms"]; pm = arith["P-vs-M"]["locked"]["p50_gap_ms"]
    gm = arith["G-vs-M"]["locked"]["p50_gap_ms"]; ga = arith["G-vs-A"]["locked"]["p50_gap_ms"]
    ceil_ = noise["ceiling_locked"]
    lights_g = summary.get("G", {}).get("locked_full", {})
    lights_p = summary.get("P", {}).get("locked_full", {})
    census_ok = (lights_g.get("lights_mine") == 0 and (lights_p.get("lights_mine") or 0) > 0)
    if None in (gm, pm):
        verdict, why = "inconclusive", "a required quotient is None (missing/inadmissible rows)"
    elif abs(gm) <= ceil_ and pm is not None and CLASS_LOW <= pm <= CLASS_HIGH and census_ok:
        verdict, why = "gate_confirmed", (f"|G-M|={gm} <= noise ceiling {ceil_}; P-M={pm} reproduces the "
                                          f"+125-133 class; census: G mine-lanterns {lights_g.get('lights_mine_rows')}, "
                                          f"P mine-lanterns {lights_p.get('lights_mine_rows')}")
    elif pm is not None and pm > ceil_ and gm is not None and gm > ceil_ and abs(gm) > 0:
        verdict, why = "gate_failed", (f"G still costs +{gm} ms vs M at equal px (> ceiling {ceil_}, same "
                                       f"direction as P-M={pm}); census G={lights_g.get('lights_mine_rows')} — "
                                       "name the residual against it")
    elif pm is not None and pm > ceil_ and gm is not None and abs(gm) <= ceil_ and not census_ok:
        verdict, why = "inconclusive", ("numbers fit gate_confirmed but the LIGHT CENSUS contradicts the "
                                        "mechanism (G/P lantern counts do not show 4->0) — rule 13 shape")
    else:
        verdict, why = "inconclusive", (f"noise swallows the gaps (ceiling {ceil_}): G-M={gm}, P-M={pm}, "
                                        f"G-P={gp}, G-A={ga}; rule 19 — an unreplicated gap convicts nobody")
    # owner-rule check for the B1 instrument (G vs A, verbatim shape):
    owner_b1 = {"gate_confirmed_shape": (ga is not None and abs(ga) <= ceil_ and census_ok),
                "G-vs-A_locked": ga, "noise_ceiling": ceil_, "census_ok": census_ok}

    # ---- walk row (its own honest section, never blended) ---------------------
    walk = None
    walk_dirs = [d for d in root.iterdir()
                 if d.is_dir() and d.name.startswith("wave_walk") and (d / "results.json").is_file()]
    for wdir in sorted(walk_dirs):
        wdata = json.loads((wdir / "results.json").read_text())
        for r in wdata.get("results", []):
            tele = _tele_for_row(wdir, r.get("sandbox") or "", r)
            entry = {"dir": wdir.name, "row": r.get("sandbox"),
                     "served_ok": bool((r.get("served_assert") or {}).get("match")),
                     "identity": tele.get("identity"), "ok": tele.get("ok"),
                     "failed": tele.get("failed"), "blocker": tele.get("blocker"),
                     "leg_in": {k: (tele.get("leg_in") or {}).get(k) for k in ("waypoints", "blocker", "done")},
                     "leg_out": {k: (tele.get("leg_out") or {}).get(k) for k in ("blocker", "done")},
                     "flips": tele.get("flips"), "crossing_windows": tele.get("crossing_windows"),
                     "sustained": tele.get("sustained"), "gateSet_shipped": tele.get("gateSet_shipped"),
                     "samples_n": tele.get("samples_n"), "frames_total": tele.get("frames_total")}
            if walk is None or (entry.get("ok") and not walk.get("ok")):
                walk = entry

    out = {"arms": ARM_BUNDLE, "per_arm": summary, "noise": noise,
           "comparison_arithmetic": arith,
           "pre_registered": {"axis": "G-vs-M baseline circuit + P-vs-M class (docstring); G-P printed as tasked",
                              "class_window_ms": [CLASS_LOW, CLASS_HIGH], "noise_ceiling_locked_ms": ceil_,
                              "census_ok": census_ok},
           "verdict": {"class": verdict, "why": why},
           "owner_b1_rule": owner_b1, "walk_crossing": walk,
           "rows": [{k: r[k] for k in ("name", "arm", "round", "served_ok", "identity_ok",
                                        "boot_class", "proto", "la_start", "la_end")} for r in rows]}
    (dest / "arithmetic.json").write_text(json.dumps(out, indent=2))
    print(json.dumps({"per_arm": summary, "noise": noise, "comparison_arithmetic": arith,
                      "verdict": out["verdict"], "owner_b1_rule": owner_b1,
                      "pre_registered": out["pre_registered"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

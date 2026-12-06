#!/usr/bin/env python3
"""fleet-zones lane (QA Round 3): assemble REPORT.md + commit tree from fleet waves.

Reads each wave's results.json (fleet schema) + per-row telemetry.json, copies the
committed bytes (jpg stills + telemetry + trimmed results) into the playtests tree,
and writes the three tables the task asks for:

  A. zone x build      — stills (with pixel spread), per-waypoint walk outcomes,
                         mine entrance/drift/chamber reachability;
  B. quest flow        — Willem accept -> McBride turn-in chain, per-quest status,
                         level+XP at each step, and the §3 Kobold-Camp-Cleanup-at-L1
                         answer with the quoted level/quest state that proves it;
  C. loot tally        — opens / empties / silents out of 15 per build, every SILENT
                         with its click viewport coords, distance and pick-ray read.

Verdict rule (lane contract): a row whose served_assert.match != true is UNMEASURABLE
(artifact), never a game-side FAIL.

    python3 tools/daytona/qa_fleet/zones/build_report.py \
        --wave-dir /tmp/opencode/qa3wave1 [--wave-dir ...] \
        --out playtests/round3/qa-fleet/zones
"""
from __future__ import annotations
import argparse, json, shutil, sys, time
from pathlib import Path

ZONES = ["abbey_yard", "kobold_campA", "vineyards"]

def load(p: Path):
    try: return json.loads(p.read_text())
    except Exception: return None

def fmt(x, nd=2):
    return "—" if x is None else (f"{x:.{nd}f}" if isinstance(x, float) else str(x))

def clock_of(row: dict) -> str:
    c = str(row.get("clock") or "?")
    if c.startswith("ABSENT"):
        c = "wall-clock s (scenario duration_s)"
    # Director ruling 3 (qa-fleet/1): durations comparable only within boot class, and
    # rows comparable only within one protocol version — carry both into every cell.
    proto = (row.get("protocol") or {}).get("version", "pre-qa-fleet/1")
    boot = row.get("boot_class", "?")
    return f"[{proto} {boot}] {c[:60]}"

def wp_summary(z: dict) -> str:
    if not z: return "—"
    parts = []
    for w in z.get("waypoints") or []:
        t = w.get("target"); o = w.get("outcome", "?")
        stop = w.get("stopped_at")
        extra = ""
        if o != "reached" and stop:
            extra = f" @({stop[0]},{stop[1]})"
            if w.get("metres_to_target"): extra += f" d={w['metres_to_target']}m"
        parts.append(f"({t[0]},{t[1]}):{o}{extra}" if t else o)
    return " → ".join(parts) or "—"

def still_of(z: dict, key: str) -> str:
    s = (z or {}).get(key) or {}
    px = s.get("pixels") or {}
    sp = px.get("spread")
    return f"`{s.get('file','—')}`" + (f" (spread {sp})" if sp is not None else " (pixels absent)")

def admissible(row: dict) -> bool:
    sa = row.get("served_assert") or {}
    return bool(sa.get("match"))

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--wave-dir", action="append", default=[])
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)

    rows: dict[str, dict] = {}     # row name -> {row, tele, wave}
    for wd in a.wave_dir:
        wdir = Path(wd)
        res = load(wdir / "results.json")
        if not res:
            print(f"skip {wd}: no results.json", file=sys.stderr); continue
        for r in res.get("results", []):
            name = r.get("sandbox") or r.get("scenario") or "unnamed"
            # ARTIFACT EXISTENCE (msg_45b1ec hazard 2): a row whose admissibility passed on
            # served_assert + no-error but produced NO files measures nothing. My deliverable
            # is always telemetry + >=1 still, so require len(artifacts) >= 2 here.
            arts = r.get("artifacts") or []
            n_art = len(arts) if isinstance(arts, list) else int(arts or 0)
            tele = (load(wdir / name / "artifacts" / "telemetry.json")
                    or load(wdir / name / "telemetry.json") or r.get("boot_json") or {})
            rows[name] = {"row": r, "tele": tele, "wave": str(wdir), "n_art": n_art}
            # copy committed bytes: jpgs + telemetry only (no videos, no pngs)
            dst = out / name; dst.mkdir(parents=True, exist_ok=True)
            src_dir = wdir / name / "artifacts"
            if not src_dir.is_dir():
                src_dir = wdir / name
            if src_dir.is_dir():
                for f in sorted(src_dir.iterdir()):
                    if f.suffix.lower() in (".jpg", ".jpeg"):
                        shutil.copy2(f, dst / f.name)
            t = src_dir / "telemetry.json"
            if t.is_file(): shutil.copy2(t, dst / "telemetry.json")
        # trimmed wave results for the record
        trim = {"wall_s": res.get("wall_s"), "warm_snapshot": res.get("warm_snapshot"),
                "n_ok": res.get("n_ok"), "n_failed": res.get("n_failed"),
                "teardown": res.get("teardown"),
                "results": [{k: r.get(k) for k in ("sandbox","scenario","verdict","attribution",
                             "build_sha","build_class_kind","tarball_sha256","clock","ok",
                             "duration_s","error","served_assert")} for r in res.get("results", [])]}
        (out / f"results-{wdir.name}.json").write_text(json.dumps(trim, indent=2))

    builds: dict[str, dict] = {}   # short -> {sha, rows by kind}
    for name, e in rows.items():
        rest = name[len("qa3-zones-"):] if name.startswith("qa3-zones-") else name
        short, _, kind = rest.partition("-")
        b = builds.setdefault(short, {"sha": e["row"].get("build_sha", "?"), "rows": {}})
        b["rows"][kind or "main"] = e

    def verdict_cell(e) -> str:
        if not e: return "—"
        row = e["row"]
        if not admissible(row):
            return "UNMEASURABLE (artifact: served_assert.match != true)"
        if e.get("n_art", 99) < 2:
            # records post-mortem: an admissible row with no files is a measurement of nothing
            return f"UNMEASURABLE (artifact: only {e.get('n_art', 0)} artifact(s) landed)"
        # Fleet rule 15 (msg_d40ed4af7d10): a take that could not measure surfaces
        # INCONCLUSIVE (harness) AT THE TABLE with its named skip reason, not in footnotes.
        # The driver's own `unmeasurable` string already names the cause (pool_exhausted,
        # playerDeath, wall-cut) — surface it verbatim; a full-n row with pool exhausted
        # after the last attempt is a PASS, not inconclusive.
        tele = e.get("tele") or {}
        um = tele.get("unmeasurable")
        if um:
            return f"INCONCLUSIVE (harness): {str(um)[:140]}"
        cp = (tele.get("centre_probe") or {}).get("result") or {}
        if cp.get("skipped"):
            return f"INCONCLUSIVE (harness): centre probe skipped — {cp['skipped']}"
        return row.get("verdict", "?")

    L = []
    L.append("# QA Round 3 — fleet-zones: parallel Daytona playthroughs of the four zones\n")
    L.append(f"Generated {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} by "
             "`tools/daytona/qa_fleet/zones/build_report.py` from waves: " +
             ", ".join(f"`{Path(w).name}`" for w in a.wave_dir) + ".\n")
    L.append("Every row names its sha, protocol version and boot class; a row whose "
             "`served_assert.match != true` or whose artifacts did not land is UNMEASURABLE "
             "(an artifact problem), never a game-side FAIL. All browsers ran in Daytona "
             "sandboxes (SwiftShader WebGL2; wave-1 frame trails observed 10-24 fps); the "
             "host only built dists. Kills via gm seams and every rescue are disclosed "
             "per-attempt in the telemetry quoted here.\n")

    # ---------- Table A ----------
    L.append("## A. Zone × build — stills and real-input waypoint walks\n")
    L.append("Walk cells list `target:outcome [@stop (dx m from target)]` — `blocked` means the "
             "player stopped moving under a held KeyW; that is a game-side walkability finding. "
             "The mine row is the merged `mine_interior.cjs` (entrance → drift → chamber).\n")
    hdr = ["zone", "build (sha, clock)"]
    L.append("| " + " | ".join(hdr) + " | walk result | evidence |")
    L.append("|---|---|---|---|")
    for short, b in sorted(builds.items()):
        walk_rows = [(k, b["rows"][k]) for k in ("walk", "abbey-noland") if k in b["rows"]]
        for kind, walk_e in walk_rows:
            wt = (walk_e or {}).get("tele") or {}
            noland = bool(wt.get("noland"))
            zone_map = {z.get("zone"): z for z in wt.get("zones") or []}
            zs = ZONES if kind == "walk" else ["abbey_yard"]
            for z in zs:
                zrec = zone_map.get(z)
                label = f"{z}{' (?noland=1)' if noland else ''}"
                ev = ""
                if zrec:
                    ev = f"arrive {still_of(zrec,'arrive_still')}, on-foot {still_of(zrec,'onfoot_still')}"
                L.append(f"| {label} | {short} `{str(b['sha'])[:9]}` {clock_of((walk_e or {}).get('row',{}))} "
                         f"| {wp_summary(zrec)} | {ev or '—'} |")
        # mine row
        mne = b["rows"].get("mine")
        mt = (mne or {}).get("tele") or {}
        reach = mt.get("interior_reachable") or mt.get("reached") or {}
        mcell = json.dumps(reach, default=str)[:160] if reach else "—"
        L.append(f"| echo_ridge_mine | {short} `{str(b['sha'])[:9]}` {clock_of((mne or {}).get('row',{}))} "
                 f"| {mcell} | verdict: {verdict_cell(mne)} |")
    L.append("")

    # ---------- Table B ----------
    L.append("## B. Quest flow per build — Willem accept → McBride turn-in → §3 L1 gate\n")
    L.append("`§3 answer` states whether Kobold Camp Cleanup was OFFERED by the dialogue at "
             "Level 1 after turning in A Threat Within, quoting the telemetry that proves it.\n")
    L.append("| build (sha) | level/XP boot → after turn-in | quest states | §3 answer (quote) | verdict |")
    L.append("|---|---|---|---|---|")
    for short, b in sorted(builds.items()):
        e = b["rows"].get("quest")
        if not e: continue
        t = e.get("tele") or {}
        lv_b, lv_t = t.get("level_before"), t.get("level_after_turnin")
        xp_b, xp_t = t.get("xp_before"), t.get("xp_after_turnin")
        states = {"boot": t.get("quests_boot"), "after_turnin": t.get("quests_after_turnin"),
                  "end": t.get("quests_end")}
        scell = "; ".join(f"{k}: {v}" for k, v in states.items() if v is not None)
        kobold_end = next((q for q in (t.get("quests_end") or []) if "kobold" in str(q)), None)
        offer = t.get("kobold_offer_panel")
        assist = t.get("debug_assist") or []
        no_offer = [x for x in assist if "no kobold offer" in str(x).lower() or "LAST RESORT" in str(x)]
        if offer and offer.get("quest_title"):
            ans = (f"OFFERED: panel titled “{offer['quest_title']}” with level_after_turnin={lv_t}; "
                   f"quests_end={kobold_end}")
        elif no_offer:
            ans = (f"NOT OFFERED at L1 — driver quote: “{no_offer[0]}”; level_after_turnin={lv_t}, "
                   f"quests_end={kobold_end} (locked-by-level)")
        else:
            ans = f"UNMEASURED — offer panel absent; level_after_turnin={lv_t}, quests_end={kobold_end}"
        L.append(f"| {short} `{str(b['sha'])[:9]}` | L{lv_b} xp{xp_b} → L{lv_t} xp{xp_t} "
                 f"| {scell} | {ans} | {verdict_cell(e)} |")
    L.append("")

    # ---------- Table C ----------
    L.append("## C. Corpse-loot 15-click sweep per build (B38)\n")
    L.append("Gate: `opens + empties == 15`; every SILENT is the B38 defect and lists its click "
             "viewport coords, distance to the corpse and the game's own pick-ray verdict.\n")
    L.append("| build (sha, clock) | opens | empties | silents | n | tally verdict | kill methods | silents detail |")
    L.append("|---|---|---|---|---|---|---|---|")
    for short, b in sorted(builds.items()):
        e = b["rows"].get("loot")
        if not e: continue
        t = e.get("tele") or {}
        tal = t.get("loot_tally") or {}
        det = []
        for s in t.get("silents_detail") or []:
            gp = s.get("game_pick") or {}
            hit = gp.get("hit")
            hit_s = (hit or {}).get("type") if isinstance(hit, dict) else hit
            ta = (s.get("target_after") or {}).get("id") if isinstance(s.get("target_after"), dict) else s.get("target_after")
            # Loot-lane classifier (msg_7954877b8c8a): too-far = harness collision, a
            # live-mob target after the click = ANSWERED (correct play), only a no-answer
            # with router NOT self and no live target is a naked B38 silent.
            said = (s.get("page_said") or "") + " " + ("; ".join(s.get("e_followup", {}).get("chat", [])
                                    ) if isinstance(s.get("e_followup"), dict) else "")
            tag = ""
            if "too far" in said.lower(): tag = " HARNESS-COLLISION(too-far)"
            elif ta and str(ta).startswith(("kobold", "defias", "wolf", "wolves")): tag = " ANSWERED(live-target)"
            det.append(f"#{s.get('n')} @({s.get('click_viewport',[None,None])[0]},{s.get('click_viewport',[None,None])[1]}) "
                       f"d={fmt(s.get('distance_to_corpse_m'))}m pick={hit_s or 'MISS'} tgt_after={ta or '-'} "
                       f"e_opened={ (s.get('e_followup') or {}).get('opened') }{tag}")
        gate = "GATE PASS" if tal and tal.get("opens", 0) + tal.get("empties", 0) == tal.get("n") and tal.get("n", 0) >= 15 \
            else ("GATE FAIL" if tal else "—")
        km = tal.get("kill_methods") or {}
        L.append(f"| {short} `{str(b['sha'])[:9]}` {clock_of(e['row'])} "
                 f"| {tal.get('opens','—')} | {tal.get('empties','—')} | {tal.get('silents','—')} "
                 f"| {tal.get('n','—')} | {gate}; row {verdict_cell(e)} "
                 f"| real {km.get('real_combat','?')} / gm {km.get('gm_killAll','?')} "
                 f"| {('; '.join(det))[:400] or '—'} |")
    L.append("")

    # ---------- Table C2: centre router rows ----------
    centre_rows = [(n, e) for n, e in sorted(rows.items()) if n.endswith("-centre")]
    if centre_rows:
        L.append("## C2. Deterministic screen-centre router probe (B38 root cause)\n")
        L.append("One corpse per row; poses 2.9 / 4.5 / 2.9 / 10 m; the click is REAL at the settled "
                 "corpse pixel; `router` is the game's own Combat.pick answer at that pixel and at "
                 "dead-centre. Pre-fix expectation: `{type:\"self\"}` at 2.9 m + SILENT.\n")
        L.append("| build (sha) | pose m | router@corpse_px | router@centre_px | click | chat tail | settle class |")
        L.append("|---|---|---|---|---|---|---|")
        for name, e in centre_rows:
            t = e.get("tele") or {}
            cp = (t.get("centre_probe") or {})
            res = cp.get("result") or {}
            for cr in res.get("rows") or []:
                rc = json.dumps((cr or {}).get("router_at_corpse_px") or {}, default=str)[:80]
                rn = json.dumps((cr or {}).get("router_at_centre_px") or {}, default=str)[:80]
                r18 = "rule18-full" if cr.get("rule18") else "projection-settled, inter-turn gap"
                st = ""
                if cr.get("same_turn_drift_px") is not None:
                    st = f" drift={cr['same_turn_drift_px']}px"
                L.append(f"| {name} `{str(e['row'].get('build_sha',''))[:9]}` | {fmt(cr.get('stand_off_m'))} "
                         f"| {rc} | {rn} | {cr.get('click_result','—')}{st} "
                         f"| {('; '.join(cr.get('click_chat_tail') or []))[:60]} | {r18} |")
            L.append(f"| **reading** | | {cp.get('reading','—')[:280]} | | | | row {verdict_cell(e)} |")
        L.append("")

    # ---------- Table C3: combat state at spawn (B14 / GAME-KEY1) ----------
    combat_rows = [(n, e) for n, e in sorted(rows.items())
                   if ((e.get("tele") or {}).get("combat_state"))]
    if combat_rows:
        L.append("## C3. Combat state at spawn and first damage (B14 precondition / GAME-KEY1)\n")
        L.append("Read BEFORE the driver touches the toggle; this is the quiet-host evidence the "
                 "load-125 host could not give.\n")
        L.append("| row (sha) | autoAttack@spawn | gcd@spawn | rage@spawn | damageDealt@spawn | after first damage |")
        L.append("|---|---|---|---|---|---|")
        for name, e in combat_rows:
            cs = (e.get("tele") or {}).get("combat_state") or {}
            a, b = cs.get("at_spawn") or {}, cs.get("after_first_damage") or {}
            L.append(f"| {name} `{str(e['row'].get('build_sha',''))[:9]}` | {a.get('autoAttack','—')} "
                     f"| {fmt(a.get('gcd'),3)} | {fmt(a.get('rage'))} | {fmt(a.get('damageDealt'))} "
                     f"| {json.dumps(b, default=str)[:130] or '—'} |")
        L.append("")

    # ---------- Table C4: floaters ----------
    float_rows = [(n, e) for n, e in sorted(rows.items())
                  if ((e.get("tele") or {}).get("floaters"))]
    if float_rows:
        L.append("## C4. floaters_seen (B12 damage-feedback; ccaf gate)\n")
        L.append("max `#floaters > *` children over counted rAF frames; the player-hit probe runs "
                 "under a disclosed gm.aggroAll so the layer is exercised even where swings miss. "
                 "floaters_seen=0 while hits land = B12, by name.\n")
        L.append("| row (sha) | swing max | hit-probe max | hits delta | pool children | idle class | ?text=off | still |")
        L.append("|---|---|---|---|---|---|---|---|")
        for name, e in float_rows:
            fl = (e.get("tele") or {}).get("floaters") or {}
            pr = fl.get("probe") or {}
            unread = " **UNREADABLE**" if fl.get("floaters_unreadable") else ""
            # the sha-named NUMBERS still is itself the gate-(b) signature: it is taken
            # only at a frame with visible floaters, so on-arm rows have it and off-arm
            # rows never can. Report actual bytes on disk, never a wildcard promise.
            adir = Path(e["wave"]) / (e.get("sandbox") or name) / "artifacts"
            numbers_still = bool(adir.is_dir() and any(adir.glob("kobold_hit_numbers_*")))
            still_cell = ("kobold_hit_numbers_*.jpg PRESENT" if numbers_still
                          else "no numbers still (never a visible-floater frame)")
            L.append(f"| {name} `{str(e['row'].get('build_sha',''))[:9]}`{unread} | {fl.get('seen_swing_max','—')} "
                     f"| {fl.get('seen_player_hit_max','—')} | {fmt(pr.get('damage_taken_delta'))} "
                     f"| {fmt(fl.get('pool_children'),0)} | {fl.get('idle_class','—')} "
                     f"| {'YES' if (e.get('tele') or {}).get('text_off') else 'no'} "
                     f"| {still_cell} |")
        L.append("")

    # ---------- walkable summary + notes ----------
    L.append("## Notes\n")
    L.append("- `tools/daytona/qa_fleet/zones/zone_walk_sweep.cjs` rows marked `v` absent are the v1 "
             "driver (no chat-tab scrape); v2 adds the read-only chat-channel scrape (Info-tab evidence).\n")
    (out / "REPORT.md").write_text("\n".join(L))
    print(json.dumps({"rows": len(rows), "builds": sorted(builds), "out": str(out)}))
    return 0

if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""make_index_rows.py — turn landed captures into paste-ready rows for
playtests/round3/qa-fleet/INDEX.md, plus the verdict block for records/REPORT.md.

    python3 tools/daytona/qa_fleet/records/make_index_rows.py \
        [--root playtests/round3/qa-fleet/records] [--results /tmp/opencode/qa3rec]

It never invents a number: a cell whose telemetry field is absent prints `unmeasured`, and a leg
whose fleet row lacks `served_assert.match == true` is reported as INADMISSIBLE and excluded from
the Videos rows (the lane's admissibility rule, enforced in code rather than in prose).

Pairings live in one table (PAIRS) so the INDEX, the pair cards built by build_pairs.sh and the
verdicts in REPORT.md all agree about which leg is the before and which is the after — the last
time three lists of that existed they disagreed.
"""
from __future__ import annotations
import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from summarise_captures import LEGS, motion_line, verdict_inputs  # noqa: E402

# feature -> (label, before leg, before beat, after leg, after beat). after leg None = the lane
# branch has no commits, so the row is BEFORE-ONLY and must say "pending", not "no change".
PAIRS = [
    ("§2 Abbey notice board slams into the camera", "fix-camera-collision-ui", "before-cam", "sign", "main-cam", "sign"),
    ("§2 Abbey wall walkway / parapet collision", "fix-camera-collision-ui", "before-cam", "parapet", "main-cam", "parapet"),
    ("§6 Notice-board text routing (chat vs tracker)", "fix-camera-collision-ui", "before-cam", "notice", "main-cam", "notice"),
    ("§2 Echo Ridge mine walkability", "mine-walk-r3", "main-cam", "mine", "mine-after", "mine"),
    ("§5 River / waterfall water + lighting", "world-atmosphere-water", "main-visual", "water", "atmo-after", "water"),
    ("§5 Abbey interior kit", "abbey-interior-kit", "main-visual", "interior", "interior-after", "interior"),
    # after leg is the ART-LANE TIP (82dc498, 3 src commits past 3cdbeec). The 3cdbeec row filmed in
    # wave 3 stays in the wave log, labelled dated — a dated row without a date reads as current.
    ("§4 Mob/NPC silhouettes (Forma character kit)", "art-forma-characters", "main-visual", "silhouette", "chars-tip", "silhouette"),
    # §1/§3 were planned as BEFORE-only on the belief that the loot lane had no commits. That was
    # wrong: fix-loot-quests-mine is 10 commits ahead of origin/main (tip 322ca15) and two of them
    # are the B38 fix, so the after legs exist and are filmed at the lane tip.
    # BEFORE leg is lootlane-before, NOT main-cam: the wave-1/3 main-cam loot3 takes clicked a
    # LIVING fleeing mob (kill failed) and their silent_dropped_clicks was my harness. Both legs of
    # this pair were filmed by driver 28ed5ab with corpse_confirmed gating the clicks.
    ("§1 B38 corpse-loot reliability + the missing visual tell", "fix-loot-quests-mine",
     "lootlane-before", "loot3", "lootlane-after", "loot3"),
    ("§3 Level-1 quest flow gating", "fix-loot-quests-mine (ships no quest change)",
     "main-visual", "quest", "lootlane-after", "quest"),
    # the mine lane shipped a second fix after 746313f (drift-bay sky slit), and 746313f is NOT an
    # ancestor of the lane tip, so the shipping state gets its own row rather than a footnote
    ("§2 Echo Ridge mine — lane tip (walkability + drift-bay sky slit + lantern light)", "fix-loot-quests-mine",
     "main-cam", "mine", "lootlane-after", "mine"),
    # main-side P1, filed as ONE row per the coordinator: before 0bb2929, after fe021b4 (tight) and
    # 16bbb15 (tip, also the leg that must show a real soundtrack)
    # §5's water row likewise carries the ATMO-LANE TIP (5cb19fa, 9 commits past fc1326a) as its after
    ("§5 River / waterfall — lane tip", "world-atmosphere-water", "main-visual", "water", "atmo-tip", "water"),
    ("P1 Defias double headwear (main-side regression)", "art-forma-characters",
     "main-defias", "defias", "mainfix-defias", "defias"),
]

DEFIAS_TIP = ("maintip-defias", "defias")


def load_leg(root: Path, name: str):
    if not name:
        return None, None, None
    leg = root / name
    tfile = next((c for c in (leg / "telemetry.json", leg / "artifacts/telemetry.json") if c.is_file()), None)
    if not tfile:
        return leg, None, None
    t = json.loads(tfile.read_text())
    beats = {}
    for beat, b in (t.get("beats") or {}).items():
        bf = tfile.parent / f"beat_{beat}.json"
        if bf.is_file():
            try:
                b = {**b, **json.loads(bf.read_text()).get("out", {})}
            except Exception:
                pass
        beats[beat] = b
    return leg, t, beats


def audio_cell(b: dict) -> str:
    """The three numbers that make 'audio present' a fact, plus the honest discriminator for
    'did the audio LANE change anything': mirrored_node_classes is which nodes actually reach
    ctx.destination, and the master GainNode is what 16bbb15's lane contributed. Presence is not
    content, so the quiet-pose dB is quoted separately by REPORT.md."""
    if not b:
        return "unmeasured"
    tap = ((b.get("audio_capture") or {}).get("tap") or {})
    nodes = tap.get("mirrored_node_classes")
    lv = b.get("audio_level") or {}
    st = b.get("audio_stream") or {}
    bits = [str(b.get("audio") or "unmeasured")]
    if nodes is not None:
        gain = "GainNode" in (nodes or [])
        bits.append(f"nodes={nodes} master_fader={'yes' if gain else 'no (no master GainNode reaches destination)'}")
    if st:
        bits.append(f"stream={st.get('codec_name')}/{st.get('sample_rate')}Hz/{st.get('channels')}ch @{st.get('bit_rate_bps')}bps dur={st.get('duration_s')}s")
    if lv:
        bits.append(f"level mean={lv.get('mean_db')}dB max={lv.get('max_db')}dB silent_carrier={lv.get('silent_carrier')}")
    return " | ".join(bits)


def size_of(b: dict) -> str:
    n = (b.get("verify") or {}).get("size_bytes")
    return f"{n / 1048576:.2f} MB" if n else "unmeasured"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="playtests/round3/qa-fleet/records")
    ap.add_argument("--results", default="/tmp/opencode/qa3rec")
    a = ap.parse_args()
    root = Path(a.root)

    admissible: dict[str, object] = {}
    boots: dict[str, str] = {}
    protocols: dict[str, str] = {}
    durations: dict[str, object] = {}
    sandboxes: list[str] = []
    revs: dict[str, str] = {}   # leg name -> the sandbox name whose row decided it
    boot_mismatch: list[str] = []
    for rf in sorted(Path(a.results).glob("**/results.json")):
        try:
            data = json.loads(rf.read_text())
        except Exception:
            continue
        for row in data.get("rows", []) or data.get("results") or []:
            nm = row.get("sandbox") or row.get("name")
            if not nm:
                continue
            # results.json is keyed by SANDBOX name (qa3-<driver rev>-<leg>) while this lane's
            # directories are the bare leg name. Keyed as-is, every row came back
            # "unmatched-row" and the table would have declared ten admissible captures
            # inadmissible. Stripping the rev prefix is the same fact the name encodes; files are
            # processed in sorted order, so a later wave re-filming a leg legitimately overrides
            # the earlier wave's verdict for that leg name (and _rev records which wave answered).
            sa = row.get("served_assert") or {}
            ph = row.get("phases") or {}
            sandboxes.append(nm)
            base = re.sub(r"^qa3-[0-9a-f]{7,40}-", "", nm)
            ok = bool(sa.get("match")) and not row.get("error")
            admissible[nm] = ok
            if base != nm:
                admissible[base] = ok
                revs[base] = nm
            # boot class, read from the phases rather than assumed: apt 0.0 means the warm snapshot
            boots[nm] = "warm" if ph.get("apt") in (0, 0.0) else "cold"
            # declared-vs-measured: the telemetry's protocol.boot_class comes from an env var, so the
            # fleet's phase timings win, and a disagreement is printed rather than smoothed over
            declared = ((row.get("protocol") or {}).get("boot_class_declared")
                        or (row.get("protocol") or {}).get("boot_class"))
            if declared and declared != boots[nm]:
                boot_mismatch.append(f"{nm}: declared {declared}, measured {boots[nm]} (apt={ph.get('apt')}s)")
            durations[nm] = row.get("duration_s")
            protocols[nm] = str(((row.get("protocol") or {}).get("version")) or "unrecorded")

    print("== INDEX: Wave log row ==")
    print()
    ok_legs = [n for n in sorted(set(sandboxes)) if admissible.get(n)]
    print(f"| records (before/after video) | {date.today().isoformat()} | "
          + "f181f65 → f658ba7, 746313f, fc1326a, 3cdbeec, 29a638a, 0bb2929 → fe021b4 → 16bbb15"
          + f" | {len(set(sandboxes))} sandbox(es) | {len(ok_legs)}/{len(set(sandboxes))} legs served-asserted; "
          + "protocol " + (next(iter({p for p in protocols.values()}), "unrecorded"))
          + "; boot " + (next(iter({b for b in boots.values()}), "unrecorded"))
          + " (apt 0.0, host-built dist served) | `playtests/round3/qa-fleet/records/` |")

    # A retired row should be visible as retired. The manifest lives in the records dir so the table
    # cannot drift from it, and a row is superseded only for a reason about the instrument or the
    # artifact — never because the number was inconvenient.
    superseded = {}
    notes_only = {}
    sup_file = root / "superseded.json"
    if sup_file.is_file():
        try:
            for r in (json.loads(sup_file.read_text()).get("rows") or []):
                if r.get("index_stamp") is False:
                    notes_only[(r.get("leg"), r.get("beat"))] = r   # retired instrument, no live row to stamp
                else:
                    superseded[(r.get("leg"), r.get("beat"))] = r
        except Exception as e:
            print(f"(superseded.json unreadable: {e})", file=sys.stderr)

    print()
    print("== INDEX: Videos rows (paste under `## Videos`) ==")
    print()
    verdict_lines: list[str] = []
    for feature, lane, bleg, bbeat, aleg, abeat in PAIRS:
        _, bt, bb = load_leg(root, bleg)
        _, at, ab = load_leg(root, aleg)
        bsha = (bt or {}).get("page_build") or "?"
        asha = (at or {}).get("page_build") or ("pending" if not aleg else "?")
        b_adm = admissible.get(bleg, "unmatched-row")
        a_adm = admissible.get(aleg, "unmatched-row") if aleg else None
        bv = (bb or {}).get(bbeat) or {}
        av = (ab or {}).get(abeat) if abeat else {}
        bvid = f"`{bleg}/{bbeat}.mp4` ({size_of(bv)})" if bv.get("verify") else "MISSING"
        avid = ("—" if not aleg else (f"`{aleg}/{abeat}.mp4` ({size_of(av)})" if (av or {}).get("verify") else "MISSING"))
        cells = [
            f"{feature} (`{lane}`)",
            f"`{bsha}` → `{asha}`",
            bvid,
            avid,
            f"`{bleg}/{bbeat}_sheet.jpg`" + ("" if not aleg else f", `{aleg}/{abeat}_sheet.jpg`"),
        ]
        note = ""
        for key in ((bleg, bbeat), (aleg, abeat)):
            if key in superseded:
                note += (f" ⚠️ **SUPERSEDED** — {superseded[key]['reason'][:110]}… "
                         f"→ use `{superseded[key]['superseded_by']}`")
        if b_adm is not True:
            note = f" ⚠️ before leg inadmissible (served_assert={b_adm})"
        if a_adm is not None and a_adm is not True:
            note += f" ⚠️ after leg inadmissible (served_assert={a_adm})"
        print("| " + " | ".join(cells) + " |" + note)
        verdict_lines.append(f"### {feature} — lane `{lane}`")
        verdict_lines.append(f"- before `{bsha}` ({bleg}/{bbeat}) served_assert={b_adm} boot={boots.get(bleg, '?')} "
                             f"driver_rev={(bt or {}).get('driver_rev')}")
        if bv:
            verdict_lines.append("  - " + motion_line(bbeat, bv))
            verdict_lines.append("  - inputs: " + json.dumps({k: v for k, v in verdict_inputs(bbeat, bv).items() if k != "rule"}))
        if aleg:
            verdict_lines.append(f"- after `{asha}` ({aleg}/{abeat}) served_assert={a_adm} boot={boots.get(aleg, '?')} "
                                 f"driver_rev={(at or {}).get('driver_rev')}")
            if av:
                verdict_lines.append("  - " + motion_line(abeat, av))
                verdict_lines.append("  - inputs: " + json.dumps({k: v for k, v in verdict_inputs(abeat, av).items() if k != "rule"}))
                verdict_lines.append("  - rule: " + str(verdict_inputs(abeat, av).get("rule")))
        else:
            verdict_lines.append("- after: PENDING — the lane branch has no commits ahead of main, so there is "
                                 "nothing to film; the before record stands alone and the row says so.")
        verdict_lines.append(f"- audio (before): {audio_cell(bv)}")
        if av:
            verdict_lines.append(f"- audio (after): {audio_cell(av)}")
        verdict_lines.append("")

    # the tip leg of the Defias pair is quoted separately: it is the one that must show the track
    _, tt, tb = load_leg(root, DEFIAS_TIP[0])
    if tb:
        tv = tb.get(DEFIAS_TIP[1]) or {}
        verdict_lines.append("### P1 defias — tip leg (audio contract witness)")
        verdict_lines.append(f"- build `{(tt or {}).get('page_build')}` served_assert={admissible.get(DEFIAS_TIP[0], 'unmatched-row')} "
                             f"boot={boots.get(DEFIAS_TIP[0], '?')}")
        verdict_lines.append("  - " + motion_line(DEFIAS_TIP[1], tv))
        verdict_lines.append(f"- audio: {audio_cell(tv)}")
        verdict_lines.append(f"- audio_capture: {json.dumps(tv.get('audio_capture'))[:600]}")
        verdict_lines.append("")

    if boot_mismatch:
        print()
        print("== boot class: declared != measured (measured wins) ==")
        for m in boot_mismatch:
            print(f"- {m}")
        print()

    retired = dict(notes_only)
    retired.update(superseded)
    if retired:
        print()
        print("== REPORT.md: Superseded rows (kept on purpose) ==")
        print()
        for (leg, beat), r in retired.items():
            print(f"- `{leg}/{beat}` — recorded {r.get('recorded_at')}; superseded by "
                  f"`{r.get('superseded_by')}`. {r.get('reason')}")
        print()

    print()
    print("== REPORT.md verdict material ==")
    print()
    print("\n".join(verdict_lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())

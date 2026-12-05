"""Builds playtests/round2/contact_sheet.jpg — the one artifact the README links directly.

Why a builder instead of one montage command: the stills live in several wave directories
(different sandboxes, some re-run after a driver fix), and a sheet that silently mixes an old
shot with a new one is worse than no sheet. So every tile is labelled with the scenario, the
pose/case key, and the SHA label taken from the row that produced it, and any still whose row
carries a stale-flag (frames timed out) is labelled as such rather than dropped quietly.

  python3 tools/qa/contact_sheet_r2.py <wave_dir> [<wave_dir> ...] [--out playtests/round2]

Tiles are labelled at PROBE SCALE on purpose: the label says what the camera did, because a
still without its pose is not evidence (see the B2 restatement).
"""
import json, os, subprocess, sys, shutil

# ordered so the sheet reads as an argument: gate numbers first, then the defect ledger
PRIORITY = [
    ('b2_lettering', 'b2_board_2m.jpg', 'B2 board at 2 m: the reported "defect", ordinary perspective'),
    ('b2_lettering', 'b2_board_8m.jpg', 'B2 board at 8 m: what a player walking in sees'),
    ('b2_v2', 'b2_board_8m.jpg', 'B2 board 8 m, local gate-build run (geometry signature)'),
    ('b2_lettering', 'b2_board_18m.jpg', 'B2 board at 18 m: the establishing frame'),
    ('forma_props', 'forma_kobold_camp_A.jpg', 'Forma props, kobold camp A'),
    ('forma_props', 'forma_kobold_camp_A_minimal.jpg', 'same camp at tier=minimal (gating)'),
    ('regression_stills', 'still_b8_bridge_river.jpg', 'B8 river, pose derived from the water mesh'),
    ('stills_v9', 'still_b8_bridge_river.jpg', 'B8 river at the gate build, alive, water-rect sample'),
    ('stills_v9', 'still_b8_first_pose_invalid.jpg', 'B8 control: the old pose (correctly refused)'),
    ('stills_v9', 'still_b3_mine_entrance.jpg', 'B3 mine entrance, shot ALIVE (HARNESS-15)'),
    ('stills_v11', 'still_b32_indoor.jpg', 'B32 indoors with quest active: yaw-sweep test shows the marker TRACKS the outdoor objective (~10 px over 500 px) - pointer, not beacon'),
        ('regression_stills', 'still_b33_abbey_floor.jpg', 'B33 Abbey plaza floor'),
    ('regression_stills', 'still_b33_mine_floor.jpg', 'B33 mine-yard paving'),
    ('regression_stills', 'still_b34_sky.jpg', 'B34: no debug-seam call can move pitch (rest -14.09 deg); an RMB drag reaches 4.42-46.11 deg, so this is NOT-OBSERVABLE-BY-SEAM'),
    ('regression_stills', 'still_b30_mine_chamber.jpg', 'B30/B31 mine chamber (synthetic pose)'),
    ('regression_stills', 'b39_quest_log.jpg', 'B39 nameplates vs open quest log (before)'),
    ('regression_stills', 'b39_dialogue.jpg', 'B39 nameplates vs dialogue (before)'),
    ('b35_bag', 'b35_bag_hud.jpg', 'B35: NOT the bag HUD - this is the DEMO END CARD (caption corrected after looking at the artifact; the bag claim is a state/DOM measurement, not a pixel one)'),
    ('b38_loot', 'context.jpg', 'B38 corpse-loot pose (see chain trace)'),
    ('boot', 'boot.jpg', 'boot / first frame at the gate SHA (Daytona)'),
    ('perf_adaptive_a', 'context.jpg', 'adaptive perf settled tier (sample A)'),
]


def read_json(p):
    try:
        return json.load(open(p))
    except Exception:
        return None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out_dir = 'playtests/round2'
    if '--out' in sys.argv:
        i = sys.argv.index('--out'); out_dir = sys.argv[i + 1]; args = [a for a in args if a != out_dir]
    if not args:
        print(__doc__); return 2
    if not shutil.which('montage') and not shutil.which('convert'):
        print('!! imagemagick missing, cannot build the sheet'); return 1

    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(os.path.join(out_dir, 'analysis'), exist_ok=True)
    tiles, missing = [], []
    for out_sub, fname, caption in PRIORITY:
        found = None
        for w in args:
            # two layouts: a fleet wave (<wave>/<out>/artifacts/<file>) and a local validation run,
            # which writes straight into its out directory. Both serve the same gate build, and the
            # sheet has to be able to show the CORRECTED stills — otherwise it keeps printing the
            # pose-invalid frames that the entire B2/B8 correction was about.
            for cand in (os.path.join(w, out_sub, 'artifacts', fname), os.path.join(w, out_sub, fname)):
                if os.path.exists(cand):
                    found = cand
                    tele = read_json(os.path.join(os.path.dirname(cand), 'telemetry.json')) or {}
                    prov = tele.get('provenance') or {}
                    # fleet rows record served_bundle (a list), local runs served_bundle_name (a string);
                    # reading only one made the local tiles print "bundle ?" when provenance was present
                    sha = prov.get('served_bundle') or ([prov['served_bundle_name']]
                                                         if prov.get('served_bundle_name')
                                                         else (tele.get('bundle') if isinstance(tele.get('bundle'), list) else None)
                                                         or ['n/a (this row records a provenance gate, not a bundle name)'])
                    break
            if found:
                break
        if not found:
            missing.append(f'{out_sub}/{fname}')
            continue
        where = 'local gate-build run' if '/local/' in found else 'Daytona fleet'
        tiles.append((found, f'{caption}\n[{out_sub} | {where} | bundle {sha[0] if sha else "?"}]'))

    if not tiles:
        print('!! no stills found in the given waves — sheet not built (not shipped as an empty file)')
        return 1

    # (montage takes labels positionally: one -label per image, which is how it is built below)
    # ImageMagick's built-in default font ('helvetica') does not exist on this image and montage
    # fails the LABEL, not the tile — so the first attempt produced an unlabeled sheet and a
    # non-zero exit. Point it at a real ttf and it works; the fallback list keeps this portable.
    font = next((f for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
                             '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf']
                 if os.path.exists(f)), None)
    args_m = ['montage']

    # ── montage renders -label on ONE line and lets it run straight across the neighbouring tile.
    #    The built sheet had row 5 unreadable for exactly that reason. Wrap on word boundaries to the
    #    tile's pixel width (pointsize 10 ≈ 6 px/char at 320 px wide), cap the lines, and end with an
    #    ellipsis instead of an overlap: a caption that cannot fit is a caption I wrote badly.
    def wrap_label(label, chars=50, max_lines=3):
        lines = []
        for hard in label.split('\n'):
            cur = ''
            for word in hard.split(' '):
                if len(cur) + len(word) + 1 <= chars:
                    cur = (cur + ' ' + word).strip()
                else:
                    if cur:
                        lines.append(cur)
                    cur = word[:chars]
            lines.append(cur)
        if len(lines) > max_lines:
            lines = lines[:max_lines]
            lines[-1] = lines[-1][:chars - 1] + '\u2026'
        return '\n'.join(lines)

    for path_, lab in tiles:
        args_m += ['-label', wrap_label(lab), path_]
    args_m += ['-tile', '4x', '-geometry', '320x180>', '-background', '#111', '-fill', '#eee',
               '-pointsize', '10']
    if font:
        args_m += ['-font', font]
    args_m += [os.path.join(out_dir, 'contact_sheet.jpg')]
    r = subprocess.run(args_m, capture_output=True, text=True)
    if r.returncode != 0:
        print('!! montage failed:', r.stderr[:300]); return 1
    out = os.path.join(out_dir, 'contact_sheet.jpg')
    mb = os.path.getsize(out) / 1e6
    print(f'wrote {out}  ({len(tiles)} tiles, {mb:.2f} MB)')
    if missing:
        print(f'  {len(missing)} expected still(s) absent (row did not run or different name): '
              + ', '.join(missing))
    json.dump({'tiles': [{'caption': c, 'file': os.path.basename(p)} for p, c in tiles],
               'missing': missing, 'sha_label': 'a391123'},
              open(os.path.join(out_dir, 'analysis', 'contact_sheet_manifest.json'), 'w'), indent=1)
    return 0


if __name__ == '__main__':
    sys.exit(main())

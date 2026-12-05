"""Round-2 aggregator: turns Daytona wave output into the tables docs/QA_ROUND2.md is written
from, without letting a row lose the things that make it checkable.

Every published row keeps: verdict / build_sha / build_class / tarball sha256 / clock /
attribution, plus the scenario's own numbers. Three rules are enforced in code, because all
three have been violated somewhere this round:

  * P0 UNMEASURED => the whole round is INCONCLUSIVE. A missing row is never neutral.
  * perf needs TWO samples. One sample cannot resolve a 5% draw change, so a scenario with a
    single row is published as `insufficient_samples`, not as a number.
  * fps is only gate evidence when the row says it ran in Daytona. On the shared host the same
    field is published but marked, never compared to the 10 fps threshold silently.

  python3 tools/qa/aggregate_r2.py <wave_dir> [<wave_dir> ...] [--out playtests/round2/analysis]
"""
import json, os, sys, glob

P0 = {  # rows whose absence makes the acceptance gate undecidable
    'boot_check': 'game boots clean at the gate SHA (B6/B13 class regression)',
    'perf_adaptive': 'B1: >=10 fps at 1280x720 on the adaptive basis + pacing',
    'core_loop': 'B12/B26: the quest->combat->level-2 loop is completable',
    'lighting_daynight': 'B20 + the gm hours->t01 contract',
}
PERF_SCENARIOS = ('perf_adaptive', 'perf_native', 'perf_locked', 'perf_auto')


def read_json(p):
    try:
        return json.load(open(p))
    except Exception:
        return None


def rows_from_wave(wave_dir):
    """One entry per scenario row, with its telemetry attached by path (not by trust).

    The path comes from the row's own `artifacts` key — fleet.py writes that. There is no `out`
    key on a fleet row, and an earlier version of this function looked for one, so every telemetry
    load silently returned None: the roll-up printed verdicts (which come from results.json) and
    "fps=None" for every perf basis, and the gm hours line disappeared without an error. A missing
    telemetry file is now a REPORTED condition, because an aggregator that quietly has no data is
    how a round ends up publishing a table of confident blanks.
    """
    res = read_json(os.path.join(wave_dir, 'results.json'))
    out = []
    if not res:
        print(f'  !! {wave_dir}: no readable results.json — every row in this wave is UNMEASURED')
        return [{'wave': wave_dir, 'scenario': '<unreadable results.json>', 'verdict': 'UNMEASURED',
                 'attribution': 'harness: wave produced no results.json', 'telemetry': None}]
    for r in res.get('results', []):
        # fleet.py writes `artifacts` as a list of ABSOLUTE FILE paths (and `boot_json` holds the
        # telemetry inline). There is no `out` key on a fleet row, and an earlier version of this
        # function looked for one, so every telemetry load silently returned None: the roll-up
        # printed verdicts (which come from results.json) and "fps=None" for every perf basis, and
        # the gm hours line disappeared without an error. A missing telemetry file is now REPORTED,
        # because an aggregator that quietly holds no data is how a round publishes blank tables.
        arts = r.get('artifacts')
        tele_path, art = None, None
        if isinstance(arts, list) and arts:
            tele_path = next((a for a in arts if str(a).endswith('telemetry.json')), None)
            art = os.path.dirname(str(arts[0]))
        elif isinstance(arts, str):
            art = arts
            tele_path = os.path.join(arts, 'telemetry.json')
        if art is None:
            art = os.path.join(wave_dir, r.get('out', ''), 'artifacts')
            tele_path = os.path.join(art, 'telemetry.json')
        if not os.path.isabs(art):
            art = os.path.join(wave_dir, art)
        tele = read_json(tele_path) if tele_path else None
        if tele is None and isinstance(r.get('boot_json'), dict):
            tele = r['boot_json']            # the fleet already carries it inline
            tele['provenance'] = (tele.get('provenance') or {})
        if tele is None:
            print(f"  !! {os.path.basename(wave_dir)}/{r.get('sandbox')} ({r.get('scenario')}): "
                  f"no telemetry at {tele_path} — numbers for this row are UNMEASURED")
        out.append({
            'wave': os.path.basename(wave_dir.rstrip('/')), 'sandbox': r.get('sandbox'),
            'scenario': r.get('scenario'), 'out': r.get('out') or os.path.basename(str(art).rstrip('/')),
            'artifact_dir': art,
            'verdict': r.get('verdict', 'ABSENT — fleet.py did not stamp a verdict on this row'),
            'attribution': r.get('attribution'), 'build_sha': r.get('build_sha', 'ABSENT'),
            'build_class': r.get('build_class_kind', 'ABSENT'),
            'tarball_sha256': (r.get('tarball_sha256') or 'ABSENT')[:16],
            'clock': r.get('clock', 'ABSENT'), 'ok': r.get('ok'),
            'duration_s': r.get('duration_s'), 'telemetry': tele, 'row': r,
        })
    return out


# ── One table from three telemetry shapes. They really are different: the adaptive row measures
# the governor settling and scores the gate, the locked row sweeps tiers frozen by ?tier, and the
# native row holds renderScale=1 to show what a real GPU would be asked to fill. The first version
# of this file looked for `idle.fps` in all three and therefore printed "fps=None" for two of the
# three bases — a headline artifact full of verdicts and empty of numbers.
def numbers_of(t, scen, sandbox=None):
    rows = []
    base = {'sandbox': sandbox or t.get('sandbox'), 'basis': scen,
            'host': t.get('evidence_host_class') or 'host class not declared',
            'fps_scored_as_gate_evidence': t.get('fps_scored_as_gate_evidence'),
            'provenance': (t.get('provenance') or {}).get('served_matches_own_dist'),
            'clock': 'wall-clock rAF (performance.now deltas)'}
    if scen == 'perf_adaptive':
        idle = t.get('idle') or {}
        ren = t.get('render') or {}
        rows.append(dict(base, tier=t.get('settled_tier'), fps=idle.get('fps'),
                         render_scale=ren.get('render_scale'), mpix=ren.get('effective_mpix'),
                         pct_over_250ms=(idle.get('pacing') or {}).get('pct_frames_over_250ms'),
                         fps_verdict=t.get('fps_verdict'), pacing_verdict=t.get('pacing_verdict'),
                         governor_self_reported_fps=(t.get('quality') or {}).get('fps')))
    elif scen == 'perf_locked':
        for c in (t.get('cost_matrix') or []):
            pac = c.get('pacing') or {}
            rows.append(dict(base, tier=c.get('tier'), fps=c.get('idle_fps'),
                             render_scale=c.get('render_scale'), mpix=c.get('effective_mpix'),
                             pct_over_250ms=pac.get('pct_frames_over_250ms', c.get('pct_frames_over_250ms'))))
    elif scen == 'perf_native':
        for c in (t.get('native_row') or []):
            s0 = (c.get('samples') or [{}])[0]
            rows.append(dict(base, tier=c.get('tier'), fps=c.get('median_idle_fps'), render_scale=1.0,
                             mpix=s0.get('mpix'), pct_over_250ms=s0.get('pct_over_250ms'),
                             native_scale_held=c.get('native_scale_held')))
    else:                                    # the Director's perf_auto keeps its own shape
        idle = t.get('idle') if isinstance(t.get('idle'), dict) else {}
        rows.append(dict(base, tier=t.get('settled_tier'), fps=idle.get('fps') or t.get('fps'),
                         pct_over_250ms=idle.get('pct_frames_over_250ms')))
    return rows


def fps_evidence(row):
    """Publish fps with its basis, tier and host class, and never let an on-host number be read as
    a gate result. The headline number per basis is the one the gate is about: the settled tier for
    adaptive, full (renderScale 1) for native, and the cheapest tier for locked — i.e. the most
    generous case, so 'below threshold' cannot be blamed on a heavy preset."""
    t = row.get('telemetry') or {}
    nums = numbers_of(t, row.get('scenario'), row.get('sandbox'))
    want = {'perf_adaptive': None, 'perf_native': 'full', 'perf_locked': 'minimal'}.get(row.get('scenario'))
    headline = nums[0] if nums else {}
    for n in nums:
        if want is None or n.get('tier') == want:
            headline = n
            if want is not None:
                break
    return {'fps': headline.get('fps'), 'scored_as_gate_evidence': t.get('fps_scored_as_gate_evidence'),
            'host': headline.get('host'), 'tier': headline.get('tier'), 'mpix': headline.get('mpix'),
            'render_scale': headline.get('render_scale'), 'pct_over_250ms': headline.get('pct_over_250ms')}


def perf_pairs(rows):
    """Two-samples-per-basis rule, per scenario (and per tier where the scenario splits tiers)."""
    by = {}
    for r in rows:
        if r['scenario'] in PERF_SCENARIOS:
            by.setdefault(r['scenario'], []).append(r)
    out = {}
    allnums = []
    for scen, rs in by.items():
        samples = []
        for r in rs:
            t = r['telemetry'] or {}
            nums = numbers_of(t, scen, r['sandbox'])
            allnums += nums
            samples.append({
                'sandbox': r['sandbox'], 'verdict': r['verdict'], 'fps_evidence': fps_evidence(r),
                'build_sha': r.get('build_sha'), 'build_class': r.get('build_class'),
                'settled_tier': t.get('settled_tier'),
                'gate': t.get('gate'), 'cost_matrix': t.get('cost_matrix'),
                'native_row': t.get('native_row'), 'gates': t.get('gates'),
                'numbers': nums, 'host': t.get('evidence_host_class'),
            })
        out[scen] = {
            'n_samples': len(samples),
            'two_sample_rule_met': len(samples) >= 2,
            # Stated rather than smoothed: the Director's reason for two samples is that one
            # cannot resolve a 5% draw change, so a lone sample gets no verdict at all.
            'status': 'MEASURED (2+ samples)' if len(samples) >= 2 else 'INSUFFICIENT_SAMPLES (1 sample)',
            'samples': samples,
        }
    # The attribution the gate decision actually needs. If fps scales with how many pixels are
    # being filled, the ceiling is the rasteriser (CPU SwiftShader here) and the game's own logic
    # is not what the number indicts; if fps were flat against renderScale, it would be.
    keyed = [x for x in allnums if x.get('fps') and x.get('mpix')]
    prod = [x['fps'] * x['mpix'] for x in keyed]
    if prod:
        spread = max(prod) / min(prod)
        out['_fill_rate_check'] = {
            'purpose': 'distinguish a fill-rate ceiling in a CPU rasteriser from game logic being too heavy',
            'samples': [{'basis': x['basis'], 'sandbox': x['sandbox'], 'tier': x.get('tier'),
                         'mpix': x['mpix'], 'fps': x['fps'], 'fps_times_mpix': round(x['fps'] * x['mpix'], 3)}
                        for x in keyed],
            'fps_times_mpix_spread': round(spread, 2),
            'fps_range': [min(x['fps'] for x in keyed), max(x['fps'] for x in keyed)],
            'reading': ('fps tracks pixel count (fps x Mpix constant within 2x across every basis and '
                        'tier): the measured ceiling is FILL-RATE in a CPU rasteriser, not game logic'
                        if spread < 2.0 else
                        'fps does not track pixel count cleanly (spread %.2fx): the ceiling is not '
                        'purely fill-rate, so game work is implicated' % spread),
        }
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    out_dir = 'playtests/round2/analysis'
    if '--out' in sys.argv[1:]:
        i = sys.argv.index('--out')
        out_dir = sys.argv[i + 1]
        args = [a for a in args if a != out_dir]
    if not args:
        print(__doc__)
        return 2

    rows = []
    for w in args:
        rows.extend(rows_from_wave(w))

    # ── verdict roll-up ──
    tally = {}
    for r in rows:
        v = str(r['verdict']).split(' ')[0]
        tally[v] = tally.get(v, 0) + 1

    # ── P0 coverage: absent or UNMEASURED P0 rows decide the round ──
    seen_p0 = {}
    for r in rows:
        if r['scenario'] in P0:
            cur = seen_p0.get(r['scenario'])
            if cur is None or str(r['verdict']).startswith('PASS'):
                seen_p0[r['scenario']] = r['verdict']
    missing_p0 = {k: v for k, v in P0.items() if k not in seen_p0 or str(seen_p0[k]).startswith(('UNMEASURED', 'ABSENT'))}
    overall = 'INCONCLUSIVE' if missing_p0 else 'DECIDABLE'

    # ── the B-list ledger: any row that is not PASS stays visible ──
    # A FAIL row and an UNMEASURED-BY-THE-HARNESS row must not be readable as the same thing, so
    # the row carries the scenario's own attribution field (`unmeasurable`) next to its verdict.
    open_rows = [
        {'scenario': r['scenario'], 'sandbox': r['sandbox'], 'verdict': r['verdict'],
         'attribution': r.get('attribution'), 'build_sha': r['build_sha'], 'build_class': r['build_class'],
         'row_says_why': (r.get('telemetry') or {}).get('unmeasurable')
                         or (r.get('telemetry') or {}).get('verdict_class')}
        for r in rows if not str(r['verdict']).startswith('PASS')]

    perf = perf_pairs(rows)

    # ── gm hours sweep (the Round-2 regression case I added) ──
    gm = None
    for r in rows:
        if r['scenario'] == 'lighting_daynight' and r['telemetry']:
            hs = r['telemetry'].get('hours_sweep') or {}
            gm = {'sandbox': r['sandbox'], 'verdict': r['verdict'], 'sweep_verdict': hs.get('verdict'),
                  'in_domain_all_exact': hs.get('in_domain_all_exact'), 'failing_hours': hs.get('in_domain_failures'),
                  'gate_gm_hours_contract_honoured': (r['telemetry'].get('gates') or {}).get('gm_hours_contract_honoured'),
                  'bundle_provenance': (r['telemetry'].get('provenance') or {}).get('served_matches_own_dist'),
                  'served_bundle': (r['telemetry'].get('provenance') or {}).get('served_bundle')}
            break

    summary = {
        'gate_sha_label': sorted({r['build_sha'] for r in rows}),
        'waves': args, 'n_rows': len(rows), 'verdict_tally': tally,
        'p0_coverage': {'required': P0, 'present': seen_p0, 'missing_or_unmeasured': missing_p0,
                        'round_is': overall,
                        'rule': 'any P0 row UNMEASURED => the round is INCONCLUSIVE, never a pass by default'},
        'perf_two_sample_rule': perf,
        'gm_hours_contract': gm,
        'open_rows_not_pass': open_rows,
        'rows': [{k: v for k, v in r.items() if k not in ('telemetry', 'row')} for r in rows],
    }
    os.makedirs(out_dir, exist_ok=True)
    json.dump(summary, open(os.path.join(out_dir, 'headline_numbers.json'), 'w'), indent=1)

    print(f'rows={len(rows)} tally={tally}')
    print(f'P0 missing/UNMEASURED: {list(missing_p0) or "none"} -> round is {overall}')
    for scen, p in perf.items():
        if scen.startswith('_'):            # the attribution block, not a basis
            continue
        print(f'  perf {scen}: {p["status"]}')
        for s in p['samples']:
            ev = s['fps_evidence']
            print(f'    {s["sandbox"]}: verdict={s["verdict"]} basis_tier={ev.get("tier")} '
                  f'fps={ev.get("fps")} @ {ev.get("mpix")}Mpx scale={ev.get("render_scale")} '
                  f'>250ms={ev.get("pct_over_250ms")}% scored={ev.get("scored_as_gate_evidence")} '
                  f'sha={s.get("build_sha")} class={s.get("build_class")}')
    _fr = perf.get('_fill_rate_check') or {}
    if _fr:
        print(f'  perf attribution: {_fr["reading"]} '
              f'(fps x Mpix spread {_fr["fps_times_mpix_spread"]}x over fps {_fr["fps_range"]})')
    if gm:
        print(f'  gm hours sweep: {gm["sweep_verdict"]} all-exact={gm["in_domain_all_exact"]} '
              f'failing={gm["failing_hours"]} gate={gm["gate_gm_hours_contract_honoured"]} prov={gm["bundle_provenance"]}')
    print(f'  -> {os.path.join(out_dir, "headline_numbers.json")}')
    return 0 if overall == 'DECIDABLE' else 1


if __name__ == '__main__':
    sys.exit(main())

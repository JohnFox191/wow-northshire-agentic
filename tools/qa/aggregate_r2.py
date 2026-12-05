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
    """One entry per scenario row, with its telemetry attached by path (not by trust)."""
    res = read_json(os.path.join(wave_dir, 'results.json'))
    out = []
    if not res:
        print(f'  !! {wave_dir}: no readable results.json — every row in this wave is UNMEASURED')
        return [{'wave': wave_dir, 'scenario': '<unreadable results.json>', 'verdict': 'UNMEASURED',
                 'attribution': 'harness: wave produced no results.json', 'telemetry': None}]
    for r in res.get('results', []):
        art = os.path.join(wave_dir, r.get('out', ''), 'artifacts')
        tele = read_json(os.path.join(art, 'telemetry.json'))
        out.append({
            'wave': os.path.basename(wave_dir.rstrip('/')), 'sandbox': r.get('sandbox'),
            'scenario': r.get('scenario'), 'out': r.get('out'), 'artifact_dir': art,
            'verdict': r.get('verdict', 'ABSENT — fleet.py did not stamp a verdict on this row'),
            'attribution': r.get('attribution'), 'build_sha': r.get('build_sha', 'ABSENT'),
            'build_class': r.get('build_class_kind', 'ABSENT'),
            'tarball_sha256': (r.get('tarball_sha256') or 'ABSENT')[:16],
            'clock': r.get('clock', 'ABSENT'), 'ok': r.get('ok'),
            'duration_s': r.get('duration_s'), 'telemetry': tele, 'row': r,
        })
    return out


def fps_evidence(row):
    """Publish fps, but never let an on-host number be read as a gate result."""
    t = row.get('telemetry') or {}
    scored = t.get('fps_scored_as_gate_evidence')
    host = t.get('evidence_host_class') or 'host class not declared by this scenario'
    idle = (t.get('idle') or {}).get('fps')
    if idle is None:  # perf_locked / perf_native shape
        idle = (t.get('cost_matrix') or [{}])[0].get('idle_fps') if t.get('cost_matrix') else None
    return {'fps': idle, 'scored_as_gate_evidence': scored, 'host': host}


def perf_pairs(rows):
    """Two-samples-per-basis rule, per scenario (and per tier where the scenario splits tiers)."""
    by = {}
    for r in rows:
        if r['scenario'] in PERF_SCENARIOS:
            by.setdefault(r['scenario'], []).append(r)
    out = {}
    for scen, rs in by.items():
        samples = []
        for r in rs:
            t = r['telemetry'] or {}
            samples.append({
                'sandbox': r['sandbox'], 'verdict': r['verdict'], 'fps_evidence': fps_evidence(r),
                'settled_tier': t.get('settled_tier'),
                'gate': t.get('gate'), 'cost_matrix': t.get('cost_matrix'),
                'native_row': t.get('native_row'), 'gates': t.get('gates'),
                'host': t.get('evidence_host_class'),
            })
        out[scen] = {
            'n_samples': len(samples),
            'two_sample_rule_met': len(samples) >= 2,
            # Stated rather than smoothed: the Director's reason for two samples is that one
            # cannot resolve a 5% draw change, so a lone sample gets no verdict at all.
            'status': 'MEASURED (2+ samples)' if len(samples) >= 2 else 'INSUFFICIENT_SAMPLES (1 sample)',
            'samples': samples,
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
    open_rows = [
        {'scenario': r['scenario'], 'sandbox': r['sandbox'], 'verdict': r['verdict'],
         'attribution': r['attribution'], 'build_sha': r['build_sha'], 'build_class': r['build_class']}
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
        print(f'  perf {scen}: {p["status"]}')
        for s in p['samples']:
            print(f'    {s["sandbox"]}: verdict={s["verdict"]} tier={s.get("settled_tier")} '
                  f'fps={s["fps_evidence"]["fps"]} scored={s["fps_evidence"]["scored_as_gate_evidence"]}')
    if gm:
        print(f'  gm hours sweep: {gm["sweep_verdict"]} all-exact={gm["in_domain_all_exact"]} '
              f'failing={gm["failing_hours"]} gate={gm["gate_gm_hours_contract_honoured"]} prov={gm["bundle_provenance"]}')
    print(f'  -> {os.path.join(out_dir, "headline_numbers.json")}')
    return 0 if overall == 'DECIDABLE' else 1


if __name__ == '__main__':
    sys.exit(main())

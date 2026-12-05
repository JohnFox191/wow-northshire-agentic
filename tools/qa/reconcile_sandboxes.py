"""Independent created-vs-alive reconciliation for a Round-2 wave.

The Director's rule: results.json's teardown.verified is NECESSARY BUT NOT SUFFICIENT — it once
under-reported a live sandbox. So this lists the WHOLE org from the API, compares it against the
names each wave says it created, and publishes both numbers. Anything of mine still alive is
printed by name, and the exit code is non-zero so a wave cannot be called clean while leaking.

  python3 tools/qa/reconcile_sandboxes.py <results.json> [<results.json> ...]
"""
import json, sys
from daytona import Daytona

PREFIXES = ('qa-day-',)          # every sandbox this lane has ever named


def created_from(paths):
    names, ids = [], []
    for p in paths:
        try:
            d = json.load(open(p))
        except Exception as e:
            print(f'  !! cannot read {p}: {e}')
            continue
        for r in d.get('results', []):
            if r.get('sandbox'):
                names.append(r['sandbox'])
            if r.get('sandbox_id'):
                ids.append(r['sandbox_id'])
        t = d.get('teardown') or {}
        print(f'  {p}: rows={len(d.get("results", []))} created={len(d.get("created") or names)} '
              f'teardown.verified={t.get("verified")} alive_reported={t.get("alive")} '
              f'deleted={t.get("deleted")} attempted={t.get("delete_attempted")}')
    return names, ids


def main():
    paths = sys.argv[1:]
    if not paths:
        print('usage: reconcile_sandboxes.py <results.json> ...'); return 2
    print('=== what each wave claims it created ===')
    names, ids = created_from(paths)
    print(f'  TOTAL CREATED (union of wave rows): {len(set(names))}')

    print('=== independent org-wide sweep (Daytona().v0.list()) ===')
    d = Daytona()
    rows = list(d.v0.list())
    alive = [r for r in rows]
    mine = [r for r in alive if any((r.name or '').startswith(p) for p in PREFIXES)]
    print(f'  org-wide sandboxes ALIVE: {len(alive)}')
    print(f'  ALIVE whose name is mine: {len(mine)}')
    for r in mine:
        print(f'    !! {r.name} state={r.state}')
    named_but_alive = [n for n in set(names) if n not in {r.name for r in alive}]
    print(f'  created names no longer alive: {len(named_but_alive)} of {len(set(names))}')

    ok = len(mine) == 0
    print(f'\nRECONCILE: created={len(set(names))} alive_of_mine={len(mine)} org_total_alive={len(alive)} '
          f'-> {"CLEAN" if ok else "LEAK DETECTED"}')
    json.dump({'created': sorted(set(names)), 'alive_of_mine': [r.name for r in mine],
               'org_total_alive': len(alive), 'clean': ok},
              open('/tmp/opencode/qa-fleet-interim/r2_reconcile.json', 'w'), indent=1)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())

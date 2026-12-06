#!/usr/bin/env python3
"""Cited-evidence sweep — register rule 8245030, made executable.

A README that cites `smoke_runA_index-BdPya043.log` is only falsifiable if that file is in the
repo. `.gitignore` line 5 (`*.log`) silently swallowed exactly such a citation from `git add -A`,
so a TRUE claim shipped that nobody downstream could check — the trap caught the UI lane's own
87/87 log and, per the director's audit, four evidence-cited files repo-wide.

This is the merge-time step: cite it, then prove git knows about it.

    python3 tools/qa/cited_evidence_sweep.py                 # whole repo
    python3 tools/qa/cited_evidence_sweep.py playtests/round3/ui-hud-map-polish

exit 0 = every cited artifact path resolves to a tracked file
exit 1 = at least one citation points at something git has never stored (output lists them)

Deliberate skips, because a sweep that cries wolf gets ignored:
  * tokens with spaces / globs (`*.jpg`, `esc_1…7*.jpg`) / assignments (`PORT=1 node x.cjs`) — a
    recipe is not a citation;
  * `index-<hash>.js` bundle names — build output, never tracked by design;
  * bare extensions (`.log`, `.json`) and prose filenames with no directory that exist nowhere —
    reported only when NOTHING of that basename is tracked anywhere;
The last rule is why `harness.log` (9 prose mentions, generic) does not drown the real findings:
it resolves by basename if any such file is tracked, and is listed under PROSE-ONLY otherwise.
"""
from __future__ import annotations
import argparse, collections, os, re, subprocess, sys

EVIDENCE_EXT = r'\.(jpg|jpeg|png|webp|gif|json|mp4|webm|cjs|py|sh|txt|log|md|csv|html)$'


def tracked_files():
    out = subprocess.run(['git', 'ls-files'], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit('not a git repository (or git ls-files failed): ' + out.stderr.strip())
    return {p for p in out.stdout.splitlines() if p}


def cited_tokens(md_path: str):
    text = open(md_path, encoding='utf-8', errors='replace').read()
    for raw in re.findall(r'`([^`\n]{3,160})`', text):        # inline code = the citation form used here
        tok = raw.strip()
        if not tok or ' ' in tok:
            continue
        if any(ch in tok for ch in '*…=()$|{}<>%'):          # globs, recipes, shell, <templates>, printf
            continue
        if re.search(r'^index-[A-Za-z0-9_-]+\.(js|css)$', os.path.basename(tok)):
            continue                                          # build output, never tracked
        if re.match(r'^(\./)?(dist|build|node_modules)/', tok):
            continue                                          # build trees, never tracked by design
        if os.path.basename(tok).startswith('.'):
            continue                                          # `.log` / `.json` as an EXTENSION mention
        if not re.search(EVIDENCE_EXT, tok, re.I):
            continue
        yield tok


def classify(tok: str) -> str:
    """Which kind of 'citation' this is, so the count downstream is honest.

    Only RELPATH is an unambiguous gate failure: the README points at a path inside THIS repo and
    git has never stored it. The others are real categories of "not in the repo" that a reviewer
    should be able to tell apart from a broken claim — the UI lane's own trap was an .log that LOOKED
    committed, so a sweep that lumps wiki filenames in with missing transcripts gets ignored.
    """
    if tok.startswith(('http://', 'https://')) or re.match(r'^[\w.-]+\.[a-z]{2,}/', tok):
        return 'URL'                       # external reference, correctly never in the repo
    if tok.startswith('File:') or tok.startswith('file:'):
        return 'WIKI'                      # WoW-wiki image names (lore notes), not repo files
    if tok.startswith(('/tmp/', '/app/', '/usr/', '/root/')):
        return 'TRANSIENT'                 # a sandbox/host path: dated-not-wrong, but not shipped
    return 'RELPATH'                       # a path in this repo that git does not know about


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('paths', nargs='*', default=['.'], help='directories/files to sweep for markdown')
    ap.add_argument('--list-ok', action='store_true', help='print resolved citations too')
    ap.add_argument('--strict', action='store_true',
                    help='also fail on TRANSIENT citations (sandbox /tmp paths), which are dated-not-wrong')
    a = ap.parse_args()

    tracked = tracked_files()
    by_base = collections.defaultdict(list)
    for t in tracked:
        by_base[os.path.basename(t)].append(t)

    mds = []
    for p in a.paths:
        if os.path.isdir(p):
            for dp, _, fs in os.walk(p):
                if any(seg in dp for seg in ('/.git', '/node_modules')):
                    continue
                mds += [os.path.join(dp, f) for f in fs if f.endswith('.md')]
        elif p.endswith('.md'):
            mds.append(p)

    missing, prose_only, checked = [], [], 0
    for md in sorted(set(mds)):
        d = os.path.dirname(md)
        for tok in cited_tokens(md):
            checked += 1
            cands = [os.path.normpath(os.path.join(d, tok)), os.path.normpath(tok)]
            if any(c in tracked for c in cands):
                if a.list_ok:
                    print(f'  ok      {tok}  <- {md}')
                continue
            # An ABSOLUTE citation says WHERE it thinks the file is; resolving it by basename would
            # excuse `/tmp/opencode/b12_probe.cjs` because some unrelated b12_probe.cjs is tracked.
            hits = [] if tok.startswith('/') else by_base.get(os.path.basename(tok), [])
            if hits:
                prose_only.append((md, tok, hits))
                continue
            missing.append((md, tok))

    buckets = collections.Counter(classify(tok) for _, tok in missing)
    relpath = [(m, t) for m, t in missing if classify(t) == 'RELPATH']
    transient = [(m, t) for m, t in missing if classify(t) == 'TRANSIENT']

    print(f'markdown files swept: {len(set(mds))}   cited artifacts: {checked}')
    print(f'cited-but-not-in-git: {len(missing)}  ' +
          '  '.join(f'{k}={v}' for k, v in sorted(buckets.items())))
    print(f'\nRELPATH — the README names a path in THIS repo and git has never stored it '
          f'({len(relpath)}). This is the gate:')
    for md, tok in relpath:
        print(f'  MISSING  {tok}\n           cited in {md}')
    print(f'\nTRANSIENT — cited at a sandbox/host path, so it shipped nowhere '
          f'({len(transient)}; dated-not-wrong unless the claim needs re-running):')
    for md, tok in transient[:14]:
        print(f'  {tok}  <- {md}')
    if len(transient) > 14:
        print(f'  ... +{len(transient) - 14} more')
    print(f'\nresolved by basename elsewhere, citation lacks a path prefix: {len(prose_only)}')
    for md, tok, hits in prose_only[:12]:
        print(f'  prose    {tok}  (tracked as {hits[0]}{"; +%d more" % (len(hits) - 1) if len(hits) > 1 else ""})  <- {md}')
    if len(prose_only) > 12:
        print(f'  ... +{len(prose_only) - 12} more')
    if a.strict and transient:
        print(f'\n--strict: failing on {len(transient)} TRANSIENT citations too')
        return 1
    return 1 if relpath else 0


if __name__ == '__main__':
    sys.exit(main())

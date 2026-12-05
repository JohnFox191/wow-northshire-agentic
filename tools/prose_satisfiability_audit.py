#!/usr/bin/env python3
"""prose_satisfiability_audit.py — does a check pass because of CODE, or because of TEXT about code?

Found the hard way, twice in one day (docs/BASELINE_DIRECTOR_CHECK.md):
  * my claims-guard row for artifact identity printed PASS after its own sabotage arm removed the
    real page read — because the harness's P0 *message string* contained the phrase the predicate
    was grepping. First the predicate matched a COMMENT, then, after stripping comments, it matched
    a STRING LITERAL.
  * `harness-hardening`'s PIN C4 counts `projectUiState(` occurrences with a whole-file regex. Deleting
    the real call and leaving the phrase in a comment keeps C4 GREEN (demonstrated 2026-12-06):
    `calls=1 inline-copy-present=false`.

The method, rather than the anecdote: run the check TWICE — once on the tree, once on a copy whose
full-line and block comments are removed — and diff the verdicts. A row whose verdict MOVES was being
satisfied by prose.

Known artifacts (reported, not hidden): in the stripped copy `tsc` fails because stripped sources are
not valid TS any more, `dist/` may be absent so bundle/dist rows go FAIL/UNMEASURABLE, and rows that
read run artifacts (smoke JSON) go UNMEASURABLE. Those are not prose-satisfiability findings — the tool
classifies them so a human reads only the interesting rows.

Usage:  python3 tools/prose_satisfiability_audit.py [--cmd "node tools/verify_readme_claims.cjs"]
Exit:   0 when no claim's verdict depends on comment text; 1 when at least one does.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile

COMMENTED_SUFFIXES = ('.ts', '.tsx', '.js', '.cjs', '.mjs')
# the auditor must survive its own audit: stripping a tool that parses regexes can break the parser
KEEP_INTACT = ('tools/verify_readme_claims.cjs', 'tools/prose_satisfiability_audit.py')
ARTIFACT_HINTS = ('tsc', 'dist', 'bundle', 'ships nothing', 'no 3b_smoke.json', 'smoke JSON')


def strip_comments(text: str) -> str:
    """Conservative on purpose: block comments and full-line `//` comments only.

    Trailing `// …` is left alone because removing it needs a real lexer — a naive scan mangles regex
    literals that contain `\\/`. Under-stripping is the safe direction: it can miss a prose-satisfied
    row (which shows up as a false PASS only if the prose happened to be on the same line as code),
    whereas mis-stripping breaks the very files the check reads.
    """
    text = re.sub(r'/\*[\s\S]*?\*/', '', text)
    return '\n'.join(l for l in text.split('\n') if not re.match(r'^\s*//', l))


def verdicts(cmd: str, cwd: str):
    p = subprocess.run(cmd, shell=True, cwd=cwd, capture_output=True, text=True)
    out = {}
    for line in (p.stdout + p.stderr).splitlines():
        m = re.match(r'^(PASS|FAIL|UNMEASURABLE)\s+(.+)$', line)
        if not m:
            continue
        # Cut the NAME from the DETAIL on whichever separator this suite uses. Getting this wrong is
        # not cosmetic: the first version split only on '→', but the decision-pin suite prints '—',
        # so the detail (calls=1 vs calls=0) stayed in the key, the two runs' keys never matched, and
        # every real finding was silently dropped as "row vanished, nothing to compare".
        name = re.split(r'\s*(?:→|—|\s-\s)\s*', m.group(2).strip(), maxsplit=1)[0].strip()
        out[name] = m.group(1)
    return out, p.returncode, (p.stdout + p.stderr)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--cmd', default='node tools/verify_readme_claims.cjs',
                    help='the check to audit; must print PASS/FAIL/UNMEASURABLE rows')
    ap.add_argument('--root', default=os.getcwd())
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    base, rc_base, raw_base = verdicts(args.cmd, root)
    if not base:
        print(f'no verdict rows from {args.cmd!r} — the audit needs one line per check')
        return 2

    tmp = tempfile.mkdtemp(prefix='prosea_')
    try:
        stripped = os.path.join(tmp, 'tree')
        os.makedirs(stripped, exist_ok=True)
        # Copy file-by-file from an explicit list. The first version shelled out to `find | tar`
        # (and before that to `tar` before the directory existed) and in both cases the copy silently
        # lacked files, so the stripped run produced zero rows and the audit printed a clean bill of
        # health about nothing. An explicit list, an explicit mkdir, an explicit count.
        # Copy the WORKING TREE (everything except .git and node_modules), not `git ls_files`: the
        # checks read run artifacts (playtests/**/3b_smoke.json, dist/) that are deliberately untracked,
        # and a copy that drops them makes rows vanish for reasons that have nothing to do with prose —
        # which is precisely the false signal this tool must not produce.
        files = []
        for dp, dn, fn in os.walk(root):
            dn[:] = [d for d in dn if d not in ('.git', 'node_modules', '__pycache__')]
            files += [os.path.relpath(os.path.join(dp, f), root) for f in fn]
        mode = 'working tree (tracked + untracked artifacts, minus .git/node_modules)'
        copied = 0
        for rel in files:
            src, dst = os.path.join(root, rel), os.path.join(stripped, rel)
            if not os.path.isfile(src):
                continue
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            try:
                shutil.copy2(src, dst)
                copied += 1
            except OSError:
                pass
        ext = subprocess.run('true', shell=True, capture_output=True, text=True)
        if copied == 0:
            print('  AUDIT ABORTED: copied 0 files into the stripped copy')
            return 2
        print(f'  copied {copied} files ({mode})')
        print(f'  file list from {mode}')
        # Checks routinely need deps; an exported copy without node_modules just crashes, which looks
        # exactly like "no findings". Carry it over as a symlink rather than letting the audit be vacuous.
        src_modules = os.path.join(root, 'node_modules')
        if os.path.isdir(src_modules) and not os.path.exists(os.path.join(stripped, 'node_modules')):
            os.symlink(src_modules, os.path.join(stripped, 'node_modules'))
        n = 0
        for dirpath, _, files in os.walk(stripped):
            for fn in files:
                p = os.path.join(dirpath, fn)
                rel = os.path.relpath(p, stripped)
                if not rel.endswith(COMMENTED_SUFFIXES) or rel in KEEP_INTACT:
                    continue
                try:
                    src = open(p, encoding='utf-8', errors='ignore').read()
                except OSError:
                    continue
                out = strip_comments(src)
                if out != src:
                    open(p, 'w', encoding='utf-8').write(out)
                    n += 1
        stripped_v, rc_stripped, raw_stripped = verdicts(args.cmd, stripped)
        # Never conclude "clean" from a comparison against nothing. This exact bug shipped in the first
        # version of this file: tar ran before the directory existed, the stripped copy produced 0 rows,
        # and the tool printed "no claim changed verdict" with exit 0 while having inspected nothing.
        if len(stripped_v) < max(1, int(len(base) * 0.6)):
            print(f'  AUDIT ABORTED: only {len(stripped_v)} of {len(base)} rows ran on the stripped copy — '
                  'a verdict diff against an empty set proves nothing')
            # Show WHY: an empty stripped run and a genuinely clean audit look identical from the summary,
            # and the summary is the only thing a caller reads.
            print('  ---- stripped-copy run said ----')
            for line in [l for l in raw_stripped.strip().splitlines() if l.strip()][-6:]:
                print('    ' + line[:150])
            return 2
        print(f'rows: {len(base)} on the real tree, {len(stripped_v)} with comments stripped from {n} source files')

        real, artifacts = [], []
        # A row that DISAPPEARS in the stripped copy is a finding, not a non-event: it means the check
        # could not evaluate its claim without the prose, which is the same conclusion as flipping to FAIL.
        for name in stripped_v.keys() - base.keys():
            (artifacts if any(h.lower() in name.lower() for h in ARTIFACT_HINTS) else real).append(
                (name, '(absent on the real tree)', stripped_v[name]))
        for name, v in base.items():
            sv = stripped_v.get(name)
            if sv is None:
                pair = (name, v, 'ROW VANISHED — the check cannot evaluate this claim without comment text')
                (artifacts if any(h.lower() in name.lower() for h in ARTIFACT_HINTS) else real).append(pair)
                continue
            if sv == v:
                continue
            if any(h.lower() in name.lower() for h in ARTIFACT_HINTS):
                artifacts.append((name, v, sv))
            else:
                real.append((name, v, sv))

        for name, v, sv in artifacts:
            print(f'  [audit artifact, expected] {name}: {v} -> {sv}')
        if not real:
            print('  no claim changed verdict because of comment text — every PASS is code-borne')
            return 0
        for name, v, sv in real:
            print(f'  [PROSE-SATISFIED] {name}: {v} -> {sv}  — this check reads text about code, not code')
        return 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())

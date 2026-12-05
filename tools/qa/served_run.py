#!/usr/bin/env python3
"""Run a tool against a frozen tree's OWN build, with provenance enforced.

  python3 tools/qa/served_run.py <sha> <tree> <tool.cjs> [args...]

Why this exists as code and not as shell one-liners: three separate failures in this lane
came from preview servers — (a) `npx vite preview` records the *wrapper* pid so killing it
orphans the node grandchild that still holds the port (seven of mine were found alive), (b)
a stale server on a reused port served the OTHER sha's bundle so a "before" capture was
really an "after", and (c) the served-vs-dist comparison was written three times with the
`assets/` prefix mismatched, each time printing a meaningless match=NO. This owns the child
process directly, waits for a real 200, compares BASENAMES, refuses to run the tool unless
the served bundle is the tree's own, and terminates the child it started.
"""
import json, os, socket, subprocess, sys, time, urllib.request
from pathlib import Path

PORT_RANGE = range(4700, 4760)


def free_port():
    for p in PORT_RANGE:
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind(('127.0.0.1', p))
            except OSError:
                continue
            return p
    raise SystemExit('no free port in 4700-4759')


def dist_js(tree):
    d = Path(tree) / 'dist' / 'assets'
    if not d.is_dir():
        raise SystemExit(f'{tree}/dist/assets missing — build it first')
    return sorted(x.name for x in d.glob('index-*.js'))


def main():
    sha, tree, tool = sys.argv[1], sys.argv[2], sys.argv[3]
    extra = sys.argv[4:]
    own = dist_js(tree)
    port = free_port()
    env = dict(os.environ, NODE_PATH='/usr/local/lib/node_modules')
    srv = subprocess.Popen(
        ['node', 'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
         '--port', str(port), '--strictPort'],
        cwd=tree, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        start_new_session=True)     # own session, but WE hold the real pid
    try:
        served = None
        for _ in range(60):
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=2) as r:
                    if r.status == 200:
                        html = r.read().decode('utf8', 'replace')
                        refs = [a.split('/')[-1] for a in __import__('re').findall(r'assets/index-[A-Za-z0-9_-]+\.js', html)]
                        if refs:
                            served = refs
                            break
            except Exception:
                pass
            time.sleep(1)
        if not served:
            raise SystemExit(f'server on {port} never served a bundle')
        ok = all(s in own for s in served)
        print(f'[{sha}] port={port} served={served} own_dist={own} provenance={"VERIFIED" if ok else "MISMATCH"}')
        if not ok:
            raise SystemExit(f'refusing to measure: served bundle is not {tree}/dist')
        url = f'http://127.0.0.1:{port}/?nosave=1'
        rc = subprocess.call(['node', tool, url] + extra, env=env)
        print(f'[{sha}] tool exit={rc}')
        return rc
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=10)
        except subprocess.TimeoutExpired:
            srv.kill(); srv.wait(timeout=5)
        alive = srv.poll() is None
        print(f'[{sha}] server pid {srv.pid} {"STILL ALIVE" if alive else "terminated (no orphan)"}')


if __name__ == '__main__':
    sys.exit(main())

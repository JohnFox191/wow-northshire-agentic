#!/usr/bin/env python3
"""serve_lane.py — restart the lane's static preview on a fixed port from a given dist.

  python3 tools/serve_lane.py <port> <repo-dir>

Kills whatever holds the port (matched by socket owner, not by command-line text, so the
script can never kill the shell that invoked it), then detaches `vite preview` so it
survives the calling tool call.
"""
import os, subprocess, sys, time, signal

port, repo = sys.argv[1], os.path.abspath(sys.argv[2])

def pids_on(port):
    out = subprocess.run(['bash', '-c', f"ls -l /proc/*/fd 2>/dev/null | head -0"], capture_output=True)
    # read /proc/net/tcp for the hex port, map inode -> pid
    hx = format(int(port), '04X')
    inodes = set()
    for path in ('/proc/net/tcp', '/proc/net/tcp6'):
        try:
            for line in open(path).read().splitlines()[1:]:
                f = line.split()
                if f[1].endswith(':' + hx) and f[3] == '0A':
                    inodes.add(f[9])
        except Exception:
            pass
    hits = []
    for d in os.listdir('/proc'):
        if not d.isdigit() or int(d) == os.getpid():
            continue
        try:
            for fd in os.listdir(f'/proc/{d}/fd'):
                try:
                    tgt = os.readlink(f'/proc/{d}/fd/{fd}')
                except Exception:
                    continue
                for ino in inodes:
                    if tgt == f'socket:[{ino}]':
                        hits.append(int(d)); break
        except Exception:
            continue
    return sorted(set(hits))

for pid in pids_on(port):
    try:
        os.kill(pid, signal.SIGTERM)
        print(f'signal: TERM pid={pid}')
    except Exception as e:
        print(f'signal failed pid={pid}: {e}')
if pids_on(port):
    time.sleep(0.6)
    for pid in pids_on(port):
        try:
            os.kill(pid, signal.SIGKILL); print(f'signal: KILL pid={pid}')
        except Exception:
            pass
time.sleep(0.5)
log = open(f'/tmp/opencode/preview_{port}.log', 'w')
p = subprocess.Popen(['npx', 'vite', 'preview', '--port', port, '--strictPort'], cwd=repo,
                     stdout=log, stderr=log, stdin=subprocess.DEVNULL, start_new_session=True)
print(f'serve: pid={p.pid} port={port} cwd={repo}')
for _ in range(40):
    time.sleep(0.35)
    try:
        import urllib.request
        html = urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=2).read().decode()
        import re
        m = re.search(r'assets/index-[A-Za-z0-9_-]+\.js', html)
        want = re.search(r'assets/index-[A-Za-z0-9_-]+\.js', open(os.path.join(repo, 'dist/index.html')).read())
        print(f'served={m.group(0) if m else None} dist={want.group(0) if want else None} match={m and want and m.group(0) == want.group(0)}')
        break
    except Exception:
        continue
else:
    print('serve: FAILED to answer within 14s; see the log path above')
    sys.exit(1)

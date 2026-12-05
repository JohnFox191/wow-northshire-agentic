#!/usr/bin/env python3
"""Serve a directory and print the port we ACTUALLY bound on stdout.

A 200 only proves a port answers. This helper never re-binds after choosing the port (the
listening socket is created once, so there is no bind race), and if the preferred port is
taken it says so on stderr and takes an ephemeral one instead — the caller must read the
printed port, never assume the one it asked for.
  usage: serve_dist.py <dir> [preferred_port]
"""
import functools
import http.server
import os
import sys

d = os.path.abspath(sys.argv[1])
want = int(sys.argv[2]) if len(sys.argv) > 2 else 4611

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=d)
try:
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', want), handler)
except OSError as e:
    sys.stderr.write(f"preferred port {want} busy ({e}); taking an ephemeral port instead\n")
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)

port = httpd.server_address[1]
sys.stderr.write(f"serving {d} on http://127.0.0.1:{port}/\n")
sys.stderr.flush()
print(port, flush=True)
httpd.serve_forever()

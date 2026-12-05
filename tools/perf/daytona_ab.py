#!/usr/bin/env python3
"""daytona_ab.py — interleaved A/B of two dist directories inside ONE Daytona sandbox.

WHY A CLOUD BOX: this workspace host drifts ~30 % under a FIXED artifact (measured repeatedly:
the same bundle at the same pose read 5.6 fps and 3.7 fps minutes apart inside a single run), so
a before/after taken at different times on it is not a measurement. Daytona replicas at locked
tiers reproduce to ~1.05x, and both arms here run in the SAME sandbox in the SAME interleaved
process, so the arms share every source of drift that is not the artifact itself.

Protocol (Director broadcast f658ba7): list sandboxes before creating, cap your own count, name
the sandbox `<lane>-<purpose>`, and delete in `finally`.

  source /root/.daytona_env
  python3 tools/perf/daytona_ab.py --base <dist_base> --new <dist_new> --out <host_out_dir>
env/scenario: SEC (8) N (2) VIEWS (abbey,approach) CONDITIONS ('low:0.65;full:1.0')
"""
from __future__ import annotations
import argparse, json, os, subprocess, sys, time
from pathlib import Path

def log(m: str) -> None:
    print(m, file=sys.stderr, flush=True)

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True, help="host dir of the BASE dist")
    ap.add_argument("--new", required=True, help="host dir of the NEW dist")
    ap.add_argument("--out", required=True, help="host output dir")
    ap.add_argument("--name", default="perf-abbey-lod-ab")
    ap.add_argument("--cpu", type=int, default=4)
    ap.add_argument("--mem", type=int, default=8)
    ap.add_argument("--disk", type=int, default=10)
    ap.add_argument("--budget", type=float, default=1500.0)
    a = ap.parse_args()
    out = Path(a.out).resolve(); out.mkdir(parents=True, exist_ok=True)
    base = Path(a.base).resolve(); new = Path(a.new).resolve()
    key = os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY")
    if not key:
        log("FATAL: DAYTONA_KEY not set (source /root/.daytona_env)"); return 2
    here = Path(__file__).resolve().parent

    # tarball: both dists under stable names + the A/B driver
    stage = out / "_stage"
    subprocess.run(["rm", "-rf", str(stage)], check=False)
    (stage / "dist_base").mkdir(parents=True); (stage / "dist_new").mkdir(parents=True)
    subprocess.run(f"cp -r {base}/. {stage}/dist_base/ && cp -r {new}/. {stage}/dist_new/ && cp {here}/abbey_ab.cjs {stage}/", shell=True, check=True)
    tar = out / "ab_stage.tar.gz"
    subprocess.run(f"tar -czf {tar} -C {stage} dist_base dist_new abbey_ab.cjs", shell=True, check=True)
    log(f"[stage] {tar.stat().st_size/1e6:.1f} MB")

    from daytona import Daytona, DaytonaConfig
    from daytona.v0 import CreateSandboxFromImageParams, Resources
    client = Daytona(DaytonaConfig(api_key=key))
    t0 = time.time()

    # protocol: list before create (know what is already running before adding to it)
    try:
        existing = [getattr(s, "name", "?") for s in list(client.v0.list())]
        log(f"[preflight] existing sandboxes ({len(existing)}): {existing}")
    except Exception as e:  # noqa: BLE001
        log(f"[preflight] list failed: {e}")

    sb = None
    try:
        params = CreateSandboxFromImageParams(name=a.name, image="node:22-bookworm",
                                              resources=Resources(cpu=a.cpu, memory=a.mem, disk=a.disk),
                                              auto_stop_interval=60)
        sb = client.v0.create(params, timeout=300)
        log(f"[create] {a.name} id={sb.id} state={sb.state}")

        def run(cmd, to=300, check=True):
            log(f"[exec] {cmd[:220]}")
            r = sb.process.exec(cmd, cwd="/app", timeout=int(to))
            res = r.result or ""
            if r.exit_code not in (0, None) and check:
                raise RuntimeError(f"exit {r.exit_code}: {cmd[:160]}\n{res[-3000:]}")
            return res

        run("mkdir -p /app /app/out", 60)
        run("env DEBIAN_FRONTEND=noninteractive apt-get update -qq", 420)
        run("env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium || "
            "env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium-browser", 900)
        run("bash -c 'ln -sf $(command -v chromium || command -v chromium-browser) /usr/bin/chromium'; "
            "test -x /usr/bin/chromium && echo CHROMIUM_OK && /usr/bin/chromium --version", 120)
        run("cd /app && npm init -y >/dev/null 2>&1; npm i --no-audit --no-fund playwright-core@1.65.2 2>&1 | tail -2", 420)
        run("test -d /app/node_modules/playwright-core && echo PW_OK", 60)
        sb.fs.upload_file(str(tar), "/app/stage.tar.gz")
        run("cd /app && tar xzf stage.tar.gz && rm -f stage.tar.gz && ls -1 dist_base/assets dist_new/assets", 180)
        env = {"NODE_PATH": "/app/node_modules", "SEC": os.environ.get("SEC", "8"),
               "N": os.environ.get("N", "2"), "VIEWS": os.environ.get("VIEWS", "abbey,approach"),
               "CONDITIONS": os.environ.get("CONDITIONS", "low:0.65;full:1.0")}
        log(f"[scenario] env {env}")
        r = sb.process.exec("cd /app && node abbey_ab.cjs /app/dist_base /app/dist_new /app/out", cwd="/app",
                            env=env, timeout=int(a.budget - (time.time() - t0) - 60))
        log("[scenario output]\n" + (r.result or "")[-6000:])
        for f in ("ab_results.json",):
            try:
                (out / f).write_text(sb.fs.download_file(f"/app/out/{f}"))
                log(f"[download] /app/out/{f} -> {out/f}")
            except Exception as e:  # noqa: BLE001
                log(f"[download] {f} failed: {e}")
        res = out / "ab_results.json"
        if res.exists():
            print(json.dumps(json.loads(res.read_text())))
        return 0
    except Exception as e:  # noqa: BLE001
        log(f"[FATAL] {e}")
        return 1
    finally:
        if sb is not None:
            try:
                client.v0.delete(sb)
                log(f"[teardown] deleted {getattr(sb,'id','?')}")
            except Exception as e:  # noqa: BLE001
                log(f"[teardown] DELETE FAILED (manual cleanup required): {e}")
        log(f"[done] {round(time.time()-t0,1)}s")

if __name__ == "__main__":
    sys.exit(main())

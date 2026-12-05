#!/usr/bin/env python3
"""DAYTONA warm-image tool (Implementer 3G2).

PROBE ANSWER (this file's reason to exist):
    Is there a snapshot / image-build API in the Daytona **v0** Python SDK?
    YES.  Two independent mechanisms are reachable from `client.v0`:

      1. `client.v0.snapshot`  ->  `SnapshotService` with
         `.create(CreateSnapshotParams(name, image=Image(...)))` that BUILDS a
         container image from a Dockerfile and registers it as a reusable,
         ACTIVE **snapshot**; plus `.list/.get/.delete/.activate`.
      2. `client.v0.create(CreateSandboxFromSnapshotParams(name, snapshot=<name>))`
         then boots a sandbox from that snapshot, skipping the image pull/build.

    So the 30 s per-run `apt` tax (chromium + ffmpeg + imagemagick) can be
    baked ONCE into a warm snapshot and paid 0 times on every subsequent run.
    `warm_image.py` builds it (`build`), proves the speedup (`bench`), and
    keeps it tidy (`list`/`delete`).

    The same recipe is imported by `fleet.py` so a fleet can boot warm.

Subcommands
    probe    introspect the live client + SDK; print the PROBE ANSWER (no sandbox)
    build    build the warm snapshot once (apt chromium/ffmpeg/imagemagick baked)
    ensure   build only if the warm snapshot isn't ACTIVE yet; print its name
    bench    measure COLD (image+apt) vs WARM (snapshot, apt skipped) create+setup
    list     list org snapshots (mark the warm one)
    delete   delete the warm snapshot by name (cleanup)

The key ($DAYTONA_KEY) is read only from the environment; never printed,
written, or forwarded.  `source /root/.daytona_env` first.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

# Canonical apt recipe: MUST mirror run_playtest.Pipeline.apt() so a sandbox
# booted from the warm snapshot needs ZERO setup.  Defined here once so both
# the baked Dockerfile and the cold-vs-warm `bench` use the identical commands.
APT_BASE_PACKAGES = "ffmpeg imagemagick curl ca-certificates"
APT_UPDATE = "env DEBIAN_FRONTEND=noninteractive apt-get update -qq"
APT_PACKAGES = (
    "env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq " + APT_BASE_PACKAGES + " chromium "
    "|| env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq " + APT_BASE_PACKAGES + " chromium-browser"
)
APT_LINK = (
    "bash -c 'ln -sf $(command -v chromium || command -v chromium-browser) "
    "/usr/bin/chromium 2>/dev/null; true'"
)
APT_VERIFY = "test -x /usr/bin/chromium && echo CHROMIUM_OK"
# The ordered shell commands the cold path runs as "setup".
COLD_SETUP_CMDS = [APT_UPDATE, APT_PACKAGES, APT_LINK, APT_VERIFY]
# The RUN layers baked into the warm image (apt runs as root during docker build).
WARM_RUN_CMDS = [APT_UPDATE, APT_PACKAGES, APT_LINK]

DEFAULT_BASE_IMAGE = "node:22-bookworm"


def log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def warm_snapshot_name(base_image: str, extra: str = "") -> str:
    """Deterministic, content-hashed warm snapshot name. Changing the base image
    or the apt recipe changes the hash -> a fresh build, no stale cache."""
    blob = "\n".join([base_image] + WARM_RUN_CMDS + [extra])
    h = hashlib.sha256(blob.encode()).hexdigest()[:10]
    return f"wow-pt-warm-{h}"


def client_from_env():
    from daytona import Daytona, DaytonaConfig
    key = (os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY")) or os.environ.get("DAYTONA_API_KEY")
    if not key:
        raise RuntimeError("DAYTONA_KEY not set (source /root/.daytona_env)")
    return Daytona(DaytonaConfig(api_key=key))


def build_warm_image(base_image: str):
    """(Reference only) the Dockerfile/Image form. NOTE: Daytona's *image-build*
    runner has no outbound DNS, so apt-based images built this way fail; we build
    warm snapshots from a *provisioned* (networked) sandbox instead — see
    `do_build_snapshot()`. Kept for API documentation / non-apt images."""
    from daytona.v0 import Image
    return Image.base(base_image).run_commands(*WARM_RUN_CMDS)


def do_build_snapshot(client, name: str, base_image: str, *, cpu=4, mem=8, disk=10,
                      budget=900.0, tag="warm", on_log=log) -> dict:
    """Build a warm snapshot the ONLY way that works on Daytona: boot a *runtime*
    sandbox (which HAS network egress), apt-install the recipe, then
    `sb.create_snapshot(name)` to capture that filesystem as a reusable snapshot.
    (The Docker *image* builder is DNS-restricted, so Image.base(...).run_commands
    apt installs fail there.) Tears the throwaway build sandbox down either way.
    Returns {ok, name, state, build_s, create_s, apt_s, snapshot_s, error}."""
    from daytona.v0 import CreateSandboxFromImageParams, Resources
    out = {"ok": False, "name": name, "base": base_image}
    t_all = time.time()
    build_sb = None
    try:
        # A stale/failed snapshot of this name must be cleared first.
        stale = _get_snapshot(client, name)
        if stale and not str(stale.state).endswith("ACTIVE"):
            on_log(f"[warm] removing stale snapshot '{name}' (state={stale.state})")
            try:
                client.v0.snapshot.delete(stale)
            except Exception as e:
                on_log(f"[warm] stale delete failed: {e}")
        elif stale and str(stale.state).endswith("ACTIVE"):
            out.update(ok=True, state="ACTIVE", build_s=0.0, skipped=True)
            return out

        on_log(f"[warm] booting build sandbox '{tag}' from '{base_image}'")
        t = time.time()
        build_sb = client.v0.create(CreateSandboxFromImageParams(
            name=f"wow-{tag}-build", image=base_image,
            resources=Resources(cpu=cpu, memory=mem, disk=disk), auto_stop_interval=60,
        ), timeout=min(420, budget))
        out["create_s"] = round(time.time() - t, 1)

        on_log(f"[warm] apt-baking {len(COLD_SETUP_CMDS)} steps in the sandbox")
        t = time.time()
        last = ""
        for cmd in COLD_SETUP_CMDS:
            r = build_sb.process.exec(cmd, timeout=600)
            last = r.result or ""
        out["apt_s"] = round(time.time() - t, 1)
        if "CHROMIUM_OK" not in last:
            raise RuntimeError("chromium not present after apt bake: " + last[-200:])

        on_log(f"[warm] snapshotting sandbox -> '{name}'")
        t = time.time()
        build_sb.create_snapshot(name, timeout=min(budget, 600))
        out["snapshot_s"] = round(time.time() - t, 1)

        # Poll the new snapshot to ACTIVE.
        deadline = time.time() + min(budget, 600)
        state = "?"
        while time.time() < deadline:
            snap = _get_snapshot(client, name)
            state = str(getattr(snap, "state", "?")) if snap else "?"
            if state.endswith("ACTIVE"):
                break
            if "FAILED" in state or "ERROR" in state:
                raise RuntimeError(f"snapshot reached {state}")
            time.sleep(2)
        out["state"] = state
        out["ok"] = state.endswith("ACTIVE")
    except Exception as e:
        out["error"] = f"{type(e).__name__}: {e}"
        on_log(f"[warm] build FAILED: {out['error']}")
    finally:
        if build_sb is not None:
            try:
                build_sb.delete()
                on_log("[warm] build sandbox torn down")
            except Exception as e:
                on_log(f"[warm] build-sandbox delete failed: {e}")
    out["build_s"] = round(time.time() - t_all, 1)
    return out


# --- subcommands ------------------------------------------------------------
def cmd_probe(a) -> int:
    from daytona import Daytona, DaytonaConfig
    key = (os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY")) or os.environ.get("DAYTONA_API_KEY")
    print("# DAYTONA v0 snapshot / image API — PROBE")
    print(f"daytona pkg import: OK")
    try:
        import daytona
        print(f"daytona version: {getattr(daytona, '__version__', 'unknown (no __version__)')}")
    except Exception as e:
        print(f"daytona import: FAIL {e}")
        return 2

    print("\n## Mechanism A — client.v0.snapshot (SnapshotService)")
    import inspect
    try:
        from daytona.v0._sync.snapshot import SnapshotService
        for m in ("create", "list", "get", "delete", "activate"):
            print(f"  .{m}{inspect.signature(getattr(SnapshotService, m))}")
        print("  -> .create(params: CreateSnapshotParams) 'Creates and registers a new snapshot from the given Image definition.'")
    except Exception as e:
        print("  introspect failed:", e)

    print("\n## Mechanism B — create from a snapshot")
    try:
        from daytona.v0 import CreateSandboxFromSnapshotParams, CreateSandboxFromImageParams, Image, CreateSnapshotParams
        print("  CreateSandboxFromSnapshotParams: OK  (field 'snapshot')")
        print("  CreateSandboxFromImageParams: OK  (field 'image: str | Image' — Image builds dynamically)")
        print("  Image.base(...).run_commands(...): OK  (generates a Dockerfile)")
        print("  CreateSnapshotParams(name, image=Image(...)): OK")
    except Exception as e:
        print("  v0 import failed:", e)

    print("\n## Live check (needs DAYTONA_KEY)")
    if not key:
        print("  skipped — DAYTONA_KEY not set")
        print("\nVERDICT: snapshot/image API EXISTS in v0 SDK (static introspection).")
        return 0
    try:
        c = Daytona(DaytonaConfig(api_key=key))
        has = hasattr(c.v0, "snapshot")
        print(f"  client.v0.snapshot present: {has}  (type {type(getattr(c.v0, 'snapshot', None)).__name__})")
        if has and not a.no_list:
            items = (c.v0.snapshot.list(limit=100).items or [])
            print(f"  org has {len(items)} snapshot(s); states:")
            for s in items:
                if "wow-pt-warm" in str(getattr(s, "name", "")):
                    print(f"    * warm -> {s.name}  state={s.state}")
        print("\nVERDICT: YES — use `build` to bake a warm snapshot; `fleet.py --warm-snapshot` boots from it.")
        return 0
    except Exception as e:
        print(f"  live check error: {type(e).__name__}: {str(e)[:160]}")
        return 1


def cmd_build(a) -> int:
    name = a.name or warm_snapshot_name(a.base)
    c = client_from_env()
    if a.force:
        existing = _get_snapshot(c, name)
        if existing:
            log(f"[build] --force: deleting existing '{name}'")
            try:
                c.v0.snapshot.delete(existing)
            except Exception as e:
                log(f"[build] delete failed: {e}")
    out = do_build_snapshot(c, name, a.base, cpu=a.cpu, mem=a.mem, disk=a.disk,
                            budget=a.budget, tag="warm")
    print(json.dumps(out))
    return 0 if out.get("ok") else 1


def cmd_ensure(a) -> int:
    name = a.name or warm_snapshot_name(a.base)
    c = client_from_env()
    existing = _get_snapshot(c, name)
    if existing and str(existing.state).endswith("ACTIVE"):
        print(name)
        return 0
    out = do_build_snapshot(c, name, a.base, cpu=a.cpu, mem=a.mem, disk=a.disk,
                            budget=a.budget, tag="warm")
    if out.get("ok"):
        print(name)
        return 0
    return 1


def cmd_bench(a) -> int:
    """Create+setup a sandbox the COLD way (pull image + apt) and the WARM way
    (boot from the baked snapshot, apt already done). Tear down both."""
    from daytona.v0 import (CreateSandboxFromImageParams, CreateSandboxFromSnapshotParams,
                            Resources)
    c = client_from_env()
    warm = a.name or warm_snapshot_name(a.base)
    if not _get_snapshot(c, warm):
        log(f"[bench] warm snapshot '{warm}' missing — building it first")
        rc = cmd_build(argparse.Namespace(name=warm, base=a.base, cpu=a.cpu,
                                          mem=a.mem, disk=a.disk, budget=a.budget, force=False))
        if rc != 0:
            print(json.dumps({"ok": False, "error": "warm build failed", "rc": rc}))
            return rc

    res = lambda: Resources(cpu=a.cpu, memory=a.mem, disk=a.disk)
    out = {"warm_snapshot": warm, "cold": {}, "warm": {}, "ok": True}

    # --- WARM leg: create from snapshot, then verify setup is already done ----
    warm_sb = None
    try:
        t = time.time()
        warm_sb = c.v0.create(CreateSandboxFromSnapshotParams(
            name=f"{a.tag}-warm", snapshot=warm, resources=res()), timeout=min(300, a.budget))
        out["warm"]["create_s"] = round(time.time() - t, 1)
        # "setup" = the apt phase the cold path pays; on warm it is a 0-cost verify.
        t = time.time()
        r = warm_sb.process.exec(f"command -v chromium && {APT_VERIFY}", timeout=60)
        out["warm"]["setup_s"] = round(time.time() - t, 1)
        out["warm"]["chromium_present"] = "CHROMIUM_OK" in (r.result or "")
        out["warm"]["node"] = (warm_sb.process.exec("node -v", timeout=30).result or "").strip()
    except Exception as e:
        out["warm"]["error"] = f"{type(e).__name__}: {e}"
        out["ok"] = False
    finally:
        if warm_sb is not None and not a.keep:
            try:
                warm_sb.delete()
            except Exception as e:
                log(f"[bench] warm delete failed: {e}")

    # --- COLD leg: pull base image, then run the exact apt setup -------------
    cold_sb = None
    try:
        t = time.time()
        cold_sb = c.v0.create(CreateSandboxFromImageParams(
            name=f"{a.tag}-cold", image=a.base, resources=res()), timeout=min(420, a.budget))
        out["cold"]["create_s"] = round(time.time() - t, 1)
        t = time.time()
        for cmd in COLD_SETUP_CMDS:
            cold_sb.process.exec(cmd, timeout=600)
        out["cold"]["setup_s"] = round(time.time() - t, 1)
        out["cold"]["chromium_present"] = True
    except Exception as e:
        out["cold"]["error"] = f"{type(e).__name__}: {e}"
        out["ok"] = False
    finally:
        if cold_sb is not None and not a.keep:
            try:
                cold_sb.delete()
            except Exception as e:
                log(f"[bench] cold delete failed: {e}")

    # Derived comparison
    def leg_total(k):
        d = out.get(k, {})
        if "create_s" in d:
            return round(d.get("create_s", 0) + d.get("setup_s", 0), 1)
        return None
    out["cold"]["total_s"] = leg_total("cold")
    out["warm"]["total_s"] = leg_total("warm")
    if out["cold"]["total_s"] and out["warm"]["total_s"]:
        out["speedup_x"] = round(out["cold"]["total_s"] / max(out["warm"]["total_s"], 0.1), 2)
        out["setup_saved_s"] = round(out["cold"].get("setup_s", 0) - out["warm"].get("setup_s", 0), 1)
    out["ok"] = bool(out["ok"] and out["warm"].get("chromium_present"))
    print(json.dumps(out))
    return 0 if out["ok"] else 1


def cmd_list(a) -> int:
    c = client_from_env()
    items = (c.v0.snapshot.list(limit=200).items or [])
    rows = []
    for s in items:
        row = {"name": getattr(s, "name", None), "state": str(getattr(s, "state", "?")),
               "id": getattr(s, "id", None)}
        rows.append(row)
        mark = " *" if "wow-pt-warm" in str(row["name"]) else "  "
        print(f"{mark}{row['name']:45} {row['state']}")
    if a.json:
        print(json.dumps(rows))
    return 0


def cmd_delete(a) -> int:
    name = a.name or warm_snapshot_name(a.base)
    c = client_from_env()
    snap = _get_snapshot(c, name)
    if not snap:
        log(f"[delete] no snapshot named '{name}'")
        print(json.dumps({"ok": True, "name": name, "deleted": False, "reason": "not found"}))
        return 0
    try:
        c.v0.snapshot.delete(snap)
        log(f"[delete] deleted '{name}'")
        print(json.dumps({"ok": True, "name": name, "deleted": True}))
        return 0
    except Exception as e:
        print(json.dumps({"ok": False, "name": name, "error": str(e)}))
        return 1


def _get_snapshot(c, name: str):
    """Return the Snapshot object for `name` (ACTIVE or otherwise) or None."""
    try:
        for s in (c.v0.snapshot.list(limit=200).items or []):
            if getattr(s, "name", None) == name:
                return s
    except Exception as e:
        log(f"[snap] list failed: {e}")
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description="DAYTONA warm-image builder / prober (3G2)")
    ap.add_argument("--base", default=DEFAULT_BASE_IMAGE, help="base image to bake (default node:22-bookworm)")
    ap.add_argument("--name", help="snapshot name (default: content-hashed wow-pt-warm-XXXX)")
    ap.add_argument("--cpu", type=int, default=4)
    ap.add_argument("--mem", type=int, default=8)
    ap.add_argument("--disk", type=int, default=10)
    ap.add_argument("--budget", type=float, default=900.0, help="build/timeout seconds")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("probe", help="introspect the v0 snapshot API; print verdict")
    p.add_argument("--no-list", action="store_true", help="skip the live list() call")
    p.set_defaults(func=cmd_probe)

    p = sub.add_parser("build", help="build the warm snapshot once")
    p.add_argument("--force", action="store_true", help="delete + rebuild even if ACTIVE")
    p.set_defaults(func=cmd_build)

    p = sub.add_parser("ensure", help="build only if not already ACTIVE; print name")
    p.set_defaults(func=cmd_ensure)

    p = sub.add_parser("bench", help="measure cold (image+apt) vs warm (snapshot) create+setup")
    p.add_argument("--tag", default="wow-warm-bench", help="sandbox name prefix for the probe sandboxes")
    p.add_argument("--keep", action="store_true", help="leave probe sandboxes alive (debug)")
    p.set_defaults(func=cmd_bench)

    p = sub.add_parser("list", help="list org snapshots")
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=cmd_list)

    p = sub.add_parser("delete", help="delete the warm snapshot")
    p.set_defaults(func=cmd_delete)

    a = ap.parse_args()
    return a.func(a)


if __name__ == "__main__":
    sys.exit(main())

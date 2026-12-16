#!/usr/bin/python3
"""Coordinate a single manual WL run. Only local adapters can submit reports."""
import contextlib
import fcntl
import json
import math
import os
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(os.environ.get("WL_JOB_DIR", "/var/lib/x-ui-wl-rescan"))
WL = Path(os.environ.get("XUI_WL_STATUS_DIR", "/var/lib/wl-sub"))
TARGETS = {"all": ["home", "reserve"], "home": ["home"], "reserve": ["reserve"]}
TIMEOUT = 1500


def save(path, data, mode=0o600):
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".rescan-")
    try:
        with os.fdopen(fd, "wb") as fp:
            fp.write(data)
            os.fchmod(fp.fileno(), mode)
            fp.flush()
            os.fsync(fp.fileno())
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


@contextlib.contextmanager
def locked():
    with (ROOT / "lock").open("a") as fp:
        fcntl.flock(fp, fcntl.LOCK_EX)
        yield


def read_job():
    path = ROOT / "job.json"
    job = json.loads(path.read_bytes()) if path.exists() else {"state": "idle"}
    if job["state"] == "running" and time.time() - job["started"] > TIMEOUT:
        job["state"] = "failed"
        store_job(job)
    return job


def store_job(job):
    save(ROOT / "job.json", json.dumps(job).encode())


def rank(reports):
    best = {}
    for rows in reports:
        for row in rows:
            uri = str(row.get("uri", "")).strip()
            if not uri.startswith("vless://") or any(ord(c) < 33 or ord(c) == 127 for c in uri):
                continue
            url = urlsplit(uri)
            if not url.hostname or not url.port or not url.username:
                continue
            speed = float(row.get("speed_mbps") or 0)
            if not math.isfinite(speed) or speed <= 0:
                continue
            def latency(key):
                value = float(row.get(key) or 0)
                return value if math.isfinite(value) and value > 0 else math.inf
            score = (-speed, latency("ttfb_ms"), latency("tcp_ms"), uri)
            key = uri.partition("#")[0]
            if key not in best or score < best[key]:
                best[key] = score
    return [entry[-1] for entry in sorted(best.values())[:10]]


def handle(action, arg, payload=None):
    with locked():
        job = read_job()
        if action == "start" and job["state"] != "running":
            if arg not in TARGETS:
                raise ValueError("unknown checker")
            job = dict(state="running", id=uuid.uuid4().hex, started=time.time(),
                       source=arg, reports={}, count=0)
            store_job(job)
        if action in ("poll", "finish"):
            if arg not in ("home", "reserve"):
                raise ValueError("unknown worker")
            if job["state"] != "running" or arg not in TARGETS[job["source"]] or arg in job["reports"]:
                return {}
            if action == "poll":
                return {"id": job["id"]}
            if payload.get("id") != job["id"]:
                return {}
            rows = payload.get("rows")
            if not isinstance(rows, list) or len(rows) > 10:
                job["state"] = "failed"
            else:
                valid_rows = [row for row in rows if rank([[row]])]
                if not valid_rows and job["source"] != "all":
                    job["state"] = "failed"
                else:
                    job["reports"][arg] = valid_rows
            store_job(job)
        if action == "publish" and job["state"] == "running":
            if all(name in job["reports"] for name in TARGETS[job["source"]]):
                lines = rank(job["reports"].values())
                if not lines:
                    job["state"] = "failed"
                else:
                    dest = WL / "wl_links.txt"
                    mode = dest.stat().st_mode & 0o777
                    old = dest.read_bytes()
                    data = ("\n".join(lines)+"\n").encode()
                    save(ROOT / "previous-links.txt", old)
                    save(dest, data, mode)
                    try:
                        subprocess.run(["systemctl", "start", "wl-sub-freshness.service"],
                                       check=True, timeout=45, stdout=subprocess.DEVNULL)
                        probe = json.loads((WL / "wl_freshness.json").read_bytes())["client"]
                        if probe["result"] != "ok" or probe["wl_count"] != len(lines) or dest.read_bytes() != data:
                            raise ValueError("subscription verification failed")
                        for name, rows in job["reports"].items():
                            if not rows:
                                continue
                            snapshot = {"updated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "selected": rows}
                            save(WL / ("wl-manual-" + name + ".json"), json.dumps(snapshot).encode())
                        job.update(state="done", count=len(lines))
                    except Exception:
                        if dest.read_bytes() == data:
                            save(dest, old, mode)
                        job["state"] = "failed"
                store_job(job)
        return {key: job.get(key) for key in ("state", "source", "count")}


if __name__ == "__main__":
    os.umask(0o077)
    ROOT.mkdir(mode=0o700, exist_ok=True)
    action = sys.argv[1]
    packet = json.load(sys.stdin) if action == "finish" else None
    print(json.dumps(handle(action, sys.argv[2] if len(sys.argv) > 2 else "", packet)))


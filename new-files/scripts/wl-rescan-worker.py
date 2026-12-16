#!/usr/bin/python3
"""Run the installed checker on its current selection, with a private empty cache."""
import contextlib
import fcntl
import json
import os
import runpy
import subprocess
import sys
import tempfile
from pathlib import Path

CONFIG = Path("/etc/x-ui/wl-rescan-worker.json")
COORDINATOR = "/usr/local/libexec/x-ui-wl-rescan"


def exchange(source, packet):
    action = packet["action"]
    if source == "reserve":
        cmd = [COORDINATOR, action, source]
    else:
        cfg = runpy.run_path(json.loads(CONFIG.read_bytes())["push"])
        cmd = ["ssh", "-T", "-i", cfg["KEY"], "-p", "22", "-o", "BatchMode=yes",
               "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=yes",
               "-o", "ConnectTimeout=8", cfg["REMOTE"]]
    result = subprocess.run(cmd, input=json.dumps(packet), capture_output=True,
                            text=True, timeout=30, check=True)
    return json.loads(result.stdout)


def measure(source):
    checker = Path(json.loads(CONFIG.read_bytes())["checker"])
    directory = checker.parent
    sys.path.insert(0, str(directory))
    code = runpy.run_path(str(checker))
    run = code["run_check"]
    env = run.__globals__
    status = json.loads(Path(env["OUT_JSON"]).read_bytes())
    selection = [row["uri"] for row in status["selected"][:10]]
    if not selection:
        return []
    with tempfile.TemporaryDirectory(prefix="wl-measure-") as private:
        for key in ("OUT_TXT", "OUT_JSON", "SUBS_CACHE", "SPEED_CACHE", "RANK_HISTORY", "FRESHNESS", "REMOTE_PUSH_TS"):
            if key in env:
                env[key] = str(Path(private) / Path(env[key]).name)
        env["STATE_DIR"] = private
        env["load_wl_sources"] = lambda: [("manual", ["current-selection"])]
        def input_list(name, timeout=10):
            if name != "current-selection":
                raise ValueError("unexpected source")
            return "\n".join(selection)
        env["fetch_url"] = input_list
        with open(os.devnull, "w") as log, contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
            run()
        return json.loads(Path(env["OUT_JSON"]).read_bytes())["selected"]


def main(source):
    if source not in ("home", "reserve"):
        raise ValueError("unknown checker")
    task = exchange(source, {"action": "poll"})
    if not task.get("id"):
        return
    lock = json.loads(CONFIG.read_bytes())["lock"]
    with open(lock, "a") as fp:
        try:
            fcntl.flock(fp, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        try:
            rows = measure(source)
        except Exception:
            rows = []
        exchange(source, {"action": "finish", "id": task["id"], "rows": rows})


if __name__ == "__main__":
    os.umask(0o077)
    main(sys.argv[1])


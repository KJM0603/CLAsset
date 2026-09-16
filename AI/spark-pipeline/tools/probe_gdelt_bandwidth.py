"""Bounded GDELT download bandwidth probe: serial vs 4 vs 8 workers on distinct slots.

Downloads ~36 ZIPs (~3 sets x 12 slots) of 2024-11-26 KST from the public GDELT
server into the scratchpad, measures wall-clock MB/s per configuration, deletes
nothing else. Proxy measurement from this PC, not the data server.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
import time
from urllib.request import Request, urlopen

BASE = "https://data.gdeltproject.org/gdeltv2/"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)


def slots(start: datetime, count: int) -> list[str]:
    names = []
    t = start
    while len(names) < count:
        stamp = t.strftime("%Y%m%d%H%M%S")
        names.append(stamp + ".gkg.csv.zip")
        names.append(stamp + ".translation.gkg.csv.zip")
        t += timedelta(minutes=15)
    return names[:count]


def fetch(name: str) -> int:
    request = Request(BASE + name, headers={"User-Agent": "Classet-bandwidth-probe/1.0"})
    with urlopen(request, timeout=120) as response:
        payload = response.read()
    (OUT / name).write_bytes(payload)
    return len(payload)


def run(workers: int, names: list[str]) -> dict:
    started = time.monotonic()
    if workers == 1:
        sizes = [fetch(n) for n in names]
    else:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            sizes = list(pool.map(fetch, names))
    elapsed = time.monotonic() - started
    total = sum(sizes)
    return {"workers": workers, "files": len(names), "bytes": total, "seconds": round(elapsed, 1),
            "mb_per_s": round(total / elapsed / 1e6, 2), "per_file_s": round(elapsed / len(names), 2)}


base = datetime(2024, 11, 25, 15, 0, tzinfo=timezone.utc)  # KST 2024-11-26 00:00
sets = {1: slots(base, 12), 4: slots(base + timedelta(hours=2), 12), 8: slots(base + timedelta(hours=4), 12)}
results = []
for workers in (1, 4, 8):
    result = run(workers, sets[workers])
    results.append(result)
    print(json.dumps(result), flush=True)
(OUT / "bandwidth-probe.json").write_text(json.dumps(results, indent=2), encoding="utf-8")

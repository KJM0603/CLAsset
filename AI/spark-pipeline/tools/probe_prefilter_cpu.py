"""CPU cost of parse + prefilter + theme aggregation per GKG row, single Python process.

Uses local sample ZIPs (12-day English/Translingual 15:00 UTC slots). Measures
rows/second for (a) unzip+split only, (b) + classify_candidate + prefilter gate,
(c) + per-(date,theme) unique-URL counting. No network, no GMS.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
import time
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from classet_spark import candidate_policy as policy  # noqa: E402
from classet_spark.prefilter_policy import economy_or_korea_watch  # noqa: E402

paths = sorted(Path(sys.argv[1]).glob("*.zip"))
KST = timezone(timedelta(hours=9))


def rows_of(path: Path):
    with ZipFile(path) as bundle:
        for name in bundle.namelist():
            with bundle.open(name) as handle:
                for raw in handle:
                    yield raw


def stage_a():
    n = 0
    for path in paths:
        for raw in rows_of(path):
            fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
            if len(fields) >= 27:
                n += 1
    return n


def stage_b(aggregate: bool):
    kept = 0
    n = 0
    counts = defaultdict(set)
    for path in paths:
        for raw in rows_of(path):
            fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
            if len(fields) < 27:
                continue
            n += 1
            title = policy.clean_title(fields[26]) or policy.title_from_url(fields[4])
            themes = policy.parse_themes(fields[7], fields[8])
            signals = policy.classify_candidate(title=title, url=fields[4], themes=themes, v2_locations=fields[10],
                                                translation_info=fields[25], domain=fields[3].casefold())
            if aggregate:
                try:
                    day = (datetime.strptime(fields[1][:14], "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc).astimezone(KST)).date().isoformat()
                except ValueError:
                    continue
                url = fields[4]
                for theme in themes:
                    counts[(day, theme, signals["koreaScope"])].add(url)
            if economy_or_korea_watch(signals):
                kept += 1
    return n, kept, len(counts)


results = {"files": len(paths), "zip_bytes": sum(p.stat().st_size for p in paths)}
t = time.perf_counter(); n = stage_a(); results["a_unzip_split"] = {"rows": n, "seconds": round(time.perf_counter() - t, 1)}
t = time.perf_counter(); n, kept, _ = stage_b(False); results["b_plus_classify_gate"] = {"rows": n, "kept": kept, "seconds": round(time.perf_counter() - t, 1)}
t = time.perf_counter(); n, kept, keys = stage_b(True); results["c_plus_theme_aggregate"] = {"rows": n, "kept": kept, "theme_day_keys": keys, "seconds": round(time.perf_counter() - t, 1)}
for key in ("a_unzip_split", "b_plus_classify_gate", "c_plus_theme_aggregate"):
    results[key]["rows_per_s"] = round(results[key]["rows"] / results[key]["seconds"])
print(json.dumps(results, indent=2))

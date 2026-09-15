"""2-b: article body availability by year, using the production fetch/extract path.

Samples up to N candidate URLs per year from the local interval-quality reports
(top / context-watch / burst-only candidates, round-robin across intervals and
streams), runs classet_data.news.source_from_candidate (same fetch, trafilatura
extraction, >=250 chars, explicit publication timestamp) and records the bounded
outcome code per URL. No GMS. Raw HTML is cached in the scratchpad only.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import sys
import time

AI_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AI_ROOT / "data-pipeline"))
sys.path.insert(0, str(AI_ROOT / "news-pipeline"))
from classet_data.news import source_from_candidate  # noqa: E402
from classet_data.network import FetchError  # noqa: E402

ROOT = AI_ROOT.parent
OUT = Path(sys.argv[1])
PER_YEAR = int(sys.argv[2]) if len(sys.argv) > 2 else 40
REPORTS = {
    "2017": "tmp/gdelt-2017-output/interval-quality-final.json",
    "2019": "tmp/gdelt-2019-output/interval-quality-v53.json",
    "2022": "tmp/gdelt-2022-output/interval-quality-final.json",
    "2024": "tmp/gdelt-12day-output/interval-quality-v5.1-final.json",
}


def sample(report: dict) -> list[dict]:
    """Round-robin over intervals and candidate lists so no interval dominates."""
    lists = []
    for interval in report["intervals"]:
        for key in ("topCandidates", "contextWatchTopCandidates", "burstOnlyTopCandidates"):
            items = interval.get(key) or []
            if items:
                lists.append([{**item, "interval": interval["id"], "list": key} for item in items])
    seen, picked = set(), []
    index = 0
    while len(picked) < PER_YEAR and any(index < len(items) for items in lists):
        for items in lists:
            if index < len(items) and len(picked) < PER_YEAR:
                item = items[index]
                if item["url"] not in seen:
                    seen.add(item["url"])
                    picked.append(item)
        index += 1
    return picked


def probe(year: str, item: dict) -> dict:
    candidate = {"url": item["url"], "domain": item["domain"], "title": item["title"], "sourceLanguage": "und"}
    started = time.monotonic()
    record = {"year": year, "eventDate": item["eventDate"], "stream": item["stream"], "domain": item["domain"], "url": item["url"]}
    try:
        source = source_from_candidate(candidate, OUT / year)
        record.update(code="SELECTED", contentChars=len(source["content"]), publishedAt=source["publishedAt"])
    except FetchError as exc:
        code = str(exc) if re.fullmatch(r"[A-Z0-9_]+", str(exc)) else "FETCH_ERROR"
        record.update(code="FetchError", fetchCode=code)
    except ValueError as exc:
        record.update(code=str(exc) if re.fullmatch(r"[A-Z0-9_]+", str(exc)) else "ValueError")
    except Exception as exc:  # bounded class name only
        record.update(code=type(exc).__name__)
    record["seconds"] = round(time.monotonic() - started, 1)
    return record


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = []
    for year, path in REPORTS.items():
        report = json.loads((ROOT / path).read_text(encoding="utf-8"))
        for item in sample(report):
            jobs.append((year, item))
    print(json.dumps({"planned": Counter(year for year, _ in jobs)}), flush=True)
    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=6) as pool:
        records = list(pool.map(lambda job: probe(*job), jobs))
    summary = defaultdict(Counter)
    by_stream = defaultdict(Counter)
    for record in records:
        summary[record["year"]][record["code"]] += 1
        by_stream[record["year"] + "/" + record["stream"]][record["code"]] += 1
    fetch_codes = defaultdict(Counter)
    for record in records:
        if record["code"] == "FetchError":
            fetch_codes[record["year"]][record.get("fetchCode")] += 1
    result = {
        "elapsedSeconds": round(time.monotonic() - started, 1),
        "perYear": {year: {"total": sum(c.values()), "selectedPct": round(100 * c["SELECTED"] / sum(c.values()), 1), **dict(c)} for year, c in sorted(summary.items())},
        "perYearStream": {key: dict(c) for key, c in sorted(by_stream.items())},
        "fetchCodes": {year: dict(c) for year, c in fetch_codes.items()},
        "records": records,
    }
    (OUT / "fetch-rate-probe.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({key: result[key] for key in ("elapsedSeconds", "perYear", "fetchCodes")}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()

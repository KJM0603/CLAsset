"""2-b follow-up: does a Wayback Machine snapshot recover articles the live fetch could not?

Input: yesterday's fetch-rate probe (160 URLs, per-URL live outcome code).
For every URL (not only failures, so rates stay comparable) ask the Wayback
availability API for the snapshot closest to the article's event date, fetch
the raw snapshot (`id_` flag = original bytes, no toolbar), and run the SAME
extraction gate as production: trafilatura body >= 250 chars and an explicit
publication timestamp in the HTML. Measurement only; nothing here is a policy
decision to accept snapshots as sources.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
import time

import httpx
import trafilatura

AI_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AI_ROOT / "data-pipeline"))
sys.path.insert(0, str(AI_ROOT / "news-pipeline"))
from classet_data.news import publication_time  # noqa: E402

PROBE = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
CACHE = OUT / "snapshots"
CACHE.mkdir(exist_ok=True)
HEADERS = {"User-Agent": "Classet-wayback-probe/1.0 (research; contact: team)"}


def availability(client: httpx.Client, url: str, day: str) -> tuple[str | None, str | None]:
    """Return (snapshot timestamp, snapshot url) closest to day, or (None, None)."""
    response = client.get("https://archive.org/wayback/available", params={"url": url, "timestamp": day.replace("-", "")})
    response.raise_for_status()
    closest = (response.json().get("archived_snapshots") or {}).get("closest") or {}
    if not closest.get("available"):
        return None, None
    return closest.get("timestamp"), closest.get("url")


def probe(record: dict, client: httpx.Client) -> dict:
    out = {key: record[key] for key in ("year", "eventDate", "stream", "domain", "url", "code")}
    out["liveCode"] = out.pop("code")
    started = time.monotonic()
    try:
        timestamp, snapshot_url = availability(client, record["url"], record["eventDate"])
        if not timestamp:
            out["waybackCode"] = "WAYBACK_NO_SNAPSHOT"
            return out
        out["snapshotTimestamp"] = timestamp
        # Snapshot distance from the event date, in days (sign: + means later).
        delta = (int(timestamp[:8]) - int(record["eventDate"].replace("-", "")))
        out["snapshotDayDeltaRaw"] = delta
        raw_url = f"https://web.archive.org/web/{timestamp}id_/{record['url']}"
        # Cache key = exact URL + snapshot timestamp: a re-run that resolves a
        # different snapshot must fetch again, and two URLs never share a file.
        cache_path = CACHE / (sha256(f"{record['url']}|{timestamp}".encode()).hexdigest()[:32] + ".html")
        out["snapshotUrl"] = raw_url
        if cache_path.exists():
            data = cache_path.read_bytes()
        else:
            response = client.get(raw_url)
            if response.status_code >= 400:
                out["waybackCode"] = "WAYBACK_FETCH_FAILED"
                out["waybackHttp"] = response.status_code
                return out
            data = response.content[:5_000_000]
            cache_path.write_bytes(data)
        out["bodySha256"] = sha256(data).hexdigest()
        html = trafilatura.utils.decode_file(data)
        content = trafilatura.extract(html, include_comments=False, include_tables=False, favor_precision=True)
        if not content or len(content.strip()) < 250:
            out["waybackCode"] = "WAYBACK_BODY_UNAVAILABLE"
            return out
        out["contentChars"] = len(content)
        try:
            out["publishedAt"] = publication_time(html)
            out["waybackCode"] = "WAYBACK_SELECTED"
        except ValueError:
            out["waybackCode"] = "WAYBACK_TIMESTAMP_UNVERIFIED"
        return out
    except httpx.HTTPStatusError as exc:
        out["waybackCode"] = "WAYBACK_API_HTTP_" + str(exc.response.status_code)
    except Exception as exc:  # bounded class name only
        out["waybackCode"] = "WAYBACK_" + type(exc).__name__
    finally:
        out["seconds"] = round(time.monotonic() - started, 1)
    return out


def main() -> None:
    records = json.loads(PROBE.read_text(encoding="utf-8"))["records"]
    started = time.monotonic()
    with httpx.Client(timeout=httpx.Timeout(40, connect=15), follow_redirects=True, headers=HEADERS) as client:
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda r: probe(r, client), records))
    per_year = defaultdict(Counter)
    combined = defaultdict(Counter)
    for item in results:
        per_year[item["year"]][item["waybackCode"]] += 1
        live_ok = item["liveCode"] == "SELECTED"
        wb_ok = item["waybackCode"] == "WAYBACK_SELECTED"
        wb_body = item["waybackCode"] in ("WAYBACK_SELECTED", "WAYBACK_TIMESTAMP_UNVERIFIED")
        combined[item["year"]]["total"] += 1
        combined[item["year"]]["liveSelected"] += live_ok
        combined[item["year"]]["liveOrWaybackSelected"] += live_ok or wb_ok
        combined[item["year"]]["liveOrWaybackBody"] += live_ok or wb_body
        combined[item["year"]]["recoveredByWaybackOnly"] += (not live_ok) and wb_ok
    summary = {
        "elapsedSeconds": round(time.monotonic() - started, 1),
        "perYearWayback": {year: dict(counter) for year, counter in sorted(per_year.items())},
        "combined": {
            year: {
                **dict(counter),
                "livePct": round(100 * counter["liveSelected"] / counter["total"], 1),
                "liveOrWaybackPct": round(100 * counter["liveOrWaybackSelected"] / counter["total"], 1),
                "liveOrWaybackBodyPct": round(100 * counter["liveOrWaybackBody"] / counter["total"], 1),
            }
            for year, counter in sorted(combined.items())
        },
        "records": results,
    }
    (OUT / "wayback-probe.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({key: summary[key] for key in ("elapsedSeconds", "perYearWayback", "combined")}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()

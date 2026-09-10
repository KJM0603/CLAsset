"""Download selected GDELT GKG days and extract Korea-market article candidates.

This is a bounded validation probe, not the production Spark backfill job.  It
reads every 15-minute GKG archive present in the official master list for each
requested UTC day, verifies the advertised MD5, and keeps provenance for every
selected row.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from hashlib import md5
from html import unescape
import json
from pathlib import Path
import re
import time
from urllib.request import Request, urlopen
from zipfile import ZipFile


PAGE_TITLE = re.compile(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>", re.IGNORECASE)
TITLE_TAG = re.compile(r"<[^>]+>")
SPACE = re.compile(r"\s+")

KOREA_TERMS = (
    "korea", "korean", "kospi", "kosdaq", "seoul", "won", "bank of korea",
)
MARKET_TERMS = (
    "stock", "stocks", "share", "shares", "market", "kospi", "kosdaq",
    "bond", "yield", "won", "currency", "rate", "inflation", "economy",
    "economic", "growth", "export", "trade", "tariff", "semiconductor",
    "chip", "bank of korea", "central bank", "fiscal", "tax", "investment",
)
THEME_TERMS = (
    "EPU_ECONOMY", "ECON_", "WB_698_TRADE", "WB_1206_MACROECONOMIC",
    "WB_1208_MACROECONOMIC", "WB_2670_JOBS", "WB_1235_INFLATION",
    "WB_1230_EXCHANGE_RATES", "WB_1240_INTEREST_RATES", "FINANCIAL",
)
TRUSTED_DOMAINS = (
    "reuters.com", "apnews.com", "yonhapnews.co.kr", "koreaherald.com",
    "koreatimes.co.kr", "koreajoongangdaily.joins.com", "cnbc.com",
    "bloomberg.com", "ft.com", "wsj.com", "marketwatch.com",
)


@dataclass(frozen=True)
class Archive:
    size: int
    checksum: str
    url: str

    @property
    def name(self) -> str:
        return self.url.rsplit("/", 1)[-1]


def load_archives(master: Path, days: set[str]) -> list[Archive]:
    selected: list[Archive] = []
    with master.open(encoding="utf-8") as handle:
        for line in handle:
            parts = line.strip().split()
            if len(parts) != 3 or not parts[2].endswith(".gkg.csv.zip"):
                continue
            name = parts[2].rsplit("/", 1)[-1]
            if name[:8] in days:
                selected.append(Archive(int(parts[0]), parts[1].lower(), parts[2]))
    return selected


def download_one(archive: Archive, directory: Path, retries: int = 4) -> Path:
    path = directory / archive.name
    if path.exists() and path.stat().st_size == archive.size:
        if md5(path.read_bytes()).hexdigest() == archive.checksum:
            return path
        path.unlink()
    request = Request(archive.url.replace("http://", "https://"), headers={"User-Agent": "Classet-GDELT-Validation/1.0"})
    for attempt in range(retries):
        try:
            with urlopen(request, timeout=90) as response:
                data = response.read()
            if len(data) != archive.size or md5(data).hexdigest() != archive.checksum:
                raise ValueError(f"size/checksum mismatch: {archive.name}")
            path.write_bytes(data)
            return path
        except Exception:
            if attempt + 1 == retries:
                raise
            time.sleep(2 ** attempt)
    raise AssertionError("unreachable")


def clean_title(value: str) -> str:
    return SPACE.sub(" ", TITLE_TAG.sub("", unescape(value))).strip()


def row_candidate(fields: list[str], archive_name: str) -> dict | None:
    if len(fields) < 16:
        return None
    timestamp, domain, url = fields[1], fields[3].lower(), fields[4]
    themes = fields[7]
    locations = fields[9] if len(fields) > 9 else ""
    extras = fields[-1]
    match = PAGE_TITLE.search(extras)
    title = clean_title(match.group(1)) if match else ""
    text = f"{title} {url}".lower()
    korea = any(term in text for term in KOREA_TERMS) or "South Korea#KS" in locations
    market_hits = [term for term in MARKET_TERMS if term in text]
    theme_hits = [term for term in THEME_TERMS if term in themes]
    if not korea or not (market_hits or theme_hits):
        return None
    score = 0
    score += 12 if "kospi" in text or "kosdaq" in text else 0
    score += 6 if "bank of korea" in text else 0
    score += min(12, len(set(market_hits)) * 2)
    score += min(6, len(set(theme_hits)))
    score += 4 if any(domain.endswith(item) for item in TRUSTED_DOMAINS) else 0
    score += 2 if "South Korea#KS" in locations else 0
    return {
        "seenAt": timestamp,
        "domain": domain,
        "url": url,
        "title": title,
        "score": score,
        "marketHits": sorted(set(market_hits)),
        "themeHits": sorted(set(theme_hits)),
        "archive": archive_name,
        "source": "GDELT_GKG_2_0",
    }


def extract(path: Path) -> tuple[int, list[dict]]:
    rows = 0
    candidates: list[dict] = []
    with ZipFile(path) as bundle:
        member = bundle.namelist()[0]
        with bundle.open(member) as stream:
            for raw in stream:
                rows += 1
                fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
                candidate = row_candidate(fields, path.name)
                if candidate:
                    candidates.append(candidate)
    return rows, candidates


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--master", type=Path, required=True)
    parser.add_argument("--days", nargs="+", required=True, help="UTC days as YYYYMMDD")
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    args.cache.mkdir(parents=True, exist_ok=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    archives = load_archives(args.master, set(args.days))
    expected_bytes = sum(item.size for item in archives)
    completed: list[Path] = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(download_one, item, args.cache): item for item in archives}
        for future in as_completed(futures):
            completed.append(future.result())

    total_rows = 0
    by_url: dict[str, dict] = {}
    unique_paths = sorted(set(completed))
    # Keep the validation probe reliable from Windows editable installs.
    # Production-scale parsing belongs to the Spark job.
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(extract, path) for path in unique_paths]
        for future in as_completed(futures):
            rows, candidates = future.result()
            total_rows += rows
            for item in candidates:
                old = by_url.get(item["url"])
                if old is None or item["score"] > old["score"]:
                    by_url[item["url"]] = item
    ranked = sorted(by_url.values(), key=lambda item: (-item["score"], item["seenAt"], item["url"]))
    payload = {
        "source": "GDELT_GKG_2_0_OFFICIAL_ARCHIVE",
        "days": sorted(set(args.days)),
        "archiveCount": len(archives),
        "downloadedCompressedBytes": expected_bytes,
        "parsedRows": total_rows,
        "candidateCount": len(ranked),
        "candidates": ranked,
    }
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({key: payload[key] for key in payload if key != "candidates"}, ensure_ascii=False))


if __name__ == "__main__":
    main()

"""Web-archive fallback for article bodies whose origin no longer answers.

Historical backtests read articles years after publication.  In the 2020 canary
109 of 200 candidates (55%) never reached the model because the publisher
returned 404/403/410 or had removed the page, so the period produced almost no
publishable issue regardless of how the extraction thresholds were set.

This module recovers those bodies from the Internet Archive.  Three properties
matter more than the recovery rate:

* **No future information.**  A snapshot captured after the analysis instant may
  contain text the market could not have seen, including later corrections.
  Every snapshot is therefore checked against an explicit ``not_after`` and
  rejected when it was captured later, before any body is read.
* **The archive is disclosed.**  A recovered source carries a ``retrieval``
  record naming the archive, the snapshot URL and the capture instant, so the
  screen and any audit can tell an archived copy from a live fetch.
* **The original bytes.**  Snapshots are read through the ``id_`` modifier,
  which returns the capture unmodified.  The default rendering injects a banner
  and rewrites URLs, and that injected markup is what defeated publication-time
  parsing in the earlier measurement (10 of 17 recovered pages lost their date).
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
import re
from urllib.parse import quote, urlsplit

from classet_news.clustering import normalize_title

from .network import FetchError, fetch


AVAILABILITY_ENDPOINT = "https://archive.org/wayback/available"
ARCHIVE_NAME = "WEB_ARCHIVE"
RETRIEVAL_METHOD = "ARCHIVE_SNAPSHOT"
# Snapshot lookups are almost entirely remote latency: measured sequentially the
# 2020-06 failures took 346s, and 12 concurrent lookups returned the identical
# set in 6.6s.  The bound stays modest so the archive is never hammered.
DEFAULT_LOOKUP_WORKERS = 12


class ArchiveUnavailable(RuntimeError):
    """No usable snapshot exists for a URL within the allowed window."""


def _parse_capture(value: str) -> datetime:
    """Return the capture instant from a ``YYYYMMDDhhmmss`` archive timestamp."""
    return datetime.strptime(value, "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)


def raw_snapshot_url(snapshot_url: str) -> str:
    """Return the snapshot URL that serves the capture without archive markup.

    ``https://web.archive.org/web/<ts>/<url>`` renders with a banner injected;
    ``<ts>id_`` returns the stored response as captured.
    """
    parts = urlsplit(snapshot_url)
    segments = parts.path.split("/")
    for index, segment in enumerate(segments):
        if segment == "web" and index + 1 < len(segments):
            stamp = segments[index + 1]
            if stamp.isdigit():
                segments[index + 1] = stamp + "id_"
            return parts._replace(path="/".join(segments)).geturl()
    return snapshot_url


def find_snapshot(url: str, *, not_after: datetime, timeout_bytes: int = 200_000) -> dict:
    """Return snapshot metadata captured at or before ``not_after``.

    ``not_after`` is required rather than defaulted: a caller that has not
    decided what "too late" means for its period cannot safely use an archive.
    """
    if not_after.tzinfo is None:
        raise ValueError("ARCHIVE_NOT_AFTER_NAIVE")
    stamp = not_after.astimezone(timezone.utc).strftime("%Y%m%d%H%M%S")
    query = f"{AVAILABILITY_ENDPOINT}?url={quote(url, safe='')}&timestamp={stamp}"
    try:
        payload = fetch(query, max_bytes=timeout_bytes)
    except FetchError as exc:
        raise ArchiveUnavailable("ARCHIVE_LOOKUP_FAILED") from exc
    import json

    try:
        closest = (json.loads(payload).get("archived_snapshots") or {}).get("closest") or {}
    except (json.JSONDecodeError, AttributeError) as exc:
        raise ArchiveUnavailable("ARCHIVE_LOOKUP_INVALID") from exc
    if not closest.get("available") or not closest.get("url") or not closest.get("timestamp"):
        raise ArchiveUnavailable("ARCHIVE_SNAPSHOT_MISSING")
    try:
        captured_at = _parse_capture(closest["timestamp"])
    except ValueError as exc:
        raise ArchiveUnavailable("ARCHIVE_TIMESTAMP_INVALID") from exc
    # The availability API returns the *closest* capture, which can be after the
    # requested instant.  Accepting it would feed the backtest a page the market
    # had not seen, so a later capture is refused rather than silently used.
    if captured_at > not_after.astimezone(timezone.utc):
        raise ArchiveUnavailable("ARCHIVE_SNAPSHOT_AFTER_ANALYSIS_AS_OF")
    return {
        "archive": ARCHIVE_NAME,
        "snapshotUrl": raw_snapshot_url(closest["url"]),
        "renderedUrl": closest["url"],
        "capturedAt": captured_at.isoformat(timespec="seconds").replace("+00:00", "Z"),
    }


_OG_TITLE = re.compile(r"""<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)""", re.I)
_HTML_TITLE = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)
# The observed separation is clean: matching captures scored 1.00 and the three
# wire-service reuses scored 0.00, 0.10 and 0.20, so the threshold is not
# balancing a trade-off between them.
TITLE_MATCH_RATIO = 0.6


def document_title(html: str) -> str:
    """Return the page's own headline, preferring og:title over <title>."""
    match = _OG_TITLE.search(html) or _HTML_TITLE.search(html)
    return unescape(match.group(1)).strip() if match else ""


def title_matches(expected: str, actual: str) -> bool:
    """Whether a capture is still the article the candidate named.

    Wire copy is republished under a URL the publisher then reuses for the next
    story, and an archive capture lands hours or days after the crawl that
    produced the candidate -- in the 2020 run every capture was 20 to 395 hours
    late.  Three of eight recovered bodies were therefore a *different* article
    from their title: "Kospi drops 9%" came back as "Asian stocks rise after
    Wall Street gains".  Publication-date parsing does not catch this, because
    the replacement article carries its own consistent date.

    Compared on shared words rather than equality so that a trailing site name
    or a punctuation change does not reject a genuine match.
    """
    # A capture with no headline at all cannot be shown to be the right
    # article, so it is refused rather than normalized (which would raise).
    if not isinstance(expected, str) or not isinstance(actual, str) or not expected.strip() or not actual.strip():
        return False
    expected_words = set(normalize_title(expected).split())
    actual_words = set(normalize_title(actual).split())
    if not expected_words or not actual_words:
        return False
    shared = len(expected_words & actual_words)
    return shared / min(len(expected_words), len(actual_words)) >= TITLE_MATCH_RATIO


def retrieval_record(snapshot: dict) -> dict:
    """Return the disclosure carried on a recovered source."""
    return {
        "method": RETRIEVAL_METHOD,
        "archive": snapshot["archive"],
        "snapshotUrl": snapshot["snapshotUrl"],
        "capturedAt": snapshot["capturedAt"],
    }


def find_snapshots(urls: list[str], *, not_after: datetime, workers: int = DEFAULT_LOOKUP_WORKERS) -> dict[str, dict]:
    """Look several URLs up concurrently, returning only the usable snapshots."""
    if not urls:
        return {}

    def probe(url: str) -> tuple[str, dict | None]:
        try:
            return url, find_snapshot(url, not_after=not_after)
        except (ArchiveUnavailable, ValueError):
            return url, None

    with ThreadPoolExecutor(max_workers=max(1, min(workers, len(urls)))) as pool:
        results = list(pool.map(probe, urls))
    return {url: snapshot for url, snapshot in results if snapshot is not None}

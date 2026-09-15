"""Download one complete Korean calendar day of GDELT GKG files into HDFS.

Job0 runs outside Spark.  GDELT downloads are network-bound, so a bounded
thread pool is used instead of multiplying requests across Spark executors.
The final HDFS directory is created only after every archive and the manifest
have been staged successfully.

Every 15-minute slot is tracked in a per-day ledger with one of five states:

* ``DOWNLOADED`` / ``CACHED``: the ZIP was fetched (or reused from the verified
  local cache) and passed CRC validation.
* ``SOURCE_MISSING``: GDELT answered 404/410 for the slot.  Never retried.
* ``LISTED_MISSING``: a supplied GDELT master file list does not contain the
  slot, so it is not even requested.
* ``FETCH_FAILED``: network failure, 5xx, 403/429 or a corrupt payload after
  all retries.  Always aborts the day, even with ``allow_missing``.
"""
from __future__ import annotations

import argparse
from concurrent.futures import CancelledError, ThreadPoolExecutor, as_completed
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from hashlib import md5, sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import tempfile
import time
from typing import Any, Callable, Iterable, Iterator
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4
from zipfile import BadZipFile, ZipFile
from zoneinfo import ZoneInfo


SCHEMA_VERSION = "gdelt-hdfs-ingest.v1"
LEDGER_SCHEMA_VERSION = "gdelt-ingest-ledger.v1"
LEDGER_FILENAME = "ingest-ledger.json"
MANIFEST_FILENAME = "ingest-manifest.json"
KST = ZoneInfo("Asia/Seoul")
GDELT_V2_BASE_URL = "https://data.gdeltproject.org/gdeltv2"
GDELT_MASTERFILELIST_URLS = {
    "english": f"{GDELT_V2_BASE_URL}/masterfilelist.txt",
    "translingual": f"{GDELT_V2_BASE_URL}/masterfilelist-translation.txt",
}
STREAM_SUFFIX = {
    "english": ".gkg.csv.zip",
    "translingual": ".translation.gkg.csv.zip",
}
USER_AGENT = "Classet-GDELT-HDFS-Ingest/1.0"
MISSING_HTTP_STATUSES = frozenset({404, 410})

STATUS_DOWNLOADED = "DOWNLOADED"
STATUS_CACHED = "CACHED"
STATUS_SOURCE_MISSING = "SOURCE_MISSING"
STATUS_LISTED_MISSING = "LISTED_MISSING"
STATUS_FETCH_FAILED = "FETCH_FAILED"
SLOT_STATUSES = (STATUS_DOWNLOADED, STATUS_CACHED, STATUS_SOURCE_MISSING, STATUS_LISTED_MISSING, STATUS_FETCH_FAILED)
PRESENT_STATUSES = frozenset({STATUS_DOWNLOADED, STATUS_CACHED})
MISSING_STATUSES = frozenset({STATUS_SOURCE_MISSING, STATUS_LISTED_MISSING})


class IngestError(RuntimeError):
    """A recoverable Job0 error with no partially published HDFS target."""

    code = "INGEST_ERROR"


class HdfsError(IngestError):
    """An HDFS client invocation failed or returned an unexpected status."""

    code = "HDFS_FAILED"


@dataclass(frozen=True)
class ArchiveSpec:
    stream: str
    observed_at: str
    filename: str
    url: str


class ArchiveDownloadError(IngestError):
    """Base class for one archive slot that could not be obtained.

    Only bounded, non-sensitive facts are carried: the spec, a short code, the
    last HTTP status, the attempt count and the exception class name.  The
    message body of the underlying error is intentionally not recorded.
    """

    code = "DOWNLOAD_FAILED"

    def __init__(
        self,
        spec: ArchiveSpec,
        *,
        http_status: int | None,
        attempts: int,
        error_type: str,
        code: str | None = None,
    ) -> None:
        self.spec = spec
        self.http_status = http_status
        self.attempts = attempts
        self.error_type = error_type
        if code is not None:
            self.code = code
        self.elapsed_seconds: float = 0.0
        self.partial_result: DownloadResult | None = None
        super().__init__(
            f"{self.code}: {spec.url} (httpStatus={http_status}, attempts={attempts}, error={error_type})"
        )


class ArchiveMissingError(ArchiveDownloadError):
    """GDELT never published this slot (HTTP 404/410, or absent from the master list)."""

    code = STATUS_SOURCE_MISSING


class ArchiveFetchError(ArchiveDownloadError):
    """Network, server-side or payload failure after all retries."""

    code = STATUS_FETCH_FAILED


@dataclass(frozen=True)
class DownloadedArchive:
    stream: str
    observed_at: str
    filename: str
    url: str
    sha256: str
    size_bytes: int
    local_path: str
    md5: str | None = None
    cached: bool = False
    attempts: int = 1


@dataclass(frozen=True)
class MasterEntry:
    size_bytes: int
    md5: str
    url: str


@dataclass(frozen=True)
class SlotRecord:
    stream: str
    observed_at: str
    filename: str
    url: str
    status: str
    http_status: int | None
    attempts: int
    size_bytes: int | None
    sha256: str | None
    md5_listed: str | None
    md5_matches: bool | None
    listed: bool | None
    elapsed_seconds: float


@dataclass
class DownloadResult:
    archives: list[DownloadedArchive]
    slots: list[SlotRecord]

    def status_counts(self) -> dict[str, int]:
        counts = {status: 0 for status in SLOT_STATUSES}
        for slot in self.slots:
            counts[slot.status] = counts.get(slot.status, 0) + 1
        return counts

    @property
    def missing_slots(self) -> list[SlotRecord]:
        return [slot for slot in self.slots if slot.status not in PRESENT_STATUSES]

    def is_complete(self, expected_slot_count: int) -> bool:
        return len(self.archives) == expected_slot_count and not self.missing_slots


def kst_utc_window(day: date) -> tuple[datetime, datetime]:
    """Return the half-open UTC range that exactly covers one KST calendar day."""
    start = datetime.combine(day, datetime.min.time(), tzinfo=KST).astimezone(timezone.utc)
    return start, start + timedelta(days=1)


def archive_specs(day: date, *, streams: Iterable[str], base_url: str = GDELT_V2_BASE_URL) -> list[ArchiveSpec]:
    """Build expected GDELT GKG URLs without relying on an incomplete latest list."""
    selected_streams = list(streams)
    if not selected_streams or len(set(selected_streams)) != len(selected_streams):
        raise IngestError("streams must contain each supported stream exactly once")
    if any(stream not in STREAM_SUFFIX for stream in selected_streams):
        raise IngestError("unsupported GDELT stream")
    start, end = kst_utc_window(day)
    timestamp = start
    result: list[ArchiveSpec] = []
    while timestamp < end:
        prefix = timestamp.strftime("%Y%m%d%H%M%S")
        for stream in selected_streams:
            filename = f"{prefix}{STREAM_SUFFIX[stream]}"
            result.append(
                ArchiveSpec(
                    stream=stream,
                    observed_at=timestamp.isoformat().replace("+00:00", "Z"),
                    filename=filename,
                    url=f"{base_url.rstrip('/')}/{filename}",
                )
            )
        timestamp += timedelta(minutes=15)
    return result


# --------------------------------------------------------------------------
# GDELT master file lists
# --------------------------------------------------------------------------


def _parse_masterfilelist_lines(lines: Iterable[str]) -> dict[str, MasterEntry]:
    """Keep only GKG ZIP entries.  Malformed lines are skipped, not fatal."""
    result: dict[str, MasterEntry] = {}
    for line in lines:
        parts = line.split()
        if len(parts) != 3:
            continue
        size_text, digest, url = parts
        if not url.endswith(".gkg.csv.zip"):
            continue
        try:
            size_bytes = int(size_text)
        except ValueError:
            continue
        filename = url.rsplit("/", 1)[-1]
        result[filename] = MasterEntry(size_bytes=size_bytes, md5=digest.lower(), url=url)
    return result


def parse_masterfilelist(text: str) -> dict[str, MasterEntry]:
    """Parse ``<size_bytes> <md5> <url>`` lines into a filename-keyed dict."""
    return _parse_masterfilelist_lines(text.splitlines())


def _iter_text_lines(stream: Any) -> Iterator[str]:
    """Yield decoded lines from a binary response without buffering the whole body."""
    if not hasattr(stream, "__iter__"):
        stream = BytesIO(stream.read())
    for raw in stream:
        yield raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else raw


def load_masterfilelists(
    sources: list[str],
    opener: Callable[..., Any] | None = None,
    *,
    timeout_seconds: int = 90,
) -> dict[str, MasterEntry]:
    """Merge one or more master file lists given as local paths or http(s) URLs.

    The real lists are ~100 MB, so each one is streamed line by line and only
    the GKG ZIP entries are kept.
    """
    opener = urlopen if opener is None else opener
    merged: dict[str, MasterEntry] = {}
    for source in sources:
        try:
            if source.startswith(("http://", "https://")):
                request = Request(source, headers={"User-Agent": USER_AGENT})
                with opener(request, timeout=timeout_seconds) as response:
                    merged.update(_parse_masterfilelist_lines(_iter_text_lines(response)))
            else:
                with open(source, encoding="utf-8", errors="replace") as handle:
                    merged.update(_parse_masterfilelist_lines(handle))
        except (URLError, OSError) as exc:
            raise IngestError(f"could not load masterfilelist: {source} ({type(exc).__name__})") from exc
    return merged


# --------------------------------------------------------------------------
# Archive download
# --------------------------------------------------------------------------


def _validate_zip(payload: bytes, filename: str) -> None:
    try:
        with ZipFile(BytesIO(payload)) as archive:
            if not archive.namelist() or archive.testzip() is not None:
                raise IngestError(f"invalid GDELT ZIP: {filename}")
    except (BadZipFile, OSError) as exc:
        raise IngestError(f"invalid GDELT ZIP: {filename}") from exc


def _archive_record(spec: ArchiveSpec, payload: bytes, path: Path, *, cached: bool, attempts: int) -> DownloadedArchive:
    return DownloadedArchive(
        stream=spec.stream,
        observed_at=spec.observed_at,
        filename=spec.filename,
        url=spec.url,
        sha256=sha256(payload).hexdigest(),
        size_bytes=len(payload),
        local_path=str(path),
        md5=md5(payload).hexdigest(),
        cached=cached,
        attempts=attempts,
    )


def _existing_record(spec: ArchiveSpec, path: Path) -> DownloadedArchive | None:
    try:
        payload = path.read_bytes()
        _validate_zip(payload, spec.filename)
    except (OSError, IngestError):
        return None
    return _archive_record(spec, payload, path, cached=True, attempts=0)


def download_archive(
    spec: ArchiveSpec,
    cache_dir: Path,
    *,
    retries: int,
    timeout_seconds: int,
    pause_seconds: float,
    opener: Callable[..., Any] | None = None,
    sleeper: Callable[[float], None] | None = None,
) -> DownloadedArchive:
    """Fetch one archive atomically, or reuse a locally CRC-checked cache entry.

    HTTP 404/410 raise :class:`ArchiveMissingError` immediately: the slot was
    never published and retrying cannot change that.  Every other failure is
    retried ``retries`` times and finally raised as :class:`ArchiveFetchError`.
    """
    # Resolved at call time so tests can patch the module-level ``urlopen``.
    opener = urlopen if opener is None else opener
    sleeper = time.sleep if sleeper is None else sleeper
    path = cache_dir / spec.filename
    existing = _existing_record(spec, path)
    if existing:
        return existing

    cache_dir.mkdir(parents=True, exist_ok=True)
    last_error: Exception | None = None
    last_http_status: int | None = None
    for attempt in range(1, retries + 1):
        try:
            request = Request(spec.url, headers={"User-Agent": USER_AGENT})
            with opener(request, timeout=timeout_seconds) as response:
                payload = response.read()
            _validate_zip(payload, spec.filename)
            with tempfile.NamedTemporaryFile(dir=cache_dir, prefix=f".{spec.filename}.", delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(payload)
            temporary.replace(path)
            return _archive_record(spec, payload, path, cached=False, attempts=attempt)
        except HTTPError as exc:
            # HTTPError is a URLError subclass, so it must be matched first.
            last_error = exc
            last_http_status = exc.code
            if exc.code in MISSING_HTTP_STATUSES:
                raise ArchiveMissingError(
                    spec, http_status=exc.code, attempts=attempt, error_type=type(exc).__name__,
                ) from exc
        except (URLError, OSError, IngestError) as exc:
            last_error = exc
        if attempt == retries:
            break
        sleeper(pause_seconds * attempt)
    raise ArchiveFetchError(
        spec,
        http_status=last_http_status,
        attempts=retries,
        error_type=type(last_error).__name__ if last_error is not None else "UnknownError",
    ) from last_error


def _slot_from_archive(spec: ArchiveSpec, archive: DownloadedArchive, entry: MasterEntry | None, listed: bool | None, elapsed: float) -> SlotRecord:
    md5_matches = None
    if entry is not None and archive.md5 is not None:
        md5_matches = archive.md5.lower() == entry.md5
    return SlotRecord(
        stream=spec.stream,
        observed_at=spec.observed_at,
        filename=spec.filename,
        url=spec.url,
        status=STATUS_CACHED if archive.cached else STATUS_DOWNLOADED,
        http_status=None,
        attempts=archive.attempts,
        size_bytes=archive.size_bytes,
        sha256=archive.sha256,
        md5_listed=entry.md5 if entry is not None else None,
        md5_matches=md5_matches,
        listed=listed,
        elapsed_seconds=elapsed,
    )


def _slot_from_error(spec: ArchiveSpec, error: ArchiveDownloadError, entry: MasterEntry | None, listed: bool | None) -> SlotRecord:
    return SlotRecord(
        stream=spec.stream,
        observed_at=spec.observed_at,
        filename=spec.filename,
        url=spec.url,
        status=error.code,
        http_status=error.http_status,
        attempts=error.attempts,
        size_bytes=None,
        sha256=None,
        md5_listed=entry.md5 if entry is not None else None,
        md5_matches=None,
        listed=listed,
        elapsed_seconds=error.elapsed_seconds,
    )


def download_archives(
    specs: list[ArchiveSpec],
    cache_dir: Path,
    *,
    retries: int,
    timeout_seconds: int,
    pause_seconds: float,
    workers: int,
    downloader: Callable[..., DownloadedArchive] = download_archive,
    allow_missing: bool = False,
    masterfilelist: dict[str, MasterEntry] | None = None,
) -> DownloadResult:
    """Download one day's archives with bounded concurrency and stable manifest order.

    A small cap avoids turning a historical run into an unbounded burst against
    GDELT.  Archive files have unique names, so each worker writes a distinct
    atomically-renamed cache target.  No HDFS staging starts unless the day is
    acceptable.

    ``allow_missing=False`` (default) keeps the all-or-nothing rule: the first
    failure of any kind aborts.  ``allow_missing=True`` records
    ``SOURCE_MISSING`` / ``LISTED_MISSING`` slots and skips them, but a
    ``FETCH_FAILED`` slot still aborts because a network failure must never be
    mistaken for a source gap.  When the day aborts, the raised error carries
    ``partial_result`` with every slot observed so far.
    """
    if not 1 <= workers <= 16:
        raise IngestError("download workers must be between 1 and 16")
    slots: list[SlotRecord | None] = [None] * len(specs)
    archives: list[DownloadedArchive | None] = [None] * len(specs)
    listed: bool | None = None if masterfilelist is None else True

    def collect() -> DownloadResult:
        return DownloadResult(
            archives=[item for item in archives if item is not None],
            slots=[item for item in slots if item is not None],
        )

    to_fetch: list[int] = []
    for index, spec in enumerate(specs):
        entry = None if masterfilelist is None else masterfilelist.get(spec.filename)
        if masterfilelist is not None and entry is None:
            error = ArchiveMissingError(spec, http_status=None, attempts=0, error_type="MasterFileListMiss", code=STATUS_LISTED_MISSING)
            slots[index] = _slot_from_error(spec, error, None, False)
            if not allow_missing:
                error.partial_result = collect()
                raise error
            continue
        to_fetch.append(index)

    def fetch(index: int) -> tuple[DownloadedArchive, float]:
        started = time.monotonic()
        try:
            archive = downloader(
                specs[index], cache_dir, retries=retries, timeout_seconds=timeout_seconds,
                pause_seconds=pause_seconds,
            )
        except ArchiveDownloadError as exc:
            exc.elapsed_seconds = round(time.monotonic() - started, 3)
            raise
        return archive, round(time.monotonic() - started, 3)

    def record(index: int, outcome: Callable[[], tuple[DownloadedArchive, float]]) -> ArchiveDownloadError | None:
        """Store the slot record; return the error when the day must abort."""
        spec = specs[index]
        entry = None if masterfilelist is None else masterfilelist.get(spec.filename)
        try:
            archive, elapsed = outcome()
        except ArchiveDownloadError as exc:
            slots[index] = _slot_from_error(spec, exc, entry, listed)
            if allow_missing and exc.code == STATUS_SOURCE_MISSING:
                return None
            return exc
        archives[index] = archive
        slots[index] = _slot_from_archive(spec, archive, entry, listed, elapsed)
        return None

    first_error: ArchiveDownloadError | None = None
    if workers == 1 or len(to_fetch) <= 1:
        for index in to_fetch:
            first_error = record(index, lambda index=index: fetch(index))
            if first_error is not None:
                break
    else:
        with ThreadPoolExecutor(max_workers=min(workers, len(to_fetch)), thread_name_prefix="gdelt-download") as executor:
            futures = {executor.submit(fetch, index): index for index in to_fetch}
            try:
                for future in as_completed(futures):
                    if future.cancelled():
                        continue
                    try:
                        error = record(futures[future], future.result)
                    except CancelledError:
                        continue
                    if error is not None and first_error is None:
                        first_error = error
                        for pending in futures:
                            pending.cancel()
            except Exception:
                for pending in futures:
                    pending.cancel()
                raise

    result = collect()
    if first_error is not None:
        first_error.partial_result = result
        raise first_error
    return result


# --------------------------------------------------------------------------
# Manifest and ledger
# --------------------------------------------------------------------------


def _missing_slot_document(slot: SlotRecord) -> dict[str, Any]:
    return {
        "stream": slot.stream,
        "observedAt": slot.observed_at,
        "filename": slot.filename,
        "status": slot.status,
        "httpStatus": slot.http_status,
    }


def write_manifest(
    destination: Path,
    *,
    day: date,
    hdfs_destination: str,
    archives: list[DownloadedArchive],
    slots: list[SlotRecord] | None = None,
    expected_slot_count: int | None = None,
    masterfilelist_sources: list[str] | None = None,
) -> Path:
    start, end = kst_utc_window(day)
    expected = len(archives) if expected_slot_count is None else expected_slot_count
    missing = [slot for slot in (slots or []) if slot.status not in PRESENT_STATUSES]
    document = {
        "schemaVersion": SCHEMA_VERSION,
        "complete": len(archives) == expected and not missing,
        "timezone": "Asia/Seoul",
        "requestedDate": day.isoformat(),
        "utcCoverage": {
            "startInclusive": start.isoformat().replace("+00:00", "Z"),
            "endExclusive": end.isoformat().replace("+00:00", "Z"),
        },
        "hdfsDestination": hdfs_destination,
        "archiveCount": len(archives),
        "expectedSlotCount": expected,
        "missingSlots": [_missing_slot_document(slot) for slot in missing],
        "masterfilelistSources": list(masterfilelist_sources or []),
        "archives": [asdict(item) for item in archives],
    }
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return destination


def write_ledger(
    destination: Path,
    *,
    day: date,
    hdfs_destination: str,
    result: DownloadResult,
    expected_slot_count: int,
    outcome: str,
    durations: dict[str, float | None],
    masterfilelist_sources: list[str] | None = None,
    allow_missing: bool = False,
    abort_error: ArchiveDownloadError | None = None,
) -> Path:
    """Persist the per-slot ledger so an aborted day leaves its resume position behind."""
    document: dict[str, Any] = {
        "schemaVersion": LEDGER_SCHEMA_VERSION,
        "timezone": "Asia/Seoul",
        "requestedDate": day.isoformat(),
        "hdfsDestination": hdfs_destination,
        "outcome": outcome,
        "complete": result.is_complete(expected_slot_count),
        "allowMissingSlots": allow_missing,
        "expectedSlotCount": expected_slot_count,
        "observedSlotCount": len(result.slots),
        "archiveCount": len(result.archives),
        "bytes": sum(item.size_bytes for item in result.archives),
        "slotStatusCounts": result.status_counts(),
        "masterfilelistSources": list(masterfilelist_sources or []),
        "durationsSeconds": durations,
        "abortError": None,
        "slots": [asdict(slot) for slot in result.slots],
    }
    if abort_error is not None:
        document["abortError"] = {
            "code": abort_error.code,
            "errorType": abort_error.error_type,
            "httpStatus": abort_error.http_status,
            "attempts": abort_error.attempts,
            "filename": abort_error.spec.filename,
        }
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return destination


# --------------------------------------------------------------------------
# HDFS
# --------------------------------------------------------------------------


Runner = Callable[..., subprocess.CompletedProcess[str]]


def _run_hdfs(command: list[str], *, runner: Runner, check: bool = True) -> subprocess.CompletedProcess[str]:
    try:
        return runner(command, check=check, text=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        detail = getattr(exc, "stderr", "") or str(exc)
        raise HdfsError(f"HDFS command failed: {' '.join(command)}: {detail}") from exc


def stage_to_hdfs(
    archives: list[DownloadedArchive],
    manifest: Path,
    *,
    hdfs_destination: str,
    hdfs_command: str = "hdfs",
    runner: Runner = subprocess.run,
) -> None:
    """Upload a complete day to a unique staging directory and publish it by rename."""
    hdfs_destination = hdfs_destination.rstrip("/")
    if not hdfs_destination.startswith("/classet/"):
        raise IngestError("HDFS destination must be below /classet/")
    exists = _run_hdfs([hdfs_command, "dfs", "-test", "-e", hdfs_destination], runner=runner, check=False)
    if exists.returncode == 0:
        raise HdfsError(f"HDFS destination already exists: {hdfs_destination}")
    if exists.returncode != 1:
        raise HdfsError(f"could not inspect HDFS destination: {hdfs_destination}")

    staging = f"{hdfs_destination}.staging-{uuid4().hex}"
    _run_hdfs([hdfs_command, "dfs", "-mkdir", "-p", staging], runner=runner)
    try:
        # One HDFS client invocation avoids paying process and NameNode setup
        # overhead once per archive.  The unique staging directory preserves
        # the all-or-nothing publish guarantee even if this batch fails.
        sources = [archive.local_path for archive in archives] + [str(manifest)]
        _run_hdfs([hdfs_command, "dfs", "-put", "-f", *sources, staging], runner=runner)
        _run_hdfs([hdfs_command, "dfs", "-mv", staging, hdfs_destination], runner=runner)
    except IngestError:
        _run_hdfs([hdfs_command, "dfs", "-rm", "-r", "-f", staging], runner=runner, check=False)
        raise


# --------------------------------------------------------------------------
# Entry point
# --------------------------------------------------------------------------


def run_ingest(
    args: argparse.Namespace,
    *,
    masterfilelist: dict[str, MasterEntry] | None = None,
    masterfilelist_loader: Callable[..., dict[str, MasterEntry]] = load_masterfilelists,
) -> dict[str, Any]:
    """Ingest one KST day.

    ``masterfilelist`` lets a range runner load the ~100 MB lists once and
    share them across days; otherwise ``args.masterfilelist`` sources are
    loaded here.
    """
    requested_day = date.fromisoformat(args.date)
    specs = archive_specs(requested_day, streams=args.streams, base_url=args.base_url)
    hdfs_destination = f"{args.hdfs_root.rstrip('/')}/date={requested_day.isoformat()}"
    sources = list(getattr(args, "masterfilelist", None) or [])
    allow_missing = bool(getattr(args, "allow_missing_slots", False))
    plan = {
        "requestedDate": requested_day.isoformat(),
        "hdfsDestination": hdfs_destination,
        "archiveCount": len(specs),
        "expectedSlotCount": len(specs),
        "downloadWorkers": args.download_workers,
        "allowMissingSlots": allow_missing,
        "masterfilelistSources": sources,
        "firstUrl": specs[0].url,
        "lastUrl": specs[-1].url,
    }
    if args.dry_run:
        return {"status": "DRY_RUN", **plan}

    cache_dir = Path(args.cache_dir).resolve() / f"date={requested_day.isoformat()}"
    cache_dir.mkdir(parents=True, exist_ok=True)
    ledger_path = cache_dir / LEDGER_FILENAME
    if masterfilelist is None and sources:
        masterfilelist = masterfilelist_loader(sources, timeout_seconds=args.timeout_seconds)

    download_started = time.monotonic()
    try:
        result = download_archives(
            specs,
            cache_dir,
            retries=args.retries,
            timeout_seconds=args.timeout_seconds,
            pause_seconds=args.pause_seconds,
            workers=args.download_workers,
            allow_missing=allow_missing,
            masterfilelist=masterfilelist,
        )
    except ArchiveDownloadError as exc:
        # Persist what was observed so the resume position survives the abort.
        write_ledger(
            ledger_path,
            day=requested_day,
            hdfs_destination=hdfs_destination,
            result=exc.partial_result or DownloadResult([], []),
            expected_slot_count=len(specs),
            outcome="ABORTED",
            durations={"downloadAndVerify": round(time.monotonic() - download_started, 3), "hdfsUpload": None},
            masterfilelist_sources=sources,
            allow_missing=allow_missing,
            abort_error=exc,
        )
        raise
    download_elapsed_seconds = round(time.monotonic() - download_started, 3)
    complete = result.is_complete(len(specs))
    manifest = write_manifest(
        cache_dir / MANIFEST_FILENAME,
        day=requested_day,
        hdfs_destination=hdfs_destination,
        archives=result.archives,
        slots=result.slots,
        expected_slot_count=len(specs),
        masterfilelist_sources=sources,
    )
    hdfs_elapsed_seconds = None
    if not args.download_only:
        if result.missing_slots and not allow_missing:
            # download_archives already aborts in this case; keep the publish rule explicit.
            raise IngestError("refusing to publish a day with missing slots without --allow-missing-slots")
        hdfs_started = time.monotonic()
        stage_to_hdfs(result.archives, manifest, hdfs_destination=hdfs_destination, hdfs_command=args.hdfs_command)
        hdfs_elapsed_seconds = round(time.monotonic() - hdfs_started, 3)
    durations = {"downloadAndVerify": download_elapsed_seconds, "hdfsUpload": hdfs_elapsed_seconds}
    write_ledger(
        ledger_path,
        day=requested_day,
        hdfs_destination=hdfs_destination,
        result=result,
        expected_slot_count=len(specs),
        outcome="COMPLETE" if complete else "PARTIAL",
        durations=durations,
        masterfilelist_sources=sources,
        allow_missing=allow_missing,
    )
    return {
        "status": "DOWNLOADED" if args.download_only else "PUBLISHED_TO_HDFS",
        **plan,
        "archiveCount": len(result.archives),
        "complete": complete,
        "slotStatusCounts": result.status_counts(),
        "manifest": str(manifest),
        "ledger": str(ledger_path),
        "durationsSeconds": durations,
    }


def add_ingest_arguments(parser: argparse.ArgumentParser) -> None:
    """Register the Job0 options shared with the range runner (everything but ``--date``)."""
    parser.add_argument("--cache-dir", required=True, help="Server-local, non-repository cache directory")
    parser.add_argument("--hdfs-root", default="/classet/gdelt/raw", help="HDFS root; date=YYYY-MM-DD is appended")
    parser.add_argument("--streams", nargs="+", choices=sorted(STREAM_SUFFIX), default=["english", "translingual"])
    parser.add_argument("--base-url", default=GDELT_V2_BASE_URL, help="HTTPS GDELT v2 base URL")
    parser.add_argument("--hdfs-command", default="hdfs", help="HDFS client executable")
    parser.add_argument("--retries", type=int, default=4)
    parser.add_argument("--timeout-seconds", type=int, default=90)
    parser.add_argument("--pause-seconds", type=float, default=1.0)
    parser.add_argument("--download-workers", type=int, default=4, help="Bounded concurrent GDELT downloads (1-16; default: 4)")
    parser.add_argument(
        "--masterfilelist", nargs="+", default=None, metavar="PATH_OR_URL",
        help="GDELT master file list(s), local path or http(s) URL; slots absent from the list are LISTED_MISSING and never requested",
    )
    parser.add_argument(
        "--allow-missing-slots", action="store_true",
        help="Record SOURCE_MISSING/LISTED_MISSING slots and continue; FETCH_FAILED still aborts the day",
    )
    parser.add_argument("--dry-run", action="store_true", help="Print the 24-hour plan without downloading or changing HDFS")
    parser.add_argument("--download-only", action="store_true", help="Download and write a local manifest without changing HDFS")


def validate_ingest_arguments(args: argparse.Namespace) -> None:
    if args.retries < 1 or args.timeout_seconds < 1 or args.pause_seconds < 0 or not 1 <= args.download_workers <= 16:
        raise SystemExit("--retries, --timeout-seconds, and --download-workers must be positive; --download-workers must be at most 16; --pause-seconds cannot be negative")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Download one complete KST day of GDELT GKG ZIP files and atomically publish them to HDFS")
    parser.add_argument("--date", required=True, help="KST calendar date, YYYY-MM-DD")
    add_ingest_arguments(parser)
    return parser


def main() -> None:
    args = build_parser().parse_args()
    validate_ingest_arguments(args)
    try:
        print(json.dumps(run_ingest(args), ensure_ascii=False))
    except (IngestError, ValueError) as exc:
        raise SystemExit(str(exc)) from exc


if __name__ == "__main__":
    main()

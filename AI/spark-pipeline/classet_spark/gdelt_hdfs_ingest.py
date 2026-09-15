"""Download one complete Korean calendar day of GDELT GKG files into HDFS.

Job0 runs outside Spark.  GDELT downloads are network-bound, so a bounded
thread pool is used instead of multiplying requests across Spark executors.
The final HDFS directory is created only after every archive and the manifest
have been staged successfully.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import tempfile
import time
from typing import Any, Callable, Iterable
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4
from zipfile import BadZipFile, ZipFile
from zoneinfo import ZoneInfo


SCHEMA_VERSION = "gdelt-hdfs-ingest.v1"
KST = ZoneInfo("Asia/Seoul")
GDELT_V2_BASE_URL = "https://data.gdeltproject.org/gdeltv2"
STREAM_SUFFIX = {
    "english": ".gkg.csv.zip",
    "translingual": ".translation.gkg.csv.zip",
}


class IngestError(RuntimeError):
    """A recoverable Job0 error with no partially published HDFS target."""


@dataclass(frozen=True)
class ArchiveSpec:
    stream: str
    observed_at: str
    filename: str
    url: str


@dataclass(frozen=True)
class DownloadedArchive:
    stream: str
    observed_at: str
    filename: str
    url: str
    sha256: str
    size_bytes: int
    local_path: str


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


def _validate_zip(payload: bytes, filename: str) -> None:
    try:
        with ZipFile(BytesIO(payload)) as archive:
            if not archive.namelist() or archive.testzip() is not None:
                raise IngestError(f"invalid GDELT ZIP: {filename}")
    except (BadZipFile, OSError) as exc:
        raise IngestError(f"invalid GDELT ZIP: {filename}") from exc


def _existing_record(spec: ArchiveSpec, path: Path) -> DownloadedArchive | None:
    try:
        payload = path.read_bytes()
        _validate_zip(payload, spec.filename)
    except (OSError, IngestError):
        return None
    return DownloadedArchive(
        stream=spec.stream,
        observed_at=spec.observed_at,
        filename=spec.filename,
        url=spec.url,
        sha256=sha256(payload).hexdigest(),
        size_bytes=len(payload),
        local_path=str(path),
    )


def download_archive(
    spec: ArchiveSpec,
    cache_dir: Path,
    *,
    retries: int,
    timeout_seconds: int,
    pause_seconds: float,
    opener: Callable[..., Any] = urlopen,
    sleeper: Callable[[float], None] = time.sleep,
) -> DownloadedArchive:
    """Fetch one archive atomically, or reuse a locally CRC-checked cache entry."""
    path = cache_dir / spec.filename
    existing = _existing_record(spec, path)
    if existing:
        return existing

    cache_dir.mkdir(parents=True, exist_ok=True)
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            request = Request(spec.url, headers={"User-Agent": "Classet-GDELT-HDFS-Ingest/1.0"})
            with opener(request, timeout=timeout_seconds) as response:
                payload = response.read()
            _validate_zip(payload, spec.filename)
            with tempfile.NamedTemporaryFile(dir=cache_dir, prefix=f".{spec.filename}.", delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(payload)
            temporary.replace(path)
            return DownloadedArchive(
                stream=spec.stream,
                observed_at=spec.observed_at,
                filename=spec.filename,
                url=spec.url,
                sha256=sha256(payload).hexdigest(),
                size_bytes=len(payload),
                local_path=str(path),
            )
        except (HTTPError, URLError, OSError, IngestError) as exc:
            last_error = exc
            if attempt == retries:
                break
            sleeper(pause_seconds * attempt)
    raise IngestError(f"download failed after {retries} attempts: {spec.url}") from last_error


def download_archives(
    specs: list[ArchiveSpec],
    cache_dir: Path,
    *,
    retries: int,
    timeout_seconds: int,
    pause_seconds: float,
    workers: int,
    downloader: Callable[..., DownloadedArchive] = download_archive,
) -> list[DownloadedArchive]:
    """Download one day's archives with bounded concurrency and stable manifest order.

    A small cap avoids turning a historical run into an unbounded burst against
    GDELT.  Archive files have unique names, so each worker writes a distinct
    atomically-renamed cache target.  No HDFS staging starts unless all futures
    succeed.
    """
    if not 1 <= workers <= 16:
        raise IngestError("download workers must be between 1 and 16")
    if not specs:
        return []
    if workers == 1:
        return [
            downloader(
                spec, cache_dir, retries=retries, timeout_seconds=timeout_seconds,
                pause_seconds=pause_seconds,
            )
            for spec in specs
        ]

    completed: list[DownloadedArchive | None] = [None] * len(specs)
    with ThreadPoolExecutor(max_workers=min(workers, len(specs)), thread_name_prefix="gdelt-download") as executor:
        futures = {
            executor.submit(
                downloader, spec, cache_dir, retries=retries, timeout_seconds=timeout_seconds,
                pause_seconds=pause_seconds,
            ): index
            for index, spec in enumerate(specs)
        }
        try:
            for future in as_completed(futures):
                completed[futures[future]] = future.result()
        except Exception:
            for future in futures:
                future.cancel()
            raise
    return [item for item in completed if item is not None]


def write_manifest(
    destination: Path,
    *,
    day: date,
    hdfs_destination: str,
    archives: list[DownloadedArchive],
) -> Path:
    start, end = kst_utc_window(day)
    document = {
        "schemaVersion": SCHEMA_VERSION,
        "complete": True,
        "timezone": "Asia/Seoul",
        "requestedDate": day.isoformat(),
        "utcCoverage": {
            "startInclusive": start.isoformat().replace("+00:00", "Z"),
            "endExclusive": end.isoformat().replace("+00:00", "Z"),
        },
        "hdfsDestination": hdfs_destination,
        "archiveCount": len(archives),
        "archives": [asdict(item) for item in archives],
    }
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return destination


Runner = Callable[..., subprocess.CompletedProcess[str]]


def _run_hdfs(command: list[str], *, runner: Runner, check: bool = True) -> subprocess.CompletedProcess[str]:
    try:
        return runner(command, check=check, text=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        detail = getattr(exc, "stderr", "") or str(exc)
        raise IngestError(f"HDFS command failed: {' '.join(command)}: {detail}") from exc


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
        raise IngestError(f"HDFS destination already exists: {hdfs_destination}")
    if exists.returncode != 1:
        raise IngestError(f"could not inspect HDFS destination: {hdfs_destination}")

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


def run_ingest(args: argparse.Namespace) -> dict[str, Any]:
    requested_day = date.fromisoformat(args.date)
    specs = archive_specs(requested_day, streams=args.streams, base_url=args.base_url)
    hdfs_destination = f"{args.hdfs_root.rstrip('/')}/date={requested_day.isoformat()}"
    plan = {
        "requestedDate": requested_day.isoformat(),
        "hdfsDestination": hdfs_destination,
        "archiveCount": len(specs),
        "downloadWorkers": args.download_workers,
        "firstUrl": specs[0].url,
        "lastUrl": specs[-1].url,
    }
    if args.dry_run:
        return {"status": "DRY_RUN", **plan}

    cache_dir = Path(args.cache_dir).resolve() / f"date={requested_day.isoformat()}"
    download_started = time.monotonic()
    downloaded = download_archives(
        specs,
        cache_dir,
        retries=args.retries,
        timeout_seconds=args.timeout_seconds,
        pause_seconds=args.pause_seconds,
        workers=args.download_workers,
    )
    download_elapsed_seconds = round(time.monotonic() - download_started, 3)
    manifest = write_manifest(
        cache_dir / "ingest-manifest.json",
        day=requested_day,
        hdfs_destination=hdfs_destination,
        archives=downloaded,
    )
    hdfs_elapsed_seconds = None
    if not args.download_only:
        hdfs_started = time.monotonic()
        stage_to_hdfs(downloaded, manifest, hdfs_destination=hdfs_destination, hdfs_command=args.hdfs_command)
        hdfs_elapsed_seconds = round(time.monotonic() - hdfs_started, 3)
    return {
        "status": "DOWNLOADED" if args.download_only else "PUBLISHED_TO_HDFS",
        **plan,
        "manifest": str(manifest),
        "durationsSeconds": {"downloadAndVerify": download_elapsed_seconds, "hdfsUpload": hdfs_elapsed_seconds},
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Download one complete KST day of GDELT GKG ZIP files and atomically publish them to HDFS")
    parser.add_argument("--date", required=True, help="KST calendar date, YYYY-MM-DD")
    parser.add_argument("--cache-dir", required=True, help="Server-local, non-repository cache directory")
    parser.add_argument("--hdfs-root", default="/classet/gdelt/raw", help="HDFS root; date=YYYY-MM-DD is appended")
    parser.add_argument("--streams", nargs="+", choices=sorted(STREAM_SUFFIX), default=["english", "translingual"])
    parser.add_argument("--base-url", default=GDELT_V2_BASE_URL, help="HTTPS GDELT v2 base URL")
    parser.add_argument("--hdfs-command", default="hdfs", help="HDFS client executable")
    parser.add_argument("--retries", type=int, default=4)
    parser.add_argument("--timeout-seconds", type=int, default=90)
    parser.add_argument("--pause-seconds", type=float, default=1.0)
    parser.add_argument("--download-workers", type=int, default=4, help="Bounded concurrent GDELT downloads (1-16; default: 4)")
    parser.add_argument("--dry-run", action="store_true", help="Print the 24-hour plan without downloading or changing HDFS")
    parser.add_argument("--download-only", action="store_true", help="Download and write a local manifest without changing HDFS")
    return parser


def main() -> None:
    args = build_parser().parse_args()
    if args.retries < 1 or args.timeout_seconds < 1 or args.pause_seconds < 0 or not 1 <= args.download_workers <= 16:
        raise SystemExit("--retries, --timeout-seconds, and --download-workers must be positive; --download-workers must be at most 16; --pause-seconds cannot be negative")
    try:
        print(json.dumps(run_ingest(args), ensure_ascii=False))
    except (IngestError, ValueError) as exc:
        raise SystemExit(str(exc)) from exc


if __name__ == "__main__":
    main()

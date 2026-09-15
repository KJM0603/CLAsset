"""Bounded, GMS-free measurement of proposed prefilters on real GDELT ZIPs.

This is a Python-reference proxy, not a BigQuery execution or Spark/burst
equivalence test. All rates describe sampled records, not full-history rates.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile
import zlib

from classet_spark import candidate_policy as policy
from tools.prefilter_samples import collect_samples, measurement_runtime

BASE_URL = "https://data.gdeltproject.org/gdeltv2/"
FILTERS = ("original_four", "plus_economy_text", "reviewed_six")
# Deliberate regime/date coverage, not a random or population-weighted sample.
EXTRA_SLOTS = (
    "20160516000000", "20181115000000", "20200316000000",
    "20220225000000", "20250715000000",
)
MAX_DOWNLOAD_BYTES = 160_000_000
MAX_FILE_BYTES = 32_000_000


def classify(fields: list[str]) -> tuple[dict, dict[str, bool]]:
    title = policy.clean_title(fields[26]) or policy.title_from_url(fields[4])
    semantic = (title or fields[4]).casefold()
    themes = policy.parse_themes(fields[7], fields[8])
    result = policy.classify_candidate(
        title=title, url=fields[4], themes=themes,
        v2_locations=fields[10], translation_info=fields[25],
        domain=fields[3].casefold(),
    )
    # Wider than final policy: do not apply current-event/hard-negative gates.
    # Explicit economy includes hard-negative suppression in final policy;
    # these older broad comparison nets deliberately retain that raw vocabulary.
    economy = bool(result["explicitEconomySignal"]) or (
        bool(result["hardNegativeSignal"])
        and any(policy._contains_term(semantic, term) for term in policy.ECONOMY_TERMS)
    )
    korea = bool(result["titleKoreaSignal"])
    watch = bool(set(result["transmissionChannels"]) & policy.WATCH_CHANNELS)
    # Union both theme fields to be conservative, not just parser fallback.
    theme_signal = policy.is_economy_theme(policy.parse_themes(fields[7], "")) or policy.is_economy_theme(policy.parse_themes("", fields[8]))
    base = theme_signal or result["koreaScope"] in {"DIRECT_GEO", "KOREAN_SOURCE"}
    return result, {
        "original_four": base,
        "plus_economy_text": base or economy,
        "reviewed_six": base or economy or korea or watch,
    }


def inspect(path: Path) -> dict:
    counts = Counter()
    reasons = Counter()
    compressors = {name: zlib.compressobj(level=6, wbits=31) for name in ("all_valid", *FILTERS)}
    compressed = Counter()
    payload_sizes = Counter()
    with ZipFile(path) as bundle:
        if bundle.testzip() is not None:
            raise ValueError("ZIP_CRC_FAILED")
        for name in bundle.namelist():
            if name.endswith("/"):
                continue
            with bundle.open(name) as handle:
                for raw in handle:
                    counts["raw_rows"] += 1
                    fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
                    if len(fields) < 27 or not fields[4].lower().startswith(("http://", "https://")):
                        counts["invalid_rows"] += 1
                        continue
                    try:
                        datetime.strptime(fields[1][:14], "%Y%m%d%H%M%S")
                    except ValueError:
                        counts["invalid_rows"] += 1
                        continue
                    counts["valid_rows"] += 1
                    result, passes = classify(fields)
                    candidate = bool(result["isCandidate"])
                    counts["reference_candidate_rows"] += candidate
                    reasons.update(result["candidateReasons"])
                    counts["page_title_rows"] += bool(policy.clean_title(fields[26]))
                    # Same representation on both sides: full original valid
                    # GKG lines recompressed as gzip, not ZIP vs Parquet.
                    payload_sizes["all_valid"] += len(raw)
                    compressed["all_valid"] += len(compressors["all_valid"].compress(raw))
                    for filter_name, passed in passes.items():
                        counts[filter_name + "_retained_rows"] += passed
                        counts[filter_name + "_missed_candidate_rows"] += candidate and not passed
                        if passed:
                            payload_sizes[filter_name] += len(raw)
                            compressed[filter_name] += len(compressors[filter_name].compress(raw))
    for name, compressor in compressors.items():
        compressed[name] += len(compressor.flush())
    return {
        "archive": path.name, "zip_bytes": path.stat().st_size,
        "sha256": sha256(path.read_bytes()).hexdigest(),
        "stream": "TRANSLINGUAL" if ".translation." in path.name else "ENGLISH",
        "counts": dict(counts), "candidate_reasons": dict(reasons),
        "raw_line_bytes": dict(payload_sizes), "gzip_bytes": dict(compressed),
    }


def download_samples(cache: Path) -> tuple[list[Path], list[dict]]:
    cache.mkdir(parents=True, exist_ok=True)
    paths, errors = [], []
    downloaded = 0
    for slot in EXTRA_SLOTS:
        for suffix in (".gkg.csv.zip", ".translation.gkg.csv.zip"):
            name = slot + suffix
            target = cache / name
            try:
                if not target.exists():
                    request = Request(BASE_URL + name, headers={"User-Agent": "Classet-prefilter-measure/1.0"})
                    with urlopen(request, timeout=25) as response:
                        payload = response.read(min(MAX_FILE_BYTES, MAX_DOWNLOAD_BYTES - downloaded) + 1)
                    if len(payload) > MAX_FILE_BYTES or downloaded + len(payload) > MAX_DOWNLOAD_BYTES:
                        raise ValueError("DOWNLOAD_BYTE_CAP")
                    downloaded += len(payload)
                    target.write_bytes(payload)
                paths.append(target)
                print(json.dumps({"sample_ready": name, "bytes": target.stat().st_size}), flush=True)
            except Exception as exc:
                errors.append({"archive": name, "error_type": type(exc).__name__, "message": str(exc)})
                print(json.dumps(errors[-1]), flush=True)
    return paths, errors


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--download-extra", action="store_true")
    parser.add_argument("--input-dir", action="append", type=Path, default=[], help="Local ZIP directory; repeat for multiple folders")
    parser.add_argument("--sample-manifest", type=Path, help="Require exact archive names and SHA-256 from this JSON manifest")
    args = parser.parse_args()
    input_dirs = list(args.input_dir)
    errors = []
    if args.download_extra:
        _, errors = download_samples(args.output.parent / "raw")
        input_dirs.append(args.output.parent / "raw")
    paths = collect_samples(input_dirs, args.sample_manifest)
    archives = []
    for path in paths:
        try:
            record = inspect(path)
            archives.append(record)
            print(json.dumps({"measured": path.name, "counts": record["counts"]}), flush=True)
        except Exception as exc:
            errors.append({"archive": path.name, "error_type": type(exc).__name__, "message": str(exc)})
    totals, gzip_bytes, raw_bytes = Counter(), Counter(), Counter()
    for record in archives:
        totals.update(record["counts"])
        gzip_bytes.update(record["gzip_bytes"])
        raw_bytes.update(record["raw_line_bytes"])
    rates = {}
    for name in FILTERS:
        rates[name] = {
            "retained_row_percent": 100 * totals[name + "_retained_rows"] / totals["valid_rows"] if totals["valid_rows"] else None,
            "retained_gzip_percent": 100 * gzip_bytes[name] / gzip_bytes["all_valid"] if gzip_bytes["all_valid"] else None,
            "missed_reference_candidate_rows": totals[name + "_missed_candidate_rows"],
        }
    output = {
        "measured_at_utc": datetime.now(timezone.utc).isoformat(),
        "runtime": measurement_runtime(),
        "method": "Real ZIP Python-reference prefilter proxy; not BigQuery SQL or Spark execution",
        "limitations": [
            "Selected slots, not complete days or population-weighted full history",
            "Record-level reference candidates; not dedup/score/intake/28-day burst equivalence",
            "Gzip full raw lines on both sides; not measured BigQuery/GCS export or cloud billing",
            "Full-population baseline acquisition/export bytes and costs NOT included",
            "Corrected filter intentionally includes broad Korea/watch text signals",
        ],
        "policy_sha256": sha256(Path(policy.__file__).read_bytes()).hexdigest(),
        "archive_count": len(archives), "zip_bytes": sum(item["zip_bytes"] for item in archives),
        "totals": dict(totals), "rates": rates,
        "gzip_bytes": dict(gzip_bytes), "raw_line_bytes": dict(raw_bytes),
        "archives": archives, "errors": errors, "gms_calls": 0,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"archive_count": len(archives), "totals": dict(totals), "rates": rates, "errors": errors}), flush=True)


if __name__ == "__main__":
    main()

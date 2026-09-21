"""Pinned experiment replay, not a production exporter. Read an existing job only."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.parse
import urllib.request


PROJECT = "compact-market-387905"
JOB = "job_ta6U4-4DihxoA0MdXjviB21E_5mE"
COLUMNS = (
    "GKGRECORDID", "DATE", "SourceCollectionIdentifier", "SourceCommonName",
    "DocumentIdentifier", "Themes", "V2Themes", "V2Locations", "V2Persons",
    "V2Organizations", "V2Tone", "TranslationInfo", "Extras",
)


def decode_row(row, fields):
    cells = row["f"]
    if len(cells) != len(fields):
        raise ValueError("Unexpected cell count")
    result = {}
    for field, cell in zip(fields, cells):
        value = cell["v"]
        if field.get("mode") == "REPEATED" or field["type"] not in ("STRING", "INTEGER"):
            raise ValueError("Only the verified flat string/integer schema is supported")
        result[field["name"]] = int(value) if value is not None and field["type"] == "INTEGER" else value
    if not isinstance(result["DATE"], int) or not 20241202150000 <= result["DATE"] < 20241203150000:
        raise ValueError("Row falls outside the verified KST day")
    return result


def download_result(fetch_page, output, expected_rows=None):
    """Stream every page into a new gzip artifact; return only verified metadata.

    ``expected_rows`` is optional for this legacy replay helper.  When omitted,
    the job's ``totalRows`` becomes the immutable expectation after the first
    page, so the helper cannot silently stay tied to the original one-day
    fixture.
    """
    output = Path(output)
    if output.exists():
        raise FileExistsError("Refusing to overwrite an existing output")
    partial = output.with_name(output.name + ".partial")
    count, raw_bytes, fields, total_rows = 0, 0, None, None
    token, seen_tokens = None, set()
    try:
        with partial.open("xb") as raw_file:
            with gzip.GzipFile(filename="", mode="wb", fileobj=raw_file, mtime=0) as stream:
                while True:
                    page = fetch_page(token)
                    if not page.get("jobComplete") or page.get("errors"):
                        raise ValueError("Result is incomplete or has errors")
                    page_total_rows = int(page["totalRows"])
                    if total_rows is None:
                        total_rows = page_total_rows
                        if expected_rows is not None and total_rows != expected_rows:
                            raise ValueError("Unexpected total row count")
                    elif page_total_rows != total_rows:
                        raise ValueError("Unexpected total row count")
                    incoming_fields = page.get("schema", {}).get("fields")
                    if fields is None:
                        fields = incoming_fields
                        if not fields or tuple(f["name"] for f in fields) != COLUMNS:
                            raise ValueError("Unexpected result schema")
                    elif incoming_fields is not None and incoming_fields != fields:
                        raise ValueError("Schema changed between pages")
                    for row in page.get("rows", []):
                        data = (json.dumps(decode_row(row, fields), ensure_ascii=False) + "\n").encode("utf-8")
                        count += 1
                        raw_bytes += len(data)
                        if total_rows is not None and count > total_rows or raw_bytes > 128 * 1024 * 1024:
                            raise ValueError("Result exceeds the experiment limit")
                        stream.write(data)
                    token = page.get("pageToken")
                    if not token:
                        break
                    if token in seen_tokens:
                        raise ValueError("Repeated pagination token")
                    seen_tokens.add(token)
            if total_rows is None or count != total_rows:
                raise ValueError("Truncated result: received row count differs from totalRows")
        # Exclusive publication preserves pre-existing files even if another process creates one.
        with partial.open("rb") as source, output.open("xb") as target:
            for block in iter(lambda: source.read(1024 * 1024), b""):
                target.write(block)
        digest = hashlib.sha256()
        with output.open("rb") as saved:
            for block in iter(lambda: saved.read(1024 * 1024), b""):
                digest.update(block)
        return {"file": str(output.resolve()), "rows": count, "columns": len(fields),
                "jsonl_bytes": raw_bytes, "gzip_bytes": output.stat().st_size,
                "sha256": digest.hexdigest(), "project": PROJECT, "job": JOB}
    finally:
        # This process alone creates this exact temporary file; no broad cleanup.
        if 'raw_file' in locals():
            partial.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default="gdelt-detail-2024-12-03.jsonl.gz")
    args = parser.parse_args()
    try:
        credentials = subprocess.run(
            ["gcloud", "auth", "print-access-token"], check=True, capture_output=True, text=True, timeout=30,
        ).stdout.strip()
        if not credentials:
            raise RuntimeError("No authorized gcloud credential")

        def fetch_page(token):
            params = {"location": "US", "maxResults": "1000", "timeoutMs": "10000"}
            if token:
                params["pageToken"] = token
            url = f"https://bigquery.googleapis.com/bigquery/v2/projects/{PROJECT}/queries/{JOB}?{urllib.parse.urlencode(params)}"
            request = urllib.request.Request(url, headers={"Authorization": "Bearer " + credentials})
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.load(response)

        print(json.dumps(download_result(fetch_page, args.output), ensure_ascii=False))
    except Exception as error:
        # Do not expose credential subprocess output, headers, tokens, or server response bodies.
        parser.exit(1, f"Download failed ({type(error).__name__}). Check Cloud Shell authorization, job expiry, and output path.\n")


if __name__ == "__main__":
    main()

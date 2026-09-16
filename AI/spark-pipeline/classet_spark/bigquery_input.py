"""BigQuery detail-export boundary for GDELT GKG rows.

A BigQuery export of ``gdelt-bq.gdeltv2.gkg_partitioned`` carries thirteen
GKG columns as JSON lines.  Each line is rebuilt here into the 27-field
tab-separated ``rawLine`` the ZIP path produces, so ``normalize_gkg`` and every
policy rule run unchanged on either input.  Like ``archive_reader``, one binary
input file is one partition item; nothing beyond line reconstruction happens
in Python.

The ZIP path derives ``stream`` from the archive name.  This adapter has no
archive name, so it synthesises one from ``TranslationInfo``: a non-empty value
means the row came from the translingual feed.
"""

from __future__ import annotations

import gzip
from hashlib import md5
import json
from pathlib import PurePosixPath
from typing import Iterable, Iterator
import zlib

from pyspark.sql import DataFrame

from classet_spark.jobs.parse_filter import LINE_SCHEMA, read_archive_lines


BIGQUERY_DETAIL_COLUMNS = (
    "GKGRECORDID", "DATE", "SourceCollectionIdentifier", "SourceCommonName",
    "DocumentIdentifier", "Themes", "V2Themes", "V2Locations", "V2Persons",
    "V2Organizations", "V2Tone", "TranslationInfo", "Extras",
)
GKG_FIELD_COUNT = 27
# GKG 2.1 column index of each exported column.
_GKG_INDEX = {
    "GKGRECORDID": 0, "DATE": 1, "SourceCollectionIdentifier": 2, "SourceCommonName": 3,
    "DocumentIdentifier": 4, "Themes": 7, "V2Themes": 8, "V2Locations": 10, "V2Persons": 12,
    "V2Organizations": 14, "V2Tone": 15, "TranslationInfo": 25, "Extras": 26,
}
INPUT_FORMATS = ("gdelt-zip", "bigquery-jsonl")


def _cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str(value)
    if "\t" in text or "\r" in text or "\n" in text:
        text = text.replace("\t", " ").replace("\r", " ").replace("\n", " ")
    return text


def _schema_error(record: object) -> str:
    if not isinstance(record, dict):
        return "NOT_OBJECT"
    keys = set(record)
    expected = set(BIGQUERY_DETAIL_COLUMNS)
    if keys == expected:
        return ""
    missing = sorted(expected - keys)
    extra = sorted(keys - expected)
    return "KEYS:missing=" + ",".join(missing) + ";extra=" + ",".join(extra)


def _base_name(path: str) -> str:
    name = PurePosixPath(path.replace("\\", "/")).name
    for suffix in (".gz", ".jsonl"):
        if name.lower().endswith(suffix):
            name = name[: -len(suffix)]
    return name


def bigquery_lines_partition(rows: Iterable[object]) -> Iterator[tuple[str, str, str, int, str, str]]:
    """Yield path, archive, checksum, row number, raw line, archive error."""
    for row in rows:
        path = str(row.path)
        file_name = PurePosixPath(path.replace("\\", "/")).name
        base = _base_name(path)
        content = bytes(row.content)
        checksum = md5(content).hexdigest()
        try:
            if file_name.lower().endswith(".gz"):
                content = gzip.decompress(content)
            text = content.decode("utf-8")
        except (OSError, EOFError, zlib.error, ValueError) as exc:
            yield path, file_name, checksum, 0, "", f"BIGQUERY_FILE:{type(exc).__name__}"
            continue
        lines = text.split("\n")
        if lines and lines[-1] == "":
            lines.pop()
        for row_number, line in enumerate(lines, start=1):
            try:
                record = json.loads(line.rstrip("\r"))
            except ValueError as exc:
                yield path, file_name, checksum, row_number, "", f"BIGQUERY_SCHEMA:{type(exc).__name__}"
                continue
            reason = _schema_error(record)
            if reason:
                yield path, file_name, checksum, row_number, "", f"BIGQUERY_SCHEMA:{reason}"
                continue
            fields = [""] * GKG_FIELD_COUNT
            for column, index in _GKG_INDEX.items():
                fields[index] = _cell(record[column])
            translated = len(fields[_GKG_INDEX["TranslationInfo"]]) > 0
            archive = base + (".translation.jsonl" if translated else ".english.jsonl")
            yield path, archive, checksum, row_number, "\t".join(fields), ""


def read_bigquery_detail_lines(spark, input_paths: list[str]) -> DataFrame:
    binary = spark.read.format("binaryFile").load(input_paths).select("path", "content")
    return spark.createDataFrame(binary.rdd.mapPartitions(bigquery_lines_partition), LINE_SCHEMA)


def read_input_lines(spark, input_paths: list[str], input_format: str = "gdelt-zip") -> DataFrame:
    if input_format == "gdelt-zip":
        return read_archive_lines(spark, input_paths)
    if input_format == "bigquery-jsonl":
        return read_bigquery_detail_lines(spark, input_paths)
    raise ValueError(f"UNKNOWN_INPUT_FORMAT:{input_format}")

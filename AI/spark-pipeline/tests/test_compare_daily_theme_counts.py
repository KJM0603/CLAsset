import json
from pathlib import Path

import pytest

from tools.compare_daily_theme_counts import compare, format_report, load_rows, main


def row(theme, unique=3, publishers=2, tone=-1.5, date="2024-12-03", stream="ENGLISH", scope="GLOBAL"):
    return {
        "eventDate": date, "stream": stream, "theme": theme, "koreaScope": scope,
        "uniqueUrlCount": unique, "publisherCount": publishers, "avgTone": tone,
    }


BIGQUERY = [
    row("ECON_STOCKMARKET"),
    row("ECON_TRADE", unique=5, publishers=4, tone=0.25),
    row("TAX_FNCACT", unique=1, publishers=1, tone=None),
    row("ECON_ENERGY", scope="DIRECT_GEO"),
]
SPARK = [
    # Spark's toJSON renders the date as a string and the same counts.
    row("ECON_STOCKMARKET", tone=-1.5000000001),
    row("ECON_TRADE", unique=4, publishers=4, tone=0.25),
    row("TAX_FNCACT", unique=1, publishers=1, tone=None),
    row("ECON_STOCKMARKET", stream="TRANSLINGUAL"),
]


def test_compare_reports_missing_keys_and_measure_diffs():
    report = compare(BIGQUERY, SPARK)

    assert report["identical"] is False
    assert report["commonKeys"] == 3
    assert report["onlyBigQuery"] == [{"eventDate": "2024-12-03", "stream": "ENGLISH", "theme": "ECON_ENERGY", "koreaScope": "DIRECT_GEO"}]
    assert report["onlySpark"] == [{"eventDate": "2024-12-03", "stream": "TRANSLINGUAL", "theme": "ECON_STOCKMARKET", "koreaScope": "GLOBAL"}]
    assert report["measureDiffs"] == [{
        "key": {"eventDate": "2024-12-03", "stream": "ENGLISH", "theme": "ECON_TRADE", "koreaScope": "GLOBAL"},
        "measure": "uniqueUrlCount", "bigquery": 5, "spark": 4,
    }]
    assert report["bigqueryTotals"] == {"rows": 4, "uniqueUrlCount": 12, "publisherCount": 9}
    assert report["sparkTotals"] == {"rows": 4, "uniqueUrlCount": 11, "publisherCount": 9}
    text = format_report(report)
    assert "DIFFERENT" in text and "ECON_TRADE" in text


def test_invalid_or_missing_measures_are_rejected_not_equal():
    fractional = [row("ECON_TRADE", unique=3.9)]
    with pytest.raises(ValueError, match="INVALID_COUNT:uniqueUrlCount"):
        compare(fractional, [row("ECON_TRADE", unique=3)])
    negative = [row("ECON_TRADE", unique=-1)]
    with pytest.raises(ValueError, match="INVALID_COUNT:uniqueUrlCount"):
        compare(negative, negative)
    stripped = [{"eventDate": "2024-12-03", "stream": "ENGLISH", "theme": "ECON_TRADE"}]
    with pytest.raises(ValueError, match="MISSING_COLUMNS:bigquery:row1:koreaScope,uniqueUrlCount,publisherCount,avgTone"):
        compare(stripped, stripped)
    blank = [{**row("ECON_TRADE"), "publisherCount": ""}]
    with pytest.raises(ValueError, match="MISSING_COUNT:publisherCount"):
        compare(blank, blank)
    with pytest.raises(ValueError, match="EMPTY_INPUT:spark"):
        compare(BIGQUERY, [])


def test_identical_inputs_and_duplicate_keys():
    assert compare(BIGQUERY, list(BIGQUERY))["identical"] is True
    with pytest.raises(ValueError, match="DUPLICATE_KEYS"):
        compare(BIGQUERY + [row("ECON_STOCKMARKET")], SPARK)


def test_loads_jsonl_and_csv_with_string_numbers(tmp_path: Path):
    jsonl = tmp_path / "bigquery.jsonl"
    jsonl.write_text("\n".join(json.dumps(item) for item in BIGQUERY[:2]) + "\n", encoding="utf-8")
    csv_path = tmp_path / "spark.csv"
    csv_path.write_text(
        "eventDate,stream,theme,koreaScope,uniqueUrlCount,publisherCount,avgTone\n"
        "2024-12-03,ENGLISH,ECON_STOCKMARKET,GLOBAL,3,2,-1.5\n"
        "2024-12-03,ENGLISH,ECON_TRADE,GLOBAL,5,4,0.25\n",
        encoding="utf-8",
    )

    assert compare(load_rows(jsonl), load_rows(csv_path))["identical"] is True
    assert main(["--bigquery", str(jsonl), "--spark", str(csv_path), "--json", str(tmp_path / "report.json")]) == 0
    assert json.loads((tmp_path / "report.json").read_text(encoding="utf-8"))["identical"] is True

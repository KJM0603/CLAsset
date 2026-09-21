import gzip
import json

from tools.measure_registry_export import measure


def test_measure_registry_export_is_explicitly_conditional(tmp_path):
    path = tmp_path / "detail.jsonl.gz"
    rows = [
        {
            "DATE": 20241202150000,
            "DocumentIdentifier": "https://example.com/one",
            "Extras": "<PAGE_TITLE>상법 개정 논의</PAGE_TITLE>",
        },
        {
            "DATE": 20241202151500,
            "DocumentIdentifier": "https://example.com/corporate-governance-reform-approved.html",
            "Extras": "",
        },
        {
            "DATE": 20241202153000,
            "DocumentIdentifier": "https://example.com/sports",
            "Extras": "<PAGE_TITLE>Local football result</PAGE_TITLE>",
        },
    ]
    with gzip.open(path, "wt", encoding="utf-8") as stream:
        for row in rows:
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")
    report = measure(path)
    assert report["input"]["population"] == "UPSTREAM_DETAIL_EXPORT_ROWS_NOT_FULL_GDELT"
    assert report["counts"] == {"rows": 3, "matchedRows": 2, "missingTitles": 1, "urlFallbackRows": 1}
    assert report["categoryRows"]["CORPORATE_GOVERNANCE"] == 2

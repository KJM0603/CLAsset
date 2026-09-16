"""A1: build a human review sheet (Markdown + CSV) from a handoff bundle.

Input: a directory holding ``issues.json`` (classet-handoff payload) and, when
available, the collector's ``drafts.json`` for evidence quotes.  Output: one
row per published issue with title, event dates, each confirmed fact, the
evidence quote (if known), source URL, publisher and publishedAt, plus empty
columns the reviewer fills in.  No network, no GMS.
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

REVIEW_COLUMNS = ("factCorrect", "dateCorrect", "sourceMatches", "quoteInSource", "severity", "reviewer", "note")


def load_quotes(drafts_path: Path | None) -> dict[tuple[int, str], list[str]]:
    """Map (issueId, fact text) -> evidence quotes from drafts.json when present."""
    quotes: dict[tuple[int, str], list[str]] = {}
    if drafts_path is None or not drafts_path.exists():
        return quotes
    drafts = json.loads(drafts_path.read_text(encoding="utf-8"))
    for issue in drafts.get("issues", []):
        for fact in issue.get("confirmedFacts", []):
            evidence = fact.get("evidence") or []
            quotes[(issue.get("issueId"), fact.get("text", ""))] = [item.get("quote", "") for item in evidence]
    return quotes


def rows_from_bundle(bundle: Path, drafts_path: Path | None) -> list[dict]:
    issues = json.loads((bundle / "issues.json").read_text(encoding="utf-8"))
    quotes = load_quotes(drafts_path)
    rows = []
    for issue in issues.get("issues", []):
        sources = {item["sourceId"]: item for item in issue.get("sources", [])}
        for fact_index, fact in enumerate(issue.get("confirmedFacts", []), start=1):
            source_ids = fact.get("sourceIds") or [item.get("sourceId") for item in fact.get("evidence", [])]
            for source_id in source_ids or [None]:
                source = sources.get(source_id, {})
                rows.append({
                    "issueId": issue.get("issueId"), "title": issue.get("title"),
                    "eventStartDate": issue.get("eventStartDate"), "eventEndDate": issue.get("eventEndDate"),
                    "eventScope": issue.get("eventScope"), "factIndex": fact_index, "fact": fact.get("text"),
                    "quotes": " | ".join(quotes.get((issue.get("issueId"), fact.get("text", "")), [])),
                    "sourceId": source_id, "publisher": source.get("publisher"), "publishedAt": source.get("publishedAt"),
                    "url": source.get("url"), **{column: "" for column in REVIEW_COLUMNS},
                })
    return rows


def write_outputs(rows: list[dict], output: Path, version: str) -> None:
    output.mkdir(parents=True, exist_ok=True)
    columns = list(rows[0].keys()) if rows else []
    with (output / "review-sheet.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)
    lines = [f"# 게시 이슈 사람 검토표 — {version}", "",
             "판정 기준: factCorrect(사실이 원문과 일치), dateCorrect(사건 날짜가 원문·발행 시각과 모순 없음), sourceMatches(출처 URL이 실제 그 기사), quoteInSource(인용문이 원문에 그대로 있음). severity: NONE / MINOR / MAJOR(숫자·날짜·주체 오류) / FABRICATED.", ""]
    current = None
    for row in rows:
        if row["issueId"] != current:
            current = row["issueId"]
            lines += [f"## {row['issueId']} · {row['title']}", f"- 기간: {row['eventStartDate']} ~ {row['eventEndDate']} · scope: {row['eventScope']}", ""]
        lines += [f"- 사실 {row['factIndex']}: {row['fact']}",
                  f"  - 인용: {row['quotes'] or '(drafts.json 없음)'}",
                  f"  - 출처: {row['publisher']} · {row['publishedAt']} · {row['url']}",
                  "  - 판정: factCorrect=[ ] dateCorrect=[ ] sourceMatches=[ ] quoteInSource=[ ] severity=[ ] note=", ""]
    (output / "review-sheet.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True, help="Directory with issues.json (and manifest.json)")
    parser.add_argument("--drafts", type=Path, help="Collector drafts.json for evidence quotes")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    rows = rows_from_bundle(args.bundle, args.drafts)
    version = json.loads((args.bundle / "issues.json").read_text(encoding="utf-8")).get("issueDataVersion", "")
    write_outputs(rows, args.output, version)
    print(json.dumps({"issues": len({row["issueId"] for row in rows}), "factRows": len(rows), "output": str(args.output)}, ensure_ascii=False))


if __name__ == "__main__":
    main()

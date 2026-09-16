"""1-4: blind A/B review sheet for the paired validation (plan §4.3).

Scope (from the manifest and run results):
  * random sample: every pair where either system is not REJECT, plus 10
    both-REJECT pairs chosen with the seed;
  * stratified published layer: every pair;
  * stratified policy/failure layers: pairs whose decisions differ.

Each pair shows system A and system B in a random order; the mapping to
old/new is written only to ``private/blind-key.json``. Two identical reviewer
sheets and one adjudication sheet are produced. When the new system has not
run yet (``--old-only``), B shows PENDING so criteria can be practised on the
old side. Article text is saved per pair under ``contents/`` for reviewers.
No GMS, no network.
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import random
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "news-pipeline"))

from classet_data import paired_validation as pv  # noqa: E402
from classet_data.storage import write_json  # noqa: E402

ERROR_KINDS = ("fact", "date", "type", "relevance")
SYSTEM_COLUMNS = ("decision", "eventType", "eventStatus", "eventStartDate", "dateBasis", "eventScope", "confidence", "facts")


def _load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _facts_text(record: dict | None) -> str:
    if not record:
        return ""
    if record.get("decision") is None:
        return "CONTRACT_INVALID: " + "; ".join(str(e) for e in record.get("errors", [])[:3])
    parts = []
    for fact in record.get("facts", []):
        quotes = " / ".join(q for q in fact.get("quotes", []) if q)
        parts.append(f"{fact['text']} ⟨{quotes}⟩")
    return " || ".join(parts)


def _system_view(record: dict | None) -> dict:
    if record is None:
        return {column: "PENDING" for column in SYSTEM_COLUMNS}
    view = {column: record.get(column) for column in SYSTEM_COLUMNS if column != "facts"}
    if record.get("decision") is None:
        view["decision"] = "CONTRACT_INVALID"
    view["facts"] = _facts_text(record)
    return view


def select_scope(manifest: dict, old_by_key: dict, new_by_key: dict, *, seed: str, both_reject_size: int = 10, old_only: bool = False) -> list[dict]:
    def decision(record):
        if record is None:
            return None
        return record.get("decision") or "CONTRACT_INVALID"

    scope: dict[str, dict] = {}
    pilot = [s for s in manifest["randomSample"] if s["tier"] == "PILOT"]
    both_reject = []
    for story in pilot:
        old_d, new_d = decision(old_by_key.get(story["storyKey"])), decision(new_by_key.get(story["storyKey"]))
        if old_only or old_d != "REJECT" or new_d != "REJECT":
            scope[story["storyKey"]] = {**story, "scopeReason": "RANDOM_NON_REJECT" if not old_only else "RANDOM_OLD_ONLY"}
        else:
            both_reject.append(story)
    random.Random(f"{seed}|both-reject").shuffle(both_reject)
    for story in both_reject[:both_reject_size]:
        scope[story["storyKey"]] = {**story, "scopeReason": "RANDOM_BOTH_REJECT_SAMPLE"}
    for story in manifest["stratified"]["published"]:
        scope.setdefault(story["storyKey"], {**story, "scopeReason": "OLD_PUBLISHED_LAYER"})
    for layer in ("policy", "failure"):
        for story in manifest["stratified"][layer]:
            old_d, new_d = decision(old_by_key.get(story["storyKey"])), decision(new_by_key.get(story["storyKey"]))
            if old_only or (new_d is not None and old_d != new_d):
                scope.setdefault(story["storyKey"], {**story, "scopeReason": f"STRATIFIED_{layer.upper()}_DIFFERS" if not old_only else f"STRATIFIED_{layer.upper()}_OLD_ONLY"})
    return list(scope.values())


def build_rows(scope: list[dict], old_by_key: dict, new_by_key: dict, *, seed: str, contents_dir: Path, server_root: Path | None, old_only: bool,
               title_translations: dict | None = None) -> tuple[list[dict], dict]:
    rows, key = [], {}
    title_translations = title_translations or {}
    rng = random.Random(f"{seed}|blind")
    for index, story in enumerate(sorted(scope, key=lambda s: s["storyKey"]), start=1):
        pair_id = f"P{index:03d}"
        old, new = old_by_key.get(story["storyKey"]), (None if old_only else new_by_key.get(story["storyKey"]))
        a_is_old = rng.random() < 0.5
        a, b = (old, new) if a_is_old else (new, old)
        key[pair_id] = {"A": "old" if a_is_old else "new", "B": "new" if a_is_old else "old", "storyKey": story["storyKey"]}
        content_file = ""
        if server_root is not None and story.get("predictionPath"):
            source = _load(server_root / story["predictionPath"])["input"]["sources"][0]
            contents_dir.mkdir(parents=True, exist_ok=True)
            content_path = contents_dir / f"{pair_id}.txt"
            title_ko = title_translations.get(story["storyKey"], "")
            header = f"{title_ko}\n" if title_ko else ""
            content_path.write_text(f"{header}{source.get('title')}\n{source.get('url')}\n{source.get('publishedAt')}\n\n{source.get('content', '')}", encoding="utf-8")
            content_file = str(content_path)
        row = {"pairId": pair_id, "scopeReason": story["scopeReason"], "title": story.get("title"),
               "title_ko": title_translations.get(story["storyKey"], ""), "url": story.get("url"),
               "eventDate": story.get("eventDate"), "language": story.get("language"), "contentFile": content_file,
               # First-pass human ground truth on the article itself: should this be a catalog issue at all?
               "articleFit": "", "fitNote": ""}
        for label, view in (("A", _system_view(a)), ("B", _system_view(b))):
            row.update({f"{label}_{column}": view[column] for column in SYSTEM_COLUMNS})
        for label in ("A", "B"):
            row.update({f"{label}_{kind}Error": "" for kind in ERROR_KINDS})
            row[f"{label}_severe"] = ""
        row.update({"reviewer": "", "note": ""})
        rows.append(row)
    return rows, key


def write_sheets(rows: list[dict], key: dict, output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    columns = list(rows[0].keys()) if rows else []
    for name in ("review-sheet-r1.csv", "review-sheet-r2.csv"):
        with (output / name).open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=columns)
            writer.writeheader()
            writer.writerows(rows)
    adjudication_columns = ["pairId", "storyKey", "scopeReason", "adjudicated", "adjudicator"]
    for system in ("old", "new"):
        adjudication_columns += [f"final_{system}_{kind}Error" for kind in ERROR_KINDS] + [f"final_{system}_severe"]
    adjudication_columns.append("note")
    with (output / "adjudication.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=adjudication_columns)
        writer.writeheader()
        for row in rows:
            writer.writerow({"pairId": row["pairId"], "storyKey": key[row["pairId"]]["storyKey"], "scopeReason": row["scopeReason"],
                             **{c: "" for c in adjudication_columns if c not in {"pairId", "storyKey", "scopeReason"}}})
    private = output / "private"
    private.mkdir(exist_ok=True)
    write_json(private / "blind-key.json", {"note": "검토가 끝나기 전에는 열지 않는다", "pairs": key})
    lines = ["# 짝비교 눈가림 검토 안내", "",
             "- A/B 중 어느 쪽이 구·신 시스템인지는 `private/blind-key.json`에만 있다. 검토 중에는 열지 않는다.",
             "- 각 쌍의 원문은 `contents/<pairId>.txt`. 판정은 원문만 근거로 한다.",
             "- 먼저 `articleFit`에 기사 자체가 카탈로그에 게시할 만한 경제 사건인지 적합/부적합/모름을 적는다(최종 결과물 기준). 이 칸은 A/B와 무관한 정답이다.",
             "- 채점: A_factError, A_dateError, A_typeError, A_relevanceError, A_severe (각 Y/N). B도 같다. 판정이 CONTRACT_INVALID/REJECT/PENDING인 쪽은 '관련 있는 기사를 버렸는가'를 relevanceError로 적는다.",
             "- 검토자 2인이 r1/r2를 독립으로 채운다. 불일치 항목은 adjudication.csv에서 합의하고, 합의 실패는 제3자가 adjudicator에 이름을 적고 판정한다. adjudicated=Y는 원래 불일치했던 쌍.",
             "- final_* 열이 report 도구의 입력이다.", "", f"쌍 수: {len(rows)}"]
    (output / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def _utf8_stdout() -> None:
    """Windows consoles default to cp949; the tools print Korean and box characters."""
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def main(argv: list[str] | None = None) -> int:
    _utf8_stdout()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", type=Path, required=True, help="Runner output (old-system.json, paired-run-result.json)")
    parser.add_argument("--manifest", type=Path, help="Defaults to <run-dir>/sample-manifest.json")
    parser.add_argument("--server-root", type=Path, help="To copy article text for reviewers")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", required=True)
    parser.add_argument("--old-only", action="store_true", help="New system not run yet; B shows PENDING")
    parser.add_argument("--title-translations", type=Path, help="JSON {storyKey: Korean title} shown as title_ko for reviewers")
    args = parser.parse_args(argv)
    title_translations = _load(args.title_translations) if args.title_translations else None
    manifest = _load(args.manifest or (args.run_dir / "sample-manifest.json"))
    old_by_key = {r["storyKey"]: r for r in _load(args.run_dir / "old-system.json")["records"]}
    run_path = args.run_dir / "paired-run-result.json"
    new_by_key = {}
    if run_path.exists() and not args.old_only:
        new_by_key = {s["storyKey"]: s.get("decision") for s in _load(run_path)["stories"] if s.get("decision")}
    manifest_path = args.manifest or (args.run_dir / "sample-manifest.json")
    population_path = next((p for p in (args.run_dir / "population.json", manifest_path.with_name("population.json")) if p.exists()), None)
    if population_path is not None:
        population = {s["storyKey"]: s for s in _load(population_path)["stories"]}
    elif args.server_root is not None:
        population = {s["storyKey"]: s for s in pv.load_population(args.server_root)["stories"]}
    else:
        population = {}
    scope = select_scope(manifest, old_by_key, new_by_key, seed=args.seed, old_only=args.old_only)
    for story in scope:
        story.setdefault("predictionPath", population.get(story["storyKey"], {}).get("predictionPath"))
    rows, key = build_rows(scope, old_by_key, new_by_key, seed=args.seed, contents_dir=args.output / "contents",
                           server_root=args.server_root, old_only=args.old_only, title_translations=title_translations)
    with (args.output / "titles-ko.md").open("w", encoding="utf-8") as handle:
        handle.write("| 쌍 | 제목(한국어) | 원제 | 범위 | 적합 |\n| --- | --- | --- | --- | --- |\n")
        for row in rows:
            original = row["title"] if row["title_ko"] and row["title_ko"] != row["title"] else ""
            handle.write(f"| {row['pairId']} | {row['title_ko'] or row['title']} | {original} | {row['scopeReason']} |  |\n")
    write_sheets(rows, key, args.output)
    print(json.dumps({"pairs": len(rows), "byScope": pv._count(scope, "scopeReason"), "output": str(args.output)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

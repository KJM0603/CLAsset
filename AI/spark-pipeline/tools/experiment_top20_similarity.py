"""Compare the Spark Top 20 with the Python reference and title-block clustering.

This is an offline experiment.  It does not change the production Spark
clusterer and does not make network or GMS calls.  The input is the current
interval report plus the same local GDELT ZIP sample used to create it.
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import datetime, timedelta
import json
from pathlib import Path
import re
from zipfile import ZipFile

from classet_spark import candidate_policy as policy


TOP_CANDIDATE_RE = re.compile(
    r"rank=(?P<rank>\d+); .*?title=(?P<title>.*?); domain=(?P<domain>.*?); "
    r"url=(?P<url>.*?); .*?candidateScore=(?P<score>\d+); "
    r"representativeScore=(?P<representative>\d+); articleCount=(?P<articles>\d+); "
    r"publisherCount=(?P<publishers>\d+); storyKey=(?P<story>[^}]+)\}"
)

STOPWORDS = {
    "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the",
    "to", "with", "after", "before", "amid", "over", "under", "says", "say", "said", "report",
    "reports", "news", "update", "this", "that", "than", "could", "may", "still", "full",
}


def spark_top20(report_path: Path) -> list[dict]:
    report = json.loads(report_path.read_text(encoding="utf-8"))
    rows = report["intervals"][0]["topCandidates"]
    result = []
    for raw in rows[:20]:
        if isinstance(raw, dict):
            result.append({
                "rank": int(raw["rank"]), "eventDate": raw.get("eventDate"),
                "title": raw["title"], "domain": raw["domain"], "url": raw["url"],
                "candidateScore": int(raw["candidateScore"]),
                "representativeScore": int(raw.get("representativeScore", raw["candidateScore"])),
                "articleCount": int(raw.get("articleCount", 1)),
                "publisherCount": int(raw.get("publisherCount", 1)), "storyKey": raw["storyKey"],
            })
            continue
        match = TOP_CANDIDATE_RE.fullmatch(str(raw))
        if not match:
            raise ValueError(f"SPARK_TOP20_PARSE_FAILED:{raw}")
        item = match.groupdict()
        result.append({
            "rank": int(item["rank"]), "title": item["title"], "domain": item["domain"],
            "url": item["url"], "candidateScore": int(item["score"]),
            "representativeScore": int(item["representative"]), "articleCount": int(item["articles"]),
            "publisherCount": int(item["publishers"]), "storyKey": item["story"],
        })
    return result


def _title_tokens(title: str) -> set[str]:
    values = set()
    for token in re.findall(r"[0-9a-z가-힣]+", title.casefold()):
        if len(token) >= 3 and token not in STOPWORDS:
            values.add(token)
    return values


def _event_date(value: str) -> str:
    observed = datetime.strptime(value[:14], "%Y%m%d%H%M%S")
    return (observed + timedelta(hours=9)).date().isoformat()


def _python_rows(input_dir: Path, archive_pattern: str) -> list[dict]:
    rows: list[dict] = []
    for archive in sorted(input_dir.glob(archive_pattern)):
        with ZipFile(archive) as bundle:
            for row_number, raw in enumerate(bundle.open(bundle.namelist()[0]), 1):
                fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
                if len(fields) < 27 or not fields[4].lower().startswith(("http://", "https://")):
                    continue
                try:
                    datetime.strptime(fields[1][:14], "%Y%m%d%H%M%S")
                except ValueError:
                    continue
                title = policy.clean_title(fields[26]) or policy.title_from_url(fields[4])
                signals = policy.classify_candidate(
                    title=title, url=fields[4], themes=policy.parse_themes(fields[7], fields[8]),
                    v2_locations=fields[10], translation_info=fields[25], domain=fields[3].casefold(),
                )
                try:
                    canonical_url = policy.canonicalize_url(fields[4])
                except ValueError:
                    continue
                rows.append({
                    "eventDate": _event_date(fields[1]), "observedAt": fields[1][:14], "title": title,
                    "domain": fields[3].casefold(), "url": fields[4], "canonicalUrl": canonical_url,
                    "sourceArchive": archive.name, "rowNumber": row_number, **signals,
                })
    winners: dict[str, dict] = {}
    for row in rows:
        key = row["canonicalUrl"]
        order = (-int(row["representativeScore"]), row["observedAt"], row["sourceArchive"], row["rowNumber"])
        old = winners.get(key)
        if old is None or order < old["_order"]:
            winners[key] = {**row, "_order": order}
    return [row for row in winners.values() if row["isCandidate"]]


def _rank_python(rows: list[dict]) -> list[dict]:
    ranked = sorted(rows, key=lambda row: (-int(row["candidateScore"]), row["observedAt"], row["canonicalUrl"]))
    output = []
    for rank, row in enumerate(ranked[:20], 1):
        output.append({key: value for key, value in {
            **row, "rank": rank, "tokens": sorted(_title_tokens(row["title"])),
        }.items() if key != "_order"})
    return output


def _baseline_duplicate_metrics(rows: list[dict]) -> dict:
    groups: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        groups[row["storyKey"]].append(row)
    duplicate_groups = [
        {"storyKey": key, "ranks": [item["rank"] for item in values], "titles": [item["title"] for item in values]}
        for key, values in groups.items() if len(values) > 1
    ]
    return {
        "top20Count": len(rows),
        "uniqueStoryKeyCount": len(groups),
        "duplicateGroupCount": len(duplicate_groups),
        "duplicateArticleRows": sum(len(values) - 1 for values in groups.values()),
        "duplicateGroups": duplicate_groups,
        "articleCountSumInTop20Clusters": sum(int(row["articleCount"]) for row in rows),
        "extraArticlesInsideTop20Clusters": sum(max(0, int(row["articleCount"]) - 1) for row in rows),
    }


def _similarity_clusters(rows: list[dict], threshold: float, min_shared_tokens: int) -> dict:
    parent = list(range(len(rows)))

    def find(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(left: int, right: int) -> None:
        left, right = find(left), find(right)
        if left != right:
            parent[right] = left

    blocks: dict[tuple[str, str], list[int]] = defaultdict(list)
    token_sets = [_title_tokens(row["title"]) for row in rows]
    for index, row in enumerate(rows):
        for token in token_sets[index]:
            blocks[(row.get("eventDate", ""), token)].append(index)

    compared: set[tuple[int, int]] = set()
    pair_details = []
    scored_pairs = []
    for indexes in blocks.values():
        for offset, left in enumerate(indexes):
            for right in indexes[offset + 1:]:
                pair = tuple(sorted((left, right)))
                if pair in compared:
                    continue
                compared.add(pair)
                intersection = token_sets[left] & token_sets[right]
                union_tokens = token_sets[left] | token_sets[right]
                score = len(intersection) / len(union_tokens) if union_tokens else 0.0
                scored_pairs.append({
                    "leftRank": rows[left]["rank"], "rightRank": rows[right]["rank"],
                    "jaccard": round(score, 6), "sharedTokenCount": len(intersection),
                    "sharedTokens": sorted(intersection),
                })
                if len(intersection) >= min_shared_tokens and score >= threshold:
                    union(left, right)
                    pair_details.append({
                        "leftRank": rows[left]["rank"], "rightRank": rows[right]["rank"],
                        "jaccard": round(score, 6), "sharedTokens": sorted(intersection),
                    })

    grouped: dict[int, list[int]] = defaultdict(list)
    for index in range(len(rows)):
        grouped[find(index)].append(index)
    clusters = []
    for indexes in grouped.values():
        members = [rows[index] for index in sorted(indexes, key=lambda item: rows[item]["rank"])]
        clusters.append({
            "clusterRank": min(row["rank"] for row in members),
            "size": len(members),
            "representative": members[0]["title"],
            "members": [{"rank": row["rank"], "title": row["title"], "url": row["url"]} for row in members],
        })
    clusters.sort(key=lambda item: (item["clusterRank"], item["representative"]))
    scored_pairs.sort(key=lambda item: (-item["jaccard"], -item["sharedTokenCount"], item["leftRank"], item["rightRank"]))
    return {"threshold": threshold, "minSharedTokens": min_shared_tokens, "blockCount": len(blocks),
            "comparedPairCount": len(compared), "acceptedPairCount": len(pair_details),
            "acceptedPairs": pair_details, "topBlockedPairs": scored_pairs[:30], "clusters": clusters,
            "clusterCount": len(clusters), "mergedRows": len(rows) - len(clusters)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--spark-report", type=Path, required=True)
    parser.add_argument("--input-dir", type=Path, required=True)
    parser.add_argument("--archive-pattern", default="*.zip")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--threshold", type=float, action="append", default=[])
    parser.add_argument("--min-shared-tokens", type=int, default=1)
    parser.add_argument("--reuse-existing", action="store_true", help="Reuse the existing JSON's Spark/Python lists")
    args = parser.parse_args()
    thresholds = args.threshold or [0.20, 0.30, 0.40, 0.50]
    existing = json.loads(args.output.read_text(encoding="utf-8")) if args.reuse_existing and args.output.exists() else None
    if existing is not None:
        spark_rows = existing["sparkBaseline"]["top20"]
        python_rows = existing["pythonReference"]["top20"]
        python_count = existing["pythonReference"]["candidateCountAfterUrlDedup"]
    else:
        spark_rows = spark_top20(args.spark_report)
        python_candidates = _python_rows(args.input_dir, args.archive_pattern)
        python_rows = _rank_python(python_candidates)
        python_count = len(python_candidates)
    result = {
        "method": "same 8 local GDELT ZIPs; Spark report Top20 parsed from current baseline; Python policy reference; title blocks are eventDate+token",
        "sparkBaseline": {"top20": spark_rows, "duplicateMetrics": _baseline_duplicate_metrics(spark_rows)},
        "pythonReference": {"top20": python_rows, "candidateCountAfterUrlDedup": python_count},
        "titleSimilarityExperiment": [_similarity_clusters(spark_rows, threshold, args.min_shared_tokens) for threshold in thresholds],
        "limitations": [
            "This is a bounded title-only experiment, not semantic truth labeling.",
            "A shared token and Jaccard threshold are necessary but not sufficient for same-event identity.",
            "The Python reference does not recreate the current run's historical burst baseline bonus.",
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "sparkTop20": len(spark_rows), "pythonTop20": len(python_rows),
        "sparkDuplicates": result["sparkBaseline"]["duplicateMetrics"],
        "similarity": [{key: value for key, value in item.items() if key not in {"acceptedPairs", "topBlockedPairs", "clusters"}}
                       for item in result["titleSimilarityExperiment"]],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()

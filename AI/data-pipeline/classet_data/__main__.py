from __future__ import annotations

import argparse
import json
from pathlib import Path

from .pipeline import run
from .server import serve
from .gms_options import add_gms_options, budget_from_args


def main():
    parser = argparse.ArgumentParser(description="Classet 실제 데이터 수집 및 로컬 출력")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "output")
    commands = parser.add_subparsers(dest="command", required=True)
    collect = commands.add_parser("run")
    collect.add_argument("--start-date", required=True)
    collect.add_argument("--end-date", required=True)
    collect.add_argument("--news-timestamp", help="생략하면 최신 GDELT 15분 아카이브")
    collect.add_argument("--spark-intake-export", type=Path, help="Spark가 만든 spark-intake-export.v2 경로; 지정하면 GDELT 직접 수집 대신 이 후보 묶음을 사용")
    collect.add_argument("--spark-per-day-cap", type=int, help="Spark 후보를 Python 추출기로 넘길 때의 일별 최대 후보 수; 기본값은 --article-limit")
    collect.add_argument("--article-limit", type=int, default=5)
    collect.add_argument("--collect-only", action="store_true", help="GMS를 호출하지 않고 뉴스 후보까지만 수집")
    collect.add_argument("--finance-manifest", type=Path, help="같은 기간의 기존 금융 수집 보고서 재사용; 금융 외부 호출 생략")
    add_gms_options(collect, require_campaign=False)
    server = commands.add_parser("serve")
    server.add_argument("--port", type=int, default=8090)
    args = parser.parse_args()
    if args.command == "serve":
        serve(args.output, args.port)
        return
    options = dict(timestamp=args.news_timestamp, article_limit=args.article_limit, extract=not args.collect_only,
                   finance_manifest=args.finance_manifest, spark_intake_export=args.spark_intake_export,
                   spark_per_day_cap=args.spark_per_day_cap, gms_completion_cap=args.completion_cap,
                   gms_per_day_cap=args.gms_per_day_cap, gms_story_cap=args.gms_story_cap,
                   gms_min_publishers=args.min_publishers, gms_min_articles=args.min_articles,
                   expected_gms_model=args.expected_gms_model, gms_cache_dir=args.gms_cache_dir,
                   gms_reasoning_effort=args.gms_reasoning_effort)
    try:
        if args.collect_only:
            result = run(args.output, args.start_date, args.end_date, **options)
        else:
            with budget_from_args(args) as budget:
                result = run(args.output, args.start_date, args.end_date, gms_budget=budget, **options)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    print(json.dumps({"runId": result["runId"], "status": result["status"],
                      "financeRecords": result["finance"].get("recordCount", 0),
                      "newsCandidates": result["news"].get("candidateCount", 0),
                      "publishedIssues": result["news"].get("publishedCount", 0), "errors": result["errors"]}, ensure_ascii=False))
    if result["errors"] or result["finance"].get("recordCount", 0) == 0 or result["news"].get("status") in {"FAILED", "EXTRACTION_UNAVAILABLE"}:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

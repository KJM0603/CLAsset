"""Command-line entry points for deterministic offline publishing and lookup."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from .clustering import cluster_articles
from .publisher import finalize_for_publication
from .query import build_issue_response


def _read_json(path: str) -> dict[str, Any]:
    with Path(path).open("r", encoding="utf-8") as file:
        value = json.load(file)
    if not isinstance(value, dict):
        raise ValueError(f"{path}: top-level object required")
    return value


def _write_json(path: str, value: dict[str, Any]) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Classet v4.1 offline economic-issue pipeline")
    commands = parser.add_subparsers(dest="command", required=True)

    publish = commands.add_parser("publish", help="validate internal drafts and create a versioned snapshot")
    publish.add_argument("--input", required=True)
    publish.add_argument("--snapshot", required=True)
    publish.add_argument("--report", required=True)

    cluster = commands.add_parser("cluster", help="merge exact URLs, wire reprints and identical titles")
    cluster.add_argument("--input", required=True)
    cluster.add_argument("--output", required=True)

    query = commands.add_parser("query", help="join a published snapshot to one ResultInterval")
    query.add_argument("--snapshot", required=True)
    query.add_argument("--interval", required=True)
    query.add_argument("--portfolio-id", type=int, required=True)
    query.add_argument("--result-id", type=int, required=True)
    query.add_argument("--issue-data-version", required=True, help="issueDataVersion stored on the Result")
    query.add_argument("--output", required=True)

    args = parser.parse_args()
    if args.command == "cluster":
        result = cluster_articles(_read_json(args.input))
        _write_json(args.output, result)
        print(json.dumps({"articles": result["inputCount"], "clusters": result["clusterCount"]}, ensure_ascii=False))
        return
    if args.command == "publish":
        _, snapshot, report = finalize_for_publication(_read_json(args.input))
        _write_json(args.snapshot, snapshot)
        _write_json(args.report, report)
        print(json.dumps({"published": report["publishedCount"], "rejected": report["rejectedCount"]}, ensure_ascii=False))
        return

    interval_wrapper = _read_json(args.interval)
    interval = interval_wrapper.get("interval", interval_wrapper)
    response = build_issue_response(
        _read_json(args.snapshot),
        portfolio_id=args.portfolio_id,
        result_id=args.result_id,
        expected_issue_data_version=args.issue_data_version,
        interval=interval,
    )
    _write_json(args.output, response)
    print(json.dumps({"issues": len(response["issues"]), "issueDataVersion": response["issueDataVersion"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()

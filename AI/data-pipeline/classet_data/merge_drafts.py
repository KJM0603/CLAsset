"""Merge monthly publication drafts into one handoff draft.

``run-month.sh`` stops at one ``gms/drafts.json`` per month, while
``classet_data.delivery export-issues`` accepts exactly one draft.  The service
activates one dataset version at a time and replaces it whole, so every new
bundle must carry the full history.  This module joins the monthly drafts into
that single draft without changing any issue: it only decides which copies to
keep and confirms the result is publishable before ``export-issues`` runs.

Rules, in order:

1. Every expected month must be present as an input.  The service reports an
   interval as ``COVERED`` whenever it lies inside ``manifest.coverage``, so a
   month missing from the merge would silently read as "no news happened".
   A month with zero published issues still counts as present.
2. The same ``issueId`` (or ``deduplication.storyKey``) may appear in several
   months because the id hashes event date, type and normalised title.  An
   identical copy is dropped and the kept representative is reported.  A copy
   with *different* content in another month is a contradiction the operator
   has to look at, so the merge fails unless ``--keep-first-on-conflict`` is
   given.  Inside one monthly draft the same id can appear twice when two Spark
   clusters carried one wire story; the monthly publisher already keeps the
   first and rejects the second, and the merge does the same and reports it.
3. A source URL that the delivery validator (and the Spring importer) would
   refuse -- credential-looking query names such as ``?key=``, or a non-http
   scheme -- drops its issue with the code reported.  Some news sites use
   ``key`` as the article id; the rule is the receiver's, not ours to relax.
4. A ``sourceId`` must map to one source document snapshot-wide; the finalizer
   rejects the whole snapshot otherwise.  The same URL fetched live in one
   month and from a web archive in another differs in ``retrieval``/``content``.
   The later issue is dropped here and reported.
5. ``finalize_for_publication`` is run once as a dry run.  Issues it would
   reject are removed and reported, because ``export-issues`` refuses a draft
   with any rejection.  The returned draft is *not* finalized: ``export-issues``
   finalizes it itself so both paths see the same document.
6. ``issueDataVersion`` and ``generatedAt`` are pinned.  Re-running the merge
   onto an existing output reuses that output's ``generatedAt``; the delivery
   contract treats a version as immutable and a fresh timestamp would turn a
   harmless retry into ``IMMUTABLE_VERSION_CONFLICT``.

The report records each input's SHA-256, every dropped issue with its reason
and the representative kept for each duplicate.  The only rewrite is removing
repeated entries from lists the payload schema declares unique (an extractor
artifact such as ``["TRADE", "TRADE"]``), and each such change is reported.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from classet_news.publisher import finalize_for_publication

from classet_data.delivery import DeliveryError, safe_url

MONTH = re.compile(r"(\d{4})-(\d{2})")


class MergeError(ValueError):
    """Raised when the inputs cannot form a publishable draft."""


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _read_draft(path: Path) -> tuple[dict[str, Any], str]:
    try:
        raw = path.read_bytes()
        document = json.loads(raw.decode("utf-8"))
    except (OSError, ValueError) as exc:
        raise MergeError(f"DRAFT_UNREADABLE: {path}") from exc
    if not isinstance(document, dict) or not isinstance(document.get("issues"), list):
        raise MergeError(f"DRAFT_INVALID: {path}")
    return document, hashlib.sha256(raw).hexdigest()


def _story_key(issue: dict[str, Any]) -> str | None:
    dedup = issue.get("deduplication")
    return dedup.get("storyKey") if isinstance(dedup, dict) else None


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def month_range(start: str, end: str) -> list[str]:
    """Inclusive ``YYYY-MM`` list from ``start`` to ``end``."""
    first, last = MONTH.fullmatch(start), MONTH.fullmatch(end)
    if not first or not last:
        raise MergeError("EXPECTED_MONTHS_INVALID")
    a = int(first[1]) * 12 + int(first[2]) - 1
    b = int(last[1]) * 12 + int(last[2]) - 1
    if a > b:
        raise MergeError("EXPECTED_MONTHS_INVALID")
    return [f"{n // 12:04d}-{n % 12 + 1:02d}" for n in range(a, b + 1)]


def _input_month(document: dict[str, Any], path: Path) -> str | None:
    """The month a monthly draft covers: ``month-YYYY-MM`` version or ``rehearsal-YYYY-MM`` path."""
    version = document.get("issueDataVersion")
    if isinstance(version, str):
        found = MONTH.search(version)
        if found and version.startswith("month-"):
            return found[0]
    found = MONTH.search(str(path))
    return found[0] if found and "rehearsal-" in str(path) else None


UNIQUE_LIST_FIELDS = ("macroVariables", "relatedAssets", "affectedIndustries", "uncertainties")


def _normalize(issue: dict[str, Any]) -> list[dict[str, Any]]:
    """Drop repeated entries from lists the payload schema declares ``uniqueItems``.

    Drafts written before ``to_draft`` deduplicated model channels can carry
    ``["TRADE", "TRADE"]``; the export would reject the whole snapshot for one
    such issue.  First occurrences are kept so order, which is part of the
    public record, does not change.  Every change is returned for the report.
    """
    changes: list[dict[str, Any]] = []

    def dedupe(container: dict[str, Any], field: str, path: str) -> None:
        values = container.get(field)
        if not isinstance(values, list):
            return
        unique = list(dict.fromkeys(values)) if all(isinstance(v, (str, int, float, bool)) or v is None for v in values) else values
        if unique != values:
            changes.append({"field": path, "before": values, "after": unique})
            container[field] = unique

    for field in UNIQUE_LIST_FIELDS:
        dedupe(issue, field, field)
    bridge = issue.get("economicBridge")
    if isinstance(bridge, dict):
        dedupe(bridge, "channels", "economicBridge.channels")
    return changes


def _unsafe_source(sources: list[Any]) -> dict[str, str] | None:
    for source in sources:
        if not isinstance(source, dict) or not isinstance(source.get("url"), str):
            continue
        try:
            safe_url(source["url"])
        except DeliveryError as exc:
            return {"sourceId": str(source.get("sourceId")), "url": source["url"], "code": str(exc)}
    return None


def _pinned_generated_at(output: Path | None, version: str) -> str | None:
    if output is None or not output.exists():
        return None
    try:
        previous = json.loads(output.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if previous.get("issueDataVersion") == version and isinstance(previous.get("generatedAt"), str):
        return previous["generatedAt"]
    return None


def merge_drafts(
    paths: list[Path],
    *,
    version: str,
    generated_at: str | None = None,
    synthetic: bool = False,
    expected_months: list[str] | None = None,
    keep_first_on_conflict: bool = False,
    pin_to: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return ``(merged_draft, report)``; the draft is ready for ``export-issues``."""
    if not paths:
        raise MergeError("NO_DRAFTS")
    report: dict[str, Any] = {
        "issueDataVersion": version,
        "inputs": [],
        "duplicateIssues": [],
        "issueConflicts": [],
        "sourceConflicts": [],
        "rejected": [],
        "normalized": [],
        "unsafeSourceUrls": [],
    }
    issues: list[dict[str, Any]] = []
    kept_by_id: dict[Any, dict[str, Any]] = {}
    kept_by_story: dict[str, dict[str, Any]] = {}
    sources_by_id: dict[str, dict[str, Any]] = {}
    months_present: set[str] = set()

    for path in paths:
        document, sha256 = _read_draft(path)
        if bool(document.get("synthetic", False)) != synthetic:
            raise MergeError(f"FIXTURE_CLASSIFICATION_MISMATCH: {path}")
        month = _input_month(document, path)
        if month:
            months_present.add(month)
        report["inputs"].append({
            "path": str(path),
            "sha256": sha256,
            "issueDataVersion": document.get("issueDataVersion"),
            "generatedAt": document.get("generatedAt"),
            "month": month,
            "issueCount": len(document["issues"]),
        })
        for issue in document["issues"]:
            if not isinstance(issue, dict):
                continue
            issue_id = issue.get("issueId")
            story_key = _story_key(issue)
            kept = kept_by_id.get(issue_id) or (kept_by_story.get(story_key) if story_key is not None else None)
            if kept is not None:
                same_input = kept["_path"] == str(path)
                entry = {"issueId": issue_id, "storyKey": story_key, "path": str(path), "title": issue.get("title"),
                         "keptFrom": kept["_path"], "keptIssueId": kept["issue"].get("issueId"), "sameInput": same_input}
                if _canonical(kept["issue"]) == _canonical(issue):
                    report["duplicateIssues"].append(entry)
                    continue
                report["issueConflicts"].append(entry)
                # Two Spark clusters of one wire story (same date, type and title under
                # different URLs) land in one monthly draft with the same id.  The monthly
                # publisher already resolves that deterministically -- first copy published,
                # second rejected as ``issueId: duplicate`` -- so the month's own snapshot is
                # reproduced here.  A conflict *between* months is a different matter.
                if same_input or keep_first_on_conflict:
                    continue
                raise MergeError(f"ISSUE_ID_CONTENT_CONFLICT: {issue_id} in {path} vs {kept['_path']}")
            sources = issue.get("sources") if isinstance(issue.get("sources"), list) else []
            # The delivery validator and the Spring importer both refuse a source URL
            # whose query names look like a credential (``?key=`` is an article id on
            # some sites).  One such issue would reject the whole bundle, so it is
            # dropped here with its reason; the export path is not relaxed.
            unsafe = _unsafe_source(sources)
            if unsafe is not None:
                report["unsafeSourceUrls"].append({"issueId": issue_id, "path": str(path), "title": issue.get("title"), **unsafe})
                continue
            conflict = next(
                (s["sourceId"] for s in sources
                 if isinstance(s, dict) and "sourceId" in s
                 and sources_by_id.get(s["sourceId"]) not in (None, s)),
                None,
            )
            if conflict is not None:
                report["sourceConflicts"].append({"issueId": issue_id, "sourceId": conflict, "path": str(path), "title": issue.get("title")})
                continue
            for source in sources:
                if isinstance(source, dict) and "sourceId" in source:
                    sources_by_id[source["sourceId"]] = source
            record = {"issue": issue, "_path": str(path)}
            kept_by_id[issue_id] = record
            if story_key is not None:
                kept_by_story[story_key] = record
            copy = deepcopy(issue)
            for change in _normalize(copy):
                report["normalized"].append({"issueId": issue_id, "path": str(path), "title": issue.get("title"), **change})
            issues.append(copy)

    if expected_months:
        missing = [m for m in expected_months if m not in months_present]
        report["expectedMonths"] = {"count": len(expected_months), "present": sorted(months_present & set(expected_months)), "missing": missing}
        if missing:
            raise MergeError("MISSING_MONTHS: " + ",".join(missing))

    pinned = generated_at or _pinned_generated_at(pin_to, version) or _utc_now()
    draft: dict[str, Any] = {"issueDataVersion": version, "generatedAt": pinned, "issues": issues}
    if synthetic:
        draft["synthetic"] = True

    # Dry run: export-issues refuses any rejection, so remove them here and say why.
    _, _, publication = finalize_for_publication(deepcopy(draft))
    rejected_ids = {entry.get("issueId") for entry in publication["rejected"]}
    if rejected_ids:
        report["rejected"] = publication["rejected"]
        draft["issues"] = [issue for issue in draft["issues"] if issue.get("issueId") not in rejected_ids]
        _, _, publication = finalize_for_publication(deepcopy(draft))
        if publication["rejectedCount"]:
            raise MergeError("REJECTIONS_REMAIN_AFTER_FILTER")

    _, snapshot, publication = finalize_for_publication(deepcopy(draft))
    published = snapshot["issues"]
    report.update({
        "generatedAt": pinned,
        "inputIssueCount": sum(entry["issueCount"] for entry in report["inputs"]),
        "mergedIssueCount": len(draft["issues"]),
        "publishedCount": len(published),
        "rankingCount": sum(1 for issue in published if issue.get("ranking")),
        "extractorVersions": sorted({
            issue.get("extractorVersion") for issue in draft["issues"] if isinstance(issue.get("extractorVersion"), str)
        }),
        "semanticDeduplication": {
            "mergedFamilyCount": publication["semanticDeduplication"]["mergedFamilyCount"],
            "nearMissCount": len(publication["semanticDeduplication"]["nearMisses"]),
        },
        "coverage": {
            "startDate": min(issue["eventStartDate"] for issue in published) if published else None,
            "endDate": max(issue["eventEndDate"] for issue in published) if published else None,
        },
    })
    return draft, report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--draft", type=Path, nargs="+", required=True, help="monthly drafts.json files, in the order that wins ties")
    parser.add_argument("--version", required=True, help="issueDataVersion of the merged draft")
    parser.add_argument("--output", type=Path, required=True, help="where to write the merged draft")
    parser.add_argument("--report", type=Path, help="where to write the merge report (default: <output>.report.json)")
    parser.add_argument("--expect-months", nargs=2, metavar=("START", "END"), help="YYYY-MM range; every month must appear among the inputs")
    parser.add_argument("--generated-at", help="pin generatedAt (default: reuse the existing output's value, else now)")
    parser.add_argument("--keep-first-on-conflict", action="store_true", help="keep the first copy when the same issueId has different content instead of failing")
    parser.add_argument("--synthetic", action="store_true", help="inputs are test fixtures")
    args = parser.parse_args(argv)
    try:
        expected = month_range(*args.expect_months) if args.expect_months else None
        draft, report = merge_drafts(
            args.draft, version=args.version, generated_at=args.generated_at, synthetic=args.synthetic,
            expected_months=expected, keep_first_on_conflict=args.keep_first_on_conflict, pin_to=args.output,
        )
    except MergeError as exc:
        print(json.dumps({"status": "REJECTED", "code": str(exc)}, ensure_ascii=False))
        return 2
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(draft, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    report_path = args.report or args.output.with_suffix(".report.json")
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    summary = {key: report[key] for key in (
        "issueDataVersion", "generatedAt", "inputIssueCount", "mergedIssueCount", "publishedCount", "rankingCount",
        "extractorVersions", "coverage", "semanticDeduplication",
    )}
    summary.update({
        "expectedMonths": report.get("expectedMonths", {}).get("count"),
        "duplicateIssues": len(report["duplicateIssues"]),
        "issueConflicts": len(report["issueConflicts"]),
        "sourceConflicts": len(report["sourceConflicts"]),
        "rejected": len(report["rejected"]),
        "normalized": len(report["normalized"]),
        "unsafeSourceUrls": len(report["unsafeSourceUrls"]),
        "output": str(args.output),
        "report": str(report_path),
    })
    print(json.dumps({"status": "MERGED", **summary}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

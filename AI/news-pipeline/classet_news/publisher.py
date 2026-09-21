"""Create immutable, frontend-safe issue snapshots from internal drafts."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from .contract import parse_utc, require_list, require_object, require_string
from .issue_family import finalize_drafts, preflight_source_ids
from .validation import validate_issue


def _public_issue(issue: dict[str, Any]) -> dict[str, Any]:
    sources = [
        {
            "sourceId": source["sourceId"],
            "publisher": source["publisher"],
            "title": source["title"],
            "url": source["url"],
            "publishedAt": source["publishedAt"],
            "sourceType": source["sourceType"],
            # Carried into the public issue on purpose.  A body recovered from
            # an archive is not the same evidence as one fetched from the
            # publisher, and a reader who cannot see the difference cannot
            # judge it.  Absent for an ordinary live fetch.
            **({"retrieval": source["retrieval"]} if source.get("retrieval") else {}),
        }
        for source in issue["sources"]
    ]
    confirmed_facts = [
        {
            "text": fact["text"],
            "sourceIds": list(dict.fromkeys(item["sourceId"] for item in fact["evidence"])),
        }
        for fact in issue["confirmedFacts"]
    ]
    features = (issue.get("selection") or {}).get("features") or {}
    ranking = {
        key: features[key]
        for key in ("publisherCount", "articleCount", "burstEvidence")
        if features.get(key) is not None
    }
    return {
        "issueId": issue["issueId"],
        "title": issue["title"],
        # Needed by the interval query to tell an event apart from a report of
        # the market's own move.  Omitted when the draft predates the field, in
        # which case the issue is simply never filtered on it.
        **({"eventType": issue["eventType"]} if issue.get("eventType") else {}),
        "eventStartDate": issue["eventStartDate"],
        "eventEndDate": issue["eventEndDate"],
        # How large the event was, as measured upstream: independent publishers
        # covering it, articles written, and whether coverage actually spiked.
        # The reader-facing order depends on this, so it travels with the issue
        # rather than being recomputed from anything the screen has on hand.
        # Absent for issues produced before this field existed.
        **({"ranking": ranking} if ranking else {}),
        "confirmedFacts": confirmed_facts,
        "sources": sources,
        "macroVariables": issue["macroVariables"],
        "affectedIndustries": issue["affectedIndustries"],
        "relatedAssets": issue["relatedAssets"],
        "possibleImpactPaths": issue["possibleImpactPaths"],
        "uncertainties": issue["uncertainties"],
        "verification": {
            "method": "AUTOMATED_EVIDENCE_CHECK",
            "status": "PUBLISHED",
        },
    }


def publish_snapshot(draft: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Validate all drafts and return (published snapshot, rejection report)."""
    draft = require_object(draft, "draft")
    version = require_string(draft.get("issueDataVersion"), "issueDataVersion")
    generated_at_text = require_string(draft.get("generatedAt"), "generatedAt")
    generated_at = parse_utc(generated_at_text, "generatedAt")
    issues = require_list(draft.get("issues"), "issues")

    published: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    seen_issue_ids: set[int] = set()
    seen_story_keys: set[str] = set()
    for index, raw_issue in enumerate(issues):
        issue = require_object(raw_issue, f"issues[{index}]")
        errors = validate_issue(issue, generated_at)
        issue_id = issue.get("issueId")
        story_key = issue.get("deduplication", {}).get("storyKey") if isinstance(issue.get("deduplication"), dict) else None
        if issue_id in seen_issue_ids:
            errors.append(f"issueId: duplicate {issue_id}")
        if story_key in seen_story_keys:
            errors.append(f"deduplication.storyKey: duplicate {story_key}")
        if errors:
            rejected.append({"issueId": issue_id, "issueKey": issue.get("issueKey"), "errors": errors})
            continue
        seen_issue_ids.add(issue_id)
        seen_story_keys.add(story_key)
        published.append(_public_issue(issue))

    published.sort(key=lambda item: (item["eventStartDate"], item["issueId"]))
    snapshot = {
        "issueDataVersion": version,
        "generatedAt": generated_at_text,
        "issues": published,
    }
    report = {
        "issueDataVersion": version,
        "generatedAt": generated_at_text,
        "inputCount": len(issues),
        "publishedCount": len(published),
        "rejectedCount": len(rejected),
        "rejected": rejected,
    }
    return snapshot, report


def _family_merge_candidate(issue: dict[str, Any]) -> bool:
    """Avoid making the additive finalizer stricter than the legacy publisher.

    Some downstream-only fields (notably ``eventType`` and ``eventScope``)
    are not checked by ``validate_issue``.  Such drafts must keep their
    current publisher/handoff behaviour instead of crashing family analysis.
    """
    bridge = issue.get("economicBridge")
    return (
        isinstance(issue.get("eventType"), str)
        and isinstance(issue.get("eventScope"), str)
        and isinstance(bridge, dict)
        and isinstance(bridge.get("channels"), list)
        and bool(bridge["channels"])
        and isinstance(bridge["channels"][0], str)
    )


def _final_document_sort_key(issue: dict[str, Any]) -> tuple[str, str, str, str, str, int]:
    """Sort valid and invalid drafts without assuming invalid field types."""
    def text(value: Any) -> str:
        return value if isinstance(value, str) else ""

    issue_id = issue.get("issueId")
    return (
        text(issue.get("eventStartDate")), text(issue.get("eventEndDate")), text(issue.get("eventScope")),
        text(issue.get("eventType")), text(issue.get("issueKey")), issue_id if isinstance(issue_id, int) and not isinstance(issue_id, bool) else -1,
    )


def finalize_for_publication(draft_document: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Apply issue-family consolidation, then use the established publisher.

    The legacy :func:`publish_snapshot` remains intentionally unchanged for
    callers that need validation only.  Production entry points use this
    function so the public snapshot and handoff draft come from the same
    finalized document.
    """
    draft = require_object(draft_document, "draft")
    generated_at_text = require_string(draft.get("generatedAt"), "generatedAt")
    generated_at = parse_utc(generated_at_text, "generatedAt")
    issues = require_list(draft.get("issues"), "issues")

    valid_issues: list[dict[str, Any]] = []
    untouched_issues: list[dict[str, Any]] = []
    for index, raw_issue in enumerate(issues):
        issue = require_object(raw_issue, f"issues[{index}]")
        if validate_issue(issue, generated_at) or not _family_merge_candidate(issue):
            untouched_issues.append(deepcopy(issue))
        else:
            valid_issues.append(deepcopy(issue))

    # This is deliberately before merge selection.  A collision is a global
    # snapshot contract failure, not a condition that family splitting fixes.
    preflight_source_ids(valid_issues)
    finalized_valid, semantic_report = finalize_drafts(valid_issues, generated_at)
    finalized_document = {
        **deepcopy(draft),
        "issues": sorted(finalized_valid + untouched_issues, key=_final_document_sort_key),
    }
    snapshot, publisher_report = publish_snapshot(finalized_document)
    publication_report = {
        **publisher_report,
        "semanticDeduplication": {
            **semantic_report,
            "inputValidCount": len(valid_issues),
            "inputInvalidCount": len(untouched_issues),
        },
    }
    return finalized_document, snapshot, publication_report

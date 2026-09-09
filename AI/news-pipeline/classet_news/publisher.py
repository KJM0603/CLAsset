"""Create immutable, frontend-safe issue snapshots from internal drafts."""

from __future__ import annotations

from typing import Any

from .contract import parse_utc, require_list, require_object, require_string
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
    return {
        "issueId": issue["issueId"],
        "title": issue["title"],
        "eventStartDate": issue["eventStartDate"],
        "eventEndDate": issue["eventEndDate"],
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

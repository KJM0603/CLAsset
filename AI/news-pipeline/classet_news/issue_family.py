"""Conservative, deterministic merging of separately extracted issue drafts.

The module is deliberately pure: it makes no network calls and does not write
files.  It is run only after each draft has passed the evidence validator.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime
import re
import unicodedata
from typing import Any

from .issue_family_anchors import ANCHOR_POLICY_VERSION, anchor_mentions, anchors_in_texts
from .validation import validate_issue


POLICY_VERSION = "issue-family-v1.4"
DEFAULT_MIN_TITLE_JACCARD = 0.50
MAX_REPORTED_NEAR_MISSES = 100

SOURCE_RANK = {"OFFICIAL": 3, "PRESS": 2, "RESEARCH": 1}
EN_STOPWORDS = {
    "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with",
    "after", "before", "amid", "over", "under", "says", "say", "said", "report", "reports", "news", "update",
}
KO_STOPWORDS = {"뉴스", "속보", "관련", "발표", "전망", "대해", "통해", "위한", "따라", "오늘", "이번"}
ENDING_PUNCTUATION = ".,!?;:。！？…"


class SourceIdConflictError(ValueError):
    """A source ID maps to more than one object in one valid draft document."""

    def __init__(self, source_id: str):
        super().__init__(f"SOURCE_ID_CONFLICT: {source_id}")
        self.source_id = source_id


def _policy(policy: dict[str, Any] | None) -> dict[str, Any]:
    configured = {
        "policyVersion": POLICY_VERSION,
        "anchorPolicyVersion": ANCHOR_POLICY_VERSION,
        "minTitleJaccard": DEFAULT_MIN_TITLE_JACCARD,
        "enabled": True,
    }
    if policy:
        configured.update(policy)
    threshold = configured["minTitleJaccard"]
    if isinstance(threshold, bool) or not isinstance(threshold, (int, float)) or not 0 <= threshold <= 1:
        raise ValueError("INVALID_MIN_TITLE_JACCARD")
    if not isinstance(configured["enabled"], bool):
        raise ValueError("INVALID_ISSUE_FAMILY_ENABLED")
    return configured


def _issue_sort_key(issue: dict[str, Any]) -> tuple[Any, ...]:
    bridge = issue.get("economicBridge", {})
    channels = bridge.get("channels", []) if isinstance(bridge, dict) else []
    primary_channel = channels[0] if channels else ""
    return (
        issue.get("eventStartDate", ""), issue.get("eventEndDate", ""), issue.get("eventScope", ""),
        issue.get("eventType", ""), primary_channel, issue.get("issueKey", ""), issue.get("issueId", 0),
    )


def _primary_channel(issue: dict[str, Any]) -> str:
    channels = issue["economicBridge"]["channels"]
    return channels[0]


def _english_tokens(title: str) -> set[str]:
    tokens = set()
    for value in re.findall(r"[a-z]+", title.casefold()):
        if len(value) > 4 and value.endswith("ies"):
            value = value[:-3] + "y"
        elif len(value) > 3 and value.endswith("s") and not value.endswith("ss"):
            value = value[:-1]
        if value not in EN_STOPWORDS:
            tokens.add(value)
    return tokens


def _korean_tokens(title: str) -> set[str]:
    tokens = set()
    for value in re.findall(r"[가-힣]+", title):
        for suffix in ("으로", "에서", "에게", "부터", "까지", "은", "는", "이", "가", "을", "를", "와", "과", "의", "에", "도", "만"):
            if len(value) > len(suffix) + 1 and value.endswith(suffix):
                value = value[:-len(suffix)]
                break
        if value not in KO_STOPWORDS:
            tokens.add(value)
    return tokens


def _title_tokens(issue: dict[str, Any]) -> dict[str, set[str]]:
    by_language = {"en": set(), "ko": set()}
    for source in issue["sources"]:
        title = source["title"]
        if re.search(r"[a-zA-Z]", title):
            by_language["en"].update(_english_tokens(title))
        if re.search(r"[가-힣]", title):
            by_language["ko"].update(_korean_tokens(title))
    return {language: tokens for language, tokens in by_language.items() if tokens}


def _issue_texts(issue: dict[str, Any]) -> list[str]:
    return [source["title"] for source in issue["sources"]] + [fact["text"] for fact in issue["confirmedFacts"]]


def _actions_by_anchor(issue: dict[str, Any]) -> dict[str, set[str]]:
    """Find only the intentionally small v1 policy-action vocabulary."""
    patterns = {
        "RAISE": re.compile(r"(?:\b(?:raise|raises|raised|raising|hike|hikes|hiked|hiking)\b|인상)", re.I),
        "LOWER": re.compile(r"(?:\b(?:cut|cuts|cutting|lower|lowers|lowered|lowering)\b|인하)", re.I),
        "HOLD": re.compile(r"(?:\b(?:hold|holds|held|holding|unchanged)\b|동결)", re.I),
    }
    result: dict[str, set[str]] = {}
    for text in _issue_texts(issue):
        mentions = anchor_mentions(text)
        if not mentions:
            continue
        actions = {name for name, pattern in patterns.items() if pattern.search(text)}
        for anchor in mentions:
            result.setdefault(anchor, set()).update(actions)
    return result


def _structure(issue_a: dict[str, Any], issue_b: dict[str, Any]) -> tuple[bool, list[str], list[str]]:
    """Return (passes, failures, controlled-small-difference failures)."""
    failures: list[str] = []
    small: list[str] = []
    if issue_a["eventType"] != issue_b["eventType"]:
        failures.append("EVENT_TYPE_DIFFERENT")
        small.append("EVENT_TYPE_DIFFERENT")
    if _primary_channel(issue_a) != _primary_channel(issue_b):
        failures.append("PRIMARY_CHANNEL_DIFFERENT")
        small.append("PRIMARY_CHANNEL_DIFFERENT")

    scope_a, scope_b = issue_a["eventScope"], issue_b["eventScope"]
    if scope_a == scope_b == "DAILY":
        if (issue_a["eventStartDate"], issue_a["eventEndDate"]) != (issue_b["eventStartDate"], issue_b["eventEndDate"]):
            failures.append("DAILY_DATE_MISMATCH")
            start_difference = abs((datetime.fromisoformat(issue_a["eventStartDate"]) - datetime.fromisoformat(issue_b["eventStartDate"])).days)
            end_difference = abs((datetime.fromisoformat(issue_a["eventEndDate"]) - datetime.fromisoformat(issue_b["eventEndDate"])).days)
            if start_difference == end_difference == 1:
                small.append("DAILY_DATE_PLUS_MINUS_ONE")
    elif scope_a in {"MULTI_DAY", "STRUCTURAL"} and scope_b in {"MULTI_DAY", "STRUCTURAL"}:
        if issue_a["eventStartDate"] > issue_b["eventEndDate"] or issue_b["eventStartDate"] > issue_a["eventEndDate"]:
            failures.append("EVENT_PERIOD_NO_OVERLAP")
    else:
        failures.append("EVENT_SCOPE_INCOMPATIBLE")
        small.append("EVENT_SCOPE_INCOMPATIBLE")
    return not failures, failures, small


def _text_signals(issue_a: dict[str, Any], issue_b: dict[str, Any], threshold: float) -> dict[str, Any]:
    tokens_a, tokens_b = _title_tokens(issue_a), _title_tokens(issue_b)
    common_languages = sorted(set(tokens_a) & set(tokens_b))
    scores: list[tuple[float, str, int]] = []
    for language in common_languages:
        intersection = tokens_a[language] & tokens_b[language]
        union = tokens_a[language] | tokens_b[language]
        scores.append((len(intersection) / len(union), language, len(intersection)))
    score, language, shared_count = max(scores, default=(0.0, None, 0), key=lambda value: (value[0], value[1] or ""))

    anchors_a = anchors_in_texts(_issue_texts(issue_a))
    anchors_b = anchors_in_texts(_issue_texts(issue_b))
    shared_anchors = sorted(anchors_a & anchors_b)
    failures: list[str] = []
    if not common_languages:
        failures.append("NO_COMMON_TITLE_LANGUAGE")
    if shared_count < 2:
        failures.append("TITLE_TOKEN_OVERLAP_BELOW_MINIMUM")
    if score < threshold:
        failures.append("JACCARD_BELOW_THRESHOLD")
    if not shared_anchors:
        failures.append("ANCHOR_INSUFFICIENT")

    conflicts = []
    actions_a, actions_b = _actions_by_anchor(issue_a), _actions_by_anchor(issue_b)
    for anchor in shared_anchors:
        if actions_a.get(anchor) and actions_b.get(anchor) and actions_a[anchor] != actions_b[anchor]:
            conflicts.append(anchor)
    if conflicts:
        failures.append("CONFLICT_SUSPECT")

    return {
        "passed": not failures,
        "failed": failures,
        "matchingLanguage": language,
        "titleJaccard": round(score, 12),
        "sharedTitleTokenCount": shared_count,
        "anchorIds": shared_anchors,
        "conflictAnchorIds": conflicts,
    }


def pair_decision(issue_a: dict[str, Any], issue_b: dict[str, Any], *, min_title_jaccard: float = DEFAULT_MIN_TITLE_JACCARD) -> dict[str, Any]:
    """Explain whether two individually valid drafts may be in one family."""
    structural_passed, structural_failures, small_failures = _structure(issue_a, issue_b)
    text = _text_signals(issue_a, issue_b, min_title_jaccard)
    allowed = structural_passed and text["passed"]
    return {
        **text,
        "structuralPassed": structural_passed,
        "structuralFailures": structural_failures,
        "smallStructuralFailures": small_failures,
        "allowed": allowed,
    }


def preflight_source_ids(issues: list[dict[str, Any]]) -> None:
    """Enforce the snapshot-wide source-ID identity contract before merging."""
    by_id: dict[str, dict[str, Any]] = {}
    for issue in issues:
        for source in issue["sources"]:
            source_id = source["sourceId"]
            existing = by_id.get(source_id)
            if existing is not None and existing != source:
                raise SourceIdConflictError(source_id)
            by_id[source_id] = source


def _evidence_bound_source_rank(issue: dict[str, Any]) -> int:
    source_types = {source["sourceId"]: source["sourceType"] for source in issue["sources"]}
    return max((SOURCE_RANK[source_types[evidence["sourceId"]]] for fact in issue["confirmedFacts"] for evidence in fact["evidence"]), default=0)


def _representative_index(member_indexes: list[int], issues: list[dict[str, Any]]) -> int:
    return min(
        member_indexes,
        key=lambda index: (
            -_evidence_bound_source_rank(issues[index]), -issues[index]["selection"]["score"], _issue_sort_key(issues[index]),
        ),
    )


def _normalized_fact_text(value: str) -> str:
    return " ".join(unicodedata.normalize("NFC", value).split()).rstrip(ENDING_PUNCTUATION)


def _merge_family(member_indexes: list[int], issues: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any]]:
    representative_index = _representative_index(member_indexes, issues)
    representative = issues[representative_index]
    merged = deepcopy(representative)
    ordered_indexes = [representative_index] + sorted(
        (index for index in member_indexes if index != representative_index), key=lambda index: _issue_sort_key(issues[index]),
    )

    base_facts: dict[str, dict[str, Any]] = {}
    for fact in merged["confirmedFacts"]:
        base_facts.setdefault(_normalized_fact_text(fact["text"]), fact)

    dropped_fact_count = 0
    for index in ordered_indexes[1:]:
        for fact in issues[index]["confirmedFacts"]:
            base_fact = base_facts.get(_normalized_fact_text(fact["text"]))
            if base_fact is None:
                dropped_fact_count += 1
                continue
            existing_source_ids = {evidence["sourceId"] for evidence in base_fact["evidence"]}
            for evidence in fact["evidence"]:
                if evidence["sourceId"] not in existing_source_ids:
                    base_fact["evidence"].append(deepcopy(evidence))
                    existing_source_ids.add(evidence["sourceId"])

    source_catalog: dict[str, dict[str, Any]] = {}
    source_order: list[str] = []
    for index in ordered_indexes:
        for source in issues[index]["sources"]:
            if source["sourceId"] not in source_catalog:
                source_catalog[source["sourceId"]] = deepcopy(source)
                source_order.append(source["sourceId"])
    evidence_source_ids = {
        evidence["sourceId"] for fact in merged["confirmedFacts"] for evidence in fact["evidence"]
    }
    retained_source_ids = [source_id for source_id in source_order if source_id in evidence_source_ids]
    merged["sources"] = [source_catalog[source_id] for source_id in retained_source_ids]
    dropped_source_ids = [source_id for source_id in source_order if source_id not in evidence_source_ids]

    score_index = min(member_indexes, key=lambda index: (-issues[index]["selection"]["score"], _issue_sort_key(issues[index])))
    merged["selection"]["score"] = issues[score_index]["selection"]["score"]

    url_to_ids: dict[str, list[str]] = {}
    for source_id in retained_source_ids:
        url_to_ids.setdefault(source_catalog[source_id]["url"], []).append(source_id)
    signals = ["SAME_EVENT_TYPE", "DATE_COMPATIBLE", "PRIMARY_CHANNEL_MATCH"]
    if any(len(source_ids) > 1 for source_ids in url_to_ids.values()):
        signals.append("SOURCE_URL_ALIAS")

    return merged, {
        "decision": "MERGED",
        "representativeIssueId": representative["issueId"],
        "memberIssueIds": [issues[index]["issueId"] for index in sorted(member_indexes, key=lambda item: _issue_sort_key(issues[item]))],
        "selectionScore": merged["selection"]["score"],
        "selectionScoreFromIssueId": issues[score_index]["issueId"],
        "signals": signals,
        "retainedSourceIds": retained_source_ids,
        "droppedFactCount": dropped_fact_count,
        "droppedSourceIds": dropped_source_ids,
    }


def _review_issue(issue: dict[str, Any]) -> dict[str, Any]:
    """Reviewer context for a local diagnostic report, excluding raw bodies."""
    return {
        "issueId": issue["issueId"],
        "title": issue["title"],
        "eventType": issue["eventType"],
        "eventStartDate": issue["eventStartDate"],
        "eventEndDate": issue["eventEndDate"],
        "eventScope": issue["eventScope"],
        "primaryChannel": _primary_channel(issue),
        "confirmedFacts": [fact["text"] for fact in issue["confirmedFacts"]],
        "sources": [{
            key: source[key] for key in ("sourceId", "publisher", "title", "url", "publishedAt", "sourceType")
        } for source in issue["sources"]],
    }


def _pair_report(issue_a: dict[str, Any], issue_b: dict[str, Any], decision: dict[str, Any], failed: list[str]) -> dict[str, Any]:
    return {
        "issueIds": [issue_a["issueId"], issue_b["issueId"]],
        "failed": failed,
        "matchingLanguage": decision["matchingLanguage"],
        "titleJaccard": decision["titleJaccard"],
        "anchorIds": decision["anchorIds"],
        "reviewIssues": [_review_issue(issue_a), _review_issue(issue_b)],
    }


def finalize_drafts(
    issues: list[dict[str, Any]], generated_at: datetime, *, policy: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Merge individually valid issues and return (finalized_issues, report).

    Invalid input belongs to the caller: it remains untouched so the existing
    publisher can retain its established rejection report.
    """
    configured = _policy(policy)
    preflight_source_ids(issues)
    ordered = sorted(issues, key=_issue_sort_key)
    pair_results: dict[tuple[int, int], dict[str, Any]] = {}
    near_misses: list[dict[str, Any]] = []
    structural_near_misses: list[dict[str, Any]] = []
    structural_failure_counts: dict[str, int] = {}
    for left in range(len(ordered)):
        for right in range(left + 1, len(ordered)):
            decision = pair_decision(ordered[left], ordered[right], min_title_jaccard=configured["minTitleJaccard"])
            pair_results[(left, right)] = decision
            for reason in decision["structuralFailures"]:
                structural_failure_counts[reason] = structural_failure_counts.get(reason, 0) + 1
            if decision["structuralPassed"] and not decision["passed"]:
                near_misses.append(_pair_report(ordered[left], ordered[right], decision, decision["failed"]))
            elif decision["passed"] and len(decision["structuralFailures"]) == 1 and decision["smallStructuralFailures"]:
                structural_near_misses.append(
                    _pair_report(ordered[left], ordered[right], decision, decision["smallStructuralFailures"])
                )

    families: list[list[int]] = []
    multi_family_indexes: set[int] = set()
    for index in range(len(ordered)):
        eligible = []
        for family_index, members in enumerate(families):
            if all(pair_results[(member, index) if member < index else (index, member)]["allowed"] for member in members):
                eligible.append(family_index)
        if eligible and configured["enabled"]:
            families[eligible[0]].append(index)
            if len(eligible) > 1:
                multi_family_indexes.add(eligible[0])
        else:
            families.append([index])

    finalized: list[dict[str, Any]] = []
    family_reports: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    merged_count = 0
    for family_index, members in enumerate(families):
        if len(members) == 1:
            issue = deepcopy(ordered[members[0]])
            finalized.append(issue)
            family_reports.append({
                "decision": "SINGLETON", "representativeIssueId": issue["issueId"], "memberIssueIds": [issue["issueId"]],
            })
            continue
        merged, family_report = _merge_family(members, ordered)
        pair_decisions = [
            pair_results[(left, right)] for left in members for right in members if left < right
        ]
        family_report["matchingLanguage"] = min(
            pair_decisions, key=lambda item: (item["titleJaccard"], item["matchingLanguage"] or "")
        )["matchingLanguage"]
        family_report["titleJaccard"] = min(item["titleJaccard"] for item in pair_decisions)
        family_report["anchorIds"] = sorted(set.intersection(*(set(item["anchorIds"]) for item in pair_decisions)))
        family_report["reviewIssues"] = [_review_issue(ordered[index]) for index in sorted(members, key=lambda item: _issue_sort_key(ordered[item]))]
        if family_index in multi_family_indexes:
            family_report["signals"].append("MULTI_FAMILY_CANDIDATE")
        errors = validate_issue(merged, generated_at)
        if errors:
            finalized.extend(deepcopy(ordered[index]) for index in members)
            family_report["decision"] = "MERGE_OUTPUT_INVALID"
            family_report["errors"] = errors
            rejected.append({"issueIds": family_report["memberIssueIds"], "reason": "MERGE_OUTPUT_INVALID"})
        else:
            finalized.append(merged)
            merged_count += 1
        family_reports.append(family_report)

    near_misses.sort(key=lambda item: tuple(item["issueIds"]))
    structural_near_misses.sort(key=lambda item: tuple(item["issueIds"]))
    report = {
        "policyVersion": configured["policyVersion"],
        "anchorPolicyVersion": configured["anchorPolicyVersion"],
        "minTitleJaccard": configured["minTitleJaccard"],
        "enabled": configured["enabled"],
        "inputCount": len(issues),
        "familyCount": len(families),
        "mergedFamilyCount": merged_count,
        "families": family_reports,
        "nearMisses": near_misses[:MAX_REPORTED_NEAR_MISSES],
        "structuralNearMisses": structural_near_misses[:MAX_REPORTED_NEAR_MISSES],
        "structuralFailureCounts": dict(sorted(structural_failure_counts.items())),
        "rejected": rejected,
    }
    return sorted(finalized, key=_issue_sort_key), report

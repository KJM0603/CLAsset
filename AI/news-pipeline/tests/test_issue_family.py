from __future__ import annotations

import copy
from datetime import datetime, timezone
import unittest

from classet_news.issue_family import SourceIdConflictError, finalize_drafts
from classet_news.publisher import finalize_for_publication


GENERATED_AT = datetime(2026, 9, 11, tzinfo=timezone.utc)


def issue(
    issue_id: int,
    source_id: str,
    source_title: str,
    *,
    score: float = 0.9,
    event_date: str = "2025-09-01",
    channel: str = "INTEREST_RATE",
    event_type: str = "MONETARY_POLICY",
    fact: str = "한국은행이 기준금리를 동결했습니다.",
    content: str = "Bank of Korea holds its policy interest rate unchanged.",
) -> dict:
    return {
        "issueId": issue_id,
        "issueKey": f"issue-{issue_id}",
        "title": "한국은행 기준금리 결정",
        "eventType": event_type,
        "eventStartDate": event_date,
        "eventEndDate": event_date,
        "eventScope": "DAILY",
        "extractorVersion": "fixture-v1",
        "semanticReviewPassed": True,
        "economicBridge": {"status": "PASS", "channels": [channel]},
        "selection": {"score": score, "minimumScore": 0.8},
        "sources": [{
            "sourceId": source_id,
            "sourceType": "PRESS",
            "publisher": f"publisher-{issue_id}",
            "title": source_title,
            "url": f"https://example.org/news/{issue_id}",
            "publishedAt": "2025-09-01T01:00:00Z",
            "language": "en",
            "content": content,
        }],
        "confirmedFacts": [{"text": fact, "evidence": [{"sourceId": source_id, "quote": content}]}],
        "macroVariables": [channel],
        "affectedIndustries": [],
        "relatedAssets": ["BOND"],
        "possibleImpactPaths": [{"text": "채권 시장에 영향을 줄 수 있습니다.", "relatedAssets": ["BOND"]}],
        "uncertainties": ["다른 요인이 작용할 수 있습니다."],
        "deduplication": {"storyKey": f"story-{issue_id}", "sourceVariants": []},
    }


class IssueFamilyTests(unittest.TestCase):
    def test_same_event_merges_and_keeps_only_evidence_bound_sources(self):
        first = issue(1001, "SRC-A", "Bank of Korea holds interest rate steady", score=0.89)
        second = issue(1002, "SRC-B", "Bank of Korea holds policy interest rate", score=0.93)
        unreferenced = {
            "sourceId": "SRC-UNUSED", "sourceType": "PRESS", "publisher": "unused",
            "title": "Unrelated source", "url": "https://example.org/unused", "publishedAt": "2025-09-01T01:00:00Z",
            "language": "en", "content": "This source is not cited by a fact.",
        }
        first["sources"].append(unreferenced)

        finalized, report = finalize_drafts([first, second], GENERATED_AT)

        self.assertEqual(1, len(finalized))
        merged = finalized[0]
        self.assertEqual(1002, merged["issueId"])
        self.assertEqual(0.93, merged["selection"]["score"])
        self.assertEqual(["SRC-B", "SRC-A"], [source["sourceId"] for source in merged["sources"]])
        self.assertEqual(["SRC-B", "SRC-A"], [evidence["sourceId"] for evidence in merged["confirmedFacts"][0]["evidence"]])
        self.assertEqual(["SRC-UNUSED"], report["families"][0]["droppedSourceIds"])
        self.assertEqual(1, report["mergedFamilyCount"])
        review_source = report["families"][0]["reviewIssues"][0]["sources"][0]
        self.assertNotIn("content", review_source)
        self.assertNotIn("quote", review_source)

    def test_cross_language_titles_are_not_merged_even_with_a_shared_fact_anchor(self):
        korean = issue(1001, "SRC-A", "한국은행 기준금리 동결")
        english = issue(1002, "SRC-B", "Bank of Korea holds interest rate steady")

        finalized, report = finalize_drafts([korean, english], GENERATED_AT)

        self.assertEqual(2, len(finalized))
        self.assertEqual("NO_COMMON_TITLE_LANGUAGE", report["nearMisses"][0]["failed"][0])

    def test_opposite_policy_actions_are_a_conflict_veto(self):
        held = issue(1001, "SRC-A", "Bank of Korea holds interest rate steady")
        raised = issue(
            1002, "SRC-B", "Bank of Korea raises policy interest rate",
            fact="한국은행이 기준금리를 인상했습니다.",
            content="Bank of Korea raises its policy interest rate.",
        )

        finalized, report = finalize_drafts([held, raised], GENERATED_AT)

        self.assertEqual(2, len(finalized))
        self.assertIn("CONFLICT_SUSPECT", report["nearMisses"][0]["failed"])

    def test_small_structural_difference_is_observed_not_merged(self):
        first = issue(1001, "SRC-A", "Bank of Korea holds interest rate steady")
        second = issue(1002, "SRC-B", "Bank of Korea holds policy interest rate", event_date="2025-09-02")

        finalized, report = finalize_drafts([first, second], GENERATED_AT)

        self.assertEqual(2, len(finalized))
        self.assertEqual("DAILY_DATE_PLUS_MINUS_ONE", report["structuralNearMisses"][0]["failed"][0])

    def test_complete_linkage_does_not_bridge_two_families_through_one_draft(self):
        first = issue(1001, "SRC-A", "Bank of Korea holds rate alpha beta gamma")
        second = issue(1002, "SRC-B", "Bank of Korea holds rate alpha delta epsilon")
        third = issue(1003, "SRC-C", "Bank of Korea holds rate delta theta iota")

        finalized, report = finalize_drafts([first, second, third], GENERATED_AT)

        self.assertEqual(2, len(finalized))
        self.assertEqual(1, report["mergedFamilyCount"])
        self.assertEqual([[1001, 1002], [1003]], [family["memberIssueIds"] for family in report["families"]])

    def test_input_order_does_not_change_the_finalized_draft_or_report(self):
        first = issue(1001, "SRC-A", "Bank of Korea holds interest rate steady")
        second = issue(1002, "SRC-B", "Bank of Korea holds policy interest rate", score=0.93)

        forward = finalize_drafts([copy.deepcopy(first), copy.deepcopy(second)], GENERATED_AT)
        reverse = finalize_drafts([copy.deepcopy(second), copy.deepcopy(first)], GENERATED_AT)

        self.assertEqual(forward, reverse)

    def test_source_id_conflict_is_fatal_before_any_snapshot_is_created(self):
        first = issue(1001, "SRC-SHARED", "Bank of Korea holds interest rate steady")
        second = issue(1002, "SRC-SHARED", "Bank of Korea holds policy interest rate")
        second["sources"][0]["publisher"] = "different-publisher"

        with self.assertRaisesRegex(SourceIdConflictError, "SOURCE_ID_CONFLICT"):
            finalize_for_publication({
                "issueDataVersion": "family-fixture.v1", "generatedAt": "2026-09-11T00:00:00Z", "issues": [first, second],
            })

    def test_finalizer_keeps_invalid_drafts_for_the_existing_rejection_report(self):
        valid = issue(1001, "SRC-A", "Bank of Korea holds interest rate steady")
        invalid = issue(1002, "SRC-B", "Bank of Korea holds policy interest rate")
        invalid["confirmedFacts"][0]["evidence"][0]["quote"] = "missing quote"

        finalized, snapshot, report = finalize_for_publication({
            "issueDataVersion": "family-fixture.v1", "generatedAt": "2026-09-11T00:00:00Z", "issues": [valid, invalid],
        })

        self.assertEqual(2, len(finalized["issues"]))
        self.assertEqual(1, len(snapshot["issues"]))
        self.assertEqual(1, report["rejectedCount"])
        self.assertEqual(1, report["semanticDeduplication"]["inputValidCount"])


if __name__ == "__main__":
    unittest.main()

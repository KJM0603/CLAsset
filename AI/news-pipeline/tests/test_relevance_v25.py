from __future__ import annotations

import unittest
from pathlib import Path

from classet_news.market_policy import derive_market_fields
from classet_news.prompt_eval import load_suite
from classet_news.prompt_eval_v25 import evaluate
from classet_news.relevance_policy import finalize_relevance_output


ROOT = Path(__file__).resolve().parents[1]


def oracle_output(case):
    expected = case["expected"]
    rejected = expected["decision"] == "REJECT"
    source = case["input"]["sources"][0]
    quote = source["content"].split(". ")[0].rstrip(".")
    event_start = expected.get("eventStartDate")
    reactions = []
    if expected.get("reportedReactionRequired"):
        reaction_quote = source["content"].split(". ")[-1].rstrip(".")
        reactions = [{"text": reaction_quote, "evidence": [{"sourceId": source["sourceId"], "quote": reaction_quote}]}]
    return {
        "decision": expected["decision"],
        "eventType": "NONE" if rejected else expected["eventType"],
        "eventStatus": expected["eventStatus"],
        "connectionType": "NONE" if rejected else expected["connectionType"],
        "confidence": expected["confidenceMin"],
        "eventStartDate": None if rejected else event_start,
        "eventEndDate": None if rejected else expected.get("eventEndDate", event_start),
        "dateBasis": "UNKNOWN" if rejected else "EXPLICIT_SOURCE_DATE",
        "eventScope": "UNKNOWN" if rejected else expected["eventScope"],
        "sourceTiming": expected["sourceTiming"],
        "primaryChannel": "NONE" if rejected else expected["primaryChannel"],
        "economicChannels": [] if rejected else expected["requiredChannels"],
        "reportedFactDrafts": [] if rejected else [{"text": quote, "evidence": [{"sourceId": source["sourceId"], "quote": quote}]}],
        "reportedMarketReactions": [] if rejected else reactions,
        "uncertainties": [],
        "decisionReasons": ["검토 필요"] if expected["decision"] == "NEEDS_REVIEW" else (["게시 조건 미충족"] if rejected else []),
    }


class RelevanceV25Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suite = load_suite(ROOT / "eval" / "relevance-cases-v2.5.json")

    def test_oracle_passes_v25_gates(self):
        predictions = {case["caseId"]: oracle_output(case) for case in self.suite["cases"]}
        report = evaluate(self.suite, predictions)
        self.assertTrue(report["passed"])
        self.assertTrue(all(item["passed"] for item in report["details"]))

    def test_primary_channel_deterministically_derives_assets(self):
        derived = derive_market_fields({"decision": "PUBLISH_CANDIDATE", "primaryChannel": "INFLATION"})
        self.assertEqual(["BOND", "GOLD", "CASH"], derived["relatedAssets"])
        self.assertEqual(3, len(derived["possibleImpactPaths"]))

    def test_fx_intentionally_does_not_map_to_cash(self):
        derived = derive_market_fields({"decision": "PUBLISH_CANDIDATE", "primaryChannel": "FX"})
        self.assertEqual(["EQUITY", "BOND", "GOLD"], derived["relatedAssets"])

    def test_postprocessor_uses_quoted_date_and_normalizes_reject(self):
        raw = {
            "clusterIntegrity": "MIXED_EVENTS", "eventType": "MACRO_RELEASE", "eventStatus": "REALIZED",
            "confidence": 0.9, "eventStartDate": "2024-06-02", "eventEndDate": None,
            "dateBasis": "EXPLICIT_SOURCE_DATE", "eventScope": "DAILY", "sourceTiming": "DURING_EVENT",
            "primaryChannel": "INFLATION", "economicChannels": ["INFLATION"],
            "reportedFactDrafts": [{"text": "물가 발표", "evidence": [{"sourceId": "s", "quote": "2024년 6월 1일 물가를 발표했다."}]}],
            "reportedMarketReactions": [], "uncertainties": [], "extractionReasons": ["혼합 군집"]
        }
        output = finalize_relevance_output(raw)
        self.assertEqual("REJECT", output["decision"])
        self.assertEqual(0.0, output["confidence"])
        self.assertIsNone(output["eventStartDate"])


if __name__ == "__main__":
    unittest.main()

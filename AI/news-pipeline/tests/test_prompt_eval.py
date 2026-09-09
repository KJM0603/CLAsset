from __future__ import annotations

import unittest
from pathlib import Path

from classet_news.prompt_eval import evaluate, load_suite, validate_prediction


ROOT = Path(__file__).resolve().parents[1]


def oracle_output(case):
    expected = case["expected"]
    positive = expected["decision"] == "PUBLISH_CANDIDATE"
    facts = []
    paths = []
    if positive:
        quote_source = next(source["sourceId"] for source in case["input"]["sources"] if expected["mustQuote"] in source["content"])
        facts = [{"text": "입력 기사에서 확인된 사실", "evidence": [{"sourceId": quote_source, "quote": expected["mustQuote"]}]}]
        # v2.5 contract: one templated path per related asset, no numbers, no intermediate channels
        paths = [{"text": "주 채널 변화는 해당 자산에 영향을 줄 수 있다.", "relatedAssets": [asset], "basisSourceIds": [quote_source]} for asset in expected["requiredAssets"]]
    return {
        "decision": expected["decision"],
        "connectionType": expected["connectionType"],
        "confidence": 0.95,
        "eventStartDate": expected.get("eventStartDate", "2024-01-01") if positive else None,
        "eventEndDate": expected.get("eventEndDate", "2024-01-01") if positive else None,
        "eventScope": expected["eventScope"],
        "sourceTiming": expected["sourceTiming"],
        "economicChannels": expected["requiredChannels"],
        "relatedAssets": expected["requiredAssets"],
        "confirmedFactDrafts": facts,
        "possibleImpactPathDrafts": paths,
        "uncertainties": [],
        "rejectionReasons": [] if positive else ["게시 필수 조건을 만족하지 못함"],
    }


class PromptEvaluationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suite = load_suite(ROOT / "eval" / "relevance-cases-v1.json")

    def test_fixed_suite_contains_positive_and_hard_negative_cases(self):
        tags = [tag for case in self.suite["cases"] for tag in case["tags"]]
        self.assertEqual(10, len(self.suite["cases"]))
        self.assertIn("positive", tags)
        self.assertIn("hard-negative", tags)
        self.assertIn("after-event", tags)
        self.assertIn("structural", tags)

    def test_oracle_predictions_pass_all_contract_and_quality_gates(self):
        predictions = {case["caseId"]: oracle_output(case) for case in self.suite["cases"]}
        report = evaluate(self.suite, predictions)

        self.assertTrue(report["passed"])
        self.assertTrue(all(report["gateResults"].values()))
        self.assertTrue(all(item["passed"] for item in report["details"]))

    def test_v2_suite_oracle_passes_and_covers_new_regions(self):
        suite = load_suite(ROOT / "eval" / "relevance-cases-v2.json")
        tags = {tag for case in suite["cases"] for tag in case["tags"]}
        self.assertEqual(18, len(suite["cases"]))
        for tag in ("market-stress", "before-event", "reaction-sentence", "timezone", "end-date-from-text", "english", "mixed-timing", "company-only"):
            self.assertIn(tag, tags)
        for case in suite["cases"]:
            self.assertEqual(case["tags"][0], "positive" if case["expected"]["decision"] == "PUBLISH_CANDIDATE" else "negative", case["caseId"])
        predictions = {case["caseId"]: oracle_output(case) for case in suite["cases"]}
        report = evaluate(suite, predictions)
        self.assertTrue(report["passed"], [d for d in report["details"] if not d["passed"]])
        self.assertEqual(1.0, report["metrics"]["dateAccuracy"])

    def test_v2_suite_flags_wrong_date_table_row_and_bundled_paths(self):
        suite = load_suite(ROOT / "eval" / "relevance-cases-v2.json")
        case = next(case for case in suite["cases"] if case["caseId"] == "utc-date-rollover-kst")
        output = oracle_output(case)
        output["eventStartDate"] = output["eventEndDate"] = "2024-06-06"  # UTC date instead of KST
        output["relatedAssets"] = ["GOLD", "BOND", "CASH"]  # table row out of order
        output["possibleImpactPathDrafts"] = [{"text": "물가 상승은 2.7% 수준에서 자산에 영향을 줄 수 있다.", "relatedAssets": ["GOLD", "BOND", "CASH"], "basisSourceIds": ["s14"]}]
        report = evaluate(suite, {**{c["caseId"]: oracle_output(c) for c in suite["cases"]}, case["caseId"]: output})
        detail = next(d for d in report["details"] if d["caseId"] == case["caseId"])
        joined = " | ".join(detail["labelErrors"])
        self.assertIn("eventStartDate: expected 2024-06-07", joined)
        self.assertIn("table row", joined)
        self.assertIn("one path per asset", joined)
        self.assertIn("numbers are not allowed", joined)
        self.assertLess(report["metrics"]["dateAccuracy"], 1.0)

    def test_non_verbatim_evidence_is_rejected(self):
        case = next(case for case in self.suite["cases"] if case["caseId"] == "transmission-us-rate")
        output = oracle_output(case)
        output["confirmedFactDrafts"][0]["evidence"][0]["quote"] = "입력에 존재하지 않는 문장"

        errors = validate_prediction(case, output)

        self.assertTrue(any("quote not found" in error for error in errors))

    def test_hard_negative_false_positive_fails_gate(self):
        predictions = {case["caseId"]: oracle_output(case) for case in self.suite["cases"]}
        case = next(case for case in self.suite["cases"] if case["caseId"] == "hard-negative-missile")
        false_positive = oracle_output(case)
        false_positive.update({
            "decision": "PUBLISH_CANDIDATE",
            "connectionType": "TRANSMISSION",
            "eventStartDate": "2024-03-05",
            "eventEndDate": "2024-03-05",
            "economicChannels": ["RISK_APPETITE"],
            "relatedAssets": ["EQUITY"],
            "confirmedFactDrafts": [{"text": "미사일 발사", "evidence": [{"sourceId": "s03", "quote": "북한은 2024년 3월 5일 동해상으로 미사일을 발사했다."}]}],
            "possibleImpactPathDrafts": [{"text": "위험선호에 영향을 줄 수 있다.", "relatedAssets": ["EQUITY"], "basisSourceIds": ["s03"]}],
            "rejectionReasons": [],
        })
        predictions[case["caseId"]] = false_positive

        report = evaluate(self.suite, predictions)

        self.assertFalse(report["passed"])
        self.assertGreater(report["metrics"]["hardNegativeFalsePositiveRate"], 0)
        self.assertFalse(report["gateResults"]["hardNegativeFalsePositiveRate"])


if __name__ == "__main__":
    unittest.main()

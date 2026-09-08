from __future__ import annotations

import unittest

from classet_news.market_policy import derive_market_fields
from classet_news.relevance_policy import finalize_relevance_output


def raw_event(event_type: str, channel: str, **overrides):
    raw = {
        "clusterIntegrity": "SINGLE_EVENT",
        "eventType": event_type,
        "eventStatus": "REALIZED",
        "confidence": 0.9,
        "eventStartDate": "2025-07-03",
        "eventEndDate": None,
        "dateBasis": "EXPLICIT_SOURCE_DATE",
        "eventScope": "STRUCTURAL",
        "sourceTiming": "DURING_EVENT",
        "primaryChannel": channel,
        "economicChannels": [channel],
        "economicRelevance": "HIGH",
        "marketScope": "BROAD_MARKET",
        "causalEvidence": "MODERATE",
        "periodImportance": "HIGH",
        "marketStressEvidence": {
            "indexMovePct": None,
            "stabilizerTriggered": False,
            "crossMarketStress": False,
            "crisisLanguage": False,
        },
        "reportedFactDrafts": [{"text": "사건", "evidence": [{"sourceId": "s", "quote": "2025-07-03 사건"}]}],
        "reportedMarketReactions": [],
        "uncertainties": [],
        "extractionReasons": ["검증"],
    }
    raw.update(overrides)
    return raw


class RelevanceV28Tests(unittest.TestCase):
    def test_trade_policy_is_transmission_and_can_be_period_core(self):
        output = finalize_relevance_output(raw_event("TRADE_POLICY", "TRADE"))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])
        self.assertEqual("TRANSMISSION", output["connectionType"])
        self.assertEqual("PERIOD_CORE_CANDIDATE", output["marketSelection"])

    def test_corporate_governance_is_direct_and_equity_only(self):
        output = finalize_relevance_output(raw_event("CORPORATE_GOVERNANCE", "CORPORATE_GOVERNANCE"))
        self.assertEqual("DIRECT", output["connectionType"])
        derived = derive_market_fields(output)
        self.assertEqual(["EQUITY"], derived["relatedAssets"])

    def test_market_regulation_requires_financial_stability_channel(self):
        good = finalize_relevance_output(raw_event("MARKET_REGULATION", "FINANCIAL_STABILITY"))
        bad = finalize_relevance_output(raw_event("MARKET_REGULATION", "RISK_APPETITE"))
        self.assertEqual("PUBLISH_CANDIDATE", good["decision"])
        self.assertEqual("REJECT", bad["decision"])

    def test_ordinary_two_percent_move_is_not_market_stress(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_STRESS",
            "RISK_APPETITE",
            marketStressEvidence={
                "indexMovePct": -1.99,
                "stabilizerTriggered": False,
                "crossMarketStress": False,
                "crisisLanguage": False,
            },
        ))
        self.assertEqual("REJECT", output["decision"])

    def test_four_percent_move_passes_market_stress_gate(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_STRESS",
            "RISK_APPETITE",
            marketStressEvidence={
                "indexMovePct": -4.44,
                "stabilizerTriggered": False,
                "crossMarketStress": True,
                "crisisLanguage": True,
            },
        ))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])

    def test_subthreshold_stress_with_explicit_cause_falls_back_to_catalyst(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_STRESS",
            "RISK_APPETITE",
            marketStressEvidence={
                "indexMovePct": -2.56,
                "stabilizerTriggered": False,
                "crossMarketStress": False,
                "crisisLanguage": False,
            },
            reportedMarketReactions=[{"text": "지수와 외국인 수급 하락", "evidence": [{"sourceId": "s", "quote": "지수와 외국인 수급 하락"}]}],
        ))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])
        self.assertEqual("MARKET_CATALYST", output["eventType"])

    def test_subthreshold_stress_without_causal_reaction_is_rejected(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_STRESS",
            "RISK_APPETITE",
            causalEvidence="WEAK",
            marketStressEvidence={
                "indexMovePct": -2.0,
                "stabilizerTriggered": False,
                "crossMarketStress": False,
                "crisisLanguage": False,
            },
        ))
        self.assertEqual("REJECT", output["decision"])

    def test_clear_budget_can_be_stored_but_not_period_core(self):
        output = finalize_relevance_output(raw_event(
            "FISCAL_POLICY",
            "FISCAL_POLICY",
            marketScope="SECTOR",
            causalEvidence="WEAK",
            periodImportance="LOW",
        ))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])
        self.assertEqual("CONTEXT_ONLY", output["marketSelection"])

    def test_largest_monthly_move_with_broad_causal_evidence_is_core(self):
        output = finalize_relevance_output(
            raw_event(
                "MARKET_CATALYST",
                "TRADE",
                periodImportance="MEDIUM",
                reportedMarketReactions=[{"text": "지수 상승", "evidence": [{"sourceId": "s", "quote": "2025-07-03 지수 상승"}]}],
            ),
            {"eventDayRank": "LARGEST_POSITIVE"},
        )
        self.assertEqual("PERIOD_CORE_CANDIDATE", output["marketSelection"])

    def test_calm_control_is_not_promoted_to_period_core(self):
        output = finalize_relevance_output(
            raw_event(
                "MARKET_CATALYST",
                "RISK_APPETITE",
                periodImportance="LOW",
                reportedMarketReactions=[{"text": "지수 보합", "evidence": [{"sourceId": "s", "quote": "2025-07-03 지수 보합"}]}],
            ),
            {"eventDayRank": "CALM_CONTROL"},
        )
        self.assertEqual("CONTEXT_ONLY", output["marketSelection"])

    def test_realized_market_catalyst_can_capture_expectation_shift(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_CATALYST",
            "RISK_APPETITE",
            eventScope="DAILY",
            reportedMarketReactions=[{"text": "지수 상승", "evidence": [{"sourceId": "s", "quote": "2025-07-03 지수 상승"}]}],
        ))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])
        self.assertEqual("DIRECT", output["connectionType"])

    def test_market_catalyst_keeps_the_cause_channel(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_CATALYST",
            "TRADE",
            eventScope="DAILY",
            reportedMarketReactions=[{"text": "지수 상승", "evidence": [{"sourceId": "s", "quote": "2025-07-03 지수 상승"}]}],
        ))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])
        self.assertEqual("TRADE", output["primaryChannel"])

    def test_expected_future_event_is_normalized_when_the_information_shock_is_realized(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_CATALYST",
            "RISK_APPETITE",
            eventStatus="EXPECTED",
            sourceTiming="BEFORE_EVENT",
            reportedMarketReactions=[{"text": "지수 상승", "evidence": [{"sourceId": "s", "quote": "2025-07-03 지수 상승"}]}],
        ))
        self.assertEqual("PUBLISH_CANDIDATE", output["decision"])
        self.assertEqual("REALIZED", output["eventStatus"])
        self.assertEqual("DURING_EVENT", output["sourceTiming"])

    def test_unrealized_catalyst_without_market_reaction_stays_rejected(self):
        output = finalize_relevance_output(raw_event(
            "MARKET_CATALYST",
            "RISK_APPETITE",
            eventStatus="EXPECTED",
            sourceTiming="BEFORE_EVENT",
        ))
        self.assertEqual("REJECT", output["decision"])
        self.assertEqual("EXPECTED", output["eventStatus"])

    def test_market_catalyst_without_market_reaction_is_rejected(self):
        output = finalize_relevance_output(raw_event("MARKET_CATALYST", "RISK_APPETITE"))
        self.assertEqual("REJECT", output["decision"])


if __name__ == "__main__":
    unittest.main()

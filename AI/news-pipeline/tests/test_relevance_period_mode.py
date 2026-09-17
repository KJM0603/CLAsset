import unittest

from classet_news.relevance_policy import finalize_relevance_output


def raw():
    return {
        "clusterIntegrity": "SINGLE_EVENT", "eventType": "TRADE_POLICY", "eventStatus": "OFFICIALLY_ANNOUNCED", "confidence": .9,
        "eventStartDate": "2024-01-02", "eventEndDate": None, "dateBasis": "UNKNOWN", "eventScope": "DAILY", "sourceTiming": "DURING_EVENT",
        "primaryChannel": "TRADE", "economicChannels": ["TRADE"], "economicRelevance": "HIGH", "marketScope": "BROAD_MARKET", "causalEvidence": "STRONG",
        "periodImportance": "HIGH", "marketStressEvidence": {"indexMovePct": None, "stabilizerTriggered": False, "crossMarketStress": False, "crisisLanguage": False},
        "reportedFactDrafts": [{"text": "한국 수출 정책 사실", "evidence": [{"sourceId": "s", "quote": "한국 수출 정책 사실"}]}],
        "reportedMarketReactions": [], "uncertainties": [],
    }


class RelevancePeriodModeTests(unittest.TestCase):
    def test_only_eligible_retrospective_input_can_be_period_core(self):
        self.assertEqual("PERIOD_CORE_CANDIDATE", finalize_relevance_output(raw(), {"eventDayRank": "LARGEST_NEGATIVE"}, "RETROSPECTIVE_BACKTEST")["marketSelection"])
        self.assertEqual("CONTEXT_ONLY", finalize_relevance_output(raw(), None, "REALTIME_PROBE")["marketSelection"])
        self.assertEqual("CONTEXT_ONLY", finalize_relevance_output(raw(), {"eventDayRank": "OUTSIDE_INTERVAL"}, "RETROSPECTIVE_BACKTEST")["marketSelection"])


if __name__ == "__main__":
    unittest.main()

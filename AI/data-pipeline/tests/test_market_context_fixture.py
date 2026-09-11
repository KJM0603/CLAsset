import unittest

from classet_data.market_context_fixture import build_market_context


class MarketContextFixtureTests(unittest.TestCase):
    def test_calendar_rows_and_day_ranks_are_deterministic(self):
        context = build_market_context(
            {"2024-01-01": 100, "2024-01-02": 110, "2024-01-04": 99, "2024-01-05": 99.1},
            start="2024-01-01", end="2024-01-05", types=["MDD"], financial_data_version="fixture-preview",
        )
        days = {item["date"]: item for item in context["days"]}
        self.assertEqual("LARGEST_POSITIVE", days["2024-01-02"]["eventDayRank"])
        self.assertEqual("NON_TRADING_DAY", days["2024-01-03"]["eventDayRank"])
        self.assertEqual("LARGEST_NEGATIVE", days["2024-01-04"]["eventDayRank"])
        self.assertEqual(context["analysisAsOfAt"], context["financialDataAsOfAt"])


if __name__ == "__main__":
    unittest.main()

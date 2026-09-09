from datetime import date, timedelta
from decimal import Decimal
import unittest

from classet_data.backtest_reference import PORTFOLIO, calculate


def inputs(count=22):
    dates = []
    day = date(2025, 9, 1)
    while len(dates) < count:
        if day.weekday() < 5:
            dates.append(day.isoformat())
        day += timedelta(days=1)
    records = [{"tradeDate": day, "assetType": kind, "sourceCode": code, "value": "100"}
               for kind, code, _, _ in PORTFOLIO if kind != "CASH" for day in dates]
    rates = [{"tradeDate": (date(2025, 8, 31) + timedelta(days=i)).isoformat(), "value": "0"} for i in range(45)]
    return dates, records, rates


class ReferenceTests(unittest.TestCase):
    def test_constant_assets_no_cash_interest_preserve_capital_and_merge_equal_windows(self):
        report = calculate(*inputs())
        self.assertEqual(report["finalValue"], 20000000)
        self.assertEqual(report["returnRate"], 0)
        self.assertEqual(report["maxDrawdown"], 0)
        window = next(item for item in report["intervals"] if "UP20" in item["types"])
        self.assertEqual(window["types"], ["DOWN20", "UP20"])
        self.assertEqual(window["startDate"], "2025-09-01")
        self.assertEqual(window["endDate"], "2025-09-29")

    def test_missing_equity_price_is_not_forward_filled(self):
        dates, records, rates = inputs()
        records = [row for row in records if not (row["sourceCode"] == "005930" and row["tradeDate"] == dates[1])]
        with self.assertRaisesRegex(ValueError, "PRICE_MISSING"):
            calculate(dates, records, rates)

    def test_cash_uses_calendar_days_and_never_current_or_future_observation(self):
        dates, records, rates = inputs(6)
        for row in rates:
            row["value"] = "3.65" if row["tradeDate"] < dates[-1] else "365"
        report = calculate(dates, records, rates)
        cash = next(asset for asset in report["assets"] if asset["type"] == "CASH")
        self.assertEqual(cash["finalValue"], round(Decimal(2000000) * Decimal("1.0001") ** 7))
        self.assertEqual(report["daily"][0]["value"], 20000000)

    def test_no_rebalancing_and_drawdown_use_whole_portfolio(self):
        dates, records, rates = inputs(3)
        for row in records:
            if row["sourceCode"] == "005930":
                row["value"] = {dates[0]: "100", dates[1]: "200", dates[2]: "150"}[row["tradeDate"]]
        report = calculate(dates, records, rates)
        self.assertEqual(report["finalValue"], 22000000)
        self.assertEqual(report["returnRate"], .1)
        self.assertEqual(report["maxDrawdown"], -.0833)
        self.assertEqual(report["intervals"][0]["startDate"], dates[1])


if __name__ == "__main__":
    unittest.main()

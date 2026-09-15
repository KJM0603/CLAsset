import json
from pathlib import Path
import tempfile
import threading
import unittest

from classet_data.gms_budget import GmsBudget, GmsBudgetExceeded


class GmsBudgetTests(unittest.TestCase):
    def test_each_limit_refuses_a_reservation_that_would_exceed_it(self):
        cases = {
            "max_calls": GmsBudget(max_calls=1),
            "max_prompt_tokens": GmsBudget(max_prompt_tokens=1000),
            "max_completion_tokens": GmsBudget(max_completion_tokens=1500),
            "max_estimated_credits": GmsBudget(max_estimated_credits=32.2),
        }
        for name, budget in cases.items():
            with self.subTest(limit=name):
                budget.settle(budget.reserve(purpose="EXTRACT", prompt_chars=2000), {"prompt_tokens": 1000, "completion_tokens": 1500})
                with self.assertRaises(GmsBudgetExceeded) as caught:
                    budget.reserve(purpose="REVIEW", prompt_chars=2)
                self.assertEqual(str(caught.exception), "GMS_BUDGET_EXCEEDED")
                self.assertEqual(caught.exception.limit, name)
                self.assertEqual(caught.exception.snapshot["stoppedBy"], name)
                self.assertIsInstance(caught.exception, ValueError)

    def test_in_flight_reservations_count_toward_the_limit(self):
        budget = GmsBudget(max_calls=2)
        first = budget.reserve(purpose="EXTRACT", prompt_chars=10)
        second = budget.reserve(purpose="REVIEW", prompt_chars=10)
        with self.assertRaises(GmsBudgetExceeded):
            budget.reserve(purpose="TITLE_TRANSLATE", prompt_chars=10)
        snapshot = budget.snapshot()
        self.assertEqual(snapshot["inFlight"], 2)
        self.assertEqual(snapshot["calls"], 0)
        self.assertGreater(snapshot["totals"]["worstCaseCreditsIncludingInFlight"], 0)
        budget.settle(first, {"prompt_tokens": 1, "completion_tokens": 1})
        budget.settle(second, None)
        self.assertEqual(budget.snapshot()["inFlight"], 0)

    def test_settle_replaces_worst_case_with_actual_usage(self):
        budget = GmsBudget(chars_per_token_estimate=2.0, default_completion_cap=1500)
        reservation = budget.reserve(purpose="EXTRACT", prompt_chars=4000)
        self.assertEqual((reservation.prompt_tokens, reservation.completion_tokens), (2000, 1500))
        entry = budget.settle(reservation, {"prompt_tokens": 900, "completion_tokens": 200, "prompt_tokens_details": {"cached_tokens": 300}})
        totals = budget.snapshot()["totals"]
        self.assertEqual((totals["promptTokens"], totals["completionTokens"], totals["cachedTokens"]), (900, 200, 300))
        self.assertAlmostEqual(totals["estimatedCredits"], 900 * 0.004 + 200 * 0.01875)
        self.assertFalse(entry["usageUnknown"])
        self.assertLess(totals["estimatedCredits"], reservation.credits)

    def test_settle_without_usage_keeps_worst_case_and_marks_unknown(self):
        budget = GmsBudget()
        reservation = budget.reserve(purpose="EXTRACT", prompt_chars=100, completion_cap=50)
        entry = budget.settle(reservation, None)
        self.assertTrue(entry["usageUnknown"])
        self.assertEqual((entry["promptTokens"], entry["completionTokens"]), (50, 50))

    def test_settle_failed_keeps_worst_case_and_records_code(self):
        budget = GmsBudget(max_calls=5)
        reservation = budget.reserve(purpose="REPAIR", prompt_chars=200, completion_cap=100)
        entry = budget.settle_failed(reservation, "GMSResponseError")
        snapshot = budget.snapshot()
        self.assertEqual(entry["code"], "GMSResponseError")
        self.assertTrue(entry["usageUnknown"])
        self.assertEqual(snapshot["totals"]["promptTokens"], 100)
        self.assertEqual(snapshot["totals"]["completionTokens"], 100)
        self.assertEqual(snapshot["calls"], 1)
        with self.assertRaises(ValueError):
            budget.settle(reservation, None)

    def test_snapshot_is_json_serialisable_and_written(self):
        budget = GmsBudget(max_calls=3, max_estimated_credits=40.0)
        budget.settle(budget.reserve(purpose="EXTRACT", prompt_chars=10), {"prompt_tokens": 3, "completion_tokens": 4})
        snapshot = budget.snapshot()
        json.dumps(snapshot)
        self.assertEqual(snapshot["limits"]["maxCalls"], 3)
        self.assertEqual(snapshot["ledger"][0]["purpose"], "EXTRACT")
        self.assertIn("startedAt", snapshot["ledger"][0])
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "ledger.json"
            budget.write_ledger(path)
            self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["calls"], 1)

    def test_concurrent_reservations_respect_max_calls(self):
        budget = GmsBudget(max_calls=3)
        outcomes, gate = [], threading.Barrier(8)
        lock = threading.Lock()

        def worker():
            gate.wait()
            try:
                reservation = budget.reserve(purpose="EXTRACT", prompt_chars=10)
            except GmsBudgetExceeded:
                with lock:
                    outcomes.append(False)
                return
            budget.settle(reservation, {"prompt_tokens": 1, "completion_tokens": 1})
            with lock:
                outcomes.append(True)

        threads = [threading.Thread(target=worker) for _ in range(8)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sum(outcomes), 3)
        self.assertEqual(len(outcomes), 8)
        self.assertEqual(budget.snapshot()["calls"], 3)


if __name__ == "__main__":
    unittest.main()

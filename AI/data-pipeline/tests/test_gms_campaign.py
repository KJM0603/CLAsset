import json
from pathlib import Path
import tempfile
import unittest
import subprocess
import sys
from unittest.mock import patch

from classet_data.gms_budget import GmsBudget, GmsBudgetExceeded
from classet_data.gms_campaign import campaign_budget


class GmsCampaignTests(unittest.TestCase):
    def test_reservation_persists_before_call_and_settlement_updates_it(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "run.json"
            budget = GmsBudget(checkpoint_path=path)
            reservation = budget.reserve(purpose="EXTRACT", prompt_chars=100, completion_cap=10)
            saved = json.loads(path.read_text())
            self.assertEqual(1, saved["inFlight"])
            self.assertEqual(reservation.credits, saved["totals"]["worstCaseCreditsIncludingInFlight"])
            budget.settle_failed(reservation, "TIMEOUT")
            saved = json.loads(path.read_text())
            self.assertEqual(0, saved["inFlight"])
            self.assertEqual(1, saved["calls"])
            self.assertTrue(saved["ledger"][0]["usageUnknown"])

    def test_second_run_sees_previous_spend_and_lock_blocks_other_process(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with campaign_budget(root, campaign_max_credits=6, prompt_credit_per_token=1,
                                 completion_credit_per_token=1, default_completion_cap=2) as first:
                with self.assertRaisesRegex(ValueError, "GMS_CAMPAIGN_LOCKED"):
                    with campaign_budget(root, campaign_max_credits=6):
                        pass
                first.settle(first.reserve(purpose="EXTRACT", prompt_chars=4), {"prompt_tokens": 2, "completion_tokens": 2})
            with campaign_budget(root, campaign_max_credits=6, prompt_credit_per_token=1,
                                 completion_credit_per_token=1, default_completion_cap=2) as second:
                self.assertEqual(2, second.max_estimated_credits)
                with self.assertRaises(GmsBudgetExceeded):
                    second.reserve(purpose="EXTRACT", prompt_chars=4)
            self.assertFalse((root / "active.lock").exists())

    def test_interrupted_request_leaves_durable_reservation_and_stale_lock(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaises(KeyboardInterrupt):
                with campaign_budget(root, campaign_max_credits=200) as budget:
                    budget.reserve(purpose="EXTRACT", prompt_chars=10)
                    raise KeyboardInterrupt()
            self.assertTrue((root / "active.lock").exists())
            with self.assertRaisesRegex(ValueError, "GMS_CAMPAIGN_LOCKED"):
                with campaign_budget(root, campaign_max_credits=200):
                    pass

    def test_corrupt_ledger_and_exhausted_campaign_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "runs").mkdir()
            path = root / "runs" / "previous.json"
            state = GmsBudget().snapshot()
            state["totals"].update(worstCaseCreditsIncludingInFlight=200, estimatedCredits=200)
            path.write_text(json.dumps(state))
            with self.assertRaisesRegex(ValueError, "GMS_CAMPAIGN_EXHAUSTED"):
                with campaign_budget(root, campaign_max_credits=200):
                    pass
            path.write_text("bad JSON")
            with self.assertRaisesRegex(ValueError, "GMS_CAMPAIGN_LEDGER_INVALID"):
                with campaign_budget(root, campaign_max_credits=200):
                    pass

    def test_lock_refuses_a_separate_python_process(self):
        with tempfile.TemporaryDirectory() as directory:
            with campaign_budget(Path(directory), campaign_max_credits=200):
                code = ("from pathlib import Path; import sys; from classet_data.gms_campaign import campaign_budget; "
                        "context = campaign_budget(Path(sys.argv[1]), campaign_max_credits=200); context.__enter__()")
                result = subprocess.run([sys.executable, "-c", code, directory], capture_output=True, text=True, timeout=10)
                self.assertNotEqual(0, result.returncode)
                self.assertIn("GMS_CAMPAIGN_LOCKED_REQUIRES_AUDIT", result.stderr)

    def test_bad_rates_and_checkpoint_failure_block_further_calls(self):
        for value in [-1, 0, float("nan"), float("inf")]:
            with self.assertRaises(ValueError):
                GmsBudget(prompt_credit_per_token=value)
        with tempfile.TemporaryDirectory() as directory:
            budget = GmsBudget(checkpoint_path=Path(directory) / "run.json")
            with patch("classet_data.gms_budget.os.replace", side_effect=OSError("disk unavailable")):
                with self.assertRaises(OSError):
                    budget.reserve(purpose="EXTRACT", prompt_chars=1)
            with self.assertRaises(GmsBudgetExceeded):
                budget.reserve(purpose="EXTRACT", prompt_chars=1)

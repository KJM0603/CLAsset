import copy
import json
import unittest
from pathlib import Path

from classet_news.contract import ContractError
from classet_news.query import validate_interval


class IntervalValidationTests(unittest.TestCase):
    def setUp(self):
        fixture = Path(__file__).resolve().parents[1] / "fixtures" / "interval.json"
        self.interval = json.loads(fixture.read_text(encoding="utf-8"))["interval"]

    def test_uninvested_asset_has_nullable_return(self):
        self.interval["returnRate"] = 0.02
        for asset in self.interval["assets"]:
            asset.update(ratio=0, returnRate=None, contribution=0)
        self.interval["assets"][0].update(ratio=1, returnRate=0.02, contribution=0.02)
        validate_interval(self.interval)

    def test_null_return_requires_zero_weight_and_contribution(self):
        for ratio, contribution in ((0.42, 0), (0, 0.01)):
            with self.subTest(ratio=ratio, contribution=contribution):
                interval = copy.deepcopy(self.interval)
                interval["assets"][0].update(ratio=ratio, returnRate=None, contribution=contribution)
                with self.assertRaisesRegex(ContractError, "null requires"):
                    validate_interval(interval)

    def test_missing_return_is_not_explicit_null(self):
        self.interval["assets"][0].update(ratio=0, contribution=0)
        del self.interval["assets"][0]["returnRate"]
        with self.assertRaisesRegex(ContractError, "null requires"):
            validate_interval(self.interval)

    def test_out_of_range_weights_rejected_even_when_sum_is_one(self):
        self.interval["assets"][0]["ratio"] = 1.1
        self.interval["assets"][1]["ratio"] = -0.39
        with self.assertRaisesRegex(ContractError, "between 0 and 1"):
            validate_interval(self.interval)

    def test_non_finite_values_and_boolean_rejected(self):
        for value in (float("nan"), float("inf"), float("-inf"), True):
            for field in ("ratio", "returnRate", "contribution"):
                with self.subTest(field=field, value=value):
                    interval = copy.deepcopy(self.interval)
                    interval["assets"][0][field] = value
                    with self.assertRaises(ContractError):
                        validate_interval(interval)
            interval = copy.deepcopy(self.interval)
            interval["returnRate"] = value
            with self.assertRaises(ContractError):
                validate_interval(interval)

    def test_empty_asset_list_preserves_existing_behavior_pending_contract(self):
        self.interval["assets"] = []
        validate_interval(self.interval)

import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from classet_data.gms_budget import GmsBudget
from classet_data.news import GMSModelMismatch, PUBLISHABLE_EVENT_SCOPES, collect, collect_historical, main, require_gms_model, cache_with_reasoning
from classet_news.settings import DEFAULT_GMS_MODEL
from classet_data.storage import digest

USAGE = {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120, "prompt_tokens_details": {"cached_tokens": 30}}
SOURCE_A = {"sourceId": "SRC-a", "sourceType": "PRESS", "publisher": "a.example", "title": "Rates held", "url": "https://a.example/1",
            "publishedAt": "2024-12-03T00:00:00Z", "language": "en", "contentStatus": "AVAILABLE", "content": "The bank held rates. " * 20}
SOURCE_B = {**SOURCE_A, "sourceId": "SRC-b", "publisher": "b.example", "title": "Rates cut", "url": "https://b.example/2"}
FINALIZED = {"decision": "PUBLISH_CANDIDATE", "eventStartDate": "2024-12-03", "eventEndDate": "2024-12-03", "eventScope": "DAILY",
             "reportedFactDrafts": [{"text": "금리를 동결했습니다.", "evidence": [{"sourceId": "SRC-a", "quote": "The bank held rates."}]}]}
REPORT = {"semanticDeduplication": {}, "rejectedCount": 0, "rejected": []}


def candidate(source):
    return {"url": source["url"], "title": source["title"], "domain": source["publisher"]}


class FakeClient:
    def __init__(self, usage=USAGE):
        self.usage, self.calls = usage, []

    def complete_json_with_usage(self, *, developer_prompt, user_payload, output_schema, max_completion_tokens=None):
        self.calls.append({"schema": output_schema, "cap": max_completion_tokens})
        properties = output_schema.get("properties", {})
        if "titleKo" in properties:
            result = {"titleKo": "금리 동결"}
        elif "passed" in properties:
            result = {"passed": True, "findings": []}
        else:
            result = {"rawExtraction": True}
        return result, (dict(self.usage) if self.usage else None)


def patched_collect(client):
    return [
        patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="test-model")),
        patch("classet_data.news.GMSClient", return_value=client),
        patch("classet_data.news.validate_relevance_input", return_value=[]),
        patch("classet_data.news.finalize_and_validate", return_value=(FINALIZED, [])),
        patch("classet_data.news.to_draft", return_value={"issueKey": "k"}),
        patch("classet_data.news.finalize_for_publication", return_value=({"issues": []}, {"issues": []}, REPORT)),
    ]


def run_collect(client, directory, sources, **kwargs):
    patches = patched_collect(client)
    for item in patches:
        item.start()
    try:
        return collect(Path(directory), "v1", limit=5, candidates=[candidate(s) for s in sources],
                       prepared_sources={s["url"]: s for s in sources}, **kwargs)
    finally:
        for item in patches:
            item.stop()


class NewsBudgetTests(unittest.TestCase):
    def test_reasoning_none_preserves_cache_preimage_and_explicit_effort_changes_it(self):
        value = {"model": "legacy-model", "input": {"content": "text"}}
        serialized = json.dumps(value, sort_keys=True)
        self.assertEqual(serialized, json.dumps(cache_with_reasoning(value, None), sort_keys=True))
        self.assertNotEqual(serialized, json.dumps(cache_with_reasoning(value, "minimal"), sort_keys=True))
        self.assertNotIn("reasoningEffort", value)

    def setUp(self):
        settings = patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model=DEFAULT_GMS_MODEL))
        settings.start()
        self.addCleanup(settings.stop)

    def test_historical_model_mismatch_stops_before_bundle_and_source_reads(self):
        with patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="wrong-model")), \
             patch("classet_data.candidate_intake.load_candidate_bundle") as bundle, \
             patch("classet_data.news.source_from_candidate") as source, \
             patch("classet_data.news.GMSClient") as client:
            with self.assertRaises(GMSModelMismatch):
                collect_historical(Path("not-created"), "v1", candidates_path=Path("not-read.json"), analysis_mode="CATALOG")
            bundle.assert_not_called()
            source.assert_not_called()
            client.assert_not_called()

    def test_direct_model_mismatch_stops_before_archive_fetch(self):
        with patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="wrong-model")), \
             patch("classet_data.news.collect_candidates") as candidates:
            with self.assertRaises(GMSModelMismatch):
                collect(Path("not-created"), "v1", expected_model=DEFAULT_GMS_MODEL)
            candidates.assert_not_called()

    def test_preflight_settings_errors_do_not_expose_environment_values(self):
        with patch("classet_data.news.GMSSettings", side_effect=ValueError("private-environment-value")):
            with self.assertRaises(ValueError) as caught:
                require_gms_model(DEFAULT_GMS_MODEL)
        self.assertEqual("GMS_SETTINGS_UNAVAILABLE", str(caught.exception))

    def test_historical_cli_model_mismatch_returns_nonzero_before_source_reads(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="wrong-model")), \
             patch("classet_data.candidate_intake.load_candidate_bundle") as bundle, \
             patch("classet_data.news.source_from_candidate") as source, patch("sys.stderr"):
            with self.assertRaises(SystemExit) as caught:
                main(["collect", "--candidates", "not-read.json", "--analysis-mode", "CATALOG", "--output", "not-created", "--version", "v1", "--gms-campaign-dir", directory])
            self.assertEqual(2, caught.exception.code)
            bundle.assert_not_called()
            source.assert_not_called()

    def test_failed_json_call_settles_to_provider_usage(self):
        class FailedClient:
            last_usage = USAGE

            def complete_json_with_usage(self, **kwargs):
                raise RuntimeError("invalid JSON")

        budget = GmsBudget(max_calls=4, max_estimated_credits=200)
        with tempfile.TemporaryDirectory() as directory:
            result = run_collect(FailedClient(), directory, [SOURCE_A], budget=budget)
        entry = result["gmsCalls"][0]
        self.assertEqual(entry["promptTokens"], 100)
        self.assertEqual(entry["completionTokens"], 20)
        self.assertFalse(entry["usageUnknown"])
        self.assertEqual(entry["code"], "RuntimeError")
        self.assertEqual(budget.snapshot()["calls"], 1)
        self.assertEqual(budget.snapshot()["inFlight"], 0)

    def test_ledger_records_tokens_per_purpose_without_a_budget(self):
        client = FakeClient()
        with tempfile.TemporaryDirectory() as directory:
            result = run_collect(client, directory, [SOURCE_A])
        self.assertEqual([call["purpose"] for call in result["gmsCalls"]], ["EXTRACT", "REVIEW", "TITLE_TRANSLATE", "TITLE_REVIEW"])
        for call in result["gmsCalls"]:
            self.assertEqual((call["promptTokens"], call["completionTokens"], call["cachedTokens"]), (100, 20, 30))
            self.assertAlmostEqual(call["estimatedCredits"], 100 * 0.004 + 20 * 0.01875)
            self.assertFalse(call["cacheHit"])
            self.assertEqual(call["sourceId"], "SRC-" + digest(SOURCE_A["url"].encode())[:20])
        self.assertIsNone(result["gmsBudget"])
        self.assertEqual(result["status"], "PROCESSED")
        self.assertTrue(all(call["cap"] is None for call in client.calls))

    def test_budget_refuses_second_candidate_and_stops_the_loop(self):
        client = FakeClient()
        budget = GmsBudget(max_calls=4)
        with tempfile.TemporaryDirectory() as directory:
            result = run_collect(client, directory, [SOURCE_A, SOURCE_B], budget=budget, completion_cap=200)
        self.assertEqual(len(client.calls), 4)
        self.assertTrue(all(call["cap"] == 200 for call in client.calls))
        self.assertEqual(result["status"], "BUDGET_STOPPED")
        self.assertEqual(result["processedCount"], 1)
        codes = [failure["code"] for failure in result["failures"]]
        self.assertEqual(codes, ["GMS_BUDGET_EXCEEDED"])
        self.assertEqual(result["failures"][0]["limit"], "max_calls")
        self.assertEqual(result["gmsBudget"]["calls"], 4)
        self.assertEqual(result["gmsBudget"]["stoppedBy"], "max_calls")
        self.assertEqual(result["gmsBudget"]["inFlight"], 0)
        self.assertEqual(result["gmsBudget"]["totals"]["promptTokens"], 400)
        json.dumps(result["gmsBudget"])

    def test_max_calls_one_stops_after_exactly_one_call_and_skips_remaining_candidates(self):
        client = FakeClient()
        with tempfile.TemporaryDirectory() as directory:
            result = run_collect(client, directory, [SOURCE_A, SOURCE_B], budget=GmsBudget(max_calls=1))
        self.assertEqual(len(client.calls), 1)
        self.assertEqual(result["status"], "BUDGET_STOPPED")
        self.assertEqual(result["attemptedCount"], 1)
        self.assertEqual([failure["code"] for failure in result["failures"]], ["GMS_BUDGET_EXCEEDED"])

    def test_failed_call_keeps_worst_case_and_records_bounded_code(self):
        class FailingClient(FakeClient):
            def complete_json_with_usage(self, **kwargs):
                raise RuntimeError("Authorization: Bearer secret-key body")

        budget = GmsBudget(max_calls=10)
        with tempfile.TemporaryDirectory() as directory:
            result = run_collect(FailingClient(), directory, [SOURCE_A], budget=budget)
        self.assertEqual(result["failures"][0]["code"], "RuntimeError")
        ledger = result["gmsBudget"]["ledger"]
        self.assertEqual(ledger[0]["code"], "RuntimeError")
        self.assertTrue(ledger[0]["usageUnknown"])
        self.assertGreater(ledger[0]["completionTokens"], 0)
        self.assertNotIn("secret-key", json.dumps(result))

    def test_cache_root_shares_successful_calls_across_output_dirs(self):
        with tempfile.TemporaryDirectory() as first, tempfile.TemporaryDirectory() as second, tempfile.TemporaryDirectory() as cache:
            first_client = FakeClient()
            run_collect(first_client, first, [SOURCE_A], cache_root=Path(cache))
            self.assertEqual(len(first_client.calls), 4)
            self.assertTrue((Path(cache) / "predictions").exists())
            self.assertFalse((Path(first) / "predictions").exists())
            second_client = FakeClient()
            result = run_collect(second_client, second, [SOURCE_A], cache_root=Path(cache), budget=GmsBudget(max_calls=0))
        self.assertEqual(second_client.calls, [])
        self.assertEqual(len(result["gmsCalls"]), 4)
        self.assertTrue(all(call["cacheHit"] and call["promptTokens"] == 0 for call in result["gmsCalls"]))
        self.assertEqual(result["status"], "PROCESSED")
        self.assertEqual(result["gmsBudget"]["calls"], 0)

    def test_collect_historical_writes_usage_ledger_and_marks_remaining_stories_after_budget_stop(self):
        envelope = {
            "analysisMode": "CATALOG", "requestedRange": {"start": "2024-12-03", "end": "2024-12-03"}, "intakeManifestSha256": "a" * 64,
            "candidates": [
                {"storyKey": key, "eventDate": "2024-12-03", "selection": {"rank": index, "features": {"publisherCount": 3, "articleCount": 5}}, "sourceOptions": [{"url": f"https://{key}.example/a", "domain": f"{key}.example", "title": key}]}
                for index, key in enumerate(["story-1", "story-2", "story-3"], start=1)
            ],
        }
        fetched = []

        def source_fetcher(candidate, _raw):
            fetched.append(candidate["url"])
            return {**SOURCE_A, "url": candidate["url"], "title": candidate["title"], "publisher": candidate["domain"]}

        def fake_collect(story_output, version, **kwargs):
            story_key = kwargs["cluster_id"]
            calls = [{"purpose": "EXTRACT", "promptTokens": 100, "completionTokens": 20, "cachedTokens": 0, "estimatedCredits": 0.775, "cacheHit": False}]
            if story_key == "story-2":
                return {"failures": [{"sourceId": "SRC-x", "code": "GMS_BUDGET_EXCEEDED"}], "gmsCalls": [], "status": "BUDGET_STOPPED"}
            return {"failures": [], "gmsCalls": calls, "status": "PROCESSED"}

        budget = GmsBudget(max_calls=1)
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.candidate_intake.load_candidate_bundle", return_value=(envelope, {})), \
             patch("classet_data.news.source_from_candidate", side_effect=source_fetcher), \
             patch("classet_data.news.collect", side_effect=fake_collect) as collect_mock, \
             patch("classet_data.news.finalize_for_publication", return_value=({}, {"issues": []}, REPORT)):
            result = collect_historical(Path(directory), "issues-2024.12.03-1", candidates_path=Path(directory) / "candidates.json",
                                        analysis_mode="CATALOG", budget=budget, completion_cap=300, cache_root=Path(directory) / "shared", per_day_cap=3)
            ledger = json.loads((Path(directory) / "gms-usage-ledger.json").read_text(encoding="utf-8"))
            self.assertTrue((Path(directory) / "collection-result.json").exists())
            self.assertTrue((Path(directory) / "collection-manifest.json").exists())

        self.assertEqual(result["status"], "BUDGET_STOPPED")
        self.assertEqual(fetched, ["https://story-1.example/a", "https://story-2.example/a"])
        self.assertEqual(collect_mock.call_count, 2)
        self.assertIs(collect_mock.call_args.kwargs["budget"], budget)
        self.assertEqual(collect_mock.call_args.kwargs["completion_cap"], 300)
        self.assertEqual(collect_mock.call_args.kwargs["cache_root"], Path(directory) / "shared")
        self.assertEqual([failure for failure in result["failures"] if failure["storyKey"] == "story-3"], [{"storyKey": "story-3", "code": "GMS_BUDGET_EXCEEDED"}])
        self.assertEqual(result["gmsCalls"], [{"storyKey": "story-1", "purpose": "EXTRACT", "promptTokens": 100, "completionTokens": 20, "cachedTokens": 0, "estimatedCredits": 0.775, "cacheHit": False}])
        self.assertEqual(ledger["calls"], result["gmsCalls"])
        self.assertEqual(ledger["budget"]["limits"]["maxCalls"], 1)

    def test_collect_historical_writes_ledger_without_a_budget(self):
        envelope = {"analysisMode": "CATALOG", "requestedRange": {"start": "2024-12-03", "end": "2024-12-03"}, "intakeManifestSha256": "a" * 64, "candidates": []}
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.candidate_intake.load_candidate_bundle", return_value=(envelope, {})), \
             patch("classet_data.news.finalize_for_publication", return_value=({}, {"issues": []}, REPORT)):
            result = collect_historical(Path(directory), "issues-2024.12.03-1", candidates_path=Path(directory) / "candidates.json", analysis_mode="CATALOG")
            ledger = json.loads((Path(directory) / "gms-usage-ledger.json").read_text(encoding="utf-8"))
        self.assertEqual(result["status"], "PROCESSED")
        self.assertIsNone(ledger["budget"])
        self.assertEqual(ledger["calls"], [])

    def test_historical_weak_candidate_never_fetches_or_calls_gms(self):
        envelope = {"analysisMode": "CATALOG", "requestedRange": {"start": "2024-12-03", "end": "2024-12-03"},
                    "intakeManifestSha256": "a" * 64,
                    "candidates": [{"storyKey": "weak", "eventDate": "2024-12-03",
                                    "selection": {"features": {"publisherCount": 1, "articleCount": 100}}}]}
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.candidate_intake.load_candidate_bundle", return_value=(envelope, {})), \
             patch("classet_data.news.source_from_candidate") as fetch, \
             patch("classet_data.news.collect") as collect_mock, \
             patch("classet_data.news.finalize_for_publication", return_value=({}, {"issues": []}, REPORT)):
            result = collect_historical(Path(directory), "v1", candidates_path=Path("candidates.json"), analysis_mode="CATALOG",
                                        min_publishers=3, min_articles=5)
        fetch.assert_not_called()
        collect_mock.assert_not_called()
        self.assertEqual([], result["gmsCalls"])
        self.assertEqual(0, result["costGate"]["selectedCount"])
        self.assertEqual("MAJOR_NEWS_TOO_FEW_PUBLISHERS", result["failures"][0]["code"])

    def test_cli_always_uses_a_bounded_campaign_and_configurable_rates(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.news.collect_historical", return_value={"status": "PROCESSED"}) as run, patch("builtins.print"):
            base = ["collect", "--candidates", "c.json", "--analysis-mode", "CATALOG", "--output", "out", "--version", "v1",
                    "--gms-campaign-dir", directory]
            main(base)
            self.assertEqual(8, run.call_args.kwargs["budget"].max_calls)
            self.assertEqual(1500, run.call_args.kwargs["completion_cap"])
            self.assertEqual(1, run.call_args.kwargs["min_publishers"])
            main(base + ["--max-gms-calls", "3", "--max-credits", "12.5", "--completion-cap", "400", "--gms-cache-dir", "shared-cache",
                         "--prompt-credit-per-token", "0.01", "--completion-credit-per-token", "0.02",
                         "--gms-per-day-cap", "1", "--gms-story-cap", "2"])
        budget = run.call_args.kwargs["budget"]
        self.assertIsInstance(budget, GmsBudget)
        self.assertEqual((budget.max_calls, budget.max_estimated_credits, budget.default_completion_cap), (3, 12.5, 400))
        self.assertEqual(run.call_args.kwargs["completion_cap"], 400)
        self.assertEqual(run.call_args.kwargs["cache_root"], Path("shared-cache"))
        self.assertEqual((0.01, 0.02), (budget.prompt_credit_per_token, budget.completion_credit_per_token))
        self.assertEqual(1, run.call_args.kwargs["per_day_cap"])
        self.assertEqual(2, run.call_args.kwargs["story_cap"])

    def test_legacy_cap_aliases_and_missing_campaign(self):
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.news.collect_historical", return_value={"status": "PROCESSED"}) as run, patch("builtins.print"):
            base = ["collect", "--candidates", "c.json", "--analysis-mode", "CATALOG", "--output", "out", "--version", "v1"]
            with self.assertRaises(SystemExit), patch("sys.stderr"):
                main(base)
            run.assert_not_called()
            main(base + ["--gms-campaign-dir", directory, "--per-day-cap", "1", "--story-cap", "2"])
            self.assertEqual(1, run.call_args.kwargs["per_day_cap"])
            self.assertEqual(2, run.call_args.kwargs["story_cap"])

    def test_model_mismatch_stops_before_request(self):
        client = FakeClient()
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError, "GMS_MODEL_MISMATCH"):
                run_collect(client, directory, [SOURCE_A], expected_model="gpt-5-nano")
        self.assertEqual([], client.calls)


if __name__ == "__main__":
    unittest.main()


class EventScopeGateTests(unittest.TestCase):
    def test_publishable_scopes_come_from_the_handoff_schema(self):
        self.assertEqual(PUBLISHABLE_EVENT_SCOPES, ("DAILY", "MULTI_DAY", "STRUCTURAL"))

    def test_unknown_event_scope_is_not_published_and_costs_no_review_calls(self):
        client = FakeClient()
        undecided = {**FINALIZED, "eventScope": "UNKNOWN"}
        patches = patched_collect(client)
        patches[3] = patch("classet_data.news.finalize_and_validate", return_value=(undecided, []))
        for item in patches:
            item.start()
        try:
            with tempfile.TemporaryDirectory() as directory:
                result = collect(Path(directory), "v1", limit=5, candidates=[candidate(SOURCE_A)], prepared_sources={SOURCE_A["url"]: SOURCE_A})
        finally:
            for item in patches:
                item.stop()
        self.assertEqual([{"sourceId": "SRC-" + digest(SOURCE_A["url"].encode())[:20], "code": "EVENT_SCOPE_UNKNOWN", "eventScope": "UNKNOWN"}], result["failures"])
        self.assertEqual(1, len(client.calls))  # extraction only; no review, translation or title review
        self.assertEqual([], result["issues"])

    def test_settled_event_scope_still_publishes(self):
        client = FakeClient()
        with tempfile.TemporaryDirectory() as directory:
            result = run_collect(client, directory, [SOURCE_A])
        self.assertEqual([], [item for item in result["failures"] if item["code"] == "EVENT_SCOPE_UNKNOWN"])
        self.assertEqual(4, len(client.calls))

import copy
from datetime import datetime, timezone
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from classet_data.news import failure_code_counts, publication_time, to_draft, collect, collect_historical
from classet_data.network import public_url, FetchError
from classet_data.source_classification import classify_source_type
from classet_news.validation import validate_issue


class NewsTests(unittest.TestCase):
    def test_failure_code_counts_preserve_each_terminal_gate(self):
        self.assertEqual(
            {"NEEDS_REVIEW": 2, "SEMANTIC_REVIEW_FAILED": 1},
            failure_code_counts([
                {"code": "NEEDS_REVIEW"},
                {"code": "SEMANTIC_REVIEW_FAILED"},
                {"code": "NEEDS_REVIEW", "details": ["title"]},
            ]),
        )

    def test_source_type_is_a_conservative_domain_classification(self):
        self.assertEqual("OFFICIAL", classify_source_type("https://www.bok.or.kr/portal/main/main.do"))
        self.assertEqual("OFFICIAL", classify_source_type("https://www.federalreserve.gov/monetarypolicy.htm"))
        self.assertEqual("RESEARCH", classify_source_type("https://www.nber.org/papers/w12345"))
        self.assertEqual("RESEARCH", classify_source_type("https://www.kiep.go.kr/research"))
        self.assertEqual("PRESS", classify_source_type("https://www.reuters.com/world/"))
        self.assertEqual("PRESS", classify_source_type("https://not-who.int/news"))

    def test_observation_and_modified_times_never_substitute_publication(self):
        with self.assertRaises(ValueError):
            publication_time('<meta property="article:modified_time" content="2024-08-05T10:00:00Z">')
        with self.assertRaises(ValueError):
            publication_time('<meta property="article:published_time" content="2024-08-05">')
        self.assertEqual(publication_time('<meta property="article:published_time" content="2024-08-05T10:00:00+09:00">'), "2024-08-05T01:00:00Z")

    def test_multiple_same_source_quotes_keep_all_evidence(self):
        source = {"sourceId": "s", "publisher": "p", "title": "금리 발표", "url": "https://example.org/news",
                  "publishedAt": "2024-08-05T00:00:00Z", "sourceType": "PRESS", "content": "The bank announced rates. More details here. Rates were kept unchanged."}
        output = {"eventStartDate": "2024-08-05", "eventEndDate": "2024-08-05", "eventType": "MONETARY_POLICY", "eventScope": "DAILY",
                  "economicChannels": ["INTEREST_RATE"], "primaryChannel": "INTEREST_RATE", "decision": "PUBLISH_CANDIDATE",
                  "confidence": .9, "uncertainties": ["다른 요인이 작용할 수 있습니다."],
                  "reportedFactDrafts": [{"text": "금리를 동결했습니다.", "evidence": [
                      {"sourceId": "s", "quote": "The bank announced rates."}, {"sourceId": "s", "quote": "Rates were kept unchanged."}]}]}
        draft = to_draft(source, output)
        self.assertEqual(validate_issue(draft, datetime.now(timezone.utc)), [])
        self.assertEqual(len(draft["confirmedFacts"][0]["evidence"]), 1)
        for evidence in output["reportedFactDrafts"][0]["evidence"]:
            self.assertIn(evidence["quote"], draft["confirmedFacts"][0]["evidence"][0]["quote"])

    def test_duplicate_model_channels_collapse_to_one_in_the_draft(self):
        source = {"sourceId": "s", "publisher": "p", "title": "관세 발표", "url": "https://example.org/tariff",
                  "publishedAt": "2025-08-05T00:00:00Z", "sourceType": "PRESS", "content": "Tariffs were announced."}
        output = {"eventStartDate": "2025-08-05", "eventEndDate": "2025-08-05", "eventType": "TRADE_POLICY", "eventScope": "DAILY",
                  "economicChannels": ["TRADE", "TRADE", "FX"], "primaryChannel": "TRADE", "decision": "PUBLISH_CANDIDATE",
                  "confidence": .8, "uncertainties": [],
                  "reportedFactDrafts": [{"text": "관세가 발표됐다.", "evidence": [{"sourceId": "s", "quote": "Tariffs were announced."}]}]}
        draft = to_draft(source, output)
        # The handoff schema requires unique macroVariables; order of first occurrences is kept.
        self.assertEqual(["TRADE", "FX"], draft["macroVariables"])
        self.assertEqual(["TRADE", "FX"], draft["economicBridge"]["channels"])
        self.assertEqual(["TRADE", "TRADE", "FX"], output["economicChannels"], "the model output itself is not mutated")

    def test_local_source_addresses_blocked(self):
        with self.assertRaises(FetchError):
            public_url("file:///etc/passwd")
        with patch("classet_data.network.socket.getaddrinfo", return_value=[(2,1,6,"",("127.0.0.1",80))]):
            with self.assertRaises(FetchError):
                public_url("http://example.org")

    def test_missing_model_configuration_retains_current_candidates_without_snapshot(self):
        with tempfile.TemporaryDirectory() as directory, patch("classet_data.news.collect_candidates", return_value={"candidates": [{"title": "real candidate"}]}), patch("classet_data.news.GMSSettings", side_effect=ValueError):
            result = collect(Path(directory), "v1")
        self.assertEqual(result["candidateCount"], 1)
        self.assertEqual(result["status"], "EXTRACTION_UNAVAILABLE")
        self.assertIsNone(result["issueDataVersion"])
        self.assertNotIn("snapshot", result)

    def test_successful_zero_candidate_collection_publishes_empty_without_model_call(self):
        with tempfile.TemporaryDirectory() as directory, patch("classet_data.news.collect_candidates", return_value={"candidates": []}), patch("classet_data.news.GMSSettings", side_effect=AssertionError("must not need a key")):
            result = collect(Path(directory), "empty.v1")
        self.assertEqual(result["status"], "PROCESSED")
        self.assertEqual(result["snapshot"]["issues"], [])

    def test_historical_source_attempt_preserves_fetch_codes_and_tries_fallback(self):
        envelope = {
            "analysisMode": "CATALOG", "requestedRange": {"start": "2024-12-03", "end": "2024-12-03"},
            "intakeManifestSha256": "a" * 64,
            "candidates": [{
                "storyKey": "story-1", "eventDate": "2024-12-03",
                "selection": {"rank": 1, "features": {"publisherCount": 3, "articleCount": 5}},
                "sourceOptions": [
                    {"url": "https://blocked.example/article", "domain": "blocked.example", "title": "Blocked"},
                    {"url": "https://fallback.example/article", "domain": "fallback.example", "title": "Fallback"},
                ],
            }],
        }
        selected_source = {
            "sourceId": "SRC-fallback", "url": "https://fallback.example/article", "title": "Fallback",
            "publisher": "fallback.example", "publishedAt": "2024-12-03T00:00:00Z", "sourceType": "PRESS", "content": "body",
        }

        report = {"semanticDeduplication": {}}
        for fetch_code in ("SOURCE_HTTP_403", "SOURCE_HTTP_429", "SOURCE_CONNECTION_FAILED"):
            with self.subTest(fetch_code=fetch_code):
                def source_fetcher(candidate, _raw):
                    if candidate["url"] == "https://blocked.example/article":
                        raise FetchError(fetch_code)
                    return selected_source

                with tempfile.TemporaryDirectory() as directory, \
                     patch("classet_data.candidate_intake.load_candidate_bundle", return_value=(envelope, {})), \
                     patch("classet_data.news.source_from_candidate", side_effect=source_fetcher), \
                     patch("classet_data.news.collect", return_value={"failures": []}), \
                     patch("classet_data.news.finalize_for_publication", return_value=({}, {"issues": []}, report)):
                    result = collect_historical(Path(directory), "issues-2024.12.03-1", candidates_path=Path(directory) / "candidates.json", analysis_mode="CATALOG")

                self.assertEqual("FetchError", result["sourceAttempts"][0]["code"])
                self.assertEqual(fetch_code, result["sourceAttempts"][0]["fetchCode"])
                self.assertEqual("SELECTED", result["sourceAttempts"][1]["code"])

    def test_publish_candidate_without_a_resolved_event_scope_is_dropped(self):
        source = {"sourceId": "SRC-a", "sourceType": "PRESS", "publisher": "a.example", "title": "OPEC+ extends output cuts",
                  "url": "https://a.example/1", "publishedAt": "2024-12-05T00:00:00Z", "language": "en",
                  "contentStatus": "AVAILABLE", "content": "OPEC+ extended output cuts. " * 20}
        finalized = {"decision": "PUBLISH_CANDIDATE", "eventScope": "UNKNOWN",
                     "eventStartDate": "2024-12-05", "eventEndDate": "2024-12-05",
                     "reportedFactDrafts": [{"text": "감산을 연장했습니다.", "evidence": [{"sourceId": "SRC-a", "quote": "OPEC+ extended output cuts."}]}]}
        report = {"semanticDeduplication": {}, "rejectedCount": 0, "rejected": []}
        with tempfile.TemporaryDirectory() as directory, \
             patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="test-model")), \
             patch("classet_data.news.GMSClient"), \
             patch("classet_data.news.validate_relevance_input", return_value=[]), \
             patch("classet_data.news._gms_call", return_value={"rawExtraction": True}), \
             patch("classet_data.news.finalize_and_validate", return_value=(finalized, [])), \
             patch("classet_data.news.to_draft", side_effect=AssertionError("범위가 정해지지 않은 이슈는 초안으로 만들지 않는다")), \
             patch("classet_data.news.finalize_for_publication", return_value=({"issues": []}, {"issues": []}, report)):
            result = collect(Path(directory), "issues-2024.12.08-1", limit=5,
                             candidates=[{"url": source["url"], "title": source["title"], "domain": source["publisher"]}],
                             prepared_sources={source["url"]: source})
        self.assertEqual(["EVENT_SCOPE_UNKNOWN"], [failure["code"] for failure in result["failures"]])
        self.assertEqual(0, result["publishedCount"])


if __name__ == "__main__":
    unittest.main()

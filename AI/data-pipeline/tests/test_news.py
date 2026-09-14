import copy
from datetime import datetime, timezone
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from classet_data.news import publication_time, to_draft, collect
from classet_data.network import public_url, FetchError
from classet_data.source_classification import classify_source_type
from classet_news.validation import validate_issue


class NewsTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()

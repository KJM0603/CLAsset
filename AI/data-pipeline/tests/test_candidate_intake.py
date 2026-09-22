import json
from hashlib import sha256
from pathlib import Path
import tempfile
import unittest

from classet_data.candidate_intake import CandidateIntakeError, create_candidates, load_candidate_bundle, load_export
from classet_spark.intake_export import IntakeExportError, export_intake
from classet_spark.intake_export import canonical_record_bytes as spark_canonical_record_bytes
from classet_data.candidate_intake import canonical_record_bytes as intake_canonical_record_bytes


def cluster(story_key="story-1", title="Trade shock", spark_rank=None, event_date="2024-12-03"):
    row = {
        "storyKey": story_key, "eventDate": event_date, "streams": ["ENGLISH"], "koreaScopes": ["GLOBAL"],
        "candidateReasons": ["GLOBAL_TRANSMISSION"], "transmissionChannels": ["TRADE_EXPORT"], "burstThemes": [],
        "burstEvidence": "NOT_CONFIRMED", "baselineDaysMax": 7, "articleCount": 5, "publisherCount": 3,
        "maxCandidateScore": 38,
        "sourceOptions": [{
            "url": "https://www.cnbc.com/trade", "canonicalUrl": "https://www.cnbc.com/trade", "domain": "cnbc.com",
            "title": title, "observedAt": "2024-12-03T00:00:00Z", "sourceLanguage": "eng", "candidateScore": 38,
            "isTrustedDomain": True, "sourceArchive": "fixture.zip", "sourceChecksum": "fixture",
        }],
    }
    if spark_rank is not None:
        row["sparkRank"] = spark_rank
    return row


class CandidateIntakeTests(unittest.TestCase):
    def export(self, root: Path):
        return export_intake(
            [cluster()], root / "export", run_id="fixture", filter_rule_version="policy", cluster_version="cluster",
            scope_rule_version="scope", candidate_rule_version="candidate-score-v1", burst_threshold_version="burst",
            writer_mode="DRIVER_LOCAL",
        )

    def test_round_trip_is_verified_and_candidate_has_full_entry_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.export(root)
            result = create_candidates(root / "export", root / "intake", analysis_mode="CATALOG", start="2024-12-03", end="2024-12-03", market_context=None, limit=5, per_day_cap=5)
            envelope, manifest = load_candidate_bundle(root / "intake" / "candidates.json")
            self.assertEqual(1, result["selectedCount"])
            self.assertEqual("story-1", envelope["candidates"][0]["storyKey"])
            self.assertEqual(envelope["candidates"][0]["candidateEntrySha256"], manifest["selected"][0]["candidateEntrySha256"])

    def test_export_is_bounded_driver_mode_and_records_population(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest = self.export(root)
            self.assertEqual("DRIVER_LOCAL", manifest["writerMode"])
            self.assertEqual("ALL_RANKED_CLUSTERS", manifest["exportPopulation"])
            with self.assertRaisesRegex(IntakeExportError, "INTAKE_EXPORT_WRITER_UNSUPPORTED"):
                export_intake(
                    [cluster()], root / "unsupported", run_id="fixture", filter_rule_version="policy",
                    cluster_version="cluster", scope_rule_version="scope", candidate_rule_version="candidate-score-v1",
                    burst_threshold_version="burst", writer_mode="SPARK_DISTRIBUTED",
                )

    def test_export_limit_fails_without_completing_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaisesRegex(IntakeExportError, "INTAKE_EXPORT_LIMIT_EXCEEDED"):
                export_intake(
                    [cluster("story-1"), cluster("story-2")], root / "limited", run_id="fixture",
                    filter_rule_version="policy", cluster_version="cluster", scope_rule_version="scope",
                    candidate_rule_version="candidate-score-v1", burst_threshold_version="burst",
                    writer_mode="DRIVER_LOCAL", driver_local_max_records=1,
                )
            self.assertFalse((root / "limited").exists())

    def test_reader_rejects_manifest_over_limit_before_loading_jsonl(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.export(root)
            manifest_path = root / "export" / "completion-manifest.json"
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["recordCount"] = 50_001
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
            with self.assertRaisesRegex(CandidateIntakeError, "INTAKE_EXPORT_LIMIT_EXCEEDED"):
                load_export(root / "export")

    def test_tampered_title_is_rejected_before_collection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.export(root)
            create_candidates(root / "export", root / "intake", analysis_mode="CATALOG", start="2024-12-03", end="2024-12-03", market_context=None, limit=5, per_day_cap=5)
            path = root / "intake" / "candidates.json"
            payload = json.loads(path.read_text(encoding="utf-8"))
            payload["candidates"][0]["sourceOptions"][0]["title"] = "tampered"
            path.write_text(json.dumps(payload), encoding="utf-8")
            with self.assertRaisesRegex(CandidateIntakeError, "CANDIDATES_MANIFEST_MISMATCH"):
                load_candidate_bundle(path)

    def test_major_news_volume_is_rejected_in_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            row = cluster()
            row.update(publisherCount=1, articleCount=100)
            export_intake([row], root / "export", run_id="fixture", filter_rule_version="policy",
                          cluster_version="cluster", scope_rule_version="scope", candidate_rule_version="candidate-score-v1",
                          burst_threshold_version="burst", writer_mode="DRIVER_LOCAL")
            result = create_candidates(root / "export", root / "intake", analysis_mode="CATALOG",
                                       start="2024-12-03", end="2024-12-03", market_context=None, limit=5, per_day_cap=5,
                                       min_publishers=3, min_articles=5)
            self.assertEqual(0, result["selectedCount"])
            _, manifest = load_candidate_bundle(root / "intake" / "candidates.json")
            self.assertEqual("MAJOR_NEWS_TOO_FEW_PUBLISHERS", manifest["skipped"][0]["code"])
            self.assertEqual(3, manifest["arguments"]["minPublishers"])

    def test_spark_date_rank_controls_gms_order(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            export_intake(
                [cluster("story-2", "Second", spark_rank=2), cluster("story-1", "First", spark_rank=1)],
                root / "export", run_id="fixture", filter_rule_version="policy", cluster_version="cluster",
                scope_rule_version="scope", candidate_rule_version="candidate-score-v1", burst_threshold_version="burst",
                ranking_policy_version="korea-date-candidate-score-v1", writer_mode="DRIVER_LOCAL",
            )
            result = create_candidates(
                root / "export", root / "intake", analysis_mode="CATALOG", start="2024-12-03", end="2024-12-03",
                market_context=None, limit=5, per_day_cap=5,
            )
            envelope, manifest = load_candidate_bundle(root / "intake" / "candidates.json")
            self.assertEqual(2, result["selectedCount"])
            self.assertEqual(["story-1", "story-2"], [item["storyKey"] for item in envelope["candidates"]])
            self.assertEqual([1, 2], [item["scoreRank"] for item in manifest["selected"]])
            self.assertEqual("SPARK_DATE_RANK", manifest["arguments"]["rankSource"])

    def test_spark_date_rank_round_robins_across_dates_before_next_rank(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            export_intake(
                [
                    cluster("d1-r2", "D1 second", spark_rank=2, event_date="2024-12-03"),
                    cluster("d2-r1", "D2 first", spark_rank=1, event_date="2024-12-04"),
                    cluster("d1-r1", "D1 first", spark_rank=1, event_date="2024-12-03"),
                    cluster("d2-r2", "D2 second", spark_rank=2, event_date="2024-12-04"),
                ],
                root / "export", run_id="fixture", filter_rule_version="policy", cluster_version="cluster",
                scope_rule_version="scope", candidate_rule_version="candidate-score-v1", burst_threshold_version="burst",
                ranking_policy_version="korea-date-candidate-score-v1", writer_mode="DRIVER_LOCAL",
            )
            create_candidates(
                root / "export", root / "intake", analysis_mode="CATALOG", start="2024-12-03", end="2024-12-04",
                market_context=None, limit=3, per_day_cap=2,
            )
            envelope, manifest = load_candidate_bundle(root / "intake" / "candidates.json")
            self.assertEqual(["d1-r1", "d2-r1", "d1-r2"], [item["storyKey"] for item in envelope["candidates"]])
            self.assertEqual([1, 1, 2], [item["scoreRank"] for item in manifest["selected"]])

    def test_writer_and_reader_share_the_golden_canonical_vector(self):
        fixture = Path(__file__).resolve().parents[2] / "fixtures" / "canonical-json-vectors.json"
        vector = json.loads(fixture.read_text(encoding="utf-8"))["vectors"][0]
        self.assertEqual(vector["sha256"], sha256(spark_canonical_record_bytes(vector["input"])).hexdigest())
        self.assertEqual(vector["sha256"], sha256(intake_canonical_record_bytes(vector["input"])).hexdigest())


if __name__ == "__main__":
    unittest.main()


class UnsafeSourceUrlTests(unittest.TestCase):
    def test_credential_looking_query_is_skipped_before_gms(self):
        row = cluster(story_key="story-key")
        row["sourceOptions"] = [{
            **row["sourceOptions"][0], "domain": "viva100.com",
            "url": "https://www.viva100.com/main/view.php?key=20230302010000682",
            "canonicalUrl": "https://www.viva100.com/main/view.php?key=20230302010000682",
        }]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            export_intake(
                [row, cluster()], root / "export", run_id="fixture", filter_rule_version="policy", cluster_version="cluster",
                scope_rule_version="scope", candidate_rule_version="candidate-score-v1", burst_threshold_version="burst",
                writer_mode="DRIVER_LOCAL",
            )
            result = create_candidates(root / "export", root / "intake", analysis_mode="CATALOG", start="2024-12-03", end="2024-12-03", market_context=None, limit=5, per_day_cap=5)
            self.assertEqual(1, result["selectedCount"])
            self.assertEqual([{"storyKey": "story-key", "code": "UNSAFE_SOURCE_URL"}], result["skipped"])

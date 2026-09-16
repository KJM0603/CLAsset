"""Paired validation (S15P21A607-167): population, sampling, old-system re-evaluation, pre-run checks, statistics."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest

from classet_data import paired_validation as pv
from classet_data.storage import digest, write_json

TOOLS = Path(__file__).resolve().parents[1] / "tools"
sys.path.insert(0, str(TOOLS))

CONTENT = ('Tariffs announced on September 25, effective October 1. Officials said exporters were notified the same day. '
           'Markets fell 1.2 percent after the news.')
QUOTE = 'Tariffs announced on September 25, effective October 1.'


def raw_v28(confidence=0.9, quote=QUOTE, status='OFFICIALLY_ANNOUNCED'):
    return {'clusterIntegrity': 'SINGLE_EVENT', 'eventType': 'TRADE_POLICY', 'eventStatus': status, 'confidence': confidence,
            'eventStartDate': '2024-11-26', 'eventEndDate': None, 'dateBasis': 'EXPLICIT_SOURCE_DATE', 'eventScope': 'DAILY', 'sourceTiming': 'DURING_EVENT',
            'primaryChannel': 'TRADE', 'economicChannels': ['TRADE'], 'economicRelevance': 'HIGH', 'marketScope': 'BROAD_MARKET', 'causalEvidence': 'WEAK',
            'periodImportance': 'UNKNOWN', 'marketStressEvidence': {'indexMovePct': None, 'stabilizerTriggered': False, 'crossMarketStress': False, 'crisisLanguage': False},
            'reportedFactDrafts': [{'text': '관세 부과를 발표했다.', 'evidence': [{'sourceId': None, 'quote': quote}]}],
            'reportedMarketReactions': [], 'uncertainties': [], 'extractionReasons': ['공식 발표']}


STORIES = [
    # storyKey, url, eventDate, language, old outcome, confidence, quote ok?, repair fixes?
    ("story-pub1", "https://a.example/pub1", "2024-11-26", "eng", "PUBLISHED", 0.9, True, None),
    ("story-pub2", "https://a.example/pub2", "2024-11-27", "kor", "PUBLISHED", 0.85, True, None),
    ("story-pre1", "https://a.example/pre1", "2024-11-27", "eng", "PUBLISHED_PREPATCH_ONLY", 0.9, True, None),
    ("story-rej1", "https://a.example/rej1", "2024-11-28", "eng", "REJECT", 0.3, True, None),
    ("story-rej2", "https://a.example/rej2", "2024-11-28", "eng", "REJECT", 0.4, True, None),
    ("story-nr1", "https://a.example/nr1", "2024-11-29", "eng", "NEEDS_REVIEW", 0.7, True, None),
    ("story-ci1", "https://a.example/ci1", "2024-11-30", "eng", "MODEL_CONTRACT_INVALID", 0.9, False, False),
    ("story-rep1", "https://a.example/rep1", "2024-11-30", "eng", "REJECT", 0.3, False, True),  # repaired then rejected
    ("story-sr1", "https://a.example/sr1", "2024-12-01", "eng", "SEMANTIC_REVIEW_FAILED", 0.9, True, None),
]


def build_server_root(root: Path) -> None:
    candidates, attempts, failures, drafts, drafts_pre = [], [], [], [], []
    for index, (key, url, day, lang, outcome, confidence, quote_ok, repair_fixes) in enumerate(STORIES, start=1):
        candidates.append({"storyKey": key, "eventDate": day, "candidateSource": "SPARK_INTAKE",
                           "sourceOptions": [{"url": url, "canonicalUrl": url, "domain": "a.example", "title": f"Title {key}", "sourceLanguage": lang}],
                           "selection": {"rank": index}})
        sid = pv.source_id_for(url)
        attempts.append({"storyKey": key, "attemptIndex": 1, "sourceId": sid, "code": "SELECTED"})
        source = {"sourceId": sid, "sourceType": "PRESS", "publisher": "a.example", "title": f"Title {key}", "url": url,
                  "publishedAt": "2024-11-26T01:00:00Z", "language": lang if lang != "eng" else "en", "contentStatus": "AVAILABLE", "content": CONTENT}
        payload = {"clusterId": key, "marketTimezone": "Asia/Seoul", "analysisMode": "CATALOG", "sources": [source]}
        raw = raw_v28(confidence, QUOTE if quote_ok else "Not in the article at all.")
        raw["reportedFactDrafts"][0]["evidence"][0]["sourceId"] = sid
        story_dir = root / "news" / "stories" / key
        write_json(story_dir / "predictions" / f"pred{index}.json", {"input": payload, "rawOutput": raw, "model": "gpt-5.4-nano", "promptSha256": "x", "schemaSha256": "y"})
        if repair_fixes is not None:
            repaired = copy.deepcopy(raw)
            if repair_fixes:
                repaired["reportedFactDrafts"][0]["evidence"][0]["quote"] = QUOTE
            write_json(story_dir / "repairs" / f"rep{index}.json", {"input": payload, "rawOutput": repaired, "originalPrediction": f"/srv/news/stories/{key}/predictions/pred{index}.json", "model": "gpt-5.4-nano"})
        if outcome == "PUBLISHED":
            issue = {"issueId": index, "title": f"Title {key}", "eventScope": "DAILY", "selection": {"sparkStoryKey": key}}
            drafts.append(issue); drafts_pre.append(issue)
        elif outcome == "PUBLISHED_PREPATCH_ONLY":
            drafts_pre.append({"issueId": index, "title": f"Title {key}", "eventScope": "UNKNOWN", "selection": {"sparkStoryKey": key}})
            failures.append({"storyKey": key, "sourceId": sid, "code": "EVENT_SCOPE_UNKNOWN"})
        else:
            failures.append({"storyKey": key, "sourceId": sid, "code": outcome})
    # one story whose fetch failed: not in the population
    candidates.append({"storyKey": "story-fetchfail", "eventDate": "2024-12-02", "candidateSource": "SPARK_INTAKE",
                       "sourceOptions": [{"url": "https://a.example/ff", "canonicalUrl": "https://a.example/ff", "domain": "a.example", "title": "ff", "sourceLanguage": "eng"}],
                       "selection": {"rank": 99}})
    attempts.append({"storyKey": "story-fetchfail", "attemptIndex": 1, "sourceId": pv.source_id_for("https://a.example/ff"), "code": "FetchError"})
    failures.append({"storyKey": "story-fetchfail", "code": "FetchError"})
    write_json(root / "candidates" / "candidates.json", {"schemaVersion": "news-candidates.v1", "analysisMode": "CATALOG",
                                                          "requestedRange": {"start": "2024-11-25", "end": "2024-12-08"}, "candidates": candidates})
    write_json(root / "news" / "collection-result.json", {"status": "PROCESSED", "candidateCount": len(candidates), "publishedCount": len(drafts),
                                                          "failures": failures, "sourceAttempts": attempts})
    write_json(root / "news" / "drafts.json", {"issues": drafts})
    write_json(root / "news" / "drafts-prepatch.json", {"issues": drafts_pre})


class PopulationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "S15P21A607-167"
        build_server_root(self.root)
        self.population = pv.load_population(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def test_population_is_the_fetched_stories_with_old_outcomes_and_layers(self):
        counts = self.population["counts"]
        self.assertEqual(counts["candidateCount"], 10)
        self.assertEqual(counts["populationSize"], 9)  # fetch failure excluded
        self.assertEqual(counts["byOutcome"], {"MODEL_CONTRACT_INVALID": 1, "NEEDS_REVIEW": 1, "PUBLISHED": 2, "PUBLISHED_PREPATCH_ONLY": 1, "REJECT": 3, "SEMANTIC_REVIEW_FAILED": 1})
        self.assertEqual(counts["byLayer"], {"FAILURE": 2, "POLICY": 4, "PUBLISHED": 3})
        by_key = {s["storyKey"]: s for s in self.population["stories"]}
        self.assertEqual(by_key["story-pre1"]["oldOutcome"], "PUBLISHED_PREPATCH_ONLY")
        self.assertEqual(by_key["story-pre1"]["finalFailureCode"], "EVENT_SCOPE_UNKNOWN")
        self.assertTrue(by_key["story-rep1"]["repairPath"].endswith("rep8.json"))
        self.assertIsNone(by_key["story-pub1"]["repairPath"])
        self.assertEqual(by_key["story-pub1"]["contentSha256"], digest(CONTENT.encode()))
        self.assertEqual(len(self.population["populationSha256"]), 64)

    def test_old_system_reevaluation_uses_repair_when_first_pass_fails(self):
        by_key = {s["storyKey"]: s for s in self.population["stories"]}
        pub = pv.evaluate_old_system(self.root, by_key["story-pub1"])
        self.assertEqual((pub["decision"], pub["repaired"], pub["firstPassErrors"]), ("PUBLISH_CANDIDATE", False, []))
        self.assertEqual(pub["facts"][0]["quotes"], [QUOTE])
        repaired = pv.evaluate_old_system(self.root, by_key["story-rep1"])
        self.assertEqual((repaired["decision"], repaired["repaired"]), ("REJECT", True))
        self.assertTrue(repaired["firstPassErrors"][0].startswith("QUOTE_NOT_FOUND"))
        invalid = pv.evaluate_old_system(self.root, by_key["story-ci1"])
        self.assertIsNone(invalid["decision"])
        self.assertTrue(invalid["errors"][0].startswith("QUOTE_NOT_FOUND"))
        source = pv.old_source(self.root, by_key["story-pub1"])
        self.assertEqual(source["content"], CONTENT)
        by_key["story-pub1"]["contentSha256"] = "0" * 64
        with self.assertRaises(ValueError):
            pv.old_source(self.root, by_key["story-pub1"])


class SamplingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "S15P21A607-167"
        build_server_root(self.root)
        self.population = pv.load_population(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def test_samples_are_deterministic_and_stratified_layers_follow_the_plan(self):
        first = pv.select_samples(self.population, seed="s", random_size=3, reserve_to=6, policy_size=2, failure_size=2)
        second = pv.select_samples(self.population, seed="s", random_size=3, reserve_to=6, policy_size=2, failure_size=2)
        self.assertEqual([s["storyKey"] for s in first["randomSample"]], [s["storyKey"] for s in second["randomSample"]])
        self.assertEqual(first["manifestSha256"], second["manifestSha256"])
        other = pv.select_samples(self.population, seed="t", random_size=3, reserve_to=6, policy_size=2, failure_size=2)
        self.assertNotEqual(first["manifestSha256"], other["manifestSha256"])
        self.assertEqual([s["tier"] for s in first["randomSample"]], ["PILOT"] * 3 + ["RESERVE"] * 3)
        self.assertEqual([s["position"] for s in first["randomSample"]], [1, 2, 3, 4, 5, 6])
        published = first["stratified"]["published"]
        self.assertEqual(sorted(s["storyKey"] for s in published), ["story-pre1", "story-pub1", "story-pub2"])  # all of the layer
        self.assertEqual([s["prepatchOnly"] for s in sorted(published, key=lambda s: s["storyKey"])], [True, False, False])
        self.assertTrue(all(s["oldLayer"] == "POLICY" for s in first["stratified"]["policy"]))
        self.assertTrue(all(s["oldLayer"] == "FAILURE" for s in first["stratified"]["failure"]))
        self.assertEqual(first["sizes"], {"randomPilot": 3, "randomReserveTo": 6, "published": 3, "policy": 2, "failure": 2})
        pv.verify_manifest(first, first["manifestSha256"], self.population)
        tampered = copy.deepcopy(first)
        tampered["randomSample"][0]["storyKey"] = "story-rej2"
        with self.assertRaises(ValueError):
            pv.verify_manifest(tampered, first["manifestSha256"])
        with self.assertRaises(ValueError):
            pv.verify_manifest(first, "deadbeef")

    def test_manifest_stories_flags_random_and_stratified_membership(self):
        manifest = pv.select_samples(self.population, seed="s", random_size=3, reserve_to=6, policy_size=2, failure_size=2)
        stories = pv.manifest_stories(manifest, "all")
        keys = {s["storyKey"]: s for s in stories}
        self.assertEqual(len(stories), len({s["storyKey"] for s in stories}))  # overlap runs once
        for story in stories:
            self.assertEqual(story["extractOnly"], not story["inRandom"])
        random_only = pv.manifest_stories(manifest, "random")
        self.assertEqual(len(random_only), 3)
        self.assertTrue(all(s["inRandom"] for s in random_only))
        with_reserve = pv.manifest_stories(manifest, "random", tiers=("PILOT", "RESERVE"))
        self.assertEqual(len(with_reserve), 6)
        for key in manifest["overlap"]:
            self.assertTrue(keys[key]["inRandom"] and keys[key]["inStratified"])


class PreRunCheckTests(unittest.TestCase):
    def test_required_settings_reject_code_defaults(self):
        problems = pv.check_required_settings(expected_model="gpt-5-nano", reasoning_effort=None, completion_cap=1500, prompt_rate=0.004,
                                              completion_rate=0.01875, campaign_max_credits=200, max_credits=200, max_gms_calls=8,
                                              expected_max_calls=300, estimated_credits=1000)
        joined = "\n".join(problems)
        for needle in ("gms-reasoning-effort", "completion-cap", "credit rates", "gms-campaign-max-credits 200", "max-credits 200", "max-gms-calls 8"):
            self.assertIn(needle, joined)

    def test_required_settings_accept_the_validation_command(self):
        problems = pv.check_required_settings(expected_model="gpt-5-nano", reasoning_effort="low", completion_cap=4000, prompt_rate=0.0005,
                                              completion_rate=0.004, campaign_max_credits=2000, max_credits=2000, max_gms_calls=500,
                                              expected_max_calls=300, estimated_credits=1000)
        self.assertEqual(problems, [])
        over = pv.check_required_settings(expected_model="gpt-5-nano", reasoning_effort="low", completion_cap=4000, prompt_rate=0.0005,
                                          completion_rate=0.004, campaign_max_credits=5000, max_credits=5000, max_gms_calls=500,
                                          expected_max_calls=300, estimated_credits=1000)
        self.assertEqual(len(over), 1)
        self.assertIn("must not exceed 2000", over[0])

    def test_estimate_counts_calls_by_sample_membership(self):
        stories = [{"inRandom": True}] * 40 + [{"inRandom": False}] * 52
        estimate = pv.estimate_calls_and_credits(stories, prompt_chars=40_000, completion_cap=4000, prompt_rate=0.0005, completion_rate=0.004)
        self.assertEqual(estimate["expectedMaxCalls"], 40 * 5 + 52 * 2)
        self.assertEqual(estimate["worstCaseReservationPerCall"], 26.0)  # 20k tokens * 0.0005 + 4000 * 0.004
        self.assertGreater(estimate["estimatedCredits"], 900)
        self.assertLess(estimate["estimatedCredits"], 1200)


class StatisticsAndRulesTests(unittest.TestCase):
    def test_clopper_pearson_matches_known_values(self):
        lower, upper = pv.clopper_pearson(0, 40)
        self.assertEqual(lower, 0.0)
        self.assertAlmostEqual(upper, 0.0881, places=3)  # 1 - 0.025**(1/40)
        lower, upper = pv.clopper_pearson(2, 40)
        self.assertAlmostEqual(lower, 0.0061, places=3)
        self.assertAlmostEqual(upper, 0.1692, places=3)
        lower, upper = pv.clopper_pearson(40, 40)
        self.assertEqual(upper, 1.0)
        self.assertAlmostEqual(lower, 0.9119, places=3)

    def test_zero_published_never_reports_a_cost_per_published(self):
        block = pv.publish_rate_block(0, 40, 336.0)
        self.assertEqual(block["costPerPublished"], "산출 불가")
        self.assertEqual(block["costPerAttempt"], 8.4)
        self.assertAlmostEqual(block["optimisticFloorNotCostPerPublished"], 336.0 / block["ci95"][1], delta=2.0)  # ci95 is rounded to 4 places
        self.assertFalse(block["censored"])
        block = pv.publish_rate_block(2, 40, 400.0, censored_pending=3)
        self.assertEqual(block["costPerPublished"], 200.0)
        self.assertTrue(block["censored"])
        self.assertNotIn("optimisticFloorNotCostPerPublished", block)

    def test_transition_matrix(self):
        matrix = pv.transition_matrix([("REJECT", "REJECT"), ("REJECT", "NEEDS_REVIEW"), ("PUBLISH_CANDIDATE", "PUBLISH_CANDIDATE"), (None, "REJECT")])
        self.assertEqual(matrix, {"None": {"REJECT": 1}, "PUBLISH_CANDIDATE": {"PUBLISH_CANDIDATE": 1}, "REJECT": {"NEEDS_REVIEW": 1, "REJECT": 1}})


class ToolsEndToEndTests(unittest.TestCase):
    """Selector -> runner dry-run -> old-only review sheet -> report, all without GMS."""

    def test_dry_run_refuses_defaults_and_accepts_required_settings(self):
        import select_paired_samples, run_paired_extraction, build_paired_review_sheet, report_paired_run

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "S15P21A607-167"
            build_server_root(root)
            out = Path(directory) / "sample"
            self.assertEqual(0, select_paired_samples.main(["--server-root", str(root), "--output", str(out), "--seed", "s",
                                                             "--random-size", "3", "--reserve-to", "5", "--policy-size", "2", "--failure-size", "2"]))
            manifest = json.loads((out / "sample-manifest.json").read_text(encoding="utf-8"))
            sha = (out / "sample-manifest.sha256").read_text().strip()
            self.assertEqual(sha, manifest["manifestSha256"])
            run_dir = Path(directory) / "run"
            common = ["--server-root", str(root), "--manifest", str(out / "sample-manifest.json"), "--manifest-sha256", sha,
                      "--output", str(run_dir), "--version", "paired-test", "--dry-run", "--gms-campaign-dir", str(Path(directory) / "campaign")]
            # code defaults -> refused, no old-system harm
            self.assertEqual(2, run_paired_extraction.main(common))
            plan = json.loads((run_dir / "run-plan.json").read_text(encoding="utf-8"))
            self.assertTrue(plan["problems"])
            self.assertTrue((run_dir / "old-system.json").exists())
            # mandatory settings -> accepted dry run
            good = common + ["--expected-gms-model", "gpt-5-nano", "--gms-reasoning-effort", "low", "--completion-cap", "4000",
                             "--prompt-credit-per-token", "0.0005", "--completion-credit-per-token", "0.004", "--gms-campaign-max-credits", "2000",
                             "--max-credits", "2000", "--max-gms-calls", "500"]
            self.assertEqual(0, run_paired_extraction.main(good))
            plan = json.loads((run_dir / "run-plan.json").read_text(encoding="utf-8"))
            self.assertEqual(plan["problems"], [])
            self.assertEqual(plan["estimate"]["stories"], len(pv.manifest_stories(manifest, "all")))
            self.assertFalse((run_dir / "stories").exists())  # no model calls
            # wrong hash -> refused before anything
            with self.assertRaises(ValueError):
                run_paired_extraction.main([*good[:5], "0" * 64, *good[6:]])
            # old-only review sheet
            sheet = Path(directory) / "sheet"
            self.assertEqual(0, build_paired_review_sheet.main(["--run-dir", str(run_dir), "--manifest", str(out / "sample-manifest.json"),
                                                                "--server-root", str(root), "--output", str(sheet), "--seed", "s", "--old-only"]))
            rows = (sheet / "review-sheet-r1.csv").read_text(encoding="utf-8-sig").splitlines()
            self.assertGreater(len(rows), 1)
            self.assertIn("PENDING", rows[1] + rows[-1])
            key = json.loads((sheet / "private" / "blind-key.json").read_text(encoding="utf-8"))
            self.assertEqual(len(key["pairs"]), len(rows) - 1)
            self.assertTrue((sheet / "adjudication.csv").exists())
            self.assertTrue(any((sheet / "contents").glob("P*.txt")))
            # report without a new-system run
            self.assertEqual(0, report_paired_run.main(["--run-dir", str(run_dir), "--manifest", str(out / "sample-manifest.json")]))
            report = json.loads((run_dir / "paired-report.json").read_text(encoding="utf-8"))
            self.assertFalse(report["hasNewSystemRun"])
            self.assertEqual(report["fetchRate"]["fetched"], 9)
            self.assertIn("신 시스템 실행 전", (run_dir / "paired-report.md").read_text(encoding="utf-8"))


class ReviewSheetFitTests(unittest.TestCase):
    """Review follow-up: articleFit must survive adjudication and reach the report; sheet must work without --server-root."""

    def _prepare(self, directory: Path):
        import select_paired_samples, run_paired_extraction
        root = directory / "S15P21A607-167"
        build_server_root(root)
        out = directory / "sample"
        select_paired_samples.main(["--server-root", str(root), "--output", str(out), "--seed", "s", "--random-size", "3", "--reserve-to", "5", "--policy-size", "2", "--failure-size", "2"])
        sha = (out / "sample-manifest.sha256").read_text().strip()
        run_dir = directory / "run"
        run_paired_extraction.main(["--server-root", str(root), "--manifest", str(out / "sample-manifest.json"), "--manifest-sha256", sha,
                                    "--output", str(run_dir), "--version", "t", "--dry-run", "--gms-campaign-dir", str(directory / "c"),
                                    "--expected-gms-model", "gpt-5-nano", "--gms-reasoning-effort", "low", "--completion-cap", "4000",
                                    "--prompt-credit-per-token", "0.0005", "--completion-credit-per-token", "0.004", "--gms-campaign-max-credits", "2000",
                                    "--max-credits", "2000", "--max-gms-calls", "500"])
        return root, out, run_dir

    def test_sheet_without_server_root_and_translation_provenance(self):
        import build_paired_review_sheet as tool
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            root, out, run_dir = self._prepare(directory)
            sheet = directory / "sheet"
            # P2: no --server-root must not crash (output dir created before titles-ko.md)
            self.assertEqual(0, tool.main(["--run-dir", str(run_dir), "--manifest", str(out / "sample-manifest.json"), "--output", str(sheet), "--seed", "s", "--old-only"]))
            self.assertTrue((sheet / "titles-ko.md").exists())
            header = (sheet / "adjudication.csv").read_text(encoding="utf-8-sig").splitlines()[0]
            self.assertIn("final_articleFit", header)
            self.assertIn("final_fitNote", header)
            # translations: undeclared source refused, system source refused, neutral accepted and hashed
            bad = directory / "bad.json"; bad.write_text(json.dumps({"story-pub1": "제목"}), encoding="utf-8")
            with self.assertRaises(ValueError):
                tool.load_title_translations(bad)
            system = directory / "sys.json"; system.write_text(json.dumps({"source": "NEW_SYSTEM", "titles": {"story-pub1": "제목"}}), encoding="utf-8")
            with self.assertRaises(ValueError):
                tool.load_title_translations(system)
            malformed = directory / "mal.json"; malformed.write_text(json.dumps({"source": "HUMAN_NEUTRAL", "titles": {"story-pub1": 1}}), encoding="utf-8")
            with self.assertRaises(ValueError):
                tool.load_title_translations(malformed)
            good = directory / "good.json"; good.write_text(json.dumps({"source": "HUMAN_NEUTRAL", "titles": {"story-pub1": "제목 | 파이프"}}), encoding="utf-8")
            self.assertEqual(0, tool.main(["--run-dir", str(run_dir), "--manifest", str(out / "sample-manifest.json"), "--output", str(sheet), "--seed", "s", "--old-only",
                                           "--title-translations", str(good)]))
            key = json.loads((sheet / "private" / "blind-key.json").read_text(encoding="utf-8"))
            self.assertEqual(key["titleTranslations"]["source"], "HUMAN_NEUTRAL")
            self.assertEqual(len(key["titleTranslations"]["sha256"]), 64)
            self.assertIn(key["titleTranslations"]["sha256"], (sheet / "README.md").read_text(encoding="utf-8"))
            md = (sheet / "titles-ko.md").read_text(encoding="utf-8")
            self.assertIn("제목 \\| 파이프", md)  # pipe escaped so the table survives
            self.assertNotIn("| 적합 |", md.splitlines()[2])  # read-only summary, no input column

    def test_reviewer_input_survives_regeneration_and_reaches_the_report(self):
        import build_paired_review_sheet as tool, report_paired_run
        with tempfile.TemporaryDirectory() as directory:
            directory = Path(directory)
            root, out, run_dir = self._prepare(directory)
            sheet = directory / "sheet"
            args = ["--run-dir", str(run_dir), "--manifest", str(out / "sample-manifest.json"), "--output", str(sheet), "--seed", "s", "--old-only", "--server-root", str(root)]
            tool.main(args)
            import csv
            with (sheet / "review-sheet-r1.csv").open(encoding="utf-8-sig", newline="") as handle:
                reader = csv.DictReader(handle); rows = list(reader); columns = reader.fieldnames
            key = json.loads((sheet / "private" / "blind-key.json").read_text(encoding="utf-8"))["pairs"]
            for row in rows:
                story = key[row["pairId"]]["storyKey"]
                row["articleFit"] = "적합" if story in {"story-pub1", "story-pub2", "story-rej1"} else "부적합"
                row["fitNote"] = "note-" + row["pairId"]
            with (sheet / "review-sheet-r1.csv").open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=columns); writer.writeheader(); writer.writerows(rows)
            # regenerate: typed values must be carried over
            tool.main(args)
            with (sheet / "review-sheet-r1.csv").open(encoding="utf-8-sig", newline="") as handle:
                again = {r["pairId"]: r for r in csv.DictReader(handle)}
            self.assertTrue(all(again[r["pairId"]]["articleFit"] == r["articleFit"] and again[r["pairId"]]["fitNote"] == r["fitNote"] for r in rows))
            # adjudicate and report
            with (sheet / "adjudication.csv").open(encoding="utf-8-sig", newline="") as handle:
                reader = csv.DictReader(handle); adj = list(reader); adj_columns = reader.fieldnames
            for row in adj:
                row["final_articleFit"] = again[row["pairId"]]["articleFit"]
            with (sheet / "adjudication.csv").open("w", encoding="utf-8-sig", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=adj_columns); writer.writeheader(); writer.writerows(adj)
            self.assertEqual(0, report_paired_run.main(["--run-dir", str(run_dir), "--manifest", str(out / "sample-manifest.json"), "--review", str(sheet / "adjudication.csv"),
                                                        "--reviewer-sheets", str(sheet / "review-sheet-r1.csv"), str(sheet / "review-sheet-r2.csv")]))
            report = json.loads((run_dir / "paired-report.json").read_text(encoding="utf-8"))
            fit = report["articleFit"]
            self.assertEqual(fit["judged"], len(adj))
            old = fit["old"]
            # 적합: pub1 (PUBLISH), pub2 (PUBLISH), rej1 (REJECT -> missed) among those in scope
            self.assertEqual(old["fitMissed"], old["fitEvaluated"] - old["fitKept"])
            self.assertIn("REJECT", old["missedBy"]) if "story-rej1" in {key[r["pairId"]]["storyKey"] for r in adj} else None
            self.assertNotIn("new", fit)  # no new-system run in a dry-run
            self.assertIn("기사 적합 판정", (run_dir / "paired-report.md").read_text(encoding="utf-8"))
            self.assertEqual(fit["reviewerAgreement"]["bothJudged"], 0)  # r2 never filled -> nothing to compare


if __name__ == "__main__":
    unittest.main()

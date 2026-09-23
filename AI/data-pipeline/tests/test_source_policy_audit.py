"""Offline source-policy checks. All documents and prices used here are synthetic."""
import contextlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from classet_data import source_policy_audit as checker

FIXTURE = Path(__file__).resolve().parents[2] / "fixtures/source-policy/synthetic-bundle"


class SourcePolicyAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.bundle = self.base / "bundle"
        shutil.copytree(FIXTURE, self.bundle)
        self.policy = json.loads((self.bundle / "source-policy.json").read_text())

    def write_policy(self):
        (self.bundle / "source-policy.json").write_text(json.dumps(self.policy), encoding="utf-8")

    def rebind_dataset(self):
        path = self.bundle / "version.json"
        version = json.loads(path.read_text())
        version["files"] = {name: checker.digest(self.bundle / name) for name in checker.HEADERS}
        path.write_text(json.dumps(version), encoding="utf-8")
        self.policy["versionSha256"] = checker.digest(path)
        self.write_policy()

    def assert_finding(self, code, status=None):
        result = checker.audit(self.bundle)
        self.assertIn(code, [finding["code"] for finding in result["findings"]])
        if status:
            self.assertEqual(result["status"], status)
        self.assertFalse(result["portfolioReady"])
        self.assertEqual(result["deploymentStatus"], "UNVERIFIED")
        return result

    def test_fixture_pass_is_not_production_verification(self):
        result = checker.audit(self.bundle)
        self.assertEqual(result["status"], "FIXTURE_PASS")
        self.assertEqual(result["scope"], "SYNTHETIC_TEST")
        self.assertEqual(result["datasetIntegrity"], "MATCHED")
        self.assertEqual(result["summary"], {"seriesCount": 5, "matched": 5, "unknown": 0})
        self.assertFalse(result["portfolioReady"])
        self.assertEqual(result["deploymentStatus"], "UNVERIFIED")
        self.assertEqual(result["sourcesMatched"][0]["sha256"], self.policy["sources"]["fixture"]["sha256"])

    def test_existing_export_without_policy_remains_unknown(self):
        (self.bundle / "source-policy.json").unlink()
        result = self.assert_finding("INPUT_FILE_MISSING", "INCOMPLETE")
        self.assertEqual(result["datasetIntegrity"], "MATCHED")
        self.assertEqual(result["summary"]["unknown"], 5)
        self.assertTrue(all(set(item["policy"].values()) == {"UNKNOWN"} for item in result["series"]))

    def test_price_column_name_and_price_drop_do_not_imply_dividend_basis(self):
        self.policy["series"][0]["policy"]["incomeTreatment"] = "UNKNOWN"
        self.write_policy()
        result = self.assert_finding("POLICY_VALUE_UNKNOWN", "INCOMPLETE")
        self.assertEqual(result["series"][0]["policy"]["priceBasis"], "UNKNOWN")
        self.assertEqual(result["summary"]["matched"], 4)

    def test_omitted_asset_does_not_inherit_other_asset_policy(self):
        self.policy["series"].pop()
        self.write_policy()
        result = self.assert_finding("ASSET_POLICY_MISSING", "INCOMPLETE")
        self.assertEqual(result["series"][-1]["assetId"], "CASH")
        self.assertEqual(result["series"][-1]["status"], "UNKNOWN")

    def test_evidence_required_for_every_semantic_and_extraction_claim(self):
        for field in (*checker.POLICY_VALUES, "sourceField", "transformation"):
            with self.subTest(field=field):
                refs = self.policy["series"][0]["evidence"].pop(field)
                self.write_policy()
                self.assert_finding("CLAIM_EVIDENCE_MISSING", "INCOMPLETE")
                self.policy["series"][0]["evidence"][field] = refs

    def test_review_must_be_explicit(self):
        self.policy["series"][0]["review"]["status"] = "PENDING"
        self.write_policy()
        self.assert_finding("POLICY_REVIEW_PENDING", "INCOMPLETE")

    def test_future_review_and_short_coverage_do_not_pass(self):
        entry = self.policy["series"][0]
        entry["review"]["reviewedAt"] = "9999-12-31"
        self.write_policy()
        self.assert_finding("REVIEW_DATE_IN_FUTURE", "INVALID")
        entry["review"]["reviewedAt"] = "2025-09-04"
        entry["through"] = "2025-09-02"
        self.write_policy()
        self.assert_finding("POLICY_RANGE_INCOMPLETE", "INCOMPLETE")

    def test_field_name_and_mapping_are_required(self):
        self.policy["series"][0]["sourceField"] = ""
        self.write_policy()
        self.assert_finding("REVIEW_FIELD_MISSING", "INCOMPLETE")

    def test_price_basis_income_and_asset_type_cannot_contradict(self):
        entry = self.policy["series"][0]
        for patch_values, code in [
            ({"priceBasis": "TOTAL_RETURN_INDEX", "incomeTreatment": "EXCLUDED"}, "POLICY_INCOME_CONFLICT"),
            ({"priceBasis": "RAW_CLOSE", "incomeTreatment": "REINVESTED"}, "POLICY_INCOME_CONFLICT"),
            ({"priceBasis": "ANNUAL_RATE", "incomeTreatment": "NOT_APPLICABLE"}, "POLICY_BASIS_TYPE_CONFLICT"),
        ]:
            with self.subTest(code=code, values=patch_values):
                entry["policy"].update(patch_values)
                self.write_policy()
                self.assert_finding(code, "INVALID")

    def test_reinvestment_transformation_requires_total_return_basis(self):
        self.policy["series"][0]["transformation"] = "EX_DATE_REINVESTMENT"
        self.write_policy()
        self.assert_finding("TRANSFORMATION_POLICY_CONFLICT", "INVALID")

    def test_version_labels_and_checksums_both_bind_the_policy(self):
        self.policy["financialDataVersion"] = "different-version"
        self.write_policy()
        self.assert_finding("POLICY_DATA_VERSION_MISMATCH", "INVALID")
        self.policy["financialDataVersion"] = "synthetic-policy-test.v1"
        self.policy["versionSha256"] = "0" * 64
        self.write_policy()
        self.assert_finding("POLICY_VERSION_CHECKSUM_MISMATCH", "INVALID")

    def test_changed_data_is_detected_before_policy_can_be_accepted(self):
        with (self.bundle / "daily_price.csv").open("a", encoding="utf-8") as stream:
            stream.write("SYNTH_STOCK,2025-09-04,100\n")
        result = self.assert_finding("DATA_CHECKSUM_MISMATCH", "INVALID")
        self.assertEqual(result["datasetIntegrity"], "UNCONFIRMED")
        self.assertEqual(result["summary"]["matched"], 0)

    def test_changed_or_missing_source_document_does_not_pass(self):
        evidence = self.bundle / "evidence/synthetic-policy.md"
        evidence.write_text("changed synthetic evidence", encoding="utf-8")
        self.assert_finding("SOURCE_CHECKSUM_MISMATCH", "INVALID")
        evidence.unlink()
        self.assert_finding("EVIDENCE_FILE_MISSING", "INCOMPLETE")

    def test_authority_label_alone_cannot_approve_sources(self):
        self.policy["purpose"] = "SOURCE_REVIEW"
        self.write_policy()
        self.assert_finding("SOURCE_AUTHORITY_NOT_APPROVED", "INCOMPLETE")
        self.policy["sources"]["fixture"].update(authority="OFFICIAL", url="https://untrusted.example/policy")
        self.write_policy()
        self.assert_finding("SOURCE_URL_NOT_APPROVED", "INCOMPLETE")

    def test_official_host_is_only_a_reviewed_declaration_not_deployment_proof(self):
        self.policy["purpose"] = "SOURCE_REVIEW"
        self.policy["sources"]["fixture"].update(authority="OFFICIAL", url="https://kind.krx.co.kr/test?method=read&acptno=fixture")
        self.write_policy()
        with patch("socket.create_connection", side_effect=AssertionError("network forbidden")):
            result = checker.audit(self.bundle)
        self.assertEqual(result["status"], "REVIEWED_DECLARATIONS_MATCHED")
        self.assertFalse(result["portfolioReady"])
        self.assertIn("독립적으로 증명하지 않습니다", result["limits"][0])

    def test_lookalike_hosts_credentials_and_sensitive_queries_rejected(self):
        self.policy["purpose"] = "SOURCE_REVIEW"
        source = self.policy["sources"]["fixture"]
        source["authority"] = "OFFICIAL"
        for url in ("https://www.bok.or.kr.evil.test/policy", "http://www.bok.or.kr/policy",
                    "https://user:password@www.bok.or.kr/policy", "https://www.bok.or.kr:443/policy",
                    "https://www.bok.or.kr/policy?api_key=synthetic-secret"):
            with self.subTest(url=url):
                source["url"] = url
                self.write_policy()
                result = self.assert_finding("SOURCE_URL_NOT_APPROVED", "INCOMPLETE")
                self.assertNotIn("synthetic-secret", json.dumps(result))

    def test_evidence_cannot_traverse_or_open_env_and_key_files(self):
        (self.base / "outside.txt").write_text("synthetic canary", encoding="utf-8")
        (self.bundle / ".env").write_text("synthetic key canary", encoding="utf-8")
        source = self.policy["sources"]["fixture"]
        for name, code in [
            ("../outside.txt", "UNSAFE_INPUT_PATH"),
            ("evidence/../../outside.txt", "UNSAFE_INPUT_PATH"),
            ("C:/private.txt", "UNSAFE_INPUT_PATH"),
            ("evidence\\private.txt", "UNSAFE_INPUT_PATH"),
            (".env", "EVIDENCE_PATH_OUTSIDE_DIRECTORY"),
            ("evidence/.env.json", "SENSITIVE_EVIDENCE_PATH"),
            ("evidence/service-key.json", "SENSITIVE_EVIDENCE_PATH"),
            ("evidence/data.exe", "EVIDENCE_FILE_TYPE_UNSUPPORTED"),
        ]:
            with self.subTest(path=name):
                source["path"] = name
                self.write_policy()
                result = self.assert_finding(code, "INVALID")
                self.assertNotIn("synthetic key canary", json.dumps(result))

    def test_evidence_links_are_rejected_before_file_read(self):
        source = self.policy["sources"]["fixture"]
        target = self.bundle / source["path"]
        original = Path.is_symlink
        with patch.object(Path, "is_symlink", lambda p: p == target or original(p)):
            self.assert_finding("INPUT_LINK_NOT_ALLOWED", "INVALID")

    def test_unreferenced_env_and_keys_are_never_opened(self):
        forbidden = [self.bundle / ".env", self.bundle / "service-key.json"]
        for path in forbidden:
            path.write_text("synthetic secret canary")
        original = Path.open
        def safe_open(path, *args, **kwargs):
            self.assertNotIn(path, forbidden)
            return original(path, *args, **kwargs)
        with patch.object(Path, "open", safe_open):
            result = checker.audit(self.bundle)
        self.assertEqual(result["status"], "FIXTURE_PASS")
        self.assertNotIn("synthetic secret canary", json.dumps(result))

    def test_duplicate_json_keys_and_malformed_shapes_are_rejected_without_contents(self):
        file = self.bundle / "source-policy.json"
        for value, code in [("{\"schemaVersion\":1,\"schemaVersion\":2}", "DUPLICATE_JSON_KEY"),
                            ("[]", "JSON_OBJECT_REQUIRED"), ("{\"x\":NaN}", "NONFINITE_JSON_NUMBER"),
                            ("synthetic-secret malformed-json", "INVALID_JSON")]:
            with self.subTest(value=value):
                file.write_text(value, encoding="utf-8")
                result = self.assert_finding(code, "INVALID")
                self.assertNotIn("synthetic-secret", json.dumps(result))

    def test_duplicate_and_unknown_policy_assets_rejected(self):
        self.policy["series"].append(self.policy["series"][0])
        self.write_policy()
        self.assert_finding("POLICY_ASSET_UNKNOWN_OR_DUPLICATE", "INVALID")

    def test_old_cash_header_cannot_be_claimed_as_current_cash_rate(self):
        path = self.bundle / "cash_rate.csv"
        path.write_text(path.read_text(encoding="utf-8-sig").replace("annual_rate", "cd91_rate"), encoding="utf-8")
        self.rebind_dataset()
        self.assert_finding("CSV_HEADER_MISMATCH", "INVALID")

    def test_duplicate_dates_and_nonfinite_prices_rejected_even_with_matching_hash(self):
        path = self.bundle / "daily_price.csv"
        original = path.read_text(encoding="utf-8-sig")
        for content, code in [
            (original + "SYNTH_STOCK,2025-09-03,90\n", "PRICE_DATE_DUPLICATE_OR_UNSORTED"),
            (original.replace(",100", ",NaN", 1), "INVALID_PRICE"),
            (original.replace("SYNTH_STOCK,2025-09-01", "UNKNOWN,2025-09-01", 1), "PRICE_ASSET_NOT_IN_MASTER"),
            (original.replace("SYNTH_STOCK,2025-09-01", "SYNTH_STOCK,2025-09-04", 1), "PRICE_OUTSIDE_CALENDAR"),
        ]:
            with self.subTest(code=code):
                path.write_text(content, encoding="utf-8")
                self.rebind_dataset()
                self.assert_finding(code, "INVALID")

    def test_version_counts_and_collector_errors_are_checked(self):
        path = self.bundle / "version.json"
        original = json.loads(path.read_text())
        for field, value, code in [("priceRows", 999, "VERSION_ROW_COUNT_MISMATCH"),
                                    ("seriesCount", True, "VERSION_ROW_COUNT_MISMATCH"),
                                    ("errors", 1, "COLLECTOR_ERRORS_OR_UNKNOWN")]:
            with self.subTest(field=field):
                path.write_text(json.dumps({**original, field: value}))
                self.assert_finding(code, "INVALID")

    def test_report_exposes_price_gaps_without_promoting_financial_readiness(self):
        path = self.bundle / "daily_price.csv"
        path.write_text(path.read_text(encoding="utf-8-sig").replace("SYNTH_STOCK,2025-09-02,95\n", ""), encoding="utf-8")
        version_path = self.bundle / "version.json"
        version = json.loads(version_path.read_text())
        version["priceRows"] = 11
        version_path.write_text(json.dumps(version))
        self.rebind_dataset()
        result = checker.audit(self.bundle)
        self.assertEqual(result["status"], "FIXTURE_PASS")
        self.assertEqual(result["series"][0]["missingTradingDaysWithinRange"], 1)
        self.assertFalse(result["portfolioReady"])

    def test_inputs_changing_during_audit_invalidate_previously_matched_series(self):
        original = checker.check_declaration
        def mutate(*args):
            result = original(*args)
            (self.bundle / "version.json").write_text("{}")
            return result
        with patch.object(checker, "check_declaration", side_effect=mutate):
            result = self.assert_finding("INPUT_CHANGED_DURING_AUDIT", "INVALID")
        self.assertEqual(result["datasetIntegrity"], "UNCONFIRMED")
        self.assertEqual(result["summary"]["matched"], 0)

    def test_template_never_infers_or_copies_fixture_policy(self):
        result = checker.audit(self.bundle)
        draft = checker.template(result)
        self.assertEqual(draft["purpose"], "SOURCE_REVIEW")
        self.assertEqual(draft["sources"], {})
        self.assertEqual(draft["versionSha256"], result["versionSha256"])
        for entry in draft["series"]:
            self.assertEqual(set(entry["policy"].values()), {"UNKNOWN"})
            self.assertEqual(entry["review"]["status"], "PENDING")
        self.policy = draft
        self.write_policy()
        self.assertEqual(checker.audit(self.bundle)["status"], "INCOMPLETE")

    def test_cli_preserves_inputs_and_emits_reports_and_pending_template(self):
        fingerprints = {p.relative_to(self.bundle): checker.digest(p) for p in self.bundle.rglob("*") if p.is_file()}
        output = self.base / "report"
        with contextlib.redirect_stdout(io.StringIO()) as captured:
            code = checker.main(["--bundle", str(self.bundle), "--output-dir", str(output), "--write-template"])
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(captured.getvalue())["status"], "FIXTURE_PASS")
        self.assertIn("UNVERIFIED", (output / "source-policy-audit.md").read_text(encoding="utf-8"))
        self.assertTrue((output / "source-policy.template.json").is_file())
        self.assertEqual(fingerprints, {p.relative_to(self.bundle): checker.digest(p) for p in self.bundle.rglob("*") if p.is_file()})

    def test_cli_missing_input_is_nonzero_and_output_cannot_overwrite_bundle(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(checker.main(["--bundle", str(self.base / "missing"), "--output-dir", str(self.base / "out")]), 2)
            self.assertEqual(checker.main(["--bundle", str(self.bundle), "--output-dir", str(self.bundle)]), 1)

    def test_module_entrypoint_runs_without_pipeline_settings_or_credentials(self):
        process = subprocess.run([sys.executable, "-m", "classet_data.source_policy_audit", "--bundle", str(self.bundle),
                                  "--output-dir", str(self.base / "cli")],
                                 cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True)
        self.assertEqual(process.returncode, 0, process.stderr)
        self.assertEqual(json.loads(process.stdout)["status"], "FIXTURE_PASS")


if __name__ == "__main__":
    unittest.main()

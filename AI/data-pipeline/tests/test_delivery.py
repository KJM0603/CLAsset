import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from classet_data.delivery import DeliveryError, export_issues, validate, receive, encoded
from classet_data.storage import digest

FIXTURE = Path(__file__).resolve().parents[2] / 'fixtures/handoff/draft-issues.json'


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.addCleanup(self.directory.cleanup)
        result = export_issues(FIXTURE,self.root/'out',start='2025-09-01',end='2025-09-03',discovery='SYNTHETIC_FIXTURE',synthetic=True)
        self.bundle = Path(result['path'])

    def rehash(self):
        manifest=json.loads((self.bundle/'manifest.json').read_bytes())
        raw=(self.bundle/'issues.json').read_bytes()
        manifest['files'][0].update(sha256=digest(raw),bytes=len(raw))
        data=encoded(manifest)
        (self.bundle/'manifest.json').write_bytes(data)
        (self.bundle/'manifest.sha256').write_text(digest(data)+'\n',encoding='ascii')

    def test_three_rows_export_validate_receive_and_idempotency(self):
        manifest=validate(self.bundle,allow_fixtures=True)
        self.assertEqual(3,manifest['rowCount'])
        self.assertFalse(manifest['coverage']['complete'])
        self.assertEqual('classet-handoff.v2', manifest['schemaVersion'])
        snapshot=json.loads((self.bundle/'issues.json').read_bytes())
        self.assertEqual('classet-issue-payload.v2', snapshot['schemaVersion'])
        first_issue=snapshot['issues'][0]
        self.assertEqual('MONETARY_POLICY', first_issue['eventType'])
        self.assertEqual('DAILY', first_issue['eventScope'])
        self.assertEqual(0.94, first_issue['score'])
        self.assertEqual(['INTEREST_RATE', 'RISK_OFF'], first_issue['macroVariables'])
        self.assertEqual(
            {'extractorVersion':'fixture-v2.8','semanticReviewPassed':True,
             'method':'AUTOMATED_EVIDENCE_CHECK','publicationStatus':'PUBLISHED'},
            first_issue['verification'],
        )
        self.assertEqual(['FIXTURE-SOURCE-1'], first_issue['confirmedFacts'][0]['sourceIds'])
        first=receive(self.bundle,self.root/'receiver',allow_fixtures=True)
        second=receive(self.bundle,self.root/'receiver',allow_fixtures=True)
        self.assertEqual('RECEIVED',first['status'])
        self.assertEqual('ALREADY_RECEIVED',second['status'])
        self.assertFalse(first['databaseWritten'])

    def test_fixture_is_rejected_by_default_receiver(self):
        with self.assertRaisesRegex(DeliveryError,'FIXTURE_NOT_FOR_SERVICE'):
            receive(self.bundle,self.root/'receiver')
        self.assertFalse((self.root/'receiver').exists())

    def test_tampered_payload_is_rejected_before_receipt(self):
        with (self.bundle/'issues.json').open('ab') as stream: stream.write(b' ')
        with self.assertRaisesRegex(DeliveryError,'PAYLOAD_CHECKSUM_MISMATCH'):
            receive(self.bundle,self.root/'receiver',allow_fixtures=True)
        self.assertFalse((self.root/'receiver').exists())

    def test_unknown_private_fields_rejected_even_with_recomputed_checksum(self):
        data=json.loads((self.bundle/'issues.json').read_bytes())
        data['issues'][0]['sources'][0]['content']='private article body'
        (self.bundle/'issues.json').write_bytes(encoded(data));self.rehash()
        with self.assertRaisesRegex(DeliveryError,'ISSUE_PAYLOAD_SCHEMA_INVALID'):
            validate(self.bundle,allow_fixtures=True)

    def test_api_required_event_metadata_is_mandatory(self):
        data=json.loads(FIXTURE.read_bytes())
        del data['issues'][0]['eventType']
        draft=self.root/'missing-event-type.json';draft.write_bytes(encoded(data))
        with self.assertRaisesRegex(DeliveryError,'STRING_REQUIRED'):
            export_issues(draft,self.root/'missing-event-out',start='2025-09-01',end='2025-09-03',discovery='SYNTHETIC_FIXTURE',synthetic=True)

    def test_expanded_api_macro_variables_are_accepted(self):
        data=json.loads(FIXTURE.read_bytes())
        expanded_codes=[
            'EMPLOYMENT',
            'FINANCIAL_STABILITY',
            'INDUSTRIAL_PRODUCTION',
            'RISK_APPETITE',
            'CORPORATE_GOVERNANCE',
        ]
        data['issues'][0]['macroVariables']=expanded_codes
        draft=self.root/'expanded-macro.json';draft.write_bytes(encoded(data))
        result=export_issues(draft,self.root/'expanded-macro-out',start='2025-09-01',end='2025-09-03',discovery='SYNTHETIC_FIXTURE',synthetic=True)
        snapshot=json.loads((Path(result['path'])/'issues.json').read_bytes())
        self.assertEqual(expanded_codes,snapshot['issues'][0]['macroVariables'])

    def test_undeclared_macro_variable_is_rejected(self):
        data=json.loads(FIXTURE.read_bytes())
        data['issues'][0]['macroVariables']=['UNDECLARED_CHANNEL']
        draft=self.root/'invalid-macro.json';draft.write_bytes(encoded(data))
        with self.assertRaisesRegex(DeliveryError,'ISSUE_PAYLOAD_SCHEMA_INVALID'):
            export_issues(draft,self.root/'invalid-macro-out',start='2025-09-01',end='2025-09-03',discovery='SYNTHETIC_FIXTURE',synthetic=True)

    def test_duplicate_ids_rejected_even_with_recomputed_checksum(self):
        data=json.loads((self.bundle/'issues.json').read_bytes())
        data['issues'][1]['issueId']=data['issues'][0]['issueId']
        (self.bundle/'issues.json').write_bytes(encoded(data));self.rehash()
        with self.assertRaisesRegex(DeliveryError,'INVALID_OR_DUPLICATE_ISSUE_ID'):
            validate(self.bundle,allow_fixtures=True)

    def test_research_source_allowed_by_api_contract_is_delivered(self):
        data=json.loads(FIXTURE.read_bytes())
        data['issues'][0]['sources'][0]['sourceType']='RESEARCH'
        draft=self.root/'research.json';draft.write_bytes(encoded(data))
        result=export_issues(draft,self.root/'research-out',start='2025-09-01',end='2025-09-03',discovery='SYNTHETIC_FIXTURE',synthetic=True)
        bundle=Path(result['path'])
        validate(bundle,allow_fixtures=True)
        snapshot=json.loads((bundle/'issues.json').read_bytes())
        self.assertEqual('RESEARCH',snapshot['issues'][0]['sources'][0]['sourceType'])

    def test_same_version_different_content_cannot_overwrite(self):
        receive(self.bundle,self.root/'receiver',allow_fixtures=True)
        data=json.loads(FIXTURE.read_bytes());data['issues'][0]['title']='다른 합성 제목'
        other=self.root/'different.json';other.write_bytes(encoded(data))
        bundle=export_issues(other,self.root/'other',start='2025-09-01',end='2025-09-03',discovery='SYNTHETIC_FIXTURE',synthetic=True)
        with self.assertRaisesRegex(DeliveryError,'IMMUTABLE_VERSION_CONFLICT'):
            receive(Path(bundle['path']),self.root/'receiver',allow_fixtures=True)

    def test_commit_failure_leaves_no_visible_release_and_retry_succeeds(self):
        with patch('classet_data.delivery.os.rename',side_effect=OSError('simulated interruption')):
            with self.assertRaises(OSError):
                receive(self.bundle,self.root/'receiver',allow_fixtures=True)
        parent=self.root/'receiver/ECONOMIC_ISSUES'
        self.assertEqual([],list(parent.iterdir()))
        self.assertEqual('RECEIVED',receive(self.bundle,self.root/'receiver',allow_fixtures=True)['status'])

    def test_no_raw_content_or_local_path_in_delivered_json(self):
        snapshot=json.loads((self.bundle/'issues.json').read_bytes())
        for issue in snapshot['issues']:
            self.assertNotIn('economicBridge',issue)
            for source in issue['sources']:
                self.assertNotIn('content',source)
                self.assertNotIn('quote',source)
        self.assertEqual({'manifest.json','manifest.sha256','issues.json'},{p.name for p in self.bundle.iterdir()})

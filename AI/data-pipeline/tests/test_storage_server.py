"""Offline integration checks at the persisted-version and HTTP boundaries."""
import copy
import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from classet_data.server import handler_for
from classet_data.storage import Store


class StorageServerTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.store = Store(Path(self.directory.name))
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), handler_for(self.store))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.close_server)
        self.base = f'http://127.0.0.1:{self.server.server_port}'

    def close_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)

    def request(self, path, payload=None, raw=None):
        data = raw if raw is not None else json.dumps(payload).encode() if payload is not None else None
        request = Request(self.base + path, data=data, headers={'Content-Type': 'application/json'})
        try:
            response = urlopen(request, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            content = response.read()
            return response.status, json.loads(content) if 'application/json' in response.headers['Content-Type'] else content.decode()

    def snapshot(self, version, title=None):
        issues = [] if title is None else [{
            'issueId': 1, 'title': title, 'eventStartDate': '2026-07-01',
            'eventEndDate': '2026-07-02', 'confirmedFacts': [], 'sources': [],
            'macroVariables': [], 'affectedIndustries': [], 'relatedAssets': [],
            'possibleImpactPaths': [], 'uncertainties': [],
            'verification': {'method': 'AUTOMATED_EVIDENCE_CHECK', 'status': 'PUBLISHED'},
        }]
        return {'issueDataVersion': version, 'generatedAt': '2026-07-03T00:00:00Z', 'issues': issues}

    def query(self, version):
        return {'portfolioId': 7, 'resultId': 8, 'issueDataVersion': version, 'interval': {
            'intervalId': 9, 'types': ['MDD'], 'startDate': '2026-07-01',
            'endDate': '2026-07-02', 'returnRate': 0, 'assets': [],
        }}

    def run_record(self, run_id='run-old', started='2026-07-03T00:00:00Z'):
        return {'runId': run_id, 'startedAt': started, 'status': 'PARTIAL',
                'finance': {'status': 'collected_with_readiness_issues', 'productionReady': False,
                            'dataStatus': 'VALIDATING', 'records': []},
                'news': {'status': 'PROCESSED', 'publishedCount': 0}, 'errors': []}

    def test_immutable_version_rejects_replacement_but_accepts_identical_retry(self):
        original = self.snapshot('issues.v1', 'Original')
        self.store.publish_issues(original)
        self.store.publish_issues(copy.deepcopy(original))
        with self.assertRaisesRegex(ValueError, 'immutable'):
            self.store.publish_issues(self.snapshot('issues.v1', 'Replacement'))
        self.assertEqual(self.store.issues('issues.v1'), original)

    def test_old_pinned_version_is_preserved_after_new_run(self):
        self.store.publish_issues(self.snapshot('issues.v1', 'Original'))
        self.store.save_run(self.run_record())
        self.store.publish_issues(self.snapshot('issues.v2', 'New event'))
        self.store.save_run(self.run_record('run-new', '2026-07-04T00:00:00Z'))
        status, result = self.request('/internal/issues/query', self.query('issues.v1'))
        self.assertEqual(status, 200)
        self.assertEqual(result['issueDataVersion'], 'issues.v1')
        self.assertEqual(result['issues'][0]['title'], 'Original')
        self.assertEqual(self.request('/internal/pipeline/latest')[1]['runId'], 'run-new')

    def test_corrupt_payload_is_unavailable_not_empty_success(self):
        self.store.publish_issues(self.snapshot('issues.v1'))
        with self.store.connect() as database:
            database.execute('UPDATE issue_versions SET payload=? WHERE version=?', ('{}', 'issues.v1'))
        status, result = self.request('/internal/issues/query', self.query('issues.v1'))
        self.assertEqual((status, result['code']), (503, 'ISSUE_DATA_UNAVAILABLE'))

    def test_missing_version_503_differs_from_published_empty_200(self):
        status, result = self.request('/internal/issues/query', self.query('missing.v1'))
        self.assertEqual((status, result['code']), (503, 'ISSUE_DATA_UNAVAILABLE'))
        self.store.publish_issues(self.snapshot('empty.v1'))
        status, result = self.request('/internal/issues/query', self.query('empty.v1'))
        self.assertEqual(status, 200)
        self.assertEqual(result['issues'], [])

    def test_invalid_payloads_return_400(self):
        self.store.publish_issues(self.snapshot('issues.v1'))
        invalid = [{}, [], {'issueDataVersion': 'issues.v1'}, self.query('issues.v1'), self.query('issues.v1')]
        invalid[-2]['portfolioId'] = True
        invalid[-1]['interval']['startDate'] = 'not-a-date'
        for payload in invalid:
            with self.subTest(payload=payload):
                status, result = self.request('/internal/issues/query', payload)
                self.assertEqual((status, result['code']), (400, 'INVALID_REQUEST'))
        status, result = self.request('/internal/issues/query', raw=b'{broken')
        self.assertEqual((status, result['code']), (400, 'INVALID_REQUEST'))

    def test_preview_empty_latest_and_nonready_finance(self):
        status, page = self.request('/')
        self.assertEqual(status, 200)
        self.assertIn('데이터 수집 현황', page)
        self.assertIn('/internal/pipeline/latest', page)
        status, result = self.request('/internal/pipeline/latest')
        self.assertEqual((status, result['code']), (503, 'PIPELINE_NOT_RUN'))
        self.assertEqual(self.request('/internal/rehearsal/metadata')[1]['dataStatus']['status'], 'BUILDING')
        run = self.run_record()
        run['finance']['records'] = [{'tradeDate': '2026-07-01', 'value': i} for i in range(105)]
        self.store.save_run(run)
        status, latest = self.request('/internal/pipeline/latest')
        self.assertEqual(status, 200)
        self.assertEqual(len(latest['finance']['records']), 100)
        self.assertEqual(len(self.store.latest()['finance']['records']), 105)
        status, metadata = self.request('/internal/rehearsal/metadata')
        self.assertEqual(status, 200)
        self.assertNotEqual(metadata['dataStatus']['status'], 'READY')
        self.assertIsNone(metadata['financialDataVersion'])
        self.assertIsNone(metadata['calculationPolicyVersion'])
        self.assertIsNone(metadata['executionPolicy'])
        self.assertEqual(metadata['calculationPolicy']['status'], 'UNKNOWN')
        self.assertEqual(metadata['returnPolicy']['portfolioReturnType'], 'UNVERIFIED')
        self.assertEqual(metadata['plannedPolicy']['status'], 'PLANNED_NOT_DEPLOYMENT_PROOF')
        self.assertEqual(metadata['plannedPolicy']['returnPolicy']['portfolioReturnType'], 'TOTAL_RETURN')


if __name__ == '__main__':
    unittest.main()

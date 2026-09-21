import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from classet_data.delivery import export_issues, validate
from classet_data.merge_drafts import MergeError, main, merge_drafts, month_range

FIXTURE = Path(__file__).resolve().parents[2] / 'fixtures/handoff/draft-issues.json'


class MergeDraftsTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.addCleanup(self.directory.cleanup)
        self.fixture = json.loads(FIXTURE.read_text(encoding='utf-8'))

    def write(self, name, issues, **extra):
        document = {**{k: v for k, v in self.fixture.items() if k != 'issues'}, 'issueDataVersion': name, 'issues': issues, **extra}
        path = self.root / (name + '.json')
        path.write_text(json.dumps(document, ensure_ascii=False), encoding='utf-8')
        return path

    def test_keeps_first_identical_copy_and_exports_one_bundle(self):
        one, two, three = self.fixture['issues']
        first = self.write('month-2025-09', [one, two], requestedRange={'start': '2025-09-01', 'end': '2025-09-02'})
        second = self.write('month-2025-10', [copy.deepcopy(two), three], requestedRange={'start': '2025-09-02', 'end': '2025-09-03'})

        draft, report = merge_drafts([first, second], version='merged-fixture.v1', synthetic=True,
                                     expected_months=['2025-09', '2025-10'])

        self.assertEqual([1, 2, 3], [issue['issueId'] for issue in draft['issues']])
        self.assertNotIn('requestedRange', draft)
        self.assertEqual([(2, str(first))], [(e['issueId'], e['keptFrom']) for e in report['duplicateIssues']])
        self.assertEqual([], report['issueConflicts'])
        self.assertEqual(hashlib.sha256(first.read_bytes()).hexdigest(), report['inputs'][0]['sha256'])
        self.assertEqual(['2025-09', '2025-10'], report['inputs'][0]['month'] and [i['month'] for i in report['inputs']])
        self.assertEqual({'count': 2, 'present': ['2025-09', '2025-10'], 'missing': []}, report['expectedMonths'])
        self.assertEqual(4, report['inputIssueCount'])
        self.assertEqual(3, report['publishedCount'])
        self.assertEqual({'startDate': '2025-09-01', 'endDate': '2025-09-03'}, report['coverage'])
        # Individual issues are untouched, so the draft still exports through the normal path.
        merged = self.root / 'merged.json'
        merged.write_text(json.dumps(draft, ensure_ascii=False), encoding='utf-8')
        result = export_issues(merged, self.root / 'out', start='2025-09-01', end='2025-09-03', discovery='SYNTHETIC_FIXTURE', synthetic=True)
        self.assertEqual('EXPORTED', result['status'])
        self.assertEqual(3, validate(Path(result['path']), allow_fixtures=True)['rowCount'])

    def test_same_issue_id_with_different_content_fails_unless_told_to_keep_first(self):
        one, two, three = self.fixture['issues']
        changed = copy.deepcopy(two)
        changed['title'] = changed['title'] + ' (수정)'
        first = self.write('month-a', [one, two])
        second = self.write('month-b', [changed, three])

        with self.assertRaises(MergeError) as failure:
            merge_drafts([first, second], version='v', synthetic=True)
        self.assertIn('ISSUE_ID_CONTENT_CONFLICT: 2', str(failure.exception))

        draft, report = merge_drafts([first, second], version='v', synthetic=True, keep_first_on_conflict=True)
        self.assertEqual([1, 2, 3], [issue['issueId'] for issue in draft['issues']])
        self.assertEqual(two['title'], draft['issues'][1]['title'])
        self.assertEqual([(2, False)], [(e['issueId'], e['sameInput']) for e in report['issueConflicts']])

    def test_same_issue_id_twice_in_one_month_keeps_first_like_the_publisher(self):
        one, two, three = self.fixture['issues']
        variant = copy.deepcopy(two)
        variant['title'] = variant['title'] + ' (다른 URL 사본)'
        path = self.write('month-a', [one, two, variant, three])

        draft, report = merge_drafts([path], version='v', synthetic=True)

        self.assertEqual([1, 2, 3], [issue['issueId'] for issue in draft['issues']])
        self.assertEqual(two['title'], draft['issues'][1]['title'])
        self.assertEqual([(2, True, str(path))], [(e['issueId'], e['sameInput'], e['keptFrom']) for e in report['issueConflicts']])
        self.assertEqual(3, report['publishedCount'])

    def test_missing_expected_month_fails_even_when_issues_exist(self):
        path = self.write('month-2025-09', self.fixture['issues'])
        with self.assertRaises(MergeError) as failure:
            merge_drafts([path], version='v', synthetic=True, expected_months=month_range('2025-08', '2025-10'))
        self.assertEqual('MISSING_MONTHS: 2025-08,2025-10', str(failure.exception))
        # A month that published nothing still counts as present.
        empty = self.write('month-2025-08', [])
        draft, report = merge_drafts([empty, path], version='v', synthetic=True, expected_months=month_range('2025-08', '2025-09'))
        self.assertEqual(3, report['publishedCount'])
        self.assertEqual([], report['expectedMonths']['missing'])

    def test_month_is_read_from_rehearsal_path_when_version_is_not_monthly(self):
        month_dir = self.root / 'rehearsal-2025-09' / 'gms'
        month_dir.mkdir(parents=True)
        path = month_dir / 'drafts.json'
        path.write_text(json.dumps({**self.fixture, 'issueDataVersion': 'issues-anything'}, ensure_ascii=False), encoding='utf-8')
        _, report = merge_drafts([path], version='v', synthetic=True, expected_months=['2025-09'])
        self.assertEqual('2025-09', report['inputs'][0]['month'])

    def test_generated_at_is_pinned_to_existing_output(self):
        path = self.write('month-a', self.fixture['issues'])
        output = self.root / 'merged' / 'draft.json'
        self.assertEqual(0, main(['--draft', str(path), '--version', 'merged-cli', '--output', str(output), '--synthetic']))
        first = json.loads(output.read_text(encoding='utf-8'))['generatedAt']
        self.assertEqual(0, main(['--draft', str(path), '--version', 'merged-cli', '--output', str(output), '--synthetic']))
        self.assertEqual(first, json.loads(output.read_text(encoding='utf-8'))['generatedAt'])
        # An explicit value wins, and a different version does not inherit the old timestamp.
        self.assertEqual(0, main(['--draft', str(path), '--version', 'merged-cli', '--output', str(output), '--synthetic',
                                  '--generated-at', '2026-09-21T00:00:00Z']))
        self.assertEqual('2026-09-21T00:00:00Z', json.loads(output.read_text(encoding='utf-8'))['generatedAt'])
        report = json.loads(output.with_suffix('.report.json').read_text(encoding='utf-8'))
        self.assertEqual('2026-09-21T00:00:00Z', report['generatedAt'])
        self.assertEqual(3, report['publishedCount'])

    def test_drops_source_id_conflict_and_reports_it(self):
        one, two, three = self.fixture['issues']
        conflicting = copy.deepcopy(three)
        conflicting['issueId'] = 99
        conflicting['issueKey'] = 'fixture-event-99'
        conflicting['deduplication'] = {'storyKey': 'fixture-event-99', 'sourceVariants': []}
        # Same sourceId as issue 1 but a different document: the publisher would reject the whole snapshot.
        conflicting['sources'] = [{**one['sources'][0], 'content': one['sources'][0]['content'] + ' 다른 본문.'}]
        conflicting['confirmedFacts'] = [{'text': one['confirmedFacts'][0]['text'], 'evidence': [{'sourceId': one['sources'][0]['sourceId'], 'quote': one['confirmedFacts'][0]['evidence'][0]['quote']}]}]
        first = self.write('month-a', [one])
        second = self.write('month-b', [conflicting, two])

        draft, report = merge_drafts([first, second], version='merged-fixture.v2', synthetic=True)

        self.assertEqual([1, 2], [issue['issueId'] for issue in draft['issues']])
        self.assertEqual([{'issueId': 99, 'sourceId': one['sources'][0]['sourceId']}],
                         [{'issueId': e['issueId'], 'sourceId': e['sourceId']} for e in report['sourceConflicts']])

    def test_repeated_list_entries_are_collapsed_and_reported(self):
        one, two, three = self.fixture['issues']
        dirty = copy.deepcopy(three)
        dirty['macroVariables'] = dirty['macroVariables'] + [dirty['macroVariables'][0]]
        dirty['economicBridge']['channels'] = dirty['economicBridge']['channels'] * 2
        path = self.write('month-a', [one, two, dirty])

        draft, report = merge_drafts([path], version='merged-fixture.v4', synthetic=True)

        merged = draft['issues'][2]
        self.assertEqual(three['macroVariables'], merged['macroVariables'])
        self.assertEqual(three['economicBridge']['channels'], merged['economicBridge']['channels'])
        self.assertEqual([(3, 'macroVariables'), (3, 'economicBridge.channels')],
                         [(n['issueId'], n['field']) for n in report['normalized']])
        merged_path = self.root / 'merged.json'
        merged_path.write_text(json.dumps(draft, ensure_ascii=False), encoding='utf-8')
        result = export_issues(merged_path, self.root / 'out', start='2025-09-01', end='2025-09-03', discovery='SYNTHETIC_FIXTURE', synthetic=True)
        self.assertEqual('EXPORTED', result['status'])

    def test_source_url_the_receiver_would_refuse_drops_the_issue(self):
        one, two, three = self.fixture['issues']
        keyed = copy.deepcopy(three)
        keyed['sources'] = [{**keyed['sources'][0], 'url': 'https://www.viva100.com/main/view.php?key=20230302010000682'}]
        path = self.write('month-a', [one, two, keyed])

        draft, report = merge_drafts([path], version='merged-fixture.v5', synthetic=True)

        self.assertEqual([1, 2], [issue['issueId'] for issue in draft['issues']])
        self.assertEqual([(3, 'SECRET_QUERY_PARAMETER')], [(u['issueId'], u['code']) for u in report['unsafeSourceUrls']])

    def test_drops_issues_the_publisher_would_reject(self):
        one, two, three = self.fixture['issues']
        broken = copy.deepcopy(three)
        broken['confirmedFacts'] = []
        first = self.write('month-a', [one, two, broken])

        draft, report = merge_drafts([first], version='merged-fixture.v3', synthetic=True)

        self.assertEqual([1, 2], [issue['issueId'] for issue in draft['issues']])
        self.assertEqual([3], [entry['issueId'] for entry in report['rejected']])
        self.assertEqual(2, report['publishedCount'])

    def test_refuses_mixed_fixture_classification_and_empty_input(self):
        path = self.write('month-a', self.fixture['issues'])
        with self.assertRaises(MergeError):
            merge_drafts([path], version='v', synthetic=False)
        with self.assertRaises(MergeError):
            merge_drafts([], version='v', synthetic=True)
        with self.assertRaises(MergeError):
            month_range('2025-10', '2025-09')

    def test_cli_reports_missing_months_as_rejection(self):
        path = self.write('month-2025-09', self.fixture['issues'])
        output = self.root / 'merged' / 'draft.json'
        code = main(['--draft', str(path), '--version', 'v', '--output', str(output), '--synthetic',
                     '--expect-months', '2025-09', '2025-10'])
        self.assertEqual(2, code)
        self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()

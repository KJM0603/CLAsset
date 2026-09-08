import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from classet_data import backtest_report

class ReportProvenanceTests(unittest.TestCase):
    def test_running_revalidation_keeps_actual_previous_version(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'september-2025').mkdir();news=root/'news-september-v28';news.mkdir()
            (root/'september-2025'/'reference-result.json').write_text(json.dumps({'intervals':[]}),encoding='utf-8')
            (news/'issue-snapshot.json').write_text(json.dumps({'issueDataVersion':'previous','issues':[]}),encoding='utf-8')
            (news/'result.json').write_text(json.dumps({'extractorVersion':'actual-previous','sources':{},'results':[]}),encoding='utf-8')
            (news/'revalidation-state.json').write_text(json.dumps({'status':'RUNNING'}),encoding='utf-8')
            with patch.object(backtest_report,'ROOT',root): result=backtest_report.build()['runs'][0]
            self.assertEqual('actual-previous',result['newsVersion'])
            self.assertEqual('PREVIOUS_SUCCESS_REVALIDATION_PENDING',result['newsStatus'])
    def test_corrupt_snapshot_is_not_rendered_as_success(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'september-2025').mkdir();news=root/'news-september-v28';news.mkdir()
            (root/'september-2025'/'reference-result.json').write_text(json.dumps({'intervals':[]}),encoding='utf-8')
            (news/'issue-snapshot.json').write_text(json.dumps({'issueDataVersion':'x','issues':[]}),encoding='utf-8')
            (news/'result.json').write_text(json.dumps({'extractorVersion':'x','sources':{},'results':[],'snapshotSha256':'wrong'}),encoding='utf-8')
            with patch.object(backtest_report,'ROOT',root): result=backtest_report.build()['runs'][0]
            self.assertEqual('SNAPSHOT_INTEGRITY_FAILED',result['newsStatus'])
            self.assertEqual([],result['issueResponses'])

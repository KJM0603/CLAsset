import copy
import hashlib
import tempfile
import unittest
from pathlib import Path
from classet_data.total_return import build, NotReady

class TotalReturnTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'evidence').write_bytes(b'synthetic test fixture, not market data')
        self.data = {'schemaVersion': 'equity-total-return-input.v1', 'code': 'TEST', 'assetType': 'STOCK',
                     'priceBasis': 'RAW_CLOSE', 'currency': 'KRW', 'financialDataVersion': 'test-only',
                     'listedAt': '2020-01-01', 'currentlyListed': True, 'delistedAt': None,
                     'tradingDates': ['2025-09-01', '2025-09-02', '2025-09-03'],
                     'sources': {'s': {'verificationStatus': 'VERIFIED', 'sourceType': 'OFFICIAL',
                                      'reference': 'synthetic test', 'reviewedBy': 'test', 'path': 'evidence',
                                      'sha256': hashlib.sha256((self.root / 'evidence').read_bytes()).hexdigest()}},
                     'coverage': {}, 'prices': [], 'events': []}
        for kind in ('prices', 'incomeEvents', 'corporateActions', 'calendar', 'listing'):
            self.data['coverage'][kind] = {'status': 'COMPLETE', 'from': '2025-09-01', 'through': '2025-09-03', 'sourceIds': ['s']}
        self.set_prices([100, 90, 90])
    def set_prices(self, prices):
        self.data['prices'] = [{'date': d, 'close': str(p), 'sourceIds': ['s']} for d,p in zip(self.data['tradingDates'],prices)]
    def dividend(self, day='2025-09-02'):
        return {'eventId': 'd', 'eventType': 'CASH_DIVIDEND', 'exDate': day,
                'amountPerShare': '10', 'currency': 'KRW', 'shareBasis': 'POST_ACTION_SHARES',
                'verificationStatus': 'VERIFIED', 'sourceIds': ['s'], 'paymentDate': '2025-10-01'}
    def test_ex_date_reinvestment_recovers_price_drop_not_payment_date(self):
        self.data['events'] = [self.dividend()]
        self.assertEqual(build(self.data,self.root)['daily'][-1]['value'], '1')
    def test_first_day_ex_date_does_not_credit_new_buyer(self):
        self.set_prices([90,90,90]); self.data['events'] = [self.dividend('2025-09-01')]
        self.assertEqual(build(self.data,self.root)['daily'][-1]['value'], '1')
    def test_split_and_dividend_same_day_use_post_split_share_basis(self):
        self.set_prices([100,45,45]); self.data['events'] = [self.dividend(),
            {'eventId':'s', 'eventType':'SPLIT','exDate':'2025-09-02','newSharesPerOldShare':'2', 'verificationStatus':'VERIFIED','sourceIds':['s']}]
        self.data['events'][0]['amountPerShare'] = '5'
        self.assertEqual(build(self.data,self.root)['daily'][-1]['value'], '1')
    def test_no_event_requires_explicit_coverage(self):
        del self.data['coverage']['incomeEvents']
        with self.assertRaisesRegex(NotReady,'COVERAGE_INCOMPLETE:incomeEvents'): build(self.data,self.root)
    def test_reject_adjusted_prices_avoids_double_counting(self):
        self.data['priceBasis']='ADJUSTED_CLOSE'
        with self.assertRaisesRegex(NotReady,'PRICE_BASIS_UNSUPPORTED'): build(self.data,self.root)
    def test_missing_prices_cannot_forward_fill(self):
        self.data['prices'].pop()
        with self.assertRaisesRegex(NotReady,'PRICE_CALENDAR_MISMATCH'): build(self.data,self.root)
    def test_modified_evidence_fails(self):
        (self.root/'evidence').write_bytes(b'changed')
        with self.assertRaisesRegex(NotReady,'SOURCE_CHECKSUM_MISMATCH'): build(self.data,self.root)
    def test_unsupported_rights_issue_fails(self):
        event=self.dividend();event['eventType']='RIGHTS_ISSUE';self.data['events']=[event]
        with self.assertRaisesRegex(NotReady,'CORPORATE_ACTION_UNSUPPORTED'): build(self.data,self.root)
    def test_conflicting_income_same_day_fails(self):
        event=self.dividend(); other=copy.deepcopy(event);other['eventId']='other'; self.data['events']=[event,other]
        with self.assertRaisesRegex(NotReady,'DUPLICATE_INCOME_DATE'): build(self.data,self.root)
    def test_delisted_asset_fails(self):
        self.data['currentlyListed']=False
        with self.assertRaisesRegex(NotReady,'UNIVERSE_INELIGIBLE'): build(self.data,self.root)

if __name__ == '__main__': unittest.main()

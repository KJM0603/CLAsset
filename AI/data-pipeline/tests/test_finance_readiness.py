import hashlib
import tempfile
import unittest
from pathlib import Path
from decimal import Decimal
from classet_data.finance_readiness import cash_series, survivor, requested_equity
from classet_data.total_return import NotReady

class ReadinessTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.base=Path(self.temp.name)
        (self.base/'evidence').write_bytes(b'test evidence')
        self.sources={'s':{'sourceType':'OFFICIAL','reference':'test','path':'evidence','sha256':hashlib.sha256(b'test evidence').hexdigest()}}
    def rate(self,observed,published,value):
        return {'tradeDate':observed,'publishedAt':published,'value':value,'sourceIds':['s'],'sourceCode':'817Y002:010101000','valueType':'ANNUAL_RATE_PERCENT'}
    def test_no_same_day_publication_or_future_revision(self):
        rows=[self.rate('2025-09-01','2025-09-01T05:00:00Z','3.65'), self.rate('2025-09-01','2025-09-02T00:00:00Z','36.5')]
        series=cash_series('2025-09-01','2025-09-02',rows,self.sources,self.base)
        self.assertEqual(Decimal(series[-1]['value']),Decimal('1.0001'))
    def test_midnight_publication_is_not_previous_day(self):
        rows=[self.rate('2025-09-01','2025-09-01T15:00:00Z','3.65')]
        with self.assertRaisesRegex(NotReady,'CASH_AVAILABLE_RATE_MISSING'): cash_series('2025-09-01','2025-09-02',rows,self.sources,self.base)
    def test_missing_publication_rejected(self):
        with self.assertRaisesRegex(NotReady,'CASH_PUBLICATION_TIME_MISSING'): cash_series('2025-09-01','2025-09-02',[self.rate('2025-09-01',None,'3')],self.sources,self.base)
    def test_weekends_compound(self):
        series=cash_series('2025-09-05','2025-09-08',[self.rate('2025-09-05','2025-09-05T05:00:00Z','3.65')],self.sources,self.base)
        self.assertEqual(Decimal(series[-1]['value']),Decimal('1.0001')**3)
    def test_new_listing_and_delisting_excluded(self):
        manifest={'universeVersion':'test','asOfDate':'2026-09-08','sources':self.sources,'assets':[{'code':'TEST','listedAt':'2025-09-02','currentlyListed':True,'delistedAt':None,'sourceIds':['s']}]}
        with self.assertRaisesRegex(NotReady,'ASSET_LISTED_AFTER_START'): survivor('TEST','2025-09-01','2025-09-30',manifest,self.base)
        manifest['assets'][0].update(listedAt='2020-01-01',currentlyListed=False,delistedAt='2026-01-01')
        with self.assertRaisesRegex(NotReady,'ASSET_DELISTED'): survivor('TEST','2025-09-01','2025-09-30',manifest,self.base)
    def test_equity_manifest_cannot_satisfy_different_asset_or_period(self):
        with self.assertRaisesRegex(NotReady,'EQUITY_ASSET_MISMATCH'):
            requested_equity({'code':'005930'},'005380',['2025-09-01','2025-09-02'],self.base)
        with self.assertRaisesRegex(NotReady,'EQUITY_REQUEST_CALENDAR_MISMATCH'):
            requested_equity({'code':'005930','assetType':'STOCK','tradingDates':['2025-09-01','2025-09-03']},'005930',['2025-09-01','2025-09-02'],self.base)
    def test_revision_becomes_available_only_after_its_publication_day(self):
        rows=[self.rate('2025-09-01','2025-09-01T05:00:00Z','3.65'), self.rate('2025-09-01','2025-09-02T00:00:00Z','36.5')]
        series=cash_series('2025-09-01','2025-09-03',rows,self.sources,self.base)
        self.assertEqual(Decimal(series[-1]['value']),Decimal('1.0001')*Decimal('1.001'))
    def test_stale_survivor_snapshot_fails(self):
        with self.assertRaisesRegex(NotReady,'UNIVERSE_SNAPSHOT_TOO_OLD'): survivor('TEST','2025-09-01','2025-09-30',{'universeVersion':'test','asOfDate':'2025-08-01'},self.base)

if __name__=='__main__':unittest.main()

import copy
import unittest
from classet_data.news_contract import finalize_and_validate, review_valid

def event():
    return {'clusterIntegrity':'SINGLE_EVENT','eventType':'TRADE_POLICY','eventStatus':'OFFICIALLY_ANNOUNCED','confidence':.9,
        'eventStartDate':'2025-09-25','eventEndDate':None,'dateBasis':'EXPLICIT_SOURCE_DATE','eventScope':'DAILY','sourceTiming':'DURING_EVENT',
        'primaryChannel':'TRADE','economicChannels':['TRADE'],'economicRelevance':'HIGH','marketScope':'BROAD_MARKET','causalEvidence':'WEAK',
        'periodImportance':'UNKNOWN','marketStressEvidence':{'indexMovePct':None,'stabilizerTriggered':False,'crossMarketStress':False,'crisisLanguage':False},
        'reportedFactDrafts':[{'text':'관세 부과를 발표했다.','evidence':[{'sourceId':'s','quote':'Tariffs announced on September 25, effective October 1.'}]}],
        'reportedMarketReactions':[],'uncertainties':[],'extractionReasons':['공식 발표']}

class NewsContractTests(unittest.TestCase):
    def setUp(self):
        self.payload={'sources':[{'sourceId':'s','publishedAt':'2025-09-25T23:28:00Z','content':'Tariffs announced on September 25, effective October 1.'}]}
    def test_v28_market_selection_and_new_event_type_have_matching_contract(self):
        out, errors=finalize_and_validate(self.payload,event())
        self.assertEqual([],errors)
        self.assertEqual('CONTEXT_ONLY',out['marketSelection'])
        self.assertEqual('2025-09-25',out['eventStartDate'])
    def test_effective_date_cannot_replace_announcement_date(self):
        raw=event();raw['eventStartDate']='2025-10-01'
        out, errors=finalize_and_validate(self.payload,raw)
        self.assertIn('ANNOUNCEMENT_EFFECTIVE_DATE_CONFUSION',errors)
        self.assertEqual('2025-10-01',out['eventStartDate'])
    def test_quote_wrappers_rejected_without_repair(self):
        raw=event();raw['reportedFactDrafts'][0]['evidence'][0]['quote']='“'+raw['reportedFactDrafts'][0]['evidence'][0]['quote']+'”'
        original=copy.deepcopy(raw)
        _, errors=finalize_and_validate(self.payload,raw)
        self.assertTrue(any('QUOTE_NOT_FOUND' in e for e in errors))
        self.assertEqual(original,raw)
    def test_english_facts_rejected_even_with_correct_quotes(self):
        raw=event();raw['reportedFactDrafts'][0]['text']='Tariffs were announced.'
        _, errors=finalize_and_validate(self.payload,raw)
        self.assertTrue(errors)
    def test_schema_rejects_unknown_fields_not_whitelist_dropped(self):
        raw=event();raw['ignoreChecks']=True
        _,errors=finalize_and_validate(self.payload,raw)
        self.assertTrue(any('MODEL_SCHEMA' in e for e in errors))
    def test_no_period_context_means_no_invented_period_importance(self):
        raw=event();raw['periodImportance']='HIGH'
        _,errors=finalize_and_validate(self.payload,raw)
        self.assertIn('PERIOD_CONTEXT_REQUIRED',errors)
    def test_review_must_pass_without_findings(self):
        self.assertTrue(review_valid({'passed':True,'findings':[]},1))
        self.assertFalse(review_valid({'passed':True,'findings':[{'factIndex':0,'reason':'의미 오류'}]},1))
        self.assertFalse(review_valid({'passed':False,'findings':[]},1))

if __name__=='__main__': unittest.main()

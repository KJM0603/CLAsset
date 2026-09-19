import copy
import unittest
from classet_data.news_contract import (
    CONTRACT_FAMILY, REPAIR_INSTRUCTION, VERSION, contract, finalize_and_validate, prepare_model_payload, review_valid,
)

CONTENT = ('South Korea announced tariffs on September 25, effective October 1. Officials said exporters were notified the same day. '
           'Markets fell 1.2 percent after the news.')


def base():
    return {'clusterIntegrity':'SINGLE_EVENT','eventType':'TRADE_POLICY','eventStatus':'OFFICIALLY_ANNOUNCED','confidence':.9,
        'eventStartDate':'2025-09-25','eventEndDate':None,'dateBasis':'EXPLICIT_SOURCE_DATE','eventScope':'DAILY','sourceTiming':'DURING_EVENT',
        'primaryChannel':'TRADE','economicChannels':['TRADE'],'economicRelevance':'HIGH','marketScope':'BROAD_MARKET','causalEvidence':'WEAK',
        'periodImportance':'UNKNOWN','marketStressEvidence':{'indexMovePct':None,'stabilizerTriggered':False,'crossMarketStress':False,'crisisLanguage':False},
        'reportedMarketReactions':[],'uncertainties':[],'extractionReasons':['공식 발표']}


def event_v28():
    raw = base()
    raw['reportedFactDrafts'] = [{'text':'한국이 관세 부과를 발표했다.','evidence':[{'sourceId':'s','quote':'South Korea announced tariffs on September 25, effective October 1.'}]}]
    return raw


def event_v29(sentence_ids=(1,)):
    raw = base()
    raw['reportedFactDrafts'] = [{'text':'관세 부과를 발표했다.','evidence':[{'sourceId':'s','sentenceIds':list(sentence_ids)}]}]
    return raw


class NewsContractV29Tests(unittest.TestCase):
    def setUp(self):
        self.payload = {'clusterId': 'c1', 'marketTimezone': 'Asia/Seoul', 'analysisMode': 'CATALOG',
                        'sources':[{'sourceId':'s','sourceType':'PRESS','publisher':'example.org','title':'Tariffs','url':'https://example.org/t',
                                    'publishedAt':'2025-09-25T23:28:00Z','language':'en','contentStatus':'AVAILABLE','content':CONTENT}]}

    def test_default_family_is_v210_and_version_bumped(self):
        self.assertEqual('v2.10', CONTRACT_FAMILY)
        self.assertEqual('v2.10-pipeline.1', VERSION)  # the prompt is in the cache preimage, so this retires v2.9 extractions
        prompt, schema = contract()
        self.assertIn('문장 번호', prompt)
        # v2.10 exists to name the field that holds the date.  v2.9 described the
        # date rules only through dateBasis values and never mentioned
        # eventStartDate, and the model filled the basis while leaving the date
        # null in 13 of 23 first-pass failures.
        self.assertIn('eventStartDate', prompt)
        self.assertEqual(['sourceId', 'sentenceIds'], schema['$defs']['evidenceStatements']['items']['properties']['evidence']['items']['required'])
        self.assertIn('sentence ids', REPAIR_INSTRUCTION)

    def test_model_payload_is_numbered_but_original_payload_is_untouched(self):
        prepared = prepare_model_payload(self.payload)
        self.assertTrue(prepared['sources'][0]['content'].startswith('[1] South Korea announced'))
        self.assertIn('\n[3] Markets fell', prepared['sources'][0]['content'])
        self.assertEqual(CONTENT, self.payload['sources'][0]['content'])
        self.assertNotIn('contentFormat', self.payload)

    def test_sentence_ids_become_exact_quotes_and_output_keeps_v28_shape(self):
        raw = event_v29([1])
        original = copy.deepcopy(raw)
        out, errors = finalize_and_validate(self.payload, raw)
        self.assertEqual([], errors)
        quote = out['reportedFactDrafts'][0]['evidence'][0]['quote']
        self.assertEqual('South Korea announced tariffs on September 25, effective October 1.', quote)
        self.assertIn(quote, CONTENT)
        self.assertNotIn('sentenceIds', out['reportedFactDrafts'][0]['evidence'][0])
        self.assertEqual(original, raw)  # raw never edited in place
        self.assertEqual('2025-09-25', out['eventStartDate'])

    def test_contiguous_ids_span_the_source_text_exactly(self):
        out, errors = finalize_and_validate(self.payload, event_v29([1, 2]))
        self.assertEqual([], errors)
        self.assertEqual(CONTENT[:CONTENT.index(' Markets')], out['reportedFactDrafts'][0]['evidence'][0]['quote'])

    def test_invalid_or_gapped_sentence_ids_are_rejected(self):
        for ids in ([9], [1, 9]):
            _, errors = finalize_and_validate(self.payload, event_v29(ids))
            self.assertTrue(any('SENTENCE_IDS_INVALID' in e for e in errors), ids)

    def test_gapped_and_duplicate_ids_become_separate_exact_quotes(self):
        out, errors = finalize_and_validate(self.payload, event_v29([3, 1, 1]))
        self.assertEqual([], errors)
        quotes = [item['quote'] for item in out['reportedFactDrafts'][0]['evidence']]
        self.assertEqual(['South Korea announced tariffs on September 25, effective October 1.', 'Markets fell 1.2 percent after the news.'], quotes)
        _, errors = finalize_and_validate(self.payload, event_v29([0]))  # below the schema minimum
        self.assertTrue(any('MODEL_SCHEMA' in e for e in errors))

    def test_copied_quote_field_is_a_schema_error_in_v29(self):
        _, errors = finalize_and_validate(self.payload, event_v28())
        self.assertTrue(any('MODEL_SCHEMA' in e for e in errors))

    def test_period_importance_is_normalised_not_rejected_without_period(self):
        raw = event_v29([1]); raw['periodImportance'] = 'HIGH'
        out, errors = finalize_and_validate(self.payload, raw)
        self.assertEqual([], errors)
        self.assertEqual('UNKNOWN', out['periodImportance'])
        self.assertEqual('HIGH', raw['periodImportance'])

    def test_english_facts_and_unknown_fields_still_rejected(self):
        raw = event_v29([1]); raw['reportedFactDrafts'][0]['text'] = 'Tariffs were announced.'
        _, errors = finalize_and_validate(self.payload, raw)
        self.assertTrue(errors)
        raw = event_v29([1]); raw['ignoreChecks'] = True
        _, errors = finalize_and_validate(self.payload, raw)
        self.assertTrue(any('MODEL_SCHEMA' in e for e in errors))

    def test_missing_event_date_is_a_repairable_error_when_the_text_names_a_date(self):
        # Review P1: the article says "September 25"; the publication timestamp (09-26 KST) must not replace it.
        raw = event_v29([1]); raw['eventStartDate'] = None; raw['dateBasis'] = 'UNKNOWN'; raw['eventStatus'] = 'REALIZED'
        out, errors = finalize_and_validate(self.payload, raw)
        self.assertIsNone(out)
        self.assertEqual(1, len(errors))
        self.assertTrue(errors[0].startswith('EVENT_DATE_MISSING'))
        self.assertIn('sources: s', errors[0])
        self.assertIsNone(raw['eventStartDate'])  # raw untouched

    def test_missing_event_date_with_korean_day_mention_is_not_replaced(self):
        payload = copy.deepcopy(self.payload)
        payload['sources'][0]['content'] = '美 상무부는 26일(현지시간) 인텔 보조금을 확정했다. 시장은 이를 예상했다.'
        raw = event_v29([1]); raw['eventStartDate'] = None; raw['dateBasis'] = 'UNKNOWN'; raw['eventStatus'] = 'REALIZED'
        raw['reportedFactDrafts'][0]['text'] = '보조금을 확정했다.'
        out, errors = finalize_and_validate(payload, raw)
        self.assertIsNone(out)
        self.assertTrue(errors[0].startswith('EVENT_DATE_MISSING'))

    def test_claimed_source_date_with_null_date_is_an_error(self):
        raw = event_v29([1]); raw['eventStartDate'] = None; raw['dateBasis'] = 'EXPLICIT_SOURCE_DATE'
        out, errors = finalize_and_validate(self.payload, raw)
        self.assertIsNone(out)
        self.assertIn('EVENT_DATE_MISSING: dateBasis claims a source date but eventStartDate is null', errors)

    def test_publication_date_stands_in_only_for_a_dateless_article_and_is_flagged(self):
        payload = copy.deepcopy(self.payload)
        payload['sources'][0]['content'] = 'The Bank of Korea held rates and said exporters were notified. Markets fell 1.2 percent after the news.'
        raw = event_v29([1]); raw['eventStartDate'] = None; raw['dateBasis'] = 'UNKNOWN'; raw['eventStatus'] = 'REALIZED'
        raw['reportedFactDrafts'][0]['text'] = '금리를 동결했다.'
        out, errors = finalize_and_validate(payload, raw)
        self.assertEqual([], errors)
        self.assertEqual('2025-09-26', out['eventStartDate'])  # 2025-09-25T23:28Z is 09-26 in Seoul
        self.assertEqual('2025-09-26', out['eventEndDate'])
        self.assertEqual('PUBLISHED_AT_KST_FALLBACK', out['dateBasis'])
        self.assertIn('사건 날짜가 원문에 없어 가장 이른 발행일(KST)로 대체했습니다.', out['uncertainties'])
        self.assertNotEqual('REJECT', out['decision'])
        self.assertIsNone(raw['eventStartDate'])  # raw untouched

    def test_effective_date_cannot_replace_announcement_date(self):
        raw = event_v29([1]); raw['eventStartDate'] = '2025-10-01'
        out, errors = finalize_and_validate(self.payload, raw)
        self.assertIn('ANNOUNCEMENT_EFFECTIVE_DATE_CONFUSION', errors)


class NewsContractV28RegressionTests(unittest.TestCase):
    """Stored v2.8 responses must still be re-evaluable for paired comparisons."""

    def setUp(self):
        self.payload = {'sources':[{'sourceId':'s','publishedAt':'2025-09-25T23:28:00Z','content':CONTENT}]}

    def test_v28_market_selection_and_new_event_type_have_matching_contract(self):
        out, errors = finalize_and_validate(self.payload, event_v28(), family='v2.8')
        self.assertEqual([], errors)
        self.assertEqual('CONTEXT_ONLY', out['marketSelection'])

    def test_quote_wrappers_rejected_without_repair(self):
        raw = event_v28(); raw['reportedFactDrafts'][0]['evidence'][0]['quote'] = '“' + raw['reportedFactDrafts'][0]['evidence'][0]['quote'] + '”'
        original = copy.deepcopy(raw)
        _, errors = finalize_and_validate(self.payload, raw, family='v2.8')
        self.assertTrue(any('QUOTE_NOT_FOUND' in e for e in errors))
        self.assertEqual(original, raw)

    def test_no_period_context_means_no_invented_period_importance(self):
        raw = event_v28(); raw['periodImportance'] = 'HIGH'
        _, errors = finalize_and_validate(self.payload, raw, family='v2.8')
        self.assertIn('PERIOD_CONTEXT_REQUIRED', errors)

    def test_v28_payload_is_passed_through_unnumbered(self):
        self.assertIs(self.payload, prepare_model_payload(self.payload, family='v2.8'))

    def test_review_must_pass_without_findings(self):
        self.assertTrue(review_valid({'passed':True,'findings':[]},1))
        self.assertFalse(review_valid({'passed':True,'findings':[{'factIndex':0,'reason':'의미 오류'}]},1))
        self.assertFalse(review_valid({'passed':False,'findings':[]},1))


if __name__ == '__main__':
    unittest.main()

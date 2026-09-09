"""Assemble exact interval lookups without rewriting actual model output."""
from __future__ import annotations

import json
from pathlib import Path

from classet_news.query import build_issue_response

from .backtest_collect import ROOT
from .news import utc_now
from .news_contract import VERSION
from .storage import write_json, digest

# Reviewed display translations only; extraction evidence and API snapshots stay intact.
TITLE_TRANSLATIONS = {
    "Seoul shares set new record high on eased woes over tough capital gains taxation": "주식 양도차익 과세 강화 우려 완화에 한국 증시 사상 최고치",
    "Federal Reserve issues FOMC statement": "미 연준, 연방공개시장위원회(FOMC) 성명 발표",
    "Seoul stocks crash by more than 7 pct, Korean won at 11-year low": "한국 증시 7% 넘게 급락…원화 가치 11년 만에 최저",
    "Federal Reserve announces temporary U.S. dollar liquidity arrangements with other central banks": "미 연준, 다른 중앙은행들과 임시 달러 유동성 공급 협정 발표",
    "Federal Reserve announces extensive new measures to support the economy": "미 연준, 경제 지원을 위한 광범위한 추가 조치 발표",
}


def build():
    runs = []
    for index, (period, label, news_folder) in enumerate([
        ("september-2025", "2025년 9월 · 한 달 검증", "news-september"),
        ("five-years", "2020~2024년 · 5년 검증", "news-historical"),
    ], 1):
        result_path = ROOT / period / "reference-result.json"
        entry = {"id": period, "label": label, "status": "COLLECTING", "issueResponses": []}
        if result_path.exists():
            result = json.loads(result_path.read_text(encoding="utf-8"))
            entry.update({"status": "COMPLETE", "result": result})
            current_folder = ROOT / (news_folder + '-v28')
            snapshot_path = current_folder / 'issue-snapshot.json'
            entry['newsVersion'] = 'UNVERIFIED'
            report_path = current_folder / 'result.json'
            if report_path.exists():
                checked = json.loads(report_path.read_text(encoding='utf-8'))
                entry['newsVersion'] = checked.get('extractorVersion', 'UNVERIFIED')
                state_path = current_folder / 'revalidation-state.json'
                if state_path.exists() and json.loads(state_path.read_text(encoding='utf-8')).get('status') != 'COMPLETE':
                    entry['newsStatus'] = 'PREVIOUS_SUCCESS_REVALIDATION_PENDING'
                if checked.get('snapshotSha256') and checked['snapshotSha256'] != digest(snapshot_path.read_bytes()):
                    entry['newsStatus'] = 'SNAPSHOT_INTEGRITY_FAILED'
                failures = [failure for source in checked.get('results', []) for failure in source.get('failures', [])]
                entry['newsDiagnostics'] = {'candidateCount':len(checked.get('sources', {})), 'publishedCount':checked.get('publishedCount', 0),
                    'reviewOrFailureCount':len(failures), 'completeHistoricalCoverage':False,
                    'failureCodes':sorted({failure['code'] for failure in failures}), 'discovery':'PRESERVED_WEB_SEARCH_SAMPLE'}
            readiness_path = ROOT / 'financial-readiness.json'
            if readiness_path.exists():
                entry['financialReadiness'] = next((r for r in json.loads(readiness_path.read_text(encoding='utf-8'))['runs'] if r['period'] == period), None)
            if snapshot_path.exists() and entry.get('newsStatus') != 'SNAPSHOT_INTEGRITY_FAILED':
                snapshot = json.loads(snapshot_path.read_text(encoding="utf-8"))
                if period == 'september-2025':
                    merged = {issue['issueId']:issue for issue in snapshot['issues']}
                    extra_versions = []
                    extra_root = ROOT.parent / 'mdd-backfill-september-2025' / 'runs'
                    for manifest in sorted(extra_root.glob('*/manifest.json')):
                        try:
                            run_manifest = json.loads(manifest.read_text(encoding='utf-8'))
                            collected = run_manifest.get('news', {})
                            extra_path = manifest.parent / 'issue-snapshot.json'
                            if collected.get('extractorVersion') != entry['newsVersion'] or collected.get('status') != 'PROCESSED' or not extra_path.exists():
                                continue
                            extra = json.loads(extra_path.read_text(encoding='utf-8'))
                            if extra['issues']:
                                merged.update({issue['issueId']:issue for issue in extra['issues']})
                                extra_versions.append(extra['issueDataVersion'])
                        except (ValueError, KeyError, OSError):
                            continue
                    if extra_versions:
                        snapshot = {**snapshot, 'issues':list(merged.values()), 'issueDataVersion':'combined-' + digest(json.dumps(merged,sort_keys=True,ensure_ascii=False).encode())[:20]}
                        write_json(ROOT / 'combined-news' / (snapshot['issueDataVersion'] + '.json'), snapshot)
                    entry.setdefault('newsDiagnostics', {})['additionalGdeltVersions'] = extra_versions
                entry["issueResponses"] = [build_issue_response(snapshot, portfolio_id=index, result_id=index,
                                            expected_issue_data_version=snapshot["issueDataVersion"], interval=interval)
                                            for interval in result["intervals"]]
                write_json(ROOT / period / "interval-news-responses.json", entry["issueResponses"])
            else:
                entry.setdefault("newsStatus", "UNAVAILABLE")
        runs.append(entry)
    dashboard = {"generatedAt": utc_now(), "mode": "PRICE_ONLY_NEWS_REFERENCE", "runs": runs,
                 "titleTranslations": TITLE_TRANSLATIONS,
                 "newsDiscovery": "WEB_SEARCH_CURATED_NOT_FULL_GDELT", "qaFindings": [
                     {"title": "현재 뉴스는 v2.8과 추가 검증 정책으로 재실행했습니다", "detail": "프롬프트·모델 출력·후처리 형식을 v2.8로 통일했습니다. 원문 인용, 발표일과 시행일, 한국어 사실 문장, 의미 검수와 제목 번역을 거칩니다. 최초 응답과 최대 한 번의 재추출 기록을 모두 보존합니다."},
                     {"title": "모델 의미 검수도 완전하지 않습니다", "detail": "추가 검수에서 정상 번역과 수치 변환까지 잘못 반려하는 사례가 확인됐습니다. 반려 결과를 임의로 통과시키지 않았습니다. 통과한 문장도 정확성을 보장하지 않으며 원문과 함께 확인해야 합니다."},
                     {"title": "검색 표본과 연속 수집을 구분합니다", "detail": "이 화면의 뉴스는 보존한 실제 검색 표본을 재검증한 결과입니다. 최대낙폭 구간의 GDELT 연속 수집은 별도 체크포인트로 시작했으며 전체 구간 수집을 완료한 것은 아닙니다. 빈 결과는 해당 구간의 금융 뉴스가 존재하지 않는다는 뜻이 아닙니다."},
                     {"title": "총수익 계산 코드와 실제 데이터 준비를 구분합니다", "detail": "배당락일 재투자·분할·과거 금리 공개시각·상장 이력 검사를 추가했습니다. 공식 배당 및 기업행위 원장이 아직 없어 기존 숫자는 배당 제외 참고 계산으로 유지합니다. 금융 준비 상태에 누락 항목을 표시합니다."},
                 ]}
    write_json(ROOT / "dashboard.json", dashboard)
    return dashboard


if __name__ == "__main__":
    result = build()
    print(json.dumps({entry["id"]: {"status": entry["status"], "newsCounts": [len(response["issues"]) for response in entry["issueResponses"]]} for entry in result["runs"]}))

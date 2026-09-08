package com.classet.engine.demo;

import com.classet.engine.api.IssueRef;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 데모 전용 모의 경제 이슈 — 구간↔이슈 매칭(IssueMatcher) 동작을 눈으로 확인하기 위한 것.
 * 실제 이슈는 데이터 담당의 GDELT 파이프라인 산출물로 대체된다 (사실·출처·영향 경로 포함).
 */
final class MockIssues {

    private MockIssues() {
    }

    private static final Map<Long, String> TITLES = Map.ofEntries(
            Map.entry(1L, "[모의] 국내 코로나19 첫 확진자 발생"),
            Map.entry(2L, "[모의] WHO 팬데믹 선언"),
            Map.entry(3L, "[모의] 미 연준 기준금리 0% 인하와 양적완화 발표"),
            Map.entry(4L, "[모의] 한국은행 기준금리 0.5%p 인하"),
            Map.entry(5L, "[모의] 미중 1단계 무역합의 서명"),
            Map.entry(6L, "[모의] WTI 원유 선물 마이너스 가격 기록"),
            Map.entry(7L, "[모의] 미 연준 테이퍼링 시사"),
            Map.entry(8L, "[모의] 러시아-우크라이나 전쟁 발발"),
            Map.entry(9L, "[모의] 미 연준 자이언트 스텝 금리 인상"),
            Map.entry(10L, "[모의] 실리콘밸리은행 파산"),
            Map.entry(11L, "[모의] 브렉시트 국민투표 가결"),
            Map.entry(12L, "[모의] 미국 대선 결과 확정"),
            Map.entry(13L, "[모의] 사드 배치 결정과 중국 제재"),
            Map.entry(14L, "[모의] 엔화 급락과 일본은행 정책 수정"),
            Map.entry(15L, "[모의] 미국 신용등급 강등"));

    static final List<IssueRef> ALL = List.of(
            new IssueRef(1L, LocalDate.of(2020, 1, 20), LocalDate.of(2020, 1, 20), 0.90),
            new IssueRef(2L, LocalDate.of(2020, 3, 11), LocalDate.of(2020, 3, 11), 0.95),
            new IssueRef(3L, LocalDate.of(2020, 3, 15), LocalDate.of(2020, 3, 23), 0.85),
            new IssueRef(4L, LocalDate.of(2020, 3, 16), LocalDate.of(2020, 3, 16), 0.80),
            new IssueRef(5L, LocalDate.of(2020, 1, 15), LocalDate.of(2020, 1, 15), 0.70),
            new IssueRef(6L, LocalDate.of(2020, 4, 20), LocalDate.of(2020, 4, 21), 0.88),
            new IssueRef(7L, LocalDate.of(2021, 8, 27), LocalDate.of(2021, 8, 27), 0.72),
            new IssueRef(8L, LocalDate.of(2022, 2, 24), LocalDate.of(2022, 3, 10), 0.93),
            new IssueRef(9L, LocalDate.of(2022, 6, 15), LocalDate.of(2022, 6, 15), 0.87),
            new IssueRef(10L, LocalDate.of(2023, 3, 10), LocalDate.of(2023, 3, 17), 0.86),
            new IssueRef(11L, LocalDate.of(2016, 6, 24), LocalDate.of(2016, 6, 27), 0.89),
            new IssueRef(12L, LocalDate.of(2016, 11, 9), LocalDate.of(2016, 11, 9), 0.84),
            new IssueRef(13L, LocalDate.of(2017, 3, 7), LocalDate.of(2017, 3, 15), 0.75),
            new IssueRef(14L, LocalDate.of(2022, 9, 22), LocalDate.of(2022, 10, 21), 0.71),
            new IssueRef(15L, LocalDate.of(2023, 8, 1), LocalDate.of(2023, 8, 2), 0.78));

    static String titleOf(long issueId) {
        return TITLES.getOrDefault(issueId, "[모의] 경제 이슈 " + issueId);
    }
}

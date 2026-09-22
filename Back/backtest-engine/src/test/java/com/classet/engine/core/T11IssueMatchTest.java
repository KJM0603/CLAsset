package com.classet.engine.core;

import com.classet.engine.api.IssueRef;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** T11: 구간 ↔ 이슈 매칭 — 하루 이상 겹침, 결정적 순서, 최대 3개 (v3.2 5.5) */
class T11IssueMatchTest {

    private static final LocalDate S = LocalDate.of(2020, 10, 1);
    private static final LocalDate E = LocalDate.of(2020, 10, 31);

    private static IssueRef issue(long id, String start, String end, double score) {
        return new IssueRef(id, LocalDate.parse(start), LocalDate.parse(end), score);
    }

    @Test
    @DisplayName("T11: 경계 — 하루라도 겹치면 포함, 인접(겹침 0일)은 제외")
    void overlapBoundaries() {
        List<IssueRef> issues = List.of(
                issue(1, "2020-09-25", "2020-10-01", 0.5), // 끝이 구간 시작일 → 1일 겹침 ✓
                issue(2, "2020-09-25", "2020-09-30", 0.9), // 구간 전 종료 ✗
                issue(3, "2020-10-31", "2020-11-05", 0.5), // 시작이 구간 마지막 날 → 1일 겹침 ✓
                issue(4, "2020-11-01", "2020-11-02", 0.9)  // 구간 후 시작 ✗
        );
        List<IssueRef> out = IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT);
        assertEquals(List.of(1L, 3L), out.stream().map(IssueRef::issueId).toList());
    }

    @Test
    @DisplayName("T11: 결정적 순서 — 겹침 일수 → 점수 → issueId")
    void deterministicOrder() {
        List<IssueRef> issues = List.of(
                issue(3, "2020-10-10", "2020-10-10", 0.9), // 1일, 0.9
                issue(2, "2020-10-05", "2020-10-09", 0.1), // 5일, 0.1 → 겹침 일수 우선으로 1등
                issue(1, "2020-10-20", "2020-10-20", 0.9)  // 1일, 0.9 → id로 3번보다 앞
        );
        List<IssueRef> out = IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT);
        assertEquals(List.of(2L, 1L, 3L), out.stream().map(IssueRef::issueId).toList());
    }

    @Test
    @DisplayName("T11: 최대 3개 제한")
    void limitToThree() {
        List<IssueRef> issues = List.of(
                issue(1, "2020-10-02", "2020-10-02", 0.9),
                issue(2, "2020-10-03", "2020-10-03", 0.8),
                issue(3, "2020-10-04", "2020-10-04", 0.7),
                issue(4, "2020-10-05", "2020-10-05", 0.6),
                issue(5, "2020-10-06", "2020-10-06", 0.5)
        );
        List<IssueRef> out = IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT);
        assertEquals(3, out.size());
        assertEquals(List.of(1L, 2L, 3L), out.stream().map(IssueRef::issueId).toList());
        assertTrue(out.stream().allMatch(i -> i.score() >= 0.7));
    }

    @Test
    @DisplayName("T11: 겹치는 이슈가 없으면 빈 목록 (빈 상태 표시는 화면 몫)")
    void emptyWhenNoOverlap() {
        List<IssueRef> issues = List.of(issue(1, "2021-01-01", "2021-01-05", 0.9));
        assertTrue(IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT).isEmpty());
    }

    // ── SIZE_RANKED_V1: 사건 규모 정렬과 비설명 이슈 제외 ──────────────────────

    private static IssueRef sized(long id, String start, String end, String eventType,
                                  Integer publishers, Integer articles, String burst, List<String> channels) {
        return new IssueRef(id, LocalDate.parse(start), LocalDate.parse(end), 0.75,
                eventType, publishers, articles, burst, channels);
    }

    private static List<Long> ids(List<IssueRef> out) {
        return out.stream().map(IssueRef::issueId).toList();
    }

    @Test
    @DisplayName("T11: 규모 정렬 — burst CONFIRMED → 언론사 수 → 기사 수 → 겹침 일수 → 시작일 → id")
    void sizeRankedOrder() {
        List<IssueRef> issues = List.of(
                // 언론사 174곳이지만 burst 미확인 → CONFIRMED 뒤로
                sized(1, "2020-10-02", "2020-10-02", "TRADE_POLICY", 174, 227, "NOT_CONFIRMED", List.of("TRADE")),
                // 유일한 CONFIRMED → 1등 (언론사 수가 적어도)
                sized(2, "2020-10-20", "2020-10-20", "MACRO_RELEASE", 9, 12, "CONFIRMED", List.of("INDUSTRIAL_PRODUCTION")),
                // 같은 규모(40/40)면 구간을 더 오래 덮은 3번이 4번보다 앞
                sized(3, "2020-10-05", "2020-10-09", "MONETARY_POLICY", 40, 40, "NOT_CONFIRMED", List.of("INTEREST_RATE")),
                sized(4, "2020-10-11", "2020-10-11", "MONETARY_POLICY", 40, 40, "NOT_CONFIRMED", List.of("INTEREST_RATE"))
        );
        List<IssueRef> out = IssueMatcher.match(S, E, issues, 10, IssueMatcher.SIZE_RANKED_V1);
        assertEquals(List.of(2L, 1L, 3L, 4L), ids(out));
    }

    @Test
    @DisplayName("T11: 규모 정렬 — 시장 급변 보도와 심리 채널만 있는 촉매 사건은 구간 설명에서 제외")
    void sizeRankedDropsNonExplanatoryIssues() {
        List<IssueRef> issues = List.of(
                // 코스피 9% 하락 보도: 언론사 78곳·CONFIRMED라도 수익률 곡선의 재진술이라 제외
                sized(1, "2020-10-05", "2020-10-05", "MARKET_STRESS", 78, 120, "CONFIRMED", List.of("RISK_OFF")),
                // 위험선호 채널만 있는 촉매 = 가격 움직임 자체 → 제외
                sized(2, "2020-10-06", "2020-10-06", "MARKET_CATALYST", 30, 30, "CONFIRMED", List.of("RISK_APPETITE")),
                // 실물 채널(무역)을 짚은 촉매는 유지
                sized(3, "2020-10-07", "2020-10-07", "MARKET_CATALYST", 5, 5, "NOT_CONFIRMED", List.of("RISK_APPETITE", "TRADE")),
                sized(4, "2020-10-08", "2020-10-08", "TRADE_POLICY", 3, 3, "NOT_CONFIRMED", List.of("TRADE"))
        );
        List<IssueRef> out = IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT, IssueMatcher.SIZE_RANKED_V1);
        assertEquals(List.of(3L, 4L), ids(out));
        // 옛 정책은 유형을 보지 않으므로 같은 입력에서 넷 다 후보다.
        assertEquals(4, IssueMatcher.match(S, E, issues, 10, IssueMatcher.DATE_OVERLAP_V1).size());
    }

    @Test
    @DisplayName("T11: 규모 값이 없는 데이터셋은 규모 정책에서도 겹침 일수 → 시작일 → id로 떨어진다")
    void sizeRankedWithoutRankingFallsBackToOverlapThenDate() {
        List<IssueRef> issues = List.of(
                sized(3, "2020-10-10", "2020-10-10", "TRADE_POLICY", null, null, null, List.of("TRADE")),
                sized(2, "2020-10-05", "2020-10-09", "TRADE_POLICY", null, null, null, List.of("TRADE")),
                sized(1, "2020-10-20", "2020-10-20", "TRADE_POLICY", null, null, null, List.of("TRADE"))
        );
        List<IssueRef> out = IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT, IssueMatcher.SIZE_RANKED_V1);
        // 5일 겹침이 먼저, 이후 하루짜리는 시작일 순(10일 → 20일). score·id는 관여하지 않는다.
        assertEquals(List.of(2L, 3L, 1L), ids(out));
    }

    @Test
    @DisplayName("T11: 알 수 없는 매칭 정책은 거부한다")
    void unknownPolicyRejected() {
        List<IssueRef> issues = List.of(issue(1, "2020-10-02", "2020-10-02", 0.9));
        org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                () -> IssueMatcher.match(S, E, issues, IssueMatcher.DEFAULT_LIMIT, "SOMETHING_ELSE"));
    }
}

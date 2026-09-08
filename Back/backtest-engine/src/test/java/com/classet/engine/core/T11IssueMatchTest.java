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
}

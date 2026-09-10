package com.classet.engine.core;

import com.classet.engine.api.IssueRef;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;

/**
 * 주요 변동 구간 ↔ 경제 이슈 매칭 (API 명세 v3.2 5.5).
 *
 * <ul>
 *   <li>겹침 조건: 사건 기간과 구간이 하루 이상 겹침 (기능 명세서 확정)</li>
 *   <li>결정적 순서: 겹침 일수(달력일) 내림차순 → 점수 내림차순 → issueId 오름차순
 *       — 같은 조회는 항상 같은 결과가 나온다</li>
 *   <li>최대 limit개 (기능 명세서: 구간당 최대 3개)</li>
 * </ul>
 *
 * 게시(PUBLISHED) 필터링과 issueDataVersion 스냅샷 고정은 호출자(서비스 레이어) 몫이다.
 */
public final class IssueMatcher {

    /** 기능 명세서 확정: 구간당 최대 3개 */
    public static final int DEFAULT_LIMIT = 3;

    private IssueMatcher() {
    }

    public static List<IssueRef> match(LocalDate intervalStart, LocalDate intervalEnd,
                                       Collection<IssueRef> publishedIssues, int limit) {
        Comparator<IssueRef> order = Comparator
                .comparingLong((IssueRef i) -> -overlapDays(i, intervalStart, intervalEnd))
                .thenComparingDouble(i -> -i.score())
                .thenComparingLong(IssueRef::issueId);
        return publishedIssues.stream()
                .filter(i -> overlaps(i, intervalStart, intervalEnd))
                .sorted(order)
                .limit(limit)
                .toList();
    }

    private static boolean overlaps(IssueRef issue, LocalDate start, LocalDate end) {
        return !issue.eventStart().isAfter(end) && !issue.eventEnd().isBefore(start);
    }

    private static long overlapDays(IssueRef issue, LocalDate start, LocalDate end) {
        LocalDate overlapStart = issue.eventStart().isAfter(start) ? issue.eventStart() : start;
        LocalDate overlapEnd = issue.eventEnd().isBefore(end) ? issue.eventEnd() : end;
        return ChronoUnit.DAYS.between(overlapStart, overlapEnd) + 1;
    }
}

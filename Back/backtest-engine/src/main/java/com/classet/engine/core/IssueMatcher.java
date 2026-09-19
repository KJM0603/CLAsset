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

    /** 최초 정책. score 내림차순으로 동률을 깬다. 이미 고정된 Result 를 위해 유지한다. */
    public static final String DATE_OVERLAP_V1 = "DATE_OVERLAP_V1";

    /**
     * 사건 규모 정책.
     *
     * <p>{@code score} 는 추출 신뢰도이지 사건의 크기가 아니다. 2020년 발행 26건에서
     * 서로 다른 값이 다섯 개뿐이었고 두 값이 73% 를 차지해, 동률이 나면 issueId
     * — 해시 — 로 순서가 정해졌다. 그 결과 어느 달에는 언론사 두 곳이 보도한
     * 기사가 그 달 유일하게 보도량이 튄 기사보다 위에 놓였다.
     */
    public static final String SIZE_RANKED_V1 = "SIZE_RANKED_V1";

    public static List<IssueRef> match(LocalDate intervalStart, LocalDate intervalEnd,
                                       Collection<IssueRef> publishedIssues, int limit) {
        return match(intervalStart, intervalEnd, publishedIssues, limit, DATE_OVERLAP_V1);
    }

    public static List<IssueRef> match(LocalDate intervalStart, LocalDate intervalEnd,
                                       Collection<IssueRef> publishedIssues, int limit, String policyVersion) {
        boolean sizeRanked = SIZE_RANKED_V1.equals(policyVersion);
        if (!sizeRanked && !DATE_OVERLAP_V1.equals(policyVersion)) {
            throw new IllegalArgumentException("알 수 없는 매칭 정책: " + policyVersion);
        }
        Comparator<IssueRef> order = sizeRanked
                ? Comparator
                        .comparingInt((IssueRef i) -> i.burstRank())
                        .thenComparingInt((IssueRef i) -> -i.publishers())
                        .thenComparingInt(i -> -i.articles())
                        // 같은 규모라면 구간을 더 오래 덮은 사건이 앞선다.
                        .thenComparingLong(i -> -overlapDays(i, intervalStart, intervalEnd))
                        .thenComparing(IssueRef::eventStart)
                        .thenComparingLong(IssueRef::issueId)
                : Comparator
                        .comparingLong((IssueRef i) -> -overlapDays(i, intervalStart, intervalEnd))
                        .thenComparingDouble(i -> -i.score())
                        .thenComparingLong(IssueRef::issueId);
        return publishedIssues.stream()
                .filter(i -> overlaps(i, intervalStart, intervalEnd))
                .filter(i -> !sizeRanked || i.explanatory())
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

package com.classet.engine.api;

import java.time.LocalDate;

/**
 * 경제 이슈 참조 — 매칭에 필요한 최소 필드만 갖는다.
 * 본문(사실·출처·영향 경로 등)은 서비스 레이어가 issueId로 조회한다 (API 명세 v3.2 5.5).
 *
 * @param issueId    이슈 식별자
 * @param eventStart 사건 시작일
 * @param eventEnd   사건 종료일 (단일일 사건은 시작일과 동일)
 * @param score      게시 파이프라인의 이슈 점수 (동률 정렬용, 클수록 우선)
 */
public record IssueRef(long issueId, LocalDate eventStart, LocalDate eventEnd, double score) {
    public IssueRef {
        if (eventStart == null || eventEnd == null || eventEnd.isBefore(eventStart)) {
            throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                    "이슈 사건 기간이 올바르지 않습니다: issueId=" + issueId);
        }
    }
}

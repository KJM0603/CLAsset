package com.classet.engine.api;

import java.util.List;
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
public record IssueRef(long issueId, LocalDate eventStart, LocalDate eventEnd, double score,
                      String eventType, Integer publisherCount, Integer articleCount, String burstEvidence,
                      List<String> macroVariables) {

    /** 보도량이 자기 28일 기준선 대비 실제로 튀었다는 판정. 규모 정렬의 최우선 키다. */
    public static final String BURST_CONFIRMED = "CONFIRMED";

    /**
     * 구간을 설명하지 못하는 사건 유형.
     *
     * <p>MDD·DOWN20·UP20 은 모두 수익률 곡선의 한 구간이므로, 시장 전반의 급변을
     * 보도한 이슈는 독자가 이미 보고 있는 가격 움직임을 다시 말할 뿐이다.
     */
    public static final String MARKET_STRESS = "MARKET_STRESS";

    /**
     * 정보 충격으로 분류됐지만 실물 경로를 하나도 짚지 못한 사건.
     *
     * <p>추출기는 별도 실물 채널이 없을 때 {@code RISK_APPETITE} 를 쓴다. 4% 문턱을
     * 넘지 못한 시장 급변은 프롬프트 규칙에 따라 MARKET_STRESS 가 아니라
     * MARKET_CATALYST 로 들어오는데, 그때 채널이 이것뿐이면 사건의 실체가
     * 가격 움직임 자체다.
     */
    public static final String MARKET_CATALYST = "MARKET_CATALYST";
    public static final String RISK_APPETITE = "RISK_APPETITE";

    public IssueRef {
        if (eventStart == null || eventEnd == null || eventEnd.isBefore(eventStart)) {
            throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                    "이슈 사건 기간이 올바르지 않습니다: issueId=" + issueId);
        }
    }

    /** 규모 값이 없는 데이터셋용. 옛 정렬(DATE_OVERLAP_V1)에서만 쓴다. */
    public IssueRef(long issueId, LocalDate eventStart, LocalDate eventEnd, double score) {
        this(issueId, eventStart, eventEnd, score, null, null, null, null, null);
    }

    public boolean explanatory() {
        if (MARKET_STRESS.equals(eventType)) {
            return false;
        }
        if (MARKET_CATALYST.equals(eventType) && macroVariables != null && !macroVariables.isEmpty()) {
            return macroVariables.stream().anyMatch(channel -> !RISK_APPETITE.equals(channel));
        }
        return true;
    }

    public int burstRank() {
        return BURST_CONFIRMED.equals(burstEvidence) ? 0 : 1;
    }

    public int publishers() {
        return publisherCount == null ? 0 : publisherCount;
    }

    public int articles() {
        return articleCount == null ? 0 : articleCount;
    }
}

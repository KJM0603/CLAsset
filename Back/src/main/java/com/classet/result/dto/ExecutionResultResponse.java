package com.classet.result.dto;

import com.classet.rehearsal.dto.PortfolioResponse;
import java.util.List;

/**
 * {@code POST /api/rehearsal/backtest}와 {@code GET /api/result/load}의 공통 응답이다.
 *
 * <p>성공 응답에 별도 data 래퍼를 두지 않는다. 일별 평가금액은
 * {@link ResultGraphResponse}를 통해 별도로 조회한다.
 *
 * @param portfolioId 실행 당시 투자 설정 ID
 * @param resultId 해당 실행의 계산 결과 ID
 * @param portfolio 요청 기간과 자산별 초기 투자 설정
 * @param result 실제 계산 기간과 전체 성과 요약
 * @param intervals 주요 변동 구간과 자산군별 상세
 */
public record ExecutionResultResponse(
        Long portfolioId,
        Long resultId,
        PortfolioResponse portfolio,
        ResultSummaryResponse result,
        List<ResultIntervalResponse> intervals
) {
}

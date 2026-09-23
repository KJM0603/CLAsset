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
 * @param holdings 전체 기간 종목별 비중·수익률·기여도. 주식 미투자와 종목 분해 이전 결과는 빈 배열
 */
public record ExecutionResultResponse(
        Long portfolioId,
        Long resultId,
        PortfolioResponse portfolio,
        ResultSummaryResponse result,
        List<ResultIntervalResponse> intervals,
        List<HoldingContributionResponse> holdings
) {
    public ExecutionResultResponse {
        holdings = holdings == null ? List.of() : List.copyOf(holdings);
    }

    /** 종목 분해 없는 응답. 종목 분해 이전 호출 지점과 호환된다. */
    public ExecutionResultResponse(Long portfolioId, Long resultId, PortfolioResponse portfolio,
                                   ResultSummaryResponse result, List<ResultIntervalResponse> intervals) {
        this(portfolioId, resultId, portfolio, result, intervals, List.of());
    }

}

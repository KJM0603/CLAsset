package com.classet.archive.dto;

import com.classet.result.dto.HoldingContributionResponse;
import com.classet.result.dto.ResultDetailResponse;
import com.classet.result.dto.ResultIntervalResponse;
import java.util.List;

/**
 * 보관함 전략의 설정·계산 결과·주요 구간을 함께 반환한다.
 *
 * <p>비교 결과와 일별 그래프는 각각의 Result API에서 별도로 조회한다.
 *
 * @param portfolio 저장 전략의 투자 설정
 * @param result ID를 포함한 전체 성과 요약
 * @param intervals 주요 변동 구간과 자산군별 상세
 * @param holdings 전체 기간 종목별 비중·수익률·기여도. 종목 분해 이전 결과는 빈 배열
 */
public record ArchiveDetailResponse(
        ArchiveLoadResponse portfolio,
        ResultDetailResponse result,
        List<ResultIntervalResponse> intervals,
        List<HoldingContributionResponse> holdings
) {
    public ArchiveDetailResponse {
        holdings = holdings == null ? List.of() : List.copyOf(holdings);
    }

    /** 종목 분해 없는 응답. 종목 분해 이전 호출 지점과 호환된다. */
    public ArchiveDetailResponse(ArchiveLoadResponse portfolio, ResultDetailResponse result,
                                 List<ResultIntervalResponse> intervals) {
        this(portfolio, result, intervals, List.of());
    }

}

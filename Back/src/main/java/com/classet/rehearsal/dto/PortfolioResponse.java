package com.classet.rehearsal.dto;

import com.classet.rehearsal.entity.RebalancingPolicy;
import java.time.LocalDate;
import java.util.List;

/**
 * 실행 당시 투자 설정을 복원하는 응답이다.
 *
 * <p>실행 ID는 {@link com.classet.result.dto.ExecutionResultResponse} 최상위에 있다.
 * 요청 기간을 담으며, 실제 계산 기간은 Result 응답에서 제공한다.
 *
 * @param totalAmount 초기 투자금, 원 단위
 * @param startDate 요청 분석 시작일
 * @param endDate 요청 분석 종료일
 * @param assets 실행 당시 종목 표시 정보와 자산별 투자금
 * @param rebalancing 정기 리밸런싱 정책 (계산 정책 v1.3). 리밸런싱이 있으면 자산별 투자금은 목표 비중의 기준이다
 */
public record PortfolioResponse(
        Long totalAmount,
        LocalDate startDate,
        LocalDate endDate,
        List<PortfolioAssetResponse> assets,
        RebalancingPolicy rebalancing
) {
    /** 리밸런싱 없음. v1.2 이전 호출 지점과 호환된다. */
    public PortfolioResponse(Long totalAmount, LocalDate startDate, LocalDate endDate,
                             List<PortfolioAssetResponse> assets) {
        this(totalAmount, startDate, endDate, assets, RebalancingPolicy.NONE);
    }
}

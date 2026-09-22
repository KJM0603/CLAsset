package com.classet.result.dto;

import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.entity.RebalancingPolicy;
import java.time.LocalDate;
import java.util.List;

/**
 * 기준 Portfolio에 연결된 비교 전략들의 설정과 계산 결과를 반환한다.
 *
 * <p>비교 생성 시점과 SAVED의 연결 정책은 후속 구현에서 결정한다.
 * 이 DTO는 비교를 생성하거나 재계산하지 않는다.
 *
 * @param portfolioId 비교 기준 원본 Portfolio ID
 * @param comparisons 비교 전략별 결과 목록
 */
public record ResultComparisonResponse(
        Long portfolioId,
        List<Comparison> comparisons
) {
    /**
     * 비교 전략 하나의 투자 설정과 결과를 묶는다.
     *
     * @param comparisonType 비교 유형
     * @param portfolio 비교용 자식 Portfolio의 설정
     * @param result 비교 실행의 ID 포함 성과 요약
     * @param intervals 구간별 자산 상세를 포함한 주요 변동 구간
     */
    public record Comparison(
            Type comparisonType,
            Portfolio portfolio,
            ResultDetailResponse result,
            List<ResultIntervalResponse> intervals
    ) {
    }

    /**
     * 비교 실행의 투자 설정과 그래프 조회용 Portfolio ID를 제공한다.
     *
     * @param portfolioId 비교용 자식 Portfolio ID
     * @param totalAmount 초기 투자금, 원 단위
     * @param startDate 요청 분석 시작일
     * @param endDate 요청 분석 종료일
     * @param assets 비교 실행 당시의 종목과 자산별 초기 투자금
     */
    public record Portfolio(
            Long portfolioId,
            Long totalAmount,
            LocalDate startDate,
            LocalDate endDate,
            List<PortfolioAssetResponse> assets,
            RebalancingPolicy rebalancing
    ) {
        /** 리밸런싱 없음. v1.2 이전 호출 지점과 호환된다. */
        public Portfolio(Long portfolioId, Long totalAmount, LocalDate startDate, LocalDate endDate,
                         List<PortfolioAssetResponse> assets) {
            this(portfolioId, totalAmount, startDate, endDate, assets, RebalancingPolicy.NONE);
        }
    }

    /**
     * 비교 전략 유형. 시스템 생성 유형만 응답한다.
     * 계산 정책 v1.2 실행은 앞 세 유형만 만들고, MAX_RETURN·MIN_MDD·MDD_DEFENSE는 v1.1 이전 실행의 저장 결과에서만 나온다.
     */
    public enum Type {
        /** 내 낙폭 이하에서 가장 많이 오른 배분. 최대 낙폭이 원본 이하이면서 누적 수익률이 원본보다 높은 조합 중 수익률 최대. */
        SAME_RISK_MAX_RETURN,
        /** 내 수익률 이상에서 가장 덜 떨어진 배분. 누적 수익률이 원본 이상이면서 낙폭이 원본보다 작은 조합 중 낙폭 최소. */
        SAME_RETURN_MIN_RISK,
        /** 가장 적게 바꿔서 나보다 나은 배분. 수익률·낙폭 모두 원본 이상인 조합 중 원본 비중과 가장 가까운 것. */
        NEAREST_BETTER,
        /** 같은 배분, 리밸런싱만 다르게 (v1.3). 원본과 비중은 같고 {@code portfolio.rebalancing}이 반대다. */
        REBALANCING_TOGGLE,
        /** (v1.1 이전) 같은 조건에서 누적 수익률이 가장 높은 전략. */
        MAX_RETURN,
        /** (v1.1 이전) 같은 조건에서 낙폭의 크기가 가장 작은 전략. 음수 수치의 최솟값을 뜻하지 않는다. */
        MIN_MDD,
        /** (v1.1 이전) 원본 전략의 MDD 구간에서 방어력이 가장 높은 전략. */
        MDD_DEFENSE,
        /** 조건에 맞는 본인의 저장 전략. 구체적인 연결·보관 정책은 후속 합의 대상이다. */
        SAVED
    }
}

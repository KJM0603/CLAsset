package com.classet.result.dto;

import com.classet.rehearsal.dto.PortfolioAssetResponse;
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
            List<PortfolioAssetResponse> assets
    ) {
    }

    /** 비교 전략 유형. 이번 API에서는 시스템 생성 세 유형만 응답한다. */
    public enum Type {
        /** 같은 조건에서 누적 수익률이 가장 높은 전략. */
        MAX_RETURN,
        /** 같은 조건에서 낙폭의 크기가 가장 작은 전략. 음수 수치의 최솟값을 뜻하지 않는다. */
        MIN_MDD,
        /** 원본 전략의 MDD 구간에서 방어력이 가장 높은 전략. */
        MDD_DEFENSE,
        /** 조건에 맞는 본인의 저장 전략. 구체적인 연결·보관 정책은 후속 합의 대상이다. */
        SAVED
    }
}

package com.classet.result.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 백테스트 실행 및 결과 재조회에서 사용하는 전체 성과 요약이다.
 *
 * <p>결과 ID는 바깥 {@link ExecutionResultResponse}에 있다.
 * 계산된 금액과 비율은 변환·반올림 없이 전달한다.
 *
 * @param actualStartDate 실제 계산 시작일
 * @param actualEndDate 실제 계산 종료일
 * @param finalValue 종료 시점 전체 평가금액, 원 단위
 * @param returnRate 누적 소수 수익률, 예: 0.32는 32%
 * @param maxDrawdown 최대 낙폭의 소수 비율, 0 또는 음수
 * @param endAssetRatios 종료 시점의 자산군별 소수 비중
 * @param versions 실행 당시 데이터와 계산 정책 버전
 * @param rebalanceCount 리밸런싱 실행 횟수. 계산 정책 v1.3 이전 결과는 null, 없음 정책은 0
 * @param rebalanceTurnover 누적 매매금액, 원 단위. v1.3 이전 결과는 null
 */
public record ResultSummaryResponse(
        LocalDate actualStartDate,
        LocalDate actualEndDate,
        Long finalValue,
        BigDecimal returnRate,
        BigDecimal maxDrawdown,
        List<AssetRatioResponse> endAssetRatios,
        ResultVersionResponse versions,
        Integer rebalanceCount,
        Long rebalanceTurnover
) {
    /** 리밸런싱 값이 없는 요약. v1.2 이전 호출 지점과 호환된다. */
    public ResultSummaryResponse(LocalDate actualStartDate, LocalDate actualEndDate, Long finalValue,
                                 BigDecimal returnRate, BigDecimal maxDrawdown,
                                 List<AssetRatioResponse> endAssetRatios, ResultVersionResponse versions) {
        this(actualStartDate, actualEndDate, finalValue, returnRate, maxDrawdown, endAssetRatios, versions, null, null);
    }
}

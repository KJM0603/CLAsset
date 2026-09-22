package com.classet.result.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 비교 및 보관함 상세에서 사용하는 ID 포함 성과 요약이다.
 *
 * <p>이 응답의 result 내부에 resultId가 있으므로,
 * ID가 바깥에 있는 {@link ResultSummaryResponse}와 구분한다.
 *
 * @param resultId 저장된 계산 결과 ID
 * @param actualStartDate 실제 계산 시작일
 * @param actualEndDate 실제 계산 종료일
 * @param finalValue 종료 시점 전체 평가금액, 원 단위
 * @param returnRate 누적 소수 수익률
 * @param maxDrawdown 최대 낙폭의 소수 비율, 0 또는 음수
 * @param endAssetRatios 종료 시점의 자산군별 소수 비중
 * @param versions 실행 당시 데이터와 계산 정책 버전
 * @param rebalanceCount 리밸런싱 실행 횟수. 계산 정책 v1.3 이전 결과는 null, 없음 정책은 0
 * @param rebalanceTurnover 누적 매매금액, 원 단위. v1.3 이전 결과는 null
 */
public record ResultDetailResponse(
        Long resultId,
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
    public ResultDetailResponse(Long resultId, LocalDate actualStartDate, LocalDate actualEndDate, Long finalValue,
                                BigDecimal returnRate, BigDecimal maxDrawdown,
                                List<AssetRatioResponse> endAssetRatios, ResultVersionResponse versions) {
        this(resultId, actualStartDate, actualEndDate, finalValue, returnRate, maxDrawdown, endAssetRatios, versions,
                null, null);
    }
}

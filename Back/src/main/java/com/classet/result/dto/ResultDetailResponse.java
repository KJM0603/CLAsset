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
 */
public record ResultDetailResponse(
        Long resultId,
        LocalDate actualStartDate,
        LocalDate actualEndDate,
        Long finalValue,
        BigDecimal returnRate,
        BigDecimal maxDrawdown,
        List<AssetRatioResponse> endAssetRatios,
        ResultVersionResponse versions
) {
}

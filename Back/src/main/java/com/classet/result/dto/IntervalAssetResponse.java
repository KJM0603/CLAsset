package com.classet.result.dto;

import java.math.BigDecimal;

/**
 * 주요 변동 구간에서 한 자산군의 비중과 성과 기여를 표현한다.
 *
 * <p>비중의 기준은 구간 시작 시점이다. 미계산 수익률을 0으로 대체하지 않으며,
 * 미투자 자산의 최종 null 정책은 계산·API 계약 확정 시 반영한다.
 *
 * @param type 집계 자산군, STOCK은 ETF와 단일종목의 합
 * @param ratio 해당 구간 시작 시점의 소수 비중
 * @param returnRate 해당 구간 자산군의 소수 수익률, 미계산값은 null로 표현 가능
 * @param contribution 전체 구간 수익률에 대한 소수 기여도, 엔진 계산값
 */
public record IntervalAssetResponse(
        AssetRatioResponse.Type type,
        BigDecimal ratio,
        BigDecimal returnRate,
        BigDecimal contribution
) {
}

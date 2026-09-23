package com.classet.result.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 결과의 주요 변동 구간과 자산군별 상세를 반환한다.
 *
 * <p>동일 구간에 여러 유형이 연결될 수 있다. 비교 응답에서도 assets를 포함한다.
 *
 * @param intervalId 저장된 구간 ID
 * @param types 구간에 해당하는 유형 목록
 * @param startDate 구간 시작일
 * @param endDate 구간 종료일
 * @param returnRate 포트폴리오 전체의 구간 소수 수익률
 * @param assets 구간 시작 비중과 자산군별 수익률·기여도
 * @param holdings assets의 STOCK을 종목별로 나눈 상세. 비교 결과와 종목 분해 이전 결과는 빈 배열
 */
public record ResultIntervalResponse(
        Long intervalId,
        List<Type> types,
        LocalDate startDate,
        LocalDate endDate,
        BigDecimal returnRate,
        List<IntervalAssetResponse> assets,
        List<HoldingContributionResponse> holdings
) {
    public ResultIntervalResponse {
        holdings = holdings == null ? List.of() : List.copyOf(holdings);
    }

    /** 종목 분해 없는 구간. 종목 분해 이전 호출 지점과 호환된다. */
    public ResultIntervalResponse(Long intervalId, List<Type> types, LocalDate startDate, LocalDate endDate,
                                  BigDecimal returnRate, List<IntervalAssetResponse> assets) {
        this(intervalId, types, startDate, endDate, returnRate, assets, List.of());
    }

    /** 주요 변동 구간을 선택한 계산 기준. */
    public enum Type {
        /** 전체 기간의 최대 낙폭 구간. */
        MDD,
        /** 20거래일 기준 최대 하락 구간. */
        DOWN20,
        /** 20거래일 기준 최대 상승 구간. */
        UP20
    }
}

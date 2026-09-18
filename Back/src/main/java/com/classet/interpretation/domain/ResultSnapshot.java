package com.classet.interpretation.domain;

import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 해석 규칙의 입력. 저장된 Result·구간·자산군 값을 스프링·JPA 없이 담는다.
 *
 * @param totalAmount  투자 원금(원)
 * @param startAmounts 자산군별 투자 원금(원). STOCK은 total - bond - gold - cash
 * @param returnRate   전체 누적 수익률
 * @param maxDrawdown  최대 낙폭. 0 이하
 * @param endAssets    기간 끝 자산군 결과
 * @param intervals    주요 변동 구간. 시작일 → id 순(화면 번호 순)
 */
public record ResultSnapshot(
        long totalAmount,
        Map<AssetType, Long> startAmounts,
        BigDecimal returnRate,
        BigDecimal maxDrawdown,
        Map<AssetType, EndAsset> endAssets,
        List<Interval> intervals
) {

    /**
     * @param ratio      기간 끝 비중
     * @param returnRate 자산군 누적 수익률. 미투자 자산군은 null
     */
    public record EndAsset(BigDecimal ratio, BigDecimal returnRate) {
    }

    /** 주요 변동 구간. types는 enum 순서로 정렬돼 있다. */
    public record Interval(
            Long intervalId,
            List<IntervalType> types,
            LocalDate startDate,
            LocalDate endDate,
            BigDecimal returnRate,
            Map<AssetType, IntervalAsset> assets
    ) {
    }

    /**
     * @param startRatio   구간 시작 비중
     * @param returnRate   구간 자산군 수익률. 미투자 자산군은 null
     * @param contribution 구간 기여도(startRatio × returnRate, 엔진 계산값)
     */
    public record IntervalAsset(BigDecimal startRatio, BigDecimal returnRate, BigDecimal contribution) {
    }
}

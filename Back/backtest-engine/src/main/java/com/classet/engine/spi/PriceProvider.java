package com.classet.engine.spi;

import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;

/**
 * 종목·대표 시계열의 일별 수정종가 제공자. 구현은 호스트(Spring) 몫.
 * 반환 맵은 데이터가 존재하는 날짜만 담는다 (거래일 정렬·결측 처리는 엔진이 수행).
 */
public interface PriceProvider {

    /** assetId의 일별 종가(수정) 시계열. 데이터가 없으면 빈 맵. */
    NavigableMap<LocalDate, Double> series(String assetId);

    /**
     * 여러 자산의 분석 기간 시계열을 한 번에 가져온다.
     *
     * <p>각 시계열은 시작일의 forward-fill 시드가 될 최신 과거값 하나와
     * {@code startInclusive}~{@code endInclusive} 범위만 포함하면 된다. DB 어댑터는 이 메서드를
     * 일괄 조회로 재정의하고, 기존 인메모리 구현은 단건 API 기반 기본 구현을 사용한다.
     */
    default Map<String, NavigableMap<LocalDate, Double>> series(
            Collection<String> assetIds,
            LocalDate startInclusive,
            LocalDate endInclusive
    ) {
        Map<String, NavigableMap<LocalDate, Double>> result = new LinkedHashMap<>();
        for (String assetId : assetIds) {
            NavigableMap<LocalDate, Double> full = series(assetId);
            NavigableMap<LocalDate, Double> bounded = new TreeMap<>();
            if (full != null && !full.isEmpty()) {
                Map.Entry<LocalDate, Double> seed = full.floorEntry(startInclusive);
                if (seed != null) {
                    bounded.put(seed.getKey(), seed.getValue());
                }
                bounded.putAll(full.subMap(startInclusive, true, endInclusive, true));
            }
            result.put(assetId, bounded);
        }
        return result;
    }

    default LocalDate dataStart(String assetId) {
        var s = series(assetId);
        return s.isEmpty() ? null : s.firstKey();
    }

    default LocalDate dataEnd(String assetId) {
        var s = series(assetId);
        return s.isEmpty() ? null : s.lastKey();
    }
}

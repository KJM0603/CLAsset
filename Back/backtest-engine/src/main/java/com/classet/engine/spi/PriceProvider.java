package com.classet.engine.spi;

import java.time.LocalDate;
import java.util.NavigableMap;

/**
 * 종목·대표 시계열의 일별 수정종가 제공자. 구현은 호스트(Spring) 몫.
 * 반환 맵은 데이터가 존재하는 날짜만 담는다 (거래일 정렬·결측 처리는 엔진이 수행).
 */
public interface PriceProvider {

    /** assetId의 일별 종가(수정) 시계열. 데이터가 없으면 빈 맵. */
    NavigableMap<LocalDate, Double> series(String assetId);

    default LocalDate dataStart(String assetId) {
        var s = series(assetId);
        return s.isEmpty() ? null : s.firstKey();
    }

    default LocalDate dataEnd(String assetId) {
        var s = series(assetId);
        return s.isEmpty() ? null : s.lastKey();
    }
}

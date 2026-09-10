package com.classet.engine.support;

import com.classet.engine.spi.PriceProvider;

import java.time.LocalDate;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;

/** 맵 기반 테스트용 가격 제공자. CSV 픽스처와 상수 시계열을 담는다. */
public final class FixturePrices implements PriceProvider {

    private final Map<String, NavigableMap<LocalDate, Double>> data = new HashMap<>();

    public FixturePrices put(String assetId, NavigableMap<LocalDate, Double> series) {
        data.put(assetId, series);
        return this;
    }

    public FixturePrices putCsv(String assetId, String csvName) {
        data.put(assetId, Fixtures.csv(csvName));
        return this;
    }

    /** axis의 모든 날짜에 같은 값을 갖는 시계열 (대표 시계열 더미 등) */
    public FixturePrices putFlat(String assetId, List<LocalDate> axis, double value) {
        NavigableMap<LocalDate, Double> m = new TreeMap<>();
        for (LocalDate d : axis) m.put(d, value);
        data.put(assetId, m);
        return this;
    }

    @Override
    public NavigableMap<LocalDate, Double> series(String assetId) {
        return data.getOrDefault(assetId, Collections.emptyNavigableMap());
    }
}

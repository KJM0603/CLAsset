package com.classet.calculation.spi;

import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.spi.CashRateProvider;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;

/**
 * 메모리에 올린 콜금리 시계열로 동작하는 엔진 {@link CashRateProvider}.
 *
 * <p>엔진 {@code CashSeries}는 거래일마다 {@link #rateOn}을 부른다(실행 한 번에 최대 약 2,900회).
 * 호출마다 DB를 조회하면 엔진 계산(약 25ms)보다 수십 배 느려지므로, 실행 시작 시
 * {@link JdbcCashRateSnapshotLoader}가 테이블 전체(약 2,850행)를 한 번 읽어 이 스냅샷을 만든다.
 *
 * <p>금리 고시일과 거래일은 일치하지 않을 수 있어 요청일 이전 가장 최근 고시금리를 쓴다.
 * 그 간격이 {@link #MAX_STALE_DAYS}를 넘거나 앞선 고시가 없으면 임의 보정하지 않고 {@code INCOMPLETE_DATA}로 차단한다.
 * 가격 결측을 5거래일까지만 채우는 계산 정책 §1과 같은 태도다.
 */
public final class CashRateSnapshot implements CashRateProvider {

    /** 직전 고시금리를 인정하는 최대 달력일 간격. 콜금리는 영업일마다 고시되므로 연휴를 넉넉히 덮는 값이다 */
    public static final int MAX_STALE_DAYS = 31;

    private final NavigableMap<LocalDate, Double> rates;

    public CashRateSnapshot(NavigableMap<LocalDate, Double> rates) {
        this.rates = new TreeMap<>(rates);
    }

    public boolean isEmpty() {
        return rates.isEmpty();
    }

    public int size() {
        return rates.size();
    }

    /**
     * @param date 기준일(엔진은 거래일을 넘긴다)
     * @return 기준일 또는 그 이전 가장 최근 고시 연율(소수, 세전)
     * @throws EngineException {@code INCOMPLETE_DATA} — 앞선 고시가 없거나 간격이 한도를 넘는 경우
     */
    @Override
    public double rateOn(LocalDate date) {
        Map.Entry<LocalDate, Double> e = rates.floorEntry(date);
        if (e == null) {
            throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                    date + " 이전의 현금 기준 금리(콜금리) 데이터가 없습니다");
        }
        long stale = ChronoUnit.DAYS.between(e.getKey(), date);
        if (stale > MAX_STALE_DAYS) {
            throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                    "현금 기준 금리 결측: " + e.getKey() + " 이후 " + date + "까지 " + stale + "일간 고시가 없습니다");
        }
        return e.getValue();
    }
}

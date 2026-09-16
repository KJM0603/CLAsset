package com.classet.calculation;

import com.classet.calculation.spi.JdbcCashRateSnapshotLoader;
import com.classet.calculation.spi.JdbcPriceProvider;
import com.classet.calculation.spi.JdbcTradingCalendar;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.EngineConfig;
import org.springframework.stereotype.Component;

/**
 * DB 기반 SPI 3종을 물린 {@link BacktestEngine}을 만든다. 백테스트 실행 서비스가 요청마다 {@link #create()}로 얻어 쓴다.
 *
 * <p>가격·거래일은 호출 시점에 조회하는 무상태 어댑터고, 콜금리는 실행 시작 시 한 번 읽은 스냅샷이다.
 * 엔진 인스턴스 자체는 필드 네 개짜리 파사드라 요청마다 만들어도 비용이 없다.
 * 앱 전역 캐시를 두지 않는 이유는 {@link JdbcCashRateSnapshotLoader} 참조.
 */
@Component
public class BacktestEngineFactory {

    private final JdbcPriceProvider prices;
    private final JdbcTradingCalendar calendar;
    private final JdbcCashRateSnapshotLoader cashRates;
    private final EngineConfig config;

    public BacktestEngineFactory(JdbcPriceProvider prices, JdbcTradingCalendar calendar,
                                 JdbcCashRateSnapshotLoader cashRates, EngineConfig config) {
        this.prices = prices;
        this.calendar = calendar;
        this.cashRates = cashRates;
        this.config = config;
    }

    /** @return 현재 DB 데이터를 읽는 엔진. 한 번의 백테스트 실행 안에서만 사용한다 */
    public BacktestEngine create() {
        return new BacktestEngine(prices, calendar, cashRates.load(), config);
    }

    /** Chapter 3의 서버 고정 단기 시나리오를 같은 계산 정책으로 실행한다. */
    public BacktestEngine createForChapter3() {
        return new BacktestEngine(
                prices,
                calendar,
                cashRates.load(),
                config.withMinSpanYears(0, EngineConfig.CHAPTER3_CALCULATION_POLICY_VERSION));
    }
}

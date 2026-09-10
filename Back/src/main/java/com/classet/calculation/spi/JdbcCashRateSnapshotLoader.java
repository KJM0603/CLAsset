package com.classet.calculation.spi;

import java.time.LocalDate;
import java.util.NavigableMap;
import java.util.TreeMap;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * {@code cash_rate} 테이블 전체를 읽어 {@link CashRateSnapshot}을 만든다.
 *
 * <p>테이블은 데이터 버전마다 통째로 교체되고 앱은 반입 시점을 알 수 없다. 그래서 스냅샷을 앱 전역에 캐시하지 않고
 * 백테스트 실행마다 새로 읽는다. 행이 약 2,850개라 한 번 읽는 비용은 수 ms이고, 실행 중에는 항상 DB와 같은 값을 쓴다.
 */
@Repository
public class JdbcCashRateSnapshotLoader {

    private static final String ALL_SQL = "SELECT rate_date, annual_rate FROM cash_rate ORDER BY rate_date";

    private final JdbcTemplate jdbc;

    public JdbcCashRateSnapshotLoader(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** @return 현재 적재된 콜금리 전체. 비어 있어도 예외를 내지 않으며 차단은 {@link CashRateSnapshot#rateOn}에서 한다 */
    public CashRateSnapshot load() {
        NavigableMap<LocalDate, Double> rates = new TreeMap<>();
        jdbc.query(ALL_SQL, rs -> {
            rates.put(rs.getObject("rate_date", LocalDate.class), rs.getBigDecimal("annual_rate").doubleValue());
        });
        return new CashRateSnapshot(rates);
    }
}

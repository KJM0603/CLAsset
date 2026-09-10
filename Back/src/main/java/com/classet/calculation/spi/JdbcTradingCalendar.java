package com.classet.calculation.spi;

import com.classet.engine.spi.TradingCalendar;
import java.time.LocalDate;
import java.util.List;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * {@code trading_calendar} 테이블을 읽는 엔진 {@link TradingCalendar} 구현.
 *
 * <p>KRX 거래일이 모든 시계열 정렬의 기준 축이다(계산 정책 §1). 실행 한 번에 세 번 조회하며 상태를 갖지 않는다.
 * 범위 밖이라 거래일이 없으면 {@code null}을 돌려주고, 엔진 {@code PeriodResolver}가 {@code NO_TRADING_DAYS}로 차단한다.
 */
@Repository
public class JdbcTradingCalendar implements TradingCalendar {

    private final JdbcTemplate jdbc;

    public JdbcTradingCalendar(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 양끝 포함, 오름차순 */
    @Override
    public List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to) {
        return jdbc.queryForList(
                "SELECT trade_date FROM trading_calendar WHERE trade_date BETWEEN ? AND ? ORDER BY trade_date",
                LocalDate.class, from, to);
    }

    @Override
    public LocalDate nextTradingDayOnOrAfter(LocalDate d) {
        return single("SELECT MIN(trade_date) FROM trading_calendar WHERE trade_date >= ?", d);
    }

    @Override
    public LocalDate prevTradingDayOnOrBefore(LocalDate d) {
        return single("SELECT MAX(trade_date) FROM trading_calendar WHERE trade_date <= ?", d);
    }

    private LocalDate single(String sql, LocalDate d) {
        try {
            return jdbc.queryForObject(sql, LocalDate.class, d);
        } catch (EmptyResultDataAccessException e) {
            return null;
        }
    }
}

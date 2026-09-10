package com.classet.calculation.spi;

import com.classet.engine.spi.PriceProvider;
import java.time.LocalDate;
import java.util.NavigableMap;
import java.util.TreeMap;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * {@code daily_price} 테이블을 읽는 엔진 {@link PriceProvider} 구현.
 *
 * <p>한 시계열을 통째로 읽는다(시리즈당 약 2,850행). 엔진 {@code SeriesAligner}가 분석 시작일 직전값을
 * {@code floorEntry}로 찾아 결측 채움 시드로 쓰기 때문에 기간을 잘라 읽으면 시작일 앞 버퍼가 사라진다.
 * 상태를 갖지 않으며 매 호출이 한 번의 조회다. 없는 자산은 빈 맵을 돌려주고 차단 판정은 엔진이 한다.
 */
@Repository
public class JdbcPriceProvider implements PriceProvider {

    private static final String SERIES_SQL =
            "SELECT trade_date, close_adj FROM daily_price WHERE asset_id = ? ORDER BY trade_date";

    private final JdbcTemplate jdbc;

    public JdbcPriceProvider(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * @param assetId {@code asset_master.asset_id} (종목 단축코드 또는 {@code BOND_REP}/{@code GOLD_REP})
     * @return 거래일 오름차순 수정종가. 데이터가 없으면 빈 맵
     */
    @Override
    public NavigableMap<LocalDate, Double> series(String assetId) {
        NavigableMap<LocalDate, Double> out = new TreeMap<>();
        jdbc.query(SERIES_SQL, rs -> {
            out.put(rs.getObject("trade_date", LocalDate.class), rs.getBigDecimal("close_adj").doubleValue());
        }, assetId);
        return out;
    }
}

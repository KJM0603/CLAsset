package com.classet.calculation.spi;

import com.classet.engine.spi.PriceProvider;
import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * {@code daily_price} 테이블을 읽는 엔진 {@link PriceProvider} 구현.
 *
 * <p>엔진 실행 시에는 요청 자산 전체를 한 번에 읽되, 분석 시작일 직전의 forward-fill 시드 한 건과
 * 분석 기간 안의 데이터만 가져온다. 없는 자산은 빈 맵을 돌려주고 차단 판정은 엔진이 한다.
 */
@Repository
public class JdbcPriceProvider implements PriceProvider {

    private static final String SERIES_SQL =
            "SELECT trade_date, close_adj FROM daily_price WHERE asset_id = ? ORDER BY trade_date";

    private static final String BOUNDED_SERIES_SQL = """
            WITH requested_assets AS (
                SELECT asset_id
                FROM asset_master
                WHERE asset_id IN (:assetIds)
            ), period_prices AS (
                SELECT price.asset_id, price.trade_date, price.close_adj
                FROM requested_assets requested
                JOIN daily_price price ON price.asset_id = requested.asset_id
                WHERE price.trade_date BETWEEN :startDate AND :endDate
            ), seed_prices AS (
                SELECT requested.asset_id, seed.trade_date, seed.close_adj
                FROM requested_assets requested
                JOIN LATERAL (
                    SELECT price.trade_date, price.close_adj
                    FROM daily_price price
                    WHERE price.asset_id = requested.asset_id
                      AND price.trade_date < :startDate
                    ORDER BY price.trade_date DESC
                    LIMIT 1
                ) seed ON TRUE
            )
            SELECT asset_id, trade_date, close_adj
            FROM (
                SELECT asset_id, trade_date, close_adj FROM seed_prices
                UNION ALL
                SELECT asset_id, trade_date, close_adj FROM period_prices
            ) bounded_prices
            ORDER BY asset_id, trade_date
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcPriceProvider(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * @param assetId {@code asset_master.asset_id} (종목 단축코드 또는 {@code BOND_REP}/{@code GOLD_REP})
     * @return 거래일 오름차순 수정종가. 데이터가 없으면 빈 맵
     */
    @Override
    public NavigableMap<LocalDate, Double> series(String assetId) {
        NavigableMap<LocalDate, Double> out = new TreeMap<>();
        jdbc.getJdbcTemplate().query(SERIES_SQL, rs -> {
            out.put(rs.getObject("trade_date", LocalDate.class), rs.getBigDecimal("close_adj").doubleValue());
        }, assetId);
        return out;
    }

    @Override
    public Map<String, NavigableMap<LocalDate, Double>> series(
            Collection<String> assetIds,
            LocalDate startInclusive,
            LocalDate endInclusive
    ) {
        List<String> distinctAssetIds = assetIds.stream().distinct().toList();
        Map<String, NavigableMap<LocalDate, Double>> result = new LinkedHashMap<>();
        distinctAssetIds.forEach(assetId -> result.put(assetId, new TreeMap<>()));
        if (distinctAssetIds.isEmpty()) {
            return result;
        }

        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("assetIds", distinctAssetIds)
                .addValue("startDate", startInclusive)
                .addValue("endDate", endInclusive);
        jdbc.query(BOUNDED_SERIES_SQL, parameters, rs -> {
            String assetId = rs.getString("asset_id");
            NavigableMap<LocalDate, Double> prices = result.get(assetId);
            if (prices != null) {
                prices.put(
                        rs.getObject("trade_date", LocalDate.class),
                        rs.getBigDecimal("close_adj").doubleValue());
            }
        });
        return result;
    }
}

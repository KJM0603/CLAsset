package com.classet.learning.scenario.repository;

import com.classet.learning.scenario.model.Chapter3AvailableAsset;
import com.classet.marketdata.entity.AssetMasterType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/** Chapter 3 시나리오의 전체 계산 기간에 사용 가능한 종목을 한 번의 기간 한정 SQL로 조회한다. */
@Repository
public class Chapter3AssetAvailabilityRepository {

    private static final String AVAILABLE_ASSETS_SQL = """
            WITH candidates AS (
                SELECT asset_id, symbol, name
                FROM asset_master
                WHERE type = :type
                  %s
                  AND data_start <= :actualStart
                  AND data_end >= :actualEnd
                  AND EXISTS (
                      SELECT 1
                      FROM daily_price seed
                      WHERE seed.asset_id = asset_master.asset_id
                        AND seed.trade_date <= :actualStart
                  )
            ),
            coverage AS (
                SELECT candidates.asset_id,
                       prices.asset_id IS NULL AS missing,
                       SUM(CASE WHEN prices.asset_id IS NOT NULL THEN 1 ELSE 0 END)
                           OVER (PARTITION BY candidates.asset_id ORDER BY calendar.trade_date) AS present_group
                FROM candidates
                CROSS JOIN (
                    SELECT trade_date
                    FROM trading_calendar
                    WHERE trade_date BETWEEN :actualStart AND :actualEnd
                ) calendar
                LEFT JOIN daily_price prices
                  ON prices.asset_id = candidates.asset_id
                 AND prices.trade_date = calendar.trade_date
            ),
            invalid_assets AS (
                SELECT asset_id
                FROM coverage
                WHERE missing
                GROUP BY asset_id, present_group
                HAVING COUNT(*) > :ffillLimitDays
            )
            SELECT candidates.symbol AS code, candidates.name
            FROM candidates
            WHERE NOT EXISTS (
                SELECT 1
                FROM invalid_assets
                WHERE invalid_assets.asset_id = candidates.asset_id
            )
            ORDER BY candidates.name ASC, candidates.symbol ASC
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public Chapter3AssetAvailabilityRepository(JdbcTemplate jdbc) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
    }

    /**
     * 후보를 유형·데이터 범위로 먼저 제한하고, KRX 거래일 축의 연속 결측을 DB에서 일괄 검증한다.
     *
     * @param type ETF 또는 STOCK
     * @param actualStart 이후 최초 거래일로 보정된 계산 시작일
     * @param actualEnd 이전 마지막 거래일로 보정된 계산 종료일
     * @param ffillLimitDays 엔진이 허용하는 연속 결측 거래일 수
     */
    public List<Chapter3AvailableAsset> findAvailableAcrossPeriod(
            AssetMasterType type,
            LocalDate actualStart,
            LocalDate actualEnd,
            int ffillLimitDays
    ) {
        return queryAvailable(
                AVAILABLE_ASSETS_SQL.formatted(""),
                type,
                List.of(),
                actualStart,
                actualEnd,
                ffillLimitDays);
    }

    /** 요청된 코드만 132 목록 조회와 동일한 전체 기간 기준으로 일괄 검사한다. */
    public List<Chapter3AvailableAsset> findAvailableAcrossPeriod(
            AssetMasterType type,
            Collection<String> codes,
            LocalDate actualStart,
            LocalDate actualEnd,
            int ffillLimitDays
    ) {
        if (codes.isEmpty()) {
            return List.of();
        }
        return queryAvailable(
                AVAILABLE_ASSETS_SQL.formatted("AND symbol IN (:codes)"),
                type,
                List.copyOf(codes),
                actualStart,
                actualEnd,
                ffillLimitDays);
    }

    private List<Chapter3AvailableAsset> queryAvailable(
            String sql,
            AssetMasterType type,
            Collection<String> codes,
            LocalDate actualStart,
            LocalDate actualEnd,
            int ffillLimitDays
    ) {
        MapSqlParameterSource parameters = new MapSqlParameterSource()
                .addValue("type", type.name())
                .addValue("codes", codes)
                .addValue("actualStart", actualStart)
                .addValue("actualEnd", actualEnd)
                .addValue("ffillLimitDays", ffillLimitDays);
        return jdbc.query(
                sql,
                parameters,
                (resultSet, rowNumber) -> new Chapter3AvailableAsset(
                        resultSet.getString("code"), resultSet.getString("name")));
    }
}

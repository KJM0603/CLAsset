package com.classet.marketdata.repository;

import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.model.AvailableAsset;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 요청한 전체 계산 기간에 사용 가능한 종목을 기간 한정 SQL로 조회한다.
 *
 * <p>정렬은 규모(주식 시가총액·ETF 순자산총액) 내림차순이고, 규모를 모르는 종목은 뒤로 보낸 뒤
 * 이름·코드순으로 잇는다. 목록이 수백 개라 이름순으로는 사용자가 담으려는 주요 종목에 닿지 못한다.
 * 화면 거르기용 분류(WICS 대분류·ETF 분류)와 WICS 소분류도 같은 표에서 함께 내려준다 —
 * 거르기는 정렬과 달리 순서로 전달할 수 없다.
 * {@code asset_profile}은 표시 전용 참조 데이터이며 LEFT JOIN이라, 그 표에 없는 종목도
 * 목록에서 빠지지 않는다 (분류만 {@code null}로 나간다, S15P21A607-219).
 */
@Repository
public class AssetAvailabilityRepository {

    private static final Logger log = LoggerFactory.getLogger(AssetAvailabilityRepository.class);
    private static final long FALLBACK_WARNING_INTERVAL_MILLIS = 5 * 60 * 1000L;
    private static final String FALLBACK_METRIC = "classet.asset.availability.fallback";

    static final String ROUTE_SQL = """
            WITH metadata AS (
                SELECT COALESCE((
                    SELECT status = 'READY'
                    FROM asset_availability_metadata
                    WHERE singleton
                ), FALSE) AS ready
            ),
            boundaries AS (
                SELECT EXISTS (
                           SELECT 1 FROM trading_calendar_ordinal
                           WHERE trade_date = :actualStart
                       ) AND EXISTS (
                           SELECT 1 FROM trading_calendar_ordinal
                           WHERE trade_date = :actualEnd
                       ) AS present
            )
            SELECT CASE
                       WHEN NOT metadata.ready AND NOT boundaries.present
                           THEN 'STALE_METADATA_AND_MISSING_BOUNDARY'
                       WHEN NOT metadata.ready THEN 'STALE_METADATA'
                       WHEN NOT boundaries.present THEN 'MISSING_BOUNDARY_ORDINAL'
                       ELSE 'PRECOMPUTED'
                   END
            FROM metadata CROSS JOIN boundaries
            """;

    static final String AVAILABLE_ASSETS_SQL = """
            WITH metadata AS MATERIALIZED (
                SELECT COALESCE((
                    SELECT status = 'READY'
                    FROM asset_availability_metadata
                    WHERE singleton
                ), FALSE) AS ready
            ),
            period_bounds AS MATERIALIZED (
                SELECT start_day.trade_seq AS actual_start_seq,
                       end_day.trade_seq AS actual_end_seq
                FROM trading_calendar_ordinal start_day
                CROSS JOIN trading_calendar_ordinal end_day
                WHERE start_day.trade_date = :actualStart
                  AND end_day.trade_date = :actualEnd
            ),
            route AS MATERIALIZED (
                SELECT metadata.ready
                       AND EXISTS (SELECT 1 FROM period_bounds) AS use_precomputed
                FROM metadata
            ),
            candidates AS MATERIALIZED (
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
            optimized AS (
                SELECT candidates.symbol AS code, candidates.name
                FROM candidates
                CROSS JOIN period_bounds
                CROSS JOIN route
                WHERE route.use_precomputed
                  AND NOT EXISTS (
                      SELECT 1
                      FROM asset_missing_streak missing
                      WHERE missing.asset_id = candidates.asset_id
                        AND missing.start_trade_seq <= period_bounds.actual_end_seq
                        AND missing.end_trade_seq >= period_bounds.actual_start_seq
                        AND LEAST(missing.end_trade_seq, period_bounds.actual_end_seq)
                            - GREATEST(missing.start_trade_seq, period_bounds.actual_start_seq)
                            + 1 > :ffillLimitDays
                  )
            ),
            fallback AS (
                SELECT raw.code, raw.name
                FROM route
                CROSS JOIN LATERAL find_available_assets_fallback(
                    :type,
                    %s,
                    :actualStart,
                    :actualEnd,
                    :ffillLimitDays
                ) raw
                WHERE NOT route.use_precomputed
            ),
            selectable AS (
                SELECT code, name FROM optimized
                UNION ALL
                SELECT code, name FROM fallback
            )
            SELECT selectable.code, selectable.name,
                   asset_profile.category, asset_profile.industry
            FROM selectable
            LEFT JOIN asset_profile ON asset_profile.symbol = selectable.code
            ORDER BY asset_profile.size_won DESC NULLS LAST,
                     selectable.name ASC,
                     selectable.code ASC
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final MeterRegistry meterRegistry;
    private final AtomicLong nextFallbackWarningAt = new AtomicLong();

    public AssetAvailabilityRepository(JdbcTemplate jdbc, MeterRegistry meterRegistry) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.meterRegistry = meterRegistry;
    }

    /**
     * 후보를 유형·데이터 범위로 먼저 제한한다. 파생 데이터가 READY이면 결측 구간과 요청 기간의
     * 교집합만 검사하고, 준비 전이거나 경계 서수가 없으면 원본 가격 기반 검증으로 안전하게 돌아간다.
     *
     * @param type ETF 또는 STOCK
     * @param actualStart 이후 최초 거래일로 보정된 계산 시작일
     * @param actualEnd 이전 마지막 거래일로 보정된 계산 종료일
     * @param ffillLimitDays 엔진이 허용하는 연속 결측 거래일 수
     */
    public List<AvailableAsset> findAvailableAcrossPeriod(
            AssetMasterType type,
            LocalDate actualStart,
            LocalDate actualEnd,
            int ffillLimitDays
    ) {
        requireSupportedType(type);
        return queryAvailable(
                AVAILABLE_ASSETS_SQL.formatted("", "NULL::VARCHAR[]"),
                type,
                List.of(),
                actualStart,
                actualEnd,
                ffillLimitDays);
    }

    /** 요청된 코드만 목록 조회와 동일한 전체 기간 기준으로 일괄 검사한다. */
    public List<AvailableAsset> findAvailableAcrossPeriod(
            AssetMasterType type,
            Collection<String> codes,
            LocalDate actualStart,
            LocalDate actualEnd,
            int ffillLimitDays
    ) {
        requireSupportedType(type);
        if (codes.isEmpty()) {
            return List.of();
        }
        return queryAvailable(
                AVAILABLE_ASSETS_SQL.formatted(
                        "AND symbol IN (:codes)",
                        "ARRAY[:codes]::VARCHAR[]"),
                type,
                List.copyOf(codes),
                actualStart,
                actualEnd,
                ffillLimitDays);
    }

    private List<AvailableAsset> queryAvailable(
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
        observeRoute(parameters, actualStart, actualEnd);
        return jdbc.query(
                sql,
                parameters,
                (resultSet, rowNumber) -> new AvailableAsset(
                        resultSet.getString("code"),
                        resultSet.getString("name"),
                        resultSet.getString("category"),
                        resultSet.getString("industry")));
    }

    private void observeRoute(
            MapSqlParameterSource parameters,
            LocalDate actualStart,
            LocalDate actualEnd
    ) {
        AvailabilityRoute route = AvailabilityRoute.valueOf(
                jdbc.queryForObject(ROUTE_SQL, parameters, String.class));
        if (route == AvailabilityRoute.PRECOMPUTED) {
            return;
        }

        meterRegistry.counter(FALLBACK_METRIC, "reason", route.metricTag()).increment();

        long now = System.currentTimeMillis();
        long nextWarning = nextFallbackWarningAt.get();
        if (now >= nextWarning
                && nextFallbackWarningAt.compareAndSet(
                        nextWarning, now + FALLBACK_WARNING_INTERVAL_MILLIS)) {
            log.warn(
                    "[asset-availability] 원본 가격 fallback 조회를 사용합니다. reason={} actualStart={} actualEnd={}",
                    route.metricTag(), actualStart, actualEnd);
        }
    }

    private void requireSupportedType(AssetMasterType type) {
        if (type != AssetMasterType.ETF && type != AssetMasterType.STOCK) {
            throw new IllegalArgumentException("asset availability supports only ETF or STOCK: " + type);
        }
    }

    private enum AvailabilityRoute {
        PRECOMPUTED("precomputed"),
        STALE_METADATA("stale_metadata"),
        MISSING_BOUNDARY_ORDINAL("missing_boundary_ordinal"),
        STALE_METADATA_AND_MISSING_BOUNDARY("stale_metadata_and_missing_boundary");

        private final String metricTag;

        AvailabilityRoute(String metricTag) {
            this.metricTag = metricTag;
        }

        private String metricTag() {
            return metricTag;
        }
    }
}

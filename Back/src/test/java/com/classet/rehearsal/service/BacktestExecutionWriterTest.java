package com.classet.rehearsal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.Holding;
import com.classet.engine.api.HoldingContribution;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.IntervalType;
import com.classet.engine.api.RebalanceSummary;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.HoldingContributionResponse;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultDailyValue;
import com.classet.result.entity.ResultHolding;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalHolding;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultDailyValueRepository;
import com.classet.result.repository.ResultHoldingRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalHoldingRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.classet.result.service.ResultResponseAssembler;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class BacktestExecutionWriterTest {

    @Mock
    private PortfolioRepository portfolioRepository;
    @Mock
    private StockAssetRepository stockAssetRepository;
    @Mock
    private ResultRepository resultRepository;
    @Mock
    private ResultAssetRatioRepository resultAssetRatioRepository;
    @Mock
    private ResultDailyValueRepository resultDailyValueRepository;
    @Mock
    private ResultIntervalRepository resultIntervalRepository;
    @Mock
    private ResultIntervalTypeRepository resultIntervalTypeRepository;
    @Mock
    private ResultIntervalAssetRepository resultIntervalAssetRepository;
    @Mock
    private ResultHoldingRepository resultHoldingRepository;
    @Mock
    private ResultIntervalHoldingRepository resultIntervalHoldingRepository;

    private BacktestExecutionWriter writer;

    @BeforeEach
    void setUp() {
        AtomicLong portfolioIds = new AtomicLong(10);
        AtomicLong resultIds = new AtomicLong(100);
        AtomicLong intervalIds = new AtomicLong(1000);
        when(portfolioRepository.saveAndFlush(any())).thenAnswer(invocation -> {
            Portfolio portfolio = invocation.getArgument(0);
            ReflectionTestUtils.setField(portfolio, "id", portfolioIds.getAndIncrement());
            return portfolio;
        });
        when(resultRepository.saveAndFlush(any())).thenAnswer(invocation -> {
            Result result = invocation.getArgument(0);
            ReflectionTestUtils.setField(result, "id", resultIds.getAndIncrement());
            return result;
        });
        when(resultIntervalRepository.saveAndFlush(any())).thenAnswer(invocation -> {
            ResultInterval interval = invocation.getArgument(0);
            ReflectionTestUtils.setField(interval, "id", intervalIds.getAndIncrement());
            return interval;
        });
        writer = new BacktestExecutionWriter(
                portfolioRepository,
                stockAssetRepository,
                resultRepository,
                resultAssetRatioRepository,
                resultDailyValueRepository,
                resultIntervalRepository,
                resultIntervalTypeRepository,
                resultIntervalAssetRepository,
                resultHoldingRepository,
                resultIntervalHoldingRepository,
                new ResultResponseAssembler());
    }

    @Test
    void 부모와_비교_자식_세_개를_저장하되_일별_값은_부모만_저장한다() {
        BacktestSpec userSpec = new BacktestSpec(
                10_000_000L, LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                List.of(new Holding("ETF-ID", 1_000_000L)),
                List.of(new Holding("STOCK-ID", 2_000_000L)),
                3_000_000L, 2_000_000L, 2_000_000L);
        BacktestSpec comparisonSpec = new BacktestSpec(
                10_000_000L, userSpec.requestedStart(), userSpec.requestedEnd(),
                List.of(new Holding("ETF-ID", 3_333_333L)),
                List.of(new Holding("STOCK-ID", 6_666_667L)),
                0L, 0L, 0L);
        BacktestResult userResult = result(10_000_000L, 11_000_000L);
        BacktestResult comparisonResult = result(10_000_000L, 12_000_000L);
        BacktestRun run = new BacktestRun(
                userResult,
                List.of(
                        // v1.2 유형 3종이 서버 enum으로 이름 매핑되는지 함께 확인한다
                        new ComparisonResult(
                                ComparisonType.SAME_RISK_MAX_RETURN,
                                new int[]{100, 0, 0, 0},
                                comparisonSpec,
                                comparisonResult),
                        new ComparisonResult(
                                ComparisonType.SAME_RETURN_MIN_RISK,
                                new int[]{100, 0, 0, 0},
                                comparisonSpec,
                                comparisonResult),
                        new ComparisonResult(
                                ComparisonType.NEAREST_BETTER,
                                new int[]{100, 0, 0, 0},
                                comparisonSpec,
                                comparisonResult)),
                "calc-v1.1");
        Map<String, AssetMaster> assets = Map.of(
                "ETF-ID", asset("069500", "KODEX 200"),
                "STOCK-ID", asset("005930", "삼성전자"));

        ExecutionResultResponse response = writer.persist(
                7L, userSpec, assets, run, 321, "financial-v1", "issues-v1");

        ArgumentCaptor<Portfolio> portfolioCaptor = ArgumentCaptor.forClass(Portfolio.class);
        verify(portfolioRepository, times(4)).saveAndFlush(portfolioCaptor.capture());
        List<Portfolio> portfolios = portfolioCaptor.getAllValues();
        assertThat(portfolios.get(0).getParentPortfolioId()).isNull();
        // spec 정책(없음)이 부모·자식 Portfolio에 저장되고, 결과에는 v1.3 리밸런싱 값이 0으로 기록된다
        assertThat(portfolios).extracting(Portfolio::getRebalancing)
                .containsOnly(com.classet.rehearsal.entity.RebalancingPolicy.NONE);
        assertThat(portfolios.subList(1, 4))
                .allSatisfy(portfolio -> {
                    assertThat(portfolio.getParentPortfolioId()).isEqualTo(portfolios.get(0).getId());
                    assertThat(portfolio.getBond()).isZero();
                });
        assertThat(portfolios.subList(1, 4))
                .extracting(Portfolio::getComparisonType)
                .containsExactly(
                        com.classet.rehearsal.entity.ComparisonType.SAME_RISK_MAX_RETURN,
                        com.classet.rehearsal.entity.ComparisonType.SAME_RETURN_MIN_RISK,
                        com.classet.rehearsal.entity.ComparisonType.NEAREST_BETTER);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Iterable<StockAsset>> stockCaptor = ArgumentCaptor.forClass(Iterable.class);
        verify(stockAssetRepository, times(4)).saveAll(stockCaptor.capture());
        List<StockAsset> allStockAssets = new ArrayList<>();
        stockCaptor.getAllValues().forEach(rows -> rows.forEach(allStockAssets::add));
        assertThat(allStockAssets)
                .extracting(StockAsset::getCost)
                .contains(3_333_333L, 6_666_667L);
        assertThat(allStockAssets)
                .extracting(StockAsset::getSymbol)
                .containsOnly("069500", "005930")
                .doesNotContain("ETF-ID", "STOCK-ID");

        ArgumentCaptor<Result> resultCaptor = ArgumentCaptor.forClass(Result.class);
        verify(resultRepository, times(4)).saveAndFlush(resultCaptor.capture());
        List<Result> results = resultCaptor.getAllValues();
        assertThat(results).extracting(Result::getFinancialDataVersion)
                .containsOnly("financial-v1");
        assertThat(results).extracting(Result::getCalculationPolicyVersion)
                .containsOnly("calc-v1.1");
        assertThat(results).extracting(Result::getIssueDataVersion)
                .containsOnly("issues-v1");
        assertThat(results.get(0).getCalculationMs()).isEqualTo(321);
        assertThat(results).extracting(Result::getRebalanceCount).containsOnly(0);
        assertThat(results).extracting(Result::getRebalanceTurnover).containsOnly(0L);
        assertThat(results.subList(1, 4)).extracting(Result::getCalculationMs).containsOnlyNulls();

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Iterable<ResultDailyValue>> dailyValueCaptor = ArgumentCaptor.forClass(Iterable.class);
        verify(resultDailyValueRepository).saveAll(dailyValueCaptor.capture());
        List<ResultDailyValue> dailyValues = new ArrayList<>();
        dailyValueCaptor.getValue().forEach(dailyValues::add);
        assertThat(dailyValues).hasSize(userResult.dates().size());
        assertThat(dailyValues)
                .extracting(value -> value.getId().getResultId())
                .containsOnly(results.get(0).getId());
        assertThat(dailyValues)
                .extracting(ResultDailyValue::getValuationDate, ResultDailyValue::getTotalValue)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(userResult.actualStart(), 10_000_000L),
                        org.assertj.core.groups.Tuple.tuple(userResult.actualEnd(), 11_000_000L));

        assertThat(response.portfolioId()).isEqualTo(portfolios.get(0).getId());
        assertThat(response.resultId()).isEqualTo(results.get(0).getId());
        assertThat(response.result().versions().financialDataVersion()).isEqualTo("financial-v1");
        assertThat(response.result().versions().calculationPolicyVersion()).isEqualTo("calc-v1.1");
        assertThat(response.result().versions().issueDataVersion()).isEqualTo("issues-v1");
        assertThat(response.portfolio().assets())
                .extracting("code")
                .contains("069500", "005930");
        assertThat(response.intervals()).hasSize(1);
    }

    @Test
    void 종목_분해는_사용자_결과에만_담은_stock_asset을_가리켜_저장한다() {
        AtomicLong stockAssetIds = new AtomicLong(500);
        when(stockAssetRepository.saveAll(any())).thenAnswer(invocation -> {
            Iterable<StockAsset> rows = invocation.getArgument(0);
            rows.forEach(row -> ReflectionTestUtils.setField(row, "id", stockAssetIds.getAndIncrement()));
            return rows;
        });
        // 같은 종목(STOCK-ID)을 두 번 담으면 엔진이 하나로 합치고, 저장은 먼저 담긴 행을 가리킨다
        BacktestSpec userSpec = new BacktestSpec(
                10_000_000L, LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                List.of(new Holding("ETF-ID", 1_000_000L)),
                List.of(new Holding("STOCK-ID", 2_000_000L), new Holding("STOCK-ID", 1_000_000L)),
                2_000_000L, 2_000_000L, 2_000_000L);
        List<HoldingContribution> full = List.of(
                new HoldingContribution("ETF-ID", 0.1, 0.2, 0.02),
                new HoldingContribution("STOCK-ID", 0.3, -0.1, -0.03));
        List<HoldingContribution> inInterval = List.of(
                new HoldingContribution("ETF-ID", 0.2, -0.1, -0.02),
                new HoldingContribution("STOCK-ID", 0.3, -0.1, -0.03));
        BacktestResult userResult = withHoldings(result(10_000_000L, 11_000_000L), full, inInterval);
        BacktestRun run = new BacktestRun(
                userResult,
                List.of(new ComparisonResult(
                        ComparisonType.NEAREST_BETTER, new int[]{100, 0, 0, 0}, userSpec,
                        withHoldings(result(10_000_000L, 12_000_000L), full, inInterval))),
                "calc-v1.1");
        Map<String, AssetMaster> assets = Map.of(
                "ETF-ID", asset("069500", "KODEX 200"),
                "STOCK-ID", asset("005930", "삼성전자"));

        ExecutionResultResponse response = writer.persist(
                7L, userSpec, assets, run, 321, "financial-v1", "issues-v1");

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Iterable<ResultHolding>> holdingCaptor = ArgumentCaptor.forClass(Iterable.class);
        verify(resultHoldingRepository).saveAll(holdingCaptor.capture());
        List<ResultHolding> holdings = new ArrayList<>();
        holdingCaptor.getValue().forEach(holdings::add);
        // 부모 결과(100)만, 부모 stock_asset(500·501)만 가리킨다. 502(중복 STOCK-ID)와 자식 행(503~)은 쓰지 않는다
        assertThat(holdings).extracting(ResultHolding::getResultId).containsOnly(100L);
        assertThat(holdings).extracting(ResultHolding::getStockAssetId).containsExactly(500L, 501L);
        assertThat(holdings).extracting(ResultHolding::getContribution)
                .containsExactly(new BigDecimal("0.02000000"), new BigDecimal("-0.03000000"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Iterable<ResultIntervalHolding>> intervalCaptor = ArgumentCaptor.forClass(Iterable.class);
        verify(resultIntervalHoldingRepository).saveAll(intervalCaptor.capture());
        List<ResultIntervalHolding> intervalHoldings = new ArrayList<>();
        intervalCaptor.getValue().forEach(intervalHoldings::add);
        assertThat(intervalHoldings).extracting(ResultIntervalHolding::getIntervalId).containsOnly(1000L);
        assertThat(intervalHoldings).extracting(ResultIntervalHolding::getStockAssetId).containsExactly(500L, 501L);

        assertThat(response.holdings())
                .extracting(HoldingContributionResponse::type, HoldingContributionResponse::code,
                        HoldingContributionResponse::name)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(HoldingContributionResponse.Type.ETF, "069500", "KODEX 200"),
                        org.assertj.core.groups.Tuple.tuple(HoldingContributionResponse.Type.STOCK, "005930", "삼성전자"));
        assertThat(response.intervals().getFirst().holdings())
                .extracting(HoldingContributionResponse::ratio)
                .containsExactly(new BigDecimal("0.20000000"), new BigDecimal("0.30000000"));
    }

    private static BacktestResult withHoldings(
            BacktestResult base, List<HoldingContribution> full, List<HoldingContribution> inInterval) {
        List<IntervalReport> intervals = base.intervals().stream()
                .map(interval -> new IntervalReport(interval.types(), interval.start(), interval.end(),
                        interval.returnRate(), interval.assets(), inInterval))
                .toList();
        return new BacktestResult(base.actualStart(), base.actualEnd(), base.dates(), base.dailyValues(),
                base.finalValue(), base.returnRate(), base.maxDrawdown(), intervals, base.endAssets(),
                RebalanceSummary.none(), full);
    }

    private static BacktestResult result(long initialValue, long finalValue) {
        LocalDate start = LocalDate.of(2020, 1, 2);
        LocalDate end = LocalDate.of(2025, 1, 1);
        Map<AssetClass, AssetOutcome> outcomes = new EnumMap<>(AssetClass.class);
        outcomes.put(AssetClass.STOCK, new AssetOutcome(0.5, 0.1, finalValue / 2));
        outcomes.put(AssetClass.BOND, new AssetOutcome(0.2, 0.05, finalValue / 5));
        outcomes.put(AssetClass.GOLD, new AssetOutcome(0.2, 0.02, finalValue / 5));
        outcomes.put(AssetClass.CASH,
                new AssetOutcome(0.1, 0.01, finalValue - finalValue / 2 - finalValue / 5 - finalValue / 5));
        List<AssetContribution> contributions = List.of(
                new AssetContribution(AssetClass.STOCK, 0.5, -0.1, -0.05),
                new AssetContribution(AssetClass.BOND, 0.2, 0.01, 0.002),
                new AssetContribution(AssetClass.GOLD, 0.2, 0.02, 0.004),
                new AssetContribution(AssetClass.CASH, 0.1, 0.001, 0.0001));
        IntervalReport interval = new IntervalReport(
                List.of(IntervalType.MDD), start, end, -0.0439, contributions);
        return new BacktestResult(
                start,
                end,
                List.of(start, end),
                new double[]{initialValue, finalValue},
                finalValue,
                (double) finalValue / initialValue - 1.0,
                -0.0439,
                List.of(interval),
                outcomes);
    }

    private static AssetMaster asset(String symbol, String name) {
        AssetMaster asset = org.mockito.Mockito.mock(AssetMaster.class);
        when(asset.getSymbol()).thenReturn(symbol);
        when(asset.getName()).thenReturn(name);
        return asset;
    }
}

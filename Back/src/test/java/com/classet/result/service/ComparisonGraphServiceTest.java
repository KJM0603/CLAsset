package com.classet.result.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.calculation.BacktestEngineFactory;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.global.exception.BusinessException;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.entity.DataVersion;
import com.classet.marketdata.repository.AssetMasterRepository;
import com.classet.marketdata.repository.DataVersionRepository;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ResultGraphResponse;
import com.classet.result.entity.Result;
import com.classet.result.exception.ResultErrorCode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

@ExtendWith(MockitoExtension.class)
class ComparisonGraphServiceTest {

    private static final Long USER_ID = 42L;
    private static final LocalDate REQUESTED_START = LocalDate.of(2020, 1, 1);
    private static final LocalDate REQUESTED_END = LocalDate.of(2025, 1, 1);
    private static final LocalDate ACTUAL_START = LocalDate.of(2020, 1, 2);
    private static final LocalDate ACTUAL_END = LocalDate.of(2024, 12, 30);
    private static final String FINANCIAL_VERSION = "financial-v1";

    @Mock
    private PortfolioAccessService portfolioAccessService;
    @Mock
    private StockAssetRepository stockAssetRepository;
    @Mock
    private AssetMasterRepository assetMasterRepository;
    @Mock
    private DataVersionRepository dataVersionRepository;
    @Mock
    private BacktestEngineFactory engineFactory;
    @Mock
    private BacktestEngine engine;
    @Mock
    private DataVersion dataVersion;

    private EngineConfig engineConfig;
    private ComparisonGraphService service;

    @BeforeEach
    void setUp() {
        engineConfig = EngineConfig.defaults();
        service = new ComparisonGraphService(
                portfolioAccessService,
                stockAssetRepository,
                assetMasterRepository,
                dataVersionRepository,
                engineFactory);
    }

    @SuppressWarnings("unchecked")
    @Test
    void 원본_종목_구성과_비교_자산군_금액으로_그래프를_재계산한다() {
        Portfolio original = originalPortfolio();
        Portfolio comparison = comparisonPortfolio();
        Result storedResult = storedResult(11_000_000L, FINANCIAL_VERSION,
                engineConfig.calculationPolicyVersion());
        StockAsset etf = new StockAsset(1L, StockAssetType.ETF, "ETF", "069500", 1_000_000L);
        StockAsset stock = new StockAsset(1L, StockAssetType.STOCK, "주식", "005930", 3_000_000L);
        AssetMaster etfMaster = assetMaster("ETF-ID", "069500", AssetMasterType.ETF);
        AssetMaster stockMaster = assetMaster("STOCK-ID", "005930", AssetMasterType.STOCK);

        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of(etf, stock));
        when(assetMasterRepository.findBySymbolIn(List.of("069500", "005930")))
                .thenReturn(List.of(etfMaster, stockMaster));
        mockCurrentVersion(FINANCIAL_VERSION);
        when(engineFactory.create()).thenReturn(engine);
        when(engine.config()).thenReturn(engineConfig);
        when(engine.runFixedAllocations(any(BacktestSpec.class), any(List.class)))
                .thenReturn(List.of(engineResult(11_000_000L)));

        ResultGraphResponse response = service.recalculate(comparison, storedResult, USER_ID);

        assertThat(response.portfolioId()).isEqualTo(2L);
        assertThat(response.resultId()).isEqualTo(12L);
        assertThat(response.points())
                .containsExactly(
                        new ResultGraphResponse.Point(ACTUAL_START, 10_000_000L),
                        new ResultGraphResponse.Point(ACTUAL_END, 11_000_000L));

        ArgumentCaptor<BacktestSpec> specCaptor = ArgumentCaptor.forClass(BacktestSpec.class);
        ArgumentCaptor<List<AssetClassAmounts>> allocationsCaptor = ArgumentCaptor.forClass(List.class);
        verify(engine).runFixedAllocations(specCaptor.capture(), allocationsCaptor.capture());
        BacktestSpec restored = specCaptor.getValue();
        assertThat(restored.totalAmount()).isEqualTo(10_000_000L);
        assertThat(restored.requestedStart()).isEqualTo(REQUESTED_START);
        assertThat(restored.requestedEnd()).isEqualTo(REQUESTED_END);
        assertThat(restored.etfHoldings()).extracting("assetId", "amount")
                .containsExactly(org.assertj.core.groups.Tuple.tuple("ETF-ID", 1_000_000L));
        assertThat(restored.stockHoldings()).extracting("assetId", "amount")
                .containsExactly(org.assertj.core.groups.Tuple.tuple("STOCK-ID", 3_000_000L));
        assertThat(allocationsCaptor.getValue())
                .containsExactly(new AssetClassAmounts(5_000_000L, 2_000_000L, 2_000_000L, 1_000_000L));
    }

    @Test
    void 현재_금융_데이터_버전이_실행_버전과_다르면_재계산하지_않는다() {
        Portfolio original = originalPortfolio();
        Portfolio comparison = comparisonPortfolio();
        Result storedResult = storedResult(11_000_000L, FINANCIAL_VERSION,
                engineConfig.calculationPolicyVersion());
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        mockCurrentVersion("financial-v2");

        assertGraphUnavailable(() -> service.recalculate(comparison, storedResult, USER_ID));

        verify(engineFactory, never()).create();
    }

    @Test
    void 현재_계산_정책이_실행_정책과_다르면_재계산하지_않는다() {
        Portfolio original = originalPortfolio();
        Portfolio comparison = comparisonPortfolio();
        Result storedResult = storedResult(11_000_000L, FINANCIAL_VERSION, "old-policy");
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        mockCurrentVersion(FINANCIAL_VERSION);
        when(engineFactory.create()).thenReturn(engine);
        when(engine.config()).thenReturn(engineConfig);

        assertGraphUnavailable(() -> service.recalculate(comparison, storedResult, USER_ID));

        verify(engine, never()).runFixedAllocations(any(), any());
    }

    @Test
    void 재계산_최종금액이_저장된_Result와_다르면_500이다() {
        Portfolio original = originalPortfolio();
        Portfolio comparison = comparisonPortfolio();
        Result storedResult = storedResult(11_000_000L, FINANCIAL_VERSION,
                engineConfig.calculationPolicyVersion());
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        mockCurrentVersion(FINANCIAL_VERSION);
        when(engineFactory.create()).thenReturn(engine);
        when(engine.config()).thenReturn(engineConfig);
        when(engine.runFixedAllocations(any(), any())).thenReturn(List.of(engineResult(10_999_999L)));

        assertGraphUnavailable(() -> service.recalculate(comparison, storedResult, USER_ID));
    }

    @Test
    void 원본_Portfolio_소유권_오류는_그대로_전달한다() {
        Portfolio comparison = comparisonPortfolio();
        Result storedResult = storedResult(11_000_000L, FINANCIAL_VERSION,
                engineConfig.calculationPolicyVersion());
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID))
                .thenThrow(new BusinessException(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));

        assertThatThrownBy(() -> service.recalculate(comparison, storedResult, USER_ID))
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));
    }

    @SuppressWarnings("unchecked")
    @Test
    void 비교_자식의_리밸런싱_정책으로_spec을_복원한다_토글은_부모와_다르다() {
        Portfolio original = originalPortfolio(); // 부모는 NONE
        Portfolio toggle = Portfolio.comparison(
                USER_ID, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                REQUESTED_START, REQUESTED_END,
                com.classet.rehearsal.entity.RebalancingPolicy.QUARTERLY, 1L, ComparisonType.REBALANCING_TOGGLE);
        ReflectionTestUtils.setField(toggle, "id", 2L);
        Result storedResult = storedResult(11_000_000L, FINANCIAL_VERSION,
                engineConfig.calculationPolicyVersion());
        when(portfolioAccessService.getOwnedPortfolio(1L, USER_ID)).thenReturn(original);
        when(stockAssetRepository.findByPortfolioIdOrderByIdAsc(1L)).thenReturn(List.of());
        mockCurrentVersion(FINANCIAL_VERSION);
        when(engineFactory.create()).thenReturn(engine);
        when(engine.config()).thenReturn(engineConfig);
        when(engine.runFixedAllocations(any(BacktestSpec.class), any(List.class)))
                .thenReturn(List.of(engineResult(11_000_000L)));

        ResultGraphResponse response = service.recalculate(toggle, storedResult, USER_ID);

        ArgumentCaptor<BacktestSpec> specCaptor = ArgumentCaptor.forClass(BacktestSpec.class);
        verify(engine).runFixedAllocations(specCaptor.capture(), any(List.class));
        assertThat(specCaptor.getValue().rebalancing())
                .isEqualTo(com.classet.engine.api.RebalancingPolicy.QUARTERLY);
        assertThat(response.rebalanceDates()).isEmpty(); // 모의 엔진 결과는 실행일 없음
    }

    private void mockCurrentVersion(String version) {
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        when(dataVersion.getFinancialDataVersion()).thenReturn(version);
    }

    private static Portfolio originalPortfolio() {
        Portfolio portfolio = new Portfolio(
                USER_ID, 10_000_000L, 3_000_000L, 2_000_000L, 1_000_000L,
                REQUESTED_START, REQUESTED_END);
        ReflectionTestUtils.setField(portfolio, "id", 1L);
        return portfolio;
    }

    private static Portfolio comparisonPortfolio() {
        Portfolio portfolio = Portfolio.comparison(
                USER_ID, 10_000_000L, 2_000_000L, 2_000_000L, 1_000_000L,
                REQUESTED_START, REQUESTED_END, 1L, ComparisonType.MAX_RETURN);
        ReflectionTestUtils.setField(portfolio, "id", 2L);
        return portfolio;
    }

    private static Result storedResult(long finalValue, String financialVersion, String policyVersion) {
        Result result = new Result(
                2L,
                ACTUAL_START,
                ACTUAL_END,
                finalValue,
                new BigDecimal("0.10000000"),
                new BigDecimal("-0.05000000"),
                null,
                financialVersion,
                policyVersion,
                "issue-v1");
        ReflectionTestUtils.setField(result, "id", 12L);
        return result;
    }

    private static BacktestResult engineResult(long finalValue) {
        return new BacktestResult(
                ACTUAL_START,
                ACTUAL_END,
                List.of(ACTUAL_START, ACTUAL_END),
                new double[]{10_000_000.0, finalValue},
                finalValue,
                0.1,
                -0.05,
                List.of(),
                Map.of());
    }

    private static AssetMaster assetMaster(String assetId, String symbol, AssetMasterType type) {
        AssetMaster master = org.mockito.Mockito.mock(AssetMaster.class);
        when(master.getAssetId()).thenReturn(assetId);
        when(master.getSymbol()).thenReturn(symbol);
        when(master.getType()).thenReturn(type);
        return master;
    }

    private static void assertGraphUnavailable(org.assertj.core.api.ThrowableAssert.ThrowingCallable callable) {
        assertThatThrownBy(callable)
                .isInstanceOf(BusinessException.class)
                .satisfies(error -> assertThat(((BusinessException) error).getErrorCode())
                        .isEqualTo(ResultErrorCode.RESULT_GRAPH_DATA_UNAVAILABLE));
    }
}

package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3InvestedAssetRequest;
import com.classet.learning.exception.Chapter3BacktestErrorCode;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.model.Chapter3AvailableAsset;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.learning.scenario.repository.Chapter3AssetAvailabilityRepository;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.repository.AssetMasterRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ClassPathResource;

@ExtendWith(MockitoExtension.class)
class Chapter3AssetResolverTest {

    private static final LocalDate START = LocalDate.of(2020, 2, 19);
    private static final LocalDate END = LocalDate.of(2020, 3, 23);
    private static final EngineConfig CONFIG = EngineConfig.defaults();
    private static ValidatorFactory factory;

    @Mock
    private AssetMasterRepository assetMasterRepository;
    @Mock
    private Chapter3AssetAvailabilityRepository availabilityRepository;
    @Mock
    private TradingCalendar tradingCalendar;

    private Chapter3AssetResolver resolver;

    @BeforeAll
    static void setUpValidator() {
        factory = Validation.buildDefaultValidatorFactory();
    }

    @AfterAll
    static void closeValidator() {
        factory.close();
    }

    @BeforeEach
    void setUp() {
        Chapter3ScenarioStore scenarioStore = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"));
        Chapter3BacktestRequestValidator requestValidator =
                new Chapter3BacktestRequestValidator(factory.getValidator());
        Chapter3ScenarioPeriodResolver periodResolver =
                new Chapter3ScenarioPeriodResolver(tradingCalendar, CONFIG);
        resolver = new Chapter3AssetResolver(
                requestValidator,
                scenarioStore,
                periodResolver,
                assetMasterRepository,
                availabilityRepository,
                CONFIG);
        lenient().when(tradingCalendar.nextTradingDayOnOrAfter(START)).thenReturn(START);
        lenient().when(tradingCalendar.prevTradingDayOnOrBefore(END)).thenReturn(END);
    }

    @Test
    void resolvesCodesToAssetIdsAndBuildsImmutableSpecFromScenario() {
        Chapter3BacktestRequest request = request(
                List.of(asset("069500", 2_000_000L), asset("102110", 1_000_000L)),
                List.of(asset("005930", 1_000_000L)),
                3_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster firstEtf = master("ETF-069500", "069500", "KODEX 200", AssetMasterType.ETF, true);
        AssetMaster secondEtf = master("ETF-102110", "102110", "TIGER 200", AssetMasterType.ETF, true);
        AssetMaster stock = master("STOCK-005930", "005930", "삼성전자", AssetMasterType.STOCK, true);
        when(assetMasterRepository.findBySymbolIn(anyCollection()))
                .thenReturn(List.of(stock, secondEtf, firstEtf));
        when(availabilityRepository.findAvailableAcrossPeriod(
                eq(AssetMasterType.ETF), eq(List.of("069500", "102110")),
                eq(START), eq(END), eq(CONFIG.ffillLimitDays())))
                .thenReturn(List.of(
                        new Chapter3AvailableAsset("069500", "KODEX 200"),
                        new Chapter3AvailableAsset("102110", "TIGER 200")));
        when(availabilityRepository.findAvailableAcrossPeriod(
                eq(AssetMasterType.STOCK), eq(List.of("005930")),
                eq(START), eq(END), eq(CONFIG.ffillLimitDays())))
                .thenReturn(List.of(new Chapter3AvailableAsset("005930", "삼성전자")));

        ResolvedChapter3Backtest resolved = resolver.resolve("SCENARIO_01", request);

        assertThat(resolved.scenario().scenarioId()).isEqualTo("SCENARIO_01");
        assertThat(resolved.backtestSpec().totalAmount()).isEqualTo(10_000_000L);
        assertThat(resolved.backtestSpec().requestedStart()).isEqualTo(START);
        assertThat(resolved.backtestSpec().requestedEnd()).isEqualTo(END);
        assertThat(resolved.backtestSpec().bondAmount()).isEqualTo(3_000_000L);
        assertThat(resolved.backtestSpec().goldAmount()).isEqualTo(1_000_000L);
        assertThat(resolved.backtestSpec().cashAmount()).isEqualTo(2_000_000L);
        assertThat(resolved.backtestSpec().etfHoldings())
                .extracting("assetId", "amount")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("ETF-069500", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("ETF-102110", 1_000_000L));
        assertThat(resolved.backtestSpec().stockHoldings())
                .extracting("assetId", "amount")
                .containsExactly(org.assertj.core.groups.Tuple.tuple("STOCK-005930", 1_000_000L));
        assertThat(resolved.resolvedEtf())
                .extracting("code", "name", "amount")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("069500", "KODEX 200", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("102110", "TIGER 200", 1_000_000L));
        assertThatThrownBy(() -> resolved.resolvedEtf().add(null))
                .isInstanceOf(UnsupportedOperationException.class);

        verify(assetMasterRepository).findBySymbolIn(
                Set.of("069500", "102110", "005930"));
        verify(tradingCalendar).nextTradingDayOnOrAfter(START);
        verify(tradingCalendar).prevTradingDayOnOrBefore(END);
    }

    @Test
    void availabilityUsesAdjustedDatesWhileSpecKeepsScenarioDates() {
        LocalDate actualStart = LocalDate.of(2020, 2, 20);
        LocalDate actualEnd = LocalDate.of(2020, 3, 20);
        when(tradingCalendar.nextTradingDayOnOrAfter(START)).thenReturn(actualStart);
        when(tradingCalendar.prevTradingDayOnOrBefore(END)).thenReturn(actualEnd);
        Chapter3BacktestRequest request = request(
                List.of(asset("069500", 1_000_000L)), List.of(),
                6_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster etf = master("ETF-069500", "069500", "KODEX 200", AssetMasterType.ETF, false);
        when(etf.isAvailableAt(actualStart)).thenReturn(true);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of(etf));
        when(availabilityRepository.findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("069500"),
                actualStart,
                actualEnd,
                CONFIG.ffillLimitDays()))
                .thenReturn(List.of(new Chapter3AvailableAsset("069500", "KODEX 200")));

        ResolvedChapter3Backtest resolved = resolver.resolve("SCENARIO_01", request);

        assertThat(resolved.backtestSpec().requestedStart()).isEqualTo(START);
        assertThat(resolved.backtestSpec().requestedEnd()).isEqualTo(END);
        verify(availabilityRepository).findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("069500"),
                actualStart,
                actualEnd,
                CONFIG.ffillLimitDays());
    }

    @Test
    void missingCodeIsInvalidRequestAfterSingleBatchLookup() {
        Chapter3BacktestRequest request = request(
                List.of(asset("999999", 1_000_000L)), List.of(),
                6_000_000L, 1_000_000L, 2_000_000L);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of());

        assertError(request, Chapter3BacktestErrorCode.INVALID_REQUEST);

        verify(assetMasterRepository).findBySymbolIn(Set.of("999999"));
        verifyNoInteractions(availabilityRepository);
    }

    @Test
    void etfAndStockCodesMustBeInTheirExpectedArrays() {
        Chapter3BacktestRequest etfInStocks = request(
                List.of(), List.of(asset("069500", 1_000_000L)),
                6_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster etf = master("ETF-069500", "069500", "KODEX 200", AssetMasterType.ETF, true);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of(etf));
        assertError(etfInStocks, Chapter3BacktestErrorCode.INVALID_ASSET_TYPE);

        Chapter3BacktestRequest stockInEtf = request(
                List.of(asset("005930", 1_000_000L)), List.of(),
                6_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster stock = master("STOCK-005930", "005930", "삼성전자", AssetMasterType.STOCK, true);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of(stock));
        assertError(stockInEtf, Chapter3BacktestErrorCode.INVALID_ASSET_TYPE);

        verifyNoInteractions(availabilityRepository);
    }

    @Test
    void representativeSeriesIsNotAcceptedAsEtfOrStock() {
        Chapter3BacktestRequest request = request(
                List.of(asset("KTB-TR", 1_000_000L)), List.of(),
                6_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster bond = master("BOND_REP", "KTB-TR", "채권 대표", AssetMasterType.BOND_REP, true);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of(bond));

        assertError(request, Chapter3BacktestErrorCode.INVALID_ASSET_TYPE);
    }

    @Test
    void unavailableAtActualStartUsesDedicatedError() {
        Chapter3BacktestRequest request = request(
                List.of(asset("069500", 1_000_000L)), List.of(),
                6_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster etf = master("ETF-069500", "069500", "KODEX 200", AssetMasterType.ETF, false);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of(etf));

        assertError(request, Chapter3BacktestErrorCode.ASSET_NOT_AVAILABLE_AT_START_DATE);

        verifyNoInteractions(availabilityRepository);
    }

    @Test
    void endCoverageOrExcessiveGapUsesFullPeriodError() {
        Chapter3BacktestRequest request = request(
                List.of(asset("069500", 1_000_000L)), List.of(),
                6_000_000L, 1_000_000L, 2_000_000L);
        AssetMaster etf = master("ETF-069500", "069500", "KODEX 200", AssetMasterType.ETF, true);
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of(etf));
        when(availabilityRepository.findAvailableAcrossPeriod(
                eq(AssetMasterType.ETF), anyCollection(), eq(START), eq(END), anyInt()))
                .thenReturn(List.of());

        assertError(request, Chapter3BacktestErrorCode.ASSET_DATA_NOT_AVAILABLE);

        verify(availabilityRepository).findAvailableAcrossPeriod(
                AssetMasterType.ETF,
                List.of("069500"),
                START,
                END,
                CONFIG.ffillLimitDays());
    }

    @Test
    void unknownScenarioIsRejectedBeforeMarketDataLookup() {
        Chapter3BacktestRequest request = request(
                List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L);

        assertThatThrownBy(() -> resolver.resolve("UNKNOWN", request))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode())
                                .isEqualTo(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND));

        verifyNoInteractions(assetMasterRepository, availabilityRepository);
        verify(tradingCalendar, never()).nextTradingDayOnOrAfter(any());
    }

    @Test
    void zeroStockAllocationCreatesEmptyHoldingsWithoutAssetLookup() {
        Chapter3BacktestRequest request = request(
                List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L);

        ResolvedChapter3Backtest resolved = resolver.resolve("SCENARIO_01", request);

        assertThat(resolved.resolvedEtf()).isEmpty();
        assertThat(resolved.resolvedStocks()).isEmpty();
        assertThat(resolved.backtestSpec().etfHoldings()).isEmpty();
        assertThat(resolved.backtestSpec().stockHoldings()).isEmpty();
        verify(assetMasterRepository, never()).findBySymbolIn(anyCollection());
    }

    private void assertError(
            Chapter3BacktestRequest request,
            Chapter3BacktestErrorCode expected
    ) {
        assertThatThrownBy(() -> resolver.resolve("SCENARIO_01", request))
                .isInstanceOfSatisfying(BusinessException.class,
                        error -> assertThat(error.getErrorCode()).isEqualTo(expected));
    }

    private static AssetMaster master(
            String assetId,
            String code,
            String name,
            AssetMasterType type,
            boolean availableAtStart
    ) {
        AssetMaster master = mock(AssetMaster.class);
        lenient().when(master.getAssetId()).thenReturn(assetId);
        lenient().when(master.getSymbol()).thenReturn(code);
        lenient().when(master.getName()).thenReturn(name);
        lenient().when(master.getType()).thenReturn(type);
        lenient().when(master.isAvailableAt(START)).thenReturn(availableAtStart);
        return master;
    }

    private static Chapter3InvestedAssetRequest asset(String code, long amount) {
        return new Chapter3InvestedAssetRequest(code, amount);
    }

    private static Chapter3BacktestRequest request(
            List<Chapter3InvestedAssetRequest> etf,
            List<Chapter3InvestedAssetRequest> stocks,
            long bond,
            long gold,
            long cash
    ) {
        return new Chapter3BacktestRequest(etf, stocks, bond, gold, cash);
    }
}

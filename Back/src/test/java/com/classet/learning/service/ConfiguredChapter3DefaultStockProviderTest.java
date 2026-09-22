package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineConfig;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.Chapter3TradingPeriod;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.model.AvailableAsset;
import com.classet.marketdata.repository.AssetAvailabilityRepository;
import com.classet.marketdata.repository.AssetMasterRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ClassPathResource;

@ExtendWith(MockitoExtension.class)
class ConfiguredChapter3DefaultStockProviderTest {

    private static final LocalDate START = LocalDate.of(2020, 2, 19);
    private static final LocalDate END = LocalDate.of(2020, 3, 23);
    private static final EngineConfig CONFIG = EngineConfig.defaults();

    @Mock
    private Chapter3ScenarioPeriodResolver periodResolver;
    @Mock
    private AssetMasterRepository assetMasterRepository;
    @Mock
    private AssetAvailabilityRepository availabilityRepository;

    private ConfiguredChapter3DefaultStockProvider provider;
    private Chapter3Scenario scenario;

    @BeforeEach
    void setUp() {
        provider = new ConfiguredChapter3DefaultStockProvider(
                periodResolver, assetMasterRepository, availabilityRepository, CONFIG);
        scenario = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"))
                .findScenario("SCENARIO_01");
        lenient().when(periodResolver.resolve(scenario))
                .thenReturn(new Chapter3TradingPeriod(START, END));
    }

    @Test
    void resolvesConfiguredTopFiveInScenarioOrderAfterFullAvailabilityValidation() {
        List<String> codes = scenario.defaultComparisonStockCodes();
        List<AssetMaster> assets = codes.stream()
                .map(code -> stock("ASSET-" + code, code, true))
                .toList();
        when(assetMasterRepository.findBySymbolIn(codes)).thenReturn(assets.reversed());
        when(availabilityRepository.findAvailableAcrossPeriod(
                eq(AssetMasterType.STOCK), eq(codes), eq(START), eq(END), eq(CONFIG.ffillLimitDays())))
                .thenReturn(codes.stream().map(code -> new AvailableAsset(code, code, null, null)).toList());

        assertThat(provider.findTopFiveAssetIds(scenario))
                .containsExactly(
                        "ASSET-005930", "ASSET-207940", "ASSET-055550", "ASSET-035720", "ASSET-051910");

        verify(availabilityRepository).findAvailableAcrossPeriod(
                AssetMasterType.STOCK, codes, START, END, CONFIG.ffillLimitDays());
    }

    @Test
    void missingConfiguredStockFailsAsServerOwnedMarketDataError() {
        when(assetMasterRepository.findBySymbolIn(anyCollection())).thenReturn(List.of());

        assertThatThrownBy(() -> provider.findTopFiveAssetIds(scenario))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("005930");
    }

    @Test
    void wrongAssetTypeFailsAsServerOwnedMarketDataError() {
        List<String> codes = scenario.defaultComparisonStockCodes();
        List<AssetMaster> assets = codes.stream()
                .map(code -> stock("ASSET-" + code, code, true))
                .collect(java.util.stream.Collectors.toCollection(java.util.ArrayList::new));
        assets.set(2, asset("ASSET-055550", "055550", AssetMasterType.ETF, true));
        when(assetMasterRepository.findBySymbolIn(codes)).thenReturn(assets);

        assertThatThrownBy(() -> provider.findTopFiveAssetIds(scenario))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("055550")
                .hasMessageContaining("STOCK");
    }

    @Test
    void unavailableAtStartFailsBeforeFullPeriodQuery() {
        List<String> codes = scenario.defaultComparisonStockCodes();
        List<AssetMaster> assets = codes.stream()
                .map(code -> stock("ASSET-" + code, code, !code.equals("207940")))
                .toList();
        when(assetMasterRepository.findBySymbolIn(codes)).thenReturn(assets);

        assertThatThrownBy(() -> provider.findTopFiveAssetIds(scenario))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("207940")
                .hasMessageContaining("시작일");
    }

    @Test
    void incompleteFullPeriodFailsWithConfiguredCode() {
        List<String> codes = scenario.defaultComparisonStockCodes();
        List<AssetMaster> assets = codes.stream()
                .map(code -> stock("ASSET-" + code, code, true))
                .toList();
        when(assetMasterRepository.findBySymbolIn(codes)).thenReturn(assets);
        when(availabilityRepository.findAvailableAcrossPeriod(
                eq(AssetMasterType.STOCK), eq(codes), eq(START), eq(END), eq(CONFIG.ffillLimitDays())))
                .thenReturn(codes.stream()
                        .filter(code -> !code.equals("051910"))
                        .map(code -> new AvailableAsset(code, code, null, null))
                        .toList());

        assertThatThrownBy(() -> provider.findTopFiveAssetIds(scenario))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("051910")
                .hasMessageContaining("전체 기간");
    }

    private static AssetMaster stock(String assetId, String code, boolean availableAtStart) {
        return asset(assetId, code, AssetMasterType.STOCK, availableAtStart);
    }

    private static AssetMaster asset(
            String assetId,
            String code,
            AssetMasterType type,
            boolean availableAtStart
    ) {
        AssetMaster asset = mock(AssetMaster.class);
        lenient().when(asset.getAssetId()).thenReturn(assetId);
        lenient().when(asset.getSymbol()).thenReturn(code);
        lenient().when(asset.getType()).thenReturn(type);
        lenient().when(asset.isAvailableAt(START)).thenReturn(availableAtStart);
        return asset;
    }
}

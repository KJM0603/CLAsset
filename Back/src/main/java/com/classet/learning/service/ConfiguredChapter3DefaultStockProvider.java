package com.classet.learning.service;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineConfig;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.Chapter3TradingPeriod;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.model.AvailableAsset;
import com.classet.marketdata.repository.AssetAvailabilityRepository;
import com.classet.marketdata.repository.AssetMasterRepository;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** 시나리오에 고정된 역사적 시가총액 상위 종목을 검증해 엔진 assetId로 변환한다. */
@Component
public class ConfiguredChapter3DefaultStockProvider implements Chapter3DefaultStockProvider {

    private final Chapter3ScenarioPeriodResolver periodResolver;
    private final AssetMasterRepository assetMasterRepository;
    private final AssetAvailabilityRepository availabilityRepository;
    private final EngineConfig engineConfig;

    public ConfiguredChapter3DefaultStockProvider(
            Chapter3ScenarioPeriodResolver periodResolver,
            AssetMasterRepository assetMasterRepository,
            AssetAvailabilityRepository availabilityRepository,
            EngineConfig engineConfig
    ) {
        this.periodResolver = periodResolver;
        this.assetMasterRepository = assetMasterRepository;
        this.availabilityRepository = availabilityRepository;
        this.engineConfig = engineConfig;
    }

    @Override
    public List<String> findTopFiveAssetIds(Chapter3Scenario scenario) {
        List<String> codes = scenario.defaultComparisonStockCodes();
        Map<String, AssetMaster> assetsByCode = new LinkedHashMap<>();
        assetMasterRepository.findBySymbolIn(codes)
                .forEach(asset -> assetsByCode.put(asset.getSymbol(), asset));

        for (String code : codes) {
            AssetMaster asset = assetsByCode.get(code);
            if (asset == null) {
                throw unavailable("기본 비교 종목이 금융 데이터에 없습니다: " + code);
            }
            if (asset.getType() != AssetMasterType.STOCK) {
                throw unavailable("기본 비교 종목의 자산 유형이 STOCK이 아닙니다: " + code);
            }
        }

        Chapter3TradingPeriod period = periodResolver.resolve(scenario);
        for (String code : codes) {
            if (!assetsByCode.get(code).isAvailableAt(period.actualStart())) {
                throw unavailable("기본 비교 종목을 시나리오 시작일에 투자할 수 없습니다: " + code);
            }
        }

        Set<String> availableCodes = availabilityRepository.findAvailableAcrossPeriod(
                        AssetMasterType.STOCK,
                        codes,
                        period.actualStart(),
                        period.actualEnd(),
                        engineConfig.ffillLimitDays()).stream()
                .map(AvailableAsset::code)
                .collect(Collectors.toUnmodifiableSet());
        for (String code : codes) {
            if (!availableCodes.contains(code)) {
                throw unavailable("기본 비교 종목의 전체 기간 가격 데이터가 부족합니다: " + code);
            }
        }
        return codes.stream().map(code -> assetsByCode.get(code).getAssetId()).toList();
    }

    private MarketDataUnavailableException unavailable(String message) {
        return new MarketDataUnavailableException(message);
    }
}

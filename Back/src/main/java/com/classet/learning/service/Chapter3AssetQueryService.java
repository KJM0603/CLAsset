package com.classet.learning.service;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3AssetQuery;
import com.classet.learning.dto.Chapter3AssetResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.repository.Chapter3AssetAvailabilityRepository;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMasterType;
import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Chapter3AssetQueryService {

    private final Chapter3ScenarioStore scenarioStore;
    private final Chapter3AssetAvailabilityRepository assetRepository;
    private final TradingCalendar tradingCalendar;
    private final EngineConfig engineConfig;

    public Chapter3AssetQueryService(
            Chapter3ScenarioStore scenarioStore,
            Chapter3AssetAvailabilityRepository assetRepository,
            TradingCalendar tradingCalendar,
            EngineConfig engineConfig
    ) {
        this.scenarioStore = scenarioStore;
        this.assetRepository = assetRepository;
        this.tradingCalendar = tradingCalendar;
        this.engineConfig = engineConfig;
    }

    @Transactional(readOnly = true)
    public List<Chapter3AssetResponse> findAssets(String scenarioId, Chapter3AssetQuery query) {
        Chapter3Scenario scenario = scenarioStore.findScenario(scenarioId);
        if (scenario == null) {
            throw new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND);
        }
        AssetMasterType type = requireAssetType(query == null ? null : query.type());

        LocalDate requestedStart = scenario.investmentPeriod().startDate();
        LocalDate requestedEnd = scenario.investmentPeriod().endDate();
        ensureSupportedScenarioPeriod(scenarioId, requestedStart, requestedEnd);

        LocalDate actualStart = tradingCalendar.nextTradingDayOnOrAfter(requestedStart);
        LocalDate actualEnd = tradingCalendar.prevTradingDayOnOrBefore(requestedEnd);
        if (actualStart == null || actualEnd == null || actualStart.isAfter(actualEnd)) {
            throw new MarketDataUnavailableException(
                    "Chapter 3 시나리오 기간의 거래일 데이터가 없습니다: " + scenarioId);
        }

        return assetRepository.findAvailableAcrossPeriod(
                        type, actualStart, actualEnd, engineConfig.ffillLimitDays()).stream()
                .map(asset -> new Chapter3AssetResponse(asset.code(), asset.name()))
                .toList();
    }

    private AssetMasterType requireAssetType(String type) {
        if ("ETF".equals(type)) {
            return AssetMasterType.ETF;
        }
        if ("STOCK".equals(type)) {
            return AssetMasterType.STOCK;
        }
        throw new BusinessException(LearningErrorCode.INVALID_SCENARIO_ASSET_TYPE);
    }

    private void ensureSupportedScenarioPeriod(
            String scenarioId,
            LocalDate requestedStart,
            LocalDate requestedEnd
    ) {
        if (requestedStart.isBefore(engineConfig.supportStart())
                || requestedEnd.isAfter(engineConfig.supportEnd())) {
            throw new MarketDataUnavailableException(
                    "Chapter 3 시나리오 기간이 시장 데이터 지원 범위를 벗어났습니다: " + scenarioId);
        }
    }
}

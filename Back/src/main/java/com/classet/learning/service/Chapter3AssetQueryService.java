package com.classet.learning.service;

import com.classet.engine.api.EngineConfig;
import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3AssetQuery;
import com.classet.learning.dto.Chapter3AssetResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.Chapter3TradingPeriod;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.repository.AssetAvailabilityRepository;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Chapter3AssetQueryService {

    private final Chapter3ScenarioStore scenarioStore;
    private final AssetAvailabilityRepository assetRepository;
    private final Chapter3ScenarioPeriodResolver periodResolver;
    private final EngineConfig engineConfig;

    public Chapter3AssetQueryService(
            Chapter3ScenarioStore scenarioStore,
            AssetAvailabilityRepository assetRepository,
            Chapter3ScenarioPeriodResolver periodResolver,
            EngineConfig engineConfig
    ) {
        this.scenarioStore = scenarioStore;
        this.assetRepository = assetRepository;
        this.periodResolver = periodResolver;
        this.engineConfig = engineConfig;
    }

    @Transactional(readOnly = true)
    public List<Chapter3AssetResponse> findAssets(String scenarioId, Chapter3AssetQuery query) {
        Chapter3Scenario scenario = scenarioStore.findScenario(scenarioId);
        if (scenario == null) {
            throw new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND);
        }
        AssetMasterType type = requireAssetType(query == null ? null : query.type());

        Chapter3TradingPeriod period = periodResolver.resolve(scenario);

        return assetRepository.findAvailableAcrossPeriod(
                        type, period.actualStart(), period.actualEnd(), engineConfig.ffillLimitDays()).stream()
                .map(asset -> new Chapter3AssetResponse(asset.code(), asset.name(), asset.category(), asset.industry()))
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
}

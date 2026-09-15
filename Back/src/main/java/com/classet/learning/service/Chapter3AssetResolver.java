package com.classet.learning.service;

import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3InvestedAssetRequest;
import com.classet.learning.exception.Chapter3BacktestErrorCode;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.model.Chapter3AvailableAsset;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.Chapter3TradingPeriod;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.learning.scenario.model.ResolvedSecurity;
import com.classet.learning.scenario.repository.Chapter3AssetAvailabilityRepository;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.repository.AssetMasterRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Chapter 3 요청을 검증하고 외부 종목 코드를 엔진 입력용 assetId로 해석한다. */
@Component
public class Chapter3AssetResolver {

    private final Chapter3BacktestRequestValidator requestValidator;
    private final Chapter3ScenarioStore scenarioStore;
    private final Chapter3ScenarioPeriodResolver periodResolver;
    private final AssetMasterRepository assetMasterRepository;
    private final Chapter3AssetAvailabilityRepository availabilityRepository;
    private final EngineConfig engineConfig;

    public Chapter3AssetResolver(
            Chapter3BacktestRequestValidator requestValidator,
            Chapter3ScenarioStore scenarioStore,
            Chapter3ScenarioPeriodResolver periodResolver,
            AssetMasterRepository assetMasterRepository,
            Chapter3AssetAvailabilityRepository availabilityRepository,
            EngineConfig engineConfig
    ) {
        this.requestValidator = requestValidator;
        this.scenarioStore = scenarioStore;
        this.periodResolver = periodResolver;
        this.assetMasterRepository = assetMasterRepository;
        this.availabilityRepository = availabilityRepository;
        this.engineConfig = engineConfig;
    }

    @Transactional(readOnly = true)
    public ResolvedChapter3Backtest resolve(String scenarioId, Chapter3BacktestRequest request) {
        requestValidator.validateStructure(request);

        Chapter3Scenario scenario = scenarioStore.findScenario(scenarioId);
        if (scenario == null) {
            throw new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND);
        }
        requestValidator.validateAllocation(request, scenario.allocationRules());

        List<RequestedSecurity> requested = requestedSecurities(request);
        Map<String, AssetMaster> assetsByCode = findAssets(requested);
        validateTypes(requested, assetsByCode);

        Chapter3TradingPeriod period = periodResolver.resolve(scenario);
        validateStartAvailability(requested, assetsByCode, period);
        validateFullPeriod(request, period);

        List<ResolvedSecurity> resolvedEtf = resolveSecurities(
                request.etf(), AssetMasterType.ETF, assetsByCode);
        List<ResolvedSecurity> resolvedStocks = resolveSecurities(
                request.stocks(), AssetMasterType.STOCK, assetsByCode);
        BacktestSpec spec = new BacktestSpec(
                scenario.totalAmount(),
                scenario.investmentPeriod().startDate(),
                scenario.investmentPeriod().endDate(),
                holdings(resolvedEtf),
                holdings(resolvedStocks),
                request.bondAmount(),
                request.goldAmount(),
                request.cashAmount());
        return new ResolvedChapter3Backtest(scenario, spec, resolvedEtf, resolvedStocks);
    }

    private List<RequestedSecurity> requestedSecurities(Chapter3BacktestRequest request) {
        List<RequestedSecurity> requested = new ArrayList<>(request.etf().size() + request.stocks().size());
        request.etf().forEach(asset -> requested.add(new RequestedSecurity(asset, AssetMasterType.ETF)));
        request.stocks().forEach(asset -> requested.add(new RequestedSecurity(asset, AssetMasterType.STOCK)));
        return requested;
    }

    private Map<String, AssetMaster> findAssets(List<RequestedSecurity> requested) {
        Set<String> codes = new LinkedHashSet<>();
        requested.forEach(asset -> codes.add(asset.request().code()));

        Map<String, AssetMaster> assetsByCode = new LinkedHashMap<>();
        if (!codes.isEmpty()) {
            assetMasterRepository.findBySymbolIn(codes)
                    .forEach(asset -> assetsByCode.put(asset.getSymbol(), asset));
        }
        for (String code : codes) {
            if (!assetsByCode.containsKey(code)) {
                throw new BusinessException(Chapter3BacktestErrorCode.INVALID_REQUEST);
            }
        }
        return assetsByCode;
    }

    private void validateTypes(
            List<RequestedSecurity> requested,
            Map<String, AssetMaster> assetsByCode
    ) {
        for (RequestedSecurity security : requested) {
            AssetMaster asset = assetsByCode.get(security.request().code());
            if (asset.getType() != security.expectedType()) {
                throw new BusinessException(Chapter3BacktestErrorCode.INVALID_ASSET_TYPE);
            }
        }
    }

    private void validateStartAvailability(
            List<RequestedSecurity> requested,
            Map<String, AssetMaster> assetsByCode,
            Chapter3TradingPeriod period
    ) {
        for (RequestedSecurity security : requested) {
            if (!assetsByCode.get(security.request().code()).isAvailableAt(period.actualStart())) {
                throw new BusinessException(
                        Chapter3BacktestErrorCode.ASSET_NOT_AVAILABLE_AT_START_DATE);
            }
        }
    }

    private void validateFullPeriod(
            Chapter3BacktestRequest request,
            Chapter3TradingPeriod period
    ) {
        Set<String> availableEtf = availableCodes(
                AssetMasterType.ETF, request.etf(), period);
        Set<String> availableStocks = availableCodes(
                AssetMasterType.STOCK, request.stocks(), period);
        for (Chapter3InvestedAssetRequest asset : request.etf()) {
            requireFullPeriod(availableEtf, asset.code());
        }
        for (Chapter3InvestedAssetRequest asset : request.stocks()) {
            requireFullPeriod(availableStocks, asset.code());
        }
    }

    private Set<String> availableCodes(
            AssetMasterType type,
            List<Chapter3InvestedAssetRequest> requested,
            Chapter3TradingPeriod period
    ) {
        List<String> codes = requested.stream().map(Chapter3InvestedAssetRequest::code).toList();
        return availabilityRepository.findAvailableAcrossPeriod(
                        type,
                        codes,
                        period.actualStart(),
                        period.actualEnd(),
                        engineConfig.ffillLimitDays()).stream()
                .map(Chapter3AvailableAsset::code)
                .collect(Collectors.toUnmodifiableSet());
    }

    private void requireFullPeriod(Set<String> availableCodes, String code) {
        if (!availableCodes.contains(code)) {
            throw new BusinessException(Chapter3BacktestErrorCode.ASSET_DATA_NOT_AVAILABLE);
        }
    }

    private List<ResolvedSecurity> resolveSecurities(
            List<Chapter3InvestedAssetRequest> requested,
            AssetMasterType type,
            Map<String, AssetMaster> assetsByCode
    ) {
        return requested.stream()
                .map(item -> {
                    AssetMaster asset = assetsByCode.get(item.code());
                    return new ResolvedSecurity(
                            type,
                            asset.getAssetId(),
                            item.code(),
                            asset.getName(),
                            item.amount());
                })
                .toList();
    }

    private List<Holding> holdings(List<ResolvedSecurity> securities) {
        return securities.stream()
                .map(asset -> new Holding(asset.assetId(), asset.amount()))
                .toList();
    }

    private record RequestedSecurity(
            Chapter3InvestedAssetRequest request,
            AssetMasterType expectedType
    ) {
    }
}

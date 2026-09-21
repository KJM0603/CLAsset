package com.classet.result.service;

import com.classet.calculation.BacktestEngineFactory;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.Holding;
import com.classet.engine.core.Rounding;
import com.classet.global.exception.BusinessException;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.entity.DataVersion;
import com.classet.marketdata.repository.AssetMasterRepository;
import com.classet.marketdata.repository.DataVersionRepository;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.RebalancingPolicy;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.rehearsal.service.PortfolioAccessService;
import com.classet.result.dto.ResultGraphResponse;
import com.classet.result.entity.Result;
import com.classet.result.exception.ResultErrorCode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** 저장하지 않은 비교 Portfolio의 일별 자산곡선을 실행 당시 입력으로 다시 계산한다. */
@Service
public class ComparisonGraphService {

    private static final Logger log = LoggerFactory.getLogger(ComparisonGraphService.class);
    private static final short CURRENT_DATA_VERSION_ID = 1;

    private final PortfolioAccessService portfolioAccessService;
    private final StockAssetRepository stockAssetRepository;
    private final AssetMasterRepository assetMasterRepository;
    private final DataVersionRepository dataVersionRepository;
    private final BacktestEngineFactory engineFactory;

    public ComparisonGraphService(
            PortfolioAccessService portfolioAccessService,
            StockAssetRepository stockAssetRepository,
            AssetMasterRepository assetMasterRepository,
            DataVersionRepository dataVersionRepository,
            BacktestEngineFactory engineFactory) {
        this.portfolioAccessService = portfolioAccessService;
        this.stockAssetRepository = stockAssetRepository;
        this.assetMasterRepository = assetMasterRepository;
        this.dataVersionRepository = dataVersionRepository;
        this.engineFactory = engineFactory;
    }

    /** 비교 Portfolio와 저장된 Result의 식별자는 유지하고 points만 재계산한다. */
    public ResultGraphResponse recalculate(Portfolio comparison, Result storedResult, Long userId) {
        Long parentPortfolioId = comparison.getParentPortfolioId();
        if (parentPortfolioId == null || !Objects.equals(storedResult.getPortfolioId(), comparison.getId())) {
            throw unavailable(comparison.getId(), "비교 Portfolio 연결 정보가 올바르지 않습니다.");
        }

        Portfolio original = portfolioAccessService.getOwnedPortfolio(parentPortfolioId, userId);
        validateFamily(original, comparison);
        // 정책은 자식의 것을 쓴다. 격자 3종은 부모와 같지만 REBALANCING_TOGGLE은 부모와 반대다 (계산 정책 v1.3 §6)
        BacktestSpec originalSpec = restoreOriginalSpec(original, comparison.getId(), comparison.getRebalancing());
        AssetClassAmounts comparisonAmounts = comparisonAmounts(comparison);
        DataVersion currentDataVersion = dataVersionRepository.findById(CURRENT_DATA_VERSION_ID)
                .orElseThrow(() -> unavailable(comparison.getId(), "현재 금융 데이터 버전이 없습니다."));

        if (!Objects.equals(
                storedResult.getFinancialDataVersion(), currentDataVersion.getFinancialDataVersion())) {
            throw unavailable(comparison.getId(), "실행 당시 금융 데이터 버전과 현재 버전이 다릅니다.");
        }

        try {
            BacktestEngine engine = engineFactory.create();
            if (!Objects.equals(
                    storedResult.getCalculationPolicyVersion(), engine.config().calculationPolicyVersion())) {
                throw unavailable(comparison.getId(), "실행 당시 계산 정책과 현재 정책이 다릅니다.");
            }
            BacktestResult recalculated = engine.runFixedAllocations(
                    originalSpec, List.of(comparisonAmounts)).getFirst();
            return toResponse(comparison, storedResult, recalculated);
        } catch (BusinessException exception) {
            throw exception;
        } catch (RuntimeException exception) {
            throw unavailable(comparison.getId(), "비교 그래프 재계산에 실패했습니다.", exception);
        }
    }

    private BacktestSpec restoreOriginalSpec(
            Portfolio original, Long comparisonPortfolioId, RebalancingPolicy rebalancing) {
        List<StockAsset> storedAssets = stockAssetRepository
                .findByPortfolioIdOrderByIdAsc(original.getId());
        List<String> symbols = storedAssets.stream().map(StockAsset::getSymbol).distinct().toList();
        Map<String, AssetMaster> mastersBySymbol = new LinkedHashMap<>();
        if (!symbols.isEmpty()) {
            for (AssetMaster master : assetMasterRepository.findBySymbolIn(symbols)) {
                if (mastersBySymbol.put(master.getSymbol(), master) != null) {
                    throw unavailable(comparisonPortfolioId, "중복된 종목 마스터가 조회됐습니다.");
                }
            }
        }

        List<Holding> etfHoldings = new ArrayList<>();
        List<Holding> stockHoldings = new ArrayList<>();
        for (StockAsset storedAsset : storedAssets) {
            AssetMaster master = mastersBySymbol.get(storedAsset.getSymbol());
            AssetMasterType expectedType = expectedType(storedAsset.getType());
            if (master == null || master.getType() != expectedType) {
                throw unavailable(comparisonPortfolioId, "실행 당시 종목 구성을 복원할 수 없습니다.");
            }
            Holding holding = new Holding(master.getAssetId(), storedAsset.getCost());
            if (storedAsset.getType() == StockAssetType.ETF) {
                etfHoldings.add(holding);
            } else {
                stockHoldings.add(holding);
            }
        }

        return new BacktestSpec(
                original.getTotalAmount(),
                original.getRequestedStartDate(),
                original.getRequestedEndDate(),
                etfHoldings,
                stockHoldings,
                original.getBond(),
                original.getGold(),
                original.getCash(),
                rebalancing.toEngine());
    }

    private static AssetMasterType expectedType(StockAssetType type) {
        return switch (type) {
            case ETF -> AssetMasterType.ETF;
            case STOCK -> AssetMasterType.STOCK;
        };
    }

    private static AssetClassAmounts comparisonAmounts(Portfolio comparison) {
        try {
            long stockAmount = Math.subtractExact(
                    Math.subtractExact(
                            Math.subtractExact(comparison.getTotalAmount(), comparison.getBond()),
                            comparison.getGold()),
                    comparison.getCash());
            if (stockAmount < 0) {
                throw unavailable(comparison.getId(), "비교 Portfolio의 자산군 금액 합이 총액을 초과합니다.");
            }
            return new AssetClassAmounts(
                    stockAmount, comparison.getBond(), comparison.getGold(), comparison.getCash());
        } catch (ArithmeticException exception) {
            throw unavailable(comparison.getId(), "비교 Portfolio의 자산군 금액을 복원할 수 없습니다.", exception);
        }
    }

    private static void validateFamily(Portfolio original, Portfolio comparison) {
        if (original.getParentPortfolioId() != null
                || !Objects.equals(original.getTotalAmount(), comparison.getTotalAmount())
                || !Objects.equals(original.getRequestedStartDate(), comparison.getRequestedStartDate())
                || !Objects.equals(original.getRequestedEndDate(), comparison.getRequestedEndDate())) {
            throw unavailable(comparison.getId(), "원본과 비교 Portfolio의 실행 조건이 일치하지 않습니다.");
        }
    }

    private static ResultGraphResponse toResponse(
            Portfolio comparison, Result storedResult, BacktestResult recalculated) {
        List<LocalDate> dates = recalculated.dates();
        double[] values = recalculated.dailyValues();
        if (dates == null || values == null || dates.isEmpty() || dates.size() != values.length
                || !Objects.equals(recalculated.actualStart(), storedResult.getActualStartDate())
                || !Objects.equals(recalculated.actualEnd(), storedResult.getActualEndDate())
                || !Objects.equals(dates.getFirst(), storedResult.getActualStartDate())
                || !Objects.equals(dates.getLast(), storedResult.getActualEndDate())
                || recalculated.finalValue() != storedResult.getFinalValue()) {
            throw unavailable(comparison.getId(), "재계산 결과가 저장된 Result와 일치하지 않습니다.");
        }

        List<ResultGraphResponse.Point> points = new ArrayList<>(dates.size());
        for (int i = 0; i < dates.size(); i++) {
            if ((i > 0 && !dates.get(i - 1).isBefore(dates.get(i)))
                    || !Double.isFinite(values[i]) || values[i] < 0) {
                throw unavailable(comparison.getId(), "재계산 시계열의 날짜 또는 평가금액이 올바르지 않습니다.");
            }
            points.add(new ResultGraphResponse.Point(dates.get(i), Rounding.won(values[i])));
        }
        if (!Objects.equals(points.getLast().value(), storedResult.getFinalValue())) {
            throw unavailable(comparison.getId(), "재계산 시계열의 최종 평가금액이 Result와 다릅니다.");
        }

        return new ResultGraphResponse(
                comparison.getId(),
                storedResult.getId(),
                "KRW",
                storedResult.getActualStartDate(),
                storedResult.getActualEndDate(),
                List.copyOf(points),
                recalculated.rebalancing().dates());
    }

    private static BusinessException unavailable(Long portfolioId, String reason) {
        log.warn("비교 그래프를 재계산할 수 없습니다. portfolioId={}, reason={}", portfolioId, reason);
        return new BusinessException(ResultErrorCode.RESULT_GRAPH_DATA_UNAVAILABLE);
    }

    private static BusinessException unavailable(Long portfolioId, String reason, Throwable cause) {
        log.warn("비교 그래프를 재계산할 수 없습니다. portfolioId={}, reason={}", portfolioId, reason, cause);
        return new BusinessException(ResultErrorCode.RESULT_GRAPH_DATA_UNAVAILABLE, cause);
    }
}

package com.classet.rehearsal.service;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.Holding;
import com.classet.engine.api.HoldingContribution;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.core.Rounding;
import com.classet.marketdata.entity.AssetMaster;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.RebalancingPolicy;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultDailyValue;
import com.classet.result.entity.ResultHolding;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalHolding;
import com.classet.result.entity.ResultIntervalType;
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
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Component;

/** 엔진 실행 결과를 Portfolio와 Result 하위 테이블 전체에 저장한다. */
@Component
public class BacktestExecutionWriter {

    private static final int RESULT_SCALE = 8;

    private final PortfolioRepository portfolioRepository;
    private final StockAssetRepository stockAssetRepository;
    private final ResultRepository resultRepository;
    private final ResultAssetRatioRepository resultAssetRatioRepository;
    private final ResultDailyValueRepository resultDailyValueRepository;
    private final ResultIntervalRepository resultIntervalRepository;
    private final ResultIntervalTypeRepository resultIntervalTypeRepository;
    private final ResultIntervalAssetRepository resultIntervalAssetRepository;
    private final ResultHoldingRepository resultHoldingRepository;
    private final ResultIntervalHoldingRepository resultIntervalHoldingRepository;
    private final ResultResponseAssembler resultResponseAssembler;

    public BacktestExecutionWriter(
            PortfolioRepository portfolioRepository,
            StockAssetRepository stockAssetRepository,
            ResultRepository resultRepository,
            ResultAssetRatioRepository resultAssetRatioRepository,
            ResultDailyValueRepository resultDailyValueRepository,
            ResultIntervalRepository resultIntervalRepository,
            ResultIntervalTypeRepository resultIntervalTypeRepository,
            ResultIntervalAssetRepository resultIntervalAssetRepository,
            ResultHoldingRepository resultHoldingRepository,
            ResultIntervalHoldingRepository resultIntervalHoldingRepository,
            ResultResponseAssembler resultResponseAssembler) {
        this.portfolioRepository = portfolioRepository;
        this.stockAssetRepository = stockAssetRepository;
        this.resultRepository = resultRepository;
        this.resultAssetRatioRepository = resultAssetRatioRepository;
        this.resultDailyValueRepository = resultDailyValueRepository;
        this.resultIntervalRepository = resultIntervalRepository;
        this.resultIntervalTypeRepository = resultIntervalTypeRepository;
        this.resultIntervalAssetRepository = resultIntervalAssetRepository;
        this.resultHoldingRepository = resultHoldingRepository;
        this.resultIntervalHoldingRepository = resultIntervalHoldingRepository;
        this.resultResponseAssembler = resultResponseAssembler;
    }

    /** 부모 실행과 모든 비교 자식을 저장한다. 호출자는 하나의 쓰기 트랜잭션을 열어야 한다. */
    public ExecutionResultResponse persist(
            Long userId,
            BacktestSpec userSpec,
            Map<String, AssetMaster> assetsById,
            BacktestRun run,
            int calculationMs,
            String financialDataVersion,
            String issueDataVersion) {
        Portfolio parent = savePortfolio(userId, userSpec, null, null);
        List<StockAsset> parentStockAssets = saveStockAssets(parent.getId(), userSpec, assetsById);
        StoredResult storedUser = saveResult(
                parent.getId(), run.user(), stockAssetIdByAssetId(userSpec, parentStockAssets), calculationMs,
                financialDataVersion, run.calculationPolicyVersion(), issueDataVersion);

        for (ComparisonResult comparison : run.comparisons()) {
            BacktestSpec comparisonSpec = comparison.spec();
            ComparisonType comparisonType = ComparisonType.valueOf(comparison.type().name());
            Portfolio child = savePortfolio(userId, comparisonSpec, parent.getId(), comparisonType);
            saveStockAssets(child.getId(), comparisonSpec, assetsById);
            saveResult(child.getId(), comparison.result(), null, null,
                    financialDataVersion, run.calculationPolicyVersion(), issueDataVersion);
        }

        return resultResponseAssembler.assembleExecution(
                parent,
                storedUser.result(),
                parentStockAssets,
                storedUser.endAssetRatios(),
                storedUser.intervals(),
                storedUser.intervalTypes(),
                storedUser.intervalAssets(),
                storedUser.holdings(),
                storedUser.intervalHoldings());
    }

    private Portfolio savePortfolio(
            Long userId, BacktestSpec spec, Long parentPortfolioId, ComparisonType comparisonType) {
        // 정책은 spec이 정본이다. 격자 비교 자식은 부모와 같고 REBALANCING_TOGGLE 자식은 반대 정책을 갖는다
        RebalancingPolicy rebalancing = RebalancingPolicy.fromEngine(spec.rebalancing());
        Portfolio portfolio = parentPortfolioId == null
                ? new Portfolio(userId, spec.totalAmount(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount(),
                        spec.requestedStart(), spec.requestedEnd(), rebalancing)
                : Portfolio.comparison(
                        userId, spec.totalAmount(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount(),
                        spec.requestedStart(), spec.requestedEnd(), rebalancing, parentPortfolioId, comparisonType);
        return portfolioRepository.saveAndFlush(portfolio);
    }

    private List<StockAsset> saveStockAssets(
            Long portfolioId, BacktestSpec spec, Map<String, AssetMaster> assetsById) {
        List<StockAsset> stockAssets = new ArrayList<>(
                spec.etfHoldings().size() + spec.stockHoldings().size());
        addStockAssets(stockAssets, portfolioId, StockAssetType.ETF, spec.etfHoldings(), assetsById);
        addStockAssets(stockAssets, portfolioId, StockAssetType.STOCK, spec.stockHoldings(), assetsById);
        if (!stockAssets.isEmpty()) {
            stockAssetRepository.saveAll(stockAssets);
        }
        return List.copyOf(stockAssets);
    }

    /**
     * 엔진 종목 식별자 → 저장된 stock_asset ID. {@link #saveStockAssets}와 같은 순서(ETF → 단일종목)로 짝짓는다.
     * 같은 종목이 두 번 담기면 엔진이 하나로 합치므로 먼저 담긴 행을 쓴다.
     */
    private static Map<String, Long> stockAssetIdByAssetId(BacktestSpec spec, List<StockAsset> stockAssets) {
        List<Holding> holdings = new ArrayList<>(spec.etfHoldings());
        holdings.addAll(spec.stockHoldings());
        if (holdings.size() != stockAssets.size()) {
            throw new IllegalStateException("저장된 종목 수가 입력 종목 수와 다릅니다.");
        }
        Map<String, Long> ids = new LinkedHashMap<>();
        for (int i = 0; i < holdings.size(); i++) {
            ids.putIfAbsent(holdings.get(i).assetId(), stockAssets.get(i).getId());
        }
        return ids;
    }

    private static void addStockAssets(
            List<StockAsset> target,
            Long portfolioId,
            StockAssetType type,
            List<Holding> holdings,
            Map<String, AssetMaster> assetsById) {
        for (Holding holding : holdings) {
            AssetMaster master = Objects.requireNonNull(
                    assetsById.get(holding.assetId()),
                    () -> "검증된 종목 마스터를 찾을 수 없습니다: " + holding.assetId());
            target.add(new StockAsset(
                    portfolioId, type, master.getName(), master.getSymbol(), holding.amount()));
        }
    }

    /**
     * @param stockAssetIds 사용자 실행이면 {@link #stockAssetIdByAssetId} 결과, 비교 자식이면 null.
     *                      null이면 일별 가치와 종목 분해를 저장하지 않는다 (비교 결과는 조회 때 재계산하고 종목 구성이 같다)
     */
    private StoredResult saveResult(
            Long portfolioId,
            BacktestResult engineResult,
            Map<String, Long> stockAssetIds,
            Integer calculationMs,
            String financialDataVersion,
            String calculationPolicyVersion,
            String issueDataVersion) {
        Result result = resultRepository.saveAndFlush(new Result(
                portfolioId,
                engineResult.actualStart(),
                engineResult.actualEnd(),
                engineResult.finalValue(),
                decimal(engineResult.returnRate()),
                decimal(engineResult.maxDrawdown()),
                calculationMs,
                financialDataVersion,
                calculationPolicyVersion,
                issueDataVersion,
                engineResult.rebalancing().count(),
                engineResult.rebalancing().turnover()));

        List<ResultAssetRatio> endAssetRatios = saveEndAssetRatios(result.getId(), engineResult);
        List<ResultHolding> holdings = List.of();
        if (stockAssetIds != null) {
            saveDailyValues(result.getId(), engineResult);
            holdings = saveHoldings(result.getId(), engineResult.holdings(), stockAssetIds);
        }
        StoredIntervals intervals = saveIntervals(result.getId(), engineResult.intervals(), stockAssetIds);
        return new StoredResult(
                result,
                endAssetRatios,
                intervals.intervals(),
                intervals.types(),
                intervals.assets(),
                holdings,
                intervals.holdings());
    }

    private List<ResultHolding> saveHoldings(
            Long resultId, List<HoldingContribution> contributions, Map<String, Long> stockAssetIds) {
        List<ResultHolding> holdings = new ArrayList<>(contributions.size());
        for (HoldingContribution contribution : contributions) {
            holdings.add(new ResultHolding(
                    resultId,
                    stockAssetId(stockAssetIds, contribution),
                    decimal(contribution.startWeight()),
                    decimal(contribution.intervalReturn()),
                    decimal(contribution.contribution())));
        }
        if (!holdings.isEmpty()) {
            resultHoldingRepository.saveAll(holdings);
        }
        return List.copyOf(holdings);
    }

    private static Long stockAssetId(Map<String, Long> stockAssetIds, HoldingContribution contribution) {
        return Objects.requireNonNull(
                stockAssetIds.get(contribution.assetId()),
                () -> "종목 분해에 대응하는 stock_asset이 없습니다: " + contribution.assetId());
    }

    private List<ResultAssetRatio> saveEndAssetRatios(Long resultId, BacktestResult engineResult) {
        List<ResultAssetRatio> ratios = new ArrayList<>(AssetClass.values().length);
        for (AssetClass assetClass : AssetClass.values()) {
            AssetOutcome outcome = Objects.requireNonNull(
                    engineResult.endAssets().get(assetClass),
                    () -> "엔진 결과에 자산군이 없습니다: " + assetClass);
            ratios.add(new ResultAssetRatio(
                    resultId,
                    AssetType.valueOf(assetClass.name()),
                    decimal(outcome.endRatio()),
                    nullableDecimal(outcome.returnRate()),
                    outcome.endValue()));
        }
        resultAssetRatioRepository.saveAll(ratios);
        return List.copyOf(ratios);
    }

    private void saveDailyValues(Long resultId, BacktestResult engineResult) {
        if (engineResult.dates().size() != engineResult.dailyValues().length) {
            throw new IllegalStateException("엔진의 날짜 수와 일별 평가금 수가 일치하지 않습니다.");
        }
        List<ResultDailyValue> dailyValues = new ArrayList<>(engineResult.dates().size());
        for (int i = 0; i < engineResult.dates().size(); i++) {
            dailyValues.add(new ResultDailyValue(
                    resultId, engineResult.dates().get(i), Rounding.won(engineResult.dailyValues()[i])));
        }
        resultDailyValueRepository.saveAll(dailyValues);
    }

    private StoredIntervals saveIntervals(
            Long resultId, List<IntervalReport> reports, Map<String, Long> stockAssetIds) {
        List<ResultInterval> intervals = new ArrayList<>(reports.size());
        List<ResultIntervalType> types = new ArrayList<>();
        List<ResultIntervalAsset> assets = new ArrayList<>();
        List<ResultIntervalHolding> holdings = new ArrayList<>();

        for (IntervalReport report : reports) {
            ResultInterval interval = resultIntervalRepository.saveAndFlush(new ResultInterval(
                    resultId, report.start(), report.end(), decimal(report.returnRate())));
            intervals.add(interval);

            for (com.classet.engine.api.IntervalType type : report.types()) {
                types.add(new ResultIntervalType(interval.getId(), IntervalType.valueOf(type.name())));
            }
            for (AssetContribution contribution : report.assets()) {
                assets.add(new ResultIntervalAsset(
                        interval.getId(),
                        AssetType.valueOf(contribution.assetClass().name()),
                        decimal(contribution.startWeight()),
                        nullableDecimal(contribution.intervalReturn()),
                        decimal(contribution.contribution())));
            }
            if (stockAssetIds != null) {
                for (HoldingContribution contribution : report.holdings()) {
                    holdings.add(new ResultIntervalHolding(
                            interval.getId(),
                            stockAssetId(stockAssetIds, contribution),
                            decimal(contribution.startWeight()),
                            decimal(contribution.intervalReturn()),
                            decimal(contribution.contribution())));
                }
            }
        }
        if (!types.isEmpty()) {
            resultIntervalTypeRepository.saveAll(types);
        }
        if (!assets.isEmpty()) {
            resultIntervalAssetRepository.saveAll(assets);
        }
        if (!holdings.isEmpty()) {
            resultIntervalHoldingRepository.saveAll(holdings);
        }
        return new StoredIntervals(
                List.copyOf(intervals),
                List.copyOf(types),
                List.copyOf(assets),
                List.copyOf(holdings));
    }

    private static BigDecimal decimal(double value) {
        if (!Double.isFinite(value)) {
            throw new IllegalStateException("엔진 결과에 유한하지 않은 숫자가 포함되어 있습니다.");
        }
        return BigDecimal.valueOf(value).setScale(RESULT_SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal nullableDecimal(Double value) {
        return value == null ? null : decimal(value);
    }

    private record StoredResult(
            Result result,
            List<ResultAssetRatio> endAssetRatios,
            List<ResultInterval> intervals,
            List<ResultIntervalType> intervalTypes,
            List<ResultIntervalAsset> intervalAssets,
            List<ResultHolding> holdings,
            List<ResultIntervalHolding> intervalHoldings) {
    }

    private record StoredIntervals(
            List<ResultInterval> intervals,
            List<ResultIntervalType> types,
            List<ResultIntervalAsset> assets,
            List<ResultIntervalHolding> holdings) {
    }
}

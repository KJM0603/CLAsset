package com.classet.rehearsal.service;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.Holding;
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
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalType;
import com.classet.result.repository.ResultAssetRatioRepository;
import com.classet.result.repository.ResultDailyValueRepository;
import com.classet.result.repository.ResultIntervalAssetRepository;
import com.classet.result.repository.ResultIntervalRepository;
import com.classet.result.repository.ResultIntervalTypeRepository;
import com.classet.result.repository.ResultRepository;
import com.classet.result.service.ResultResponseAssembler;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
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
            ResultResponseAssembler resultResponseAssembler) {
        this.portfolioRepository = portfolioRepository;
        this.stockAssetRepository = stockAssetRepository;
        this.resultRepository = resultRepository;
        this.resultAssetRatioRepository = resultAssetRatioRepository;
        this.resultDailyValueRepository = resultDailyValueRepository;
        this.resultIntervalRepository = resultIntervalRepository;
        this.resultIntervalTypeRepository = resultIntervalTypeRepository;
        this.resultIntervalAssetRepository = resultIntervalAssetRepository;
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
                parent.getId(), run.user(), true, calculationMs,
                financialDataVersion, run.calculationPolicyVersion(), issueDataVersion);

        for (ComparisonResult comparison : run.comparisons()) {
            BacktestSpec comparisonSpec = comparison.spec();
            ComparisonType comparisonType = ComparisonType.valueOf(comparison.type().name());
            Portfolio child = savePortfolio(userId, comparisonSpec, parent.getId(), comparisonType);
            saveStockAssets(child.getId(), comparisonSpec, assetsById);
            saveResult(child.getId(), comparison.result(), false, null,
                    financialDataVersion, run.calculationPolicyVersion(), issueDataVersion);
        }

        return resultResponseAssembler.assembleExecution(
                parent,
                storedUser.result(),
                parentStockAssets,
                storedUser.endAssetRatios(),
                storedUser.intervals(),
                storedUser.intervalTypes(),
                storedUser.intervalAssets());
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

    private StoredResult saveResult(
            Long portfolioId,
            BacktestResult engineResult,
            boolean persistDailyValues,
            Integer calculationMs,
            String financialDataVersion,
            String calculationPolicyVersion,
            String issueDataVersion) {
        Result newResult = new Result(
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
                engineResult.rebalancing().turnover());
        newResult.recordCalculationPolicy(com.classet.result.dto.CalculationPolicyResponse.ENGINE_V1);
        Result result = resultRepository.saveAndFlush(newResult);

        List<ResultAssetRatio> endAssetRatios = saveEndAssetRatios(result.getId(), engineResult);
        if (persistDailyValues) {
            saveDailyValues(result.getId(), engineResult);
        }
        StoredIntervals intervals = saveIntervals(result.getId(), engineResult.intervals());
        return new StoredResult(
                result,
                endAssetRatios,
                intervals.intervals(),
                intervals.types(),
                intervals.assets());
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

    private StoredIntervals saveIntervals(Long resultId, List<IntervalReport> reports) {
        List<ResultInterval> intervals = new ArrayList<>(reports.size());
        List<ResultIntervalType> types = new ArrayList<>();
        List<ResultIntervalAsset> assets = new ArrayList<>();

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
        }
        if (!types.isEmpty()) {
            resultIntervalTypeRepository.saveAll(types);
        }
        if (!assets.isEmpty()) {
            resultIntervalAssetRepository.saveAll(assets);
        }
        return new StoredIntervals(
                List.copyOf(intervals),
                List.copyOf(types),
                List.copyOf(assets));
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
            List<ResultIntervalAsset> intervalAssets) {
    }

    private record StoredIntervals(
            List<ResultInterval> intervals,
            List<ResultIntervalType> types,
            List<ResultIntervalAsset> assets) {
    }
}

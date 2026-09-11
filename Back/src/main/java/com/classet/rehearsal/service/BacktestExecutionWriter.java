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
import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.dto.PortfolioResponse;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.rehearsal.entity.StockAssetType;
import com.classet.rehearsal.repository.PortfolioRepository;
import com.classet.rehearsal.repository.StockAssetRepository;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.IntervalAssetResponse;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.dto.ResultSummaryResponse;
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
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Component;

/** 엔진 실행 결과를 Portfolio와 Result 하위 테이블 전체에 저장하고 최초 응답을 조립한다. */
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

    public BacktestExecutionWriter(
            PortfolioRepository portfolioRepository,
            StockAssetRepository stockAssetRepository,
            ResultRepository resultRepository,
            ResultAssetRatioRepository resultAssetRatioRepository,
            ResultDailyValueRepository resultDailyValueRepository,
            ResultIntervalRepository resultIntervalRepository,
            ResultIntervalTypeRepository resultIntervalTypeRepository,
            ResultIntervalAssetRepository resultIntervalAssetRepository) {
        this.portfolioRepository = portfolioRepository;
        this.stockAssetRepository = stockAssetRepository;
        this.resultRepository = resultRepository;
        this.resultAssetRatioRepository = resultAssetRatioRepository;
        this.resultDailyValueRepository = resultDailyValueRepository;
        this.resultIntervalRepository = resultIntervalRepository;
        this.resultIntervalTypeRepository = resultIntervalTypeRepository;
        this.resultIntervalAssetRepository = resultIntervalAssetRepository;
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
        saveStockAssets(parent.getId(), userSpec, assetsById);
        StoredResult storedUser = saveResult(
                parent.getId(), run.user(), calculationMs,
                financialDataVersion, run.calculationPolicyVersion(), issueDataVersion);

        for (ComparisonResult comparison : run.comparisons()) {
            BacktestSpec comparisonSpec = comparison.spec();
            ComparisonType comparisonType = ComparisonType.valueOf(comparison.type().name());
            Portfolio child = savePortfolio(userId, comparisonSpec, parent.getId(), comparisonType);
            saveStockAssets(child.getId(), comparisonSpec, assetsById);
            saveResult(child.getId(), comparison.result(), null,
                    financialDataVersion, run.calculationPolicyVersion(), issueDataVersion);
        }

        return toExecutionResponse(parent, userSpec, assetsById, storedUser);
    }

    private Portfolio savePortfolio(
            Long userId, BacktestSpec spec, Long parentPortfolioId, ComparisonType comparisonType) {
        Portfolio portfolio = parentPortfolioId == null
                ? new Portfolio(userId, spec.totalAmount(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount(),
                        spec.requestedStart(), spec.requestedEnd())
                : Portfolio.comparison(
                        userId, spec.totalAmount(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount(),
                        spec.requestedStart(), spec.requestedEnd(), parentPortfolioId, comparisonType);
        return portfolioRepository.saveAndFlush(portfolio);
    }

    private void saveStockAssets(Long portfolioId, BacktestSpec spec, Map<String, AssetMaster> assetsById) {
        List<StockAsset> stockAssets = new ArrayList<>(
                spec.etfHoldings().size() + spec.stockHoldings().size());
        addStockAssets(stockAssets, portfolioId, StockAssetType.ETF, spec.etfHoldings(), assetsById);
        addStockAssets(stockAssets, portfolioId, StockAssetType.STOCK, spec.stockHoldings(), assetsById);
        if (!stockAssets.isEmpty()) {
            stockAssetRepository.saveAll(stockAssets);
        }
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
                issueDataVersion));

        saveEndAssetRatios(result.getId(), engineResult);
        saveDailyValues(result.getId(), engineResult);
        List<StoredInterval> intervals = saveIntervals(result.getId(), engineResult.intervals());
        return new StoredResult(result, intervals, engineResult);
    }

    private void saveEndAssetRatios(Long resultId, BacktestResult engineResult) {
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

    private List<StoredInterval> saveIntervals(Long resultId, List<IntervalReport> reports) {
        List<StoredInterval> stored = new ArrayList<>(reports.size());
        List<ResultIntervalType> types = new ArrayList<>();
        List<ResultIntervalAsset> assets = new ArrayList<>();

        for (IntervalReport report : reports) {
            ResultInterval interval = resultIntervalRepository.saveAndFlush(new ResultInterval(
                    resultId, report.start(), report.end(), decimal(report.returnRate())));
            stored.add(new StoredInterval(interval, report));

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
        return List.copyOf(stored);
    }

    private static ExecutionResultResponse toExecutionResponse(
            Portfolio portfolio,
            BacktestSpec spec,
            Map<String, AssetMaster> assetsById,
            StoredResult stored) {
        return new ExecutionResultResponse(
                portfolio.getId(),
                stored.result().getId(),
                new PortfolioResponse(
                        spec.totalAmount(),
                        spec.requestedStart(),
                        spec.requestedEnd(),
                        portfolioAssets(spec, assetsById)),
                new ResultSummaryResponse(
                        stored.result().getActualStartDate(),
                        stored.result().getActualEndDate(),
                        stored.result().getFinalValue(),
                        stored.result().getReturnRate(),
                        stored.result().getMaxDrawdown(),
                        endAssetRatios(stored.engineResult())),
                intervalResponses(stored.intervals()));
    }

    private static List<PortfolioAssetResponse> portfolioAssets(
            BacktestSpec spec, Map<String, AssetMaster> assetsById) {
        List<PortfolioAssetResponse> assets = new ArrayList<>();
        addPortfolioAssets(assets, PortfolioAssetResponse.Type.ETF, spec.etfHoldings(), assetsById);
        addPortfolioAssets(assets, PortfolioAssetResponse.Type.STOCK, spec.stockHoldings(), assetsById);
        assets.add(new PortfolioAssetResponse(PortfolioAssetResponse.Type.BOND, null, null, spec.bondAmount()));
        assets.add(new PortfolioAssetResponse(PortfolioAssetResponse.Type.GOLD, null, null, spec.goldAmount()));
        assets.add(new PortfolioAssetResponse(PortfolioAssetResponse.Type.CASH, null, null, spec.cashAmount()));
        return List.copyOf(assets);
    }

    private static void addPortfolioAssets(
            List<PortfolioAssetResponse> target,
            PortfolioAssetResponse.Type type,
            List<Holding> holdings,
            Map<String, AssetMaster> assetsById) {
        for (Holding holding : holdings) {
            AssetMaster master = Objects.requireNonNull(assetsById.get(holding.assetId()));
            target.add(new PortfolioAssetResponse(
                    type, master.getSymbol(), master.getName(), holding.amount()));
        }
    }

    private static List<AssetRatioResponse> endAssetRatios(BacktestResult result) {
        List<AssetRatioResponse> ratios = new ArrayList<>(AssetClass.values().length);
        for (AssetClass assetClass : AssetClass.values()) {
            AssetOutcome outcome = Objects.requireNonNull(result.endAssets().get(assetClass));
            ratios.add(new AssetRatioResponse(
                    AssetRatioResponse.Type.valueOf(assetClass.name()), decimal(outcome.endRatio())));
        }
        return List.copyOf(ratios);
    }

    private static List<ResultIntervalResponse> intervalResponses(List<StoredInterval> storedIntervals) {
        return storedIntervals.stream()
                .map(stored -> new ResultIntervalResponse(
                        stored.entity().getId(),
                        stored.report().types().stream()
                                .map(type -> ResultIntervalResponse.Type.valueOf(type.name()))
                                .toList(),
                        stored.entity().getStartDate(),
                        stored.entity().getEndDate(),
                        stored.entity().getReturnRate(),
                        stored.report().assets().stream()
                                .map(asset -> new IntervalAssetResponse(
                                        AssetRatioResponse.Type.valueOf(asset.assetClass().name()),
                                        decimal(asset.startWeight()),
                                        nullableDecimal(asset.intervalReturn()),
                                        decimal(asset.contribution())))
                                .toList()))
                .toList();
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
            List<StoredInterval> intervals,
            BacktestResult engineResult) {
    }

    private record StoredInterval(ResultInterval entity, IntervalReport report) {
    }
}

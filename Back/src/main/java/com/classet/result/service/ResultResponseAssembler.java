package com.classet.result.service;

import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.dto.PortfolioResponse;
import com.classet.rehearsal.entity.ComparisonType;
import com.classet.rehearsal.entity.Portfolio;
import com.classet.rehearsal.entity.StockAsset;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.HoldingContributionResponse;
import com.classet.result.dto.IntervalAssetResponse;
import com.classet.result.dto.ResultComparisonResponse;
import com.classet.result.dto.ResultDetailResponse;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.dto.ResultSummaryResponse;
import com.classet.result.dto.ResultVersionResponse;
import com.classet.result.entity.Result;
import com.classet.result.entity.ResultAssetRatio;
import com.classet.result.entity.ResultHolding;
import com.classet.result.entity.ResultInterval;
import com.classet.result.entity.ResultIntervalAsset;
import com.classet.result.entity.ResultIntervalHolding;
import com.classet.result.entity.ResultIntervalType;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * 영속화된 실행 스냅샷을 Result API 응답으로 조립한다.
 *
 * <p>조회와 접근 제어는 호출 서비스가 담당한다. 이 클래스는 71번 백테스트 실행 응답과
 * 73번 보관함 상세에서도 같은 필드와 정렬 규칙을 재사용할 수 있도록 조립만 담당한다.
 */
@Component
public class ResultResponseAssembler {

    /** 응답 정렬 순서. 현행 v1.2 3종이 앞, v1.1 이전 저장 데이터 3종이 뒤 (entity enum이 정본). */
    private static final List<ComparisonType> COMPARISON_ORDER = ComparisonType.systemGeneratedOrder();

    /** 종목 분해 없이 실행 또는 단건 재조회 응답을 조립한다. */
    public ExecutionResultResponse assembleExecution(
            Portfolio portfolio,
            Result result,
            Collection<StockAsset> stockAssets,
            Collection<ResultAssetRatio> endAssetRatios,
            Collection<ResultInterval> intervals,
            Collection<ResultIntervalType> intervalTypes,
            Collection<ResultIntervalAsset> intervalAssets) {
        return assembleExecution(portfolio, result, stockAssets, endAssetRatios,
                intervals, intervalTypes, intervalAssets, List.of(), List.of());
    }

    /** 실행 또는 단건 재조회 응답을 전체 기간·구간별 종목 분해와 함께 조립한다. */
    public ExecutionResultResponse assembleExecution(
            Portfolio portfolio,
            Result result,
            Collection<StockAsset> stockAssets,
            Collection<ResultAssetRatio> endAssetRatios,
            Collection<ResultInterval> intervals,
            Collection<ResultIntervalType> intervalTypes,
            Collection<ResultIntervalAsset> intervalAssets,
            Collection<ResultHolding> holdings,
            Collection<ResultIntervalHolding> intervalHoldings) {
        return new ExecutionResultResponse(
                portfolio.getId(),
                result.getId(),
                assemblePortfolio(portfolio, stockAssets),
                assembleSummary(result, endAssetRatios),
                assembleIntervals(result.getId(), intervals, intervalTypes, intervalAssets,
                        intervalHoldings, stockAssets),
                assembleHoldings(result.getId(), holdings, stockAssets));
    }

    /** 조회가 끝난 모든 비교 자식 데이터를 고정된 비교 유형 순서로 조립한다. */
    public ResultComparisonResponse assembleComparisons(
            Long originalPortfolioId,
            Collection<Portfolio> comparisonPortfolios,
            Collection<Result> results,
            Collection<StockAsset> stockAssets,
            Collection<ResultAssetRatio> endAssetRatios,
            Collection<ResultInterval> intervals,
            Collection<ResultIntervalType> intervalTypes,
            Collection<ResultIntervalAsset> intervalAssets) {
        Map<Long, Result> resultByPortfolioId = results.stream()
                .collect(Collectors.toMap(Result::getPortfolioId, Function.identity()));

        List<ResultComparisonResponse.Comparison> comparisons = comparisonPortfolios.stream()
                .sorted(Comparator
                        .comparingInt((Portfolio portfolio) -> comparisonOrder(portfolio.getComparisonType()))
                        .thenComparing(Portfolio::getId))
                .map(portfolio -> {
                    Result result = resultByPortfolioId.get(portfolio.getId());
                    if (result == null) {
                        throw new IllegalArgumentException("비교 Portfolio의 Result가 조회되지 않았습니다.");
                    }
                    return new ResultComparisonResponse.Comparison(
                            ResultComparisonResponse.Type.valueOf(portfolio.getComparisonType().name()),
                            assembleComparisonPortfolio(portfolio, stockAssets),
                            assembleDetail(result, endAssetRatios),
                            assembleIntervals(result.getId(), intervals, intervalTypes, intervalAssets));
                })
                .toList();

        return new ResultComparisonResponse(originalPortfolioId, comparisons);
    }

    /** 일반 실행의 요청 설정과 자산 항목을 조립한다. */
    public PortfolioResponse assemblePortfolio(Portfolio portfolio, Collection<StockAsset> stockAssets) {
        return new PortfolioResponse(
                portfolio.getTotalAmount(),
                portfolio.getRequestedStartDate(),
                portfolio.getRequestedEndDate(),
                assemblePortfolioAssets(portfolio, stockAssets),
                portfolio.getRebalancing());
    }

    /** Result ID가 최상위에 있는 실행/재조회용 요약을 조립한다. */
    public ResultSummaryResponse assembleSummary(Result result, Collection<ResultAssetRatio> endAssetRatios) {
        return new ResultSummaryResponse(
                result.getActualStartDate(),
                result.getActualEndDate(),
                result.getFinalValue(),
                result.getReturnRate(),
                result.getMaxDrawdown(),
                assembleEndAssetRatios(result.getId(), endAssetRatios),
                assembleVersions(result),
                result.getRebalanceCount(),
                result.getRebalanceTurnover());
    }

    /** Result ID가 내부에 있는 비교/보관함 상세용 요약을 조립한다. */
    public ResultDetailResponse assembleDetail(Result result, Collection<ResultAssetRatio> endAssetRatios) {
        return new ResultDetailResponse(
                result.getId(),
                result.getActualStartDate(),
                result.getActualEndDate(),
                result.getFinalValue(),
                result.getReturnRate(),
                result.getMaxDrawdown(),
                assembleEndAssetRatios(result.getId(), endAssetRatios),
                assembleVersions(result),
                result.getRebalanceCount(),
                result.getRebalanceTurnover());
    }

    /** 실행 당시 Result에 고정된 버전 값을 가공 없이 반환한다. */
    public ResultVersionResponse assembleVersions(Result result) {
        return new ResultVersionResponse(
                result.getFinancialDataVersion(),
                result.getCalculationPolicyVersion(),
                result.getIssueDataVersion());
    }

    /** 한 Result의 구간과 유형·자산군 상세를 날짜, ID, enum 순서로 조립한다. 종목 분해는 빈 배열이다. */
    public List<ResultIntervalResponse> assembleIntervals(
            Long resultId,
            Collection<ResultInterval> intervals,
            Collection<ResultIntervalType> intervalTypes,
            Collection<ResultIntervalAsset> intervalAssets) {
        return assembleIntervals(resultId, intervals, intervalTypes, intervalAssets, List.of(), List.of());
    }

    /** 한 Result의 구간과 유형·자산군·종목 상세를 조립한다. 종목은 담은 순서(stock_asset ID)다. */
    public List<ResultIntervalResponse> assembleIntervals(
            Long resultId,
            Collection<ResultInterval> intervals,
            Collection<ResultIntervalType> intervalTypes,
            Collection<ResultIntervalAsset> intervalAssets,
            Collection<ResultIntervalHolding> intervalHoldings,
            Collection<StockAsset> stockAssets) {
        Map<Long, List<ResultIntervalType>> typesByIntervalId = intervalTypes.stream()
                .collect(Collectors.groupingBy(type -> type.getId().getIntervalId()));
        Map<Long, List<ResultIntervalAsset>> assetsByIntervalId = intervalAssets.stream()
                .collect(Collectors.groupingBy(asset -> asset.getId().getIntervalId()));
        Map<Long, List<ResultIntervalHolding>> holdingsByIntervalId = intervalHoldings.stream()
                .collect(Collectors.groupingBy(ResultIntervalHolding::getIntervalId));
        Map<Long, StockAsset> stockAssetById = stockAssetById(stockAssets);

        return intervals.stream()
                .filter(interval -> interval.getResultId().equals(resultId))
                .sorted(Comparator.comparing(ResultInterval::getStartDate)
                        .thenComparing(ResultInterval::getId))
                .map(interval -> new ResultIntervalResponse(
                        interval.getId(),
                        typesByIntervalId.getOrDefault(interval.getId(), List.of()).stream()
                                .map(ResultIntervalType::getType)
                                .sorted(Comparator.comparingInt(Enum::ordinal))
                                .map(type -> ResultIntervalResponse.Type.valueOf(type.name()))
                                .toList(),
                        interval.getStartDate(),
                        interval.getEndDate(),
                        interval.getReturnRate(),
                        assetsByIntervalId.getOrDefault(interval.getId(), List.of()).stream()
                                .sorted(Comparator.comparingInt(
                                        asset -> asset.getAssetType().ordinal()))
                                .map(this::toIntervalAssetResponse)
                                .toList(),
                        holdingsByIntervalId.getOrDefault(interval.getId(), List.of()).stream()
                                .sorted(Comparator.comparing(ResultIntervalHolding::getStockAssetId))
                                .map(holding -> toHoldingResponse(
                                        stockAssetById, holding.getStockAssetId(), holding.getStartRatio(),
                                        holding.getReturnRate(), holding.getContribution()))
                                .toList()))
                .toList();
    }

    /** 한 Result의 전체 기간 종목 분해를 담은 순서(stock_asset ID)로 조립한다. */
    public List<HoldingContributionResponse> assembleHoldings(
            Long resultId, Collection<ResultHolding> holdings, Collection<StockAsset> stockAssets) {
        Map<Long, StockAsset> stockAssetById = stockAssetById(stockAssets);
        return holdings.stream()
                .filter(holding -> holding.getResultId().equals(resultId))
                .sorted(Comparator.comparing(ResultHolding::getStockAssetId))
                .map(holding -> toHoldingResponse(
                        stockAssetById, holding.getStockAssetId(), holding.getStartRatio(),
                        holding.getReturnRate(), holding.getContribution()))
                .toList();
    }

    private static Map<Long, StockAsset> stockAssetById(Collection<StockAsset> stockAssets) {
        // 아직 저장되지 않은(ID 없는) 행은 종목 분해가 가리킬 수 없으므로 뺀다
        return stockAssets.stream()
                .filter(asset -> asset.getId() != null)
                .collect(Collectors.toMap(StockAsset::getId, Function.identity()));
    }

    private static HoldingContributionResponse toHoldingResponse(
            Map<Long, StockAsset> stockAssetById, Long stockAssetId,
            BigDecimal ratio, BigDecimal returnRate, BigDecimal contribution) {
        StockAsset asset = stockAssetById.get(stockAssetId);
        if (asset == null) {
            throw new IllegalArgumentException("종목 분해가 가리키는 stock_asset이 조회되지 않았습니다: " + stockAssetId);
        }
        return new HoldingContributionResponse(
                HoldingContributionResponse.Type.valueOf(asset.getType().name()),
                asset.getSymbol(),
                asset.getName(),
                ratio,
                returnRate,
                contribution);
    }

    private ResultComparisonResponse.Portfolio assembleComparisonPortfolio(
            Portfolio portfolio, Collection<StockAsset> stockAssets) {
        return new ResultComparisonResponse.Portfolio(
                portfolio.getId(),
                portfolio.getTotalAmount(),
                portfolio.getRequestedStartDate(),
                portfolio.getRequestedEndDate(),
                assemblePortfolioAssets(portfolio, stockAssets),
                portfolio.getRebalancing());
    }

    private List<PortfolioAssetResponse> assemblePortfolioAssets(
            Portfolio portfolio, Collection<StockAsset> stockAssets) {
        List<PortfolioAssetResponse> assets = new ArrayList<>();
        stockAssets.stream()
                .filter(asset -> asset.getPortfolioId().equals(portfolio.getId()))
                .sorted(Comparator.comparing(
                                StockAsset::getId, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(asset -> asset.getType().ordinal())
                        .thenComparing(StockAsset::getSymbol))
                .map(asset -> new PortfolioAssetResponse(
                        PortfolioAssetResponse.Type.valueOf(asset.getType().name()),
                        asset.getSymbol(),
                        asset.getName(),
                        asset.getCost()))
                .forEach(assets::add);
        assets.add(new PortfolioAssetResponse(PortfolioAssetResponse.Type.BOND,
                null, null, portfolio.getBond()));
        assets.add(new PortfolioAssetResponse(PortfolioAssetResponse.Type.GOLD,
                null, null, portfolio.getGold()));
        assets.add(new PortfolioAssetResponse(PortfolioAssetResponse.Type.CASH,
                null, null, portfolio.getCash()));
        return List.copyOf(assets);
    }

    private List<AssetRatioResponse> assembleEndAssetRatios(
            Long resultId, Collection<ResultAssetRatio> endAssetRatios) {
        return endAssetRatios.stream()
                .filter(ratio -> ratio.getId().getResultId().equals(resultId))
                .sorted(Comparator.comparingInt(ratio -> ratio.getAssetType().ordinal()))
                .map(ratio -> new AssetRatioResponse(
                        AssetRatioResponse.Type.valueOf(ratio.getAssetType().name()),
                        ratio.getRatio()))
                .toList();
    }

    private IntervalAssetResponse toIntervalAssetResponse(ResultIntervalAsset asset) {
        return new IntervalAssetResponse(
                AssetRatioResponse.Type.valueOf(asset.getAssetType().name()),
                asset.getStartRatio(),
                asset.getReturnRate(),
                asset.getContribution());
    }

    private static int comparisonOrder(ComparisonType type) {
        int index = COMPARISON_ORDER.indexOf(type);
        return index >= 0 ? index : COMPARISON_ORDER.size();
    }
}

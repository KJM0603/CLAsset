package com.classet.learning.service;

import com.classet.calculation.BacktestEngineFactory;
import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.Holding;
import com.classet.engine.core.Rounding;
import com.classet.learning.scenario.model.Chapter3BacktestExecution;
import com.classet.learning.scenario.model.Chapter3ComparisonExecution;
import com.classet.learning.scenario.model.Chapter3Scenario.ComparisonStrategy;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;

/** 한 번 준비한 시장 데이터 경로로 사용자 전략과 고정 비교 전략 4개를 실행한다. */
@Component
public class Chapter3BacktestExecutor {

    private static final int DEFAULT_STOCK_COUNT = 5;

    private final BacktestEngineFactory engineFactory;
    private final Chapter3DefaultStockProvider defaultStockProvider;

    public Chapter3BacktestExecutor(
            BacktestEngineFactory engineFactory,
            Chapter3DefaultStockProvider defaultStockProvider
    ) {
        this.engineFactory = engineFactory;
        this.defaultStockProvider = defaultStockProvider;
    }

    public Chapter3BacktestExecution execute(ResolvedChapter3Backtest resolved) {
        BacktestSpec userSpec = resolved.backtestSpec();
        List<String> defaultStockAssetIds = userSpec.stockTotal() == 0
                ? requireDefaultStockAssetIds(resolved)
                : List.of();
        List<AssetClassAmounts> comparisonAmounts = resolved.scenario().comparisonStrategies().stream()
                .map(strategy -> comparisonAmounts(userSpec.totalAmount(), strategy))
                .toList();
        BacktestSpec compositionSpec = userSpec.stockTotal() > 0
                ? userSpec
                : defaultCompositionSpec(userSpec, defaultStockAssetIds);
        List<AssetClassAmounts> allocations = new ArrayList<>(comparisonAmounts.size() + 1);
        allocations.add(amounts(userSpec));
        allocations.addAll(comparisonAmounts);

        BacktestEngine engine = engineFactory.createForChapter3();
        List<BacktestResult> results = engine.runFixedAllocations(compositionSpec, allocations);
        List<Chapter3ComparisonExecution> comparisons = new ArrayList<>(comparisonAmounts.size());
        for (int index = 0; index < comparisonAmounts.size(); index++) {
            comparisons.add(new Chapter3ComparisonExecution(
                    resolved.scenario().comparisonStrategies().get(index),
                    comparisonAmounts.get(index),
                    results.get(index + 1)));
        }
        return new Chapter3BacktestExecution(
                results.getFirst(),
                comparisons,
                engine.config().calculationPolicyVersion());
    }

    private AssetClassAmounts amounts(BacktestSpec spec) {
        return new AssetClassAmounts(
                spec.stockTotal(),
                spec.bondAmount(),
                spec.goldAmount(),
                spec.cashAmount());
    }

    private AssetClassAmounts comparisonAmounts(long total, ComparisonStrategy strategy) {
        long[] classAmounts = Rounding.allocate(new double[]{
                percentAmount(total, strategy.stockPercent()),
                percentAmount(total, strategy.bondPercent()),
                percentAmount(total, strategy.goldPercent()),
                percentAmount(total, strategy.cashPercent())
        }, total);
        return new AssetClassAmounts(
                classAmounts[0], classAmounts[1], classAmounts[2], classAmounts[3]);
    }

    private BacktestSpec defaultCompositionSpec(
            BacktestSpec userSpec,
            List<String> defaultStockAssetIds
    ) {
        return new BacktestSpec(
                userSpec.totalAmount(),
                userSpec.requestedStart(),
                userSpec.requestedEnd(),
                List.of(),
                equalWeightDefaultStocks(defaultStockAssetIds, userSpec.totalAmount()),
                0,
                0,
                0);
    }

    private List<Holding> equalWeightDefaultStocks(List<String> assetIds, long stockAmount) {
        double[] rawAmounts = new double[assetIds.size()];
        for (int index = 0; index < rawAmounts.length; index++) {
            rawAmounts[index] = (double) stockAmount / assetIds.size();
        }
        long[] amounts = Rounding.allocate(rawAmounts, stockAmount);
        List<Holding> holdings = new ArrayList<>(assetIds.size());
        for (int index = 0; index < assetIds.size(); index++) {
            holdings.add(new Holding(assetIds.get(index), amounts[index]));
        }
        return List.copyOf(holdings);
    }

    private List<String> requireDefaultStockAssetIds(ResolvedChapter3Backtest resolved) {
        List<String> assetIds = defaultStockProvider.findTopFiveAssetIds(resolved.scenario());
        if (assetIds == null
                || assetIds.size() != DEFAULT_STOCK_COUNT
                || assetIds.stream().anyMatch(id -> id == null || id.isBlank())) {
            throw new MarketDataUnavailableException("Chapter 3 기본 종목은 유효한 assetId 5개여야 합니다.");
        }
        Set<String> uniqueAssetIds = new HashSet<>(assetIds);
        if (uniqueAssetIds.size() != DEFAULT_STOCK_COUNT) {
            throw new MarketDataUnavailableException("Chapter 3 기본 종목 assetId가 중복되었습니다.");
        }
        return List.copyOf(assetIds);
    }

    private double percentAmount(long total, int percent) {
        return (double) total * percent / 100;
    }
}

package com.classet.learning.service;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.core.Rounding;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AllocationResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AssetClassAllocationResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AssetClassRatioResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AssetResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ComparisonResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ComparisonResultResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.GraphPointResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.GraphResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ResultResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ScenarioResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.VersionResponse;
import com.classet.learning.scenario.model.Chapter3BacktestExecution;
import com.classet.learning.scenario.model.Chapter3ComparisonExecution;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.learning.scenario.model.ResolvedSecurity;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** 엔진 모델과 133의 해석 결과를 v11 공개 응답으로 투영한다. */
@Component
public class Chapter3BacktestResponseMapper {

    private static final int DECIMAL_SCALE = 8;
    private static final List<AssetClass> ASSET_CLASS_ORDER = List.of(
            AssetClass.STOCK, AssetClass.BOND, AssetClass.GOLD, AssetClass.CASH);

    public Chapter3BacktestResponse toResponse(
            ResolvedChapter3Backtest resolved,
            Chapter3BacktestExecution execution,
            String financialDataVersion
    ) {
        Chapter3Scenario scenario = resolved.scenario();
        BacktestResult userResult = execution.userResult();
        validateResult(userResult);
        return new Chapter3BacktestResponse(
                scenarioResponse(scenario),
                allocationResponse(resolved),
                resultResponse(userResult, financialDataVersion, execution.calculationPolicyVersion()),
                graphResponse(scenario.currency(), userResult),
                execution.comparisons().stream()
                        .map(comparison -> comparisonResponse(comparison, scenario.totalAmount()))
                        .toList());
    }

    private ScenarioResponse scenarioResponse(Chapter3Scenario scenario) {
        return new ScenarioResponse(
                scenario.scenarioId(),
                scenario.title(),
                scenario.decisionDate(),
                scenario.decisionPointLabel(),
                scenario.investmentPeriod().startDate(),
                scenario.investmentPeriod().endDate(),
                scenario.totalAmount(),
                scenario.currency());
    }

    private AllocationResponse allocationResponse(ResolvedChapter3Backtest resolved) {
        List<AssetResponse> assets = new ArrayList<>();
        resolved.resolvedEtf().forEach(asset -> assets.add(securityResponse(asset)));
        resolved.resolvedStocks().forEach(asset -> assets.add(securityResponse(asset)));
        BacktestSpec spec = resolved.backtestSpec();
        assets.add(new AssetResponse("BOND", null, null, spec.bondAmount()));
        assets.add(new AssetResponse("GOLD", null, null, spec.goldAmount()));
        assets.add(new AssetResponse("CASH", null, null, spec.cashAmount()));
        return new AllocationResponse(assets, assetClassAllocations(spec));
    }

    private AssetResponse securityResponse(ResolvedSecurity security) {
        return new AssetResponse(
                security.type().name(), security.code(), security.name(), security.amount());
    }

    private ResultResponse resultResponse(
            BacktestResult result,
            String financialDataVersion,
            String calculationPolicyVersion
    ) {
        Map<AssetClass, AssetOutcome> endAssets = result.endAssets();
        List<AssetClassRatioResponse> endRatios = ASSET_CLASS_ORDER.stream()
                .map(type -> {
                    AssetOutcome outcome = endAssets.get(type);
                    if (outcome == null) {
                        throw unavailable("엔진 결과에 종료 자산군 비중이 누락되었습니다: " + type);
                    }
                    return new AssetClassRatioResponse(
                            type.name(), decimal(outcome.endRatio(), "종료 자산군 비중 " + type));
                })
                .toList();
        return new ResultResponse(
                result.actualStart(),
                result.actualEnd(),
                result.finalValue(),
                decimal(result.returnRate(), "사용자 수익률"),
                decimal(result.maxDrawdown(), "사용자 최대 낙폭"),
                endRatios,
                new VersionResponse(financialDataVersion, calculationPolicyVersion,
                        com.classet.result.dto.CalculationPolicyResponse.fromId(
                                com.classet.result.dto.CalculationPolicyResponse.ENGINE_V1)));
    }

    private GraphResponse graphResponse(String currency, BacktestResult result) {
        List<GraphPointResponse> points = new ArrayList<>(result.dates().size());
        LocalDate previous = null;
        for (int index = 0; index < result.dates().size(); index++) {
            LocalDate date = result.dates().get(index);
            double value = result.dailyValues()[index];
            if (date == null) {
                throw unavailable("엔진 그래프 날짜가 null입니다: index=" + index);
            }
            if (!Double.isFinite(value)) {
                throw unavailable("엔진 그래프 값이 유한하지 않습니다: index=" + index
                        + ", date=" + date + ", value=" + value);
            }
            if (previous != null && !date.isAfter(previous)) {
                throw unavailable("엔진 그래프 날짜가 오름차순이 아닙니다: index=" + index
                        + ", previous=" + previous + ", current=" + date);
            }
            points.add(new GraphPointResponse(date, Rounding.won(value)));
            previous = date;
        }
        if (!points.getFirst().date().equals(result.actualStart())
                || !points.getLast().date().equals(result.actualEnd())) {
            throw unavailable("엔진 그래프 경계 날짜가 계산 결과와 일치하지 않습니다: first="
                    + points.getFirst().date() + ", last=" + points.getLast().date());
        }
        return new GraphResponse(
                currency,
                result.actualStart(),
                result.actualEnd(),
                points);
    }

    private ComparisonResponse comparisonResponse(
            Chapter3ComparisonExecution comparison,
            long totalAmount
    ) {
        validateResult(comparison.result());
        return new ComparisonResponse(
                comparison.strategy().comparisonType(),
                comparison.strategy().name(),
                assetClassAllocations(comparison.allocation(), totalAmount),
                new ComparisonResultResponse(
                        comparison.result().finalValue(),
                        decimal(comparison.result().returnRate(), "비교 수익률"),
                        decimal(comparison.result().maxDrawdown(), "비교 최대 낙폭")));
    }

    private List<AssetClassAllocationResponse> assetClassAllocations(BacktestSpec spec) {
        return assetClassAllocations(
                new AssetClassAmounts(
                        spec.stockTotal(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount()),
                spec.totalAmount());
    }

    private List<AssetClassAllocationResponse> assetClassAllocations(
            AssetClassAmounts allocation,
            long totalAmount
    ) {
        long[] amounts = {
                allocation.stockAmount(),
                allocation.bondAmount(),
                allocation.goldAmount(),
                allocation.cashAmount()
        };
        double[] rawRatios = new double[amounts.length];
        for (int index = 0; index < amounts.length; index++) {
            rawRatios[index] = (double) amounts[index] / totalAmount;
        }
        double[] ratios = Rounding.shares(rawRatios);
        List<AssetClassAllocationResponse> allocations = new ArrayList<>(amounts.length);
        for (int index = 0; index < amounts.length; index++) {
            allocations.add(new AssetClassAllocationResponse(
                    ASSET_CLASS_ORDER.get(index).name(),
                    amounts[index],
                    decimal(ratios[index], "시작 자산군 비중 " + ASSET_CLASS_ORDER.get(index))));
        }
        return List.copyOf(allocations);
    }

    private void validateResult(BacktestResult result) {
        if (result == null
                || result.actualStart() == null
                || result.actualEnd() == null
                || result.dates() == null
                || result.dates().isEmpty()
                || result.dailyValues() == null
                || result.dates().size() != result.dailyValues().length
                || result.endAssets() == null) {
            throw unavailable("엔진 계산 결과가 완전하지 않습니다.");
        }
    }

    private MarketDataUnavailableException unavailable(String message) {
        return new MarketDataUnavailableException(message);
    }

    private BigDecimal decimal(double value, String field) {
        if (!Double.isFinite(value)) {
            throw unavailable("엔진 결과의 " + field + " 값이 유한하지 않습니다: " + value);
        }
        BigDecimal rounded = BigDecimal.valueOf(value).setScale(DECIMAL_SCALE, RoundingMode.HALF_UP);
        return rounded.signum() == 0 ? BigDecimal.ZERO : rounded;
    }
}

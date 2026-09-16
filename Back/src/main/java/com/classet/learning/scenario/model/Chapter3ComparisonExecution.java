package com.classet.learning.scenario.model;

import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.learning.scenario.model.Chapter3Scenario.ComparisonStrategy;

/** 고정 비교 전략 하나의 엔진 입력과 계산 결과. */
public record Chapter3ComparisonExecution(
        ComparisonStrategy strategy,
        AssetClassAmounts allocation,
        BacktestResult result
) {
}

package com.classet.learning.scenario.model;

import com.classet.engine.api.BacktestResult;
import java.util.List;

/** 사용자 전략과 Chapter 3 고정 비교 전략을 저장하지 않고 계산한 결과. */
public record Chapter3BacktestExecution(
        BacktestResult userResult,
        List<Chapter3ComparisonExecution> comparisons,
        String calculationPolicyVersion
) {
    public Chapter3BacktestExecution {
        comparisons = List.copyOf(comparisons);
    }
}

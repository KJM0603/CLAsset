package com.classet.engine.api;

import java.util.List;

/** 사용자 결과 + 같은 조건 비교(시스템 계산 3종, 조건 미충족 시 일부 생략 가능) */
public record BacktestRun(
        BacktestResult user,
        List<ComparisonResult> comparisons
) {
}

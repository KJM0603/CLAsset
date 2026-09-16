package com.classet.learning.scenario.model;

import com.classet.engine.api.BacktestSpec;
import java.util.List;

/** 134가 엔진 실행과 응답 조립에 사용할 검증·해석 완료 모델. */
public record ResolvedChapter3Backtest(
        Chapter3Scenario scenario,
        BacktestSpec backtestSpec,
        List<ResolvedSecurity> resolvedEtf,
        List<ResolvedSecurity> resolvedStocks
) {
    public ResolvedChapter3Backtest {
        resolvedEtf = List.copyOf(resolvedEtf);
        resolvedStocks = List.copyOf(resolvedStocks);
    }
}

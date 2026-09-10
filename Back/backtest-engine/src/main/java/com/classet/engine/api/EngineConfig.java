package com.classet.engine.api;

import java.time.LocalDate;

/**
 * 엔진 파라미터. 계산 정책 v1의 확정값을 기본값으로 갖고,
 * 미결 항목(ffill 한도·격자 단위)은 팀 확정 시 이 값만 바꾼다.
 */
public record EngineConfig(
        LocalDate supportStart,
        LocalDate supportEnd,
        int minSpanYears,        // 최소 분석 기간(년). 기간(양끝 포함)이 1년 이상 ⇔ end ≥ start+1y−1d
        long minAmount,          // 초기 투자금 하한 (원)
        long maxAmount,          // 초기 투자금 상한 (원)
        long amountUnit,         // 초기 투자금 단위 (만원)
        int ffillLimitDays,      // 직전값 채움 허용 연속 거래일 수 (초과 시 INCOMPLETE_DATA)
        int gridStepPct,         // 같은 조건 비교 격자 단위 (%p)
        String bondRepAssetId,   // 채권 대표 시계열 식별자
        String goldRepAssetId    // 금 대표 시계열 식별자
) {

    /**
     * 계산 정책 v1 기본값.
     *
     * <p>지원 시작일은 2015-03-01(API v3.2 이후 팀 결정, AI 데이터 서버·백필 검증과 동일). 정책 v1.1 초안의
     * 2015-02-01은 폐기됐다. 첫 거래일은 2015-03-02이며 실제 계산 시작일은 {@code PeriodResolver}가 보정한다.
     */
    public static EngineConfig defaults() {
        return new EngineConfig(
                LocalDate.of(2015, 3, 1),
                LocalDate.of(2026, 7, 31),
                1,
                100_000L,
                1_000_000_000L,
                10_000L,
                5,
                5,
                "BOND_REP",
                "GOLD_REP"
        );
    }

    public EngineConfig withMinSpanYears(int years) {
        return new EngineConfig(supportStart, supportEnd, years, minAmount, maxAmount, amountUnit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId);
    }

    public EngineConfig withFfillLimitDays(int days) {
        return new EngineConfig(supportStart, supportEnd, minSpanYears, minAmount, maxAmount, amountUnit,
                days, gridStepPct, bondRepAssetId, goldRepAssetId);
    }

    public EngineConfig withGridStepPct(int step) {
        return new EngineConfig(supportStart, supportEnd, minSpanYears, minAmount, maxAmount, amountUnit,
                ffillLimitDays, step, bondRepAssetId, goldRepAssetId);
    }

    public EngineConfig withSupport(LocalDate start, LocalDate end) {
        return new EngineConfig(start, end, minSpanYears, minAmount, maxAmount, amountUnit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId);
    }

    public EngineConfig withAmountRule(long min, long max, long unit) {
        return new EngineConfig(supportStart, supportEnd, minSpanYears, min, max, unit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId);
    }
}

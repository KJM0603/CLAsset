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
        String goldRepAssetId,   // 금 대표 시계열 식별자
        String calculationPolicyVersion
) {

    /**
     * 계산 정책 버전 (API v6 1.7 {@code versions.calculationPolicyVersion}).
     *
     * <p>Result에 저장돼 "어떤 규칙으로 계산했는가"를 재현 가능하게 남기는 값이다. 기본 파라미터
     * ({@link #defaults()})나 core 계산 규칙이 바뀌어 같은 입력의 결과가 달라지면 반드시 올린다.
     * v1.1 = 지원 시작일 2015-03-01, ffill 5거래일, 격자 5%p, 콜금리 act/365.
     * v1.2 = 같은 조건 비교를 무제약 최댓값(항상 한 자산 100%)에서 사용자 기준선 제약 비교
     * ({@code SAME_RISK_MAX_RETURN}·{@code SAME_RETURN_MIN_RISK}·{@code NEAREST_BETTER})로 교체.
     * 사용자 본인 결과의 계산은 v1.1과 같다.
     * v1.3 = 정기 리밸런싱(없음·분기·연, 시작일 기준 경과 개월, 자산군 비중 복원), 구간 기여를 순유입 차감식으로
     * 재정의(Σ기여 = 구간 수익률 유지), 격자 비교에 사용자 주기 적용, {@code REBALANCING_TOGGLE} 비교 추가.
     * 리밸런싱 없음 입력의 결과는 v1.2와 같다.
     */
    public static final String CALCULATION_POLICY_VERSION = "calc-policy-v1.3";
    public static final String CHAPTER3_CALCULATION_POLICY_VERSION = "calc-policy-v1.3-chapter3-short-period";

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
                "GOLD_REP",
                CALCULATION_POLICY_VERSION
        );
    }

    public EngineConfig withMinSpanYears(int years) {
        return new EngineConfig(supportStart, supportEnd, years, minAmount, maxAmount, amountUnit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId, calculationPolicyVersion);
    }

    public EngineConfig withMinSpanYears(int years, String policyVersion) {
        return new EngineConfig(supportStart, supportEnd, years, minAmount, maxAmount, amountUnit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId, policyVersion);
    }

    public EngineConfig withFfillLimitDays(int days) {
        return new EngineConfig(supportStart, supportEnd, minSpanYears, minAmount, maxAmount, amountUnit,
                days, gridStepPct, bondRepAssetId, goldRepAssetId, calculationPolicyVersion);
    }

    public EngineConfig withGridStepPct(int step) {
        return new EngineConfig(supportStart, supportEnd, minSpanYears, minAmount, maxAmount, amountUnit,
                ffillLimitDays, step, bondRepAssetId, goldRepAssetId, calculationPolicyVersion);
    }

    public EngineConfig withSupport(LocalDate start, LocalDate end) {
        return new EngineConfig(start, end, minSpanYears, minAmount, maxAmount, amountUnit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId, calculationPolicyVersion);
    }

    public EngineConfig withAmountRule(long min, long max, long unit) {
        return new EngineConfig(supportStart, supportEnd, minSpanYears, min, max, unit,
                ffillLimitDays, gridStepPct, bondRepAssetId, goldRepAssetId, calculationPolicyVersion);
    }
}

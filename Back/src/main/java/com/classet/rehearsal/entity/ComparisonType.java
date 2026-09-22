package com.classet.rehearsal.entity;

import java.util.List;

/**
 * Portfolio 비교 유형. 시스템 계산 비교 자식은 SAVED를 제외한 유형만 사용한다.
 *
 * <p>계산 정책 v1.2부터 엔진은 사용자 기준선 제약 비교 3종(SAME_RISK_MAX_RETURN·SAME_RETURN_MIN_RISK·NEAREST_BETTER)을,
 * v1.3부터 "같은 배분, 리밸런싱만 다르게"(REBALANCING_TOGGLE)를 더해 최대 4종을 생성한다.
 * MAX_RETURN·MIN_MDD·MDD_DEFENSE는 v1.1 이전 실행이 저장한 비교 자식을 조회·표시하기 위해 남긴다.
 * 엔진 {@code com.classet.engine.api.ComparisonType}과 이름이 같아야 한다 (BacktestExecutionWriter가 이름으로 매핑).
 */
public enum ComparisonType {
    /** 내 낙폭 이하에서 가장 많이 오른 배분 (v1.2). */
    SAME_RISK_MAX_RETURN,
    /** 내 수익률 이상에서 가장 덜 떨어진 배분 (v1.2). */
    SAME_RETURN_MIN_RISK,
    /** 가장 적게 바꿔서 나보다 나은 배분 (v1.2). */
    NEAREST_BETTER,
    /** 같은 배분, 리밸런싱만 다르게 (v1.3). 자식 Portfolio의 rebalancing이 부모와 다르다. */
    REBALANCING_TOGGLE,
    /** v1.1 이전: 누적 수익률 최대. 저장 데이터 호환용. */
    MAX_RETURN,
    /** v1.1 이전: 최대 낙폭 최소. 저장 데이터 호환용. */
    MIN_MDD,
    /** v1.1 이전: 원본 MDD 구간 방어. 저장 데이터 호환용. */
    MDD_DEFENSE,
    SAVED;

    /** 비교 조회·응답 정렬에 쓰는 시스템 생성 유형 순서. 현행(v1.3) 유형 먼저, 옛 유형은 뒤에. */
    private static final List<ComparisonType> SYSTEM_GENERATED_ORDER = List.of(
            SAME_RISK_MAX_RETURN, SAME_RETURN_MIN_RISK, NEAREST_BETTER, REBALANCING_TOGGLE,
            MAX_RETURN, MIN_MDD, MDD_DEFENSE);

    /**
     * 백테스트 실행 시 생성하는 비교 자식 유형인지 반환한다.
     * SAVED는 보관함 조회로 구성하며 비교 자식 생성에 사용하지 않는다.
     */
    public boolean isSystemGenerated() {
        return this != SAVED;
    }

    /** 시스템 생성 비교 유형의 조회·정렬 순서 (불변 목록). */
    public static List<ComparisonType> systemGeneratedOrder() {
        return SYSTEM_GENERATED_ORDER;
    }
}

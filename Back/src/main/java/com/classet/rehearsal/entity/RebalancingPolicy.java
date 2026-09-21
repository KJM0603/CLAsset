package com.classet.rehearsal.entity;

/**
 * 리허설 실행의 정기 리밸런싱 정책 (계산 정책 v1.3 §4-2).
 *
 * <p>엔진 {@code com.classet.engine.api.RebalancingPolicy}와 상수 이름이 같아야 한다 — 요청·저장·엔진 사이를
 * {@code valueOf(name)}으로 매핑한다({@code ComparisonType} 선례). DB 컬럼 {@code portfolio.rebalancing}에 문자열로 저장되며
 * 옛 행은 마이그레이션 기본값 {@code NONE}이다.
 */
public enum RebalancingPolicy {
    /** 매수 후 보유. 기본값. */
    NONE,
    /** 3개월마다 초기 비중으로 복원. */
    QUARTERLY,
    /** 12개월마다 초기 비중으로 복원. */
    ANNUAL;

    /** 엔진 enum으로 변환한다. */
    public com.classet.engine.api.RebalancingPolicy toEngine() {
        return com.classet.engine.api.RebalancingPolicy.valueOf(name());
    }

    /** 엔진 enum에서 변환한다. null은 NONE. */
    public static RebalancingPolicy fromEngine(com.classet.engine.api.RebalancingPolicy policy) {
        return policy == null ? NONE : valueOf(policy.name());
    }
}

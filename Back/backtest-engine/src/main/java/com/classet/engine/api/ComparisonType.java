package com.classet.engine.api;

/**
 * 같은 조건 비교 유형 (API 명세 5.2).
 * SAVED(같은 기간 저장 전략)는 DB 조회가 필요하므로 엔진이 아닌 서비스 레이어 몫이다.
 */
public enum ComparisonType {
    /** 누적 수익률이 가장 높았던 배분 */
    MAX_RETURN,
    /** 최대 낙폭이 가장 작았던 배분 */
    MIN_MDD,
    /** 사용자의 MDD 구간에서 구간 수익률이 가장 높았던 배분 */
    MDD_DEFENSE
}

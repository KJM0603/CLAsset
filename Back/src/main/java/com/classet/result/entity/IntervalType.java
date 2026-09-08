package com.classet.result.entity;

/**
 * 주요 변동 구간 유형. 병합된 구간은 여러 유형을 가진다 (API types 배열).
 * 엔진의 {@code com.classet.engine.api.IntervalType}과 상수 이름이 같다.
 */
public enum IntervalType {
    /** 최대 낙폭 구간 */
    MDD,
    /** 20거래일 기준 최대 하락 구간 */
    DOWN20,
    /** 20거래일 기준 최대 상승 구간 */
    UP20
}

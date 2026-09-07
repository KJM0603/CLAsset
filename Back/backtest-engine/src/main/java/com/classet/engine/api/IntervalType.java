package com.classet.engine.api;

/** 주요 변동 구간 유형 (API 명세 5.1의 types와 동일) */
public enum IntervalType {
    /** 최대 낙폭 구간 */
    MDD,
    /** 20거래일 기준 최대 하락 구간 */
    DOWN20,
    /** 20거래일 기준 최대 상승 구간 */
    UP20
}

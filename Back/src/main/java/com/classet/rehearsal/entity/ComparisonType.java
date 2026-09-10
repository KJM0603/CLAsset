package com.classet.rehearsal.entity;

/** Portfolio 비교 유형. 시스템 계산 비교 자식은 SAVED를 제외한 세 유형만 사용한다. */
public enum ComparisonType {
    MAX_RETURN,
    MIN_MDD,
    MDD_DEFENSE,
    SAVED;

    /**
     * 백테스트 실행 시 생성하는 비교 자식 유형인지 반환한다.
     * SAVED는 보관함 조회로 구성하며 비교 자식 생성에 사용하지 않는다.
     */
    public boolean isSystemGenerated() {
        return this != SAVED;
    }
}

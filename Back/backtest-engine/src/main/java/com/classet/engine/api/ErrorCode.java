package com.classet.engine.api;

/** 엔진 검증·계산 오류 코드. API 명세의 공통 오류 형식(code)으로 매핑된다. */
public enum ErrorCode {
    /** 금액이 음수 */
    AMOUNT_NEGATIVE,
    /** 초기 투자금이 만원 단위가 아님 */
    AMOUNT_UNIT_VIOLATION,
    /** 초기 투자금이 하한~상한 범위 밖 */
    AMOUNT_OUT_OF_RANGE,
    /** 자산 금액 합계가 초기 투자금과 불일치 */
    AMOUNT_MISMATCH,
    /** 종료일이 시작일보다 빠르거나 같음 */
    PERIOD_ORDER,
    /** 분석 기간이 최소 기간 미만 */
    PERIOD_TOO_SHORT,
    /** 지원 기간(2015-03-01 ~ 2026-07-31) 밖 */
    UNSUPPORTED_RANGE,
    /** 분석 시작일에 해당 자산의 데이터가 존재하지 않음 */
    ASSET_DATA_MISSING,
    /** 연속 결측이 ffill 허용 한도를 초과 (임의 보정 금지 → 실행 차단) */
    INCOMPLETE_DATA,
    /** 기간 내 거래일이 계산에 필요한 만큼 존재하지 않음 */
    NO_TRADING_DAYS
}

package com.classet.learning.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/** Chapter 3 자산 배분 검증의 v11 외부 오류 계약. */
public enum Chapter3BacktestErrorCode implements ErrorCode {
    INVALID_REQUEST(
            "INVALID_REQUEST",
            "요청 형식이나 입력값을 확인해 주세요."),
    AMOUNT_SUM_MISMATCH(
            "AMOUNT_SUM_MISMATCH",
            "전체 배분금액의 합계는 10,000,000원이어야 합니다."),
    AMOUNT_UNIT_VIOLATION(
            "AMOUNT_UNIT_VIOLATION",
            "투자금액은 시나리오의 최소 금액과 금액 단위를 따라야 합니다."),
    DUPLICATE_ASSET_CODE(
            "DUPLICATE_ASSET_CODE",
            "동일 종목 코드는 한 번만 선택할 수 있습니다."),
    INVALID_ASSET_TYPE(
            "INVALID_ASSET_TYPE",
            "종목 유형이 요청 배열과 일치하지 않습니다."),
    ASSET_NOT_AVAILABLE_AT_START_DATE(
            "ASSET_NOT_AVAILABLE_AT_START_DATE",
            "시나리오 시작일에 투자할 수 없는 종목이 포함되어 있습니다."),
    ASSET_DATA_NOT_AVAILABLE(
            "ASSET_DATA_NOT_AVAILABLE",
            "시나리오 종료일까지 계산 데이터가 없는 종목이 포함되어 있습니다.");

    private final String code;
    private final String message;

    Chapter3BacktestErrorCode(String code, String message) {
        this.code = code;
        this.message = message;
    }

    @Override
    public HttpStatus status() {
        return HttpStatus.BAD_REQUEST;
    }

    @Override
    public String code() {
        return code;
    }

    @Override
    public String message() {
        return message;
    }
}

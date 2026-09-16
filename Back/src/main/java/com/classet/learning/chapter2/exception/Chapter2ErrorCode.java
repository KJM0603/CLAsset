package com.classet.learning.chapter2.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/** Chapter 2 실습 계산 오류. 바깥 code 는 v8 공통 규칙대로 INVALID_REQUEST 로 통일하고 message 로 원인을 구분한다. */
public enum Chapter2ErrorCode implements ErrorCode {
    ALLOCATION_SUM_MISMATCH(
            HttpStatus.BAD_REQUEST,
            "INVALID_REQUEST",
            "네 자산 비중의 합계는 100이어야 합니다."),
    UNKNOWN_SITUATION(
            HttpStatus.BAD_REQUEST,
            "INVALID_REQUEST",
            "지원하지 않는 학습 상황입니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    Chapter2ErrorCode(HttpStatus status, String code, String message) {
        this.status = status;
        this.code = code;
        this.message = message;
    }

    @Override
    public HttpStatus status() {
        return status;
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

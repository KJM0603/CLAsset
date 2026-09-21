package com.classet.test.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

public enum TestErrorCode implements ErrorCode {
    CONTENT_VERSION_MISMATCH(
            HttpStatus.CONFLICT,
            "TEST_CONTENT_VERSION_MISMATCH",
            "테스트가 업데이트되었습니다. 처음부터 다시 진행해 주세요.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    TestErrorCode(HttpStatus status, String code, String message) {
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

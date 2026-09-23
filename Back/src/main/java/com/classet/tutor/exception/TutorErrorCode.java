package com.classet.tutor.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/**
 * AI 튜터 API 오류. LLM 호출·검증 실패는 오류가 아니라 준비된 설명으로 대신하므로 여기에 없다.
 */
public enum TutorErrorCode implements ErrorCode {
    TUTOR_CONTEXT_EXPIRED(HttpStatus.GONE, "TUTOR_CONTEXT_EXPIRED",
            "학습 결과의 대화 시간이 지났습니다. 전략을 다시 실행해 주세요."),
    /** 킬 스위치가 꺼져 있거나 키가 없는 경우. */
    TUTOR_DISABLED(HttpStatus.NOT_FOUND, "TUTOR_DISABLED",
            "AI 튜터를 지금은 사용할 수 없습니다."),
    /** 하루 호출 한도를 넘었거나 같은 사용자의 요청이 이미 처리 중인 경우. */
    TUTOR_RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "TUTOR_RATE_LIMITED",
            "AI 튜터 사용 한도에 도달했습니다. 잠시 뒤 다시 시도해 주세요."),
    /** 동시에 처리할 수 있는 호출 수를 넘은 경우. */
    TUTOR_BUSY(HttpStatus.SERVICE_UNAVAILABLE, "TUTOR_BUSY",
            "AI 튜터가 다른 질문을 처리하고 있습니다. 잠시 뒤 다시 시도해 주세요.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    TutorErrorCode(HttpStatus status, String code, String message) {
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

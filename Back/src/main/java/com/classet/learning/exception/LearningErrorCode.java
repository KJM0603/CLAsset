package com.classet.learning.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

public enum LearningErrorCode implements ErrorCode {
    INVALID_LOCATION(
            HttpStatus.BAD_REQUEST,
            "INVALID_REQUEST",
            "유효하지 않은 학습 위치입니다."),
    CHAPTER_NOT_FOUND(
            HttpStatus.NOT_FOUND,
            "CHAPTER_NOT_FOUND",
            "학습 챕터를 찾을 수 없습니다."),

    PREVIOUS_CHAPTER_NOT_COMPLETED(
            HttpStatus.CONFLICT,
            "PREVIOUS_CHAPTER_NOT_COMPLETED",
            "선행 Chapter를 먼저 완료해 주세요."),

    LEARNING_SCENARIO_NOT_FOUND(
            HttpStatus.NOT_FOUND,
            "LEARNING_SCENARIO_NOT_FOUND",
            "Chapter 3 시나리오를 찾을 수 없습니다."),
    INVALID_SCENARIO_ASSET_TYPE(
            HttpStatus.BAD_REQUEST,
            "INVALID_REQUEST",
            "type은 ETF 또는 STOCK이어야 합니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    LearningErrorCode(HttpStatus status, String code, String message) {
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

package com.classet.global.exception;

import org.springframework.http.HttpStatus;

/** 각 도메인의 오류 enum에서 구현한다. */
public interface ErrorCode {
    HttpStatus status();

    String code();

    String message();
}

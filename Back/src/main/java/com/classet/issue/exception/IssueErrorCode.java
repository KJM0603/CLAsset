package com.classet.issue.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

public enum IssueErrorCode implements ErrorCode {
    ISSUE_NOT_FOUND(HttpStatus.NOT_FOUND, "경제 이슈를 찾을 수 없습니다."),
    ISSUE_DATA_VERSION_NOT_FOUND(HttpStatus.NOT_FOUND, "경제 이슈 데이터 버전을 찾을 수 없습니다.");

    private final HttpStatus status;
    private final String message;

    IssueErrorCode(HttpStatus status, String message) {
        this.status = status;
        this.message = message;
    }

    @Override public HttpStatus status() { return status; }
    @Override public String code() { return name(); }
    @Override public String message() { return message; }
}

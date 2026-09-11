package com.classet.issue.importer;

/**
 * 반입 검증·적재 실패. {@code outcomeCode}가 {@code issue_import_attempt.outcome_code}에 기록된다.
 * 메시지는 운영 로그용이며 사용자 API 응답으로 나가지 않는다.
 */
public class IssueImportException extends RuntimeException {

    /** 반입 실패 원인 코드 */
    public enum Code {
        BUNDLE_LAYOUT_INVALID,
        MANIFEST_CHECKSUM_MISMATCH,
        MANIFEST_SCHEMA_INVALID,
        SYNTHETIC_REJECTED,
        ISSUES_CHECKSUM_MISMATCH,
        ISSUES_SCHEMA_INVALID,
        VERSION_MISMATCH,
        GENERATED_AT_MISMATCH,
        ROW_COUNT_MISMATCH,
        SOURCE_REFERENCE_MISMATCH,
        COVERAGE_INVALID,
        EVENT_OUTSIDE_COVERAGE,
        DUPLICATE_ISSUE_ID,
        FACT_SOURCE_REFERENCE_INVALID,
        UNKNOWN_ASSET_CODE,
        IMMUTABLE_VERSION_CONFLICT,
        VERSION_NOT_FOUND,
        PERSISTENCE_FAILED
    }

    private final Code code;

    public IssueImportException(Code code, String message) {
        super(message);
        this.code = code;
    }

    public IssueImportException(Code code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
    }

    public Code code() {
        return code;
    }
}

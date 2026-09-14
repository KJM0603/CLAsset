package com.classet.issue.importer;

/**
 * 반입·활성화 검증·적재 실패. {@code outcomeCode}가 {@code issue_import_attempt.outcome_code}에 기록된다.
 * 메시지는 운영 로그용이며 사용자 API 응답으로 나가지 않는다.
 *
 * <p>manifest를 읽은 뒤 실패했다면 {@link #datasetKind()}·{@link #datasetVersion()}이 채워져 감사 기록에
 * 어느 버전의 시도였는지 남는다. manifest 파싱 전 실패는 둘 다 null이다.
 */
public class IssueImportException extends RuntimeException {

    /** 실패 원인 코드 */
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
        UNSAFE_SOURCE_URL,
        SECRET_QUERY_PARAMETER,
        COVERAGE_INVALID,
        EVENT_OUTSIDE_COVERAGE,
        DUPLICATE_ISSUE_ID,
        FACT_SOURCE_REFERENCE_INVALID,
        IMMUTABLE_VERSION_CONFLICT,
        VERSION_NOT_FOUND,
        ACTIVATION_FAILED,
        PERSISTENCE_FAILED
    }

    private final Code code;
    private String datasetKind;
    private String datasetVersion;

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

    /** 실패 시점에 알고 있던 데이터셋 식별자를 붙인다. 이미 있으면 덮어쓰지 않는다 */
    public IssueImportException withDataset(String kind, String version) {
        if (this.datasetKind == null) {
            this.datasetKind = kind;
        }
        if (this.datasetVersion == null) {
            this.datasetVersion = version;
        }
        return this;
    }

    public String datasetKind() {
        return datasetKind;
    }

    public String datasetVersion() {
        return datasetVersion;
    }
}

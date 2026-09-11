package com.classet.issue.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * 반입 시도 감사 기록 ({@code issue_import_attempt}). 적재 트랜잭션과 별도 트랜잭션으로 저장되어
 * 적재가 롤백돼도 실패 원인이 남는다 (API v6 9.5 5항).
 */
@Entity
@Table(name = "issue_import_attempt")
public class IssueImportAttempt {

    /** 시도 결과 */
    public enum Status {
        /** 새 버전을 적재함 */
        IMPORTED,
        /** 같은 버전·같은 바이트의 재시도. DB 변화 없음 */
        NOOP,
        /** 활성화 명령 성공 (outcome_code: ACTIVATED 또는 ALREADY_ACTIVE) */
        ACTIVATED,
        /** 검증·적재·활성화 실패. 본 작업은 전체 롤백 */
        FAILED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** manifest 파싱 전 실패면 null */
    @Column(name = "dataset_kind", length = 30)
    private String datasetKind;

    /** manifest 파싱 전 실패면 null */
    @Column(name = "dataset_version", length = 160)
    private String datasetVersion;

    @Enumerated(EnumType.STRING)
    @Column(name = "attempt_status", nullable = false, length = 20)
    private Status attemptStatus;

    @Column(name = "outcome_code", nullable = false, length = 60)
    private String outcomeCode;

    @Column(name = "manifest_sha256", length = 64)
    private String manifestSha256;

    @Column(name = "bundle_path", length = 1000)
    private String bundlePath;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt;

    @Column(name = "detail", columnDefinition = "text")
    private String detail;

    protected IssueImportAttempt() {
    }

    public IssueImportAttempt(String datasetKind, String datasetVersion, Status attemptStatus, String outcomeCode,
                              String manifestSha256, String bundlePath, Instant startedAt, Instant completedAt,
                              String detail) {
        this.datasetKind = datasetKind;
        this.datasetVersion = datasetVersion;
        this.attemptStatus = attemptStatus;
        this.outcomeCode = outcomeCode;
        this.manifestSha256 = manifestSha256;
        this.bundlePath = bundlePath;
        this.startedAt = startedAt;
        this.completedAt = completedAt;
        this.detail = detail;
    }

    public Long getId() {
        return id;
    }

    public String getDatasetKind() {
        return datasetKind;
    }

    public String getDatasetVersion() {
        return datasetVersion;
    }

    public Status getAttemptStatus() {
        return attemptStatus;
    }

    public String getOutcomeCode() {
        return outcomeCode;
    }

    public String getManifestSha256() {
        return manifestSha256;
    }

    public String getBundlePath() {
        return bundlePath;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public String getDetail() {
        return detail;
    }
}

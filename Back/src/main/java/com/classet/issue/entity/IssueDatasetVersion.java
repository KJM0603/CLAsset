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
import java.time.LocalDate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 반입된 경제 이슈 데이터셋 버전 ({@code issue_dataset_version}).
 *
 * <p>{@code datasetVersion}이 API의 {@code issueDataVersion}이며 {@code result.issue_data_version}이 이 값을 가리킨다.
 * 상태 전이는 {@code IMPORTED → ACTIVE → SUPERSEDED} 한 방향이고 활성은 종류별 하나다(부분 유니크 인덱스).
 */
@Entity
@Table(name = "issue_dataset_version")
public class IssueDatasetVersion {

    /** 현재 유일한 데이터셋 종류 */
    public static final String KIND_ECONOMIC_ISSUES = "ECONOMIC_ISSUES";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "dataset_kind", nullable = false, length = 30)
    private String datasetKind;

    @Column(name = "dataset_version", nullable = false, length = 160)
    private String datasetVersion;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private IssueDatasetStatus status;

    @Column(name = "schema_version", nullable = false, length = 50)
    private String schemaVersion;

    @Column(name = "generated_at", nullable = false)
    private Instant generatedAt;

    @Column(name = "coverage_start_date", nullable = false)
    private LocalDate coverageStartDate;

    @Column(name = "coverage_end_date", nullable = false)
    private LocalDate coverageEndDate;

    @Column(name = "coverage_complete", nullable = false)
    private boolean coverageComplete;

    @Column(name = "discovery_method", nullable = false, length = 30)
    private String discoveryMethod;

    @Column(name = "synthetic", nullable = false)
    private boolean synthetic;

    @Column(name = "issue_count", nullable = false)
    private int issueCount;

    @Column(name = "manifest_sha256", nullable = false, length = 64)
    private String manifestSha256;

    @Column(name = "issues_sha256", nullable = false, length = 64)
    private String issuesSha256;

    @Column(name = "producer_policy_version", nullable = false, length = 100)
    private String producerPolicyVersion;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "manifest_json", nullable = false)
    private String manifestJson;

    @Column(name = "imported_at", nullable = false)
    private Instant importedAt;

    @Column(name = "activated_at")
    private Instant activatedAt;

    @Column(name = "superseded_at")
    private Instant supersededAt;

    protected IssueDatasetVersion() {
    }

    public IssueDatasetVersion(String datasetKind, String datasetVersion, String schemaVersion, Instant generatedAt,
                               LocalDate coverageStartDate, LocalDate coverageEndDate, boolean coverageComplete,
                               String discoveryMethod, boolean synthetic, int issueCount,
                               String manifestSha256, String issuesSha256, String producerPolicyVersion,
                               String manifestJson, Instant importedAt) {
        this.datasetKind = datasetKind;
        this.datasetVersion = datasetVersion;
        this.status = IssueDatasetStatus.IMPORTED;
        this.schemaVersion = schemaVersion;
        this.generatedAt = generatedAt;
        this.coverageStartDate = coverageStartDate;
        this.coverageEndDate = coverageEndDate;
        this.coverageComplete = coverageComplete;
        this.discoveryMethod = discoveryMethod;
        this.synthetic = synthetic;
        this.issueCount = issueCount;
        this.manifestSha256 = manifestSha256;
        this.issuesSha256 = issuesSha256;
        this.producerPolicyVersion = producerPolicyVersion;
        this.manifestJson = manifestJson;
        this.importedAt = importedAt;
    }

    /** IMPORTED → ACTIVE. 이미 활성이면 그대로 둔다(재시도 허용) */
    public void activate(Instant at) {
        if (status == IssueDatasetStatus.ACTIVE) {
            return;
        }
        if (status != IssueDatasetStatus.IMPORTED) {
            throw new IllegalStateException("활성화할 수 없는 상태입니다: " + datasetVersion + " " + status);
        }
        this.status = IssueDatasetStatus.ACTIVE;
        this.activatedAt = at;
    }

    /** ACTIVE → SUPERSEDED */
    public void supersede(Instant at) {
        if (status != IssueDatasetStatus.ACTIVE) {
            throw new IllegalStateException("활성 버전만 대체될 수 있습니다: " + datasetVersion + " " + status);
        }
        this.status = IssueDatasetStatus.SUPERSEDED;
        this.supersededAt = at;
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

    public IssueDatasetStatus getStatus() {
        return status;
    }

    public String getSchemaVersion() {
        return schemaVersion;
    }

    public Instant getGeneratedAt() {
        return generatedAt;
    }

    public LocalDate getCoverageStartDate() {
        return coverageStartDate;
    }

    public LocalDate getCoverageEndDate() {
        return coverageEndDate;
    }

    public boolean isCoverageComplete() {
        return coverageComplete;
    }

    public String getDiscoveryMethod() {
        return discoveryMethod;
    }

    public boolean isSynthetic() {
        return synthetic;
    }

    public int getIssueCount() {
        return issueCount;
    }

    public String getManifestSha256() {
        return manifestSha256;
    }

    public String getIssuesSha256() {
        return issuesSha256;
    }

    public String getProducerPolicyVersion() {
        return producerPolicyVersion;
    }

    public String getManifestJson() {
        return manifestJson;
    }

    public Instant getImportedAt() {
        return importedAt;
    }

    public Instant getActivatedAt() {
        return activatedAt;
    }

    public Instant getSupersededAt() {
        return supersededAt;
    }
}

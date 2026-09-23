package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;

/** 전체 백테스트 결과와 실행 당시 데이터·정책 버전을 보존한다. */
@Entity
@Table(name = "result")
public class Result {

    /** 이미 고정된 Result 가 쓰는 최초 정책. 재현성을 위해 계속 지원한다. */
    public static final String LEGACY_MATCHING_POLICY_VERSION = "DATE_OVERLAP_V1";

    /** 새 Result 가 고정할 정책. 상위 3건을 score 가 아니라 사건 규모로 고른다. */
    public static final String DEFAULT_MATCHING_POLICY_VERSION = "SIZE_RANKED_V1";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "actual_start_date", nullable = false)
    private LocalDate actualStartDate;

    @Column(name = "actual_end_date", nullable = false)
    private LocalDate actualEndDate;

    /** 최종 평가금액, 원 단위. */
    @Column(name = "final_value", nullable = false)
    private Long finalValue;

    @Column(name = "return_rate", nullable = false, precision = 15, scale = 8)
    private BigDecimal returnRate;

    /** 최대 낙폭. 0 또는 음수다. */
    @Column(name = "max_drawdown", nullable = false, precision = 15, scale = 8)
    private BigDecimal maxDrawdown;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "portfolio_id", nullable = false, unique = true)
    private Long portfolioId;

    /** 전체 비교 계산을 포함한 부모 실행 시간. 비교 자식 Result는 null이다. */
    @Column(name = "calculation_ms")
    private Integer calculationMs;

    @Column(name = "financial_data_version", length = 100)
    private String financialDataVersion;

    @Column(name = "calculation_policy_version", length = 100)
    private String calculationPolicyVersion;

    /** Written explicitly at execution, never backfilled for historical results. */
    @Column(name = "calculation_policy_id", length = 100, updatable = false)
    private String calculationPolicyId;

    public String getCalculationPolicyId() {
        return calculationPolicyId;
    }

    public void recordCalculationPolicy(String policyId) {
        if (id != null || calculationPolicyId != null) {
            throw new IllegalStateException("계산 정책은 새 실행을 저장하기 전에 한 번만 기록합니다.");
        }
        if (policyId == null || policyId.isBlank() || policyId.length() > 100) {
            throw new IllegalArgumentException("계산 정책 식별자가 필요합니다.");
        }
        calculationPolicyId = policyId;
    }

    /** 활성 이슈 버전이 없으면 null이며, 최초 이슈 조회 시 한 번만 고정한다. */
    @Column(name = "issue_data_version", length = 160) // V7: issue_dataset_version.dataset_version(160)과 통일
    private String issueDataVersion;

    /** 이 Result의 이슈 선별 규칙. 생성 후 바꾸지 않는다. */
    @Column(name = "matching_policy_version", nullable = false, length = 100)
    private String matchingPolicyVersion = DEFAULT_MATCHING_POLICY_VERSION;

    /** 리밸런싱 실행 횟수 (계산 정책 v1.3). v1.3 이전 결과는 null, 없음 정책은 0. */
    @Column(name = "rebalance_count")
    private Integer rebalanceCount;

    /** 누적 매매금액, 원 단위 (계산 정책 v1.3). v1.3 이전 결과는 null, 없음 정책은 0. */
    @Column(name = "rebalance_turnover")
    private Long rebalanceTurnover;

    protected Result() {
    }

    public Result(Long portfolioId, LocalDate actualStartDate, LocalDate actualEndDate,
                  Long finalValue, BigDecimal returnRate, BigDecimal maxDrawdown,
                  Integer calculationMs, String financialDataVersion,
                  String calculationPolicyVersion, String issueDataVersion) {
        this(portfolioId, actualStartDate, actualEndDate, finalValue, returnRate, maxDrawdown,
                calculationMs, financialDataVersion, calculationPolicyVersion, issueDataVersion, null, null);
    }

    public Result(Long portfolioId, LocalDate actualStartDate, LocalDate actualEndDate,
                  Long finalValue, BigDecimal returnRate, BigDecimal maxDrawdown,
                  Integer calculationMs, String financialDataVersion,
                  String calculationPolicyVersion, String issueDataVersion,
                  Integer rebalanceCount, Long rebalanceTurnover) {
        if ((rebalanceCount == null) != (rebalanceTurnover == null)) {
            throw new IllegalArgumentException("리밸런싱 횟수와 누적 매매금액은 함께 있거나 함께 없어야 합니다.");
        }
        this.rebalanceCount = rebalanceCount;
        this.rebalanceTurnover = rebalanceTurnover;
        this.portfolioId = portfolioId;
        this.actualStartDate = actualStartDate;
        this.actualEndDate = actualEndDate;
        this.finalValue = finalValue;
        this.returnRate = returnRate;
        this.maxDrawdown = maxDrawdown;
        this.calculationMs = calculationMs;
        this.financialDataVersion = Objects.requireNonNull(financialDataVersion,
                "금융 데이터 버전은 필수입니다.");
        this.calculationPolicyVersion = Objects.requireNonNull(calculationPolicyVersion,
                "계산 정책 버전은 필수입니다.");
        this.issueDataVersion = issueDataVersion;
    }

    /**
     * 생성 시 활성 이슈 버전이 없던 Result에 최초 조회 시점의 버전을 고정한다.
     * 이미 고정된 값을 다른 버전으로 덮어쓸 수 없다.
     */
    public void pinIssueDataVersion(String issueDataVersion) {
        String versionToPin = Objects.requireNonNull(issueDataVersion,
                "고정할 경제 이슈 데이터 버전은 필수입니다.");
        if (this.issueDataVersion == null) {
            this.issueDataVersion = versionToPin;
            return;
        }
        if (!this.issueDataVersion.equals(versionToPin)) {
            throw new IllegalStateException("경제 이슈 데이터 버전은 한 번 고정한 뒤 변경할 수 없습니다.");
        }
    }

    @PrePersist
    void initializeCreatedAt() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public Long getId() {
        return id;
    }

    public LocalDate getActualStartDate() {
        return actualStartDate;
    }

    public LocalDate getActualEndDate() {
        return actualEndDate;
    }

    public Long getFinalValue() {
        return finalValue;
    }

    public BigDecimal getReturnRate() {
        return returnRate;
    }

    public BigDecimal getMaxDrawdown() {
        return maxDrawdown;
    }

    public Integer getRebalanceCount() {
        return rebalanceCount;
    }

    public Long getRebalanceTurnover() {
        return rebalanceTurnover;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Long getPortfolioId() {
        return portfolioId;
    }

    public Integer getCalculationMs() {
        return calculationMs;
    }

    public String getFinancialDataVersion() {
        return financialDataVersion;
    }

    public String getCalculationPolicyVersion() {
        return calculationPolicyVersion;
    }

    public String getIssueDataVersion() {
        return issueDataVersion;
    }

    public String getMatchingPolicyVersion() {
        return matchingPolicyVersion;
    }
}

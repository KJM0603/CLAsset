package com.classet.rehearsal.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;

/**
 * 리허설 실행 당시 요청 기간과 최초 투자금 배분, 운용 조건(리밸런싱 정책)을 보존한다.
 * 보관함 저장과 제외는 같은 행의 saved 상태만 변경하며 실행 결과는 유지한다.
 */
@Entity
@Table(name = "portfolio")
public class Portfolio {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "title")
    private String title;

    /** 초기 투자금, 원 단위. */
    @Column(name = "total_amount", nullable = false)
    private Long totalAmount;

    /** 채권 초기 투자금, 원 단위. */
    @Column(name = "bond", nullable = false)
    private Long bond;

    /** 금 초기 투자금, 원 단위. */
    @Column(name = "gold", nullable = false)
    private Long gold;

    /** 현금 초기 투자금, 원 단위. */
    @Column(name = "cash", nullable = false)
    private Long cash;

    @Column(name = "requested_start_date", nullable = false)
    private LocalDate requestedStartDate;

    @Column(name = "requested_end_date", nullable = false)
    private LocalDate requestedEndDate;

    /**
     * 정기 리밸런싱 정책 (계산 정책 v1.3). 비교 자식도 자기 정책을 갖는다 — 격자 3종은 부모와 같고
     * REBALANCING_TOGGLE은 반대다. 비교 그래프 재계산이 이 값으로 spec을 복원한다.
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "rebalancing", nullable = false, length = 20)
    private RebalancingPolicy rebalancing = RebalancingPolicy.NONE;

    @Column(name = "is_saved", nullable = false)
    private boolean saved;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    /** 인증 사용자의 식별자. User Entity와 독립적으로 접근 검증에 사용한다. */
    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "saved_at")
    private Instant savedAt;

    /** 시스템 비교 Portfolio가 참조하는 원본 Portfolio ID. 일반 실행은 null이다. */
    @Column(name = "parent_portfolio_id")
    private Long parentPortfolioId;

    @Enumerated(EnumType.STRING)
    @Column(name = "comparison_type", length = 30)
    private ComparisonType comparisonType;

    protected Portfolio() {
    }

    /** 일반 리허설 실행 Portfolio를 생성한다 (매수 후 보유). */
    public Portfolio(Long userId, Long totalAmount, Long bond, Long gold, Long cash,
                     LocalDate requestedStartDate, LocalDate requestedEndDate) {
        this(userId, totalAmount, bond, gold, cash, requestedStartDate, requestedEndDate,
                RebalancingPolicy.NONE, null, null);
    }

    /** 일반 리허설 실행 Portfolio를 리밸런싱 정책과 함께 생성한다. */
    public Portfolio(Long userId, Long totalAmount, Long bond, Long gold, Long cash,
                     LocalDate requestedStartDate, LocalDate requestedEndDate, RebalancingPolicy rebalancing) {
        this(userId, totalAmount, bond, gold, cash, requestedStartDate, requestedEndDate, rebalancing, null, null);
    }

    private Portfolio(Long userId, Long totalAmount, Long bond, Long gold, Long cash,
                      LocalDate requestedStartDate, LocalDate requestedEndDate, RebalancingPolicy rebalancing,
                      Long parentPortfolioId, ComparisonType comparisonType) {
        this.userId = userId;
        this.totalAmount = totalAmount;
        this.bond = bond;
        this.gold = gold;
        this.cash = cash;
        this.requestedStartDate = requestedStartDate;
        this.requestedEndDate = requestedEndDate;
        this.rebalancing = rebalancing == null ? RebalancingPolicy.NONE : rebalancing;
        this.parentPortfolioId = parentPortfolioId;
        this.comparisonType = comparisonType;
        this.saved = false;
    }

    /** 시스템 계산 결과용 비교 자식 Portfolio를 생성한다 (매수 후 보유). */
    public static Portfolio comparison(Long userId, Long totalAmount, Long bond, Long gold, Long cash,
                                       LocalDate requestedStartDate, LocalDate requestedEndDate,
                                       Long parentPortfolioId, ComparisonType comparisonType) {
        return comparison(userId, totalAmount, bond, gold, cash, requestedStartDate, requestedEndDate,
                RebalancingPolicy.NONE, parentPortfolioId, comparisonType);
    }

    /** 시스템 계산 결과용 비교 자식 Portfolio를 리밸런싱 정책과 함께 생성한다. */
    public static Portfolio comparison(Long userId, Long totalAmount, Long bond, Long gold, Long cash,
                                       LocalDate requestedStartDate, LocalDate requestedEndDate,
                                       RebalancingPolicy rebalancing,
                                       Long parentPortfolioId, ComparisonType comparisonType) {
        Objects.requireNonNull(parentPortfolioId, "비교 Portfolio의 부모 ID는 필수입니다.");
        Objects.requireNonNull(comparisonType, "비교 유형은 필수입니다.");
        if (!comparisonType.isSystemGenerated()) {
            throw new IllegalArgumentException("SAVED는 비교 자식 Portfolio 유형으로 사용할 수 없습니다.");
        }
        return new Portfolio(userId, totalAmount, bond, gold, cash,
                requestedStartDate, requestedEndDate, rebalancing, parentPortfolioId, comparisonType);
    }

    /** 같은 Portfolio를 보관함에 노출하고 전략명과 저장 시각을 기록한다. */
    public void saveToArchive(String title, Instant savedAt) {
        if (parentPortfolioId != null) {
            throw new IllegalStateException("비교 Portfolio는 보관함에 저장할 수 없습니다.");
        }
        this.title = Objects.requireNonNull(title, "전략명은 필수입니다.");
        this.savedAt = Objects.requireNonNull(savedAt, "저장 시각은 필수입니다.");
        this.saved = true;
    }

    /** 실행 설정과 결과를 유지한 채 보관함 노출만 해제한다. */
    public void removeFromArchive() {
        this.saved = false;
    }

    @PrePersist
    void initializeCreatedAt() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    @PreUpdate
    void updateTimestamp() {
        updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public Long getTotalAmount() {
        return totalAmount;
    }

    public Long getBond() {
        return bond;
    }

    public Long getGold() {
        return gold;
    }

    public Long getCash() {
        return cash;
    }

    public LocalDate getRequestedStartDate() {
        return requestedStartDate;
    }

    public LocalDate getRequestedEndDate() {
        return requestedEndDate;
    }

    public RebalancingPolicy getRebalancing() {
        return rebalancing;
    }

    public boolean isSaved() {
        return saved;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Long getUserId() {
        return userId;
    }

    public Instant getSavedAt() {
        return savedAt;
    }

    public Long getParentPortfolioId() {
        return parentPortfolioId;
    }

    public ComparisonType getComparisonType() {
        return comparisonType;
    }
}

package com.classet.issue.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 버전별 경제 이슈 ({@code economic_issue}).
 *
 * <p>구간 매칭에 쓰는 사건 기간·score·게시 상태는 컬럼이고, 화면 표시·근거(출처·사실·영향 경로 등)는
 * {@code payload} JSONB에 그대로 둔다. payload의 자산군은 반입 시 {@code EQUITY→STOCK}으로 변환된 API 표기다.
 * 반입 후 수정하지 않는다(버전 불변).
 */
@Entity
@Table(name = "economic_issue")
public class EconomicIssue {

    @EmbeddedId
    private EconomicIssueId id;

    @Column(name = "title", nullable = false, length = 500)
    private String title;

    @Column(name = "event_type", nullable = false, length = 40)
    private String eventType;

    @Column(name = "event_start_date", nullable = false)
    private LocalDate eventStartDate;

    @Column(name = "event_end_date", nullable = false)
    private LocalDate eventEndDate;

    @Column(name = "event_scope", nullable = false, length = 20)
    private String eventScope;

    /** 전달값 그대로 보존(자릿수 제한 없는 NUMERIC). 정렬 동률 판정이 반올림으로 바뀌지 않도록 한다 */
    @Column(name = "score", nullable = false)
    private BigDecimal score;

    @Column(name = "publication_status", nullable = false, length = 20)
    private String publicationStatus;

    @Column(name = "extractor_version", nullable = false, length = 100)
    private String extractorVersion;

    @Column(name = "semantic_review_passed", nullable = false)
    private boolean semanticReviewPassed;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "payload", nullable = false)
    private String payload;

    protected EconomicIssue() {
    }

    public EconomicIssue(EconomicIssueId id, String title, String eventType, LocalDate eventStartDate,
                         LocalDate eventEndDate, String eventScope, BigDecimal score, String publicationStatus,
                         String extractorVersion, boolean semanticReviewPassed, String payload) {
        this.id = id;
        this.title = title;
        this.eventType = eventType;
        this.eventStartDate = eventStartDate;
        this.eventEndDate = eventEndDate;
        this.eventScope = eventScope;
        this.score = score;
        this.publicationStatus = publicationStatus;
        this.extractorVersion = extractorVersion;
        this.semanticReviewPassed = semanticReviewPassed;
        this.payload = payload;
    }

    public EconomicIssueId getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public String getEventType() {
        return eventType;
    }

    public LocalDate getEventStartDate() {
        return eventStartDate;
    }

    public LocalDate getEventEndDate() {
        return eventEndDate;
    }

    public String getEventScope() {
        return eventScope;
    }

    public BigDecimal getScore() {
        return score;
    }

    public String getPublicationStatus() {
        return publicationStatus;
    }

    public String getExtractorVersion() {
        return extractorVersion;
    }

    public boolean isSemanticReviewPassed() {
        return semanticReviewPassed;
    }

    /** 반입 시 변환·보존한 JSON 전문(문자열). 화면 projection은 조회 서비스가 한다 */
    public String getPayload() {
        return payload;
    }
}

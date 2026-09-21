package com.classet.issue.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.Persistable;

/**
 * 버전별 경제 이슈 ({@code economic_issue}, API v8 9.5 목표 ERD).
 *
 * <p>구간 매칭에 쓰는 사건 기간·score·게시 상태는 컬럼이고, 전달 파일의 배열 필드는 각각 JSONB 컬럼에
 * 전달 형태 그대로 보존한다(문자열로 매핑). 출처 {@code sources}는 별도 테이블 없이 같은 행의 배열이며
 * 반입 검증·감사용으로 보존한다. API v11은 사실별로 연결된 출처의 안전한 공개 projection만 반환한다.
 * 자산군은 반입 시 {@code EQUITY→STOCK}으로
 * 변환된 API 표기다. 반입 후 수정하지 않는다(버전 불변).
 *
 * <p>{@link Persistable}: 애플리케이션이 부여하는 복합 PK라 이를 구현하지 않으면 {@code saveAll}이 행마다
 * SELECT(merge)를 먼저 날린다. {@code result} 상세 엔티티들과 같은 방식이다.
 */
@Entity
@Table(name = "economic_issue")
public class EconomicIssue implements Persistable<EconomicIssueId> {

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

    /**
     * 사건 규모. 구간 화면의 상위 3건을 고르는 정렬 키다.
     *
     * <p>{@code score}는 추출 신뢰도이지 사건의 크기가 아니며, 2020년 발행 26건에서
     * 서로 다른 값이 다섯 개뿐이라 동률이 지배적이었다. 이 셋을 갖지 않는 기존
     * 데이터셋이 있으므로 null 을 허용하고, 그때는 옛 정렬로 되돌아간다.
     */
    @Column(name = "publisher_count")
    private Integer publisherCount;

    @Column(name = "article_count")
    private Integer articleCount;

    @Column(name = "burst_evidence", length = 30)
    private String burstEvidence;

    @Column(name = "publication_status", nullable = false, length = 20)
    private String publicationStatus;

    @Column(name = "extractor_version", nullable = false, length = 100)
    private String extractorVersion;

    @Column(name = "semantic_review_passed", nullable = false)
    private boolean semanticReviewPassed;

    /** verification.method. 전달 계약의 verification 4필드(publicationStatus·extractorVersion·semanticReviewPassed·method) 보존 */
    @Column(name = "verification_method", nullable = false, length = 40)
    private String verificationMethod;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "confirmed_facts", nullable = false)
    private String confirmedFacts;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "sources", nullable = false)
    private String sources;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "macro_variables", nullable = false)
    private String macroVariables;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "affected_industries", nullable = false)
    private String affectedIndustries;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "related_assets", nullable = false)
    private String relatedAssets;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "possible_impact_paths", nullable = false)
    private String possibleImpactPaths;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "uncertainties", nullable = false)
    private String uncertainties;

    @Transient
    private boolean isNew = true;

    protected EconomicIssue() {
    }

    /** 배열 필드 7개는 JSON 텍스트다. {@code confirmedFacts}·{@code sources}는 전달 원문, 자산군 배열은 API 표기로 변환된 값 */
    public EconomicIssue(EconomicIssueId id, String title, String eventType, LocalDate eventStartDate,
                         LocalDate eventEndDate, String eventScope, BigDecimal score, String publicationStatus,
                         String extractorVersion, boolean semanticReviewPassed, String verificationMethod,
                         String confirmedFacts, String sources, String macroVariables, String affectedIndustries,
                         String relatedAssets, String possibleImpactPaths, String uncertainties) {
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
        this.verificationMethod = verificationMethod;
        this.confirmedFacts = confirmedFacts;
        this.sources = sources;
        this.macroVariables = macroVariables;
        this.affectedIndustries = affectedIndustries;
        this.relatedAssets = relatedAssets;
        this.possibleImpactPaths = possibleImpactPaths;
        this.uncertainties = uncertainties;
    }

    /** Ranking 을 함께 받는 생성자. 이 값이 없는 전달 파일은 위 생성자를 쓴다. */
    public EconomicIssue(EconomicIssueId id, String title, String eventType, LocalDate eventStartDate,
                         LocalDate eventEndDate, String eventScope, BigDecimal score, String publicationStatus,
                         String extractorVersion, boolean semanticReviewPassed, String verificationMethod,
                         String confirmedFacts, String sources, String macroVariables, String affectedIndustries,
                         String relatedAssets, String possibleImpactPaths, String uncertainties,
                         Integer publisherCount, Integer articleCount, String burstEvidence) {
        this(id, title, eventType, eventStartDate, eventEndDate, eventScope, score, publicationStatus,
             extractorVersion, semanticReviewPassed, verificationMethod, confirmedFacts, sources,
             macroVariables, affectedIndustries, relatedAssets, possibleImpactPaths, uncertainties);
        this.publisherCount = publisherCount;
        this.articleCount = articleCount;
        this.burstEvidence = burstEvidence;
    }

    public Integer getPublisherCount() {
        return publisherCount;
    }

    public Integer getArticleCount() {
        return articleCount;
    }

    public String getBurstEvidence() {
        return burstEvidence;
    }

    @Override
    public EconomicIssueId getId() {
        return id;
    }

    @Override
    public boolean isNew() {
        return isNew;
    }

    @PostPersist
    @PostLoad
    void markNotNew() {
        this.isNew = false;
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

    public String getVerificationMethod() {
        return verificationMethod;
    }

    /** {@code [{text, sourceIds[]}]} JSON. API는 text와 v11 사실별 출처 projection만 반환한다 */
    public String getConfirmedFacts() {
        return confirmedFacts;
    }

    /** {@code [{sourceId, publisher, title, url, publishedAt, sourceType}]} JSON. v11은 사실에 연결된 항목만 공개 projection한다 */
    public String getSources() {
        return sources;
    }

    public String getMacroVariables() {
        return macroVariables;
    }

    public String getAffectedIndustries() {
        return affectedIndustries;
    }

    /** API 표기(STOCK/BOND/GOLD/CASH) 배열 JSON */
    public String getRelatedAssets() {
        return relatedAssets;
    }

    /** {@code [{text, relatedAssets[]}]} JSON. 자산군은 API 표기 */
    public String getPossibleImpactPaths() {
        return possibleImpactPaths;
    }

    public String getUncertainties() {
        return uncertainties;
    }
}

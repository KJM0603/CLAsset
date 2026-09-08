package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

import java.time.Instant;
import java.time.LocalDate;

/**
 * 현재 적재된 가격 데이터셋의 버전 (V2 data_version). 항상 1행만 존재한다 (id = 1).
 * 결과 화면의 데이터 출처·버전 표시와 "같은 입력 = 같은 결과" 판정에 쓴다.
 */
@Entity
@Immutable
@Table(name = "data_version")
public class DataVersion {

    @Id
    @Column(name = "id")
    private Short id;

    /** 백필 산출물 version.json의 financialDataVersion. 예: krx-2026-09-07.v1 */
    @Column(name = "financial_data_version", nullable = false, length = 50)
    private String financialDataVersion;

    @Column(name = "universe_version", nullable = false, length = 50)
    private String universeVersion;

    @Column(name = "collect_start", nullable = false)
    private LocalDate collectStart;

    @Column(name = "support_end", nullable = false)
    private LocalDate supportEnd;

    @Column(name = "series_count", nullable = false)
    private Integer seriesCount;

    @Column(name = "price_rows", nullable = false)
    private Long priceRows;

    @Column(name = "loaded_at", nullable = false)
    private Instant loadedAt;

    protected DataVersion() {
    }

    public Short getId() {
        return id;
    }

    public String getFinancialDataVersion() {
        return financialDataVersion;
    }

    public String getUniverseVersion() {
        return universeVersion;
    }

    public LocalDate getCollectStart() {
        return collectStart;
    }

    public LocalDate getSupportEnd() {
        return supportEnd;
    }

    public Integer getSeriesCount() {
        return seriesCount;
    }

    public Long getPriceRows() {
        return priceRows;
    }

    public Instant getLoadedAt() {
        return loadedAt;
    }
}

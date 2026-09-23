package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import org.springframework.data.domain.Persistable;

import java.math.BigDecimal;

/**
 * 구간별 종목 성과 분해 (V17 result_interval_holding). 엔진 {@code HoldingContribution}에 대응한다.
 * {@link ResultIntervalAsset}의 STOCK 행을 종목별로 나눈 것이라 startRatio·contribution의 합이 그 행과 같다.
 */
@Entity
@Table(name = "result_interval_holding")
public class ResultIntervalHolding implements Persistable<ResultIntervalHoldingId> {

    @EmbeddedId
    private ResultIntervalHoldingId id;

    /** 구간 시작 시점 포트폴리오 전체 대비 비중 */
    @Column(name = "start_ratio", nullable = false, precision = 15, scale = 8)
    private BigDecimal startRatio;

    /** 종목 구간 가격 수익률 */
    @Column(name = "return_rate", nullable = false, precision = 15, scale = 8)
    private BigDecimal returnRate;

    @Column(name = "contribution", nullable = false, precision = 15, scale = 8)
    private BigDecimal contribution;

    @Transient
    private boolean isNew = true;

    protected ResultIntervalHolding() {
    }

    public ResultIntervalHolding(Long intervalId, Long stockAssetId,
               BigDecimal startRatio, BigDecimal returnRate, BigDecimal contribution) {
        this.id = new ResultIntervalHoldingId(intervalId, stockAssetId);
        this.startRatio = startRatio;
        this.returnRate = returnRate;
        this.contribution = contribution;
    }

    @Override
    public ResultIntervalHoldingId getId() {
        return id;
    }

    public Long getIntervalId() {
        return id.getIntervalId();
    }

    public Long getStockAssetId() {
        return id.getStockAssetId();
    }

    public BigDecimal getStartRatio() {
        return startRatio;
    }

    public BigDecimal getReturnRate() {
        return returnRate;
    }

    public BigDecimal getContribution() {
        return contribution;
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
}

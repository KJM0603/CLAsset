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
 * 전체 기간 종목별 성과 분해 (V17 result_holding). 엔진 {@code BacktestResult.holdings}에 대응한다.
 * 결과당 담은 ETF·단일종목 수만큼 행이 있고, 사용자 실행 결과에만 저장한다.
 *
 * <p>startRatio는 포트폴리오 전체 대비 비중이다. 종목 안에는 매매가 없어 returnRate는 가격 수익률이며 늘 있다.
 */
@Entity
@Table(name = "result_holding")
public class ResultHolding implements Persistable<ResultHoldingId> {

    @EmbeddedId
    private ResultHoldingId id;

    /** 첫 거래일 포트폴리오 전체 대비 비중 */
    @Column(name = "start_ratio", nullable = false, precision = 15, scale = 8)
    private BigDecimal startRatio;

    /** 종목 전체 기간 가격 수익률 */
    @Column(name = "return_rate", nullable = false, precision = 15, scale = 8)
    private BigDecimal returnRate;

    @Column(name = "contribution", nullable = false, precision = 15, scale = 8)
    private BigDecimal contribution;

    @Transient
    private boolean isNew = true;

    protected ResultHolding() {
    }

    public ResultHolding(Long resultId, Long stockAssetId,
               BigDecimal startRatio, BigDecimal returnRate, BigDecimal contribution) {
        this.id = new ResultHoldingId(resultId, stockAssetId);
        this.startRatio = startRatio;
        this.returnRate = returnRate;
        this.contribution = contribution;
    }

    @Override
    public ResultHoldingId getId() {
        return id;
    }

    public Long getResultId() {
        return id.getResultId();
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

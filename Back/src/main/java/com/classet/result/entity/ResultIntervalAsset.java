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
 * 구간별 자산군 성과 분해 (V3 result_interval_asset). 엔진 {@code AssetContribution}에 대응한다.
 * 구간당 4행(자산군 4종). contribution = startRatio × returnRate.
 *
 * <p>미투자 자산군은 returnRate가 <b>null</b>(0%가 아니라 정의 불가)이고 startRatio·contribution은 0이다.
 * DB CHECK(ck_result_interval_asset_uninvested)가 이 규칙을 강제한다.
 */
@Entity
@Table(name = "result_interval_asset")
public class ResultIntervalAsset implements Persistable<ResultIntervalAssetId> {

    @EmbeddedId
    private ResultIntervalAssetId id;

    /** 구간 시작 시점 자산군 비중 */
    @Column(name = "start_ratio", nullable = false, precision = 15, scale = 8)
    private BigDecimal startRatio;

    /** 자산군 구간 수익률. 미투자 자산군은 null */
    @Column(name = "return_rate", precision = 15, scale = 8)
    private BigDecimal returnRate;

    @Column(name = "contribution", nullable = false, precision = 15, scale = 8)
    private BigDecimal contribution;

    @Transient
    private boolean isNew = true;

    protected ResultIntervalAsset() {
    }

    public ResultIntervalAsset(Long intervalId, AssetType assetType,
                               BigDecimal startRatio, BigDecimal returnRate, BigDecimal contribution) {
        this.id = new ResultIntervalAssetId(intervalId, assetType);
        this.startRatio = startRatio;
        this.returnRate = returnRate;
        this.contribution = contribution;
    }

    @Override
    public ResultIntervalAssetId getId() {
        return id;
    }

    public AssetType getAssetType() {
        return id.getAssetType();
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

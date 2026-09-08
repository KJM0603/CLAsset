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
 * 기간 끝 자산군별 결과 (V3 result_asset_ratio). 엔진 {@code AssetOutcome}에 대응한다. 결과당 4행.
 *
 * <p>값은 엔진(core.Rounding)이 확정한 것을 그대로 넣는다 — 4행의 ratio 합은 정확히 1,
 * finalValue 합은 정확히 result.final_value다. 어댑터에서 다시 반올림하지 않는다.
 * 미투자 자산군은 returnRate null, ratio·finalValue 0 (DB CHECK로 강제).
 */
@Entity
@Table(name = "result_asset_ratio")
public class ResultAssetRatio implements Persistable<ResultAssetRatioId> {

    @EmbeddedId
    private ResultAssetRatioId id;

    /** 종료 시점 자산군 비중. 소수 8자리 */
    @Column(name = "ratio", nullable = false, precision = 15, scale = 8)
    private BigDecimal ratio;

    /** 자산군 누적 수익률. 미투자 자산군은 null */
    @Column(name = "return_rate", precision = 15, scale = 8)
    private BigDecimal returnRate;

    /** 자산군 최종 평가금액, 원 단위 */
    @Column(name = "final_value", nullable = false)
    private Long finalValue;

    @Transient
    private boolean isNew = true;

    protected ResultAssetRatio() {
    }

    public ResultAssetRatio(Long resultId, AssetType assetType,
                            BigDecimal ratio, BigDecimal returnRate, Long finalValue) {
        this.id = new ResultAssetRatioId(resultId, assetType);
        this.ratio = ratio;
        this.returnRate = returnRate;
        this.finalValue = finalValue;
    }

    @Override
    public ResultAssetRatioId getId() {
        return id;
    }

    public AssetType getAssetType() {
        return id.getAssetType();
    }

    public BigDecimal getRatio() {
        return ratio;
    }

    public BigDecimal getReturnRate() {
        return returnRate;
    }

    public Long getFinalValue() {
        return finalValue;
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

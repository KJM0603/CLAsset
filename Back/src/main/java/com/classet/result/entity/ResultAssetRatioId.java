package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

import java.io.Serializable;
import java.util.Objects;

/** result_asset_ratio 복합 키 (result_id, asset_type) */
@Embeddable
public class ResultAssetRatioId implements Serializable {

    @Column(name = "result_id", nullable = false)
    private Long resultId;

    @Enumerated(EnumType.STRING)
    @Column(name = "asset_type", nullable = false, length = 20)
    private AssetType assetType;

    protected ResultAssetRatioId() {
    }

    public ResultAssetRatioId(Long resultId, AssetType assetType) {
        this.resultId = resultId;
        this.assetType = assetType;
    }

    public Long getResultId() {
        return resultId;
    }

    public AssetType getAssetType() {
        return assetType;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ResultAssetRatioId that)) {
            return false;
        }
        return Objects.equals(resultId, that.resultId) && assetType == that.assetType;
    }

    @Override
    public int hashCode() {
        return Objects.hash(resultId, assetType);
    }
}

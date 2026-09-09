package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

import java.io.Serializable;
import java.util.Objects;

/** result_interval_asset 복합 키 (interval_id, asset_type) */
@Embeddable
public class ResultIntervalAssetId implements Serializable {

    @Column(name = "interval_id", nullable = false)
    private Long intervalId;

    @Enumerated(EnumType.STRING)
    @Column(name = "asset_type", nullable = false, length = 20)
    private AssetType assetType;

    protected ResultIntervalAssetId() {
    }

    public ResultIntervalAssetId(Long intervalId, AssetType assetType) {
        this.intervalId = intervalId;
        this.assetType = assetType;
    }

    public Long getIntervalId() {
        return intervalId;
    }

    public AssetType getAssetType() {
        return assetType;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ResultIntervalAssetId that)) {
            return false;
        }
        return Objects.equals(intervalId, that.intervalId) && assetType == that.assetType;
    }

    @Override
    public int hashCode() {
        return Objects.hash(intervalId, assetType);
    }
}

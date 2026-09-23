package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.util.Objects;

/** result_interval_holding 복합 키 (interval_id, stock_asset_id) */
@Embeddable
public class ResultIntervalHoldingId implements Serializable {

    @Column(name = "interval_id", nullable = false)
    private Long intervalId;

    @Column(name = "stock_asset_id", nullable = false)
    private Long stockAssetId;

    protected ResultIntervalHoldingId() {
    }

    public ResultIntervalHoldingId(Long intervalId, Long stockAssetId) {
        this.intervalId = intervalId;
        this.stockAssetId = stockAssetId;
    }

    public Long getIntervalId() {
        return intervalId;
    }

    public Long getStockAssetId() {
        return stockAssetId;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ResultIntervalHoldingId that)) {
            return false;
        }
        return Objects.equals(intervalId, that.intervalId) && Objects.equals(stockAssetId, that.stockAssetId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(intervalId, stockAssetId);
    }
}

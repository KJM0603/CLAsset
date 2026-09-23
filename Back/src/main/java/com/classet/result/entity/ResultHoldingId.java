package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.util.Objects;

/** result_holding 복합 키 (result_id, stock_asset_id) */
@Embeddable
public class ResultHoldingId implements Serializable {

    @Column(name = "result_id", nullable = false)
    private Long resultId;

    @Column(name = "stock_asset_id", nullable = false)
    private Long stockAssetId;

    protected ResultHoldingId() {
    }

    public ResultHoldingId(Long resultId, Long stockAssetId) {
        this.resultId = resultId;
        this.stockAssetId = stockAssetId;
    }

    public Long getResultId() {
        return resultId;
    }

    public Long getStockAssetId() {
        return stockAssetId;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ResultHoldingId that)) {
            return false;
        }
        return Objects.equals(resultId, that.resultId) && Objects.equals(stockAssetId, that.stockAssetId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(resultId, stockAssetId);
    }
}

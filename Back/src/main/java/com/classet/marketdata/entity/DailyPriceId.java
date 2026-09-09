package com.classet.marketdata.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.Objects;

/** daily_price 복합 키 (asset_id, trade_date). 이 순서가 곧 "한 자산의 기간 스캔" 순서다 */
@Embeddable
public class DailyPriceId implements Serializable {

    @Column(name = "asset_id", nullable = false, length = 20)
    private String assetId;

    @Column(name = "trade_date", nullable = false)
    private LocalDate tradeDate;

    protected DailyPriceId() {
    }

    public DailyPriceId(String assetId, LocalDate tradeDate) {
        this.assetId = assetId;
        this.tradeDate = tradeDate;
    }

    public String getAssetId() {
        return assetId;
    }

    public LocalDate getTradeDate() {
        return tradeDate;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof DailyPriceId that)) {
            return false;
        }
        return Objects.equals(assetId, that.assetId) && Objects.equals(tradeDate, that.tradeDate);
    }

    @Override
    public int hashCode() {
        return Objects.hash(assetId, tradeDate);
    }
}

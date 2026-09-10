package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.Objects;

/** result_daily_value 복합 키 (result_id, valuation_date). result_id 선행이라 그래프 조회가 PK 인덱스를 탄다 */
@Embeddable
public class ResultDailyValueId implements Serializable {

    @Column(name = "result_id", nullable = false)
    private Long resultId;

    @Column(name = "valuation_date", nullable = false)
    private LocalDate valuationDate;

    protected ResultDailyValueId() {
    }

    public ResultDailyValueId(Long resultId, LocalDate valuationDate) {
        this.resultId = resultId;
        this.valuationDate = valuationDate;
    }

    public Long getResultId() {
        return resultId;
    }

    public LocalDate getValuationDate() {
        return valuationDate;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ResultDailyValueId that)) {
            return false;
        }
        return Objects.equals(resultId, that.resultId) && Objects.equals(valuationDate, that.valuationDate);
    }

    @Override
    public int hashCode() {
        return Objects.hash(resultId, valuationDate);
    }
}

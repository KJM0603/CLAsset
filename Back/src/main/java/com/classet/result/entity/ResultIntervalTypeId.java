package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

import java.io.Serializable;
import java.util.Objects;

/** result_interval_type 복합 키 (interval_id, type) */
@Embeddable
public class ResultIntervalTypeId implements Serializable {

    @Column(name = "interval_id", nullable = false)
    private Long intervalId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", nullable = false, length = 30)
    private IntervalType type;

    protected ResultIntervalTypeId() {
    }

    public ResultIntervalTypeId(Long intervalId, IntervalType type) {
        this.intervalId = intervalId;
        this.type = type;
    }

    public Long getIntervalId() {
        return intervalId;
    }

    public IntervalType getType() {
        return type;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ResultIntervalTypeId that)) {
            return false;
        }
        return Objects.equals(intervalId, that.intervalId) && type == that.type;
    }

    @Override
    public int hashCode() {
        return Objects.hash(intervalId, type);
    }
}

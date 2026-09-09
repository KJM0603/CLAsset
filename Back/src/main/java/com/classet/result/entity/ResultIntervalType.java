package com.classet.result.entity;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import org.springframework.data.domain.Persistable;

/**
 * 구간 유형 (V3 result_interval_type). 엔진 {@code IntervalReport.types}의 원소 하나가 한 행이다.
 *
 * <p>키를 직접 부여하는 엔티티라 {@link Persistable}을 구현한다. 이게 없으면 Spring Data의
 * {@code save}가 새 행인지 알 수 없어 행마다 SELECT를 먼저 날린다.
 */
@Entity
@Table(name = "result_interval_type")
public class ResultIntervalType implements Persistable<ResultIntervalTypeId> {

    @EmbeddedId
    private ResultIntervalTypeId id;

    @Transient
    private boolean isNew = true;

    protected ResultIntervalType() {
    }

    public ResultIntervalType(Long intervalId, IntervalType type) {
        this.id = new ResultIntervalTypeId(intervalId, type);
    }

    @Override
    public ResultIntervalTypeId getId() {
        return id;
    }

    public IntervalType getType() {
        return id.getType();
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

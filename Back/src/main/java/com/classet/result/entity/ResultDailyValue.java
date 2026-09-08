package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import org.springframework.data.domain.Persistable;

import java.time.LocalDate;

/**
 * 일별 자산곡선 (V3 result_daily_value). 엔진 {@code BacktestResult.dates[i]} + {@code Rounding.won(dailyValues[i])}.
 * 비교 자식 Result도 같은 테이블에 저장한다.
 *
 * <p><b>실행 1건당 최대 약 2,800행 × Result 4개 = 11,200행.</b> 반드시 배치 인서트로 넣는다
 * ({@code hibernate.jdbc.batch_size} + {@code order_inserts}). {@link Persistable} 구현이 없으면
 * {@code saveAll}이 행마다 SELECT를 먼저 날려 배치가 무의미해진다.
 *
 * <p>첫 행의 totalValue = portfolio.total_amount, 마지막 행 = result.final_value가 보장된다 (계산 정책 §4 규칙 C).
 */
@Entity
@Table(name = "result_daily_value")
public class ResultDailyValue implements Persistable<ResultDailyValueId> {

    @EmbeddedId
    private ResultDailyValueId id;

    /** 포트폴리오 전체 평가금액, 원 단위 */
    @Column(name = "total_value", nullable = false)
    private Long totalValue;

    @Transient
    private boolean isNew = true;

    protected ResultDailyValue() {
    }

    public ResultDailyValue(Long resultId, LocalDate valuationDate, Long totalValue) {
        this.id = new ResultDailyValueId(resultId, valuationDate);
        this.totalValue = totalValue;
    }

    @Override
    public ResultDailyValueId getId() {
        return id;
    }

    public LocalDate getValuationDate() {
        return id.getValuationDate();
    }

    public Long getTotalValue() {
        return totalValue;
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

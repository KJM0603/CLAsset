package com.classet.result.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * 주요 변동 구간 (V3 result_interval). 엔진 {@code IntervalReport}의 start/end/returnRate에 대응한다.
 * MDD·20거래일 하락·상승 후보가 겹치면 합집합으로 병합되며 결과당 최대 3개다 (계산 정책 §5).
 * 유형은 {@link ResultIntervalType}, 자산군 분해는 {@link ResultIntervalAsset}에 따로 둔다.
 */
@Entity
@Table(name = "result_interval")
public class ResultInterval {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Long id;

    @Column(name = "result_id", nullable = false)
    private Long resultId;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    /** 병합된 구간 전체의 수익률. 항상 계산되므로 null이 없다 */
    @Column(name = "return_rate", nullable = false, precision = 15, scale = 8)
    private BigDecimal returnRate;

    protected ResultInterval() {
    }

    public ResultInterval(Long resultId, LocalDate startDate, LocalDate endDate, BigDecimal returnRate) {
        this.resultId = resultId;
        this.startDate = startDate;
        this.endDate = endDate;
        this.returnRate = returnRate;
    }

    public Long getId() {
        return id;
    }

    public Long getResultId() {
        return resultId;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public LocalDate getEndDate() {
        return endDate;
    }

    public BigDecimal getReturnRate() {
        return returnRate;
    }
}

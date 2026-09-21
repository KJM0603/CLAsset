package com.classet.rehearsal.dto;

import com.classet.rehearsal.entity.RebalancingPolicy;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import java.time.LocalDate;
import java.util.List;

/**
 * 일반 리허설 백테스트의 투자 설정을 전달하는 요청이다.
 *
 * <p>필수값과 금액 부호는 Bean Validation으로, 날짜 순서와 투자금 합계는
 * {@link com.classet.rehearsal.service.BacktestRequestValidator}로 검사한다.
 * 실제 종목 지원 여부와 가격 데이터 검증은 후속 Service가 담당한다.
 *
 * @param totalAmount 초기 투자금 총액, 원 단위 양수
 * @param startDate 요청 분석 시작일
 * @param endDate 요청 분석 종료일
 * @param etf ETF별 코드와 투자금 목록, 미선택 시 빈 목록
 * @param stocks 단일종목별 코드와 투자금 목록, 미선택 시 빈 목록
 * @param bondAmount 채권 투자금, 원 단위 0 이상
 * @param goldAmount 금 투자금, 원 단위 0 이상
 * @param cashAmount 현금 배분액, 원 단위 0 이상
 * @param rebalancing 정기 리밸런싱 정책(NONE·QUARTERLY·ANNUAL). 생략하면 NONE. 목록 밖 문자열은 역직렬화 실패로 400
 */
public record BacktestRequest(
        @NotNull @Positive
        @JsonDeserialize(using = StrictLongDeserializer.class)
        Long totalAmount,
        @NotNull @JsonDeserialize(using = StrictDateDeserializer.class)
        LocalDate startDate,
        @NotNull @JsonDeserialize(using = StrictDateDeserializer.class)
        LocalDate endDate,
        @NotNull List<@NotNull @Valid InvestedAssetRequest> etf,
        @NotNull List<@NotNull @Valid InvestedAssetRequest> stocks,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = StrictLongDeserializer.class)
        Long bondAmount,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = StrictLongDeserializer.class)
        Long goldAmount,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = StrictLongDeserializer.class)
        Long cashAmount,
        RebalancingPolicy rebalancing
) {
    public BacktestRequest {
        rebalancing = rebalancing == null ? RebalancingPolicy.NONE : rebalancing;
    }

    /** 리밸런싱 없음 요청. v1.2 이전 호출 지점과 호환된다. */
    public BacktestRequest(Long totalAmount, LocalDate startDate, LocalDate endDate,
                           List<InvestedAssetRequest> etf, List<InvestedAssetRequest> stocks,
                           Long bondAmount, Long goldAmount, Long cashAmount) {
        this(totalAmount, startDate, endDate, etf, stocks, bondAmount, goldAmount, cashAmount, RebalancingPolicy.NONE);
    }
}

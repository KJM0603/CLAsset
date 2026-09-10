package com.classet.result.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * 한 실행의 전체 기간에 대한 일별 포트폴리오 평가금액을 반환한다.
 *
 * <p>호출 Service는 날짜 오름차순·중복 없음, 첫/마지막 날짜와 실제 계산 기간의 일치,
 * 마지막 평가금액과 Result의 finalValue 일치를 보장해야 한다.
 * DTO는 결측일을 0으로 채우거나 날짜를 임의로 추가하지 않는다.
 *
 * @param portfolioId 원본 또는 비교용 Portfolio ID
 * @param resultId 연결된 계산 결과 ID
 * @param currency 기준 통화, 현재 계약은 KRW
 * @param actualStartDate 실제 계산 시작일
 * @param actualEndDate 실제 계산 종료일
 * @param points 계산에 사용한 모든 날짜의 전체 평가금액
 */
public record ResultGraphResponse(
        Long portfolioId,
        Long resultId,
        String currency,
        LocalDate actualStartDate,
        LocalDate actualEndDate,
        List<Point> points
) {
    /**
     * 평가 날짜 한 개의 포트폴리오 전체 가치를 표현한다.
     *
     * @param date 계산에 사용한 평가 날짜
     * @param value 모든 자산을 합한 원 단위 평가금액
     */
    public record Point(LocalDate date, Long value) {
    }
}

package com.classet.archive.dto;

import com.classet.result.dto.AssetRatioResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 로그인 사용자의 보관함 전략 목록이다.
 *
 * <p>조회 Service는 저장된 일반 실행만 선택하고 비교용 자식 실행은 제외해야 한다.
 * 목록은 저장 시각 역순으로 제공하며, 없는 경우 빈 목록을 사용한다.
 *
 * @param portfolios 보관함에 저장된 전략의 요약 목록
 */
public record ArchiveListResponse(List<Portfolio> portfolios) {
    /**
     * 보관함 목록 카드에 필요한 전략 정보다.
     *
     * @param portfolioId 저장 전략의 실행 ID
     * @param title 저장된 전략명
     * @param startDate 요청 분석 시작일
     * @param endDate 요청 분석 종료일
     * @param totalAmount 초기 투자금, 원 단위
     * @param assetRatios 초기 자산군별 소수 비중, 종료 비중과 구분
     * @param returnRate 누적 소수 수익률
     * @param maxDrawdown 최대 낙폭의 소수 비율, 0 또는 음수
     */
    public record Portfolio(
            Long portfolioId,
            String title,
            LocalDate startDate,
            LocalDate endDate,
            Long totalAmount,
            List<AssetRatioResponse> assetRatios,
            BigDecimal returnRate,
            BigDecimal maxDrawdown
    ) {
    }
}

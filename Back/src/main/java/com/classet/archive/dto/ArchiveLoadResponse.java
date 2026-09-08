package com.classet.archive.dto;

import com.classet.rehearsal.dto.PortfolioAssetResponse;
import java.time.LocalDate;
import java.util.List;

/**
 * 저장 전략의 설정 불러오기 응답이며 보관함 상세의 portfolio 부분에도 사용한다.
 *
 * <p>사용자가 수정 후 재실행하면 새 실행을 생성한다. 이 응답에는 계산 결과와 구간을 담지 않는다.
 *
 * @param portfolioId 설정을 가져온 기존 Portfolio ID
 * @param title 저장된 전략명
 * @param totalAmount 초기 투자금, 원 단위
 * @param startDate 요청 분석 시작일
 * @param endDate 요청 분석 종료일
 * @param assets 실행 당시 종목 표시 정보와 자산별 초기 투자금
 */
public record ArchiveLoadResponse(
        Long portfolioId,
        String title,
        Long totalAmount,
        LocalDate startDate,
        LocalDate endDate,
        List<PortfolioAssetResponse> assets
) {
}

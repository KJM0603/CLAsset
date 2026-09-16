package com.classet.learning.chapter2.dto;

import java.util.List;

/**
 * GET /api/learning/chapters/2/situations 의 한 항목. 단계 순서대로 정렬되며, 프론트가 상황 카드를 고정값으로 두지 않고 반응표에서 받는다.
 *
 * @param stage          단계 번호(1부터). 상황은 이 순서로 하나씩 클리어한다
 * @param code           실습 계산 요청에 넣을 상황 코드
 * @param title          상황 제목
 * @param conditions     "확인된 현재 조건" 카드 문장들
 * @param influencePaths "조건 → 가능한 영향 경로" 표의 행들
 */
public record Chapter2SituationResponse(
        int stage,
        String code,
        String title,
        List<String> conditions,
        List<Chapter2PracticeResponse.InfluencePath> influencePaths) {
}

package com.classet.learning.chapter2.dto;

import com.classet.engine.api.AssetClass;
import java.math.BigDecimal;
import java.util.List;

/**
 * Chapter 2 실습 계산 응답. 제시된 상황의 개념 반응표로 내 배분과 비교 유형 넷을 계산해 한 번에 돌려준다.
 * 실제 시장 데이터가 아니라 상황에서 일반적으로 기대되는 방향을 숫자로 옮긴 교육용 값이다. 저장하지 않는다.
 *
 * @param situation    계산에 쓴 상황 (코드·제목·확인된 조건·영향 경로 표). 결과 화면 상단에 그대로 다시 보여준다
 * @param modelVersion 반응표 버전. 어떤 표로 계산했는지 남긴다
 * @param baseValue    정규화 기준 금액. 항상 100 (원)
 * @param plans        MINE → CONSERVATIVE → MODERATE → GROWTH → AGGRESSIVE 순서 고정
 */
public record Chapter2PracticeResponse(
        Situation situation,
        String modelVersion,
        int baseValue,
        List<Plan> plans) {

    @com.fasterxml.jackson.annotation.JsonProperty("calculationPolicy")
    public com.classet.result.dto.CalculationPolicyResponse calculationPolicy() {
        return com.classet.result.dto.CalculationPolicyResponse.fromId(
                com.classet.result.dto.CalculationPolicyResponse.EDUCATIONAL_V1);
    }

    /**
     * @param stage          단계 번호(1부터)
     * @param code           상황 코드
     * @param title          상황 제목
     * @param conditions     "확인된 현재 조건" 카드 문장들
     * @param influencePaths "조건 → 가능한 영향 경로" 표의 행들
     */
    public record Situation(int stage, String code, String title, List<String> conditions, List<InfluencePath> influencePaths) {
    }

    public record InfluencePath(String condition, String path) {
    }

    /**
     * @param comparisonType    MINE · CONSERVATIVE · MODERATE · GROWTH · AGGRESSIVE. 코드는 명세 5.6 Chapter 3 고정 비교 전략과 같다
     * @param name              유형 이름 (내 배분 · 안정추구형 · 위험중립형 · 적극투자형 · 공격투자형)
     * @param allocation        비중(%). 비교 유형 넷은 서버 고정값
     * @param endValue          100원 기준 상황 끝 가치. 소수 2자리
     * @param returnRate        Σ(비중 × 자산군 개념 수익률). 소수 8자리
     * @param maxDrawdown       Σ(비중 × 자산군 개념 낙폭). 0 이하
     * @param assets            STOCK · BOND · GOLD · CASH 순서 고정, 비중 0 이어도 포함
     * @param topContribution   양(+)의 기여 중 최대. 없으면 null
     * @param worstContribution 음(−)의 기여 중 최소. 없으면 null
     */
    public record Plan(
            Chapter2ComparisonType comparisonType,
            String name,
            Chapter2Allocation allocation,
            BigDecimal endValue,
            BigDecimal returnRate,
            BigDecimal maxDrawdown,
            List<AssetPerformance> assets,
            Contribution topContribution,
            Contribution worstContribution) {
    }

    /**
     * @param type                 자산군 (v8 표기)
     * @param ratio                시작 비중(소수). 배분 % / 100
     * @param returnRate           반응표의 개념 수익률. 비중과 무관하게 항상 채운다 (해설용)
     * @param contribution         ratio × returnRate
     * @param maxDrawdown          반응표의 개념 낙폭
     * @param drawdownContribution ratio × maxDrawdown
     * @param chainId              자산 사슬 번호 (1 현금 · 3 채권 · 4 주식 · 5 금)
     * @param chain                결과 해설용 한 줄
     */
    public record AssetPerformance(
            AssetClass type,
            BigDecimal ratio,
            BigDecimal returnRate,
            BigDecimal contribution,
            BigDecimal maxDrawdown,
            BigDecimal drawdownContribution,
            int chainId,
            String chain) {
    }

    public record Contribution(AssetClass type, BigDecimal contribution, int chainId) {
    }
}

package com.classet.rehearsal.dto;

/**
 * 시작일 기준 선택 가능한 ETF 또는 단일종목의 표시 정보다.
 *
 * @param code 실행 요청에도 그대로 전달할 문자열 종목 코드
 * @param name 사용자에게 표시할 종목명
 * @param category 화면 거르기용 분류. 요청한 type 마다 어휘가 다르다 — 단일종목은 WICS 대분류
 *                 (에너지·소재·산업재·…), ETF는 네이버 금융 ETF 탭(국내 시장지수·국내 업종·테마·해외 주식)이다.
 *                 ETF는 바스켓이라 시장지수 상품에 업종이 없어 두 목록을 같은 축으로 묶지 않는다.
 *                 모르는 종목은 {@code null}이며 목록에서 빠지지는 않는다
 * @param industry 단일종목의 WICS 소분류(예: 반도체와반도체장비). ETF는 {@code null}
 */
public record AssetResponse(String code, String name, String category, String industry) {
}

package com.classet.rehearsal.dto;

/**
 * 시작일 기준 선택 가능한 ETF 또는 단일종목의 표시 정보다.
 *
 * @param code 실행 요청에도 그대로 전달할 문자열 종목 코드
 * @param name 사용자에게 표시할 종목명
 * @param category 화면 필터용 분류. 요청한 type 마다 어휘가 다르다 — 단일종목은 업종 대분류,
 *                 ETF는 상품 유형(시장대표·섹터·테마·해외주식)이다. 단일종목과 ETF는
 *                 같은 축으로 묶이지 않는다: ETF는 바스켓이라 시장대표 상품에 업종이 없다.
 *                 분류를 모르는 종목은 {@code null}이며 목록에서 빠지지는 않는다
 */
public record AssetResponse(String code, String name, String category) {
}

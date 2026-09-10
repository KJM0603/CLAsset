package com.classet.rehearsal.dto;

/**
 * 시작일 기준 선택 가능한 ETF 또는 단일종목의 표시 정보다.
 *
 * @param code 실행 요청에도 그대로 전달할 문자열 종목 코드
 * @param name 사용자에게 표시할 종목명
 */
public record AssetResponse(String code, String name) {
}

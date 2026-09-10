package com.classet.calculation.error;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/**
 * 계산 엔진 규칙 위반을 API v6 6.2 오류표로 옮긴 코드.
 *
 * <p>외부 {@code code}는 명세대로 {@code INVALID_REQUEST}와 {@code ASSET_NOT_AVAILABLE_AT_START_DATE} 둘뿐이고,
 * enum 상수는 원인별로 나눠 메시지만 다르게 준다. 메시지는 요청값이나 엔진 내부 문구를 담지 않는다.
 * 금액·기간 숫자는 계산 정책 v1.1 값이며 {@code EngineConfig.defaults()}가 바뀌면 함께 고친다.
 */
public enum CalculationErrorCode implements ErrorCode {
    /** 자산 금액이 음수 */
    AMOUNT_NEGATIVE("자산 금액은 0원 이상이어야 합니다."),
    /** 초기 투자금이 만원 단위가 아님 */
    AMOUNT_UNIT_VIOLATION("초기 투자금은 만원 단위여야 합니다."),
    /** 초기 투자금이 10만원~10억원 밖 */
    AMOUNT_OUT_OF_RANGE("초기 투자금은 10만원 이상 10억원 이하여야 합니다."),
    /** 자산 금액 합계 ≠ 초기 투자금 */
    AMOUNT_MISMATCH("자산별 투자금액 합계는 totalAmount와 같아야 합니다."),
    /** 종료일이 시작일보다 늦지 않음 */
    PERIOD_ORDER("startDate는 endDate보다 늦을 수 없습니다."),
    /** 분석 기간 1년 미만 */
    PERIOD_TOO_SHORT("분석 기간은 최소 1년이어야 합니다."),
    /** 요청 기간이 데이터 지원 기간 밖 */
    UNSUPPORTED_RANGE("요청 기간이 데이터 지원 기간을 벗어났습니다."),
    /** 보정 후 거래일이 2일 미만 */
    NO_TRADING_DAYS("요청 기간에 거래일이 부족합니다."),
    /** 선택 종목의 가격 데이터가 분석 시작일보다 늦게 시작 (신규 상장·룩어헤드 차단) */
    ASSET_NOT_AVAILABLE_AT_START_DATE(HttpStatus.BAD_REQUEST, "ASSET_NOT_AVAILABLE_AT_START_DATE",
            "분석 시작일에 투자할 수 없는 종목이 포함되어 있습니다."),
    /** 선택 종목의 가격 결측이 허용 한도(5거래일)를 넘음. 사용자가 다른 기간·종목을 고르면 해소되므로 400 */
    INCOMPLETE_PRICE_DATA("선택한 기간에 가격 데이터가 불완전한 종목이 있어 실행할 수 없습니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    CalculationErrorCode(String message) {
        this(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", message);
    }

    CalculationErrorCode(HttpStatus status, String code, String message) {
        this.status = status;
        this.code = code;
        this.message = message;
    }

    @Override
    public HttpStatus status() {
        return status;
    }

    @Override
    public String code() {
        return code;
    }

    @Override
    public String message() {
        return message;
    }
}

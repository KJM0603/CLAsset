package com.classet.rehearsal.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/**
 * 리허설 요청 검증과 종목 조회 기간·가용성에 대한 API 오류를 정의한다.
 *
 * <p>{@link com.classet.global.exception.BusinessException}에 전달하면 공통 예외 처리기가
 * 상태·외부 코드·메시지를 API v4 오류 응답으로 반환한다. 실제 판정 로직은 Service가 담당한다.
 */
public enum RehearsalErrorCode implements ErrorCode {
    /** 요청 시작일이 종료일보다 늦은 경우. 외부 코드는 INVALID_REQUEST다. */
    INVALID_DATE_RANGE(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "startDate는 endDate보다 늦을 수 없습니다."),
    /** 자산별 투자금 합계가 totalAmount와 다른 경우. 외부 코드는 INVALID_REQUEST다. */
    AMOUNT_SUM_MISMATCH(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "자산별 투자금액 합계는 totalAmount와 같아야 합니다."),
    /** 자산 합계가 Long 범위를 초과한 경우. 외부 코드는 INVALID_REQUEST다. */
    AMOUNT_SUM_OVERFLOW(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "자산별 투자금액 합계가 정수 표현 범위를 초과했습니다."),
    /** 종목 조회의 startDate가 계산 정책 지원 기간 밖인 경우. 외부 코드는 INVALID_REQUEST다 (API v12 6.1). */
    START_DATE_OUT_OF_SUPPORT(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "startDate가 지원 기간을 벗어났습니다."),
    /** 종목 조회의 endDate가 계산 정책 지원 기간 밖인 경우. */
    END_DATE_OUT_OF_SUPPORT(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "endDate가 지원 기간을 벗어났습니다."),
    /** 지원 기간 안의 요청일 이후 거래일을 찾을 수 없는 경우. */
    NO_TRADING_DAY_AT_START(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "startDate 이후 지원 기간 내 거래일이 없습니다."),
    /** 지원 기간 안의 요청일 이전 거래일을 찾을 수 없는 경우. */
    NO_TRADING_DAY_AT_END(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "endDate 이전 지원 기간 내 거래일이 없습니다."),
    /** 거래일 보정 결과 요청 기간 안에 계산할 거래일이 없는 경우. */
    NO_TRADING_DAY_IN_RANGE(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
            "요청 기간 안에 거래일이 없습니다."),
    /** 요청 시작일에 선택 종목을 사용할 수 없는 경우. */
    ASSET_NOT_AVAILABLE_AT_START_DATE(HttpStatus.BAD_REQUEST, "ASSET_NOT_AVAILABLE_AT_START_DATE",
            "분석 시작일에 투자할 수 없는 종목이 포함되어 있습니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    RehearsalErrorCode(HttpStatus status, String code, String message) {
        this.status = status;
        this.code = code;
        this.message = message;
    }

    /**
     * 오류 응답에 사용할 HTTP 상태를 반환한다.
     *
     * @return API v4에서 정한 HTTP 상태
     */
    @Override
    public HttpStatus status() {
        return status;
    }

    /**
     * 클라이언트가 분기 처리할 외부 오류 코드를 반환한다.
     *
     * <p>여러 내부 오류가 같은 외부 코드를 사용할 수 있어 enum의 name과 항상 같지는 않다.
     *
     * @return API 오류 응답의 code 필드값
     */
    @Override
    public String code() {
        return code;
    }

    /**
     * 요청값이나 내부 예외 상세를 포함하지 않는 안내 문구를 반환한다.
     *
     * @return API 오류 응답의 message 필드값
     */
    @Override
    public String message() {
        return message;
    }
}

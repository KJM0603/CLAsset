package com.classet.result.exception;

import com.classet.global.exception.ErrorCode;
import org.springframework.http.HttpStatus;

/**
 * 계산 결과 및 일별 자산곡선 조회에 사용하는 API 오류를 정의한다.
 *
 * <p>{@link com.classet.global.exception.BusinessException}에 전달하면 공통 예외 처리기가
 * 상태·외부 코드·메시지를 API v4 오류 응답으로 반환한다. 실제 판정 로직은 Service가 담당한다.
 */
public enum ResultErrorCode implements ErrorCode {
    /** Portfolio에 연결된 계산 결과가 없는 경우. */
    RESULT_NOT_FOUND(HttpStatus.NOT_FOUND, "RESULT_NOT_FOUND",
            "계산 결과를 찾을 수 없습니다."),
    /** 성공한 결과의 필수 시계열을 내부 데이터 문제로 제공할 수 없는 경우. */
    RESULT_GRAPH_DATA_UNAVAILABLE(HttpStatus.INTERNAL_SERVER_ERROR, "RESULT_GRAPH_DATA_UNAVAILABLE",
            "자산곡선 데이터를 불러올 수 없습니다.");

    private final HttpStatus status;
    private final String code;
    private final String message;

    ResultErrorCode(HttpStatus status, String code, String message) {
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

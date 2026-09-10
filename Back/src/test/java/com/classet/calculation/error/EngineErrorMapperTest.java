package com.classet.calculation.error;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.global.exception.BusinessException;
import java.util.EnumSet;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.HttpStatus;

/** 엔진 오류 코드 10개 전부가 API v6 6.2 오류표(400 INVALID_REQUEST / 400 ASSET_NOT_AVAILABLE_AT_START_DATE)로 떨어진다 */
class EngineErrorMapperTest {

    @ParameterizedTest
    @EnumSource(ErrorCode.class)
    void 모든_엔진_오류는_400이고_외부_코드는_명세_6_2의_둘_중_하나다(ErrorCode engineCode) {
        BusinessException mapped = EngineErrorMapper.toBusinessException(
                new EngineException(engineCode, "엔진 내부 메시지: 값 12345"));

        assertThat(mapped.getErrorCode().status()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(mapped.getErrorCode().code()).isIn("INVALID_REQUEST", "ASSET_NOT_AVAILABLE_AT_START_DATE");
        assertThat(mapped.getMessage()).doesNotContain("12345").doesNotContain("엔진 내부");
        assertThat(mapped.getCause()).isInstanceOf(EngineException.class);
    }

    @Test
    void 시작일_전_데이터_없음만_ASSET_NOT_AVAILABLE_AT_START_DATE이고_나머지는_INVALID_REQUEST다() {
        Set<ErrorCode> assetNotAvailable = EnumSet.of(ErrorCode.ASSET_DATA_MISSING);
        for (ErrorCode code : ErrorCode.values()) {
            String external = EngineErrorMapper.toBusinessException(new EngineException(code, "x")).getErrorCode().code();
            assertThat(external)
                    .as(code.name())
                    .isEqualTo(assetNotAvailable.contains(code) ? "ASSET_NOT_AVAILABLE_AT_START_DATE" : "INVALID_REQUEST");
        }
    }

    @Test
    void 원인별_메시지는_사용자_안내문이다() {
        assertThat(message(ErrorCode.AMOUNT_UNIT_VIOLATION)).isEqualTo("초기 투자금은 만원 단위여야 합니다.");
        assertThat(message(ErrorCode.PERIOD_TOO_SHORT)).isEqualTo("분석 기간은 최소 1년이어야 합니다.");
        assertThat(message(ErrorCode.UNSUPPORTED_RANGE)).isEqualTo("요청 기간이 데이터 지원 기간을 벗어났습니다.");
        assertThat(message(ErrorCode.INCOMPLETE_DATA)).isEqualTo("선택한 기간에 가격 데이터가 불완전한 종목이 있어 실행할 수 없습니다.");
        assertThat(message(ErrorCode.ASSET_DATA_MISSING)).isEqualTo("분석 시작일에 투자할 수 없는 종목이 포함되어 있습니다.");
    }

    private static String message(ErrorCode code) {
        return EngineErrorMapper.toBusinessException(new EngineException(code, "x")).getErrorCode().message();
    }
}

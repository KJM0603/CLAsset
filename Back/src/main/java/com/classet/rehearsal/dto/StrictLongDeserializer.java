package com.classet.rehearsal.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;

/**
 * 요청의 원 단위 금액과 ID를 JSON 정수에서만 읽는다.
 *
 * <p>Jackson의 소수·문자열 자동 변환을 차단해 원치 않는 정수 잘림을 방지한다.
 * JSON null은 Jackson의 기본 null 처리에 맡기고 필수 여부는 DTO의 NotNull/NotBlank로 검증한다.
 */
public class StrictLongDeserializer extends StdDeserializer<Long> {

    /**
     * Jackson이 DTO의 JsonDeserialize 지정에 따라 사용할 역직렬화기를 생성한다.
     */
    public StrictLongDeserializer() {
        super(Long.class);
    }

    /**
     * JSON 정수 토큰을 Long 범위 안에서 읽는다.
     *
     * @param parser 현재 입력 토큰을 가리키는 JSON 파서
     * @param context 타입·형식 불일치를 보고할 Jackson 문맥
     * @return 입력 정수값
     * @throws IOException 정수 토큰이 아니거나 Long 범위를 초과한 경우 또는 JSON 읽기에 실패한 경우
     */
    @Override
    public Long deserialize(JsonParser parser, DeserializationContext context) throws IOException {
        if (!parser.hasToken(JsonToken.VALUE_NUMBER_INT)) {
            return context.reportInputMismatch(Long.class, "JSON 정수로 입력해 주세요.");
        }
        return parser.getLongValue();
    }
}

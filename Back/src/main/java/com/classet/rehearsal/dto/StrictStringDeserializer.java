package com.classet.rehearsal.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;

/**
 * 요청의 종목 코드와 제목을 JSON 문자열에서만 읽는다.
 *
 * <p>숫자 코드를 문자열로 자동 변환하지 않으며 앞자리 0, 입력 공백을 그대로 보존한다.
 * JSON null은 Jackson의 기본 null 처리에 맡기고 필수 여부는 DTO의 NotNull/NotBlank로 검증한다.
 */
public class StrictStringDeserializer extends StdDeserializer<String> {

    /**
     * Jackson이 DTO의 JsonDeserialize 지정에 따라 사용할 역직렬화기를 생성한다.
     */
    public StrictStringDeserializer() {
        super(String.class);
    }

    /**
     * 문자열 토큰의 원문을 정규화 없이 반환한다.
     *
     * @param parser 현재 입력 토큰을 가리키는 JSON 파서
     * @param context 타입·형식 불일치를 보고할 Jackson 문맥
     * @return 변환하거나 trim하지 않은 입력 문자열
     * @throws IOException 문자열 토큰이 아니거나 JSON 읽기에 실패한 경우
     */
    @Override
    public String deserialize(JsonParser parser, DeserializationContext context) throws IOException {
        if (!parser.hasToken(JsonToken.VALUE_STRING)) {
            return context.reportInputMismatch(String.class, "JSON 문자열로 입력해 주세요.");
        }
        return parser.getText();
    }
}

package com.classet.rehearsal.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;

/**
 * 요청 날짜를 YYYY-MM-DD 형식의 JSON 문자열로 읽는다.
 *
 * <p>날짜 배열·시각 포함 문자열·존재하지 않는 날짜를 거절한다. 데이터 지원 기간은 검사하지 않는다.
 * JSON null은 Jackson의 기본 null 처리에 맡기고 필수 여부는 DTO의 NotNull/NotBlank로 검증한다.
 */
public class StrictDateDeserializer extends StdDeserializer<LocalDate> {

    /**
     * Jackson이 DTO의 JsonDeserialize 지정에 따라 사용할 역직렬화기를 생성한다.
     */
    public StrictDateDeserializer() {
        super(LocalDate.class);
    }

    /**
     * 문자열 형식과 달력상 유효성을 검사해 날짜로 변환한다.
     *
     * @param parser 현재 입력 토큰을 가리키는 JSON 파서
     * @param context 타입·형식 불일치를 보고할 Jackson 문맥
     * @return 입력 날짜에 대응하는 LocalDate
     * @throws IOException 형식이나 날짜가 잘못되었거나 JSON 읽기에 실패한 경우
     */
    @Override
    public LocalDate deserialize(JsonParser parser, DeserializationContext context) throws IOException {
        if (!parser.hasToken(JsonToken.VALUE_STRING)
                || !parser.getText().matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
            return context.reportInputMismatch(LocalDate.class, "YYYY-MM-DD 형식으로 입력해 주세요.");
        }
        try {
            return LocalDate.parse(parser.getText());
        } catch (DateTimeParseException exception) {
            return context.reportInputMismatch(LocalDate.class, "유효한 날짜를 입력해 주세요.");
        }
    }
}

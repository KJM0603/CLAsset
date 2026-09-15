package com.classet.learning.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;

/** Chapter 3 종목 코드를 변환이나 공백 제거 없이 JSON 문자열에서만 읽는다. */
public class Chapter3StrictStringDeserializer extends StdDeserializer<String> {

    public Chapter3StrictStringDeserializer() {
        super(String.class);
    }

    @Override
    public String deserialize(JsonParser parser, DeserializationContext context) throws IOException {
        if (!parser.hasToken(JsonToken.VALUE_STRING)) {
            return context.reportInputMismatch(String.class, "JSON 문자열로 입력해 주세요.");
        }
        return parser.getText();
    }
}

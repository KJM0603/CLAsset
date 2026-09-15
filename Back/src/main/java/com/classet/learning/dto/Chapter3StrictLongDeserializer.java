package com.classet.learning.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;

/** Chapter 3 요청 금액을 JSON 정수에서만 읽는다. */
public class Chapter3StrictLongDeserializer extends StdDeserializer<Long> {

    public Chapter3StrictLongDeserializer() {
        super(Long.class);
    }

    @Override
    public Long deserialize(JsonParser parser, DeserializationContext context) throws IOException {
        if (!parser.hasToken(JsonToken.VALUE_NUMBER_INT)) {
            return context.reportInputMismatch(Long.class, "JSON 정수로 입력해 주세요.");
        }
        return parser.getLongValue();
    }
}

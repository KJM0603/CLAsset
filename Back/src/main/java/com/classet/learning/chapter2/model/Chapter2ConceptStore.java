package com.classet.learning.chapter2.model;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

/** 기동 시 반응표 JSON 을 한 번 읽어 검증한다. 형식이 틀리면 기동 실패로 드러나게 한다. */
@Component
public class Chapter2ConceptStore {

    private final Chapter2ConceptModel model;

    public Chapter2ConceptStore(@Value("${classet.learning.chapter2.concept-path}") Resource resource) {
        ObjectMapper mapper = new ObjectMapper()
                .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
                .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
        try (InputStream in = resource.getInputStream()) {
            this.model = mapper.readValue(in, Chapter2ConceptModel.class);
        } catch (IOException | IllegalArgumentException exception) {
            throw new IllegalStateException("Chapter 2 개념 반응표를 읽을 수 없습니다: " + resource.getDescription(), exception);
        }
    }

    public Chapter2ConceptModel model() {
        return model;
    }
}

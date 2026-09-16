package com.classet.issue.importer;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * 반입기가 쓰는 스키마 사본이 AI 파이프라인 원본과 같은지 지킨다. 원본이 바뀌면 이 테스트가 깨지고,
 * 그때 사본을 갱신하면서 반입기·픽스처 영향도 함께 확인한다.
 */
class HandoffSchemaSyncTest {

    @ParameterizedTest
    @CsvSource({
            "/handoff/manifest-schema-v2.json, ../AI/data-pipeline/classet_data/manifest-schema-v2.json",
            "/handoff/issue-payload-schema-v2.json, ../AI/data-pipeline/classet_data/issue-payload-schema-v2.json"
    })
    void 리소스_스키마는_AI_원본과_같다(String resource, String original) throws IOException {
        try (InputStream in = HandoffSchemas.class.getResourceAsStream(resource)) {
            assertThat(in).as(resource).isNotNull();
            String copy = normalize(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            String source = normalize(Files.readString(Path.of(original), StandardCharsets.UTF_8));
            assertThat(copy).as("%s ≠ %s — AI 원본이 바뀌었으면 Back 리소스 사본을 갱신하세요", resource, original)
                    .isEqualTo(source);
        }
    }

    @Test
    void 스키마는_로드되고_빈_객체는_필수_필드_위반으로_거절된다() {
        HandoffSchemas schemas = new HandoffSchemas();
        var empty = new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode();
        assertThat(schemas.validateManifest(empty)).isNotEmpty();
        assertThat(schemas.validateIssues(empty)).isNotEmpty();
    }

    private static String normalize(String s) {
        return s.replace("\r\n", "\n").strip();
    }
}

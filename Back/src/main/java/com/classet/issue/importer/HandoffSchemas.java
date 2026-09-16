package com.classet.issue.importer;

import com.fasterxml.jackson.databind.JsonNode;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SchemaValidatorsConfig;
import com.networknt.schema.SpecVersion;
import com.networknt.schema.ValidationMessage;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * handoff v2 JSON Schema 검증기. 스키마 파일은 {@code AI/data-pipeline/classet_data}의 원본을
 * {@code src/main/resources/handoff}에 복사한 것이며, 두 사본이 같은지는 {@code HandoffSchemaSyncTest}가 지킨다.
 * 데이터 서버의 validator와 같은 스키마·같은 판정을 쓰기 위해 수동 검사 코드를 따로 두지 않는다.
 */
@Component
public class HandoffSchemas {

    static final String MANIFEST_SCHEMA = "/handoff/manifest-schema-v2.json";
    static final String ISSUES_SCHEMA = "/handoff/issue-payload-schema-v2.json";

    private final JsonSchema manifestSchema;
    private final JsonSchema issuesSchema;

    public HandoffSchemas() {
        JsonSchemaFactory factory = JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012);
        // format(date, date-time, uri)를 주장으로 검사한다. 기본값은 형식을 무시한다
        SchemaValidatorsConfig config = SchemaValidatorsConfig.builder().formatAssertionsEnabled(true).build();
        this.manifestSchema = load(factory, config, MANIFEST_SCHEMA);
        this.issuesSchema = load(factory, config, ISSUES_SCHEMA);
    }

    private static JsonSchema load(JsonSchemaFactory factory, SchemaValidatorsConfig config, String resource) {
        try (InputStream in = HandoffSchemas.class.getResourceAsStream(resource)) {
            if (in == null) {
                throw new IllegalStateException("스키마 리소스가 없습니다: " + resource);
            }
            return factory.getSchema(in, config);
        } catch (IOException e) {
            throw new UncheckedIOException("스키마 리소스를 읽을 수 없습니다: " + resource, e);
        }
    }

    /** @return 위반 메시지 목록. 비어 있으면 통과 */
    public List<String> validateManifest(JsonNode manifest) {
        return messages(manifestSchema.validate(manifest));
    }

    /** @return 위반 메시지 목록. 비어 있으면 통과 */
    public List<String> validateIssues(JsonNode issues) {
        return messages(issuesSchema.validate(issues));
    }

    private static List<String> messages(Set<ValidationMessage> violations) {
        return violations.stream().map(ValidationMessage::getMessage).sorted().toList();
    }
}

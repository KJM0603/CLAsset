package com.classet.issue.importer;

import com.fasterxml.jackson.databind.JsonNode;
import java.nio.file.Path;
import java.time.LocalDate;

/**
 * 검증을 모두 통과한 묶음. 적재기는 이 객체만 받으므로 검증 없이 DB에 닿는 경로가 없다.
 *
 * @param directory 묶음 디렉터리
 * @param manifest manifest.json
 * @param issues issues.json
 * @param manifestJson manifest.json 원문 텍스트. DB에 재직렬화 없이 그대로 보존한다
 * @param manifestSha256 manifest.json 바이트의 SHA-256
 * @param issuesSha256 issues.json 바이트의 SHA-256
 */
public record ParsedBundle(Path directory, JsonNode manifest, JsonNode issues, String manifestJson,
                           String manifestSha256, String issuesSha256) {

    public String datasetKind() {
        return manifest.get("datasetKind").asText();
    }

    public String datasetVersion() {
        return manifest.get("datasetVersion").asText();
    }

    public boolean synthetic() {
        return manifest.get("synthetic").asBoolean();
    }

    public LocalDate coverageStart() {
        return LocalDate.parse(manifest.get("coverage").get("startDate").asText());
    }

    public LocalDate coverageEnd() {
        return LocalDate.parse(manifest.get("coverage").get("endDate").asText());
    }

    public JsonNode issueNodes() {
        return issues.get("issues");
    }
}

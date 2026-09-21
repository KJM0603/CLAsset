package com.classet.issue.importer;

import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.EconomicIssueId;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import java.time.LocalDate;
import org.springframework.stereotype.Component;

/**
 * 검증된 이슈 노드 → {@link EconomicIssue}. 배열 필드 7개는 각각 JSON 텍스트로 컬럼에 들어간다(v8 9.5).
 * 자산 코드는 여기서 {@code EQUITY→STOCK}으로 바꿔 저장한다. 그 외 배열({@code confirmedFacts}·{@code sources} 등)은
 * 전달 형태 그대로다. 컬럼으로 뺀 스칼라(제목·유형·기간·scope·score·verification 4필드)는 배열 컬럼에 다시 넣지 않는다.
 *
 * <p>{@code score}는 검증 단계가 {@code USE_BIG_DECIMAL_FOR_FLOATS}로 파싱한 {@code DecimalNode}라
 * {@code decimalValue()}가 전달 문자열의 자릿수를 그대로 갖는다.
 */
@Component
public class IssuePayloadMapper {

    private final ObjectMapper objectMapper;

    public IssuePayloadMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public EconomicIssue toEntity(Long datasetVersionId, JsonNode issue) {
        JsonNode verification = issue.get("verification");

        ArrayNode relatedAssets = issue.get("relatedAssets").deepCopy();
        convertAssets(relatedAssets);
        ArrayNode impactPaths = issue.get("possibleImpactPaths").deepCopy();
        for (JsonNode path : impactPaths) {
            convertAssets((ArrayNode) path.get("relatedAssets"));
        }

        return new EconomicIssue(
                new EconomicIssueId(datasetVersionId, issue.get("issueId").asLong()),
                issue.get("title").asText(),
                issue.get("eventType").asText(),
                LocalDate.parse(issue.get("eventStartDate").asText()),
                LocalDate.parse(issue.get("eventEndDate").asText()),
                issue.get("eventScope").asText(),
                issue.get("score").decimalValue(), // DecimalNode → 반올림 없이 전달값 그대로
                verification.get("publicationStatus").asText(),
                verification.get("extractorVersion").asText(),
                verification.get("semanticReviewPassed").asBoolean(),
                verification.get("method").asText(),
                write(issue.get("confirmedFacts")),
                write(issue.get("sources")),
                write(issue.get("macroVariables")),
                write(issue.get("affectedIndustries")),
                write(relatedAssets),
                write(impactPaths),
                write(issue.get("uncertainties")),
                // ranking 은 선택 필드다. 없는 전달 파일은 세 값이 null 로 남고
                // 매칭은 옛 정렬로 되돌아간다.
                intOrNull(issue.get("ranking"), "publisherCount"),
                intOrNull(issue.get("ranking"), "articleCount"),
                textOrNull(issue.get("ranking"), "burstEvidence"));
    }

    private static Integer intOrNull(JsonNode ranking, String field) {
        return ranking == null || !ranking.hasNonNull(field) ? null : ranking.get(field).asInt();
    }

    private static String textOrNull(JsonNode ranking, String field) {
        return ranking == null || !ranking.hasNonNull(field) ? null : ranking.get(field).asText();
    }

    /** 전달 표기 {@code EQUITY} → API 표기 {@code STOCK}. 나머지 셋은 같다 (v8 1.4·9.5) */
    static String toApiAssetCode(String input) {
        return "EQUITY".equals(input) ? "STOCK" : input;
    }

    private static void convertAssets(ArrayNode codes) {
        for (int i = 0; i < codes.size(); i++) {
            codes.set(i, codes.textNode(toApiAssetCode(codes.get(i).asText())));
        }
    }

    private String write(JsonNode node) {
        try {
            return objectMapper.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            throw new IssueImportException(IssueImportException.Code.PERSISTENCE_FAILED, "이슈 배열 필드 직렬화 실패", e);
        }
    }
}

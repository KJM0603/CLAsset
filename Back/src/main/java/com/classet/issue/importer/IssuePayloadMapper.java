package com.classet.issue.importer;

import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.EconomicIssueId;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * 검증된 이슈 노드 → {@link EconomicIssue}. 자산 코드는 여기서 {@code EQUITY→STOCK}으로 바꿔 저장한다(9.5).
 * 컬럼으로 뺀 스칼라(제목·유형·기간·scope·score·verification 요약)는 payload에 중복 저장하지 않는다.
 */
@Component
public class IssuePayloadMapper {

    static final List<String> PAYLOAD_FIELDS = List.of(
            "confirmedFacts", "sources", "macroVariables", "affectedIndustries",
            "relatedAssets", "possibleImpactPaths", "uncertainties", "verification");

    private final ObjectMapper objectMapper;

    public IssuePayloadMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public EconomicIssue toEntity(Long datasetVersionId, JsonNode issue) {
        JsonNode verification = issue.get("verification");
        ObjectNode payload = objectMapper.createObjectNode();
        for (String field : PAYLOAD_FIELDS) {
            payload.set(field, issue.get(field).deepCopy());
        }
        convertAssets((ArrayNode) payload.get("relatedAssets"));
        for (JsonNode path : payload.get("possibleImpactPaths")) {
            convertAssets((ArrayNode) path.get("relatedAssets"));
        }

        return new EconomicIssue(
                new EconomicIssueId(datasetVersionId, issue.get("issueId").asLong()),
                issue.get("title").asText(),
                issue.get("eventType").asText(),
                LocalDate.parse(issue.get("eventStartDate").asText()),
                LocalDate.parse(issue.get("eventEndDate").asText()),
                issue.get("eventScope").asText(),
                issue.get("score").decimalValue().setScale(8, java.math.RoundingMode.HALF_UP),
                verification.get("publicationStatus").asText(),
                verification.get("extractorVersion").asText(),
                verification.get("semanticReviewPassed").asBoolean(),
                write(payload));
    }

    /** 전달 표기 {@code EQUITY} → API 표기 {@code STOCK}. 나머지 셋은 같다 */
    static String toApiAssetCode(String input) {
        return "EQUITY".equals(input) ? "STOCK" : input;
    }

    private static void convertAssets(ArrayNode codes) {
        for (int i = 0; i < codes.size(); i++) {
            codes.set(i, codes.textNode(toApiAssetCode(codes.get(i).asText())));
        }
    }

    private String write(ObjectNode node) {
        try {
            return objectMapper.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            throw new IssueImportException(IssueImportException.Code.PERSISTENCE_FAILED, "payload 직렬화 실패", e);
        }
    }

    /** 검증된 score를 BigDecimal로 보존한다는 사실을 테스트에서 확인하기 위한 도우미 */
    static BigDecimal scoreOf(JsonNode issue) {
        return issue.get("score").decimalValue();
    }
}

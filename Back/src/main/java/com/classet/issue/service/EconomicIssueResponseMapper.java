package com.classet.issue.service;

import com.classet.issue.dto.IssueDetailResponse;
import com.classet.issue.dto.FactSourceLinkResponse;
import com.classet.issue.dto.IssueSourceLinkResponse;
import com.classet.issue.dto.IssueVerificationResponse;
import com.classet.issue.dto.PossibleImpactPathResponse;
import com.classet.issue.entity.EconomicIssue;
import com.classet.result.dto.MatchedIssueResponse;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** 반입 원문의 JSONB 필드에서 공개 API 필드만 추출한다. */
@Component
public class EconomicIssueResponseMapper {

    private final ObjectMapper objectMapper;

    public EconomicIssueResponseMapper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public MatchedIssueResponse toMatched(EconomicIssue issue, int rank,
                                          LocalDate intervalStart, LocalDate intervalEnd) {
        PublicFields f = fields(issue);
        return new MatchedIssueResponse(rank, overlapDays(issue, intervalStart, intervalEnd),
                issue.getId().getIssueId(), issue.getTitle(), issue.getEventType(),
                issue.getEventStartDate(), issue.getEventEndDate(), issue.getEventScope(),
                f.confirmedFacts(), f.factSourceLinks(), f.macroVariables(), f.affectedIndustries(), f.relatedAssets(),
                f.possibleImpactPaths(), f.uncertainties(), verification(issue));
    }

    public IssueDetailResponse toDetail(String version, EconomicIssue issue) {
        PublicFields f = fields(issue);
        return new IssueDetailResponse(version, issue.getId().getIssueId(), issue.getTitle(), issue.getEventType(),
                issue.getEventStartDate(), issue.getEventEndDate(), issue.getEventScope(),
                f.confirmedFacts(), f.factSourceLinks(), f.macroVariables(), f.affectedIndustries(), f.relatedAssets(),
                f.possibleImpactPaths(), f.uncertainties(), verification(issue));
    }

    /** 구간 매칭이 쓰는 경제 채널 목록. 응답 조립과 같은 파서를 쓴다. */
    public List<String> channelsOf(EconomicIssue issue) {
        return strings(issue.getMacroVariables());
    }

    private PublicFields fields(EconomicIssue issue) {
        JsonNode facts = array(issue.getConfirmedFacts());
        return new PublicFields(
                factTexts(facts),
                factSourceLinks(facts, sourceLinks(issue.getSources())),
                strings(issue.getMacroVariables()),
                strings(issue.getAffectedIndustries()),
                strings(issue.getRelatedAssets()),
                impactPaths(issue.getPossibleImpactPaths()),
                strings(issue.getUncertainties()));
    }

    private IssueVerificationResponse verification(EconomicIssue issue) {
        return new IssueVerificationResponse(issue.getExtractorVersion(), issue.isSemanticReviewPassed());
    }

    private List<String> factTexts(JsonNode facts) {
        List<String> values = new ArrayList<>();
        for (JsonNode node : facts) {
            values.add(node.path("text").asText());
        }
        return List.copyOf(values);
    }

    private Map<String, IssueSourceLinkResponse> sourceLinks(String json) {
        Map<String, IssueSourceLinkResponse> values = new HashMap<>();
        for (JsonNode source : array(json)) {
            String sourceId = source.path("sourceId").asText();
            if (sourceId.isBlank() || values.put(sourceId, new IssueSourceLinkResponse(
                    source.path("publisher").asText(), source.path("title").asText(),
                    source.path("url").asText(), source.path("publishedAt").asText(),
                    source.path("sourceType").asText())) != null) {
                throw new IllegalStateException("검증된 이슈의 출처 ID가 유효하지 않습니다.");
            }
        }
        return values;
    }

    private List<FactSourceLinkResponse> factSourceLinks(JsonNode facts,
                                                          Map<String, IssueSourceLinkResponse> sourceById) {
        List<FactSourceLinkResponse> values = new ArrayList<>();
        for (int index = 0; index < facts.size(); index++) {
            List<IssueSourceLinkResponse> links = new ArrayList<>();
            for (JsonNode sourceId : facts.get(index).path("sourceIds")) {
                IssueSourceLinkResponse link = sourceById.get(sourceId.asText());
                if (link == null) {
                    throw new IllegalStateException("검증된 이슈의 사실-출처 참조가 유효하지 않습니다.");
                }
                links.add(link);
            }
            if (links.isEmpty()) {
                throw new IllegalStateException("검증된 이슈의 사실에 출처가 없습니다.");
            }
            values.add(new FactSourceLinkResponse(index, List.copyOf(links)));
        }
        return List.copyOf(values);
    }

    private List<String> strings(String json) {
        List<String> values = new ArrayList<>();
        for (JsonNode node : array(json)) {
            values.add(node.asText());
        }
        return List.copyOf(values);
    }

    /** 전달 계약의 한 경로·여러 자산을 API의 자산별 경로로 펼친다. */
    private List<PossibleImpactPathResponse> impactPaths(String json) {
        List<PossibleImpactPathResponse> values = new ArrayList<>();
        for (JsonNode path : array(json)) {
            for (JsonNode asset : path.path("relatedAssets")) {
                values.add(new PossibleImpactPathResponse(asset.asText(), path.path("text").asText()));
            }
        }
        return List.copyOf(values);
    }

    private JsonNode array(String json) {
        try {
            JsonNode node = objectMapper.readTree(json);
            if (!node.isArray()) {
                throw new IllegalStateException("이슈 JSONB 필드가 배열이 아닙니다.");
            }
            return node;
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("검증된 이슈 JSONB를 읽을 수 없습니다.", exception);
        }
    }

    private static long overlapDays(EconomicIssue issue, LocalDate start, LocalDate end) {
        LocalDate overlapStart = issue.getEventStartDate().isAfter(start) ? issue.getEventStartDate() : start;
        LocalDate overlapEnd = issue.getEventEndDate().isBefore(end) ? issue.getEventEndDate() : end;
        return ChronoUnit.DAYS.between(overlapStart, overlapEnd) + 1;
    }

    private record PublicFields(
            List<String> confirmedFacts,
            List<FactSourceLinkResponse> factSourceLinks,
            List<String> macroVariables,
            List<String> affectedIndustries,
            List<String> relatedAssets,
            List<PossibleImpactPathResponse> possibleImpactPaths,
            List<String> uncertainties) {
    }
}

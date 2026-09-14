package com.classet.issue.importer;

import com.classet.issue.importer.IssueImportException.Code;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.springframework.stereotype.Component;

/**
 * 묶음 검증 (HANDOFF_CONTRACT 4절, API v8 9.5 1항). 순서대로 검사하고 첫 위반에서 멈춘다.
 *
 * <ol>
 *   <li>manifest.sha256 = SHA-256(manifest.json)</li>
 *   <li>manifest JSON Schema</li>
 *   <li>synthetic 판정: {@code synthetic}과 {@code coverage.discoveryMethod=SYNTHETIC_FIXTURE}가 일치해야 하고,
 *       픽스처는 허용 옵션이 있을 때만</li>
 *   <li>{@code coverage.complete=true}는 {@code discoveryMethod=GDELT}일 때만</li>
 *   <li>manifest.files[0]의 bytes·sha256 = issues.json</li>
 *   <li>issues JSON Schema (enum·format·자산 코드 EQUITY/BOND/GOLD/CASH 포함)</li>
 *   <li>버전 일치, generatedAt 일치, 건수 일치, 출처 참조 집합·메타(publisher·url·publishedAt·sourceType) 일치</li>
 *   <li>coverage 날짜 순서, 모든 사건 기간이 coverage 안</li>
 *   <li>issueId 중복, 이슈 안 sourceId 중복, fact→source 참조</li>
 * </ol>
 *
 * <p>issues.json은 {@code USE_BIG_DECIMAL_FOR_FLOATS}로 파싱해 {@code score}가 double을 거치지 않게 한다.
 */
@Component
public class HandoffBundleValidator {

    /** manifest.sourceReferences와 이슈 sources가 값까지 일치해야 하는 필드 (title은 manifest에 없다) */
    static final List<String> SOURCE_META_FIELDS = List.of("publisher", "url", "publishedAt", "sourceType");
    private static final Set<String> SECRET_QUERY_PARAMETERS = Set.of(
            "api_key", "apikey", "key", "token", "access_token", "crtfc_key", "authkey", "authorization", "signature");

    private final ObjectReader reader;
    private final HandoffSchemas schemas;

    public HandoffBundleValidator(ObjectMapper objectMapper, HandoffSchemas schemas) {
        this.reader = objectMapper.reader().with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
        this.schemas = schemas;
    }

    public ParsedBundle validate(HandoffBundle bundle, boolean allowSynthetic) {
        String manifestSha = bundle.manifestSha256();
        if (!manifestSha.equals(bundle.manifestSha256File())) {
            throw new IssueImportException(Code.MANIFEST_CHECKSUM_MISMATCH,
                    "manifest.sha256(" + bundle.manifestSha256File() + ")과 manifest.json 해시(" + manifestSha + ")가 다릅니다");
        }

        JsonNode manifest = parse(bundle.manifestBytes(), "manifest.json", Code.MANIFEST_SCHEMA_INVALID);
        failIfAny(schemas.validateManifest(manifest), Code.MANIFEST_SCHEMA_INVALID, "manifest.json");

        // manifest를 읽은 뒤의 실패에는 어느 데이터셋 시도였는지를 붙여 감사 기록에 남긴다
        String kind = manifest.get("datasetKind").asText();
        String version = manifest.get("datasetVersion").asText();
        try {
            return validateIdentified(bundle, manifest, allowSynthetic, manifestSha);
        } catch (IssueImportException e) {
            throw e.withDataset(kind, version);
        }
    }

    private ParsedBundle validateIdentified(HandoffBundle bundle, JsonNode manifest, boolean allowSynthetic, String manifestSha) {
        // 픽스처 판정은 두 필드가 함께 말해야 한다. synthetic=false인데 discoveryMethod가 SYNTHETIC_FIXTURE면
        // 플래그만 바꿔 운영 차단을 우회한 묶음이므로 허용 여부와 무관하게 서로 어긋난 것으로 거절한다
        boolean synthetic = manifest.get("synthetic").asBoolean();
        JsonNode coverage = manifest.get("coverage");
        String discoveryMethod = coverage.get("discoveryMethod").asText();
        boolean fixtureMethod = "SYNTHETIC_FIXTURE".equals(discoveryMethod);
        if (synthetic != fixtureMethod) {
            throw new IssueImportException(Code.SYNTHETIC_REJECTED,
                    "manifest.synthetic(" + synthetic + ")과 coverage.discoveryMethod("
                            + discoveryMethod + ")가 서로 맞지 않습니다");
        }
        if (synthetic && !allowSynthetic) {
            throw new IssueImportException(Code.SYNTHETIC_REJECTED,
                    "synthetic=true 묶음은 운영 반입을 거절합니다. 테스트 환경이면 issue-import.allow-synthetic=true");
        }
        if (coverage.get("complete").asBoolean() && !"GDELT".equals(discoveryMethod)) {
            throw new IssueImportException(Code.COVERAGE_INVALID,
                    "coverage.complete=true는 coverage.discoveryMethod=GDELT일 때만 허용됩니다: "
                            + discoveryMethod);
        }

        JsonNode fileEntry = manifest.get("files").get(0);
        String issuesSha = bundle.issuesSha256();
        long declaredBytes = fileEntry.get("bytes").asLong();
        String declaredSha = fileEntry.get("sha256").asText();
        if (declaredBytes != bundle.issuesBytes().length || !declaredSha.equals(issuesSha)) {
            throw new IssueImportException(Code.ISSUES_CHECKSUM_MISMATCH,
                    "issues.json 크기·해시가 manifest와 다릅니다. manifest=" + declaredBytes + "B/" + declaredSha
                            + " 실제=" + bundle.issuesBytes().length + "B/" + issuesSha);
        }

        JsonNode issues = parse(bundle.issuesBytes(), "issues.json", Code.ISSUES_SCHEMA_INVALID);
        failIfAny(schemas.validateIssues(issues), Code.ISSUES_SCHEMA_INVALID, "issues.json");

        ParsedBundle parsed = new ParsedBundle(bundle.directory(), manifest, issues,
                new String(bundle.manifestBytes(), StandardCharsets.UTF_8), manifestSha, issuesSha);
        crossCheck(parsed);
        return parsed;
    }

    private JsonNode parse(byte[] bytes, String name, Code code) {
        try {
            return reader.readTree(bytes);
        } catch (IOException e) {
            throw new IssueImportException(code, name + "이 올바른 JSON이 아닙니다: " + e.getMessage(), e);
        }
    }

    private static void failIfAny(List<String> violations, Code code, String name) {
        if (!violations.isEmpty()) {
            String head = violations.size() > 5 ? String.join("; ", violations.subList(0, 5)) + " … 외 " + (violations.size() - 5) + "건"
                    : String.join("; ", violations);
            throw new IssueImportException(code, name + " 스키마 위반 " + violations.size() + "건: " + head);
        }
    }

    private static void crossCheck(ParsedBundle p) {
        String issuesVersion = p.issues().get("issueDataVersion").asText();
        if (!p.datasetVersion().equals(issuesVersion)) {
            throw new IssueImportException(Code.VERSION_MISMATCH,
                    "manifest.datasetVersion(" + p.datasetVersion() + ") ≠ issues.issueDataVersion(" + issuesVersion + ")");
        }
        String manifestGeneratedAt = p.manifest().get("generatedAt").asText();
        String issuesGeneratedAt = p.issues().get("generatedAt").asText();
        if (!sameInstant(manifestGeneratedAt, issuesGeneratedAt, Code.GENERATED_AT_MISMATCH, "generatedAt")) {
            throw new IssueImportException(Code.GENERATED_AT_MISMATCH,
                    "manifest.generatedAt(" + manifestGeneratedAt + ") ≠ issues.generatedAt(" + issuesGeneratedAt + ")");
        }
        JsonNode issueNodes = p.issueNodes();
        int rowCount = p.manifest().get("rowCount").asInt();
        if (rowCount != issueNodes.size()) {
            throw new IssueImportException(Code.ROW_COUNT_MISMATCH,
                    "manifest.rowCount(" + rowCount + ") ≠ issues 건수(" + issueNodes.size() + ")");
        }

        LocalDate coverageStart = p.coverageStart();
        LocalDate coverageEnd = p.coverageEnd();
        if (coverageEnd.isBefore(coverageStart)) {
            throw new IssueImportException(Code.COVERAGE_INVALID,
                    "coverage 종료일(" + coverageEnd + ")이 시작일(" + coverageStart + ")보다 앞섭니다");
        }

        // manifest.sourceReferences: sourceId → 메타. 같은 sourceId가 두 번 나오면 어느 메타가 진짜인지 정할 수 없으므로 거절
        Map<String, JsonNode> manifestSources = new TreeMap<>();
        for (JsonNode ref : p.manifest().get("sourceReferences")) {
            String sourceId = ref.get("sourceId").asText();
            if (manifestSources.put(sourceId, ref) != null) {
                throw new IssueImportException(Code.SOURCE_REFERENCE_MISMATCH,
                        "manifest.sourceReferences에 sourceId 중복: " + sourceId);
            }
        }
        Set<String> issueSourceIds = new TreeSet<>();
        Set<Long> seenIssueIds = new HashSet<>();

        for (JsonNode issue : issueNodes) {
            long issueId = issue.get("issueId").asLong();
            if (!seenIssueIds.add(issueId)) {
                throw new IssueImportException(Code.DUPLICATE_ISSUE_ID, "issueId 중복: " + issueId);
            }
            LocalDate start = LocalDate.parse(issue.get("eventStartDate").asText());
            LocalDate end = LocalDate.parse(issue.get("eventEndDate").asText());
            if (end.isBefore(start)) {
                throw new IssueImportException(Code.EVENT_OUTSIDE_COVERAGE,
                        "issueId " + issueId + " 사건 종료일(" + end + ")이 시작일(" + start + ")보다 앞섭니다");
            }
            if (start.isBefore(coverageStart) || end.isAfter(coverageEnd)) {
                throw new IssueImportException(Code.EVENT_OUTSIDE_COVERAGE,
                        "issueId " + issueId + " 사건 기간(" + start + "~" + end + ")이 coverage(" + coverageStart + "~" + coverageEnd + ") 밖입니다");
            }

            Set<String> ownSourceIds = new HashSet<>();
            for (JsonNode source : issue.get("sources")) {
                String sourceId = source.get("sourceId").asText();
                validatePublicSourceUrl(source.path("url").asText(), issueId, sourceId);
                if (!ownSourceIds.add(sourceId)) {
                    throw new IssueImportException(Code.FACT_SOURCE_REFERENCE_INVALID,
                            "issueId " + issueId + " 안에 sourceId 중복: " + sourceId);
                }
                JsonNode ref = manifestSources.get(sourceId);
                if (ref == null) {
                    throw new IssueImportException(Code.SOURCE_REFERENCE_MISMATCH,
                            "issueId " + issueId + " 의 출처 " + sourceId + " 가 manifest.sourceReferences에 없습니다");
                }
                for (String field : SOURCE_META_FIELDS) {
                    String expected = ref.path(field).asText(null);
                    String actual = source.path(field).asText(null);
                    if (!sameSourceMeta(field, expected, actual)) {
                        throw new IssueImportException(Code.SOURCE_REFERENCE_MISMATCH,
                                "issueId " + issueId + " 출처 " + sourceId + " 의 " + field + " 가 manifest와 다릅니다: manifest="
                                        + expected + " issues=" + actual);
                    }
                }
            }
            issueSourceIds.addAll(ownSourceIds);
            for (JsonNode fact : issue.get("confirmedFacts")) {
                for (JsonNode ref : fact.get("sourceIds")) {
                    if (!ownSourceIds.contains(ref.asText())) {
                        throw new IssueImportException(Code.FACT_SOURCE_REFERENCE_INVALID,
                                "issueId " + issueId + " 의 사실이 없는 출처를 참조합니다: " + ref.asText());
                    }
                }
            }
        }

        if (!manifestSources.keySet().equals(issueSourceIds)) {
            throw new IssueImportException(Code.SOURCE_REFERENCE_MISMATCH,
                    "manifest.sourceReferences와 이슈 출처 집합이 다릅니다. manifest=" + manifestSources.keySet() + " issues=" + issueSourceIds);
        }
    }

    /**
     * ISO 8601 시각 문자열을 같은 순간인지로 비교한다 ("...Z"와 "+00:00" 표기 차이는 허용).
     * 어느 쪽이든 파싱이 안 되면 통과시키지 않고 지정한 코드로 거절한다 — 뒤 단계(적재)의 파싱이 대신 터지지 않게.
     */
    private static boolean sameInstant(String a, String b, Code onUnparsable, String field) {
        try {
            return OffsetDateTime.parse(a).toInstant().equals(OffsetDateTime.parse(b).toInstant());
        } catch (DateTimeParseException e) {
            throw new IssueImportException(onUnparsable,
                    field + " 시각을 ISO 8601(시간대 포함)로 해석할 수 없습니다: " + a + " / " + b, e);
        }
    }

    private static boolean sameSourceMeta(String field, String expected, String actual) {
        if (expected == null || actual == null) {
            return expected == null && actual == null;
        }
        return "publishedAt".equals(field)
                ? sameInstant(expected, actual, Code.SOURCE_REFERENCE_MISMATCH, "sources[].publishedAt")
                : expected.equals(actual);
    }

    /**
     * The service returns source URLs to browsers in API v11, so it independently enforces the
     * data pipeline's public-link boundary instead of trusting a producer-side check alone.
     */
    private static void validatePublicSourceUrl(String value, long issueId, String sourceId) {
        final URI uri;
        try {
            uri = new URI(value);
        } catch (URISyntaxException e) {
            throw new IssueImportException(Code.UNSAFE_SOURCE_URL,
                    "issueId " + issueId + " 출처 " + sourceId + " URL 형식이 안전하지 않습니다", e);
        }
        if (!("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                || uri.getHost() == null || uri.getUserInfo() != null) {
            throw new IssueImportException(Code.UNSAFE_SOURCE_URL,
                    "issueId " + issueId + " 출처 " + sourceId + " URL은 인증 정보 없는 http/https여야 합니다");
        }
        String rawQuery = uri.getRawQuery();
        if (rawQuery == null || rawQuery.isBlank()) {
            return;
        }
        try {
            for (String parameter : rawQuery.split("[&;]")) {
                String rawKey = parameter.substring(0, parameter.indexOf('=') >= 0 ? parameter.indexOf('=') : parameter.length());
                String key = URLDecoder.decode(rawKey, StandardCharsets.UTF_8).toLowerCase(java.util.Locale.ROOT);
                if (SECRET_QUERY_PARAMETERS.contains(key)) {
                    throw new IssueImportException(Code.SECRET_QUERY_PARAMETER,
                            "issueId " + issueId + " 출처 " + sourceId + " URL에 비밀 쿼리 파라미터가 있습니다");
                }
            }
        } catch (IllegalArgumentException e) {
            throw new IssueImportException(Code.UNSAFE_SOURCE_URL,
                    "issueId " + issueId + " 출처 " + sourceId + " URL 쿼리를 해석할 수 없습니다", e);
        }
    }
}

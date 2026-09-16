package com.classet.issue.importer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.IssueDatasetStatus;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.entity.IssueImportAttempt;
import com.classet.issue.importer.IssueImportException.Code;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import com.classet.issue.repository.IssueImportAttemptRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

/**
 * 반입기 P0 동작 (API v8 9.5, 계획서 v3.4 12.1의 1~5·13·15): 정상 반입, 전체 롤백, 같은 바이트 no-op,
 * 다른 바이트 충돌, 활성화 단일성. 트랜잭션 분리(감사 기록)를 검증하므로 테스트 자체는 트랜잭션을 열지 않고
 * 매 테스트 후 테이블을 비운다.
 */
@ActiveProfiles("prod")
@SpringBootTest
@Testcontainers
class IssueImportIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17")
            .withDatabaseName("classet_issue_import_test")
            .withUsername("bootstrap_admin")
            .withPassword("ephemeral-admin-password")
            .withEnv("APP_DB_USER", "classet_app")
            .withEnv("APP_DB_PASSWORD", "ephemeral-app-password")
            .withCopyFileToContainer(
                    MountableFile.forHostPath(Path.of("..", "Infra", "db", "init", "01-app-role.sh"), 0744),
                    "/docker-entrypoint-initdb.d/01-app-role.sh");

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("app.database.name", postgres::getDatabaseName);
        registry.add("app.database.username", () -> "classet_app");
        registry.add("app.database.password", () -> "ephemeral-app-password");
        registry.add("classet.jwt.secret", () -> "test-jwt-secret-value-with-at-least-32-bytes");
        registry.add("classet.jwt.access-seconds", () -> 1800L);
    }

    @TempDir
    Path temp;

    @Autowired
    private IssueImportService importService;

    @Autowired
    private IssueActivationService activationService;

    @Autowired
    private IssueDatasetVersionRepository versions;

    @Autowired
    private EconomicIssueRepository issues;

    @Autowired
    private IssueImportAttemptRepository attempts;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ObjectMapper objectMapper;

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM economic_issue");
        jdbc.update("DELETE FROM issue_dataset_version");
        jdbc.update("DELETE FROM issue_import_attempt");
    }

    @Test
    void 유효한_픽스처_묶음은_한_트랜잭션으로_반입되고_EQUITY는_STOCK으로_저장된다() throws Exception {
        Path bundle = BundleFixtures.fixtureV2(temp.resolve("v2"));

        IssueImportService.ImportResult result = importService.importBundle(bundle, true);

        assertThat(result.status()).isEqualTo(IssueImportAttempt.Status.IMPORTED);
        IssueDatasetVersion v = versions.findByDatasetKindAndDatasetVersion("ECONOMIC_ISSUES", "fixture-handoff.v2").orElseThrow();
        assertThat(v.getStatus()).isEqualTo(IssueDatasetStatus.IMPORTED);
        assertThat(v.isSynthetic()).isTrue();
        assertThat(v.getIssueCount()).isEqualTo(3);
        assertThat(v.getCoverageStartDate()).isEqualTo(LocalDate.of(2025, 9, 1));
        assertThat(v.getCoverageEndDate()).isEqualTo(LocalDate.of(2025, 9, 3));
        assertThat(v.getManifestSha256()).hasSize(64);
        assertThat(objectMapper.readTree(v.getManifestJson()).get("datasetVersion").asText()).isEqualTo("fixture-handoff.v2");

        List<EconomicIssue> rows = issues.findByIdDatasetVersionIdOrderByIdIssueIdAsc(v.getId());
        assertThat(rows).hasSize(3);
        EconomicIssue first = rows.get(0);
        assertThat(first.getId().getIssueId()).isEqualTo(1L);
        assertThat(first.getPublicationStatus()).isEqualTo("PUBLISHED");
        assertThat(first.getVerificationMethod()).isEqualTo("AUTOMATED_EVIDENCE_CHECK");
        assertThat(first.getScore()).isEqualByComparingTo("0.94");
        // v8 9.5: 배열 필드는 각각 JSONB 컬럼. 출처는 같은 행의 sources 배열(별도 테이블 없음)
        assertThat(objectMapper.readTree(first.getRelatedAssets())).extracting(JsonNode::asText)
                .containsExactly("STOCK", "BOND", "GOLD", "CASH");
        assertThat(objectMapper.readTree(first.getPossibleImpactPaths()).get(0).get("relatedAssets").get(0).asText()).isEqualTo("STOCK");
        JsonNode sources = objectMapper.readTree(first.getSources());
        assertThat(sources.get(0).get("sourceId").asText()).isEqualTo("FIXTURE-SOURCE-1");
        assertThat(sources.get(0).get("url").asText()).startsWith("https://");
        assertThat(objectMapper.readTree(first.getConfirmedFacts()).get(0).get("sourceIds").get(0).asText()).isEqualTo("FIXTURE-SOURCE-1");
        assertThat(objectMapper.readTree(first.getMacroVariables()).isArray()).isTrue();
        assertThat(objectMapper.readTree(first.getUncertainties()).isArray()).isTrue();

        // 원본 JSON에는 여전히 EQUITY. DB에는 API 표기 STOCK
        String rawIssues = java.nio.file.Files.readString(bundle.resolve("issues.json"));
        assertThat(rawIssues).contains("EQUITY").doesNotContain("\"STOCK\"");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM economic_issue WHERE related_assets::text LIKE '%EQUITY%' "
                + "OR possible_impact_paths::text LIKE '%EQUITY%'", Integer.class)).isZero();

        List<IssueImportAttempt> log = attempts.findByDatasetVersionOrderByStartedAtAsc("fixture-handoff.v2");
        assertThat(log).hasSize(1);
        assertThat(log.get(0).getAttemptStatus()).isEqualTo(IssueImportAttempt.Status.IMPORTED);
    }

    @Test
    void 같은_버전_같은_바이트_재시도는_noop이고_다른_바이트는_IMMUTABLE_VERSION_CONFLICT다() {
        Path bundle = BundleFixtures.fixtureV2(temp.resolve("v2"));
        importService.importBundle(bundle, true);

        IssueImportService.ImportResult retry = importService.importBundle(bundle, true);
        assertThat(retry.status()).isEqualTo(IssueImportAttempt.Status.NOOP);
        assertThat(versions.count()).isEqualTo(1);
        assertThat(issues.count()).isEqualTo(3);

        Path tampered = BundleFixtures.derived(temp.resolve("v2-tampered"), null,
                is -> ((ObjectNode) is.get("issues").get(0)).put("title", "내용이 바뀐 같은 버전"));
        assertThatThrownBy(() -> importService.importBundle(tampered, true))
                .isInstanceOf(IssueImportException.class)
                .extracting(e -> ((IssueImportException) e).code())
                .isEqualTo(Code.IMMUTABLE_VERSION_CONFLICT);

        // 기존 반입 내용은 그대로
        assertThat(versions.count()).isEqualTo(1);
        assertThat(issues.count()).isEqualTo(3);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM economic_issue WHERE title = '내용이 바뀐 같은 버전'", Integer.class)).isZero();

        List<IssueImportAttempt> log = attempts.findByDatasetVersionOrderByStartedAtAsc("fixture-handoff.v2");
        assertThat(log).extracting(IssueImportAttempt::getAttemptStatus)
                .containsExactly(IssueImportAttempt.Status.IMPORTED, IssueImportAttempt.Status.NOOP, IssueImportAttempt.Status.FAILED);
        assertThat(log.get(2).getOutcomeCode()).isEqualTo("IMMUTABLE_VERSION_CONFLICT");
    }

    @Test
    void 검증_실패는_아무것도_저장하지_않고_시도_기록만_남긴다() {
        // manifest.sha256 불일치
        Path badChecksum = BundleFixtures.write(temp.resolve("bad-sum"),
                BundleFixtures.readJson(BundleFixtures.AI_FIXTURE_V2.resolve("manifest.json")),
                BundleFixtures.readJson(BundleFixtures.AI_FIXTURE_V2.resolve("issues.json")), false);
        expectFailure(badChecksum, true, Code.MANIFEST_CHECKSUM_MISMATCH);

        // synthetic 거절(운영 기본)
        expectFailure(BundleFixtures.fixtureV2(temp.resolve("synthetic")), false, Code.SYNTHETIC_REJECTED);

        // 플래그만 false로 바꿔도 SYNTHETIC_FIXTURE 분류를 숨길 수 없다
        Path disguisedSynthetic = BundleFixtures.derived(temp.resolve("disguised-synthetic"),
                m -> m.put("synthetic", false), null);
        expectFailure(disguisedSynthetic, false, Code.SYNTHETIC_REJECTED);

        // 완전한 coverage 주장은 GDELT 수집일 때만 허용한다
        Path invalidCoverageClaim = BundleFixtures.derived(temp.resolve("coverage-claim"), m -> {
            m.put("synthetic", false);
            ObjectNode coverage = (ObjectNode) m.get("coverage");
            coverage.put("discoveryMethod", "CURATED_WEB_SEARCH");
            coverage.put("complete", true);
        }, null);
        expectFailure(invalidCoverageClaim, false, Code.COVERAGE_INVALID);

        // 사건 기간이 coverage 밖
        Path outside = BundleFixtures.derived(temp.resolve("outside"), null,
                is -> ((ObjectNode) is.get("issues").get(2)).put("eventEndDate", "2025-09-04"));
        expectFailure(outside, true, Code.EVENT_OUTSIDE_COVERAGE);

        // 스키마 위반: 허용되지 않은 자산 코드(STOCK은 API 표기라 입력으로 거절)
        Path stockCode = BundleFixtures.derived(temp.resolve("stock-code"), null,
                is -> ((com.fasterxml.jackson.databind.node.ArrayNode) is.get("issues").get(0).get("relatedAssets")).set(0, is.textNode("STOCK")));
        expectFailure(stockCode, true, Code.ISSUES_SCHEMA_INVALID);

        // 버전 불일치
        Path versionMismatch = BundleFixtures.derived(temp.resolve("ver"), null,
                is -> is.put("issueDataVersion", "fixture-handoff.v9"));
        expectFailure(versionMismatch, true, Code.VERSION_MISMATCH);

        // generatedAt 불일치 (HANDOFF_CONTRACT 4절 5단계)
        Path generatedAtMismatch = BundleFixtures.derived(temp.resolve("gen-at"), null,
                is -> is.put("generatedAt", "2025-09-05T00:00:00Z"));
        expectFailure(generatedAtMismatch, true, Code.GENERATED_AT_MISMATCH);

        // 출처 메타 불일치: manifest.sourceReferences의 publisher가 이슈 출처와 다름 (ID 집합은 같음)
        Path sourceMetaMismatch = BundleFixtures.derived(temp.resolve("src-meta"),
                m -> ((ObjectNode) m.get("sourceReferences").get(0)).put("publisher", "다른 기관"), null);
        expectFailure(sourceMetaMismatch, true, Code.SOURCE_REFERENCE_MISMATCH);

        // manifest.sourceReferences에 같은 sourceId가 다른 메타로 두 번 (객체 단위 uniqueItems는 통과) → 거절
        Path duplicateSourceRef = BundleFixtures.derived(temp.resolve("dup-src"), m -> {
            ObjectNode dup = m.get("sourceReferences").get(0).deepCopy();
            dup.put("publisher", "모순된 기관");
            ((com.fasterxml.jackson.databind.node.ArrayNode) m.get("sourceReferences")).add(dup);
        }, null);
        expectFailure(duplicateSourceRef, true, Code.SOURCE_REFERENCE_MISMATCH);

        // 세 파일이 아닌 디렉터리
        Path extra = BundleFixtures.fixtureV2(temp.resolve("extra"));
        try {
            java.nio.file.Files.writeString(extra.resolve("README.txt"), "x");
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
        expectFailure(extra, true, Code.BUNDLE_LAYOUT_INVALID);

        // v1 픽스처(구 스키마)
        expectFailure(BundleFixtures.copyNormalized(BundleFixtures.AI_FIXTURE_V1, temp.resolve("v1")), true,
                Code.MANIFEST_SCHEMA_INVALID);

        assertThat(versions.count()).isZero();
        assertThat(issues.count()).isZero();
        assertThat(attempts.count()).isEqualTo(12);
        assertThat(attempts.findAll()).allSatisfy(a -> assertThat(a.getAttemptStatus()).isEqualTo(IssueImportAttempt.Status.FAILED));
        assertThat(attempts.findByDatasetVersionOrderByStartedAtAsc("fixture-handoff.v2"))
                .as("manifest 검증 뒤 실패한 시도에는 데이터셋 식별자가 남아야 한다")
                .isNotEmpty()
                .allSatisfy(a -> {
                    assertThat(a.getDatasetKind()).isEqualTo("ECONOMIC_ISSUES");
                    assertThat(a.getDatasetVersion()).isEqualTo("fixture-handoff.v2");
                });
    }

    @Test
    void 공개_출처_URL은_Spring_반입_경계에서도_안전해야_한다() {
        Path unsafeScheme = BundleFixtures.derived(temp.resolve("unsafe-scheme"), null,
                is -> ((ObjectNode) is.get("issues").get(0).get("sources").get(0))
                        .put("url", "javascript:alert(1)"));
        expectFailure(unsafeScheme, true, Code.UNSAFE_SOURCE_URL);

        Path secretParameter = BundleFixtures.derived(temp.resolve("secret-parameter"), null,
                is -> ((ObjectNode) is.get("issues").get(0).get("sources").get(0))
                        .put("url", "https://example.org/article?api_key=should-not-be-public"));
        expectFailure(secretParameter, true, Code.SECRET_QUERY_PARAMETER);

        assertThat(versions.count()).isZero();
        assertThat(issues.count()).isZero();
    }

    @Test
    void 활성화는_한_트랜잭션에서_이전_활성을_대체하고_활성_버전은_항상_하나다() {
        importService.importBundle(BundleFixtures.fixtureV2(temp.resolve("v2")), true);
        Path v3 = BundleFixtures.derived(temp.resolve("v3"),
                m -> m.put("datasetVersion", "fixture-handoff.v3"),
                is -> is.put("issueDataVersion", "fixture-handoff.v3"));
        importService.importBundle(v3, true);
        assertThat(versions.findActiveEconomicIssues()).isEmpty();

        IssueDatasetVersion active2 = activationService.activate("fixture-handoff.v2");
        assertThat(active2.getStatus()).isEqualTo(IssueDatasetStatus.ACTIVE);
        assertThat(active2.getActivatedAt()).isNotNull();
        assertThat(versions.findActiveEconomicIssues().map(IssueDatasetVersion::getDatasetVersion)).contains("fixture-handoff.v2");

        // 재활성화는 변화 없음
        assertThat(activationService.activate("fixture-handoff.v2").getStatus()).isEqualTo(IssueDatasetStatus.ACTIVE);

        IssueDatasetVersion active3 = activationService.activate("fixture-handoff.v3");
        assertThat(active3.getStatus()).isEqualTo(IssueDatasetStatus.ACTIVE);
        IssueDatasetVersion superseded = versions.findByDatasetKindAndDatasetVersion("ECONOMIC_ISSUES", "fixture-handoff.v2").orElseThrow();
        assertThat(superseded.getStatus()).isEqualTo(IssueDatasetStatus.SUPERSEDED);
        assertThat(superseded.getSupersededAt()).isNotNull();
        assertThat(issues.countByIdDatasetVersionId(superseded.getId())).as("이전 버전 이슈는 삭제하지 않는다").isEqualTo(3);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM issue_dataset_version WHERE status = 'ACTIVE'", Integer.class)).isEqualTo(1);

        // DB 최종 방어선: 두 번째 ACTIVE는 부분 유니크 인덱스가 거절한다
        assertThatThrownBy(() -> jdbc.update(
                "UPDATE issue_dataset_version SET status = 'ACTIVE' WHERE dataset_version = 'fixture-handoff.v2'"))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> activationService.activate("never-imported"))
                .isInstanceOf(IssueImportException.class)
                .extracting(e -> ((IssueImportException) e).code())
                .isEqualTo(Code.VERSION_NOT_FOUND);

        // 되돌리기: SUPERSEDED였던 v2를 다시 활성화할 수 있어야 잘못된 활성화를 복구할 수 있다
        IssueDatasetVersion rolledBack = activationService.activate("fixture-handoff.v2");
        assertThat(rolledBack.getStatus()).isEqualTo(IssueDatasetStatus.ACTIVE);
        assertThat(rolledBack.getSupersededAt()).isNull();
        assertThat(versions.findByDatasetKindAndDatasetVersion("ECONOMIC_ISSUES", "fixture-handoff.v3").orElseThrow().getStatus())
                .isEqualTo(IssueDatasetStatus.SUPERSEDED);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM issue_dataset_version WHERE status = 'ACTIVE'", Integer.class)).isEqualTo(1);

        // 활성화 명령도 감사 기록에 남는다: v2 활성 → v2 재활성(ALREADY_ACTIVE) → v3 활성 → 없는 버전 실패 → v2 복구
        List<IssueImportAttempt> log = attempts.findAll().stream()
                .filter(a -> a.getAttemptStatus() != IssueImportAttempt.Status.IMPORTED)
                .sorted(java.util.Comparator.comparing(IssueImportAttempt::getId)).toList();
        assertThat(log).extracting(IssueImportAttempt::getOutcomeCode)
                .containsExactly("ACTIVATED", "ALREADY_ACTIVE", "ACTIVATED", "VERSION_NOT_FOUND", "ACTIVATED");
        assertThat(log.get(3).getAttemptStatus()).isEqualTo(IssueImportAttempt.Status.FAILED);
        assertThat(log.get(3).getDatasetVersion()).isEqualTo("never-imported");
    }

    @Test
    void generatedAt은_표기가_달라도_같은_순간이면_일치로_본다() {
        // manifest는 +00:00, issues는 Z(소문자 표기 포함). 같은 순간이므로 반입돼야 한다
        Path bundle = BundleFixtures.derived(temp.resolve("ts-notation"),
                m -> m.put("generatedAt", "2025-09-04T09:00:00+09:00"),
                is -> is.put("generatedAt", "2025-09-04t00:00:00z"));

        assertThat(importService.importBundle(bundle, true).status()).isEqualTo(IssueImportAttempt.Status.IMPORTED);
    }

    @Test
    void score는_반올림_없이_전달값_그대로_보존된다() {
        Path bundle = BundleFixtures.derived(temp.resolve("score"),
                m -> m.put("datasetVersion", "fixture-handoff.score"),
                is -> {
                    is.put("issueDataVersion", "fixture-handoff.score");
                    // double(약 17자리)로는 구분되지 않는 두 값. BigDecimal 파싱이어야 순서가 보존된다
                    ((ObjectNode) is.get("issues").get(0)).put("score", new java.math.BigDecimal("0.94000000000000000002"));
                    ((ObjectNode) is.get("issues").get(1)).put("score", new java.math.BigDecimal("0.94000000000000000001"));
                });
        importService.importBundle(bundle, true);
        Long versionId = versions.findByDatasetKindAndDatasetVersion("ECONOMIC_ISSUES", "fixture-handoff.score").orElseThrow().getId();

        List<EconomicIssue> rows = issues.findByIdDatasetVersionIdOrderByIdIssueIdAsc(versionId);
        assertThat(rows.get(0).getScore()).isEqualByComparingTo("0.94000000000000000002");
        assertThat(rows.get(1).getScore()).isEqualByComparingTo("0.94000000000000000001");
        // 반올림·double 경유로 동률이 되면 정렬(score 내림차순)이 흔들린다 — 그대로 보존돼야 순서가 결정적이다
        assertThat(rows.get(0).getScore()).isGreaterThan(rows.get(1).getScore());
        assertThat(jdbc.queryForObject(
                "SELECT score::text FROM economic_issue WHERE dataset_version_id = ? AND issue_id = 1", String.class, versionId))
                .isEqualTo("0.94000000000000000002");
    }

    @Test
    void 동시_활성화는_잠금으로_직렬화되어_둘_다_성공하고_활성은_하나만_남는다() throws Exception {
        importService.importBundle(BundleFixtures.fixtureV2(temp.resolve("v2")), true);
        importService.importBundle(BundleFixtures.derived(temp.resolve("v3"),
                m -> m.put("datasetVersion", "fixture-handoff.v3"),
                is -> is.put("issueDataVersion", "fixture-handoff.v3")), true);

        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
        java.util.List<java.util.concurrent.Future<IssueDatasetVersion>> futures = new java.util.ArrayList<>();
        for (String v : List.of("fixture-handoff.v2", "fixture-handoff.v3")) {
            futures.add(pool.submit(() -> {
                start.await();
                return activationService.activate(v);
            }));
        }
        start.countDown();
        for (var f : futures) {
            assertThat(f.get(30, java.util.concurrent.TimeUnit.SECONDS).getStatus())
                    .as("잠금 없이는 둘째 활성화가 부분 유니크 인덱스 위반으로 실패한다")
                    .isEqualTo(IssueDatasetStatus.ACTIVE);
        }
        pool.shutdown();

        assertThat(jdbc.queryForObject("SELECT count(*) FROM issue_dataset_version WHERE status = 'ACTIVE'", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM issue_dataset_version WHERE status = 'SUPERSEDED'", Integer.class)).isEqualTo(1);
        assertThat(versions.findActiveEconomicIssues()).isPresent();
    }

    @Test
    void 구간_겹침_조회는_고정_버전의_게시_이슈만_돌려준다() {
        importService.importBundle(BundleFixtures.fixtureV2(temp.resolve("v2")), true);
        Long versionId = versions.findByDatasetKindAndDatasetVersion("ECONOMIC_ISSUES", "fixture-handoff.v2").orElseThrow().getId();

        // 픽스처: 9/1, 9/2, 9/3 하루짜리 사건 3건
        assertThat(issues.findPublishedOverlapping(versionId, LocalDate.of(2025, 9, 2), LocalDate.of(2025, 9, 3)))
                .extracting(i -> i.getId().getIssueId()).containsExactly(2L, 3L);
        assertThat(issues.findPublishedOverlapping(versionId, LocalDate.of(2025, 8, 1), LocalDate.of(2025, 8, 31))).isEmpty();
        assertThat(issues.findPublishedOverlapping(versionId + 1, LocalDate.of(2025, 9, 1), LocalDate.of(2025, 9, 3))).isEmpty();
    }

    private void expectFailure(Path bundle, boolean allowSynthetic, Code expected) {
        assertThatThrownBy(() -> importService.importBundle(bundle, allowSynthetic))
                .as(bundle.getFileName().toString())
                .isInstanceOf(IssueImportException.class)
                .extracting(e -> ((IssueImportException) e).code())
                .isEqualTo(expected);
    }
}

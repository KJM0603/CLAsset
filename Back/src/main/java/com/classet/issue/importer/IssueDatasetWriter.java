package com.classet.issue.importer;

import com.classet.issue.entity.EconomicIssue;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.importer.IssueImportException.Code;
import com.classet.issue.repository.EconomicIssueRepository;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 검증된 묶음을 한 트랜잭션으로 적재한다 (v8 9.5 2·3항). 예외가 나면 버전·이슈 전부 롤백된다.
 *
 * <p>같은 (kind, version)이 이미 있으면 바이트 비교로 판정한다. 두 해시가 모두 같으면 성공한 재시도(NOOP),
 * 하나라도 다르면 {@code IMMUTABLE_VERSION_CONFLICT}. 한 번 배포된 버전의 내용은 바뀔 수 없다.
 * 동시에 두 반입이 같은 새 버전을 넣으려 하면 늦은 쪽은 유니크 제약에 걸리는데, 그 경우 호출자가
 * {@link #classifyExisting}로 다시 판정한다(여전히 NOOP 또는 충돌).
 */
@Component
public class IssueDatasetWriter {

    /** 적재 결과 */
    public enum Outcome {
        IMPORTED,
        NOOP
    }

    public record Written(Outcome outcome, IssueDatasetVersion version) {
    }

    private final IssueDatasetVersionRepository versions;
    private final EconomicIssueRepository issues;
    private final IssuePayloadMapper mapper;

    public IssueDatasetWriter(IssueDatasetVersionRepository versions, EconomicIssueRepository issues,
                              IssuePayloadMapper mapper) {
        this.versions = versions;
        this.issues = issues;
        this.mapper = mapper;
    }

    @Transactional
    public Written write(ParsedBundle bundle, Instant now) {
        Optional<IssueDatasetVersion> existing =
                versions.findByDatasetKindAndDatasetVersion(bundle.datasetKind(), bundle.datasetVersion());
        if (existing.isPresent()) {
            return classify(existing.get(), bundle);
        }

        JsonNode m = bundle.manifest();
        JsonNode coverage = m.get("coverage");
        IssueDatasetVersion version = new IssueDatasetVersion(
                bundle.datasetKind(),
                bundle.datasetVersion(),
                m.get("schemaVersion").asText(),
                OffsetDateTime.parse(m.get("generatedAt").asText()).toInstant(),
                bundle.coverageStart(),
                bundle.coverageEnd(),
                coverage.get("complete").asBoolean(),
                coverage.get("discoveryMethod").asText(),
                bundle.synthetic(),
                bundle.issueNodes().size(),
                bundle.manifestSha256(),
                bundle.issuesSha256(),
                m.get("producer").get("policyVersion").asText(),
                bundle.manifestJson(),
                now);
        version = versions.saveAndFlush(version);

        List<EconomicIssue> rows = new ArrayList<>(bundle.issueNodes().size());
        for (JsonNode issue : bundle.issueNodes()) {
            rows.add(mapper.toEntity(version.getId(), issue));
        }
        issues.saveAll(rows); // Persistable.isNew()=true → merge 없이 persist
        issues.flush();
        return new Written(Outcome.IMPORTED, version);
    }

    /**
     * 유니크 제약 위반으로 적재가 실패한 뒤 호출한다: 누군가 먼저 같은 버전을 넣었으니 그 행과 바이트를 비교한다.
     *
     * @throws IssueImportException {@code IMMUTABLE_VERSION_CONFLICT} 바이트가 다를 때, {@code PERSISTENCE_FAILED} 행이 없을 때
     */
    @Transactional(readOnly = true)
    public Written classifyExisting(ParsedBundle bundle) {
        IssueDatasetVersion existing = versions.findByDatasetKindAndDatasetVersion(bundle.datasetKind(), bundle.datasetVersion())
                .orElseThrow(() -> new IssueImportException(Code.PERSISTENCE_FAILED,
                        "유니크 제약 위반 뒤 재조회했지만 버전 행이 없습니다: " + bundle.datasetVersion()));
        return classify(existing, bundle);
    }

    private static Written classify(IssueDatasetVersion v, ParsedBundle bundle) {
        if (v.getManifestSha256().equals(bundle.manifestSha256()) && v.getIssuesSha256().equals(bundle.issuesSha256())) {
            return new Written(Outcome.NOOP, v);
        }
        throw new IssueImportException(Code.IMMUTABLE_VERSION_CONFLICT,
                "버전 " + bundle.datasetVersion() + "은 이미 다른 내용으로 반입돼 있습니다. 기존 manifest="
                        + v.getManifestSha256() + " issues=" + v.getIssuesSha256()
                        + ", 요청 manifest=" + bundle.manifestSha256() + " issues=" + bundle.issuesSha256()
                        + ". 새 내용은 새 버전으로 발행해야 합니다");
    }
}

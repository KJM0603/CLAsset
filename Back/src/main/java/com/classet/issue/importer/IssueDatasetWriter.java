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
 * 검증된 묶음을 한 트랜잭션으로 적재한다 (9.5 2·3항). 예외가 나면 버전·이슈 전부 롤백된다.
 *
 * <p>같은 (kind, version)이 이미 있으면 바이트 비교로 판정한다. 두 해시가 모두 같으면 성공한 재시도(NOOP),
 * 하나라도 다르면 {@code IMMUTABLE_VERSION_CONFLICT}. 한 번 배포된 버전의 내용은 바뀔 수 없다.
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
            IssueDatasetVersion v = existing.get();
            if (v.getManifestSha256().equals(bundle.manifestSha256()) && v.getIssuesSha256().equals(bundle.issuesSha256())) {
                return new Written(Outcome.NOOP, v);
            }
            throw new IssueImportException(Code.IMMUTABLE_VERSION_CONFLICT,
                    "버전 " + bundle.datasetVersion() + "은 이미 다른 내용으로 반입돼 있습니다. 기존 manifest="
                            + v.getManifestSha256() + " issues=" + v.getIssuesSha256()
                            + ", 요청 manifest=" + bundle.manifestSha256() + " issues=" + bundle.issuesSha256()
                            + ". 새 내용은 새 버전으로 발행해야 합니다");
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
        issues.saveAll(rows);
        issues.flush();

        long stored = issues.countByIdDatasetVersionId(version.getId());
        if (stored != bundle.issueNodes().size()) {
            throw new IssueImportException(Code.PERSISTENCE_FAILED,
                    "적재 건수(" + stored + ")가 묶음 건수(" + bundle.issueNodes().size() + ")와 다릅니다");
        }
        return new Written(Outcome.IMPORTED, version);
    }
}

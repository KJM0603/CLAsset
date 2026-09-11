package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetStatus;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.importer.IssueImportException.Code;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 활성 전환의 트랜잭션 본체 (v8 9.5 4항). 데이터셋 종류 단위 PostgreSQL advisory transaction lock으로 직렬화하고,
 * 기존 ACTIVE→SUPERSEDED와 대상→ACTIVE를 한 트랜잭션에서 수행한다. 종류별 잠금이라 기존 ACTIVE가 없는
 * 최초 활성화도 보호하며, 부분 유니크 인덱스는 잠금이 우회됐을 때의 최종 방어선이다.
 *
 * <p>대상은 IMPORTED뿐 아니라 SUPERSEDED도 될 수 있다 — 잘못된 버전을 활성화한 뒤 이전 버전으로 되돌리는 경로다.
 * 감사 기록은 이 트랜잭션 밖({@link IssueActivationService})에서 결과가 확정된 뒤 남긴다.
 */
@Component
public class IssueDatasetActivator {

    /** 종류 문자열의 해시를 키로 쓰는 트랜잭션 범위 advisory lock. 커밋·롤백 시 자동 해제 */
    static final String LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtext(?))";

    /** 활성화 결과 */
    public record Activated(IssueDatasetVersion version, boolean changed, String previousVersion) {
    }

    private final IssueDatasetVersionRepository versions;
    private final JdbcTemplate jdbc;

    public IssueDatasetActivator(IssueDatasetVersionRepository versions, JdbcTemplate jdbc) {
        this.versions = versions;
        this.jdbc = jdbc;
    }

    @Transactional
    public Activated activate(String datasetKind, String datasetVersion, Instant now) {
        // 같은 종류의 활성 전환을 한 번에 하나만. 잠금을 얻은 뒤에 읽어야 직전 전환 결과가 보인다
        jdbc.queryForObject(LOCK_SQL, Object.class, "issue-activation:" + datasetKind);

        IssueDatasetVersion target = versions.findByDatasetKindAndDatasetVersion(datasetKind, datasetVersion)
                .orElseThrow(() -> new IssueImportException(Code.VERSION_NOT_FOUND,
                        "반입되지 않은 버전입니다: " + datasetKind + "/" + datasetVersion));
        if (target.getStatus() == IssueDatasetStatus.ACTIVE) {
            return new Activated(target, false, datasetVersion);
        }

        Optional<IssueDatasetVersion> current = versions.findByDatasetKindAndStatus(datasetKind, IssueDatasetStatus.ACTIVE);
        current.ifPresent(v -> v.supersede(now));
        versions.flush(); // 부분 유니크 인덱스 때문에 대체를 먼저 반영한 뒤 활성화한다
        target.activate(now);
        versions.flush();
        return new Activated(target, true, current.map(IssueDatasetVersion::getDatasetVersion).orElse(null));
    }
}

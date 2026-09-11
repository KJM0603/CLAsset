package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetStatus;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.importer.IssueImportException.Code;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import java.time.Instant;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 반입 완료 버전을 활성화한다 (API v7.1 9.5 4항). 한 트랜잭션에서 기존 ACTIVE를 SUPERSEDED로 바꾸고 대상을 ACTIVE로 올린다.
 *
 * <p>활성 전환은 데이터셋 종류 단위 PostgreSQL advisory transaction lock으로 직렬화한다. 종류별로 항상 잡을 수 있는
 * 잠금이라 기존 ACTIVE가 없는 최초 활성화도 보호한다. 부분 유니크 인덱스는 잠금이 우회됐을 때의 최종 방어선이다.
 * 실패하면 전부 롤백돼 기존 활성 버전이 그대로 남고, 이전 버전 행은 과거 Result가 참조하므로 삭제하지 않는다.
 */
@Service
public class IssueActivationService {

    private static final Logger log = LoggerFactory.getLogger(IssueActivationService.class);

    /** 종류 문자열의 해시를 키로 쓰는 트랜잭션 범위 advisory lock. 커밋·롤백 시 자동 해제 */
    static final String LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtext(?))";

    private final IssueDatasetVersionRepository versions;
    private final JdbcTemplate jdbc;

    public IssueActivationService(IssueDatasetVersionRepository versions, JdbcTemplate jdbc) {
        this.versions = versions;
        this.jdbc = jdbc;
    }

    /**
     * @return 활성화된 버전. 이미 활성이면 변경 없이 그대로 반환
     * @throws IssueImportException {@code VERSION_NOT_FOUND}
     */
    @Transactional
    public IssueDatasetVersion activate(String datasetVersion) {
        return activate(IssueDatasetVersion.KIND_ECONOMIC_ISSUES, datasetVersion, Instant.now());
    }

    @Transactional
    public IssueDatasetVersion activate(String datasetKind, String datasetVersion, Instant now) {
        // 같은 종류의 활성 전환을 한 번에 하나만. 잠금을 얻은 뒤에 읽어야 직전 전환 결과가 보인다
        jdbc.queryForObject(LOCK_SQL, Object.class, "issue-activation:" + datasetKind);

        IssueDatasetVersion target = versions.findByDatasetKindAndDatasetVersion(datasetKind, datasetVersion)
                .orElseThrow(() -> new IssueImportException(Code.VERSION_NOT_FOUND,
                        "반입되지 않은 버전입니다: " + datasetKind + "/" + datasetVersion));
        if (target.getStatus() == IssueDatasetStatus.ACTIVE) {
            log.info("[issue-activate] {} 이미 활성", datasetVersion);
            return target;
        }

        Optional<IssueDatasetVersion> current = versions.findByDatasetKindAndStatus(datasetKind, IssueDatasetStatus.ACTIVE);
        current.ifPresent(v -> v.supersede(now));
        versions.flush(); // 부분 유니크 인덱스 때문에 대체를 먼저 반영한 뒤 활성화한다
        target.activate(now);
        versions.flush();
        log.info("[issue-activate] {} ACTIVE (이전: {})", datasetVersion,
                current.map(IssueDatasetVersion::getDatasetVersion).orElse("없음"));
        return target;
    }
}

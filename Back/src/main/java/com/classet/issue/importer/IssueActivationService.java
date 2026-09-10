package com.classet.issue.importer;

import com.classet.issue.entity.IssueDatasetStatus;
import com.classet.issue.entity.IssueDatasetVersion;
import com.classet.issue.importer.IssueImportException.Code;
import com.classet.issue.repository.IssueDatasetVersionRepository;
import java.time.Instant;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 반입 완료 버전을 활성화한다 (9.5 4항). 한 트랜잭션에서 기존 ACTIVE를 SUPERSEDED로 바꾸고 대상을 ACTIVE로 올린다.
 * 실패하면 둘 다 롤백돼 기존 활성 버전이 그대로 남는다. 부분 유니크 인덱스가 동시 활성화를 막는 마지막 방어선이다.
 * 이전 버전 행은 과거 Result가 참조하므로 삭제하지 않는다.
 */
@Service
public class IssueActivationService {

    private static final Logger log = LoggerFactory.getLogger(IssueActivationService.class);

    private final IssueDatasetVersionRepository versions;

    public IssueActivationService(IssueDatasetVersionRepository versions) {
        this.versions = versions;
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

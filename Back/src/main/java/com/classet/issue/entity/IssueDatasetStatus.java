package com.classet.issue.entity;

/** 이슈 데이터셋 버전 상태 (V6 ck_issue_dataset_version_status) */
public enum IssueDatasetStatus {
    /** 적재 완료, 아직 활성 아님 */
    IMPORTED,
    /** 현재 활성. 종류별 한 시점에 하나 */
    ACTIVE,
    /** 다른 버전에 대체됨. 과거 Result가 참조하므로 행은 보존 */
    SUPERSEDED
}

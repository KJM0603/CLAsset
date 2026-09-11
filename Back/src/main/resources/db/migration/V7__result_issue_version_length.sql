-- PostgreSQL 17 / S15P21A607-105
-- API v7.1 1.7: 이슈 데이터셋 버전 문자열의 저장 길이를 전달 스키마(datasetVersion 패턴 최대 160자)와 통일한다.
-- V4는 result.issue_data_version 을 100자로 만들었고 V6의 issue_dataset_version.dataset_version 은 160자다.
-- 101~160자 버전이 반입되면 Result 고정에서 잘리거나 실패하므로 result 쪽을 넓힌다. 확장만 하며 데이터 변화는 없다.

ALTER TABLE result
    ALTER COLUMN issue_data_version TYPE VARCHAR(160);

COMMENT ON COLUMN result.issue_data_version IS '실행 당시 또는 최초 이슈 조회 시 한 번 고정한 경제 이슈 데이터 버전. issue_dataset_version.dataset_version 과 같은 길이(160)';

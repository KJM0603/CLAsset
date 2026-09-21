-- 구간 화면의 상위 3건을 사건 규모로 고르기 위한 값.
--
-- 그때까지 정렬 키는 score(추출 신뢰도)였는데, 2020년 발행 26건에서 서로 다른
-- 값이 5개뿐이었고 0.72 와 0.78 두 값이 73% 를 차지했다. 동률이면 issue_id 로
-- 넘어가고 그것은 해시라, 언론사 2곳이 보도한 기사가 그 달 유일하게 보도량이
-- 튄 기사보다 위에 놓였다.
--
-- 표의 기존 방침대로 "구간 매칭에 쓰는 값"은 JSONB 가 아니라 컬럼으로 둔다.
-- 이 셋을 갖지 않는 기존 데이터셋이 있으므로 NULL 을 허용한다.
ALTER TABLE economic_issue
    ADD COLUMN publisher_count INTEGER,
    ADD COLUMN article_count   INTEGER,
    ADD COLUMN burst_evidence  VARCHAR(30);

ALTER TABLE economic_issue
    ADD CONSTRAINT ck_economic_issue_publisher_count CHECK (publisher_count IS NULL OR publisher_count >= 0),
    ADD CONSTRAINT ck_economic_issue_article_count   CHECK (article_count   IS NULL OR article_count   >= 0),
    ADD CONSTRAINT ck_economic_issue_burst_evidence  CHECK (burst_evidence IS NULL OR burst_evidence IN
        ('CONFIRMED', 'NOT_CONFIRMED', 'INSUFFICIENT_BASELINE', 'NOT_EVALUATED'));

COMMENT ON COLUMN economic_issue.publisher_count IS '해당 사건을 보도한 서로 다른 언론사 수. 규모 정렬의 주 키';
COMMENT ON COLUMN economic_issue.article_count   IS '해당 사건의 기사 수';
COMMENT ON COLUMN economic_issue.burst_evidence  IS '자기 28일 기준선 대비 보도량 급증 판정. CONFIRMED 가 정렬 최우선';

-- 새 Result 는 규모 정책으로 고정된다. 엔티티 기본값과 어긋난 채 두지 않는다.
-- 이미 고정된 행은 트리거가 변경을 막으므로 그대로 DATE_OVERLAP_V1 로 남고,
-- 서비스가 두 정책을 모두 처리한다.
ALTER TABLE result ALTER COLUMN matching_policy_version SET DEFAULT 'SIZE_RANKED_V1';

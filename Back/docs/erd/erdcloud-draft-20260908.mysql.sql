CREATE TABLE `result_interval_type` (
	`type`	VARCHAR(30)	NOT NULL	COMMENT 'MDD / DOWN20 / UP20',
	`interval_id`	BIGINT	NOT NULL	COMMENT '주요 구간 ID'
);

CREATE TABLE `stock_asset` (
	`id`	BIGINT	NOT NULL	COMMENT '주식 항목 ID',
	`portfolio_id`	BIGINT	NOT NULL	COMMENT '포트폴리오 ID',
	`type`	VARCHAR(20)	NOT NULL	COMMENT 'ETF / 단일종목 STOCK',
	`name`	VARCHAR(20)	NOT NULL	COMMENT '실행 당시 종목 표시명',
	`symbol`	VARCHAR(30)	NOT NULL	COMMENT 'API code · 문자열 코드',
	`cost`	BIGINT	NOT NULL	DEFAULT 0	COMMENT 'API amount · 해당 종목 투자금'
);

CREATE TABLE `users` (
	`id`	BIGINT	NOT NULL	COMMENT '사용자 ID',
	`email`	VARCHAR(255)	NOT NULL	COMMENT '이메일 · 중복 가입 방지',
	`nickname`	VARCHAR(30)	NOT NULL	COMMENT '사용자 닉네임',
	`password`	VARCHAR(255)	NOT NULL	COMMENT '비밀번호 해시 저장',
	`created_at`	DATETIME	NOT NULL	COMMENT '계정 생성일',
	`last_login_at`	DATETIME	NULL	COMMENT '마지막 로그인'
);

CREATE TABLE `portfolio` (
	`id`	BIGINT	NOT NULL	COMMENT '포트폴리오 ID',
	`title`	VARCHAR(255)	NULL	COMMENT '전략명 · 보관함 저장 시 필수',
	`total_amount`	BIGINT	NOT NULL	COMMENT '초기 투자금',
	`bond`	BIGINT	NOT NULL	DEFAULT 0	COMMENT '채권 투자금',
	`gold`	BIGINT	NOT NULL	DEFAULT 0	COMMENT '금 투자금',
	`cash`	BIGINT	NOT NULL	DEFAULT 0	COMMENT '현금 투자금',
	`requested_start_date`	DATE	NOT NULL	COMMENT '사용자가 선택한 분석 시작일',
	`requested_end_date`	DATE	NOT NULL	COMMENT '사용자가 선택한 분석 종료일',
	`is_saved`	BOOLEAN	NOT NULL	DEFAULT FALSE	COMMENT '보관함 노출 여부',
	`created_at`	DATETIME	NOT NULL	COMMENT '실행 생성일',
	`updated_at`	DATETIME	NULL	COMMENT '설정 / 저장 상태 갱신일',
	`user_id`	BIGINT	NOT NULL	COMMENT '소유 사용자 ID',
	`saved_at`	DATETIME	NULL	COMMENT '보관함 저장 / 재저장 시각',
	`parent_portfolio_id`	BIGINT	NULL	COMMENT '비교 기준 원본 · 일반 실행 NULL',
	`comparison_type`	VARCHAR(30)	NULL	COMMENT 'MAX_RETURN / MIN_MDD / MDD_DEFENSE / SAVED'
);

CREATE TABLE `result_interval_asset` (
	`asset_type`	VARCHAR(20)	NOT NULL	COMMENT 'STOCK / BOND / GOLD / CASH',
	`interval_id`	BIGINT	NOT NULL	COMMENT '주요 구간 ID',
	`start_ratio`	DECIMAL(15, 8)	NOT NULL	COMMENT '구간 시작 시점 자산 비중',
	`return_rate`	DECIMAL(15, 8)	NOT NULL	COMMENT '자산별 구간 수익률',
	`contribution`	DECIMAL(15, 8)	NOT NULL	COMMENT '해당 자산의 구간 성과 기여도'
);

CREATE TABLE `result` (
	`id`	BIGINT	NOT NULL	COMMENT '결과 ID',
	`actual_start_date`	DATE	NOT NULL	COMMENT '실제 계산 시작일',
	`actual_end_date`	DATE	NOT NULL	COMMENT '실제 계산 종료일',
	`final_value`	BIGINT	NOT NULL	COMMENT '최종 평가금액',
	`return_rate`	DECIMAL(15, 8)	NOT NULL	COMMENT '누적 수익률',
	`max_drawdown`	DECIMAL(15, 8)	NOT NULL	COMMENT '최대 낙폭 · 0 또는 음수',
	`created_at`	DATETIME	NOT NULL	COMMENT '결과 생성일',
	`portfolio_id`	BIGINT	NOT NULL	COMMENT '성공 실행당 결과 1건',
	`Field`	VARCHAR(255)	NULL
);

CREATE TABLE `result_asset_ratio` (
	`asset_type`	VARCHAR(20)	NOT NULL	COMMENT 'STOCK / BOND / GOLD / CASH',
	`result_id`	BIGINT	NOT NULL	COMMENT '결과 ID',
	`ratio`	DECIMAL(15, 8)	NOT NULL	COMMENT '종료 시점의 자산 비중',
	`return_rate`	DECIMAL(15, 8)	NULL,
	`final_value`	BIGINT	NULL
);

CREATE TABLE `learning_progress_detail` (
	`id`	BIGINT	NOT NULL	COMMENT '학습 상세 ID',
	`content_id`	VARCHAR(30)	NOT NULL	COMMENT '학습 JSON 콘텐츠 ID',
	`status`	VARCHAR(20)	NOT NULL	COMMENT '콘텐츠 열람 / 완료 상태',
	`updated_at`	DATETIME	NOT NULL	COMMENT '상태 갱신 시각',
	`learning_progress_id`	BIGINT	NOT NULL	COMMENT '상위 학습 진도 ID'
);

CREATE TABLE `result_daily_value` (
	`valuation_date`	DATE	NOT NULL	COMMENT '실제 평가 날짜',
	`result_id`	BIGINT	NOT NULL	COMMENT '결과 ID',
	`total_value`	BIGINT	NOT NULL	COMMENT '포트폴리오 전체 평가금액'
);

CREATE TABLE `learning_progress` (
	`id`	BIGINT	NOT NULL	COMMENT '학습 진도 ID',
	`current_chapter`	INT	NOT NULL	DEFAULT 1	COMMENT '현재 Chapter 1 / 2 / 3',
	`current_content_id`	VARCHAR(30)	NULL	COMMENT 'API pageId · 미시작 NULL',
	`status`	VARCHAR(30)	NULL	COMMENT '전체 진행 상태 · 규칙 추후 확정',
	`last_accessed_at`	DATETIME	NULL	COMMENT '마지막 학습 접근 시각',
	`completed_at`	DATETIME	NULL	COMMENT '학습 완료 시각 · 기존 유지',
	`user_id`	BIGINT	NOT NULL	COMMENT '사용자당 학습 진도 1행',
	`current_bundle_id`	VARCHAR(30)	NULL	COMMENT 'API bundleId · 미시작 NULL'
);

CREATE TABLE `result_interval` (
	`id`	BIGINT	NOT NULL	COMMENT '주요 구간 ID',
	`start_date`	DATE	NOT NULL	COMMENT '구간 시작일',
	`end_date`	DATE	NOT NULL	COMMENT '구간 종료일',
	`return_rate`	DECIMAL(15, 8)	NULL	COMMENT '구간 수익률 · 성공 응답은 값 필요',
	`result_id`	BIGINT	NOT NULL	COMMENT '결과 ID'
);

ALTER TABLE `result_interval_type` ADD CONSTRAINT `PK_RESULT_INTERVAL_TYPE` PRIMARY KEY (
	`type`,
	`interval_id`
);

ALTER TABLE `stock_asset` ADD CONSTRAINT `PK_STOCK_ASSET` PRIMARY KEY (
	`id`
);

ALTER TABLE `users` ADD CONSTRAINT `PK_USERS` PRIMARY KEY (
	`id`
);

ALTER TABLE `portfolio` ADD CONSTRAINT `PK_PORTFOLIO` PRIMARY KEY (
	`id`
);

ALTER TABLE `result_interval_asset` ADD CONSTRAINT `PK_RESULT_INTERVAL_ASSET` PRIMARY KEY (
	`asset_type`,
	`interval_id`
);

ALTER TABLE `result` ADD CONSTRAINT `PK_RESULT` PRIMARY KEY (
	`id`
);

ALTER TABLE `result_asset_ratio` ADD CONSTRAINT `PK_RESULT_ASSET_RATIO` PRIMARY KEY (
	`asset_type`,
	`result_id`
);

ALTER TABLE `learning_progress_detail` ADD CONSTRAINT `PK_LEARNING_PROGRESS_DETAIL` PRIMARY KEY (
	`id`
);

ALTER TABLE `result_daily_value` ADD CONSTRAINT `PK_RESULT_DAILY_VALUE` PRIMARY KEY (
	`valuation_date`,
	`result_id`
);

ALTER TABLE `learning_progress` ADD CONSTRAINT `PK_LEARNING_PROGRESS` PRIMARY KEY (
	`id`
);

ALTER TABLE `result_interval` ADD CONSTRAINT `PK_RESULT_INTERVAL` PRIMARY KEY (
	`id`
);

ALTER TABLE `result_interval_type` ADD CONSTRAINT `FK_result_interval_TO_result_interval_type_1` FOREIGN KEY (
	`interval_id`
)
REFERENCES `result_interval` (
	`id`
);

ALTER TABLE `result_interval_asset` ADD CONSTRAINT `FK_result_interval_TO_result_interval_asset_1` FOREIGN KEY (
	`interval_id`
)
REFERENCES `result_interval` (
	`id`
);

ALTER TABLE `result_asset_ratio` ADD CONSTRAINT `FK_result_TO_result_asset_ratio_1` FOREIGN KEY (
	`result_id`
)
REFERENCES `result` (
	`id`
);
ALTER TABLE `result_daily_value` ADD CONSTRAINT `FK_result_TO_result_daily_value_1` FOREIGN KEY (
	`result_id`
)
REFERENCES `result` (
	`id`
);

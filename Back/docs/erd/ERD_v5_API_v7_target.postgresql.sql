-- CLAsset target ERD aligned to API specification v7.
-- This is a clean target-schema design, not an executable Flyway migration
-- for an existing database. Backfill and migration numbering are deliberately
-- excluded until the current implementation and data are reviewed.
-- Economic issues annotate already-calculated result intervals. They are not
-- inputs to portfolio valuation, and interval-to-issue matches are derived
-- from the Result-pinned dataset version and date overlap rather than stored.

CREATE TABLE users (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email           VARCHAR(255) NOT NULL,
    nickname        VARCHAR(30)  NOT NULL,
    password        VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_login_at   TIMESTAMPTZ  NULL,
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT ck_users_email_not_blank CHECK (btrim(email) <> ''),
    CONSTRAINT ck_users_nickname_not_blank CHECK (btrim(nickname) <> '')
);

CREATE TABLE portfolio (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id                 BIGINT      NOT NULL,
    parent_portfolio_id     BIGINT      NULL,
    comparison_type         VARCHAR(30) NULL,
    title                   TEXT        NULL,
    total_amount            BIGINT      NOT NULL,
    bond_amount             BIGINT      NOT NULL DEFAULT 0,
    gold_amount             BIGINT      NOT NULL DEFAULT 0,
    cash_amount             BIGINT      NOT NULL DEFAULT 0,
    requested_start_date    DATE        NOT NULL,
    requested_end_date      DATE        NOT NULL,
    is_saved                BOOLEAN     NOT NULL DEFAULT FALSE,
    saved_at                TIMESTAMPTZ NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NULL,
    CONSTRAINT fk_portfolio_user
        FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT uq_portfolio_id_user UNIQUE (id, user_id),
    CONSTRAINT fk_portfolio_parent_same_user
        FOREIGN KEY (parent_portfolio_id, user_id)
        REFERENCES portfolio(id, user_id),
    CONSTRAINT ck_portfolio_not_self_parent
        CHECK (parent_portfolio_id IS NULL OR parent_portfolio_id <> id),
    CONSTRAINT ck_portfolio_comparison_pair
        CHECK ((parent_portfolio_id IS NULL) = (comparison_type IS NULL)),
    CONSTRAINT ck_portfolio_comparison_type
        CHECK (comparison_type IS NULL OR comparison_type IN
               ('MAX_RETURN', 'MIN_MDD', 'MDD_DEFENSE', 'SAVED')),
    CONSTRAINT ck_portfolio_saved_fields
        CHECK (NOT is_saved OR
               (title IS NOT NULL AND btrim(title) <> '' AND saved_at IS NOT NULL)),
    CONSTRAINT ck_portfolio_dates
        CHECK (requested_end_date >= requested_start_date),
    CONSTRAINT ck_portfolio_amounts
        CHECK (total_amount > 0 AND bond_amount >= 0 AND
               gold_amount >= 0 AND cash_amount >= 0)
);

CREATE INDEX ix_portfolio_archive
    ON portfolio (user_id, saved_at DESC)
    WHERE is_saved AND parent_portfolio_id IS NULL;

CREATE INDEX ix_portfolio_parent
    ON portfolio (parent_portfolio_id)
    WHERE parent_portfolio_id IS NOT NULL;

CREATE TABLE stock_asset (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    portfolio_id    BIGINT      NOT NULL,
    asset_type      VARCHAR(20) NOT NULL,
    code            TEXT        NOT NULL,
    name            TEXT        NOT NULL,
    amount          BIGINT      NOT NULL,
    CONSTRAINT fk_stock_asset_portfolio
        FOREIGN KEY (portfolio_id) REFERENCES portfolio(id) ON DELETE CASCADE,
    CONSTRAINT ck_stock_asset_type CHECK (asset_type IN ('ETF', 'STOCK')),
    CONSTRAINT ck_stock_asset_code_not_blank CHECK (btrim(code) <> ''),
    CONSTRAINT ck_stock_asset_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT ck_stock_asset_amount CHECK (amount >= 0)
);

CREATE INDEX ix_stock_asset_portfolio ON stock_asset (portfolio_id);

CREATE TABLE issue_dataset_version (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dataset_kind        VARCHAR(40)  NOT NULL,
    dataset_version     VARCHAR(160) NOT NULL,
    status              VARCHAR(20)  NOT NULL,
    handoff_schema_version       VARCHAR(80)  NOT NULL,
    issue_payload_schema_version VARCHAR(80)  NOT NULL,
    validation_status            VARCHAR(80)  NOT NULL,
    generated_at        TIMESTAMPTZ  NOT NULL,
    coverage_start_date DATE         NOT NULL,
    coverage_end_date   DATE         NOT NULL,
    coverage_complete   BOOLEAN      NOT NULL,
    discovery_method    VARCHAR(40)  NOT NULL,
    issue_count         INTEGER      NOT NULL,
    manifest_sha256     VARCHAR(64)  NOT NULL,
    issues_sha256       VARCHAR(64)  NOT NULL,
    producer_policy_version VARCHAR(160) NOT NULL,
    manifest            JSONB        NOT NULL,
    imported_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    activated_at        TIMESTAMPTZ  NULL,
    superseded_at       TIMESTAMPTZ  NULL,
    CONSTRAINT uq_issue_dataset_version UNIQUE (dataset_kind, dataset_version),
    CONSTRAINT ck_issue_dataset_kind CHECK (dataset_kind = 'ECONOMIC_ISSUES'),
    CONSTRAINT ck_issue_dataset_status
        CHECK (status IN ('IMPORTED', 'ACTIVE', 'SUPERSEDED')),
    CONSTRAINT ck_issue_dataset_coverage_dates
        CHECK (coverage_end_date >= coverage_start_date),
    CONSTRAINT ck_issue_dataset_count CHECK (issue_count >= 0),
    CONSTRAINT ck_issue_dataset_manifest_sha
        CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_issue_dataset_issues_sha
        CHECK (issues_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_issue_dataset_status_times CHECK (
        (status = 'IMPORTED' AND activated_at IS NULL AND superseded_at IS NULL)
        OR
        (status = 'ACTIVE' AND activated_at IS NOT NULL AND superseded_at IS NULL)
        OR
        (status = 'SUPERSEDED' AND activated_at IS NOT NULL AND superseded_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX uq_issue_dataset_active
    ON issue_dataset_version (dataset_kind)
    WHERE status = 'ACTIVE';

CREATE TABLE issue_import_attempt (
    id                  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dataset_kind        VARCHAR(40)  NULL,
    dataset_version     VARCHAR(160) NULL,
    attempt_status      VARCHAR(20)  NOT NULL,
    outcome_code        VARCHAR(80)  NOT NULL,
    manifest_sha256     VARCHAR(64)  NULL,
    started_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
    completed_at        TIMESTAMPTZ  NOT NULL,
    detail              JSONB        NULL,
    CONSTRAINT ck_issue_import_attempt_status
        CHECK (attempt_status IN ('SUCCEEDED', 'FAILED')),
    CONSTRAINT ck_issue_import_attempt_time
        CHECK (completed_at >= started_at),
    CONSTRAINT ck_issue_import_attempt_manifest_sha
        CHECK (manifest_sha256 IS NULL OR manifest_sha256 ~ '^[0-9a-f]{64}$')
);

CREATE INDEX ix_issue_import_attempt_version
    ON issue_import_attempt (dataset_kind, dataset_version, started_at DESC);

CREATE TABLE economic_issue (
    dataset_version_id                  BIGINT          NOT NULL,
    issue_id                            BIGINT          NOT NULL,
    title                               TEXT            NOT NULL,
    event_type                          VARCHAR(80)     NOT NULL,
    event_start_date                    DATE            NOT NULL,
    event_end_date                      DATE            NOT NULL,
    event_scope                         VARCHAR(20)     NOT NULL,
    score                               NUMERIC(20, 10) NOT NULL,
    publication_status                  VARCHAR(20)     NOT NULL DEFAULT 'PUBLISHED',
    confirmed_facts                     JSONB           NOT NULL,
    macro_variables                     JSONB           NOT NULL,
    affected_industries                 JSONB           NOT NULL DEFAULT '[]'::jsonb,
    related_assets                      JSONB           NOT NULL,
    possible_impact_paths               JSONB           NOT NULL,
    uncertainties                       JSONB           NOT NULL DEFAULT '[]'::jsonb,
    verification_extractor_version      VARCHAR(80)     NOT NULL,
    verification_semantic_review_passed BOOLEAN         NOT NULL,
    verification_method                 VARCHAR(80)     NOT NULL,
    CONSTRAINT pk_economic_issue PRIMARY KEY (dataset_version_id, issue_id),
    CONSTRAINT fk_economic_issue_version
        FOREIGN KEY (dataset_version_id) REFERENCES issue_dataset_version(id),
    CONSTRAINT ck_economic_issue_id CHECK (issue_id > 0),
    CONSTRAINT ck_economic_issue_title CHECK (btrim(title) <> ''),
    CONSTRAINT ck_economic_issue_dates CHECK (event_end_date >= event_start_date),
    CONSTRAINT ck_economic_issue_score CHECK (score >= 0 AND score <= 1),
    CONSTRAINT ck_economic_issue_scope
        CHECK (event_scope IN ('DAILY', 'MULTI_DAY', 'STRUCTURAL')),
    CONSTRAINT ck_economic_issue_publication
        CHECK (publication_status = 'PUBLISHED'),
    CONSTRAINT ck_economic_issue_facts_json
        CHECK (jsonb_typeof(confirmed_facts) = 'array'),
    CONSTRAINT ck_economic_issue_macro_json
        CHECK (jsonb_typeof(macro_variables) = 'array'),
    CONSTRAINT ck_economic_issue_industries_json
        CHECK (jsonb_typeof(affected_industries) = 'array'),
    CONSTRAINT ck_economic_issue_assets_json
        CHECK (jsonb_typeof(related_assets) = 'array'),
    CONSTRAINT ck_economic_issue_paths_json
        CHECK (jsonb_typeof(possible_impact_paths) = 'array'),
    CONSTRAINT ck_economic_issue_uncertainties_json
        CHECK (jsonb_typeof(uncertainties) = 'array')
);

CREATE INDEX ix_economic_issue_overlap
    ON economic_issue
       (dataset_version_id, event_start_date, event_end_date, score DESC, issue_id)
    WHERE publication_status = 'PUBLISHED';

CREATE TABLE economic_issue_source (
    dataset_version_id  BIGINT       NOT NULL,
    issue_id            BIGINT       NOT NULL,
    source_id           TEXT         NOT NULL,
    publisher           TEXT         NOT NULL,
    title               TEXT         NOT NULL,
    url                 TEXT         NOT NULL,
    published_at        TIMESTAMPTZ  NOT NULL,
    source_type         VARCHAR(20)  NOT NULL,
    display_order       SMALLINT     NOT NULL DEFAULT 0,
    CONSTRAINT pk_economic_issue_source
        PRIMARY KEY (dataset_version_id, issue_id, source_id),
    CONSTRAINT fk_economic_issue_source_issue
        FOREIGN KEY (dataset_version_id, issue_id)
        REFERENCES economic_issue(dataset_version_id, issue_id)
        ON DELETE CASCADE,
    CONSTRAINT ck_economic_issue_source_order CHECK (display_order >= 0),
    CONSTRAINT ck_economic_issue_source_type
        CHECK (source_type IN ('PRESS', 'OFFICIAL', 'RESEARCH')),
    CONSTRAINT ck_economic_issue_source_url CHECK (btrim(url) <> '')
);

CREATE TABLE result (
    id                              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    portfolio_id                    BIGINT          NOT NULL,
    actual_start_date               DATE            NOT NULL,
    actual_end_date                 DATE            NOT NULL,
    final_value                     BIGINT          NOT NULL,
    return_rate                     NUMERIC(20, 10) NOT NULL,
    max_drawdown                    NUMERIC(20, 10) NOT NULL,
    financial_data_version          VARCHAR(160)    NOT NULL,
    calculation_policy_version      VARCHAR(160)    NOT NULL,
    issue_dataset_version_id        BIGINT          NULL,
    issue_version_pinned_at         TIMESTAMPTZ     NULL,
    calculation_ms                  INTEGER         NULL,
    created_at                      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    CONSTRAINT uq_result_portfolio UNIQUE (portfolio_id),
    CONSTRAINT fk_result_portfolio
        FOREIGN KEY (portfolio_id) REFERENCES portfolio(id) ON DELETE CASCADE,
    CONSTRAINT fk_result_issue_dataset_version
        FOREIGN KEY (issue_dataset_version_id) REFERENCES issue_dataset_version(id),
    CONSTRAINT ck_result_dates CHECK (actual_end_date >= actual_start_date),
    CONSTRAINT ck_result_final_value CHECK (final_value >= 0),
    CONSTRAINT ck_result_mdd CHECK (max_drawdown <= 0),
    CONSTRAINT ck_result_calculation_ms
        CHECK (calculation_ms IS NULL OR calculation_ms >= 0),
    CONSTRAINT ck_result_issue_pin_pair
        CHECK ((issue_dataset_version_id IS NULL) = (issue_version_pinned_at IS NULL))
);

CREATE INDEX ix_result_issue_dataset_version
    ON result (issue_dataset_version_id)
    WHERE issue_dataset_version_id IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_result_issue_version_repin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.issue_dataset_version_id IS NOT NULL
       AND (NEW.issue_dataset_version_id IS DISTINCT FROM OLD.issue_dataset_version_id
            OR NEW.issue_version_pinned_at IS DISTINCT FROM OLD.issue_version_pinned_at) THEN
        RAISE EXCEPTION 'Result issue dataset version and pin timestamp are immutable once pinned';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_result_issue_version_immutable
BEFORE UPDATE OF issue_dataset_version_id, issue_version_pinned_at ON result
FOR EACH ROW
EXECUTE FUNCTION prevent_result_issue_version_repin();

CREATE TABLE result_asset_ratio (
    result_id       BIGINT          NOT NULL,
    asset_type      VARCHAR(20)     NOT NULL,
    ratio           NUMERIC(20, 10) NOT NULL,
    CONSTRAINT pk_result_asset_ratio PRIMARY KEY (result_id, asset_type),
    CONSTRAINT fk_result_asset_ratio_result
        FOREIGN KEY (result_id) REFERENCES result(id) ON DELETE CASCADE,
    CONSTRAINT ck_result_asset_ratio_type
        CHECK (asset_type IN ('STOCK', 'BOND', 'GOLD', 'CASH')),
    CONSTRAINT ck_result_asset_ratio_value CHECK (ratio >= 0 AND ratio <= 1)
);

CREATE TABLE result_interval (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    result_id       BIGINT          NOT NULL,
    start_date      DATE            NOT NULL,
    end_date        DATE            NOT NULL,
    return_rate     NUMERIC(20, 10) NOT NULL,
    CONSTRAINT fk_result_interval_result
        FOREIGN KEY (result_id) REFERENCES result(id) ON DELETE CASCADE,
    CONSTRAINT ck_result_interval_dates CHECK (end_date >= start_date)
);

CREATE INDEX ix_result_interval_result ON result_interval (result_id);

CREATE TABLE result_interval_type (
    interval_id     BIGINT      NOT NULL,
    interval_type   VARCHAR(30) NOT NULL,
    CONSTRAINT pk_result_interval_type PRIMARY KEY (interval_id, interval_type),
    CONSTRAINT fk_result_interval_type_interval
        FOREIGN KEY (interval_id) REFERENCES result_interval(id) ON DELETE CASCADE,
    CONSTRAINT ck_result_interval_type
        CHECK (interval_type IN ('MDD', 'DOWN20', 'UP20'))
);

CREATE TABLE result_interval_asset (
    interval_id     BIGINT          NOT NULL,
    asset_type      VARCHAR(20)     NOT NULL,
    start_ratio     NUMERIC(20, 10) NOT NULL,
    return_rate     NUMERIC(20, 10) NULL,
    contribution    NUMERIC(20, 10) NOT NULL,
    CONSTRAINT pk_result_interval_asset PRIMARY KEY (interval_id, asset_type),
    CONSTRAINT fk_result_interval_asset_interval
        FOREIGN KEY (interval_id) REFERENCES result_interval(id) ON DELETE CASCADE,
    CONSTRAINT ck_result_interval_asset_type
        CHECK (asset_type IN ('STOCK', 'BOND', 'GOLD', 'CASH')),
    CONSTRAINT ck_result_interval_asset_ratio
        CHECK (start_ratio >= 0 AND start_ratio <= 1),
    CONSTRAINT ck_result_interval_asset_uninvested
        CHECK (return_rate IS NOT NULL OR (start_ratio = 0 AND contribution = 0))
);

CREATE TABLE result_daily_value (
    result_id       BIGINT NOT NULL,
    valuation_date  DATE   NOT NULL,
    total_value     BIGINT NOT NULL,
    CONSTRAINT pk_result_daily_value PRIMARY KEY (result_id, valuation_date),
    CONSTRAINT fk_result_daily_value_result
        FOREIGN KEY (result_id) REFERENCES result(id) ON DELETE CASCADE,
    CONSTRAINT ck_result_daily_value CHECK (total_value >= 0)
);

CREATE TABLE learning_progress (
    user_id          BIGINT      PRIMARY KEY,
    chapter_id       INTEGER     NOT NULL,
    bundle_id        VARCHAR(80) NOT NULL,
    last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_learning_progress_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT ck_learning_progress_chapter CHECK (chapter_id > 0),
    CONSTRAINT ck_learning_progress_bundle CHECK (btrim(bundle_id) <> '')
);

COMMENT ON TABLE learning_progress IS
    'Absence means not started; GET /learning/progress returns chapterId=1, bundleId=null.';

COMMENT ON COLUMN result.calculation_ms IS
    'Backtest wall-clock calculation time in milliseconds for operations and timeout analysis.';

COMMENT ON COLUMN result.issue_dataset_version_id IS
    'Dataset version pinned once at Result creation, or atomically on the first issue lookup when initially absent.';

COMMENT ON COLUMN result.issue_version_pinned_at IS
    'Timestamp paired with issue_dataset_version_id; both remain immutable after the first successful pin.';

COMMENT ON TABLE economic_issue IS
    'Versioned published issue catalog used only to annotate calculated ResultIntervals by DATE_OVERLAP.';

COMMENT ON COLUMN economic_issue.related_assets IS
    'JSONB string array in service asset codes STOCK/BOND/GOLD/CASH. Handoff EQUITY is converted to STOCK by the importer at import time (API v7 9.5); the API returns this array as-is.';

COMMENT ON COLUMN economic_issue.possible_impact_paths IS
    'JSONB array preserving the handoff shape [{text, relatedAssets[]}] and original path order, with EQUITY already converted to STOCK at import. Flattening to per-asset {type,text} entries (path order, then STOCK/BOND/GOLD/CASH within a path) happens at API projection time, not in storage.';

COMMENT ON COLUMN economic_issue.confirmed_facts IS
    'JSONB array preserving the handoff shape [{text, sourceIds[]}]. sourceIds reference economic_issue_source.source_id of the same issue; the importer validates the references and the API returns text only.';

COMMENT ON TABLE result_interval IS
    'Backtest-engine output. Issue matches are derived at query time and are not persisted in a junction table.';

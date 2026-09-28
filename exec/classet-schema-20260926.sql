--
-- PostgreSQL database dump
--

\restrict rf0YG1I25qElQezaVYgTXwkocVG9FOoh5oanLMItKx7TxVJu5mVEHjDkyhKoG9Q

-- Dumped from database version 17.11 (Debian 17.11-1.pgdg13+2)
-- Dumped by pg_dump version 17.11 (Debian 17.11-1.pgdg13+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: find_available_assets_fallback(character varying, character varying[], date, date, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.find_available_assets_fallback(p_type character varying, p_codes character varying[], p_actual_start date, p_actual_end date, p_ffill_limit_days integer) RETURNS TABLE(code character varying, name character varying)
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', '$user', 'public'
    AS $$
BEGIN
    RETURN QUERY
    WITH candidates AS (
        SELECT assets.asset_id,
               assets.symbol,
               assets.name AS asset_name
        FROM asset_master assets
        WHERE assets.type = p_type
          AND (p_codes IS NULL OR assets.symbol = ANY(p_codes))
          AND assets.data_start <= p_actual_start
          AND assets.data_end >= p_actual_end
          AND EXISTS (
              SELECT 1
              FROM daily_price seed
              WHERE seed.asset_id = assets.asset_id
                AND seed.trade_date <= p_actual_start
          )
    ),
    coverage AS (
        SELECT candidates.asset_id,
               prices.asset_id IS NULL AS missing,
               SUM(CASE WHEN prices.asset_id IS NOT NULL THEN 1 ELSE 0 END)
                   OVER (PARTITION BY candidates.asset_id ORDER BY calendar.trade_date) AS present_group
        FROM candidates
        CROSS JOIN (
            SELECT trade_date
            FROM trading_calendar
            WHERE trade_date BETWEEN p_actual_start AND p_actual_end
        ) calendar
        LEFT JOIN daily_price prices
          ON prices.asset_id = candidates.asset_id
         AND prices.trade_date = calendar.trade_date
    ),
    invalid_assets AS (
        SELECT asset_id
        FROM coverage
        WHERE missing
        GROUP BY asset_id, present_group
        HAVING COUNT(*) > p_ffill_limit_days
    )
    SELECT candidates.symbol,
           candidates.asset_name
    FROM candidates
    WHERE NOT EXISTS (
        SELECT 1
        FROM invalid_assets
        WHERE invalid_assets.asset_id = candidates.asset_id
    )
    ORDER BY candidates.asset_name, candidates.symbol;
END;
$$;


--
-- Name: FUNCTION find_available_assets_fallback(p_type character varying, p_codes character varying[], p_actual_start date, p_actual_end date, p_ffill_limit_days integer); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.find_available_assets_fallback(p_type character varying, p_codes character varying[], p_actual_start date, p_actual_end date, p_ffill_limit_days integer) IS '파생 메타데이터가 STALE일 때 원본 가격으로 종목 전체 기간 가용성을 검증한다';


--
-- Name: mark_asset_availability_metadata_stale(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_asset_availability_metadata_stale() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', '$user', 'public'
    AS $$
BEGIN
    UPDATE asset_availability_metadata
    SET status = 'STALE',
        refreshed_at = NULL
    WHERE singleton;
    RETURN NULL;
END;
$$;


--
-- Name: prevent_result_issue_contract_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_result_issue_contract_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF OLD.issue_data_version IS NOT NULL
       AND NEW.issue_data_version IS DISTINCT FROM OLD.issue_data_version THEN
        RAISE EXCEPTION 'result.issue_data_version is immutable once pinned';
    END IF;
    IF NEW.matching_policy_version IS DISTINCT FROM OLD.matching_policy_version THEN
        RAISE EXCEPTION 'result.matching_policy_version is immutable';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: refresh_asset_availability_metadata(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refresh_asset_availability_metadata() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', '$user', 'public'
    AS $$
DECLARE
    range_mismatch_count BIGINT;
BEGIN
    INSERT INTO asset_availability_metadata (singleton, status, refreshed_at)
    VALUES (TRUE, 'STALE', NULL)
    ON CONFLICT (singleton) DO UPDATE
    SET status = EXCLUDED.status,
        refreshed_at = EXCLUDED.refreshed_at;

    IF NOT EXISTS (SELECT 1 FROM trading_calendar) THEN
        RAISE EXCEPTION 'cannot refresh asset availability metadata: trading_calendar is empty';
    END IF;

    -- 파생 결측 구간이 원본 가격과 일치하려면 이 범위 불변식이 필요하다.
    -- 함수가 공개 재생성 진입점이므로 외부 스크립트를 거치지 않아도 스스로 검증한다.
    SELECT COUNT(*)
    INTO range_mismatch_count
    FROM asset_master assets
    LEFT JOIN (
        SELECT asset_id,
               MIN(trade_date) AS first_date,
               MAX(trade_date) AS last_date
        FROM daily_price
        GROUP BY asset_id
    ) prices ON prices.asset_id = assets.asset_id
    WHERE assets.type IN ('ETF', 'STOCK')
      AND (
          prices.asset_id IS NULL
          OR assets.data_start IS DISTINCT FROM prices.first_date
          OR assets.data_end IS DISTINCT FROM prices.last_date
      );

    IF range_mismatch_count > 0 THEN
        RAISE EXCEPTION
            'cannot refresh asset availability metadata: asset_master data range mismatch for % ETF/STOCK assets',
            range_mismatch_count;
    END IF;

    TRUNCATE TABLE asset_missing_streak, trading_calendar_ordinal;

    INSERT INTO trading_calendar_ordinal (trade_date, trade_seq)
    SELECT trade_date,
           (ROW_NUMBER() OVER (ORDER BY trade_date))::INTEGER
    FROM trading_calendar;

    WITH missing_days AS (
        SELECT assets.asset_id,
               calendar.trade_seq
        FROM asset_master assets
        JOIN trading_calendar_ordinal calendar
          ON calendar.trade_date BETWEEN assets.data_start AND assets.data_end
        LEFT JOIN daily_price prices
          ON prices.asset_id = assets.asset_id
         AND prices.trade_date = calendar.trade_date
        WHERE assets.type IN ('ETF', 'STOCK')
          AND prices.asset_id IS NULL
    ),
    grouped_missing_days AS (
        SELECT asset_id,
               trade_seq,
               trade_seq - (ROW_NUMBER() OVER (
                   PARTITION BY asset_id
                   ORDER BY trade_seq
               ))::INTEGER AS streak_group
        FROM missing_days
    )
    INSERT INTO asset_missing_streak (
        asset_id,
        start_trade_seq,
        end_trade_seq,
        missing_trading_days
    )
    SELECT asset_id,
           MIN(trade_seq),
           MAX(trade_seq),
           COUNT(*)::INTEGER
    FROM grouped_missing_days
    GROUP BY asset_id, streak_group;

    UPDATE asset_availability_metadata
    SET status = 'READY',
        refreshed_at = CURRENT_TIMESTAMP
    WHERE singleton;
END;
$$;


--
-- Name: FUNCTION refresh_asset_availability_metadata(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.refresh_asset_availability_metadata() IS '가격·거래일 데이터셋 반입 후 거래일 서수와 ETF·STOCK 연속 결측 구간을 재생성한다';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: asset_availability_metadata; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.asset_availability_metadata (
    singleton boolean DEFAULT true NOT NULL,
    status character varying(10) NOT NULL,
    refreshed_at timestamp with time zone,
    CONSTRAINT ck_asset_availability_metadata_singleton CHECK (singleton),
    CONSTRAINT ck_asset_availability_metadata_status CHECK (((status)::text = ANY ((ARRAY['READY'::character varying, 'STALE'::character varying])::text[])))
);


--
-- Name: TABLE asset_availability_metadata; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.asset_availability_metadata IS '종목 가용성 파생 데이터 상태. READY일 때만 결측 구간 기반 최적화 조회를 사용한다';


--
-- Name: asset_master; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.asset_master (
    asset_id character varying(20) NOT NULL,
    type character varying(20) NOT NULL,
    name character varying(255) NOT NULL,
    symbol character varying(30) NOT NULL,
    listed_date date,
    description text,
    data_start date NOT NULL,
    data_end date NOT NULL,
    CONSTRAINT ck_asset_master_range CHECK ((data_start <= data_end)),
    CONSTRAINT ck_asset_master_type CHECK (((type)::text = ANY ((ARRAY['ETF'::character varying, 'STOCK'::character varying, 'BOND_REP'::character varying, 'GOLD_REP'::character varying])::text[])))
);


--
-- Name: TABLE asset_master; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.asset_master IS '가격 시계열 마스터. 사용자 선택 종목과 채권·금 대표 시계열을 함께 담는다';


--
-- Name: COLUMN asset_master.asset_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.asset_id IS '시계열 식별자. 종목은 단축코드, 대표 시계열은 BOND_REP / GOLD_REP';


--
-- Name: COLUMN asset_master.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.type IS 'ETF / STOCK / BOND_REP / GOLD_REP';


--
-- Name: COLUMN asset_master.symbol; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.symbol IS 'API code. 앞자리 0을 보존하는 문자열, 대표 시계열은 KTB-TR / KRX-GOLD-1KG';


--
-- Name: COLUMN asset_master.listed_date; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.listed_date IS 'KIND 상장일. 화면 표시용이며 선택 차단 판정에는 쓰지 않는다. 대표 시계열은 NULL';


--
-- Name: COLUMN asset_master.description; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.description IS '업종·주요제품 또는 ETF 분류명. 대표 시계열은 NULL';


--
-- Name: COLUMN asset_master.data_start; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.data_start IS '실제 가격 데이터 첫날. 룩어헤드 차단 판정 기준은 상장일이 아니라 이 값이다 (계산 정책 §7)';


--
-- Name: COLUMN asset_master.data_end; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_master.data_end IS '실제 가격 데이터 마지막날';


--
-- Name: asset_missing_streak; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.asset_missing_streak (
    asset_id character varying(20) NOT NULL,
    start_trade_seq integer NOT NULL,
    end_trade_seq integer NOT NULL,
    missing_trading_days integer NOT NULL,
    CONSTRAINT ck_asset_missing_streak_count CHECK ((missing_trading_days = ((end_trade_seq - start_trade_seq) + 1))),
    CONSTRAINT ck_asset_missing_streak_range CHECK ((start_trade_seq <= end_trade_seq))
);


--
-- Name: TABLE asset_missing_streak; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.asset_missing_streak IS 'ETF·STOCK 실제 가격 범위 내의 종목별 최대 연속 결측 거래일 구간';


--
-- Name: asset_profile; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.asset_profile (
    symbol character varying(30) NOT NULL,
    type character varying(20) NOT NULL,
    size_won bigint NOT NULL,
    category character varying(40) NOT NULL,
    industry character varying(60),
    as_of date NOT NULL,
    CONSTRAINT ck_asset_profile_positive CHECK ((size_won > 0)),
    CONSTRAINT ck_asset_profile_type CHECK (((type)::text = ANY ((ARRAY['ETF'::character varying, 'STOCK'::character varying])::text[])))
);


--
-- Name: TABLE asset_profile; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.asset_profile IS '종목 선택 화면의 규모 정렬·분류 필터 값. 표시 전용이며 백테스트 계산에 쓰지 않는다';


--
-- Name: COLUMN asset_profile.symbol; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_profile.symbol IS 'asset_master.symbol 과 같은 API code. FK 는 두지 않는다 (가격 데이터셋 재반입과 독립)';


--
-- Name: COLUMN asset_profile.size_won; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_profile.size_won IS '단일종목은 시가총액, ETF 는 순자산총액. 원 단위';


--
-- Name: COLUMN asset_profile.category; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_profile.category IS '거르기 칩 값. type 마다 어휘가 다르다. STOCK 은 WICS 대분류, ETF 는 네이버 금융 ETF 분류';


--
-- Name: COLUMN asset_profile.industry; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_profile.industry IS 'STOCK 의 WICS 소분류. 목록 한 줄에 표시한다. ETF 는 NULL';


--
-- Name: COLUMN asset_profile.as_of; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.asset_profile.as_of IS '규모·분류 수집 시점. 분석 시작일 기준이 아니다';


--
-- Name: cash_rate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_rate (
    rate_date date NOT NULL,
    annual_rate numeric(9,6) NOT NULL,
    CONSTRAINT ck_cash_rate_range CHECK (((annual_rate >= (0)::numeric) AND (annual_rate < (1)::numeric)))
);


--
-- Name: TABLE cash_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.cash_rate IS '현금 자산의 이자 계산 기준 금리 (계산 정책 §3). 한국은행 ECOS 콜금리(1일, 전체거래)';


--
-- Name: COLUMN cash_rate.annual_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.cash_rate.annual_rate IS 'ECOS 817Y002 / 010101000 콜금리(1일, 전체거래). 연율 소수, 세전. 0.0213 = 연 2.13%';


--
-- Name: daily_price; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_price (
    asset_id character varying(20) NOT NULL,
    trade_date date NOT NULL,
    close_adj numeric(18,6) NOT NULL,
    CONSTRAINT ck_daily_price_positive CHECK ((close_adj > (0)::numeric))
);


--
-- Name: TABLE daily_price; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.daily_price IS '일별 가격 시계열. 채권·금 대표 시계열도 한 시리즈로 함께 적재한다';


--
-- Name: COLUMN daily_price.close_adj; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.daily_price.close_adj IS '수정종가(분할·병합 조정, 배당 미포함). 채권은 총수익지수, 금은 원/g';


--
-- Name: data_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_version (
    id smallint DEFAULT 1 NOT NULL,
    financial_data_version character varying(50) NOT NULL,
    universe_version character varying(50) NOT NULL,
    collect_start date NOT NULL,
    support_end date NOT NULL,
    series_count integer NOT NULL,
    price_rows bigint NOT NULL,
    loaded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_data_version_counts CHECK (((series_count > 0) AND (price_rows > 0))),
    CONSTRAINT ck_data_version_single_row CHECK ((id = 1))
);


--
-- Name: TABLE data_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.data_version IS '현재 적재된 가격 데이터셋의 버전. 항상 1행만 존재한다';


--
-- Name: COLUMN data_version.financial_data_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.data_version.financial_data_version IS '백필 산출물 version.json 의 financialDataVersion. 예: krx-2026-09-07.v1';


--
-- Name: COLUMN data_version.universe_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.data_version.universe_version IS '종목 유니버스 버전. 목록 확대·축소 시 바뀐다';


--
-- Name: COLUMN data_version.collect_start; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.data_version.collect_start IS '수집 시작일. 지원 시작일보다 앞선다 (엔진 직전값 시드용 버퍼)';


--
-- Name: COLUMN data_version.support_end; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.data_version.support_end IS '지원 기간 끝. 과거 고정이라 증분 배치가 없다';


--
-- Name: economic_issue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.economic_issue (
    dataset_version_id bigint NOT NULL,
    issue_id bigint NOT NULL,
    title character varying(500) NOT NULL,
    event_type character varying(40) NOT NULL,
    event_start_date date NOT NULL,
    event_end_date date NOT NULL,
    event_scope character varying(20) NOT NULL,
    score numeric NOT NULL,
    publication_status character varying(20) NOT NULL,
    extractor_version character varying(100) NOT NULL,
    semantic_review_passed boolean NOT NULL,
    verification_method character varying(40) NOT NULL,
    confirmed_facts jsonb NOT NULL,
    sources jsonb NOT NULL,
    macro_variables jsonb NOT NULL,
    affected_industries jsonb NOT NULL,
    related_assets jsonb NOT NULL,
    possible_impact_paths jsonb NOT NULL,
    uncertainties jsonb NOT NULL,
    publisher_count integer,
    article_count integer,
    burst_evidence character varying(30),
    CONSTRAINT ck_economic_issue_article_count CHECK (((article_count IS NULL) OR (article_count >= 0))),
    CONSTRAINT ck_economic_issue_burst_evidence CHECK (((burst_evidence IS NULL) OR ((burst_evidence)::text = ANY ((ARRAY['CONFIRMED'::character varying, 'NOT_CONFIRMED'::character varying, 'INSUFFICIENT_BASELINE'::character varying, 'NOT_EVALUATED'::character varying])::text[])))),
    CONSTRAINT ck_economic_issue_dates CHECK ((event_start_date <= event_end_date)),
    CONSTRAINT ck_economic_issue_publisher_count CHECK (((publisher_count IS NULL) OR (publisher_count >= 0))),
    CONSTRAINT ck_economic_issue_score CHECK (((score >= (0)::numeric) AND (score <= (1)::numeric)))
);


--
-- Name: TABLE economic_issue; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.economic_issue IS '버전별 경제 이슈. issue_id는 데이터 서버가 발급한 값을 그대로 보존한다(재발급 금지, 9.5)';


--
-- Name: COLUMN economic_issue.event_start_date; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.event_start_date IS '사건 시작일(Asia/Seoul 달력일, 양끝 포함). 구간 매칭 기준';


--
-- Name: COLUMN economic_issue.score; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.score IS '게시 파이프라인 점수 0~1. 겹침 일수 동률 시 정렬에만 쓰고 API에는 노출하지 않는다. 자릿수 제한 없이 전달값 그대로 보존(반올림하면 동률 판정이 바뀔 수 있음)';


--
-- Name: COLUMN economic_issue.publication_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.publication_status IS 'verification.publicationStatus. 7.5·9.3은 PUBLISHED만 반환한다';


--
-- Name: COLUMN economic_issue.verification_method; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.verification_method IS 'verification.method (예: AUTOMATED_EVIDENCE_CHECK). 전달 계약의 verification 4필드를 모두 보존한다. API 비노출';


--
-- Name: COLUMN economic_issue.confirmed_facts; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.confirmed_facts IS '[{text, sourceIds[]}] 전달 파일 그대로. API에는 text만 나간다 (v8 9.5)';


--
-- Name: COLUMN economic_issue.sources; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.sources IS '[{sourceId, publisher, title, url, publishedAt, sourceType}] 같은 이슈 행의 배열로 보존. 반입 검증·감사용이며 API·화면에 노출하지 않는다 (v8 9.5, 별도 출처 테이블 없음)';


--
-- Name: COLUMN economic_issue.macro_variables; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.macro_variables IS '경제 채널 코드 배열 (9.2)';


--
-- Name: COLUMN economic_issue.affected_industries; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.affected_industries IS '영향 산업 문자열 배열. 빈 배열 가능';


--
-- Name: COLUMN economic_issue.related_assets; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.related_assets IS '자산군 배열. 반입 시 EQUITY→STOCK 변환한 API 표기(STOCK/BOND/GOLD/CASH)';


--
-- Name: COLUMN economic_issue.possible_impact_paths; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.possible_impact_paths IS '[{text, relatedAssets[]}] 원래 경로 순서 유지, 자산군은 API 표기로 변환. API는 자산별 {type,text}로 펼친다';


--
-- Name: COLUMN economic_issue.uncertainties; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.uncertainties IS '불확실성 문자열 배열';


--
-- Name: COLUMN economic_issue.publisher_count; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.publisher_count IS '해당 사건을 보도한 서로 다른 언론사 수. 규모 정렬의 주 키';


--
-- Name: COLUMN economic_issue.article_count; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.article_count IS '해당 사건의 기사 수';


--
-- Name: COLUMN economic_issue.burst_evidence; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.economic_issue.burst_evidence IS '자기 28일 기준선 대비 보도량 급증 판정. CONFIRMED 가 정렬 최우선';


--
-- Name: flyway_schema_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.flyway_schema_history (
    installed_rank integer NOT NULL,
    version character varying(50),
    description character varying(200) NOT NULL,
    type character varying(20) NOT NULL,
    script character varying(1000) NOT NULL,
    checksum integer,
    installed_by character varying(100) NOT NULL,
    installed_on timestamp without time zone DEFAULT now() NOT NULL,
    execution_time integer NOT NULL,
    success boolean NOT NULL
);


--
-- Name: issue_dataset_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.issue_dataset_version (
    id bigint NOT NULL,
    dataset_kind character varying(30) NOT NULL,
    dataset_version character varying(160) NOT NULL,
    status character varying(20) NOT NULL,
    schema_version character varying(50) NOT NULL,
    generated_at timestamp with time zone NOT NULL,
    coverage_start_date date NOT NULL,
    coverage_end_date date NOT NULL,
    coverage_complete boolean NOT NULL,
    discovery_method character varying(30) NOT NULL,
    synthetic boolean NOT NULL,
    issue_count integer NOT NULL,
    manifest_sha256 character varying(64) NOT NULL,
    issues_sha256 character varying(64) NOT NULL,
    producer_policy_version character varying(100) NOT NULL,
    manifest_json jsonb NOT NULL,
    imported_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    activated_at timestamp with time zone,
    superseded_at timestamp with time zone,
    CONSTRAINT ck_issue_dataset_version_count CHECK ((issue_count >= 0)),
    CONSTRAINT ck_issue_dataset_version_coverage CHECK ((coverage_start_date <= coverage_end_date)),
    CONSTRAINT ck_issue_dataset_version_status CHECK (((status)::text = ANY ((ARRAY['IMPORTED'::character varying, 'ACTIVE'::character varying, 'SUPERSEDED'::character varying])::text[])))
);


--
-- Name: TABLE issue_dataset_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.issue_dataset_version IS '반입된 경제 이슈 데이터셋 버전. 같은 (kind, version)은 한 번만 반입되며 바이트가 다르면 IMMUTABLE_VERSION_CONFLICT';


--
-- Name: COLUMN issue_dataset_version.dataset_kind; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.dataset_kind IS '현재 ECONOMIC_ISSUES만. manifest.datasetKind';


--
-- Name: COLUMN issue_dataset_version.dataset_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.dataset_version IS 'manifest.datasetVersion = issues.issueDataVersion. result.issue_data_version이 이 값을 가리킨다';


--
-- Name: COLUMN issue_dataset_version.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.status IS 'IMPORTED(적재 완료, 비활성) / ACTIVE(현재 활성) / SUPERSEDED(다른 버전에 대체됨, 과거 Result용으로 보존)';


--
-- Name: COLUMN issue_dataset_version.synthetic; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.synthetic IS 'manifest.synthetic. 테스트 픽스처 여부. 운영 반입기는 true를 거절한다';


--
-- Name: COLUMN issue_dataset_version.manifest_sha256; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.manifest_sha256 IS 'manifest.json 원본 바이트의 SHA-256 (= manifest.sha256 파일 내용)';


--
-- Name: COLUMN issue_dataset_version.issues_sha256; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.issues_sha256 IS 'issues.json 원본 바이트의 SHA-256 (= manifest.files[0].sha256)';


--
-- Name: COLUMN issue_dataset_version.manifest_json; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_dataset_version.manifest_json IS 'manifest.json 전문. coverage·producer·sourceReferences 원본 보존';


--
-- Name: issue_dataset_version_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.issue_dataset_version ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.issue_dataset_version_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: issue_import_attempt; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.issue_import_attempt (
    id bigint NOT NULL,
    dataset_kind character varying(30),
    dataset_version character varying(160),
    attempt_status character varying(20) NOT NULL,
    outcome_code character varying(60) NOT NULL,
    manifest_sha256 character varying(64),
    bundle_path character varying(1000),
    started_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone NOT NULL,
    detail text,
    CONSTRAINT ck_issue_import_attempt_status CHECK (((attempt_status)::text = ANY ((ARRAY['IMPORTED'::character varying, 'NOOP'::character varying, 'ACTIVATED'::character varying, 'FAILED'::character varying])::text[])))
);


--
-- Name: TABLE issue_import_attempt; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.issue_import_attempt IS '반입·활성화 명령 시도 감사 기록. 적재·활성화 트랜잭션과 별도로 커밋되어 실패해도 남는다 (9.5 5항)';


--
-- Name: COLUMN issue_import_attempt.dataset_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_import_attempt.dataset_version IS 'manifest 파싱 전에 실패하면 NULL';


--
-- Name: COLUMN issue_import_attempt.attempt_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_import_attempt.attempt_status IS 'IMPORTED(새 버전 적재) / NOOP(같은 버전·같은 바이트 재시도) / ACTIVATED(활성화 명령 성공) / FAILED(반입·활성화 실패)';


--
-- Name: COLUMN issue_import_attempt.outcome_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.issue_import_attempt.outcome_code IS '결과 코드. 실패면 원인(MANIFEST_CHECKSUM_MISMATCH, IMMUTABLE_VERSION_CONFLICT 등)';


--
-- Name: issue_import_attempt_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.issue_import_attempt ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.issue_import_attempt_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: learning_chapter_completion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learning_chapter_completion (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    chapter_id integer NOT NULL,
    completed_at timestamp with time zone NOT NULL
);


--
-- Name: learning_chapter_completion_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.learning_chapter_completion ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.learning_chapter_completion_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: learning_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learning_progress (
    id bigint NOT NULL,
    current_chapter integer DEFAULT 1 NOT NULL,
    current_content_id character varying(30),
    current_bundle_id character varying(30),
    last_accessed_at timestamp with time zone,
    user_id bigint NOT NULL,
    CONSTRAINT ck_learning_progress_chapter CHECK (((current_chapter >= 1) AND (current_chapter <= 3))),
    CONSTRAINT ck_learning_progress_location CHECK (((current_content_id IS NULL) = (current_bundle_id IS NULL)))
);


--
-- Name: TABLE learning_progress; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.learning_progress IS '사용자별 마지막 학습 위치';


--
-- Name: COLUMN learning_progress.current_content_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.learning_progress.current_content_id IS 'API pageId, 미시작 NULL';


--
-- Name: COLUMN learning_progress.current_bundle_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.learning_progress.current_bundle_id IS 'API bundleId, 미시작 NULL';


--
-- Name: learning_progress_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.learning_progress ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.learning_progress_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: learning_response; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learning_response (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    chapter_id integer NOT NULL,
    element_id character varying(50) NOT NULL,
    response_type character varying(20) NOT NULL,
    selected_option_id character varying(50),
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_learning_response_selected_option CHECK (((((response_type)::text = 'QUIZ'::text) AND (selected_option_id IS NOT NULL)) OR (((response_type)::text = 'MATCHING'::text) AND (selected_option_id IS NULL)))),
    CONSTRAINT ck_learning_response_type CHECK (((response_type)::text = ANY ((ARRAY['QUIZ'::character varying, 'MATCHING'::character varying])::text[])))
);


--
-- Name: learning_response_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.learning_response ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.learning_response_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: learning_response_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.learning_response_item (
    id bigint NOT NULL,
    response_id bigint NOT NULL,
    item_id character varying(50) NOT NULL,
    selected_option_id character varying(50) NOT NULL
);


--
-- Name: learning_response_item_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.learning_response_item ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.learning_response_item_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: portfolio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.portfolio (
    id bigint NOT NULL,
    title character varying(255),
    total_amount bigint NOT NULL,
    bond bigint DEFAULT 0 NOT NULL,
    gold bigint DEFAULT 0 NOT NULL,
    cash bigint DEFAULT 0 NOT NULL,
    requested_start_date date NOT NULL,
    requested_end_date date NOT NULL,
    is_saved boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone,
    user_id bigint NOT NULL,
    saved_at timestamp with time zone,
    parent_portfolio_id bigint,
    comparison_type character varying(30),
    rebalancing character varying(20) DEFAULT 'NONE'::character varying NOT NULL,
    CONSTRAINT ck_portfolio_amounts CHECK (((total_amount > 0) AND (bond >= 0) AND (gold >= 0) AND (cash >= 0))),
    CONSTRAINT ck_portfolio_comparison_parent CHECK ((((parent_portfolio_id IS NULL) = (comparison_type IS NULL)) AND ((parent_portfolio_id IS NULL) OR (parent_portfolio_id <> id)))),
    CONSTRAINT ck_portfolio_comparison_type CHECK (((comparison_type)::text = ANY ((ARRAY['SAME_RISK_MAX_RETURN'::character varying, 'SAME_RETURN_MIN_RISK'::character varying, 'NEAREST_BETTER'::character varying, 'REBALANCING_TOGGLE'::character varying, 'MAX_RETURN'::character varying, 'MIN_MDD'::character varying, 'MDD_DEFENSE'::character varying, 'SAVED'::character varying])::text[]))),
    CONSTRAINT ck_portfolio_dates CHECK ((requested_start_date <= requested_end_date)),
    CONSTRAINT ck_portfolio_rebalancing CHECK (((rebalancing)::text = ANY ((ARRAY['NONE'::character varying, 'QUARTERLY'::character varying, 'ANNUAL'::character varying])::text[]))),
    CONSTRAINT ck_portfolio_saved_metadata CHECK (((NOT is_saved) OR ((title IS NOT NULL) AND (btrim((title)::text) <> ''::text) AND (saved_at IS NOT NULL))))
);


--
-- Name: TABLE portfolio; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.portfolio IS '실행 당시 투자 설정 및 보관함 상태';


--
-- Name: COLUMN portfolio.total_amount; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.total_amount IS '초기 투자금, 원 단위';


--
-- Name: COLUMN portfolio.bond; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.bond IS '채권 투자금, 원 단위';


--
-- Name: COLUMN portfolio.gold; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.gold IS '금 투자금, 원 단위';


--
-- Name: COLUMN portfolio.cash; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.cash IS '현금 투자금, 원 단위';


--
-- Name: COLUMN portfolio.is_saved; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.is_saved IS '보관함 노출 여부, 실제 데이터 삭제와 무관';


--
-- Name: COLUMN portfolio.saved_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.saved_at IS '보관함 저장 또는 재저장 시각';


--
-- Name: COLUMN portfolio.parent_portfolio_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.parent_portfolio_id IS '비교 기준 원본 Portfolio, 일반 실행 NULL';


--
-- Name: COLUMN portfolio.comparison_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.comparison_type IS 'v1.2: SAME_RISK_MAX_RETURN / SAME_RETURN_MIN_RISK / NEAREST_BETTER · v1.3: REBALANCING_TOGGLE · v1.1 이전 저장 데이터: MAX_RETURN / MIN_MDD / MDD_DEFENSE · SAVED';


--
-- Name: COLUMN portfolio.rebalancing; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.portfolio.rebalancing IS '정기 리밸런싱 정책. NONE(매수 후 보유) / QUARTERLY(3개월) / ANNUAL(12개월). 시작일 기준 경과 개월, 자산군 4개 초기 비중 복원';


--
-- Name: portfolio_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.portfolio ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.portfolio_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: result; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result (
    id bigint NOT NULL,
    actual_start_date date NOT NULL,
    actual_end_date date NOT NULL,
    final_value bigint NOT NULL,
    return_rate numeric(15,8) NOT NULL,
    max_drawdown numeric(15,8) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    portfolio_id bigint NOT NULL,
    calculation_ms integer,
    financial_data_version character varying(100),
    calculation_policy_version character varying(100),
    issue_data_version character varying(160),
    matching_policy_version character varying(100) DEFAULT 'SIZE_RANKED_V1'::character varying NOT NULL,
    rebalance_count integer,
    rebalance_turnover bigint,
    calculation_policy_id character varying(100),
    CONSTRAINT ck_result_calculation_ms CHECK ((calculation_ms >= 0)),
    CONSTRAINT ck_result_dates CHECK ((actual_start_date <= actual_end_date)),
    CONSTRAINT ck_result_final_value CHECK ((final_value >= 0)),
    CONSTRAINT ck_result_max_drawdown CHECK ((max_drawdown <= (0)::numeric)),
    CONSTRAINT ck_result_rebalance CHECK ((((rebalance_count IS NULL) = (rebalance_turnover IS NULL)) AND ((rebalance_count IS NULL) OR ((rebalance_count >= 0) AND (rebalance_turnover >= 0)))))
);


--
-- Name: TABLE result; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.result IS '실행별 전체 계산 결과';


--
-- Name: COLUMN result.final_value; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.final_value IS '최종 평가금액, 원 단위';


--
-- Name: COLUMN result.return_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.return_rate IS '누적 수익률, 0.32 = 32%';


--
-- Name: COLUMN result.max_drawdown; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.max_drawdown IS '최대 낙폭, 0 또는 음수';


--
-- Name: COLUMN result.calculation_ms; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.calculation_ms IS '계산 시간, 밀리초 단위, 미측정 NULL';


--
-- Name: COLUMN result.financial_data_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.financial_data_version IS '실행 당시 검증된 금융 데이터 버전';


--
-- Name: COLUMN result.calculation_policy_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.calculation_policy_version IS '실행 당시 계산 정책 버전';


--
-- Name: COLUMN result.issue_data_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.issue_data_version IS '실행 당시 또는 최초 이슈 조회 시 한 번 고정한 경제 이슈 데이터 버전. issue_dataset_version.dataset_version 과 같은 길이(160)';


--
-- Name: COLUMN result.matching_policy_version; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.matching_policy_version IS '결과 이슈 매칭 정책 버전. MVP는 DATE_OVERLAP_V1';


--
-- Name: COLUMN result.rebalance_count; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.rebalance_count IS '리밸런싱 실행 횟수. v1.3 이전 결과는 NULL';


--
-- Name: COLUMN result.rebalance_turnover; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.rebalance_turnover IS '누적 매매금액(원). 리밸런싱마다 자산군별 |변동액| 합의 절반을 누적. v1.3 이전 결과는 NULL';


--
-- Name: COLUMN result.calculation_policy_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result.calculation_policy_id IS 'Immutable calculation policy ID recorded by the executor; NULL means unknown, not current policy';


--
-- Name: result_asset_ratio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_asset_ratio (
    result_id bigint NOT NULL,
    asset_type character varying(20) NOT NULL,
    ratio numeric(15,8) NOT NULL,
    return_rate numeric(15,8),
    final_value bigint NOT NULL,
    CONSTRAINT ck_result_asset_ratio_final_value CHECK ((final_value >= 0)),
    CONSTRAINT ck_result_asset_ratio_ratio CHECK (((ratio >= (0)::numeric) AND (ratio <= (1)::numeric))),
    CONSTRAINT ck_result_asset_ratio_type CHECK (((asset_type)::text = ANY ((ARRAY['STOCK'::character varying, 'BOND'::character varying, 'GOLD'::character varying, 'CASH'::character varying])::text[]))),
    CONSTRAINT ck_result_asset_ratio_uninvested CHECK (((return_rate IS NOT NULL) OR ((ratio = (0)::numeric) AND (final_value = 0))))
);


--
-- Name: TABLE result_asset_ratio; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.result_asset_ratio IS '기간 끝 자산군별 결과. 결과당 4행(자산군 4종)';


--
-- Name: COLUMN result_asset_ratio.ratio; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_asset_ratio.ratio IS '종료 시점 자산군 비중. 소수 8자리, 4행 합 = 1';


--
-- Name: COLUMN result_asset_ratio.return_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_asset_ratio.return_rate IS '자산군 누적 수익률. 미투자 자산군은 NULL';


--
-- Name: COLUMN result_asset_ratio.final_value; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_asset_ratio.final_value IS '자산군 최종 평가금액, 원 단위. 4행 합 = result.final_value';


--
-- Name: result_daily_value; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_daily_value (
    result_id bigint NOT NULL,
    valuation_date date NOT NULL,
    total_value bigint NOT NULL,
    CONSTRAINT ck_result_daily_value_total CHECK ((total_value >= 0))
);


--
-- Name: TABLE result_daily_value; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.result_daily_value IS '일별 자산곡선. 비교 자식 Result도 같은 테이블에 저장한다. 실행당 최대 약 2,800행 × Result 4개';


--
-- Name: COLUMN result_daily_value.valuation_date; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_daily_value.valuation_date IS 'KRX 거래일. 첫 행 = actual_start_date, 마지막 행 = actual_end_date';


--
-- Name: COLUMN result_daily_value.total_value; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_daily_value.total_value IS '포트폴리오 전체 평가금액, 원 단위. 첫날 = portfolio.total_amount, 마지막날 = result.final_value';


--
-- Name: result_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.result ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.result_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: result_interval; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_interval (
    id bigint NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    return_rate numeric(15,8) NOT NULL,
    result_id bigint NOT NULL,
    CONSTRAINT ck_result_interval_dates CHECK ((start_date <= end_date))
);


--
-- Name: TABLE result_interval; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.result_interval IS '주요 변동 구간. MDD·20거래일 하락·상승 후보가 겹치면 합집합으로 병합되며 결과당 최대 3개';


--
-- Name: COLUMN result_interval.return_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_interval.return_rate IS '병합된 구간 전체의 수익률. 항상 계산되므로 NOT NULL';


--
-- Name: result_interval_asset; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_interval_asset (
    interval_id bigint NOT NULL,
    asset_type character varying(20) NOT NULL,
    start_ratio numeric(15,8) NOT NULL,
    return_rate numeric(15,8),
    contribution numeric(15,8) NOT NULL,
    CONSTRAINT ck_result_interval_asset_ratio CHECK (((start_ratio >= (0)::numeric) AND (start_ratio <= (1)::numeric))),
    CONSTRAINT ck_result_interval_asset_type CHECK (((asset_type)::text = ANY ((ARRAY['STOCK'::character varying, 'BOND'::character varying, 'GOLD'::character varying, 'CASH'::character varying])::text[]))),
    CONSTRAINT ck_result_interval_asset_uninvested CHECK (((return_rate IS NOT NULL) OR ((start_ratio = (0)::numeric) AND (contribution = (0)::numeric))))
);


--
-- Name: TABLE result_interval_asset; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.result_interval_asset IS '구간별 자산군 성과 분해. 구간당 4행(자산군 4종)';


--
-- Name: COLUMN result_interval_asset.asset_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_interval_asset.asset_type IS 'STOCK / BOND / GOLD / CASH. STOCK은 ETF·단일종목 합산';


--
-- Name: COLUMN result_interval_asset.start_ratio; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_interval_asset.start_ratio IS '구간 시작 시점 자산군 비중';


--
-- Name: COLUMN result_interval_asset.return_rate; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_interval_asset.return_rate IS '자산군 구간 수익률. 미투자 자산군은 NULL';


--
-- Name: COLUMN result_interval_asset.contribution; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_interval_asset.contribution IS '기여도 = start_ratio × return_rate. 미투자 자산군은 0';


--
-- Name: result_interval_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.result_interval ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.result_interval_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: result_interval_type; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.result_interval_type (
    interval_id bigint NOT NULL,
    type character varying(30) NOT NULL,
    CONSTRAINT ck_result_interval_type CHECK (((type)::text = ANY ((ARRAY['MDD'::character varying, 'DOWN20'::character varying, 'UP20'::character varying])::text[])))
);


--
-- Name: TABLE result_interval_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.result_interval_type IS '구간 유형. 병합된 구간은 여러 유형을 가진다 (API types 배열)';


--
-- Name: COLUMN result_interval_type.type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.result_interval_type.type IS 'MDD / DOWN20 / UP20';


--
-- Name: stock_asset; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_asset (
    id bigint NOT NULL,
    portfolio_id bigint NOT NULL,
    type character varying(20) NOT NULL,
    name character varying(255) NOT NULL,
    symbol character varying(30) NOT NULL,
    cost bigint DEFAULT 0 NOT NULL,
    CONSTRAINT ck_stock_asset_cost CHECK ((cost >= 0)),
    CONSTRAINT ck_stock_asset_type CHECK (((type)::text = ANY ((ARRAY['ETF'::character varying, 'STOCK'::character varying])::text[])))
);


--
-- Name: TABLE stock_asset; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.stock_asset IS '실행 당시 ETF 및 단일종목 투자 항목';


--
-- Name: COLUMN stock_asset.name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.stock_asset.name IS '실행 당시 종목 표시명';


--
-- Name: COLUMN stock_asset.symbol; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.stock_asset.symbol IS 'API code, 앞자리 0을 보존하는 문자열';


--
-- Name: COLUMN stock_asset.cost; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.stock_asset.cost IS 'API amount, 원 단위 투자금';


--
-- Name: stock_asset_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.stock_asset ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.stock_asset_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: trading_calendar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trading_calendar (
    trade_date date NOT NULL
);


--
-- Name: TABLE trading_calendar; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.trading_calendar IS 'KRX 거래일. 모든 시계열 정렬의 기준 축이며 임시휴장을 반영한다 (계산 정책 §1)';


--
-- Name: trading_calendar_ordinal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trading_calendar_ordinal (
    trade_date date NOT NULL,
    trade_seq integer NOT NULL,
    CONSTRAINT ck_trading_calendar_ordinal_positive CHECK ((trade_seq > 0))
);


--
-- Name: TABLE trading_calendar_ordinal; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.trading_calendar_ordinal IS 'KRX 거래일의 오름차순 서수. 기간과 결측 구간의 교집합 거래일 수를 O(1)로 계산한다';


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    email character varying(255) NOT NULL,
    nickname character varying(30) NOT NULL,
    password character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_login_at timestamp with time zone
);


--
-- Name: TABLE users; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.users IS '사용자';


--
-- Name: COLUMN users.password; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.password IS '비밀번호 해시';


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.users ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: asset_availability_metadata asset_availability_metadata_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asset_availability_metadata
    ADD CONSTRAINT asset_availability_metadata_pkey PRIMARY KEY (singleton);


--
-- Name: asset_master asset_master_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asset_master
    ADD CONSTRAINT asset_master_pkey PRIMARY KEY (asset_id);


--
-- Name: asset_profile asset_profile_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asset_profile
    ADD CONSTRAINT asset_profile_pkey PRIMARY KEY (symbol);


--
-- Name: cash_rate cash_rate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_rate
    ADD CONSTRAINT cash_rate_pkey PRIMARY KEY (rate_date);


--
-- Name: data_version data_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_version
    ADD CONSTRAINT data_version_pkey PRIMARY KEY (id);


--
-- Name: flyway_schema_history flyway_schema_history_pk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.flyway_schema_history
    ADD CONSTRAINT flyway_schema_history_pk PRIMARY KEY (installed_rank);


--
-- Name: issue_dataset_version issue_dataset_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_dataset_version
    ADD CONSTRAINT issue_dataset_version_pkey PRIMARY KEY (id);


--
-- Name: issue_import_attempt issue_import_attempt_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_import_attempt
    ADD CONSTRAINT issue_import_attempt_pkey PRIMARY KEY (id);


--
-- Name: learning_chapter_completion learning_chapter_completion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_chapter_completion
    ADD CONSTRAINT learning_chapter_completion_pkey PRIMARY KEY (id);


--
-- Name: learning_progress learning_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_progress
    ADD CONSTRAINT learning_progress_pkey PRIMARY KEY (id);


--
-- Name: learning_response_item learning_response_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_response_item
    ADD CONSTRAINT learning_response_item_pkey PRIMARY KEY (id);


--
-- Name: learning_response learning_response_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_response
    ADD CONSTRAINT learning_response_pkey PRIMARY KEY (id);


--
-- Name: asset_missing_streak pk_asset_missing_streak; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asset_missing_streak
    ADD CONSTRAINT pk_asset_missing_streak PRIMARY KEY (asset_id, start_trade_seq);


--
-- Name: daily_price pk_daily_price; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_price
    ADD CONSTRAINT pk_daily_price PRIMARY KEY (asset_id, trade_date);


--
-- Name: economic_issue pk_economic_issue; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.economic_issue
    ADD CONSTRAINT pk_economic_issue PRIMARY KEY (dataset_version_id, issue_id);


--
-- Name: result_asset_ratio pk_result_asset_ratio; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_asset_ratio
    ADD CONSTRAINT pk_result_asset_ratio PRIMARY KEY (result_id, asset_type);


--
-- Name: result_daily_value pk_result_daily_value; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_daily_value
    ADD CONSTRAINT pk_result_daily_value PRIMARY KEY (result_id, valuation_date);


--
-- Name: result_interval_asset pk_result_interval_asset; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_interval_asset
    ADD CONSTRAINT pk_result_interval_asset PRIMARY KEY (interval_id, asset_type);


--
-- Name: result_interval_type pk_result_interval_type; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_interval_type
    ADD CONSTRAINT pk_result_interval_type PRIMARY KEY (interval_id, type);


--
-- Name: portfolio portfolio_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portfolio
    ADD CONSTRAINT portfolio_pkey PRIMARY KEY (id);


--
-- Name: result_interval result_interval_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_interval
    ADD CONSTRAINT result_interval_pkey PRIMARY KEY (id);


--
-- Name: result result_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result
    ADD CONSTRAINT result_pkey PRIMARY KEY (id);


--
-- Name: stock_asset stock_asset_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_asset
    ADD CONSTRAINT stock_asset_pkey PRIMARY KEY (id);


--
-- Name: trading_calendar_ordinal trading_calendar_ordinal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trading_calendar_ordinal
    ADD CONSTRAINT trading_calendar_ordinal_pkey PRIMARY KEY (trade_date);


--
-- Name: trading_calendar_ordinal trading_calendar_ordinal_trade_seq_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trading_calendar_ordinal
    ADD CONSTRAINT trading_calendar_ordinal_trade_seq_key UNIQUE (trade_seq);


--
-- Name: trading_calendar trading_calendar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trading_calendar
    ADD CONSTRAINT trading_calendar_pkey PRIMARY KEY (trade_date);


--
-- Name: asset_master uq_asset_master_symbol; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asset_master
    ADD CONSTRAINT uq_asset_master_symbol UNIQUE (symbol);


--
-- Name: issue_dataset_version uq_issue_dataset_version; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.issue_dataset_version
    ADD CONSTRAINT uq_issue_dataset_version UNIQUE (dataset_kind, dataset_version);


--
-- Name: learning_chapter_completion uq_learning_chapter_completion_user_chapter; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_chapter_completion
    ADD CONSTRAINT uq_learning_chapter_completion_user_chapter UNIQUE (user_id, chapter_id);


--
-- Name: learning_progress uq_learning_progress_user; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_progress
    ADD CONSTRAINT uq_learning_progress_user UNIQUE (user_id);


--
-- Name: learning_response_item uq_learning_response_item_response_item; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_response_item
    ADD CONSTRAINT uq_learning_response_item_response_item UNIQUE (response_id, item_id);


--
-- Name: learning_response uq_learning_response_user_chapter_element; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_response
    ADD CONSTRAINT uq_learning_response_user_chapter_element UNIQUE (user_id, chapter_id, element_id);


--
-- Name: result uq_result_portfolio; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result
    ADD CONSTRAINT uq_result_portfolio UNIQUE (portfolio_id);


--
-- Name: users uq_users_email; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT uq_users_email UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: flyway_schema_history_s_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX flyway_schema_history_s_idx ON public.flyway_schema_history USING btree (success);


--
-- Name: idx_asset_master_type_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_asset_master_type_start ON public.asset_master USING btree (type, data_start);


--
-- Name: idx_asset_profile_type_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_asset_profile_type_category ON public.asset_profile USING btree (type, category);


--
-- Name: idx_economic_issue_version_dates; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_economic_issue_version_dates ON public.economic_issue USING btree (dataset_version_id, event_start_date, event_end_date);


--
-- Name: idx_issue_import_attempt_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_issue_import_attempt_version ON public.issue_import_attempt USING btree (dataset_version, started_at);


--
-- Name: idx_portfolio_parent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_portfolio_parent ON public.portfolio USING btree (parent_portfolio_id);


--
-- Name: idx_portfolio_user_saved_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_portfolio_user_saved_at ON public.portfolio USING btree (user_id, saved_at DESC) WHERE ((is_saved = true) AND (parent_portfolio_id IS NULL));


--
-- Name: idx_result_interval_result; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_result_interval_result ON public.result_interval USING btree (result_id);


--
-- Name: idx_stock_asset_portfolio; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_asset_portfolio ON public.stock_asset USING btree (portfolio_id);


--
-- Name: uq_issue_dataset_version_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_issue_dataset_version_active ON public.issue_dataset_version USING btree (dataset_kind) WHERE ((status)::text = 'ACTIVE'::text);


--
-- Name: asset_master trg_asset_master_availability_stale; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_asset_master_availability_stale AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.asset_master FOR EACH STATEMENT EXECUTE FUNCTION public.mark_asset_availability_metadata_stale();


--
-- Name: asset_missing_streak trg_asset_missing_streak_availability_stale; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_asset_missing_streak_availability_stale AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.asset_missing_streak FOR EACH STATEMENT EXECUTE FUNCTION public.mark_asset_availability_metadata_stale();


--
-- Name: daily_price trg_daily_price_availability_stale; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_daily_price_availability_stale AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.daily_price FOR EACH STATEMENT EXECUTE FUNCTION public.mark_asset_availability_metadata_stale();


--
-- Name: result trg_result_issue_contract_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_result_issue_contract_immutable BEFORE UPDATE OF issue_data_version, matching_policy_version ON public.result FOR EACH ROW EXECUTE FUNCTION public.prevent_result_issue_contract_change();


--
-- Name: trading_calendar trg_trading_calendar_availability_stale; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_trading_calendar_availability_stale AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.trading_calendar FOR EACH STATEMENT EXECUTE FUNCTION public.mark_asset_availability_metadata_stale();


--
-- Name: trading_calendar_ordinal trg_trading_calendar_ordinal_availability_stale; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_trading_calendar_ordinal_availability_stale AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON public.trading_calendar_ordinal FOR EACH STATEMENT EXECUTE FUNCTION public.mark_asset_availability_metadata_stale();


--
-- Name: asset_missing_streak asset_missing_streak_asset_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.asset_missing_streak
    ADD CONSTRAINT asset_missing_streak_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES public.asset_master(asset_id) ON DELETE CASCADE;


--
-- Name: daily_price fk_daily_price_asset; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_price
    ADD CONSTRAINT fk_daily_price_asset FOREIGN KEY (asset_id) REFERENCES public.asset_master(asset_id);


--
-- Name: economic_issue fk_economic_issue_version; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.economic_issue
    ADD CONSTRAINT fk_economic_issue_version FOREIGN KEY (dataset_version_id) REFERENCES public.issue_dataset_version(id);


--
-- Name: learning_chapter_completion fk_learning_chapter_completion_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_chapter_completion
    ADD CONSTRAINT fk_learning_chapter_completion_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: learning_progress fk_learning_progress_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_progress
    ADD CONSTRAINT fk_learning_progress_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: learning_response_item fk_learning_response_item_response; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_response_item
    ADD CONSTRAINT fk_learning_response_item_response FOREIGN KEY (response_id) REFERENCES public.learning_response(id) ON DELETE CASCADE;


--
-- Name: learning_response fk_learning_response_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.learning_response
    ADD CONSTRAINT fk_learning_response_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: portfolio fk_portfolio_parent; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portfolio
    ADD CONSTRAINT fk_portfolio_parent FOREIGN KEY (parent_portfolio_id) REFERENCES public.portfolio(id);


--
-- Name: portfolio fk_portfolio_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.portfolio
    ADD CONSTRAINT fk_portfolio_user FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: result_asset_ratio fk_result_asset_ratio_result; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_asset_ratio
    ADD CONSTRAINT fk_result_asset_ratio_result FOREIGN KEY (result_id) REFERENCES public.result(id);


--
-- Name: result_daily_value fk_result_daily_value_result; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_daily_value
    ADD CONSTRAINT fk_result_daily_value_result FOREIGN KEY (result_id) REFERENCES public.result(id);


--
-- Name: result_interval_asset fk_result_interval_asset_interval; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_interval_asset
    ADD CONSTRAINT fk_result_interval_asset_interval FOREIGN KEY (interval_id) REFERENCES public.result_interval(id);


--
-- Name: result_interval fk_result_interval_result; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_interval
    ADD CONSTRAINT fk_result_interval_result FOREIGN KEY (result_id) REFERENCES public.result(id);


--
-- Name: result_interval_type fk_result_interval_type_interval; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result_interval_type
    ADD CONSTRAINT fk_result_interval_type_interval FOREIGN KEY (interval_id) REFERENCES public.result_interval(id);


--
-- Name: result fk_result_portfolio; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.result
    ADD CONSTRAINT fk_result_portfolio FOREIGN KEY (portfolio_id) REFERENCES public.portfolio(id);


--
-- Name: stock_asset fk_stock_asset_portfolio; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_asset
    ADD CONSTRAINT fk_stock_asset_portfolio FOREIGN KEY (portfolio_id) REFERENCES public.portfolio(id);


--
-- Name: trading_calendar_ordinal trading_calendar_ordinal_trade_date_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trading_calendar_ordinal
    ADD CONSTRAINT trading_calendar_ordinal_trade_date_fkey FOREIGN KEY (trade_date) REFERENCES public.trading_calendar(trade_date);


--
-- PostgreSQL database dump complete
--

\unrestrict rf0YG1I25qElQezaVYgTXwkocVG9FOoh5oanLMItKx7TxVJu5mVEHjDkyhKoG9Q


from classet_spark.candidate_policy import (
    canonicalize_url,
    classify_candidate,
    clean_title,
    is_economy_theme,
    korea_scope,
    parse_themes,
    source_language,
    domain_matches,
    KOREAN_SOURCE_DOMAINS,
    TRUSTED_DOMAINS,
    title_from_url,
)


def classify(title: str, *, domain: str = "example.com", locations: str = "", translation: str = ""):
    return classify_candidate(
        title=title,
        url="https://example.com/article",
        themes=[],
        v2_locations=locations,
        translation_info=translation,
        domain=domain,
    )


def test_domain_label_boundary_for_every_policy_domain():
    for domains in (KOREAN_SOURCE_DOMAINS, TRUSTED_DOMAINS):
        for domain in domains:
            assert domain_matches(domain.upper(), domains)
            assert domain_matches("news." + domain, domains)
            assert not domain_matches("lookalike" + domain, domains)
            assert not domain_matches(domain + ".example", domains)
        assert not domain_matches(None, domains)
        assert not domain_matches("", domains)
    assert classify("Outbreak update", domain="senate.com")["koreaScope"] == "GLOBAL"
    assert classify("Outbreak update", domain="news.nate.com")["koreaScope"] == "KOREAN_SOURCE"


def test_trust_score_requires_domain_boundary():
    title = "Iran war threatens crude oil price and shipping"
    base = classify(title)["candidateScore"]
    assert classify(title, domain="notreuters.com")["candidateScore"] == base
    assert classify(title, domain="reuters.com.example")["candidateScore"] == base
    assert classify(title, domain="NEWS.REUTERS.COM")["candidateScore"] == base + 4


def test_direct_korea_economy_candidate():
    result = classify(
        "South Korea stocks fall as Bank of Korea discusses interest rate cut",
        locations="1#Seoul, South Korea#KS#KS11#37.5#127.0#-",
    )
    assert result["koreaScope"] == "DIRECT_GEO"
    assert "DIRECT_KOREA" in result["candidateReasons"]
    assert "RATES_LIQUIDITY" in result["transmissionChannels"]


def test_korean_source_is_distinct_from_direct_geo():
    result = classify(
        "Federal Reserve rate cut may reshape global bond markets",
        domain="news.hankyung.com",
        translation="srclc:kor;eng:google",
    )
    assert result["koreaScope"] == "KOREAN_SOURCE"
    assert "DIRECT_KOREA" in result["candidateReasons"]
    assert "GLOBAL_TRANSMISSION" in result["candidateReasons"]


def test_global_war_with_energy_channel_is_kept():
    result = classify("Iran war threatens crude oil price and shipping")
    assert result["koreaScope"] == "GLOBAL"
    assert "GLOBAL_TRANSMISSION" in result["candidateReasons"]
    assert "CONTEXT_WATCH" in result["candidateReasons"]
    assert "ENERGY_COMMODITY" in result["transmissionChannels"]


def test_irrelevant_sports_story_is_removed():
    result = classify("Local football club wins championship")
    assert result["candidateReasons"] == []
    assert result["isCandidate"] is False


def test_substrings_do_not_trigger_trade_or_war_channels():
    result = classify("Celebrity tribute reviews the new Star Wars movie")
    assert result["transmissionChannels"] == []
    assert result["candidateReasons"] == []


def test_ambiguous_sports_trade_and_brand_chip_are_not_candidates():
    assert classify("Lakers prepare to trade a rookie player")["candidateReasons"] == []
    assert classify("Celebrity gossip from Chip Chick")["candidateReasons"] == []


def test_contextual_trade_and_chip_language_is_retained():
    trade = classify("Australia braces for tariff and international trade shock")
    chips = classify("Semiconductor chip export demand lifts the global market")
    assert "TRADE_EXPORT" in trade["transmissionChannels"]
    assert "SUPPLY_CHAIN" in chips["transmissionChannels"]


def test_local_foreign_economic_story_without_korea_transmission_is_removed():
    result = classify("New Zealand Trade Data Due On Monday")
    assert result["candidateReasons"] == []


def test_major_global_policy_and_strategic_shock_are_retained():
    tariff = classify("China bans semiconductor exports as US tariff fight escalates")
    oil = classify("OPEC cuts crude oil output after Middle East disruption")
    assert "GLOBAL_TRANSMISSION" in tariff["candidateReasons"]
    assert "GLOBAL_TRANSMISSION" in oil["candidateReasons"]


def test_systemic_foreign_election_with_market_effect_is_retained():
    result = classify("Stocks jump on optimism over French election")
    assert "POLICY_REGIME" in result["transmissionChannels"]
    assert "GLOBAL_TRANSMISSION" in result["candidateReasons"]


def test_historical_compact_nkorea_slug_is_a_korea_signal():
    result = classify("Asian stocks slump on profit taking after US NKorea tensions")
    assert "DIRECT_KOREA" in result["candidateReasons"]


def test_direct_korea_theme_without_title_evidence_is_removed():
    result = classify_candidate(
        title="38 tourists reported missing on Jeju island",
        url="https://example.com/story",
        themes=["ECON_TOURISM"],
        v2_locations="1#Jeju, South Korea#KS#KS01#33.4#126.5#-",
        translation_info="",
        domain="example.com",
    )
    assert result["candidateReasons"] == []


def test_korean_company_award_is_not_an_economic_event():
    result = classify_candidate(
        title="한국석유공사 사장 대한민국 봉사 대상 수상",
        url="https://metroseoul.co.kr/story",
        themes=["ECON_ENERGY"],
        v2_locations="",
        translation_info="srclc:kor;eng:google",
        domain="metroseoul.co.kr",
    )
    assert result["candidateReasons"] == []


def test_korea_martial_law_is_kept_without_economy_words():
    result = classify("South Korea president declares emergency martial law")
    assert "DIRECT_KOREA" in result["candidateReasons"]
    assert "CONTEXT_WATCH" in result["candidateReasons"]


def test_historical_korean_war_story_is_context_only():
    result = classify_candidate(
        title="Korean War massacres: still seeking truth 73 years on",
        url="https://example.com/history",
        themes=[],
        v2_locations="",
        translation_info="srclc:eng",
        domain="hani.co.kr",
    )
    assert result["candidateReasons"] == ["CONTEXT_WATCH"]


def test_medical_gas_and_metaphorical_war_are_not_economic_shocks():
    assert classify("Pulmonary gas exchange in long COVID patients")["candidateReasons"] == []
    assert classify("Credit war intensifies between two political parties")["candidateReasons"] == []


def test_welfare_sanction_is_not_a_trade_sanction():
    assert classify("New Universal Credit sanction rules announced")["candidateReasons"] == []
    actual = classify("US economic sanctions against Russia disrupt oil exports")
    assert "GLOBAL_TRANSMISSION" in actual["candidateReasons"]


def test_routine_share_purchase_article_is_not_a_macro_event():
    result = classify("Fund Acquires 52,348 Shares of Taiwan Semiconductor")
    assert result["candidateReasons"] == []


def test_routine_executive_appointment_is_not_a_macro_event():
    result = classify("MetLife Names New Global Head of Insurance Asset Management")
    assert result["candidateReasons"] == []


def test_won_as_past_tense_is_not_a_korea_signal():
    result = classify("ATFX won best liquidity provider award")
    assert "DIRECT_KOREA" not in result["candidateReasons"]


def test_gkg_helpers():
    assert clean_title("x<PAGE_TITLE>Fed &amp; markets</PAGE_TITLE>") == "Fed & markets"
    assert clean_title("<PAGE_TITLE>inﬂation outlook</PAGE_TITLE>") == "inflation outlook"
    assert parse_themes("OLD_A;OLD_B", "ECON_TEST,4;HEALTH_TEST,7") == ["ECON_TEST", "HEALTH_TEST"]
    assert source_language("srclc:kor;eng:google", "TRANSLINGUAL") == "kor"
    assert korea_scope("", "", "sub.yonhapnews.co.kr") == "KOREAN_SOURCE"
    assert canonicalize_url("HTTPS://Example.COM/a/?utm_source=x&b=2#part") == "https://example.com/a?b=2"
    assert title_from_url("https://reuters.com/article/us-southkorea-stocks-close-idUSKBN1AR1AA") == "Us southkorea stocks close"
    assert title_from_url("https://example.com/article/20170424150000") == ""


def test_theme_matching_uses_parsed_values_not_taxonomy_substrings():
    assert is_economy_theme(["ECON_STOCKMARKET"])
    assert is_economy_theme(["WB_1235_INFLATION"])
    assert not is_economy_theme(["TAX_ECON_PRICE"])
    assert not is_economy_theme(["FINANCIAL"])
    assert not is_economy_theme(["TRADE_AGREEMENT"])


def test_taxonomy_only_theme_does_not_create_a_candidate():
    result = classify_candidate(
        title="Celebrity appears at a television awards ceremony",
        url="https://example.com/entertainment",
        themes=["TAX_ECON_PRICE"],
        v2_locations="1#Seoul#KS#KS11#37.5#127.0#-",
        translation_info="",
        domain="example.com",
    )
    assert result["candidateReasons"] == []


def test_secondary_korea_location_does_not_make_global_story_direct():
    result = classify_candidate(
        title="3 Top Dividend-Paying Utility Stocks to Buy in November",
        url="https://example.com/investing/korea-section",
        themes=["ECON_STOCKMARKET"],
        v2_locations="1#Seoul#KS#KS11#37.5#127.0#-",
        translation_info="",
        domain="example.com",
    )
    assert "DIRECT_KOREA" not in result["candidateReasons"]


def test_url_section_name_is_not_semantic_evidence_when_title_exists():
    result = classify_candidate(
        title="The Chronicle - Breaking news",
        url="https://example.com/economy/trade/export/story",
        themes=[],
        v2_locations="",
        translation_info="",
        domain="example.com",
    )
    assert result["candidateReasons"] == []


def test_korean_economic_title_on_korean_source_is_retained():
    result = classify_candidate(
        title="한국은행 기준금리 인하와 원화 환율 전망",
        url="https://example.com/article",
        themes=[],
        v2_locations="",
        translation_info="srclc:kor;eng:google",
        domain="example.com",
    )
    assert "DIRECT_KOREA" in result["candidateReasons"]
    assert "RATES_LIQUIDITY" in result["transmissionChannels"]

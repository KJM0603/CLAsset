"""Shared policy vocabulary and a small Python reference implementation.

The production job expresses the same policy with Spark SQL columns.  This
module intentionally has no Spark dependency so policy examples can be tested
on a developer machine and used by the Python/Spark diff tool.
"""

from __future__ import annotations

from html import unescape
import re
from unicodedata import normalize
from urllib.parse import unquote, urlsplit, urlunsplit


KOREA_TERMS = (
    "south korea", "north korea", "n korea", "nkorea", "korea", "korean", "seoul", "kospi", "kosdaq",
    "bank of korea", "korean won", "won currency", "krw",
    "한국", "대한민국", "서울", "코스피", "코스닥", "한국은행", "원화",
)

ECONOMY_TERMS = (
    "economy", "economic", "inflation", "recession", "growth", "gdp",
    "stock", "stocks", "share", "shares", "market", "bond", "yield", "currency", "export",
    "import", "tariff", "semiconductor", "liquidity",
    "central bank", "interest rate", "rate hike", "rate cut", "investment",
    "supply chain", "oil", "natural gas", "gas price", "banking", "credit", "fiscal",
    "international trade", "trade war", "trade policy", "trade data",
    "trade deficit", "trade surplus", "trade deal", "trade shock",
    "chip industry", "chip export", "chip maker", "chip demand", "chip sanction",
    "경제", "증시", "주식", "코스피", "코스닥", "금리", "환율", "원화",
    "채권", "수출", "수입", "무역", "관세", "반도체", "유가", "물가",
    "인플레이션", "금융", "은행", "대출", "부동산", "예산", "재정",
    "투자", "공급망", "고용", "실업", "성장률", "국내총생산", "비트코인", "관광",
)

NON_EVENT_TITLE_TERMS = (
    "award", "awards", "wins best", "certification", "job opening",
    "job vacancy", "hiring", "acquires", "global head of", "credit war",
    "봉사 대상", "수상", "시상식", "채용",
)

RETROSPECTIVE_TERMS = (
    "years on", "years ago", "decades ago", "anniversary", "historical",
    "history of", "forgotten war", "actually do remember", "년 전", "주년", "과거사", "역사 속",
)

ECONOMY_THEME_PREFIXES = (
    "ECON_",
)

ECONOMY_THEME_EXACT = (
    "EPU_ECONOMY", "WB_698_TRADE",
    "WB_1206_MACROECONOMIC", "WB_1208_MACROECONOMIC", "WB_2670_JOBS",
    "WB_1235_INFLATION", "WB_1230_EXCHANGE_RATES",
    "WB_1240_INTEREST_RATES",
)

TRANSMISSION_TERMS = {
    "RATES_LIQUIDITY": (
        "federal reserve", "central bank", "interest rate",
        "rate hike", "rate cut", "liquidity", "monetary policy",
        "한국은행", "기준금리", "금리 인상", "금리 인하", "통화정책", "유동성",
    ),
    "TRADE_EXPORT": (
        "international trade", "trade war", "trade policy", "trade data",
        "trade deficit", "trade surplus", "trade deal", "trade shock",
        "tariff", "export", "import", "economic sanctions", "trade sanctions",
        "sanctions on", "sanctions against", "embargo",
        "수출", "수입", "무역", "관세", "제재", "수출 규제",
    ),
    "SUPPLY_CHAIN": (
        "semiconductor", "chip industry", "chip export", "chip maker",
        "chip demand", "chip sanction", "supply chain", "shipping",
        "automobile", "battery", "rare earth", "반도체", "공급망", "자동차", "배터리", "희토류",
    ),
    "ENERGY_COMMODITY": (
        "crude oil", "oil price", "natural gas", "opec", "energy price",
        "commodity", "원유", "유가", "천연가스", "석유", "에너지 가격", "원자재",
    ),
    "HEALTH_ACTIVITY": (
        # "코로나19"/"covid19" are listed separately because the term boundary
        # rejects a trailing digit: "코로나" alone cannot match "코로나19", the
        # dominant Korean spelling.  "covid-19" already matches via "covid".
        "pandemic", "covid", "covid19", "coronavirus", "outbreak", "lockdown",
        "quarantine", "팬데믹", "코로나", "코로나19", "감염병", "봉쇄", "격리",
    ),
    "GEOPOLITICAL_RISK": (
        "war", "invasion", "military conflict", "missile", "nuclear",
        "martial law", "coup", "geopolitical", "전쟁", "침공", "군사 충돌", "미사일", "핵", "계엄", "쿠데타", "지정학",
    ),
    "FINANCIAL_RISK": (
        "financial crisis", "bank failure", "bank collapse", "default",
        "credit risk", "recession", "inflation shock", "금융위기", "은행 파산", "부도", "신용위험", "경기침체", "인플레이션 충격",
    ),
    "POLICY_REGIME": (
        "election", "referendum", "government policy", "tax reform", "tax cut",
        "fiscal policy", "presidential policy", "대선", "선거", "국민투표", "정부 정책", "세제 개편",
    ),
}

WATCH_CHANNELS = {"HEALTH_ACTIVITY", "GEOPOLITICAL_RISK"}

GLOBAL_IMPACT_TERMS = (
    "united states", "u.s.", "federal reserve", "fed", "trump",
    "china", "chinese", "japan", "european union", "europe", "european", "ecb",
    "france", "french", "macron", "le pen", "russia",
    "ukraine", "iran", "israel", "middle east", "opec", "imf",
    "world bank", "wto", "g7", "g20", "global", "worldwide",
    "semiconductor", "chip export", "rare earth", "crude oil", "oil price",
    "natural gas", "pandemic", "covid", "coronavirus", "lockdown",
    "tariff", "economic sanctions", "trade sanctions", "sanctions on",
    "sanctions against", "embargo", "export ban", "export control",
    "trade war", "war", "invasion", "military conflict", "crisis",
    "shock", "shortage", "disruption", "collapse", "default",
    "미국", "연준", "중국", "일본", "유럽연합", "유럽중앙은행", "러시아",
    "우크라이나", "이란", "이스라엘", "중동", "반도체", "희토류",
    "원유", "유가", "천연가스", "팬데믹", "코로나", "봉쇄", "관세",
    "제재", "수출 금지", "수출 통제", "무역전쟁", "전쟁", "침공",
    "금융위기", "충격", "부족", "중단", "붕괴", "부도",
)

KOREAN_SOURCE_DOMAINS = (
    "yna.co.kr", "yonhapnews.co.kr", "kbs.co.kr", "mbc.co.kr", "sbs.co.kr",
    "chosun.com", "joongang.co.kr", "donga.com", "hani.co.kr", "mk.co.kr",
    "hankyung.com", "sedaily.com", "edaily.co.kr", "newsis.com",
    "koreaherald.com", "koreatimes.co.kr", "koreajoongangdaily.joins.com",
    "heraldcorp.com", "heraldk.com", "kmib.co.kr", "nate.com", "metroseoul.co.kr",
)

TRUSTED_DOMAINS = (
    "reuters.com", "apnews.com", "afp.com", "yonhapnews.co.kr",
    "koreaherald.com", "koreatimes.co.kr", "cnbc.com", "bloomberg.com",
    "ft.com", "wsj.com", "marketwatch.com",
)

TRACKING_PARAMETERS = {
    "fbclid", "gclid", "mc_cid", "mc_eid", "ref", "source",
    "utm_campaign", "utm_content", "utm_medium", "utm_source", "utm_term",
}

PAGE_TITLE = re.compile(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>", re.IGNORECASE | re.DOTALL)
HTML_TAG = re.compile(r"<[^>]+>")
SPACE = re.compile(r"\s+")
DIRECT_GEO = re.compile(r"#(?:KS|KN)#", re.IGNORECASE)
SOURCE_LANGUAGE = re.compile(r"(?:^|;)srclc:([a-z]{3})(?:;|$)", re.IGNORECASE)


def clean_title(extras: str) -> str:
    match = PAGE_TITLE.search(extras or "")
    if not match:
        return ""
    decoded = normalize("NFKC", unescape(match.group(1)))
    return SPACE.sub(" ", HTML_TAG.sub("", decoded)).strip()


def title_from_url(url: str) -> str:
    """Recover a conservative display title when historical GKG omits PAGE_TITLE.

    Older GKG rows frequently leave ExtrasXML empty.  A readable URL slug is
    better evidence than treating every article title as an empty string, but
    opaque IDs are deliberately rejected.
    """
    try:
        segments = [unquote(item) for item in urlsplit(url).path.split("/") if item]
    except ValueError:
        return ""
    for segment in reversed(segments):
        value = re.sub(r"\.(?:html?|shtml?|php|aspx?)$", "", segment, flags=re.IGNORECASE)
        value = re.sub(r"-id[A-Z0-9]+$", "", value, flags=re.IGNORECASE)
        value = re.sub(r"(?:^|[-_])\d{6,}(?=$|[-_])", " ", value)
        value = SPACE.sub(" ", re.sub(r"[-_+]+", " ", value)).strip()
        words = re.findall(r"[A-Za-z가-힣]{2,}", value)
        if len(words) >= 3 and len(value) >= 12:
            return normalize("NFKC", value[0].upper() + value[1:])
    return ""


def canonicalize_url(value: str) -> str:
    try:
        parts = urlsplit(value.strip())
    except ValueError:
        return value.strip()
    if parts.scheme.lower() not in {"http", "https"} or not parts.hostname:
        return value.strip()
    query = sorted(
        item
        for item in parts.query.split("&")
        if item and item.partition("=")[0].casefold() not in TRACKING_PARAMETERS
    )
    authority = parts.netloc.casefold()
    path = re.sub(r"/{2,}", "/", parts.path).rstrip("/") or "/"
    return urlunsplit((parts.scheme.casefold(), authority, path, "&".join(query), ""))


def source_language(translation_info: str, stream: str) -> str:
    match = SOURCE_LANGUAGE.search(translation_info or "")
    if match:
        return match.group(1).lower()
    return "eng" if stream == "ENGLISH" else "unknown"


def korea_scope(v2_locations: str, translation_info: str, domain: str) -> str:
    if DIRECT_GEO.search(v2_locations or ""):
        return "DIRECT_GEO"
    if is_korean_source(translation_info, domain):
        return "KOREAN_SOURCE"
    return "GLOBAL"


def domain_matches(domain: str | None, domains: tuple[str, ...]) -> bool:
    """Match the source domain itself or a subdomain, not a lookalike suffix."""
    lowered_domain = (domain or "").casefold()
    return any(
        lowered_domain == item or lowered_domain.endswith("." + item)
        for item in domains
    )


def is_korean_source(translation_info: str, domain: str) -> bool:
    language = source_language(translation_info, "TRANSLINGUAL")
    return language == "kor" or domain_matches(domain, KOREAN_SOURCE_DOMAINS)


def parse_themes(themes: str, v2_themes: str) -> list[str]:
    raw = v2_themes or themes or ""
    values = []
    for item in raw.split(";"):
        value = item.split(",", 1)[0].strip()
        if value and value not in values:
            values.append(value)
    return values


def is_economy_theme(themes: list[str]) -> bool:
    """Match parsed GDELT theme values, never arbitrary taxonomy substrings."""
    exact = set(ECONOMY_THEME_EXACT)
    for value in themes:
        normalized = value.strip().upper()
        if normalized in exact or any(normalized.startswith(prefix) for prefix in ECONOMY_THEME_PREFIXES):
            return True
    return False


def transmission_channels(corpus: str) -> list[str]:
    lowered = corpus.casefold()
    return [
        channel
        for channel, terms in TRANSMISSION_TERMS.items()
        if any(_contains_term(lowered, term) for term in terms)
    ]


def _contains_term(corpus: str, term: str) -> bool:
    escaped = re.escape(term.casefold()).replace(r"\ ", r"\s+")
    return re.search(rf"(?<![0-9a-z]){escaped}(?![0-9a-z])", corpus) is not None


def classify_candidate(
    *, title: str, url: str, themes: list[str], v2_locations: str,
    translation_info: str, domain: str,
) -> dict[str, object]:
    """Return explainable three-net policy fields for one normalized article."""
    scope = korea_scope(v2_locations, translation_info, domain)
    korean_source = is_korean_source(translation_info, domain)
    semantic_text = (title.strip() or url).casefold()
    title_korea = any(_contains_term(semantic_text, term) for term in KOREA_TERMS)
    hard_negative = any(_contains_term(semantic_text, term) for term in NON_EVENT_TITLE_TERMS)
    current_event = not any(_contains_term(semantic_text, term) for term in RETROSPECTIVE_TERMS)
    explicit_economy = not hard_negative and any(_contains_term(semantic_text, term) for term in ECONOMY_TERMS)
    theme_economy = is_economy_theme(themes)
    channels = transmission_channels(semantic_text)
    global_impact = any(_contains_term(semantic_text, term) for term in GLOBAL_IMPACT_TERMS)
    reasons: list[str] = []
    has_watch = any(channel in WATCH_CHANNELS for channel in channels)
    direct_signal = title_korea or (korean_source and explicit_economy)
    if current_event and ((title_korea and (explicit_economy or has_watch)) or (korean_source and explicit_economy)):
        reasons.append("DIRECT_KOREA")
    if current_event and channels and explicit_economy and global_impact:
        reasons.append("GLOBAL_TRANSMISSION")
    if has_watch and (explicit_economy or title_korea or korean_source):
        reasons.append("CONTEXT_WATCH")
    # candidateScore is the experiment/sweep surface.  Keep the frozen v1
    # representative formula separate so changing candidate weights cannot
    # silently change the article body sent to GMS.
    representative_score = 0
    if "DIRECT_KOREA" in reasons:
        if title_korea and explicit_economy:
            representative_score += 20
        elif korean_source and explicit_economy:
            representative_score += 16
        else:
            representative_score += 10
    representative_score += 12 if "GLOBAL_TRANSMISSION" in reasons else 0
    representative_score += 6 if "CONTEXT_WATCH" in reasons else 0
    representative_score += min(12, len(channels) * 3)
    representative_score += 4 if domain_matches(domain, TRUSTED_DOMAINS) else 0
    candidate_score = representative_score
    return {
        "koreaScope": scope,
        "titleKoreaSignal": title_korea,
        "koreanSourceSignal": korean_source,
        "explicitEconomySignal": explicit_economy,
        "themeEconomySignal": theme_economy,
        "globalImpactSignal": global_impact,
        "hardNegativeSignal": hard_negative,
        "currentEventSignal": current_event,
        "transmissionChannels": channels,
        "candidateReasons": reasons,
        "candidateScore": candidate_score,
        # The initial values are numerically equal, but the expressions are
        # deliberately separate: future candidate-score sweeps must not alter
        # the representative selected for the GMS chain.
        "representativeScore": representative_score,
        "isCandidate": bool(reasons),
    }

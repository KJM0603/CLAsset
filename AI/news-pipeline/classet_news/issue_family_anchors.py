"""Fixed, reviewable aliases used by the issue-family merge policy.

This deliberately is not a general named-entity recognizer.  Adding an alias
changes matching behaviour, so additions require a policy-version bump and
test coverage.
"""

from __future__ import annotations

import re
from collections.abc import Iterable


ANCHOR_POLICY_VERSION = "anchors-v1"


# Canonical IDs are intentionally limited to the v1 policy described in the
# issue-family plan. Country and region names are not anchors.
ANCHOR_ALIASES: dict[str, tuple[str, ...]] = {
    "BANK_OF_KOREA": ("한국은행", "bank of korea", "bok"),
    "FEDERAL_RESERVE": (
        "federal reserve", "fomc", "the fed", "연방준비제도", "연준", "연방공개시장위원회",
    ),
    "BANK_OF_JAPAN": ("bank of japan", "boj", "일본은행"),
    "EUROPEAN_CENTRAL_BANK": ("european central bank", "ecb", "유럽중앙은행"),
    "PEOPLES_BANK_OF_CHINA": ("people's bank of china", "pboc", "중국인민은행"),
    "KOREA_MINISTRY_OF_ECONOMY_AND_FINANCE": ("기획재정부", "ministry of economy and finance"),
    "KOREA_FINANCIAL_SERVICES_COMMISSION": ("금융위원회", "financial services commission"),
    "KOREA_FINANCIAL_SUPERVISORY_SERVICE": ("금융감독원", "financial supervisory service", "fss"),
    "KOREA_EXCHANGE": ("한국거래소", "korea exchange", "krx"),
    "US_TREASURY": ("u.s. treasury", "us treasury", "treasury department", "미 재무부", "미국 재무부"),
    "US_DEPARTMENT_OF_LABOR": ("u.s. department of labor", "us department of labor", "미 노동부", "미국 노동부"),
    "STATISTICS_KOREA": ("통계청", "statistics korea"),
    "KOSPI": ("kospi", "코스피"),
    "KOSDAQ": ("kosdaq", "코스닥"),
    "SP_500": ("s&p 500", "s&p500", "standard & poor's 500", "스탠더드앤드푸어스 500"),
    "NASDAQ": ("nasdaq", "나스닥"),
    "DOW_JONES": ("dow jones", "다우존스"),
    "NIKKEI_225": ("nikkei 225", "nikkei", "닛케이 225", "닛케이"),
}


def _contains_alias(text: str, alias: str) -> bool:
    """Match ASCII aliases on token boundaries and Korean aliases literally."""
    normalized_text = " ".join(text.casefold().split())
    normalized_alias = " ".join(alias.casefold().split())
    if re.search(r"[가-힣]", normalized_alias):
        return normalized_alias in normalized_text
    return re.search(r"(?<![a-z0-9])" + re.escape(normalized_alias) + r"(?![a-z0-9])", normalized_text) is not None


def anchors_in_texts(texts: Iterable[str]) -> set[str]:
    """Return canonical anchors present in any supplied, untrusted text."""
    values = [value for value in texts if isinstance(value, str)]
    return {
        canonical_id
        for canonical_id, aliases in ANCHOR_ALIASES.items()
        if any(_contains_alias(value, alias) for value in values for alias in aliases)
    }


def anchor_mentions(text: str) -> set[str]:
    """Return anchors mentioned in one string; used for conflict-veto context."""
    return anchors_in_texts((text,))

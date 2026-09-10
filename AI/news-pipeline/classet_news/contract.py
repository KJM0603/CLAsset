"""v4.1 contract constants and strict parsing helpers."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any
from urllib.parse import urlsplit


ASSET_CLASSES = {"EQUITY", "BOND", "GOLD", "CASH"}
SOURCE_TYPES = {"OFFICIAL", "PRESS", "RESEARCH"}
INTERVAL_TYPES = {"MDD", "DOWN20", "UP20"}
NOTICE = "경제 이슈는 같은 기간에 관측된 맥락이며 가격 변동의 단일 원인이나 확정적 인과관계를 뜻하지 않습니다."


class ContractError(ValueError):
    """Raised when input cannot satisfy the v4.1 contract."""


class IssueDataUnavailable(ContractError):
    """Map this error to HTTP 503 ISSUE_DATA_UNAVAILABLE in the backend."""


def require_object(value: Any, field: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ContractError(f"{field}: object required")
    return value


def require_list(value: Any, field: str) -> list[Any]:
    if not isinstance(value, list):
        raise ContractError(f"{field}: array required")
    return value


def require_string(value: Any, field: str, *, allow_empty: bool = False) -> str:
    if not isinstance(value, str) or (not allow_empty and not value.strip()):
        raise ContractError(f"{field}: non-empty string required")
    return value.strip()


def parse_date(value: Any, field: str) -> date:
    text = require_string(value, field)
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise ContractError(f"{field}: YYYY-MM-DD required") from exc


def parse_utc(value: Any, field: str) -> datetime:
    text = require_string(value, field)
    if not text.endswith("Z"):
        raise ContractError(f"{field}: UTC timestamp ending in Z required")
    try:
        parsed = datetime.fromisoformat(text[:-1] + "+00:00")
    except ValueError as exc:
        raise ContractError(f"{field}: invalid ISO-8601 timestamp") from exc
    return parsed.astimezone(timezone.utc)


def require_http_url(value: Any, field: str) -> str:
    text = require_string(value, field)
    parts = urlsplit(text)
    if parts.scheme not in {"http", "https"} or not parts.netloc:
        raise ContractError(f"{field}: HTTP(S) URL required")
    return text

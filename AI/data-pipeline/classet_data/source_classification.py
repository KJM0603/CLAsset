"""Conservative, auditable source-type classification for newly fetched articles."""
from __future__ import annotations

from functools import lru_cache
from importlib.resources import files
import json
from urllib.parse import urlsplit


SOURCE_TYPES = {"OFFICIAL", "PRESS", "RESEARCH"}


def _domain(value: str) -> str:
    return value.strip().rstrip(".").encode("idna").decode("ascii").casefold()


def _matches(host: str, domain: str) -> bool:
    return host == domain or host.endswith("." + domain)


@lru_cache(maxsize=1)
def _policy() -> tuple[set[str], set[str]]:
    try:
        raw = files("classet_data").joinpath("source_type_domains.v1.json").read_text(encoding="utf-8")
        value = json.loads(raw)
        official = value["officialDomains"]
        research = value["researchDomains"]
        if not isinstance(official, list) or not isinstance(research, list):
            raise ValueError("SOURCE_TYPE_POLICY_INVALID")
        official_domains = {_domain(item) for item in official if isinstance(item, str) and item.strip()}
        research_domains = {_domain(item) for item in research if isinstance(item, str) and item.strip()}
        if not official_domains or not research_domains:
            raise ValueError("SOURCE_TYPE_POLICY_INVALID")
        return official_domains, research_domains
    except (OSError, KeyError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        raise ValueError("SOURCE_TYPE_POLICY_INVALID") from exc


def classify_source_type(url: str) -> str:
    """Return a known source type; unknown domains deliberately remain PRESS.

    The classifier never infers OFFICIAL from article text or a publisher label.  A domain
    must be explicitly listed, which prevents an untrusted site from receiving the
    “공식 원문” label merely by choosing an official-looking name.
    """
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("SOURCE_URL_INVALID")
    host = _domain(parsed.hostname)
    official_domains, research_domains = _policy()
    if any(_matches(host, domain) for domain in research_domains):
        return "RESEARCH"
    if any(_matches(host, domain) for domain in official_domains):
        return "OFFICIAL"
    return "PRESS"

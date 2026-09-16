"""Reference matching semantics for the versioned policy registry.

This module is experimental Phase-0/1 infrastructure.  It does not replace
the production candidate policy until a sealed holdout and population-cost
gate approve the registry snapshot.
"""
from __future__ import annotations

from datetime import date
from html import unescape
import re
from typing import Any, Iterable
from unicodedata import normalize

from .policy_registry import active_entries


HTML_TAG = re.compile(r"<[^>]+>")
SPACE = re.compile(r"\s+")
RE2_SPACE = r"[\s\p{Z}\x{0085}\x{000B}\x{001C}-\x{001F}]+"


class RegistryMatcherError(ValueError):
    pass


def normalize_text(value: str) -> str:
    """Apply the same one-pass entity, NFKC, tag, and space policy as titles."""
    decoded = normalize("NFKC", unescape(value or ""))
    return SPACE.sub(" ", HTML_TAG.sub("", decoded)).strip().casefold()


def contains_term(normalized_corpus: str, term: str) -> bool:
    normalized_term = normalize_text(term)
    if not normalized_term:
        return False
    escaped = re.escape(normalized_term).replace(r"\ ", r"\s+")
    return re.search(rf"(?<![0-9a-z]){escaped}(?![0-9a-z])", normalized_corpus) is not None


def entries_by_category(
    snapshot: dict[str, Any], *, on_date: date, statuses: Iterable[str] = ("DRAFT",),
) -> dict[str, list[dict[str, Any]]]:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for entry in active_entries(snapshot, on_date=on_date, statuses=statuses):
        grouped.setdefault(entry["category"], []).append(entry)
    return {category: grouped[category] for category in sorted(grouped)}


def matching_entry_ids(
    text: str, snapshot: dict[str, Any], *, on_date: date,
    statuses: Iterable[str] = ("DRAFT",),
) -> list[str]:
    corpus = normalize_text(text)
    matches = []
    for entry in active_entries(snapshot, on_date=on_date, statuses=statuses):
        if any(contains_term(corpus, phrase) for phrase in (entry["term"], *entry["aliases"])):
            matches.append(entry["id"])
    return sorted(matches)


def matching_categories(
    text: str, snapshot: dict[str, Any], *, on_date: date,
    statuses: Iterable[str] = ("DRAFT",),
) -> list[str]:
    corpus = normalize_text(text)
    categories = []
    for category, entries in entries_by_category(snapshot, on_date=on_date, statuses=statuses).items():
        if any(
            contains_term(corpus, phrase)
            for entry in entries
            for phrase in (entry["term"], *entry["aliases"])
        ):
            categories.append(category)
    return categories


def re2_term_regex(terms: Iterable[str]) -> str:
    normalized_terms = []
    for term in terms:
        normalized = normalize_text(term)
        if not normalized:
            raise RegistryMatcherError("EMPTY_REGISTRY_TERM")
        if "'" in normalized or any(ord(character) < 32 for character in normalized):
            raise RegistryMatcherError("UNSAFE_SQL_REGISTRY_TERM")
        normalized_terms.append(re.escape(normalized).replace(r"\ ", RE2_SPACE))
    unique = sorted(set(normalized_terms), key=lambda item: (-len(item), item))
    if not unique:
        raise RegistryMatcherError("REGISTRY_TERMS_REQUIRED")
    return r"(^|[^0-9a-z])(" + "|".join(unique) + r")([^0-9a-z]|$)"


def re2_patterns_by_category(
    snapshot: dict[str, Any], *, on_date: date,
    statuses: Iterable[str] = ("DRAFT",),
) -> dict[str, str]:
    patterns = {}
    for category, entries in entries_by_category(snapshot, on_date=on_date, statuses=statuses).items():
        patterns[category] = re2_term_regex(
            phrase for entry in entries for phrase in (entry["term"], *entry["aliases"])
        )
    return patterns

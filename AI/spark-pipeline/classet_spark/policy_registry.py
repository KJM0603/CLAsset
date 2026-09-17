"""Versioned market-event taxonomy and temporal lexicon registry.

The default files are DRAFT Phase-0 artifacts.  Loading them does not change
the production candidate policy.  A production caller must additionally
require ``status == ACTIVE`` and pin the returned digest in its manifest.
"""
from __future__ import annotations

from datetime import date
import hashlib
from importlib.resources import files
import json
from pathlib import Path
from typing import Any, Iterable


TAXONOMY_SCHEMA = "market-event-taxonomy.v1"
LEXICON_SCHEMA = "market-lexicon.v1"
REGISTRY_STATUSES = {"DRAFT", "ACTIVE", "RETIRED"}
ENTRY_STATUSES = {"DRAFT", "ACTIVE", "RETIRED"}
LANGUAGES = {"en", "ko"}


class PolicyRegistryError(ValueError):
    """Raised when a registry cannot be reproduced safely."""


def canonical_bytes(value: Any) -> bytes:
    return json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
    ).encode("utf-8")


def sha256(value: Any) -> str:
    return hashlib.sha256(canonical_bytes(value)).hexdigest()


def _load_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise PolicyRegistryError(f"REGISTRY_READ_FAILED:{path}:{exc}") from exc
    if not isinstance(value, dict):
        raise PolicyRegistryError(f"REGISTRY_ROOT_NOT_OBJECT:{path}")
    return value


def _required_string(value: dict[str, Any], key: str, where: str) -> str:
    item = value.get(key)
    if not isinstance(item, str) or not item.strip():
        raise PolicyRegistryError(f"{where}.{key}:REQUIRED_STRING")
    return item.strip()


def _optional_date(value: Any, where: str) -> date | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise PolicyRegistryError(f"{where}:EXPECTED_DATE_OR_NULL")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise PolicyRegistryError(f"{where}:INVALID_DATE") from exc


def validate_taxonomy(value: dict[str, Any]) -> dict[str, Any]:
    if value.get("schemaVersion") != TAXONOMY_SCHEMA:
        raise PolicyRegistryError("TAXONOMY_SCHEMA_UNSUPPORTED")
    _required_string(value, "registryVersion", "taxonomy")
    if value.get("status") not in REGISTRY_STATUSES:
        raise PolicyRegistryError("taxonomy.status:INVALID")
    categories = value.get("categories")
    if not isinstance(categories, list) or not categories:
        raise PolicyRegistryError("taxonomy.categories:NON_EMPTY_LIST_REQUIRED")
    seen: set[str] = set()
    for index, category in enumerate(categories):
        where = f"taxonomy.categories[{index}]"
        if not isinstance(category, dict):
            raise PolicyRegistryError(f"{where}:EXPECTED_OBJECT")
        category_id = _required_string(category, "id", where)
        if category_id in seen:
            raise PolicyRegistryError(f"{where}.id:DUPLICATE:{category_id}")
        if category_id != category_id.upper():
            raise PolicyRegistryError(f"{where}.id:MUST_BE_UPPERCASE")
        seen.add(category_id)
        _required_string(category, "labelKo", where)
        _required_string(category, "description", where)
    return value


def validate_lexicon(value: dict[str, Any], taxonomy: dict[str, Any]) -> dict[str, Any]:
    if value.get("schemaVersion") != LEXICON_SCHEMA:
        raise PolicyRegistryError("LEXICON_SCHEMA_UNSUPPORTED")
    _required_string(value, "registryVersion", "lexicon")
    if value.get("taxonomyVersion") != taxonomy.get("registryVersion"):
        raise PolicyRegistryError("LEXICON_TAXONOMY_VERSION_MISMATCH")
    if value.get("status") not in REGISTRY_STATUSES:
        raise PolicyRegistryError("lexicon.status:INVALID")
    entries = value.get("entries")
    if not isinstance(entries, list) or not entries:
        raise PolicyRegistryError("lexicon.entries:NON_EMPTY_LIST_REQUIRED")
    categories = {item["id"] for item in taxonomy["categories"]}
    seen_ids: set[str] = set()
    intervals: dict[tuple[str, str, str], list[tuple[date | None, date | None]]] = {}
    for index, entry in enumerate(entries):
        where = f"lexicon.entries[{index}]"
        if not isinstance(entry, dict):
            raise PolicyRegistryError(f"{where}:EXPECTED_OBJECT")
        entry_id = _required_string(entry, "id", where)
        if entry_id in seen_ids:
            raise PolicyRegistryError(f"{where}.id:DUPLICATE:{entry_id}")
        seen_ids.add(entry_id)
        term = _required_string(entry, "term", where)
        category = _required_string(entry, "category", where)
        language = _required_string(entry, "language", where)
        if category not in categories:
            raise PolicyRegistryError(f"{where}.category:UNKNOWN:{category}")
        if language not in LANGUAGES:
            raise PolicyRegistryError(f"{where}.language:UNSUPPORTED:{language}")
        if entry.get("status") not in ENTRY_STATUSES:
            raise PolicyRegistryError(f"{where}.status:INVALID")
        aliases = entry.get("aliases")
        if not isinstance(aliases, list) or any(not isinstance(item, str) or not item.strip() for item in aliases):
            raise PolicyRegistryError(f"{where}.aliases:STRING_LIST_REQUIRED")
        normalized_aliases = [item.strip().casefold() for item in aliases]
        if len(normalized_aliases) != len(set(normalized_aliases)) or term.casefold() in normalized_aliases:
            raise PolicyRegistryError(f"{where}.aliases:DUPLICATE_TERM_OR_ALIAS")
        provenance = entry.get("provenance")
        if not isinstance(provenance, dict):
            raise PolicyRegistryError(f"{where}.provenance:OBJECT_REQUIRED")
        _required_string(provenance, "kind", f"{where}.provenance")
        _required_string(provenance, "reference", f"{where}.provenance")
        start = _optional_date(entry.get("validFrom"), f"{where}.validFrom")
        end = _optional_date(entry.get("validTo"), f"{where}.validTo")
        if start and end and start > end:
            raise PolicyRegistryError(f"{where}:INVALID_VALIDITY_RANGE")
        for phrase in (term, *aliases):
            key = (phrase.strip().casefold(), language, category)
            for previous_start, previous_end in intervals.setdefault(key, []):
                low = max(filter(None, (start, previous_start)), default=None)
                high = min(filter(None, (end, previous_end)), default=None)
                if high is None or low is None or low <= high:
                    raise PolicyRegistryError(f"{where}:OVERLAPPING_TERM_VALIDITY:{phrase}")
            intervals[key].append((start, end))
    return value


def load_registry(
    taxonomy_path: Path | None = None, lexicon_path: Path | None = None,
) -> dict[str, Any]:
    root = files("classet_spark").joinpath("policy_data")
    taxonomy_file = taxonomy_path or Path(str(root.joinpath("market-event-taxonomy.v1.json")))
    lexicon_file = lexicon_path or Path(str(root.joinpath("market-lexicon.v1.json")))
    taxonomy = validate_taxonomy(_load_json(taxonomy_file))
    lexicon = validate_lexicon(_load_json(lexicon_file), taxonomy)
    snapshot = {
        "taxonomy": taxonomy,
        "lexicon": lexicon,
        "taxonomySha256": sha256(taxonomy),
        "lexiconSha256": sha256(lexicon),
    }
    snapshot["registrySha256"] = sha256(snapshot)
    return snapshot


def active_entries(
    snapshot: dict[str, Any], *, on_date: date, statuses: Iterable[str] = ("ACTIVE",),
) -> list[dict[str, Any]]:
    allowed = set(statuses)
    result = []
    for entry in snapshot["lexicon"]["entries"]:
        if entry["status"] not in allowed:
            continue
        start = _optional_date(entry.get("validFrom"), f"entry:{entry['id']}.validFrom")
        end = _optional_date(entry.get("validTo"), f"entry:{entry['id']}.validTo")
        if (start is None or start <= on_date) and (end is None or on_date <= end):
            result.append(entry)
    return result


def terms_by_category(
    snapshot: dict[str, Any], *, on_date: date, statuses: Iterable[str] = ("ACTIVE",),
) -> dict[str, tuple[str, ...]]:
    grouped: dict[str, list[str]] = {}
    for entry in active_entries(snapshot, on_date=on_date, statuses=statuses):
        values = [entry["term"], *entry["aliases"]]
        bucket = grouped.setdefault(entry["category"], [])
        for value in values:
            normalized = value.strip()
            if normalized and normalized not in bucket:
                bucket.append(normalized)
    return {key: tuple(values) for key, values in sorted(grouped.items())}

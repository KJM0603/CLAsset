"""Deterministic first-pass article and wire-reprint clustering."""

from __future__ import annotations

import hashlib
import re
from collections import defaultdict
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from .contract import parse_utc, require_http_url, require_list, require_object, require_string


TRACKING_PARAMETERS = {
    "fbclid", "gclid", "mc_cid", "mc_eid", "ref", "source", "utm_campaign",
    "utm_content", "utm_medium", "utm_source", "utm_term",
}


def canonicalize_url(value: str) -> str:
    value = require_http_url(value, "url")
    parts = urlsplit(value)
    query = [
        (key, item)
        for key, item in parse_qsl(parts.query, keep_blank_values=True)
        if key.casefold() not in TRACKING_PARAMETERS
    ]
    host = (parts.hostname or "").casefold()
    if parts.port and not ((parts.scheme == "http" and parts.port == 80) or (parts.scheme == "https" and parts.port == 443)):
        host = f"{host}:{parts.port}"
    path = re.sub(r"/{2,}", "/", parts.path).rstrip("/") or "/"
    return urlunsplit((parts.scheme.casefold(), host, path, urlencode(sorted(query)), ""))


def normalize_title(value: str) -> str:
    value = require_string(value, "title").casefold()
    return " ".join(re.findall(r"[0-9a-z가-힣]+", value))


def _article_key(article: dict[str, Any]) -> tuple[str, str]:
    wire_source = str(article.get("wireSource") or "").strip().casefold()
    wire_story_id = str(article.get("wireStoryId") or "").strip().casefold()
    if wire_source and wire_story_id:
        return "wire", f"{wire_source}:{wire_story_id}"
    canonical = canonicalize_url(article["url"])
    return "url", canonical


def cluster_articles(payload: dict[str, Any]) -> dict[str, Any]:
    """Merge exact URLs, known wire IDs, and identical normalized titles."""
    articles = require_list(payload.get("articles"), "articles")
    normalized: list[dict[str, Any]] = []
    for index, raw_article in enumerate(articles):
        article = require_object(raw_article, f"articles[{index}]")
        article_id = require_string(article.get("articleId"), f"articles[{index}].articleId")
        title = require_string(article.get("title"), f"articles[{index}].title")
        url = canonicalize_url(article.get("url"))
        published_at = require_string(article.get("publishedAt"), f"articles[{index}].publishedAt")
        parse_utc(published_at, f"articles[{index}].publishedAt")
        publisher = require_string(article.get("publisher"), f"articles[{index}].publisher")
        normalized.append({
            **article,
            "articleId": article_id,
            "title": title,
            "url": url,
            "publishedAt": published_at,
            "publisher": publisher,
            "titleKey": normalize_title(title),
        })

    parent = list(range(len(normalized)))

    def find(value: int) -> int:
        while parent[value] != value:
            parent[value] = parent[parent[value]]
            value = parent[value]
        return value

    def union(left: int, right: int) -> None:
        left_root, right_root = find(left), find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    indexes_by_key: dict[tuple[str, str], list[int]] = defaultdict(list)
    indexes_by_title: dict[str, list[int]] = defaultdict(list)
    for index, article in enumerate(normalized):
        indexes_by_key[_article_key(article)].append(index)
        indexes_by_title[article["titleKey"]].append(index)
    for values in list(indexes_by_key.values()) + list(indexes_by_title.values()):
        for index in values[1:]:
            union(values[0], index)

    groups: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for index, article in enumerate(normalized):
        groups[find(index)].append(article)

    clusters = []
    for values in groups.values():
        values.sort(key=lambda item: (item["publishedAt"], item["articleId"]))
        representative = values[0]
        material = "|".join(sorted({article["titleKey"] for article in values}) + sorted({article["url"] for article in values}))
        story_key = "story-" + hashlib.sha256(material.encode("utf-8")).hexdigest()[:20]
        clusters.append({
            "storyKey": story_key,
            "representativeArticle": representative,
            "sourceVariants": [article["url"] for article in values[1:]],
            "articleCount": len(values),
            "publisherCount": len({article["publisher"].casefold() for article in values}),
            "wireReprint": any(article.get("wireSource") and article.get("wireStoryId") for article in values),
        })
    clusters.sort(key=lambda item: (item["representativeArticle"]["publishedAt"], item["storyKey"]))
    return {"inputCount": len(normalized), "clusterCount": len(clusters), "clusters": clusters}

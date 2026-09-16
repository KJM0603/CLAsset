"""Cost-first gate, not a claim that reporting volume proves importance."""
from collections import Counter

POLICY_VERSION = "major-news-cost-gate.v2-ranked-cap"
DEFAULT_MIN_PUBLISHERS = 1
DEFAULT_MIN_ARTICLES = 1
DEFAULT_PER_DAY_CAP = 2
DEFAULT_STORY_CAP = 20


def validate_limits(*values: int) -> None:
    if any(type(value) is not int or value < 1 for value in values):
        raise ValueError("MAJOR_NEWS_LIMIT_INVALID")


def volume_rejection(features: dict, *, min_publishers: int, min_articles: int) -> str | None:
    publishers, articles = features.get("publisherCount"), features.get("articleCount")
    if (type(publishers) is not int or type(articles) is not int
            or publishers < 0 or articles < publishers):
        return "MAJOR_NEWS_VOLUME_UNAVAILABLE"
    if publishers < min_publishers:
        return "MAJOR_NEWS_TOO_FEW_PUBLISHERS"
    if articles < min_articles:
        return "MAJOR_NEWS_TOO_FEW_ARTICLES"
    return None


def select_major_news(entries: list[dict], *, min_publishers: int = DEFAULT_MIN_PUBLISHERS,
                      min_articles: int = DEFAULT_MIN_ARTICLES,
                      per_day_cap: int = DEFAULT_PER_DAY_CAP,
                      story_cap: int = DEFAULT_STORY_CAP) -> tuple[list[dict], list[dict]]:
    """Keep verified intake order. Failed fetches do not refill the attempt cap."""
    validate_limits(min_publishers, min_articles, per_day_cap, story_cap)
    kept, skipped, days = [], [], Counter()
    for entry in entries:
        code = volume_rejection(entry.get("selection", {}).get("features", {}),
                                min_publishers=min_publishers, min_articles=min_articles)
        day = entry.get("eventDate")
        if not code and (not isinstance(day, str) or not day):
            code = "MAJOR_NEWS_DATE_UNAVAILABLE"
        if not code and days[day] >= per_day_cap:
            code = "MAJOR_NEWS_PER_DAY_CAP"
        if not code and len(kept) >= story_cap:
            code = "MAJOR_NEWS_STORY_CAP"
        if code:
            skipped.append({"storyKey": entry["storyKey"], "code": code})
        else:
            kept.append(entry)
            days[day] += 1
    return kept, skipped

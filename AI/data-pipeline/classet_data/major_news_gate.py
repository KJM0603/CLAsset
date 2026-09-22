"""Cost-first gate, not a claim that reporting volume proves importance."""
from collections import Counter

POLICY_VERSION = "major-news-cost-gate.v3-confirmed-cap"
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


def eligible_major_news(entries: list[dict], *, min_publishers: int = DEFAULT_MIN_PUBLISHERS,
                        min_articles: int = DEFAULT_MIN_ARTICLES) -> tuple[list[dict], list[dict]]:
    """Volume filter only, in verified intake order.

    The per-day and story caps are NOT applied here.  A cap spent on a story
    whose body cannot be fetched is a cap spent on nothing: the 2020 canary
    lost 109 of 200 candidates that way and published against half-empty
    slots.  ``CapTracker`` charges the caps to stories whose body was actually
    confirmed, so the caller walks this list in order until the caps fill.
    """
    validate_limits(min_publishers, min_articles)
    kept, skipped = [], []
    for entry in entries:
        code = volume_rejection(entry.get("selection", {}).get("features", {}),
                                min_publishers=min_publishers, min_articles=min_articles)
        day = entry.get("eventDate")
        if not code and (not isinstance(day, str) or not day):
            code = "MAJOR_NEWS_DATE_UNAVAILABLE"
        if code:
            skipped.append({"storyKey": entry["storyKey"], "code": code})
        else:
            kept.append(entry)
    return kept, skipped


class CapTracker:
    """Charge the per-day and story caps to confirmed stories only.

    ``rejection`` is asked before spending a fetch, ``confirm`` is called once
    a body is in hand.  Ordering is unchanged, so the run stays reproducible
    for a given set of fetch outcomes: the same successes in the same order
    always produce the same selection.
    """

    def __init__(self, *, per_day_cap: int = DEFAULT_PER_DAY_CAP, story_cap: int = DEFAULT_STORY_CAP):
        validate_limits(per_day_cap, story_cap)
        self.per_day_cap = per_day_cap
        self.story_cap = story_cap
        self._days: Counter = Counter()
        self._confirmed = 0

    @property
    def confirmed(self) -> int:
        return self._confirmed

    @property
    def exhausted(self) -> bool:
        return self._confirmed >= self.story_cap

    def rejection(self, day: object) -> str | None:
        if self.exhausted:
            return "MAJOR_NEWS_STORY_CAP"
        if not isinstance(day, str) or not day:
            return "MAJOR_NEWS_DATE_UNAVAILABLE"
        if self._days[day] >= self.per_day_cap:
            return "MAJOR_NEWS_PER_DAY_CAP"
        return None

    def confirm(self, day: str) -> None:
        self._days[day] += 1
        self._confirmed += 1


def select_major_news(entries: list[dict], *, min_publishers: int = DEFAULT_MIN_PUBLISHERS,
                      min_articles: int = DEFAULT_MIN_ARTICLES,
                      per_day_cap: int = DEFAULT_PER_DAY_CAP,
                      story_cap: int = DEFAULT_STORY_CAP) -> tuple[list[dict], list[dict]]:
    """Apply the caps at selection time, as if every body were fetchable.

    Retained for callers that never fetch a body (planning, reporting and the
    intake-side pool sizing).  The GMS path uses ``eligible_major_news`` with a
    ``CapTracker`` instead.
    """
    validate_limits(min_publishers, min_articles, per_day_cap, story_cap)
    eligible, skipped = eligible_major_news(entries, min_publishers=min_publishers, min_articles=min_articles)
    caps = CapTracker(per_day_cap=per_day_cap, story_cap=story_cap)
    kept = []
    for entry in eligible:
        day = entry.get("eventDate")
        code = caps.rejection(day)
        if code:
            skipped.append({"storyKey": entry["storyKey"], "code": code})
            continue
        kept.append(entry)
        caps.confirm(day)
    return kept, skipped

import unittest

from classet_data.major_news_gate import CapTracker, eligible_major_news, select_major_news


def entry(key, publishers=3, articles=5, day="2024-12-03"):
    return {"storyKey": key, "eventDate": day,
            "selection": {"features": {"publisherCount": publishers, "articleCount": articles}}}


class MajorNewsGateTests(unittest.TestCase):
    def test_same_publisher_volume_does_not_pass(self):
        kept, skipped = select_major_news([entry("spam", 1, 100), entry("major")], min_publishers=3, min_articles=5)
        self.assertEqual(["major"], [item["storyKey"] for item in kept])
        self.assertEqual("MAJOR_NEWS_TOO_FEW_PUBLISHERS", skipped[0]["code"])

    def test_article_threshold_and_missing_counts_fail_closed(self):
        kept, skipped = select_major_news([entry("few", 3, 4), entry("missing", None, None), entry("bad", 6, 5)], min_publishers=3, min_articles=5)
        self.assertEqual([], kept)
        self.assertEqual(["MAJOR_NEWS_TOO_FEW_ARTICLES", "MAJOR_NEWS_VOLUME_UNAVAILABLE",
                          "MAJOR_NEWS_VOLUME_UNAVAILABLE"], [item["code"] for item in skipped])

    def test_daily_and_global_caps_keep_original_order(self):
        entries = [entry("a"), entry("b"), entry("c"), entry("d", day="2024-12-04"),
                   entry("e", day="2024-12-05")]
        kept, skipped = select_major_news(entries, story_cap=3)
        self.assertEqual(["a", "b", "d"], [item["storyKey"] for item in kept])
        self.assertEqual(["MAJOR_NEWS_PER_DAY_CAP", "MAJOR_NEWS_STORY_CAP"], [item["code"] for item in skipped])

    def test_default_keeps_single_source_candidates_under_attempt_caps(self):
        kept, skipped = select_major_news([entry("a", 1, 1), entry("b", 1, 1), entry("c", 1, 1)])
        self.assertEqual(["a", "b"], [item["storyKey"] for item in kept])
        self.assertEqual("MAJOR_NEWS_PER_DAY_CAP", skipped[0]["code"])

    def test_invalid_limits_and_counts(self):
        for value in [0, -1, True, 1.5]:
            with self.assertRaisesRegex(ValueError, "MAJOR_NEWS_LIMIT_INVALID"):
                select_major_news([], min_publishers=value)
        for value in [True, 3.0, "3", -1]:
            kept, skipped = select_major_news([entry("bad", value, 5)])
            self.assertEqual([], kept)
            self.assertEqual("MAJOR_NEWS_VOLUME_UNAVAILABLE", skipped[0]["code"])


class CapTrackerTests(unittest.TestCase):
    """The caps are spent on confirmed stories, never on attempts that failed."""

    def test_unconfirmed_story_does_not_spend_the_day_cap(self):
        caps = CapTracker(per_day_cap=2, story_cap=20)
        self.assertIsNone(caps.rejection("2024-12-03"))   # asked, then the fetch fails
        self.assertIsNone(caps.rejection("2024-12-03"))   # so the next story still fits
        caps.confirm("2024-12-03")
        caps.confirm("2024-12-03")
        self.assertEqual("MAJOR_NEWS_PER_DAY_CAP", caps.rejection("2024-12-03"))
        self.assertIsNone(caps.rejection("2024-12-04"))

    def test_story_cap_counts_confirmations_and_reports_exhaustion(self):
        caps = CapTracker(per_day_cap=9, story_cap=2)
        for day in ("2024-12-03", "2024-12-04"):
            self.assertIsNone(caps.rejection(day))
            caps.confirm(day)
        self.assertTrue(caps.exhausted)
        self.assertEqual(2, caps.confirmed)
        self.assertEqual("MAJOR_NEWS_STORY_CAP", caps.rejection("2024-12-05"))

    def test_missing_date_is_refused_before_a_fetch_is_spent(self):
        caps = CapTracker()
        for day in (None, "", 20241203):
            self.assertEqual("MAJOR_NEWS_DATE_UNAVAILABLE", caps.rejection(day))

    def test_invalid_caps(self):
        for value in [0, -1, True, 1.5]:
            with self.assertRaisesRegex(ValueError, "MAJOR_NEWS_LIMIT_INVALID"):
                CapTracker(story_cap=value)


class EligibleMajorNewsTests(unittest.TestCase):
    def test_volume_filter_runs_but_caps_do_not(self):
        entries = [entry("a"), entry("b"), entry("c"), entry("spam", 1, 100)]
        kept, skipped = eligible_major_news(entries, min_publishers=3, min_articles=5)
        # All three same-day stories survive: a cap would have dropped "c".
        self.assertEqual(["a", "b", "c"], [item["storyKey"] for item in kept])
        self.assertEqual(["MAJOR_NEWS_TOO_FEW_PUBLISHERS"], [item["code"] for item in skipped])

    def test_select_major_news_still_applies_caps_for_non_fetching_callers(self):
        entries = [entry("a"), entry("b"), entry("c")]
        kept, _ = select_major_news(entries)
        self.assertEqual(["a", "b"], [item["storyKey"] for item in kept])

import unittest

from classet_data.quote_alignment import align_quote


CONTENT = (
    "The Economic Ministers urged the AITIGA Joint Committee to expedite negotiations and work towards "
    "conclusion of review in 2025,” the statement noted. Review of the AITIGA India had been demanding. "
    "미국 상무부는 26일 인텔에 최대 78억 6500만 달러의 '반도체 보조금' 지급을 확정했다고 밝혔다. "
    "Trump said he would require countries that are part of BRICS — a China- and Russia-backed group — to commit to not creating a new currency. "
    "경남도가 9조원대 투자유치로 2년 연속 최고액을 달성했다. "
    "Rates were held at 3.50 percent. Rates were held at 3.50 percent."
)


class QuoteAlignmentTests(unittest.TestCase):
    def test_exact_quote_is_reported_as_exact(self):
        quote = "Review of the AITIGA India had been demanding."
        result = align_quote(quote, CONTENT)
        self.assertEqual(("EXACT", quote), (result.rule, result.restored))
        self.assertEqual(CONTENT[result.start:result.end], quote)

    def test_trailing_period_instead_of_comma_quote_is_restored_to_the_real_span(self):
        quote = "The Economic Ministers urged the AITIGA Joint Committee to expedite negotiations and work towards conclusion of review in 2025."
        result = align_quote(quote, CONTENT)
        self.assertEqual("SURFACE_TRAILING_PUNCT", result.rule)
        self.assertTrue(result.restored.endswith("review in 2025"))
        self.assertEqual(CONTENT[result.start:result.end], result.restored)

    def test_dropped_inner_quotation_marks_are_restored(self):
        quote = "미국 상무부는 26일 인텔에 최대 78억 6500만 달러의 반도체 보조금 지급을 확정했다고 밝혔다."
        result = align_quote(quote, CONTENT)
        self.assertEqual("SURFACE", result.rule)
        self.assertIn("'반도체 보조금'", result.restored)
        self.assertEqual(CONTENT[result.start:result.end], result.restored)

    def test_omitted_appositive_is_rejected(self):
        quote = "Trump said he would require countries that are part of BRICS to commit to not creating a new currency."
        self.assertIsNone(align_quote(quote, CONTENT))

    def test_dropped_character_that_changes_the_number_word_is_rejected(self):
        quote = "경남도가 9조대 투자유치로 2년 연속 최고액을 달성했다."
        self.assertIsNone(align_quote(quote, CONTENT))

    def test_ellipsis_splice_is_rejected_even_when_both_halves_exist(self):
        quote = "The Economic Ministers urged the AITIGA Joint Committee… Review of the AITIGA India had been demanding."
        self.assertIsNone(align_quote(quote, CONTENT))

    def test_changed_digit_and_negation_are_rejected(self):
        self.assertIsNone(align_quote("Rates were held at 3.75 percent.", CONTENT))
        self.assertIsNone(align_quote("Rates were not held at 3.50 percent.", CONTENT))

    def test_ambiguous_repeated_span_is_refused(self):
        self.assertIsNone(align_quote("Rates were held at 3.50 percent", CONTENT))

    def test_too_short_or_empty_quotes_are_refused(self):
        self.assertIsNone(align_quote("2025", CONTENT))
        self.assertIsNone(align_quote("   ", CONTENT))


if __name__ == "__main__":
    unittest.main()

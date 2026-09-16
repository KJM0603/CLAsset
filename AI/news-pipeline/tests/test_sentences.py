import unittest

from classet_news.sentences import materialize_quote, numbered_text, split_sentences


ENGLISH = (
    "The U.S. Commerce Department said on Nov. 26 it finalized up to $7.86 billion for Intel. "
    "Rates were held at 3.5 percent! Will they cut in December? “We lean toward a cut,” Waller said.\n"
    "A second paragraph starts here"
)
KOREAN = "미국 상무부는 26일 보조금을 확정했다고 밝혔다. 이는 3월 발표보다 약 6억 달러 줄어든 것이다."


class SentenceSplitTests(unittest.TestCase):
    def test_every_sentence_is_an_exact_slice_of_the_source(self):
        for content in (ENGLISH, KOREAN):
            for item in split_sentences(content):
                self.assertEqual(content[item.start:item.end], item.text)
                self.assertEqual(item.text, item.text.strip())

    def test_abbreviations_decimals_and_quotes_do_not_split(self):
        texts = [item.text for item in split_sentences(ENGLISH)]
        self.assertEqual(texts[0], "The U.S. Commerce Department said on Nov. 26 it finalized up to $7.86 billion for Intel.")
        self.assertEqual(texts[1], "Rates were held at 3.5 percent!")
        self.assertEqual(texts[2], "Will they cut in December?")
        self.assertEqual(texts[3], "“We lean toward a cut,” Waller said.")
        self.assertEqual(texts[4], "A second paragraph starts here")

    def test_korean_sentences_split_on_terminal_period(self):
        texts = [item.text for item in split_sentences(KOREAN)]
        self.assertEqual(2, len(texts))
        self.assertTrue(texts[0].endswith("밝혔다."))

    def test_numbering_is_stable_and_one_based(self):
        sentences = split_sentences(ENGLISH)
        self.assertEqual([1, 2, 3, 4, 5], [item.id for item in sentences])
        self.assertEqual(split_sentences(ENGLISH), sentences)
        self.assertTrue(numbered_text(sentences).startswith("[1] The U.S. Commerce"))

    def test_materialized_quote_is_exact_and_contiguous_only(self):
        sentences = split_sentences(ENGLISH)
        quote = materialize_quote(ENGLISH, sentences, [2, 3])
        self.assertEqual("Rates were held at 3.5 percent! Will they cut in December?", quote)
        self.assertIn(quote, ENGLISH)
        self.assertEqual(materialize_quote(ENGLISH, sentences, [3, 2]), quote)  # order-insensitive
        self.assertIsNone(materialize_quote(ENGLISH, sentences, [1, 3]))  # gap: two separate quotes required
        self.assertIsNone(materialize_quote(ENGLISH, sentences, [0]))
        self.assertIsNone(materialize_quote(ENGLISH, sentences, [6]))
        self.assertIsNone(materialize_quote(ENGLISH, sentences, [2, 2]))
        self.assertIsNone(materialize_quote(ENGLISH, sentences, []))

    def test_empty_content_has_no_sentences(self):
        self.assertEqual([], split_sentences(""))
        self.assertEqual([], split_sentences("   \n  "))


if __name__ == "__main__":
    unittest.main()

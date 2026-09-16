"""Deterministic sentence numbering for evidence-by-reference extraction (v2.9).

The v2.8 contract asked the model to *copy* an evidence quote verbatim and then
rejected the whole candidate when a quotation mark or trailing comma differed.
From v2.9 the article is sent as numbered sentences and the model cites
sentence ids; the pipeline materialises the quote from the original text, so a
quote is an exact substring of the source by construction.

Everything here must be deterministic and reproducible from ``content`` alone:
the same content always yields the same ids, and every sentence is an exact
``content[start:end]`` slice (only surrounding whitespace is trimmed).
"""
from __future__ import annotations

from dataclasses import dataclass
import re

SENTENCE_NUMBERING_VERSION = "sentence-numbering.v1"
MAX_SENTENCES = 400

# Abbreviations whose trailing period does not end a sentence.
_ABBREVIATIONS = {
    "u.s", "u.k", "u.n", "e.u", "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "gov", "sen", "rep",
    "inc", "co", "ltd", "corp", "vs", "no", "fig", "etc", "jan", "feb", "mar", "apr", "jun", "jul", "aug",
    "sep", "sept", "oct", "nov", "dec", "a.m", "p.m", "approx", "dept",
}
_TERMINATOR = re.compile(r"[.!?。！？]+[\"'”’」』)\]]*")
_LINE_BREAK = re.compile(r"\n+")


@dataclass(frozen=True)
class Sentence:
    id: int  # 1-based
    start: int
    end: int
    text: str


def _is_abbreviation(content: str, terminator_start: int) -> bool:
    """True when the period at ``terminator_start`` closes an abbreviation or a decimal."""
    if content[terminator_start] != ".":
        return False
    # decimal such as 3.5 or 26.11
    if terminator_start + 1 < len(content) and content[terminator_start + 1].isdigit() and terminator_start > 0 and content[terminator_start - 1].isdigit():
        return True
    match = re.search(r"([A-Za-z][A-Za-z.]{0,5})$", content[max(0, terminator_start - 8):terminator_start])
    if not match:
        return False
    token = match.group(1).lower().rstrip(".")
    return token in _ABBREVIATIONS or (len(token) == 1 and token.isalpha())


def split_sentences(content: str) -> list[Sentence]:
    """Split ``content`` into numbered sentences with exact source offsets."""
    sentences: list[Sentence] = []
    if not content or not content.strip():
        return sentences

    def emit(start: int, end: int) -> None:
        raw = content[start:end]
        lead = len(raw) - len(raw.lstrip())
        trail = len(raw) - len(raw.rstrip())
        text = raw.strip()
        if text:
            sentences.append(Sentence(len(sentences) + 1, start + lead, end - trail, text))

    cursor = 0
    for paragraph in _LINE_BREAK.finditer(content + "\n"):
        para_start, para_end = cursor, paragraph.start()
        cursor = paragraph.end()
        if para_end <= para_start:
            continue
        segment_start = para_start
        for match in _TERMINATOR.finditer(content, para_start, para_end):
            if _is_abbreviation(content, match.start()):
                continue
            after = match.end()
            # A terminator only ends a sentence when followed by whitespace or the paragraph end.
            if after < para_end and not content[after].isspace():
                continue
            emit(segment_start, after)
            segment_start = after
        if segment_start < para_end:
            emit(segment_start, para_end)
        if len(sentences) >= MAX_SENTENCES:
            break
    return sentences[:MAX_SENTENCES]


def numbered_text(sentences: list[Sentence]) -> str:
    """Render ``[n] sentence`` lines exactly as the model sees them."""
    return "\n".join(f"[{item.id}] {item.text}" for item in sentences)


def materialize_quote(content: str, sentences: list[Sentence], sentence_ids: list[int]) -> str | None:
    """Return the exact source span covering ``sentence_ids`` or None when they are invalid.

    Ids must exist, be distinct and be contiguous; the span runs from the first
    sentence start to the last sentence end so the quote keeps the source's own
    punctuation and whitespace.
    """
    if not sentence_ids or len(set(sentence_ids)) != len(sentence_ids):
        return None
    ordered = sorted(sentence_ids)
    if ordered[0] < 1 or ordered[-1] > len(sentences):
        return None
    if ordered != list(range(ordered[0], ordered[-1] + 1)):
        return None
    start = sentences[ordered[0] - 1].start
    end = sentences[ordered[-1] - 1].end
    return content[start:end]

"""Offset-preserving restoration of evidence quotes (experimental, not wired into collect()).

The contract requires an evidence quote to be an exact continuous substring of
the source content.  Models frequently return a quote that differs only in
*surface* ways: dropped inner quotation marks, a trailing period instead of a
comma, curly versus straight punctuation, collapsed whitespace.  This module
finds the original span for such quotes and returns ``content[start:end]`` so
the contract is still satisfied by a real substring.

It deliberately refuses anything that changes content: omitted words, an
ellipsis splicing two passages, changed digits, edit-distance matching, or an
ambiguous span that occurs more than once.  Those stay failures.
"""
from __future__ import annotations

from dataclasses import dataclass
import re
import unicodedata

ALIGNMENT_VERSION = "quote-alignment.v1-surface-only"

# Characters that are removed on both sides before matching.  They carry no
# factual content; the restored span keeps whatever the source actually had.
_QUOTE_MARKS = set("'\"‘’‚‛“”„‟«»‹›`´")
# Dash variants are folded to '-' so "China- and Russia-backed" matches either way.
_DASHES = {"–", "—", "−", "‐", "‑", "‒", "―"}
_TRAILING_PUNCT = ".。!?,;:”“\"'’"
_ELLIPSIS = re.compile(r"\.\.\.|…")


@dataclass(frozen=True)
class Alignment:
    start: int
    end: int
    restored: str
    rule: str  # EXACT | SURFACE | SURFACE_TRAILING_PUNCT


def _normalize_with_offsets(text: str) -> tuple[str, list[int]]:
    """Return (normalized text, offsets) where offsets[i] is the source index of normalized char i."""
    out: list[str] = []
    offsets: list[int] = []
    pending_space = False
    for index, char in enumerate(text):
        folded = unicodedata.normalize("NFKC", char)
        if folded in _DASHES or char in _DASHES:
            folded = "-"
        if char in _QUOTE_MARKS or folded in _QUOTE_MARKS:
            continue
        if folded.isspace():
            pending_space = True
            continue
        if pending_space and out:
            out.append(" ")
            offsets.append(index)  # whitespace position maps to the following char's index
            pending_space = False
        pending_space = False
        for piece in folded.casefold():
            out.append(piece)
            offsets.append(index)
    return "".join(out), offsets


def _find_unique(haystack: str, needle: str) -> int | None:
    first = haystack.find(needle)
    if first < 0:
        return None
    if haystack.find(needle, first + 1) >= 0:
        return None  # ambiguous: refuse rather than guess
    return first


def align_quote(quote: str, content: str) -> Alignment | None:
    """Locate ``quote`` inside ``content`` allowing only surface differences."""
    if not quote or not quote.strip() or not content:
        return None
    if len(quote.strip()) < 12:
        return None  # too short to anchor safely
    if _ELLIPSIS.search(quote):
        return None  # splices are content decisions, never auto-joined

    collapsed_quote = " ".join(quote.split())
    collapsed_content = " ".join(content.split())
    if collapsed_quote in collapsed_content:
        # Exact under the existing contract rule; report the raw span when unique.
        start = content.find(quote.strip())
        if start >= 0 and content.find(quote.strip(), start + 1) < 0:
            return Alignment(start, start + len(quote.strip()), quote.strip(), "EXACT")

    normalized_content, offsets = _normalize_with_offsets(content)
    normalized_quote, _ = _normalize_with_offsets(quote)
    if not normalized_quote:
        return None

    rule = "SURFACE"
    position = _find_unique(normalized_content, normalized_quote)
    if position is None:
        trimmed = normalized_quote.rstrip(_TRAILING_PUNCT + " ")
        if len(trimmed) >= 12 and trimmed != normalized_quote:
            position = _find_unique(normalized_content, trimmed)
            if position is not None:
                normalized_quote, rule = trimmed, "SURFACE_TRAILING_PUNCT"
    if position is None:
        return None

    start = offsets[position]
    end = offsets[position + len(normalized_quote) - 1] + 1
    restored = content[start:end]
    # Safety: the restored span must itself normalise back to the quote.
    if _normalize_with_offsets(restored)[0] != normalized_quote:
        return None
    return Alignment(start, end, restored, rule)

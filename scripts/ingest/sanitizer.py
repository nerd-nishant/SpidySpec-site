"""Title normalization, text sanitization, and compliance audit utilities."""

from __future__ import annotations

import html
import re
import unicodedata


def clean_official_title(raw_title: str) -> str:
    """Normalize whitespace and decode HTML entities in official game titles."""
    title = html.unescape(raw_title or "").replace("\xa0", " ").strip()
    title = re.sub(r"\s{2,}", " ", title)
    return title


def canonical_key(title: str) -> str:
    """Create a deterministic normalized key for deduplicating titles across official stores."""
    text = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode("ascii")
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "", text)
    return text


def slugify(text: str) -> str:
    s = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "game"


def clean_summary_text(raw_text: str, title: str) -> str:
    """Sanitize HTML tags and return a clean plain-text game summary."""
    text = html.unescape(raw_text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s+([.,!?;:])", r"\1", text)
    if not text:
        return f"Official PC hardware system requirements and compatibility profile for {title}."
    if len(text) > 480:
        text = text[:477].rsplit(" ", 1)[0] + "..."
    return text


def contains_forbidden_references(payload_text: str) -> list[str]:
    """Audit helper: ensure zero non-official / piracy source markers exist in output."""
    hits: list[str] = []
    patterns = [
        ("gamedrive", r"gamedrive"),
        ("oceanofgames", r"oceanofgames"),
        ("ankergames", r"ankergames"),
        ("fitgirl", r"\bfitgirl\b"),
        ("dodi", r"\bdodi\b"),
        ("elamigos", r"\belamigos\b"),
        ("magnet", r"magnet:\?"),
        ("torrent_file", r"\.torrent\b"),
    ]
    for label, pat in patterns:
        if re.search(pat, payload_text, re.I):
            hits.append(label)
    return hits

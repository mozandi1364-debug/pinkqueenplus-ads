""""Shared guard against monetary data entering publisher-discovery outputs."""
from __future__ import annotations

import re
from typing import Any

_MONEY = re.compile(
    r"(?:[$€£¥₹₽₺₩]\\s*\\d)"
    r"|(?:\\b(?:USD|EUR|GBP|CAD|AUD|NZD|INR|CNY|SGD|VND|MYR|IDR|JPY|CHF|AED|TRY)\\s*\\d)"
    r"|(?:\\b\\d[\\d,]*(?:\\.\\d+)?\\s*(?:[$€£¥₹₽₺₩]|USD|EUR|GBP|CAD|AUD|NZD|INR|CNY|SGD|VND|MYR|IDR|JPY|CHF|AED|TRY|dollars?|euros?|pounds?|rupees?|yuan|yen|dirhams?|lira)(?=\\s|/|per\\b|$|[.,;:]))"
    r"|(?:\\b\\d[\\d,]*(?:\\.\\d+)?\\s*(?:per|/)\\s*(?:placement|ad|post|story|reel|article|video|mention|newsletter|podcast|month|week|day|campaign|impression|click|subscriber|CPM|CPC)\\b)"
    r"|(?:\\b(?:CPM|CPC|CPA|CPV|CPL|CPI)\\s*(?:rate\\s*)?[:=]?\\s*\\d[\\d,]*(?:\\.\\d+)?)"
    r"|(?:\\b\\d[\\d,]*(?:\\.\\d+)?\\s*(?:per|/)\\s*(?:1,?000|thousand)\\s+impressions?\\b)"
    r"|(?:\\b(?:price|pricing|budget|cost|fee|rate|rate card|rates)\\s*(?:is|of|:|=|starts?\\s+at|from)?\\s*(?:[$€£¥₹₽₺₩]\\s*)?\\d)",
    re.IGNORECASE,
)

_TEXT_LIST_FIELDS = (
    "advertising_products",
    "audience",
    "countries",
    "languages",
    "official_advertising_urls",
    "evidence_quotes",
)


def contains_monetary_data(value: Any) -> bool:
    """True when a string contains an explicit monetary value or pricing expression."""
    return isinstance(value, str) and bool(_MONEY.search(value))


def sanitize_extracted_text_fields(payload: dict) -> dict:
    """Copy an AI extraction while dropping any text field containing monetary data."""
    clean = dict(payload)
    for key in ("publisher_name", "publisher_type"):
        value = clean.get(key)
        if isinstance(value, str) and contains_monetary_data(value):
            clean[key] = ""
    for key in _TEXT_LIST_FIELDS:
        values = clean.get(key, [])
        if isinstance(values, list):
            clean[key] = [
                value for value in values
                if isinstance(value, str) and not contains_monetary_data(value)
            ]
    return clean

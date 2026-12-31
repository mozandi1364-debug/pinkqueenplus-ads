#!/usr/bin/env python3
"""Read-only publisher research using Crawl4AI + a local Ollama model.

No hosted AI key is required. The crawler respects robots.txt, stays on the
publisher's HTTPS origin, limits concurrency and request rate, and writes
research candidates to JSONL. It never contacts publishers or production APIs.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse, urljoin, urldefrag
try:
    from scripts.monetary_safety import contains_monetary_data, sanitize_extracted_text_fields
except ModuleNotFoundError as exc:
    if exc.name != "scripts":
        raise
    from monetary_safety import contains_monetary_data, sanitize_extracted_text_fields

AD_PATHS = ("/", "/advertise", "/advertising", "/media-kit", "/mediakit", "/sponsor", "/partnerships", "/about")
AD_TERMS = re.compile(r"advertis|media.?kit|sponsor|rate.?card|partnership|newsletter|podcast", re.I)
DEFAULT_MODEL = "qwen2.5:3b"


def normalize_domain(value: str) -> str | None:
    value = (value or "").strip().lower()
    if not value or value.startswith("#"):
        return None
    if "://" not in value:
        value = "https://" + value
    parsed = urlparse(value)
    host = (parsed.hostname or "").removeprefix("www.")
    if parsed.scheme != "https" or not host or "." not in host or len(host) > 253:
        return None
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?", host):
        return None
    if ".." in host or any(len(label) > 63 or not label for label in host.split(".")):
        return None
    return host


def parse_robots(text: str, agent: str = "PinkQueenPlusResearchBot") -> list[tuple[str, str]]:
    groups: list[dict] = []
    current = None
    for raw in (text or "").splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, value = (part.strip() for part in line.split(":", 1))
        key, value = key.lower(), value.strip()
        if key == "user-agent":
            if current is None or current["rules"]:
                current = {"agents": [], "rules": []}
                groups.append(current)
            current["agents"].append(value.lower())
        elif key in ("allow", "disallow") and current is not None and value:
            current["rules"].append((key, value))
    exact = [g for g in groups if agent.lower() in g["agents"]]
    selected = exact or [g for g in groups if "*" in g["agents"]]
    return [rule for group in selected for rule in group["rules"]]


def robots_allowed(rules: list[tuple[str, str]], path: str) -> bool:
    matches = [(len(rule), directive == "allow") for directive, rule in rules if path.startswith(rule)]
    return max(matches, default=(0, True), key=lambda item: (item[0], item[1]))[1]


def same_origin_url(url: str, origin: str) -> bool:
    try:
        a, b = urlparse(url), urlparse(origin)
        return a.scheme == "https" and b.scheme == "https" and a.hostname == b.hostname and a.port in (None, 443)
    except ValueError:
        return False


def extract_markdown(result) -> str:
    markdown = getattr(result, "markdown", "") or ""
    if not isinstance(markdown, str):
        markdown = getattr(markdown, "fit_markdown", "") or getattr(markdown, "raw_markdown", "") or ""
    return markdown[:120_000]


def evidence_is_present(quote: str, source_text: str) -> bool:
    quote = re.sub(r"\s+", " ", (quote or "")).strip()
    source = re.sub(r"\s+", " ", source_text or "")
    return len(quote) >= 12 and quote.casefold() in source.casefold()


def extraction_schema() -> dict:
    """Structured output schema deliberately excludes every monetary field."""
    return {
        "type": "object",
        "properties": {
            "publisher_name": {"type": "string"},
            "publisher_type": {"type": "string"},
            "has_advertising_offer": {"type": "boolean"},
            "advertising_products": {"type": "array", "items": {"type": "string"}},
            "audience": {"type": "array", "items": {"type": "string"}},
            "countries": {"type": "array", "items": {"type": "string"}},
            "languages": {"type": "array", "items": {"type": "string"}},
            "official_advertising_urls": {"type": "array", "items": {"type": "string"}},
            "evidence_quotes": {"type": "array", "items": {"type": "string"}},
            "confidence": {"type": "number"}
        },
        "required": [
            "publisher_name", "publisher_type", "has_advertising_offer",
            "advertising_products", "audience", "countries", "languages",
            "official_advertising_urls", "evidence_quotes", "confidence"
        ],
        "additionalProperties": False
    }


def ollama_extract(text: str, page_url: str, model: str, ollama_url: str) -> dict:
    schema = extraction_schema()
    prompt = (
        "Extract only facts explicitly supported by this public publisher page. "
        "Do not guess missing audience sizes, geography, languages, or inventory. "
        "Never extract, infer, store, or return monetary amounts, prices, rates, budgets, or currencies. "
        "A publisher is a media owner (news site, magazine, newsletter, podcast, creator, etc.). "
        "A real advertising offer requires an explicit ad, sponsorship, media-kit, or rate-card offer. "
        "Do not extract personal names, email addresses, or phone numbers. "
        "Every evidence_quotes item must be an exact short quotation from the supplied text. "
        "Return empty arrays/strings when unknown. Page URL: " + page_url + "\n\nPAGE TEXT:\n" + text[:24_000]
    )
    payload = json.dumps({
        "model": model, "stream": False, "format": schema,
        "messages": [{"role": "user", "content": prompt}],
        "options": {"temperature": 0}
    }).encode()
    request = urllib.request.Request(
        ollama_url.rstrip("/") + "/api/chat", data=payload,
        headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        body = json.loads(response.read().decode())
    return json.loads(body["message"]["content"])


async def discover(domains: list[str], args) -> list[dict]:
    try:
        from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode
    except ImportError as exc:
        raise RuntimeError("Install requirements-ai-discovery.txt and run crawl4ai-setup first") from exc

    semaphore = asyncio.Semaphore(args.concurrency)
    last_request = {"at": 0.0}
    output: list[dict] = []
    crawler_config = CrawlerRunConfig(cache_mode=CacheMode.BYPASS, page_timeout=args.timeout * 1000, word_count_threshold=20, excluded_tags=["script", "style", "noscript", "svg"])
    browser_config = BrowserConfig(headless=True, verbose=False)

    async with AsyncWebCrawler(config=browser_config) as crawler:
        async def process(domain: str):
            async with semaphore:
                origin = "https://" + domain
                robots_text = ""
                try:
                    def get_robots():
                        req = urllib.request.Request(origin + "/robots.txt", headers={"User-Agent": "PinkQueenPlusResearchBot/0.1"})
                        with urllib.request.urlopen(req, timeout=args.timeout) as response:
                            return response.read(128_000).decode("utf-8", "replace")
                    robots_text = await asyncio.to_thread(get_robots)
                    rules = parse_robots(robots_text)
                    robots_status = "fetched"
                except urllib.error.HTTPError as error:
                    if error.code == 404:
                        rules, robots_status = [], "not_found"
                    else:
                        output.append({"domain": domain, "status": "blocked", "reason": "robots_http_" + str(error.code)})
                        return
                except Exception as error:
                    output.append({"domain": domain, "status": "blocked", "reason": "robots_unavailable", "detail": type(error).__name__})
                    return

                pages = []
                for path in AD_PATHS:
                    if not robots_allowed(rules, path):
                        continue
                    wait = args.delay - (time.monotonic() - last_request["at"])
                    if wait > 0:
                        await asyncio.sleep(wait)
                    last_request["at"] = time.monotonic()
                    url = origin + path
                    try:
                        result = await crawler.arun(url=url, config=crawler_config)
                        if not getattr(result, "success", False):
                            continue
                        final_url = getattr(result, "url", url)
                        if not same_origin_url(final_url, origin):
                            continue
                        page_text = extract_markdown(result)
                        if page_text and not contains_monetary_data(final_url):
                            pages.append({"url": final_url, "text": page_text})
                    except Exception:
                        continue
                if not pages:
                    output.append({"domain": domain, "status": "no_pages_read", "robots": robots_status})
                    return

                for page in pages:
                    if not AD_TERMS.search(page["text"]):
                        continue
                    try:
                        extracted = await asyncio.to_thread(ollama_extract, page["text"], page["url"], args.model, args.ollama_url)
                    except Exception as error:
                        output.append({"domain": domain, "status": "ai_extraction_error", "page_url": page["url"], "reason": type(error).__name__})
                        continue
                    original_quote_count = len(extracted.get("evidence_quotes", []))
                    extracted = sanitize_extracted_text_fields(extracted)
                    quotes = extracted.get("evidence_quotes", [])
                    verified_quotes = [q for q in quotes if evidence_is_present(q, page["text"])]
                    ad_urls = []
                    for raw_url in extracted.get("official_advertising_urls", []):
                        absolute = urljoin(page["url"], raw_url)
                        if same_origin_url(absolute, origin) and not contains_monetary_data(absolute):
                            ad_urls.append(urldefrag(absolute).url)
                    has_offer = bool(extracted.get("has_advertising_offer")) and bool(verified_quotes) and bool(ad_urls)
                    output.append({
                        "domain": domain, "status": "candidate_needs_review" if has_offer else "insufficient_evidence",
                        "observed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                        "source_page": page["url"], "publisher_name": extracted.get("publisher_name", ""),
                        "publisher_type": extracted.get("publisher_type", ""),
                        "has_advertising_offer": bool(extracted.get("has_advertising_offer")),
                        "advertising_products": extracted.get("advertising_products", []),
                        "audience": extracted.get("audience", []),
                        "countries": extracted.get("countries", []), "languages": extracted.get("languages", []),
                        "official_advertising_urls": sorted(set(ad_urls)),
                        "evidence_quotes": verified_quotes, "unverified_quote_count": original_quote_count - len(verified_quotes),
                        "confidence": extracted.get("confidence", 0),
                        "verification_rule": "candidate only; exact source quote and same-origin advertising URL required; human review still mandatory"
                    })

        await asyncio.gather(*(process(domain) for domain in domains))
    # One best record per domain+advertising URL set; never inflate counts with duplicate pages.
    unique = {}
    for item in output:
        key = (item.get("domain"), tuple(item.get("official_advertising_urls", [])))
        if key not in unique or len(item.get("evidence_quotes", [])) > len(unique[key].get("evidence_quotes", [])):
            unique[key] = item
    return list(unique.values())


def read_domains(path: Path, limit: int) -> list[str]:
    seen = set()
    domains = []
    for line in path.read_text(encoding="utf-8").splitlines():
        domain = normalize_domain(line)
        if domain and domain not in seen:
            seen.add(domain)
            domains.append(domain)
        if len(domains) >= limit:
            break
    return domains


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("domains_file", type=Path)
    parser.add_argument("--output", type=Path, default=Path("publisher-ai-results.jsonl"))
    parser.add_argument("--max-domains", type=int, default=25)
    parser.add_argument("--concurrency", type=int, default=2)
    parser.add_argument("--delay", type=float, default=1.5, help="minimum seconds between page requests")
    parser.add_argument("--timeout", type=int, default=20)
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--ollama-url", default="http://127.0.0.1:11434")
    args = parser.parse_args()
    if args.max_domains < 1 or args.concurrency < 1 or args.concurrency > 4 or args.delay < 0:
        parser.error("max-domains must be positive, concurrency must be 1..4, and delay cannot be negative")
    domains = read_domains(args.domains_file, args.max_domains)
    if not domains:
        parser.error("No valid HTTPS publisher domains found")
    results = asyncio.run(discover(domains, args))
    with args.output.open("w", encoding="utf-8") as handle:
        for result in results:
            handle.write(json.dumps(result, ensure_ascii=False) + "\n")
    summary = {
        "domains_input": len(domains), "records_written": len(results),
        "candidates_needing_human_review": sum(x.get("status") == "candidate_needs_review" for x in results),
        "ai_errors_or_blocked": sum(x.get("status") in ("blocked", "ai_extraction_error") for x in results),
        "output": str(args.output), "model": args.model
    }
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(2)

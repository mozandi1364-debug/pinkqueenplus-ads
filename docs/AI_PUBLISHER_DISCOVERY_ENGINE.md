# AI Publisher Discovery Engine (local-first)

This is the next research engine for PinkQueenPlus Ads. It uses **Crawl4AI** for browser-based page reading and a **local Ollama model** for structured extraction. It does not depend on paid hosted AI credentials. The model default is `qwen2.5:3b`; a larger local model can be selected if hardware allows.

## What it does\n\n**No monetary data is collected or stored.** Pricing, rates, budgets and currency fields are prohibited in every discovery result.

1. Reads a supplied domain seed list and removes duplicates.
2. Checks each publisher's HTTPS `robots.txt`; an unavailable/denied robots file blocks that domain.
3. Reads a small, fixed set of likely advertising pages, obeying disallow rules and same-origin restrictions.
4. Uses local Ollama to extract publisher type, advertising products, audience, geography, languages, official ad URLs and exact evidence quotations. Monetary amounts, prices, rates, budgets and currencies are excluded from the schema and output.
5. Rejects candidate status unless an exact quotation is present in the crawled source text and at least one official advertising URL is same-origin.
6. Deduplicates repeated page observations and writes JSONL locally.

A candidate is **not** a confirmed available ad slot, a verified audience metric, publisher consent, or an agreement. Human review remains mandatory. No email addresses, phone numbers, personal names, outreach, marketplace listing creation, production Worker/D1 writes, or publication are performed.

## Requirements

- Python 3.10+
- A computer able to run Chromium through Crawl4AI (Android/Termux is not a supported target for the browser dependency).
- Ollama installed locally with a model pulled once.
- Internet access from the machine running the crawler.

Install:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-ai-discovery.txt
crawl4ai-setup
ollama pull qwen2.5:3b
ollama serve
```

On Windows, activate the virtual environment with `.venv\\Scripts\\activate`. Keep Ollama running in a separate terminal.

## Run a small, real pilot

Create a UTF-8 file with one domain per line, then run:

```bash
python scripts/ai_publisher_discovery.py scripts/publisher-pilot-domains.txt --max-domains 10 --concurrency 2 --delay 1.5 --output publisher-ai-results.jsonl
```

For a larger run, increase `--max-domains` only after reviewing the first output and ensuring the machine, network, and each publisher's terms/robots policy permit the load. Concurrency is deliberately capped at four and the default delay is 1.5 seconds between page requests. The current tool does not discover millions of domains by itself; it processes a domain corpus supplied by the operator. A separate compliant domain-source ingestion stage is required before claiming million-domain coverage.

## Free-scale reality and next gate

The software is open source and local inference avoids per-token API charges, but compute, electricity, storage, bandwidth, and network access are not unlimited or guaranteed free. GitHub-hosted runners are not a free always-on crawler and the previous Actions pilot could not fetch even robots.txt (network errors). Therefore this engine is **not** run automatically in GitHub Actions and is not connected to production.

The workflow runs offline unit tests only. A successful test run proves helper logic, not that live crawling or model extraction works. The first operational acceptance gate is a user-run 10-domain test with Ollama and Crawl4AI on a supported computer, followed by review of the JSONL evidence file. Only after a successful evidence review should a separate proposal consider a larger domain corpus or database integration.

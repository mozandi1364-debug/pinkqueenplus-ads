# AI Publisher Discovery Engine (local-first)

This is the next research engine for PinkQueenPlus Ads. It uses **Crawl4AI** for browser-based page reading and a **local Ollama model** for structured extraction. It does not depend on paid hosted AI credentials. The model default is `qwen2.5:3b`; a larger local model can be selected if hardware allows.

## What it does

The supported discovery path is `scripts/publisher_discovery_pipeline.py`.

- Uses the pinned HTTPS transport, public-IP validation, DNS connection pinning, TLS hostname verification, same-origin redirect checks and robots-first policy enforcement.
- Deterministic evidence extraction is the default; local Ollama is optional and requires the explicit `--use-local-ai` flag.
- Creates only local `prospect_needs_human_review` records when an official same-origin advertising URL and an exact advertising phrase are both present.
- No monetary data is collected or stored. Pricing fields are absent, and monetary values are rejected from extracted facts, free-text fields, evidence quotes and URLs.
- No contact details, outreach, marketplace listing creation, Production Worker/D1 writes or automatic publisher approval.

A candidate is not a confirmed available ad slot, verified audience metric, publisher consent, or an agreement. Human review remains mandatory.

**Legacy script warning:** `scripts/ai_publisher_discovery.py` is an older Crawl4AI prototype and does not use the pinned transport. Do not use it for live discovery. Its extraction helpers are retained for compatibility tests only. All controlled pilot work must use `scripts/publisher_discovery_pipeline.py`.

## Requirements

- Python 3.10+
- Install the bounded transport dependencies from `requirements-publisher-discovery.txt`.
- A UTF-8 seed file containing operator-supplied HTTPS domains.
- Ollama is not required for the default deterministic mode.

Install:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-publisher-discovery.txt
```

## Controlled pilot command (not yet authorized or executed)

After an operator supplies and reviews the seed list, the bounded deterministic pilot command is:

```bash
python scripts/publisher_discovery_pipeline.py scripts/publisher-pilot-domains.txt --limit 10 --delay 1.5 --max-pages-per-domain 7 --db publisher-discovery.sqlite3 --jsonl publisher-prospects.jsonl --csv publisher-prospects.csv
```

This command writes only local SQLite/JSONL/CSV files. It does not write to Production D1 or the Worker. Do not execute a live crawl until the owner explicitly approves the seed set and pilot.

For optional local inference, install and run Ollama separately, then add `--use-local-ai`. The safe transport and monetary-data filters remain mandatory.

## Free-scale reality and next gate

The software is open source and local inference avoids per-token API charges, but compute, electricity, storage, bandwidth, and network access are not unlimited or guaranteed free. GitHub-hosted runners are not a free always-on crawler and the previous Actions pilot could not fetch even robots.txt (network errors). Therefore this engine is **not** run automatically in GitHub Actions and is not connected to production.

The workflow runs offline unit tests only. A successful test run proves helper logic, not that live crawling or model extraction works. The first operational acceptance gate is a user-run 10-domain test with Ollama and Crawl4AI on a supported computer, followed by review of the JSONL evidence file. Only after a successful evidence review should a separate proposal consider a larger domain corpus or database integration.

# Resumable AI publisher discovery (read-only)

## Baseline and status model
The baseline uses Python's standard library only: no paid API, browser binary, or third-party package is required. Optional local extraction uses Ollama on `127.0.0.1:11434`; it is never called unless `--ollama-model` is supplied. The deterministic HTML pass records short exact source excerpts and official same-host advertising links.

This is a research pipeline, not marketplace inventory:
- `prospect`: an official same-host advertising signal and/or evidence excerpt was found; human verification remains mandatory.
- `offer_status`: `official_ad_page_found_needs_human_verification`, `ad_related_text_signal_needs_human_verification`, or `not_verified`. `official_ad_page_urls` excludes individual sponsored-story examples.
- `inventory_status`: always `not_confirmed`. No crawler can infer current available slots or publisher consent.

No outreach, accounts, personal contact details, listing creation, production Worker/D1, or authentication changes.

## Run
Python 3.10+:
```sh
mkdir -p out
python3 scripts/ai_publisher_discovery.py scripts/publisher-pilot-domains.txt --max-domains 10 --output out/publisher.jsonl --csv out/publisher.csv --queue-db out/queue.sqlite3
```
A SQLite queue persists pending, processing, done, and retry states on the same machine/volume. Interrupted processing jobs return to pending on restart. GitHub-hosted runners are ephemeral: their uploaded artifact preserves a queue snapshot, but a later runner does not automatically restore it. Resume by rerunning the same command: successful terminal scans are skipped, while blocked or partial scans are retried; CSV keeps the latest result per domain. New seed rows are ingested into the queue; `--max-domains` limits work per invocation, not the total seed file. Add new seeds to the input file to extend the run. The crawler reads HTTPS only, fetches robots.txt first, follows robots rules, stays on the same host after redirects, limits response bytes, and waits between page requests and honors robots.txt crawl-delay and request-rate limits when present.

Optional local model:
```sh
ollama pull qwen2.5:3b
ollama serve
python3 scripts/ai_publisher_discovery.py scripts/publisher-pilot-domains.txt --ollama-model qwen2.5:3b
```
The model output is accepted only as extracted metadata; evidence quotes are checked against the exact page excerpt. Empty or unsupported fields remain empty.

## Tests
```sh
python3 -m unittest discover -s tests -p "test_ai_publisher_discovery.py" -v
```

## Metrics
Each JSONL record includes actual HTTP attempt/page/error/evidence counts and elapsed time. The CLI prints processed, skipped, prospect, request, evidence, error, and throughput totals. Throughput is an observed pilot metric, not a scale guarantee. A million-domain claim requires a large representative run with measured domain discovery coverage, success rates, cost/compute, bandwidth, queue durability, and legal/robots policy.

## Operational limitations
The previous GitHub Actions live probe recorded 10/10 robots fetches as network errors; it did not crawl publisher pages and produced zero automated signals. A bounded live-pilot workflow tests ten publisher domains taken from the documented official-advertising-source prospects in Batch 134, then uploads JSONL/CSV/SQLite evidence as an artifact. General publisher seeds remain below those ten for subsequent local queue runs. Its result—not the workflow definition—determines whether runner egress is usable. For sustained scale, use a durable queue/database, isolated workers, per-host distributed rate limits, monitoring, storage/retention policy, and a compliant source of publisher-domain seeds. Local Ollama requires CPU/GPU/RAM and model storage; no paid hosted AI is required, but compute and bandwidth are not free.

## Evidence integrity
The script does not infer price, audience, language, or availability from absence of evidence. A link or phrase is only a prospect signal. The source URL and exact excerpt must be reviewed manually before any status promotion. No confirmed inventory is produced.

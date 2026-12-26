# Evidence-first publisher discovery (read-only)

## Purpose and current limits

This local-first pipeline discovers public pages that contain explicit advertising-offer language. It is not an inventory feed and does not establish publisher identity, consent, price, availability, audience, or performance. It uses Python's standard library; the optional Ollama metadata extractor is local and is not required.

The current runnable implementation accepts supplied HTTPS domain seeds. It does not discover every country, city, industry, language, or publisher autonomously. Coverage depends on a separately sourced, lawful seed corpus. No Cloudflare resource, production D1 database, Worker, marketplace listing, or publisher is modified or contacted.

## Record stages and evidence

The crawler keeps these stages distinct:

1. `domain_candidate`: a seed that could not be evaluated as a public page.
2. `discovered_public_page`: a page successfully fetched from an allowed host, without qualifying advertising evidence.
3. `evidence_qualified_prospect`: an allowed official advertising-path page with an exact, public excerpt matching the narrow advertising-offer vocabulary.
4. Publisher-confirmed inventory is not produced.
5. Publisher-confirmed price or availability is not produced.
6. Approved live listings are not produced.

Each exported row has a stable `record_id`, normalized domain, HTTPS source URL, stage, discovery timestamp, provenance, robots result, crawl status, verification status/reason, and explicit `not_confirmed` inventory and price/availability states. Qualified rows additionally require an exact excerpt and evidence type. Emails and common phone-number formats are rejected from evidence excerpts. The excerpt is not an endorsement; human review is still required. A link to an advertising page alone is not evidence.

Candidate domains in repository batch documents are excluded before crawling. A read-only D1 export can also be supplied as one domain or HTTPS URL per line using `--existing-domains`. This repository checkout contains migrations but no configured, safe D1 read interface or production snapshot; no live D1 query was performed. The existing `pp_prospect_candidates` migration describes a six-country candidate directory, not a verified advertising-inventory ledger.

## Components and responsibilities

The runnable local pipeline implements these separated responsibilities in `scripts/ai_publisher_discovery.py`:

| Component | Executable responsibility |
| --- | --- |
| Coordinator | CLI validation, seed intake, duplicate exclusion, per-run bounds, partition selection, and orchestration. |
| Regional/industry intake | Accepts externally curated seed files; geography, industry, and language are not inferred or fabricated. |
| Website analyzer | Fetches HTTPS pages and robots.txt, enforces same-host redirects, response limits, per-host delays, and parses visible HTML. |
| Evidence verifier | Requires an exact excerpt on an official advertising-path page and enforces the record schema. |
| Deduplication and quality control | Normalizes domains, checks repository batch hosts and an optional read-only D1 export, and uses deterministic record IDs plus SQLite uniqueness. |
| Recovery and monitoring | SQLite queue state, bounded retries/backoff, partition assignments, resumable checkpoints, request/error/evidence/storage counters. |
| Optional local model | Ollama can extract ancillary metadata from fetched pages. Model output does not promote a record or confirm inventory; the default workflow does not call it. |

These are executable rule-based pipeline components, not independently hosted autonomous AI agents. A local or paid model service is not needed for discovery or qualification. Independent AI search agents and an authoritative global seed source remain future work.

```mermaid
flowchart LR
  S[Curated seeds] --> C[Coordinator]
  C --> D[Repository, D1-snapshot, and policy dedupe]
  D --> Q[Partitioned SQLite checkpoint queue]
  Q --> R[robots.txt policy gate]
  R --> W[Bounded HTTPS page analyzer]
  W --> V[Evidence verifier]
  V --> T[Candidate / page / qualified prospect]
  T --> X[SQLite records]
  X --> E[JSONL and CSV exports]
  V -. human confirmation required .-> I[Inventory, price, availability]
  I -. out of scope .-> L[Approved live listing]
```

## Run a bounded pilot

Python 3.10+; no dependencies to install:

```sh
mkdir -p out
python3 scripts/ai_publisher_discovery.py scripts/publisher-pilot-domains.txt \
  --max-domains 10 --delay 1.5 --timeout 10 --max-bytes 500000 \
  --existing-docs-dir docs \
  --output out/publisher.jsonl --csv out/publisher.csv \
  --queue-db out/publisher.sqlite3
```

For a read-only D1 domain snapshot, add `--existing-domains out/d1-domains.txt`. To exclude sites whose terms or source policy prohibit crawling, provide an operator-maintained `--deny-domains out/deny.txt` list. Never point discovery code at production D1 credentials. The tool accepts only HTTPS targets and fetches `robots.txt` before pages. It obeys `can_fetch`, crawl-delay and request-rate rules, limits response bytes, blocks cross-host redirects, and uses sequential bounded fetching. HTTP/network failures use at most three requests per URL with exponential backoff and `Retry-After` handling; a server delay over five minutes is surfaced without retrying early. Domain retries are persisted with capped exponential backoff and a five-attempt ceiling.

For deterministic partitioning, run each zero-based partition against the same seed list and a separately managed queue database:

```sh
python3 scripts/ai_publisher_discovery.py seeds.txt \
  --partition-count 16 --partition-index 0 --max-domains 200 \
  --output out/part-00.jsonl --csv out/part-00.csv --queue-db out/part-00.sqlite3
```

Different partition databases make disjoint work assignments; exports must be merged and deduplicated by `record_id` before aggregation. SQLite is a single-host durable queue, not a distributed database. Do not mount one SQLite file across arbitrary hosts or use this partition option as proof of 10-million-record throughput.

## Checkpoint and recovery

The SQLite queue stores unique domains, assigned partition, state, attempt count, availability time, last error, per-domain run summaries, and records. It commits into a single rollback-journal database file so a checkpoint cache does not depend on a separate WAL sidecar. Completed domains are skipped on resume; interrupted `processing` rows become retryable after reopening the database. Transient failures are delayed and capped. JSONL is regenerated atomically from the database after each invocation; CSV is regenerated from the same database rows. Use a persistent local volume for durable checkpoints.

The GitHub Actions pilot is manual-dispatchable and caches one small SQLite checkpoint per branch/partition, then uploads JSONL/CSV/SQLite artifacts. Cache retention/eviction is not durable storage. Download and retain artifacts for longer-term recovery. The current workflow intentionally runs only a small seed list; it is not a distributed production scheduler.

## Exports and metrics

- JSONL: one stage-specific record per line.
- CSV: the same records and fields as JSONL, with provenance serialized as JSON.
- SQLite: queue, run summaries, indexed stage/domain records; only public evidence excerpts and operational metadata are retained.

Each invocation is capped at 200 domains, a 60-second timeout, and a 5 MB page response. The command reports run counts for duplicates, candidates, completed/partial/failed work, requests, retries, pages, errors, qualified evidence, throughput, error/retry rate, artifact sizes, SQLite size, and a linear JSONL-size extrapolation. Extrapolation is a storage estimate only, not a scale benchmark or cost forecast. The local pilot uses no paid services; hosting, backup, bandwidth, runner minutes, and future distributed storage costs are environment-dependent.

The queue-only benchmark uses synthetic `.invalid` names, performs no network access, and creates no publisher records:

```sh
python3 scripts/benchmark_publisher_discovery.py --records 100000 --partition-count 16
```

It measures SQLite queue insertion rate and bytes per queue row, then reports a clearly labeled linear 10-million-row estimate. It does not model network discovery, evidence blobs, replication, or production infrastructure cost.

## D1 and vector search decision

The checked-out repository has application migrations and D1 consumers, but no local `wrangler.toml`/D1 binding or safe read-only D1 export. Production D1 was not queried or changed. The supported dedupe path is an owner-generated, read-only domain export. The candidate migration is not treated as proof of publisher advertising evidence.

The Worker already has an optional query-time embedding path (`@cf/google/embeddinggemma-2`, 256 dimensions) for publisher-listing matching; it computes vectors transiently and compares them in memory. No durable Vectorize binding/index or discovery-record vector store is configured. Adding production bindings or issuing vector writes would violate the read-only/no-production-change boundary. The discovery pilot uses exact evidence filters and SQLite B-tree indexes; vector indexing is deferred until qualified records, a source-record contract, an isolated test index, and measured retrieval requirements exist. Any future integration must separate embedding generation, index writes, and retrieval and pass write/read-back tests before being called active.

## Pilot audit snapshot

`artifacts/publisher-discovery-pilot-20261226/` contains the hosted run's JSONL, CSV, SQLite file, and measured report. The input had 20 seeds: 10 matched a documented publisher batch and were excluded; the other 10 were attempted. The [GitHub-hosted run](https://github.com/mozandi1364-debug/pinkqueenplus-ads/actions/runs/51885767225) fetched 10 public pages and produced 8 discovered-page records and 2 evidence-qualified prospects; 5 domains were partial/retryable and 4 complete scans had no qualifying evidence. No inventory, price, or availability was confirmed. The local runner could not retrieve robots.txt, so only the hosted workflow artifacts are used for this reported pilot. No legacy batch count is recast as verified inventory.

The repository audit found 131 publisher batch documents, 1,280 numbered headings (IDs 51–1350, no repeated heading IDs), 1,499 URL mentions, and 1,155 normalized source hosts; 270 hosts repeat (344 mentions beyond the first). These counts describe documents/URLs only, not verified unique publishers. No JSONL, CSV, or SQLite discovery export was checked in before this pilot. Production D1 counts are unavailable from this checkout.

The 2026-12-26 hosted run also identified five partial/retryable domains: National Geographic, Nature, Reuters, TechCrunch, and The Guardian. Their retry manifest is `scripts/publisher-pilot-retry-domains.txt`; it contains candidates only, not evidence-qualified records. A separate public-publisher manifest (`scripts/publisher-expanded-seed-domains.txt`) is an expansion queue of official publisher home domains, not a claim that advertising inventory exists. It yielded three evidence-qualified prospects in the corrected expansion run (Business Insider, Digiday, and Variety), while 10 other expanded domains remain retryable. Both manifests must pass robots, dedupe, exact evidence, and human-review gates before a record can qualify.

The next staged candidate batch is `scripts/publisher-200-seed-domains.txt`, a 200-domain public-publisher seed manifest, not a 200-qualified-record claim. It contains 182 hosts outside the repository batch host corpus and 18 hosts already represented in batch documents under the current dedupe rule. The manifest must be partitioned and crawled only through the robots-compliant workflow; qualified results remain subject to exact evidence and human review.

## Vector of staged scale-up

1. **Pilot:** owner-supplied seeds, manual review, <=200 seeds per run, persistent local SQLite, and record-level evidence QA.
2. **Source expansion:** lawfully sourced country/region/industry/language manifests with source provenance, explicit terms review, and per-source refresh policy; sample each source before ingest.
3. **Isolated worker pool:** durable hosted queue and object storage, partition leases, per-registrable-domain rate limits, retries/dead-letter review, checkpoint restoration, and monitoring; benchmark concurrency with opt-out and robots safeguards.
4. **Quality gate:** stratified human audit of false positives and missed opportunities; schema-versioned promotion to evidence-qualified prospects only. Publisher confirmation remains a separate process and is not automated here.
5. **Capacity gate:** benchmark representative sustained workloads for success rate, records/second, bandwidth, queue recovery, DB/index growth, and costs before any 10-million sizing or production migration.
6. **10-million target:** no volume claim until ten million unique, evidence-complete, exported records are actually present and reconciled.

## Tests

```sh
python3 -m unittest discover -s tests -p "test_ai_publisher_discovery.py" -v
```

Offline tests cover normalization, repository deduplication, evidence thresholds and false positives, provenance/privacy fields, robots enforcement, redirects, retries, resume, idempotency, partitions, and JSONL/CSV/SQLite consistency.

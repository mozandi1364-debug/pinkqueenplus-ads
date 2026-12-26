# Publisher discovery pilot — 2026-12-26

## Verified hosted-run result

Workflow: [run 51885767225](https://github.com/mozandi1364-debug/pinkqueenplus-ads/actions/runs/51885767225) (`success`).

The 20 supplied seed mentions yielded 10 unique candidates after deduplication against the repository's publisher batches; the other 10 were skipped as duplicates. All 10 unique candidates were scanned once by the hosted runner.

| Measure | Observed |
| --- | ---: |
| Seed mentions / unique candidates | 20 / 10 |
| Duplicates excluded from batch documents | 10 |
| Requests / pages successfully fetched | 92 / 10 |
| Discovered public-page records | 8 |
| Evidence-qualified prospect records | 2 |
| Domain candidates (robots/page not successfully evaluated) | 5 |
| Rejected complete scans | 4 |
| Partial domains / domains eligible for retry | 5 / 5 |
| Errors / retries | 18 / 2 |
| Error count / request count | 18 / 92 (19.57%) |
| Retry count / request count | 2 / 92 (2.17%) |
| Wall time / request throughput | 138.238 sec / 0.666 requests/sec |
| Evidence-qualified records / throughput | 2 / 0.014 records/sec |
| Evidence completeness among qualified rows | 100% (2 of 2 passed the required-field validator) |
| Confirmed inventory / price / availability | 0 / 0 / 0 |

The two qualified records are from Smithsonian Magazine (`https://www.smithsonianmag.com:443/mediakit/`) and TechCrunch (`https://techcrunch.com/advertise/`). Their exact excerpts, evidence type, robots result, provenance, crawl status, and human-verification reasons are in JSONL/CSV. These are evidence-qualified prospects only; neither inventory, current price, availability, publisher consent, nor marketplace listing is confirmed.

The local runner could not retrieve robots.txt for any candidate (30 requests, 20 retries, 0 pages). The GitHub-hosted run supplied the successful, robots-compliant pilot artifacts below; the local failure is not counted as a discovery.

## Artifacts and storage

| Artifact | Size |
| --- | ---: |
| `publisher-pilot.jsonl` (15 records: 5 candidate, 8 public page, 2 qualified) | 11,169 bytes |
| `publisher-pilot.csv` (same 15 records) | 7,400 bytes |
| `publisher-pilot.sqlite3` (queue, run summaries, and records) | 184,320 bytes |

The mixed-stage JSONL file averages 744.6 bytes per row, or 7.446 GB per 10 million rows by simple linear extrapolation. This is not a qualified-record storage forecast: only two qualified records were produced, and replication, indexes, retention, and object storage are excluded.

## Queue-only synthetic benchmark

`python3 scripts/benchmark_publisher_discovery.py --records 100000 --partition-count 16` inserted 100,000 synthetic `.invalid` queue keys in 0.783 seconds (127,754.7 rows/sec), populated all 16 partitions, and used 19,628,032 SQLite bytes (196.28 bytes per queue row). A linear 10-million-row queue-only estimate is 1,962,803,200 bytes (about 1.83 GiB). This benchmark performed no crawling and created zero publisher records; it excludes evidence, exports, replicas, and storage-service costs.

## Cost and reliability

No paid model or Cloudflare resource was used or changed. The hosted job ran for about 2.3 minutes; GitHub Actions charges/quotas depend on the repository plan. No Cloudflare/D1/Vectorize cost estimate is claimed. The pilot's 0.666 requests/sec is a small-run observation, not a sustainable capacity estimate.

## Repository and data audit

The repository contains 131 publisher batch documents with 1,280 numbered headings (IDs 51–1350, no repeated heading IDs), 1,499 URL mentions, and 1,155 normalized source hosts. There are 270 repeated source hosts (344 URL mentions after each host's first occurrence). These are documentary counts, not evidence-qualified or verified inventory counts. No prior JSONL, CSV, or SQLite discovery exports were checked in. A legacy workflow run marked six of ten scans as `prospect`; those rows predate the strict evidence schema and overlap the batches, so none are added to this pilot count.

Production D1 was not queried because this checkout has no configured read-only D1 export or binding. All production records therefore remain unaudited. The existing query-time Worker embeddings are separate from this discovery pilot; no discovery vectors were indexed or queried.

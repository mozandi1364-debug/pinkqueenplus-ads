# Publisher discovery pilot — 2026-12-26

## Verified outcome

The 20 supplied seeds yielded 10 unique candidates after deduplicating against the repository batch corpus. The other 10 were already documented and were not crawled. All 10 new candidates failed robots.txt retrieval after the bounded network retries in this execution environment.

| Measure | Observed |
| --- | ---: |
| Seed mentions | 20 |
| Duplicates excluded from batch documents | 10 |
| Unique candidates attempted | 10 |
| Robots fetch attempts | 30 |
| Robots fetch failures / partial domains | 10 / 10 |
| Retry attempts | 20 |
| Publisher pages fetched | 0 |
| Public pages discovered | 0 |
| Evidence-qualified prospects | 0 |
| Confirmed inventory / prices / availability | 0 / 0 / 0 |
| Rejected complete scans | 0 |
| JSONL records (candidate stage only) | 10 |
| Wall time / request throughput | 30.421 sec / 0.986 requests/sec |
| Error count / request count | 10 / 30 (33.33%) |
| Retry count / request count | 20 / 30 (66.67%) |
| Evidence completeness | N/A — no evidence-qualified records |

The output is therefore a failed/partial connectivity pilot, not a publisher discovery success. The ten rows are domain candidates with explicit `fetch_failed` robots results, not public pages, prospects, inventory, or marketplace listings.

## Artifact sizes

| Artifact | Size |
| --- | ---: |
| `publisher-pilot.jsonl` | 6,858 bytes |
| `publisher-pilot.csv` | 4,408 bytes |
| `publisher-pilot.sqlite3` | 167,936 bytes |

The JSONL size divided by ten candidate rows projects to 6.858 GB per 10 million rows, but this is only a linear estimate for small candidate-stage failure records. No qualified rows were produced, so qualified-record storage, replica overhead, and a meaningful production cost cannot be estimated from this run.

## Queue-only synthetic benchmark

`python3 scripts/benchmark_publisher_discovery.py --records 100000 --partition-count 16` inserted 100,000 synthetic `.invalid` queue keys in 0.783 seconds (127,754.7 rows/sec), populated 16 partitions, and used 19,628,032 SQLite bytes (196.28 bytes per queue row). A linear 10-million-row queue-only estimate is 1,962,803,200 bytes (about 1.83 GiB). This benchmark performed no crawling and created zero publisher records; it excludes evidence, exports, replicas, and storage-service costs.

## Cost and reliability

No paid model or Cloudflare resource was used or changed. The local pilot has no paid API cost; local compute, disk, bandwidth, runner quotas, backup, and future distributed infrastructure depend on the operator's hosting plan. No Cloudflare/D1/Vectorize cost estimate is claimed. The network failure means crawl throughput and successful-page error rate remain unmeasured.

## Audit context

The repository contains 131 publisher batch documents with 1,280 numbered headings (IDs 51–1350, no repeated heading IDs), 1,499 URL mentions, and 1,155 normalized source hosts. There are 270 repeated source hosts (344 URL mentions after each host's first occurrence). These are documentary counts, not evidence-qualified or verified inventory counts. No prior JSONL, CSV, or SQLite discovery artifacts were checked in. A legacy GitHub run marked six of ten scans as `prospect`, but those records predate the strict schema and the domains overlap documented batches; none are accepted by this pilot.

Production D1 was not queried because this checkout has no configured read-only D1 export or binding. All production records therefore remain unaudited.

# Publisher discovery expansion — 2026-12-26

## Verified hosted-run result

Workflow: [run 51888737872](https://github.com/mozandi1364-debug/pinkqueenplus-ads/actions/runs/51888737872) (`success`).

The 26-domain manifest contains 26 public publisher-domain candidates. It was checked against repository batch documents; one host was duplicated and excluded. The run reused a manifest-specific SQLite checkpoint and processed 11 due/remaining queue entries during this invocation. This is a bounded continuation, not a claim that all 26 candidates were newly crawled in this run.

| Measure | Observed |
| --- | ---: |
| Seed mentions | 26 |
| Repository-batch duplicates | 1 |
| Domains processed in this invocation | 11 |
| HTTP requests / public pages | 131 / 15 |
| Discovered public-page records | 15 |
| Domain candidates | 13 |
| Evidence-qualified prospects | 3 |
| Complete scans with no qualifying evidence | 12 |
| Partial/retryable domains | 12 |
| Retryable queue entries remaining | 10 |
| Errors / retries | 26 / 20 |
| Error rate / retry rate | 19.85% / 15.27% |
| Wall time / request throughput | 513.145 sec / 0.255 requests/sec |
| Evidence throughput | 0.002 qualified records/sec |
| Confirmed inventory / price / availability | 0 / 0 / 0 |

The three evidence-qualified prospects are:

| Domain | Source page | Evidence type |
| --- | --- | --- |
| `businessinsider.com` | `https://www.businessinsider.com/advertising` | Advertising opportunity |
| `digiday.com` | `https://digiday.com/advertise/` | Sponsorship opportunity |
| `variety.com` | `https://variety.com/static-pages/advertise/` | Media kit/media pack |

No exact evidence excerpt is fabricated. Each row contains a public source URL, exact excerpt, discovery timestamp, provenance, robots result, crawl status, verification status, verification reason, and explicit `not_confirmed` inventory and price/availability states. Human verification remains required.

## Remaining retry queue

The manifest-scoped SQLite checkpoint has 10 retryable domains:

- `entrepreneur.com`: cross-host redirect blocked from `www.entrepreneur.com` to `us.entrepreneur.com`.
- `latimes.com`: response exceeded the configured size limit.
- `npr.org`: response exceeded the configured size limit.
- `politico.com`: `robots.txt` returned HTTP 403.
- `rollingstone.com`: response exceeded the configured size limit.
- `semafor.com`: response exceeded the configured size limit.
- `slate.com`: cross-host redirect blocked from `slate.com` to `slatemediakit.com`.
- `theverge.com`: response exceeded the configured size limit.
- `variety.com`: response exceeded the configured size limit despite an already discovered qualified page.
- `vox.com`: response exceeded the configured size limit.

Variety remains retryable because one partial crawl discovered a qualified page but other configured paths were incomplete. The qualified record is retained; retrying does not replace or duplicate it.

## Artifact integrity

| Artifact | Size | SHA-256 |
| --- | ---: | --- |
| `publisher-expansion.jsonl` | 22,723 bytes | `1ff253a0865db01614c524f669770f70ff486d38a1e5718bb37bd4b0624f4832` |
| `publisher-expansion.csv` | 14,716 bytes | `68c398f55c86cf28f536078b30bc0453665c64f7e035afbb1cf6a19ffd08f2e5` |
| `publisher-expansion.sqlite3` | 237,568 bytes | `4fa0a6128b472e72e086c35ad94f170e008f05403b867085553bd784b45dbc01` |

CSV and JSONL are machine-readable exports of the same 31 stage records. SQLite `PRAGMA quick_check` is `ok`.

## Deduplication and evidence status

All three new qualified domains were absent from the repository batch host corpus. They are not added to a marketplace listing or publisher-confirmed inventory ledger. The expansion manifest is a seed-source queue, not publisher evidence. The exact 200-record target was not reached and cannot be claimed.

# PinkQueenPlus Ads — Publisher Discovery Batch (200 Seeds)

**Run date:** 2026-12-27 UTC  
**Seed source:** `scripts/publisher-200-seed-domains.txt` (200 unique domains)  
**Classification:** evidence-qualified prospects for human review only — not verified publisher inventory.

## Evidence rules and limits

- Read-only public-page discovery; robots permission was `allowed` for every evidence record.
- Evidence came from official advertising, sponsorship, or advertising-rate pages.
- Every record remains `requires_human_review`; publisher identity, inventory, placement price, and availability are unconfirmed.
- Contact details are excluded from stored evidence. No forms were submitted, and no publisher was contacted.
- One domain with two distinct advertising-related pages is counted once, not twice.

## Unique evidence-qualified prospect domains

### axios.com
- Evidence page: https://www.axios.com/advertise
- Signal: official page title “Advertise with Axios”; the page is dynamically rendered and needs human review.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### dailynewsegypt.com
- Evidence pages: https://dailynewsegypt.com/2009/05/12/advertising-guide/ and https://dailynewsegypt.com/advertise-with-us/
- Signals: “Advertising Rates in Print Edition” and “Online Advertising Opportunities”.
- Manual recheck found legacy page dates (2009 and 2012); treat as stale until a human confirms the current sales route.
- Counted once as one domain.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### gizmodo.com
- Evidence page: https://gizmodo.com/advertise-with-us
- Signal: official “Advertise with us” page with a sales-inquiry reference. Contact details were redacted from the evidence excerpt.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### jpost.com
- Evidence page: https://www.jpost.com/advertise
- Signal: official “Advertise with us” page and sponsored-content reference.
- The page includes a sales form; no details were submitted.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### news24.com
- Evidence page: https://www.news24.com/advertising/
- Signal: official “Advertising” page with “Partner Content” navigation.
- Manual recheck showed limited page content; human review is needed before treating this as active inventory.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### nme.com
- Evidence page: https://www.nme.com/advertise
- Signal: official “Advertise with Us” page describing a digital-first, multi-platform advertising network.
- The page date is 2016; current availability needs human review.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### scotsman.com
- Evidence page: https://www.scotsman.com/advertise-with-us
- Signal: official “Advertise with us” page describing audience reach and its Localeyes marketing solution.
- Human review is needed to distinguish advertising inventory from adjacent reader/job notice services.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

### timesofoman.com
- Evidence page: https://timesofoman.com/advertise
- Signal: official “Advertising Rates” and “Online Advertising” page; text describes fixed, floating, and full-page banner formats.
- The page references a rate-card route, but no rates were imported or stored.
- Status: `requires_human_review`; inventory and price/availability: `not_confirmed`.

## Run totals and interpretation

- 200 unique seed domains were supplied.
- 18 were already represented in repository publisher-batch documentation; 182 novel-to-repository domains entered the discovery queue.
- Initial export: 231 records — 113 discovered public pages, 109 domain-candidate records, and 9 evidence-qualified page records.
- The 9 evidence-qualified page records represent **8 unique domains**; duplicate pages from one domain are not counted as separate prospects.
- A read-only check of Production `pp_prospect_candidates` found no matching rows for these 8 domains.
- The run is not proof of available advertising slots. No inventory, pricing, availability, audience guarantee, or collaboration is claimed.
- Robots-denied paths, cross-host redirects, oversized pages, TLS validation failures, and HTTP 403 responses are not bypassed. Temporary network failures remain retryable.


## Final checkpoint-resume validation

- All four partition jobs completed successfully on the final checkpoint-resume run (`52084225923`).
- All 200 seed lines are unique. The queue contains 182 novel-to-repository domains after excluding 18 already represented in the existing publisher-batch documentation.
- Final queue state across the four partitions: 127 completed, 50 blocked by site/policy restrictions, and 5 exhausted after the bounded retry limit. No policy restriction was bypassed.
- The final export remained 231 records (113 discovered public pages, 109 domain candidates, 9 evidence-qualified page records / 8 unique domains); the retry pass produced no additional qualified prospects.
- A scan of all 231 exported records found no standard email, obfuscated email, or phone-number pattern in evidence excerpts.
- Every evidence-qualified record has `verification_status=requires_human_review`, `inventory_status=not_confirmed`, and `price_availability_status=not_confirmed`.
- The four partition artifacts are retained by GitHub Actions for 7 days; the durable summary and source URLs are recorded in this document.

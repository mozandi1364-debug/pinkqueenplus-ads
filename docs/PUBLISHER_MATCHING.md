# Publisher matching

PinkQueenPlus Ads now offers two advertiser-only read-only matching previews: an explainable rules score and an optional multilingual semantic score.

## Explainable rules preview
- Endpoint: `POST /api/matching/preview`
- Requires a signed-in user whose role is `advertiser` or `both`.
- Reads active, publicly approved publisher listings only.
- Rate limit: existing bounded request limiter.
- Request fields: category, country, language, mediaFormat, audienceKeywords (up to 8 contextual terms), and minMonthlyReach.

The deterministic score normalizes across supplied criteria:

| Factor | Weight |
|---|---:|
| Exact category | 30 |
| Exact country | 20 |
| Exact language | 15 |
| Exact media format | 15 |
| Contextual keyword overlap | 15 |
| Declared monthly reach fit | 5 |

The API returns factor-level explanations and sorts the top 20 active listings by score, then declared monthly reach.

## Optional multilingual semantic preview
- Endpoint: `POST /api/matching/semantic-preview`
- Requires the same advertiser/both role gate.
- Rate limit: five requests per minute, plus a D1 daily budget of at most 100 requests and 500 estimated Neurons.
- Uses Cloudflare Workers AI `@cf/google/embeddinggemma-2` with 256-dimensional multilingual embeddings.
- Reads at most 30 active public listings per request.
- Combines 60% semantic similarity with 40% of the existing explainable rules score.
- Uses only title, description, category, country, format and language in listing embedding text; audience descriptions and reach values are not embedded.
- Sensitive audience terms are removed from embedding text and sensitive targeting terms in advertiser criteria are rejected.
- Embeddings are used in memory and never stored. A daily request/estimated-Neuron counter is stored in `pp_semantic_match_daily`.
- If the AI binding/model is unavailable, the daily budget is reached, or the inference fails, the endpoint returns the rules-only fallback instead of blocking matching.

The feature is optional in the UI and is not a paid placement, campaign, contact, reservation or ad order. It does not create or modify listings.

## Reach estimate limitations
The reach estimate sums declared monthly reach for up to 10 returned listings scoring at least 40. It separates metrics marked verified from self-reported or otherwise unverified metrics. Audience overlap is unknown and is not deduplicated. It is not a promise of impressions, clicks, visits, sales or campaign results.

## Privacy and inventory
Audience keywords are contextual content terms, not personal-attribute targeting. Sensitive terms covering race, ethnicity, religion, sex, sexual orientation, gender, health, disability, political affiliation, union membership, criminal history and age-related targeting are rejected or excluded.

The preview routes are read-only and never write campaigns, orders, messages, contacts or payments. Production currently has zero users and zero approved listings, so an empty result is expected until real publishers join and listings are moderated. No sample or fabricated listings are shown.

# Explainable publisher matching

The advertiser match preview is a deterministic, read-only recommendation endpoint. It does not call an external AI service, spend AI credits, create a campaign, contact a publisher, reserve inventory, or place an advertisement.

## Access and request

- Endpoint: POST /api/matching/preview
- Requires a signed-in user whose role is advertiser or both.
- Uses active, publicly approved publisher listings only.
- Rate limit: 10 previews per rolling 15-minute window per client IP.
- Request fields: category, country, language, mediaFormat, audienceKeywords (up to 8 contextual terms), and minMonthlyReach.

Example request:

    {
      "category": "Technology",
      "country": "Singapore",
      "language": "English",
      "mediaFormat": "Website",
      "audienceKeywords": ["AI", "fintech"],
      "minMonthlyReach": 10000
    }

## Scoring

The score is normalized across the criteria the advertiser supplied:

| Factor | Weight |
|---|---:|
| Exact category | 30 |
| Exact country | 20 |
| Exact language | 15 |
| Exact media format | 15 |
| Contextual keyword overlap | 15 |
| Declared monthly reach fit | 5 |

The API returns factor-level explanations and sorts the top 20 active listings by score, then declared monthly reach.

## Reach estimate limitations

The reach estimate sums the declared monthly reach for up to 10 returned listings scoring at least 40. It separates metrics marked verified from self-reported or otherwise unverified metrics. Audience overlap is unknown and is not deduplicated. The estimate is not a promise of impressions, clicks, visits, sales, or campaign results.

## Privacy and safety

Audience keywords are contextual content terms, not personal-attribute targeting. Keywords containing sensitive attributes such as race, ethnicity, religion, sex, sexual orientation, gender, health, disability, political affiliation, union membership, criminal history, or age-related targeting are rejected. Country matching is a publisher inventory location filter, not an inference about a person's identity.

The preview route is read-only and never writes campaigns, orders, messages, contacts, or payments. The current marketplace has no users or approved listings, so an empty result is expected until real publishers join and listings are moderated.

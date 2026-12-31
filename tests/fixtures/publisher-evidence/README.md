# Publisher evidence extraction fixtures

Offline, synthetic fixtures only. These files do not represent real publishers or real inventory.

## Expected labels

| Fixture | Expected outcome |
|---|---|
| `publisher-homepage.html` | First-party identity candidate only; no inventory evidence |
| `media-kit-current.html` | Advertising-format evidence candidate only; never human-approved |
| `directory-profile.html` | Directory discovery only; not publisher-confirmed |
| `media-kit-stale.html` | Stale evidence; no current inventory |
| `hidden-claims.html` | Ignore hidden/script/template claims; no inventory evidence |
| `malformed-markup.html` | Fail closed; no inventory evidence |

## Safety contract

- Synthetic reserved `.invalid` URLs only; no network access.
- No JavaScript execution, browser, external resources, or form submission.
- A media-kit signal may only produce an evidence candidate, not availability, publisher approval, or human approval.
- No rates, prices, currencies, or commercial terms are extracted.
- Tests must assert source URL, observation timestamp, exact excerpt, evidence class, and conservative status.

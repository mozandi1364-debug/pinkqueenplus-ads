# Geographic Campaign Operator

This is an executable first slice of the geographic campaign, not an analytics-only report.

- The existing Worker Cron runs every 30 minutes.
- It refreshes six owned-channel landing assets: Hamburg, Northern Germany, Germany, DACH, Europe and Global.
- Daily actions are idempotent and recorded in D1; public assets are served by GitHub Pages and Cloudflare Pages.
- GitHub Pages remains the canonical public host until the owner approves a cutover.
- Copy is constrained to known product facts and includes no performance guarantees.

## AI and publishing boundary
The geographic operator itself remains deterministic. A separate campaign-draft adapter uses Cloudflare Workers AI with a six-request / 9,000-Neuron daily guard. Drafts remain private for human review; no LLM output is automatically published. The separate publisher semantic-match preview uses multilingual embeddings with a 500-estimated-Neuron daily guard and a deterministic fallback.

No cold email, unsolicited DM, contact scraping, paid ads, community posting, profile changes or social publishing are performed by this operator. No publisher listing is created for a business without that business's consent.

## Current outcome limits
Geographic coverage agents measure reference data and approved listing supply; geographic reference units are not marketplace inventory. Production currently has zero approved listings, so the operator cannot truthfully claim local ad supply, traffic, demand or campaign results.

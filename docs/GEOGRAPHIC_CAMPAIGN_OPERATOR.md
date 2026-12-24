# Geographic Campaign Operator

This is an executable first slice of the geographic campaign, not an analytics-only report.

- The existing Worker cron runs the operator on its 30-minute schedule.
- It publishes/refreshes six owned-channel landing assets: Hamburg, Northern Germany, Germany, DACH, Europe and Global.
- Daily actions are idempotent and recorded in D1; public assets are served by a Worker route.
- All pages link to the canonical GitHub Pages marketplace.
- Copy is constrained to known product facts and includes no performance guarantees.

Safety boundary: no cold email, unsolicited DM, contact scraping, paid ads, community posting, profile changes or social publishing. No LLM output is published. Previous model tests failed key localization and policy checks; an AI drafting adapter remains disabled until a provider passes strict tests. This PR does not deploy or modify production D1.

Next integration: enable a Workers AI binding only after acceptance tests pass, meter usage by UTC day against the free allowance, store suggestions as drafts, and add first-party conversion events before optimizing.

# Website-level advertising intelligence

PinkQueenPlus Hive creates one logical agent per unique website hostname submitted in a publisher listing. Each agent has a stable identity: site-agent:<hostname>.

## What the agent evaluates
- Publisher-declared site category, language, country, media format and audience description.
- Potentially compatible advertising formats and advertiser categories.
- Whether a campaign should use the site's declared language and a locally reviewed creative.
- Missing information that prevents a reliable match.

## Cultural and ethical safeguards
- Do not infer an individual's religion, ethnicity, politics, health, income or other sensitive traits.
- Do not stereotype a country or community. Use declared language, public site topic and publisher-provided audience context only.
- Local law, cultural references and claims must be checked by a qualified human before a campaign is published.
- The agent recommends; it does not approve listings, publish ads, contact site owners or promise results.

## Coverage
- One agent is created for each unique hostname represented by a publisher listing. A site with multiple listings shares one domain agent.
- This is not a census of every website on the public internet. Sites not submitted to the marketplace are not silently crawled or profiled.
- Initial analysis is based on publisher-submitted listing data; automated external website crawling is deliberately not enabled.

## Scheduler capacity

The production Worker Cron Trigger runs every 30 minutes. Each invocation processes bounded work through the shared Hive task queue; it is not a one-million-concurrent-agent system. The live registry currently contains 44,850 active geographic agents and 1,000 active quality agents. Website-level agents are created only when a genuine publisher listing supplies a hostname; production currently has zero listings, so no website-level publisher agents should be claimed.


## Global domain discovery registry

PinkQueenPlus can store ranked domain candidates from a named public dataset such as Tranco. A candidate is only a discovery record, not proof that the site is reachable, active, available for advertising, culturally classified, or opted in. The 25 December 2026 D1 snapshot contains 10,000 domain candidates and zero approved publisher listings. The admin-only batch import accepts up to 250 validated hostnames and rank values per request. It does not fetch, crawl, profile, contact, or create a website agent for those domains. Website-level advertising agents remain reserved for publisher-submitted/consented sites. Dataset attribution and snapshot ID must be retained for reproducibility.

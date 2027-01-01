# Official registry source feasibility — 2027-01-01

This is a source-feasibility review, not a registry crawl. No company lookup, account login, CAPTCHA bypass, bulk download, or automated request to any registry was performed. The purpose is to decide whether a country adapter can satisfy the verifier's fail-closed evidence contract without paid services.

## Required evidence contract

A production adapter may be enabled only when the official source provides, through a free and permitted stable interface:
1. exact legal entity name and registration identifier;
2. current legal status and a reliable update/observation date;
3. an official record-to-website-domain relationship, not a value supplied by the candidate;
4. an attributable official record URL and source policy;
5. a documented or otherwise clearly permitted machine-readable access method.

A company registry match alone does not establish that a publisher controls a domain, has authority to contract, consents to advertising, or has free inventory.

## Country assessment

| Country | Official source evidence | Free access / interface evidence | Domain linkage in documented fields | Decision |
|---|---|---|---|---|
| Singapore | ACRA Open Data provides registered-entity datasets; basic entity fields include name, UEN, incorporation/registration date, status and entity type. | ACRA says datasets are free, machine-readable, updated monthly and available by download/API through data.gov.sg. | No website/domain field is listed in the ACRA dataset description. | **Registry identity adapter may be feasible later; cannot satisfy domain-linkage gate from this dataset alone.** |
| India | Ministry of Corporate Affairs Company Master Data is exposed through the Government of India OGD catalog/API. Catalog fields include CIN, company name, status, class/category and registration details. | OGD labels the resource open and indicates a catalog API; source data freshness/coverage must be verified before operational use. | No official website/domain field is listed in the catalog description. | **Potential identity-only adapter; not eligible for the current strict domain proof.** |
| Vietnam | National Business Registration Portal is the official source. Article 74 of Decree 168/2025/ND-CP provides free public information including enterprise name/ID, head-office address, business lines, legal representative and legal status. | Official portal describes instant/advanced search. A stable public API or permitted machine-readable endpoint was not established in this review. | The published free fields do not include a website/domain. | **Manual official-source review only until a documented permitted API and domain evidence are established.** |
| Malaysia | SSM is the official company registrar and identifies its appointed corporate-information portals. | SSM states company information is supplied through appointed portals and charges apply under the fee schedule; company profile/listing products are paid. | No free official domain-linkage field was identified. | **Do not integrate into the zero-cost automated verifier. Manual free evidence only if an official no-fee source is documented.** |
| Indonesia | AHU Online is the official company profile source. | Official notice says the existing PT company-information service closes on 31 Dec 2026 and the new platform is available from 11 Jan 2027. As of this review date (1 Jan 2027), the transition window is in effect. | No domain-linkage field or stable public API was established. | **Blocked pending the announced platform reopening and fresh official documentation. No automated access now.** |
| China | The National Enterprise Credit Information Publicity System (GSXT) is identified as the official company-information system. | Official search portal exists; a free, documented public API or permitted automated interface was not established. | No official domain-linkage field was established. | **Manual official-source review only; no scraper or unofficial API.** |

## Implementation decision

- Do not configure a live country adapter yet.
- Keep the generic verifier disabled from production and discovery.
- The first promising identity-data pilots are Singapore ACRA and India's OGD Company Master Data, but they cannot independently satisfy the website-domain linkage requirement based on the published field descriptions.
- Domain ownership/control must be established separately with a challenge that the candidate completes on the exact domain, and still requires human review. A registry match and a domain challenge are separate evidence classes; neither alone approves inventory.
- Reassess Indonesia only after 11 Jan 2027 using the official AHU platform's published terms and interface.
- Never use paid SSM products, unofficial data brokers, CAPTCHA bypass, scraped undocumented endpoints, or candidate-provided `verified` flags as substitutes for official evidence.

## Official and primary references

- ACRA Open Data Initiative: https://www.acra.gov.sg/resources/open-data-initiative/
- Singapore ACRA datasets: https://data.gov.sg/datasets
- India OGD Company Master Data: https://data.gov.in/catalog/company-master-data
- Vietnam National Business Registration Portal search guide: https://dangkykinhdoanh.gov.vn/en/News/616/4415/search-engine-on-the-national-business-registration-portal.aspx
- Vietnam Decree 168/2025/ND-CP, Article 74 (secondary legal publication of the decree): https://english.luatvietnam.vn/decree-no-168-2025-nd-cp-dated-june-30-2025-of-the-government-on-enterprise-registration-404361-doc1.html
- Malaysia SSM Corporate Information Supply Portal: https://www.ssm.com.my/Pages/Product/Corporate-Info.aspx
- Malaysia SSM Company Information and fee information: https://www.ssm.com.my/Pages/Product/Company-Information.aspx
- Indonesia AHU company profile portal and transition notice: https://ahu.go.id/profil-pt
- China GSXT official system identified by the European Commission's IP Helpdesk: https://intellectual-property-helpdesk.ec.europa.eu/ip-management-and-resources/publications/how-search-basic-chinese-company-information-protect-your-ip_en

Last reviewed: 2027-01-01. This matrix is a dated feasibility snapshot, not a guarantee that interfaces or access terms remain unchanged.

## Server-side evidence composition update

The branch now includes `outreach/publisher-evidence-orchestrator.mjs`. It loads the candidate from a trusted server-side store, runs the official registry verifier itself, then consumes a one-time DNS challenge through the domain-control verifier. Browser-supplied booleans such as `verified`, `independent`, or `entityMatch` are not accepted as evidence.

The composition function is a server-only library boundary, not a public route. Its stores, registry source descriptor, record parser, URL builder, and proof resolver must be wired from trusted server configuration. Do not pass those dependencies through request JSON. The one-time challenge is consumed on success to prevent replay. A positive result remains `human_review_required`; inventory approval is always false.

The current domain proof implementation uses a narrowly scoped DNS TXT challenge. This follows the general challenge-response model described in ACME (RFC 8555). Any future HTTPS `.well-known` implementation must explicitly bind the proof to the exact hostname/origin; RFC 8615 warns against assuming that a resource on one origin applies to sibling or parent hostnames. The current DNS resolver does not implement HTTP proof retrieval.

The legacy offline `evaluatePublisherProvenance` helper still evaluates caller-provided evidence objects and must not be used as a production trust boundary. Production/server integration must call the new composition module with trusted server dependencies, not accept its output fields from clients.

No candidate database, Worker route, staging, or production system is connected by this change. The tests use in-memory stores and fixture responses only.


## Additional official-source review — domain-to-entity linkage (1 Jan 2027)

A second pass checked whether another free government register can supply the missing official website/domain-to-legal-entity relationship. This review was documentation-only: no API calls to registries, no account creation, no domain/DNS lookup, and no crawl.

| Jurisdiction/source | What the official source documents | Website/domain linkage | Decision |
|---|---|---|---|
| Singapore — ACRA Open Data | Free datasets and APIs; current entity dataset exposes UEN, status, name, entity type, registration date and registered address fields. | No website/domain field in the published open dataset schema. The separate Business Profile API is part of the ACRA API Marketplace and requires an EIQ subscription. | Use only for free identity/status matching; do not use the subscription API. |
| India — MCA / OGD Company Master Data | CIN, legal name, status, class/category, registration details and related company master fields; official catalogue shows monthly data and an API resource. | No website/domain field in the published catalogue/schema examined. | Identity/status only; no domain linkage. |
| Hong Kong — Companies Registry / DATA.GOV.HK | Official machine-readable API for live local companies' registered office address, updated daily. | The documented resource is an address dataset; no company website/domain field is documented. | Useful for identity/address cross-check only. |
| United Kingdom — Companies House | Free public company data and official profile API; profile operation is `GET /company/{companyNumber}`. | Companies House states it does not collect company website addresses, so it cannot be the domain-linkage authority. | Identity/status only. |
| Singapore — Companies.sg | Third-party API requires account sign-in and a token; its fields include a public directory URL. | Not the official registry and not a government-issued company-domain attestation. | Excluded from authoritative proof; no external account/token or paid/credit service. |

### Important trust-boundary conclusion

The combination of (a) an official record proving that a legal entity exists and (b) a DNS challenge proving that someone controls a hostname **does not prove that the legal entity owns, operates, or authorizes that hostname**. The two facts may refer to different parties.

Therefore the orchestrator's positive result must continue to mean only **eligible for human review**, never “verified publisher”, “company-owned domain”, or “approved inventory”. Human reviewers must obtain a third relationship/authority item before accepting the publisher, such as an independently verifiable official filing, regulator/licensing record, government supplier record, or signed authorization from a person whose authority is independently checked. A self-uploaded letter or an email address alone is not independent proof.

No currently reviewed zero-cost official source provides a universal machine-readable domain-to-entity field for the pilot jurisdictions. Do not build a country adapter that infers the link from name similarity, website footer, WHOIS, DNS control alone, or a third-party directory. Keep automatic publisher approval disabled.

### Primary references reviewed

- Singapore ACRA Open Data Initiative (free machine-readable datasets; published fields): https://www.acra.gov.sg/resources/open-data-initiative/
- Singapore ACRA registered-entity dataset schema and Open Data Licence: https://data.gov.sg/datasets/d_3f960c10fed6145404ca7b821f263b87/view
- Singapore ACRA Business Profile API subscription notice: https://www.acra.gov.sg/news-events/news-announcements/905/
- India MCA Company Master Data catalogue: https://data.gov.in/catalog/company-master-data
- Hong Kong DATA.GOV.HK official registered-office-address API: https://data.gov.hk/en-data/dataset/hk-cr-crdata-list-addr/resource/1214e348-7069-440e-8144-6483fc944090
- UK Companies House official company-profile API: https://developer-specs.company-information.service.gov.uk/companies-house-public-data-api/reference/company-profile
- UK Companies House public-register guidance: https://www.gov.uk/guidance/searching-the-companies-house-register
- UK Companies House developer forum statement that website addresses are not collected: https://forum.companieshouse.gov.uk/t/website-field-in-the-api/12907

This remains a dated feasibility review, not a live registry verification or legal opinion.


## Representative authority evidence gate — offline prototype (1 Jan 2027)

A third evidence class is now modeled in `outreach/publisher-representative-evidence.mjs`:

1. Load the candidate's legal name, registration identifier, and exact hostname from the trusted server-side candidate store.
2. Obtain a fresh official officer/position-holder record through a country-specific trusted adapter. Match the legal entity and registration identifier; require the signatory's pseudonymous subject hash to correspond to a currently appointed director or company secretary.
3. Verify the uploaded board resolution or power of attorney using a trusted server-side cryptographic signature adapter. Extract claims only from the verified signed payload, bind it to the exact legal entity, registration identifier, hostname, and required scopes (`advertising_partnership` and `publisher_profile_submission`), and check issue/expiry dates.
4. Return only `representative_evidence_pending_human_review`. Never approve a publisher or inventory automatically.

The module deliberately accepts no client-supplied `verified`, `signatureValid`, officer list, or signer identity assertions. The official-record adapter and signature-verification adapter are trusted server dependencies, not browser inputs. Only pseudonymous subject hashes and document digests are included in the returned evidence summary; raw personal identifiers and document bytes must not be logged or placed in ordinary application telemetry.

### Legal and operational limit

A valid digital signature and an official officer listing do not, by themselves, establish that the signatory has sufficient authority under the company's governing documents or local law. The reviewer must inspect the underlying resolution/power of attorney, the applicable signing rules, and any required co-signers. The prototype therefore does not say “authority verified”; it only packages evidence for human legal review.

### Official officer-source feasibility

The UK Companies House Public Data API documents an officers endpoint and officer appointment fields. Its documented endpoint requires an API key. This is a promising source for a UK-only adapter after the key's access terms and any costs are confirmed; it is not yet approved for the zero-cost production path. Do not configure it with an assumed free tier. Other jurisdictions need their own official position-holder sources and legally appropriate identity/signature trust anchors.

No real signed document, officer record, candidate, or certificate was tested. Tests use fake in-memory records and a stubbed cryptographic verifier. No adapter is implemented for any country, and no Worker/D1/production integration exists.


### Certificate-to-officer identity binding refinement

The signed-document verifier runs before the official-officer lookup. Only after the signature adapter validates the document and certificate chain does it pass the verified certificate subject name, certificate fingerprint, and a pseudonymous subject hash to the official-register adapter. That adapter must perform a jurisdiction-appropriate, exact identity match against the official officer list and return the corresponding pseudonymous subject hash. Fuzzy name matching, caller-provided identity matches, and unverified certificate subject strings are not acceptable. The raw subject name is transient adapter input and must not be logged or persisted in ordinary telemetry.

This contract still requires a real country-specific certificate trust store, revocation checking, and official officer parser. None is implemented or configured in this offline prototype.



## Belgium CBE follow-up — domain-linkage gate remains blocked (1 Jan 2027)

A follow-up review examined Belgium because the general CBE Public Search description lists a website contact field and the CBE offers a free Public Search web service.

Important distinction:
- The ordinary CBE Public Search consultation page displays a website field, but its terms explicitly prohibit reuse of data obtained through that consultation interface. It is not an integration source for this product.
- The separate reusable Public Search web-service data catalogue was inspected directly. It lists the reusable contact-data fields only as contact-data type and start date; it does not list the website value itself. The published reusable entity catalogue therefore does not establish that the website URL is available through the free web-service license.
- The free web-service account is subject to registration and acceptance of the license. Its permitted purpose must be declared; personal data may not be used for direct marketing. The verifier must not process natural-person entities or use the service as a lead-generation/outreach source.
- The complete CBE file is free only for non-commercial reuse; the official page states a €30,000 annual fee for commercial use. It is excluded under this project's zero-cost/no-fee constraints.

Decision: Belgium is NOT an approved domain-to-entity adapter. Do not scrape or reuse the ordinary Public Search website field, and do not infer that the free reusable web-service license includes a website URL. Belgium may be reconsidered only if CBE confirms in writing that a specific permitted free service exposes the actual website value for this verification purpose. No account was created, no request was sent, and no registry data was retrieved.

Primary official references:
- CBE Public Search (website field, but consultation-only data reuse prohibited): https://economie.fgov.be/en/themes/enterprises/crossroads-bank-enterprises/services-everyone/consultation-and-research-data/cbe-public-search
- CBE Public Search web service (free registered access; purpose and personal-data restrictions): https://economie.fgov.be/en/themes/enterprises/crossroads-bank-enterprises/services-everyone/public-data-available-reuse/cbe-public-search-web-service
- Exact reusable web-service data catalogue (website value not listed): https://economie.fgov.be/sites/default/files/Files/Entreprises/BCE/Catalogue-des-donnees-reutilisables-Service-web-Public-Search.pdf
- CBE reusable data access and commercial-use fee for complete file: https://economie.fgov.be/en/themes/enterprises/crossroads-bank-enterprises/services-everyone/public-data-available-reuse

This review is documentation-only. It does not enable an adapter or change any production setting.



## Singapore ACRA free-data schema recheck — identity-only (1 Jan 2027)

The current official Data.gov.sg collection page confirms that ACRA's corporate-entity collection is published as 27 monthly CSV datasets. Its linked dataset schema exposes fields such as UEN, entity name, entity type, company type, status, and registration/incorporation dates. The collection is reusable for business and research purposes; individual dataset pages state the Open Data Licence is free for personal or commercial use.

The schema and ACRA's own Open Data Initiative description do not expose a registered website/domain field. This is useful as a free official identity/status source, but it cannot bind a company to a submitted hostname.

ACRA separately offers the Business Profile API through its API Marketplace / Entity Information Query subscription. ACRA describes it as a subscription service for real-time profile access. No zero-cost entitlement or website/domain field was established in this review, so it is not approved for the project's free automation path.

Decision:
- Singapore ACRA Open Data: eligible only for entity identity/status corroboration, subject to dataset licence and data minimisation.
- Singapore company-to-domain verification: still blocked; no domain relationship can be inferred from UEN/name/status, business activity, or position-holder records.
- Do not implement a domain-verification adapter from this dataset.
- No API key was created, no subscription was opened, no records were queried or stored, and no production system was changed.

Official references:
- ACRA Open Data Initiative: https://www.acra.gov.sg/resources/open-data-initiative/
- Official Data.gov.sg ACRA entity collection and monthly CSV catalogue: https://developers.data.gov.sg/collections/2/view
- Example dataset schema and free commercial-use licence: https://data.gov.sg/datasets/d_c0650f23e94c42e7a20921f4c5b75c24/view
- ACRA Business Profile API subscription description: https://www.acra.gov.sg/news-events/news-announcements/905/
- ACRA API Marketplace: https://www.acra.gov.sg/resources/eservice-tools-portals/api-marketplace/

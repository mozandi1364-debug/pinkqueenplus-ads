// Global prospecting foundation for PinkQueenPlus Ads.
// Evidence-first, directory-led discovery. No scraping, email harvesting, or dispatch.
const ALLOWED_COUNTRIES = new Set(["IN","CN","SG","VN","MY","ID"]);
const clean = value => typeof value === "string" ? value.trim() : "";
const httpUrl = value => { try { const url = new URL(value); return ["https:","http:"].includes(url.protocol) ? url : null; } catch { return null; } };
const dayMs = 86400000;

export const TARGET_MARKETS = Object.freeze([
 {countryCode:"IN",country:"India",discoveryLanguageHints:["en","hi"],sources:[
  {name:"Startup India",url:"https://www.startupindia.gov.in/",type:"government_startup_directory",use:"Discover startups and ecosystem organisations; confirm each business on its own website."},
  {name:"MeitY Startup Hub",url:"https://msh.meity.gov.in/network/startup",type:"government_ecosystem_directory",use:"Sector-led startup discovery; directory presence is not proof of advertising interest."}]},
 {countryCode:"CN",country:"China",discoveryLanguageHints:["zh","en"],sources:[
  {name:"China SME Service Network",url:"https://www.chinasme.cn/",type:"government_sme_platform",use:"Find SME support and market-facing ecosystem sources; not a bulk contact list."},
  {name:"National Enterprise Credit Information Publicity System",url:"https://www.gsxt.gov.cn/",type:"government_business_registry",use:"Verify a named company record when legally and technically accessible; do not harvest personal details."}]},
 {countryCode:"SG",country:"Singapore",discoveryLanguageHints:["en","zh","ms","ta"],sources:[
  {name:"Startup SG Directory",url:"https://www.startupsg.gov.sg/directory/",type:"government_startup_directory",use:"Discover startups and ecosystem companies by sector."},
  {name:"BizSG",url:"https://www.bizsg.gov.sg/",type:"government_business_support",use:"Identify business support resources and market context, not a prospect export."}]},
 {countryCode:"VN",country:"Vietnam",discoveryLanguageHints:["vi","en"],sources:[
  {name:"Vietnam Innovation Startup Ecosystem Map",url:"https://innovation.invietnam.vn/danh-ba/",type:"ecosystem_directory",use:"Discover startups and organisations with source and verification labels."},
  {name:"BSSC Startup Database",url:"https://congthongtin.bssc.vn/",type:"ecosystem_directory",use:"Discover participating startups; verify each company independently."}]},
 {countryCode:"MY",country:"Malaysia",discoveryLanguageHints:["ms","en","zh"],sources:[
  {name:"MYStartup",url:"https://www.mystartup.gov.my/",type:"government_startup_directory",use:"Discover startups by state and industry."},
  {name:"SME Corporation Malaysia",url:"https://smecorp.gov.my/",type:"government_sme_support",use:"Find SME programmes and ecosystem sources; not a permission-to-email source."}]},
 {countryCode:"ID",country:"Indonesia",discoveryLanguageHints:["id","en"],sources:[
  {name:"Startup.id",url:"https://startup.id/",type:"startup_ecosystem_directory",use:"Discover startups and digital-economy companies."},
  {name:"Sweef Indonesia Ecosystem Directory",url:"https://ecosystem.sweefinstitute.org/indonesia/directory/",type:"ecosystem_directory",use:"Discover ecosystem organisations by region and sector; distinguish support organisations from commercial prospects."}]}
]);
const ALLOWED_SOURCE_TYPES = new Set(["government_startup_directory","government_ecosystem_directory","government_sme_platform","government_business_registry","government_business_support","government_sme_support","ecosystem_directory","startup_ecosystem_directory","user_submitted"]);

export function getTargetMarket(countryCode) {
 const code=clean(countryCode).toUpperCase();
 return TARGET_MARKETS.find(item=>item.countryCode===code)||null;
}
export function normalizeProspectCandidate(input={},now=Date.now()) {
 const businessName=clean(input.businessName||input.business_name).slice(0,160);
 const countryCode=clean(input.countryCode||input.country_code).toUpperCase();
 const websiteUrl=httpUrl(clean(input.websiteUrl||input.website_url));
 const sourceUrl=httpUrl(clean(input.sourceUrl||input.source_url));
 const observedAt=clean(input.observedAt||input.observed_at);
 const observedMs=Date.parse(observedAt);
 const evidenceExcerpt=clean(input.evidenceExcerpt||input.evidence_excerpt).replace(/[\u0000-\u001f\u007f]/g," ").slice(0,400);
 const sourceType=clean(input.sourceType||input.source_type);
 const errors=[];
 if(!businessName)errors.push("business_name_required");
 if(!ALLOWED_COUNTRIES.has(countryCode))errors.push("country_not_in_initial_market_set");
 if(!websiteUrl)errors.push("valid_business_website_required");
 if(!sourceUrl)errors.push("valid_source_url_required");
 if(!ALLOWED_SOURCE_TYPES.has(sourceType))errors.push("approved_source_type_required");
 if(!Number.isFinite(observedMs)||observedMs>now+300000||now-observedMs>180*dayMs)errors.push("fresh_observation_date_required");
 if(evidenceExcerpt.length<20)errors.push("source_evidence_excerpt_required");
 if(errors.length)return {status:"rejected",errors};
 const host=websiteUrl.hostname.toLowerCase().replace(/^www\./,"");
 return {status:"candidate",candidate:{businessName,countryCode,websiteUrl:websiteUrl.href,websiteHost:host,sourceUrl:sourceUrl.href,sourceType,observedAt:new Date(observedMs).toISOString(),evidenceExcerpt,industry:clean(input.industry).slice(0,100)||null,city:clean(input.city).slice(0,100)||null,discoveryLanguageHint:clean(input.discoveryLanguageHint).slice(0,12)||null,contactDataCollected:false,marketplaceListingCreated:false}};
}
export function scoreProspectCandidate(candidate={},now=Date.now()) {
 const errors=[];
 const website=httpUrl(candidate.websiteUrl),source=httpUrl(candidate.sourceUrl);
 const observedMs=Date.parse(candidate.observedAt||"");
 if(!clean(candidate.businessName))errors.push("business_name_required");
 if(!ALLOWED_COUNTRIES.has(clean(candidate.countryCode).toUpperCase()))errors.push("country_not_in_initial_market_set");
 if(!website||!source)errors.push("valid_website_and_source_required");
 if(!Number.isFinite(observedMs)||observedMs>now+300000||now-observedMs>180*dayMs)errors.push("fresh_evidence_required");
 if(clean(candidate.evidenceExcerpt).length<20)errors.push("evidence_excerpt_required");
 if(errors.length)return {status:"needs_more_evidence",score:0,reasons:errors};
 let score=0;const reasons=[];
 if(String(candidate.sourceType||"").startsWith("government_")){score+=30;reasons.push("government_source");}
 else if(String(candidate.sourceType||"").includes("directory")){score+=25;reasons.push("directory_source");}
 else score+=15;
 score+=20;reasons.push("business_website_present");
 score+=20;reasons.push("source_excerpt_present");
 if(now-observedMs<=30*dayMs){score+=20;reasons.push("evidence_observed_within_30_days");}
 else{score+=10;reasons.push("evidence_observed_within_180_days");}
 if(clean(candidate.industry)){score+=10;reasons.push("industry_label_present");}
 return {status:score>=70?"qualified_for_human_review":"needs_more_evidence",score:Math.min(100,score),reasons,disclaimer:"Directory presence and this score do not verify advertising intent, email permission, company solvency, or listing quality."};
}
export function prospectDedupeKey(candidate={}) {
 const website=httpUrl(candidate.websiteUrl);
 const host=website?.hostname.toLowerCase().replace(/^www\./,"")||"";
 const country=clean(candidate.countryCode).toUpperCase();
 return host&&ALLOWED_COUNTRIES.has(country)?country+":"+host:null;
}
export function outreachHandoffGate(candidate={},contact={}) {
 const blockers=[];
 if(!candidate||!ALLOWED_COUNTRIES.has(clean(candidate.countryCode).toUpperCase()))blockers.push("valid_target_market_candidate_required");
 if(!clean(contact.email)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(contact.email)))blockers.push("business_contact_email_required");
 if(contact.permissionBasis!=="explicit_opt_in")blockers.push("explicit_opt_in_required_for_prospecting_handoff");
 if(contact.suppressionStatus!=="clear")blockers.push("contact_must_not_be_suppressed");
 if(contact.jurisdictionReview!=="cleared")blockers.push("jurisdiction_review_required");
 if(contact.businessContactConfirmed!==true)blockers.push("business_contact_confirmation_required");
 return {status:blockers.length?"blocked":"ready_for_existing_email_specialists",blockers,maySendAutomatically:false,mayCreateMarketplaceListing:false,note:"A successful handoff only allows the existing specialist workflow to prepare a draft. Individual human approval remains mandatory before sending."};
}
export function selfServiceInvitation(candidate={}) {
 const business=clean(candidate.businessName);
 return {businessName:business||null,invitation:"Invite the business to visit PinkQueenPlus Ads and create its own listing. Never create or publish a listing for the business.",listingCreation:"business_owner_self_service_only",automaticPublication:false};
}

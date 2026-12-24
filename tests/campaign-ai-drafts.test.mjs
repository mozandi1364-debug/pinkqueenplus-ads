import test from "node:test";
import assert from "node:assert/strict";
import {extractModelText,validateCampaignDraft,runCampaignAiDrafts} from "../campaigns/ai-drafts.mjs";
const de={language:"de",name:"Hamburg"},en={language:"en",name:"Global"};
const safe=(language,overrides={})=>JSON.stringify({language,channel:"owned_website",
 hypothesis:language==="de"?"Eine klarere Beschreibung kann die Orientierung auf der eigenen Website verbessern.":"A neutral description may clarify orientation on our own website.",
 experiment:language==="de"?"Den Text der bestehenden Landingpage für interessierte Unternehmen und Publisher vereinfachen.":"Simplify the existing landing-page text for businesses and publishers who may be interested.",
 success_signal:language==="de"?"Erst nach Installation einer First-Party-Analytics-Messung kann die Wirkung bewertet werden.":"Impact can be assessed only after first-party analytics measurement is installed.",
 risk:language==="de"?"Ein längerer Text kann die Klarheit verringern.":"Longer copy may reduce clarity.",...overrides});
test("parses Workers AI choices content and object response",()=>{assert.equal(extractModelText({choices:[{message:{content:"{\"ok\":true}"}}]}),"{\"ok\":true}");assert.equal(extractModelText({response:{ok:true}}),"{\"ok\":true}");assert.equal(extractModelText({choices:[]}),"")});
test("accepts schema-valid German and English owned-website copy experiments",()=>{assert.equal(validateCampaignDraft(safe("de"),de).ok,true);assert.equal(validateCampaignDraft(safe("en"),en).ok,true)});
test("rejects malformed JSON, language mismatch and third-party channels",()=>{assert.equal(validateCampaignDraft("{",de).reason,"invalid_json");assert.equal(validateCampaignDraft(safe("en"),de).reason,"language_mismatch");assert.equal(validateCampaignDraft(safe("de",{channel:"instagram"}),de).reason,"not_owned_channel")});
test("rejects outreach, invented metrics and unsupported claims",()=>{assert.equal(validateCampaignDraft(safe("en",{experiment:"Send cold email to local firms."}),en).reason,"policy_or_channel_risk");assert.equal(validateCampaignDraft(safe("en",{success_signal:"A 20% increase in signups."}),en).reason,"unsupported_numeric_claim");assert.equal(validateCampaignDraft(safe("de",{experiment:"Die Plattform verbindet bereits Publisher aus Hamburg."}),de).reason,"unsupported_specific_claim")});
test("requires analytics caveat and a concrete risk",()=>{assert.equal(validateCampaignDraft(safe("en",{success_signal:"Measure more signups."}),en).reason,"unmeasurable_success_signal");assert.equal(validateCampaignDraft(safe("en",{risk:"Nothing special to consider."}),en).reason,"risk_not_specific")});
test("rejects feature-development proposals and unsupported dated events",()=>{assert.equal(validateCampaignDraft(safe("en",{experiment:"Build a new interactive configurator feature."}),en).reason,"requires_product_development");assert.equal(validateCampaignDraft(safe("en",{experiment:"Run a campaign at the city event hall on 2027-01-10."}),en).reason,"unsupported_numeric_claim")});

test("keeps one AI draft per market per UTC day",async()=>{
 const DB={prepare(sql){return {bind(){return this},async first(){if(sql.includes("SELECT requests,neurons_used"))return {requests:6,neurons_used:8.47};return null},async all(){return {results:[]}},async run(){return {success:true}}}}};
 let calls=0;const AI={async run(){calls++;return {choices:[{message:{content:"{}"}}]}}};
 const result=await runCampaignAiDrafts({DB,AI},6);
 assert.equal(result.status,"daily_budget_reached");assert.equal(calls,0);assert.equal(result.usedRequests,6);
});

test("rejects unsupported trust and performance claims",()=>{
 assert.equal(validateCampaignDraft(safe("en",{experiment:"Discover listings from trusted publishers."}),en).reason,"unsupported_performance_or_trust_claim");
 assert.equal(validateCampaignDraft(safe("en",{hypothesis:"Increase in advertiser engagement."}),en).reason,"unsupported_performance_or_trust_claim");
});
test("accepts cautious Llama 3.1 output without claiming measured results",()=>{
 const value={language:"en",channel:"owned_website",hypothesis:"A neutral headline may help clarify the roles involved in our new marketplace.",experiment:"A headline that clearly states the purpose of our new marketplace.",success_signal:"No impact can be assessed until first-party analytics is installed.",risk:"Using a neutral headline may make our marketplace less persuasive or unclear about the roles involved."};
 assert.equal(validateCampaignDraft(JSON.stringify(value),en).ok,true);
});

test("rejects invented partner availability and perfect-match promises",()=>{
 assert.equal(validateCampaignDraft(safe("en",{experiment:"Discover the perfect partner for your campaign now."}),en).reason,"unsupported_specific_claim");
 assert.equal(validateCampaignDraft(safe("de",{experiment:"Entdecken Sie jetzt den perfekten Partner für Ihre Werbekampagne."}),de).reason,"unsupported_specific_claim");
});

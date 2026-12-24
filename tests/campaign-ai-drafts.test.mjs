import test from "node:test";
import assert from "node:assert/strict";
import {extractModelText,validateCampaignDraft,runCampaignAiDrafts} from "../campaigns/ai-drafts.mjs";
const de={language:"de",name:"Hamburg"},en={language:"en",name:"Global"};
const safe=(language,overrides={})=>JSON.stringify({language,channel:"owned_website",
 hypothesis:language==="de"?"Eine klarere Beschreibung kann die Orientierung auf der eigenen Website verbessern.":"A clearer description may improve orientation on our own website.",
 experiment:language==="de"?"Den Text der bestehenden Landingpage für interessierte Unternehmen und Publisher vereinfachen.":"Simplify the existing landing-page text for businesses and publishers who may be interested.",
 success_signal:language==="de"?"Erst nach Installation einer First-Party-Analytics-Messung kann die Wirkung bewertet werden.":"Impact can be assessed only after first-party analytics measurement is installed.",
 risk:language==="de"?"Ein längerer Text kann die Klarheit verringern.":"Longer copy may reduce clarity.",...overrides});
test("parses Workers AI choices content and object response",()=>{assert.equal(extractModelText({choices:[{message:{content:"{\"ok\":true}"}}]}),"{\"ok\":true}");assert.equal(extractModelText({response:{ok:true}}),"{\"ok\":true}");assert.equal(extractModelText({choices:[]}),"")});
test("accepts schema-valid German and English owned-website copy experiments",()=>{assert.equal(validateCampaignDraft(safe("de"),de).ok,true);assert.equal(validateCampaignDraft(safe("en"),en).ok,true)});
test("rejects malformed JSON, language mismatch and third-party channels",()=>{assert.equal(validateCampaignDraft("{",de).reason,"invalid_json");assert.equal(validateCampaignDraft(safe("en"),de).reason,"language_mismatch");assert.equal(validateCampaignDraft(safe("de",{channel:"instagram"}),de).reason,"not_owned_channel")});
test("rejects outreach, invented metrics and unsupported claims",()=>{assert.equal(validateCampaignDraft(safe("en",{experiment:"Send cold email to local firms."}),en).reason,"policy_or_channel_risk");assert.equal(validateCampaignDraft(safe("en",{success_signal:"A 20% increase in signups."}),en).reason,"unsupported_numeric_claim");assert.equal(validateCampaignDraft(safe("de",{experiment:"Die Plattform verbindet bereits Publisher aus Hamburg."}),de).reason,"unsupported_specific_claim")});
test("requires analytics caveat and a concrete risk",()=>{assert.equal(validateCampaignDraft(safe("en",{success_signal:"Measure more signups."}),en).reason,"unmeasurable_success_signal");assert.equal(validateCampaignDraft(safe("en",{risk:"Nothing special to consider."}),en).reason,"risk_not_specific")});
test("rejects feature-development proposals and unsupported dated events",()=>{assert.equal(validateCampaignDraft(safe("en",{experiment:"Build a new interactive configurator feature."}),en).reason,"requires_product_development");assert.equal(validateCampaignDraft(safe("en",{experiment:"Run a campaign at the city event hall on 2027-01-10."}),en).reason,"unsupported_numeric_claim")});

test("allows a new model pass after six rejected attempts by a previous model",async()=>{
 const writes=[];
 const DB={prepare(sql){return {bind(...args){this.args=args;return this},async first(){if(sql.includes("SELECT requests,neurons_used"))return {requests:6,neurons_used:8.47};return null},async all(){return {results:[]}},async run(){writes.push({sql,args:this.args});return {success:true}}}}};
 let calls=0;
 const AI={async run(model,options){calls++;const prompt=options.messages[1].content,language=prompt.includes("required language: de")?"de":"en";
 const value=language==="de"?{language,channel:"owned_website",hypothesis:"Eine klarere Beschreibung kann die Orientierung auf der eigenen Website verbessern.",experiment:"Den Text der bestehenden Landingpage für interessierte Unternehmen und Publisher vereinfachen.",success_signal:"Erst nach Installation einer First-Party-Analytics-Messung kann die Wirkung bewertet werden.",risk:"Ein längerer Text kann die Klarheit verringern."}:{language,channel:"owned_website",hypothesis:"A clearer description may improve orientation on our own website.",experiment:"Simplify the existing landing-page text for businesses and publishers who may be interested.",success_signal:"Impact can be assessed only after first-party analytics measurement is installed.",risk:"Longer copy may reduce clarity."};
 return {choices:[{message:{content:JSON.stringify(value)}}],usage:{neurons:30}};
 }};
 const result=await runCampaignAiDrafts({DB,AI},6);
 assert.equal(calls,6);assert.equal(result.requests,6);assert.equal(result.usedRequests,12);assert.ok(result.results.every(x=>x.status==="draft"));assert.equal(writes.filter(x=>x.sql.includes("INSERT INTO pp_campaign_operator_ai_drafts")).length,6);
});
test("rejects ambiguous publisher-only CTA copy for a mixed audience",()=>{assert.equal(validateCampaignDraft(safe("en",{experiment:"Change the main button to Create Your Free Listing."}),en).reason,"role_specific_cta_requires_review")});
test("accepts a realistic German risk phrased as a possible lack of clarity",()=>{const draft=JSON.parse(safe("de"));draft.risk="Möglicherweise führt die Änderung nicht zu mehr Klarheit für die Zielgruppe.";assert.equal(validateCampaignDraft(JSON.stringify(draft),de).ok,true)});

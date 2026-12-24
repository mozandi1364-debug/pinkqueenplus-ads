import test from "node:test";
import assert from "node:assert/strict";
import {extractModelText,validateCampaignDraft,runCampaignAiDrafts} from "../campaigns/ai-drafts.mjs";
const de={language:"de",name:"Hamburg"},en={language:"en",name:"Global"};
const safe=(language,overrides={})=>JSON.stringify({language,channel:"owned_website",
 hypothesis:language==="de"?"Eine klare Rollenbeschreibung kann das Angebot verständlicher machen.":"A neutral description may clarify orientation on our own website.",
 experiment:language==="de"?"Die neue Überschrift „Werbung und Medienangebote auf einem Marktplatz“ ersetzt die bisherige Überschrift.":"Simplify the existing landing-page text for businesses and publishers who may be interested.",
 success_signal:language==="de"?"Seitenaufrufe und Verweisquellen nach der Änderung vergleichen; daraus keine Geschäftsergebnisse ableiten.":"Compare page views and referrers after the change; do not infer business outcomes.",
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
 const sanitized=validateCampaignDraft(safe("en",{hypothesis:"Increase in advertiser engagement."}),en);
 assert.equal(sanitized.ok,true);
 assert.equal(sanitized.value.hypothesis,"A neutral headline may clarify the roles of advertisers and publishers.");
});
test("accepts cautious Llama 3.1 output without claiming measured results",()=>{
 const value={language:"en",channel:"owned_website",hypothesis:"A neutral headline may help clarify the roles involved in our new marketplace.",experiment:"A headline that clearly states the purpose of our new marketplace.",success_signal:"Compare page views and referrers after the change; do not infer business outcomes.",risk:"Using a neutral headline may make our marketplace less persuasive or unclear about the roles involved."};
 assert.equal(validateCampaignDraft(JSON.stringify(value),en).ok,true);
});

test("rejects invented partner availability and perfect-match promises",()=>{
 assert.equal(validateCampaignDraft(safe("en",{experiment:"Discover the perfect partner for your campaign now."}),en).reason,"unsupported_specific_claim");
 assert.equal(validateCampaignDraft(safe("de",{experiment:"Entdecken Sie jetzt den perfekten Partner für Ihre Werbekampagne."}),de).reason,"unsupported_specific_claim");
});

test("extracts plain strings, nested content parts and parsed JSON objects from Workers AI",()=>{
 assert.equal(extractModelText("plain model text"),"plain model text");
 assert.equal(extractModelText({response:[{type:"text",text:"nested response"}]}),"nested response");
 assert.equal(extractModelText({output:[{content:[{type:"output_text",text:"nested output"}]}]}),"nested output");
 assert.equal(extractModelText({language:"de",hypothesis:"Eine klare Beschreibung."}),"{\"language\":\"de\",\"hypothesis\":\"Eine klare Beschreibung.\"}");
});
test("drops extra model properties and accepts the current analytics measurement boundary",()=>{
 const value={language:"de",channel:"owned_website",hypothesis:"Eine klare Rollenbeschreibung kann das Angebot verständlicher machen.",experiment:"Die Überschrift durch „Werbung und Medienangebote auf einem Marktplatz“ ersetzen.",success_signal:"Seitenaufrufe und Verweisquellen nach der Änderung vergleichen; daraus keine Anmeldungen oder Verkäufe ableiten.",risk:"Die Formulierung kann weniger überzeugend sein oder die Rollen unklar lassen.",description:"Hamburgs Unternehmen erhöhen ihre Reichweite."};
 const result=validateCampaignDraft(JSON.stringify(value),de);
 assert.equal(result.ok,true);
 assert.deepEqual(Object.keys(result.value).sort(),["channel","experiment","hypothesis","language","risk","success_signal"].sort());
});
test("skips a previously attempted market and processes the remaining five in one tick",async()=>{
 const writes=[];
 const DB={prepare(sql){const state={sql,args:[]};return {bind(...args){state.args=args;return this},async first(){if(state.sql.includes("SELECT requests,neurons_used"))return {requests:0,neurons_used:0};if(state.sql.includes("SELECT draft_id"))return state.args[0]==="hamburg-de"?{draft_id:"already"}:null;return null},async all(){return {results:[]}},async run(){writes.push({sql:state.sql,args:state.args});return {success:true}}}}};
 const AI={async run(model,options){const user=options?.messages?.find(x=>x.role==="user")?.content||"";const language=user.includes("required language code: en")?"en":"de";return {response:language==="en"?{language:"en",channel:"owned_website",hypothesis:"A clear marketplace description may help prospective users understand the platform",experiment:"New marketplace for advertisers and publishers to connect",success_signal:"Compare page views and referrers after the wording change; do not infer business outcomes",risk:"The wording may be less persuasive or may fail to clarify the roles"}:{language:["Fakten und Beschreibungen auf Deutsch"],channel:["Eigene Website"],hypothesis:["Eine konkrete Überschrift könnte die Rollen von Werbetreibenden und Publishern klarer erklären"],experiment:["Die neue Überschrift „Werbung und Medienangebote auf einem Marktplatz“ ersetzt die bisherige Überschrift"],success_signal:["Vergleich von Seitenaufrufen und Verweisquellen vor und nach der Textänderung"],risk:["Die neue Formulierung könnte weniger überzeugend sein oder die Rollen unklar lassen"]}}}};
 const result=await runCampaignAiDrafts({DB,AI},6);
 assert.equal(result.requests,5);
 assert.equal(result.results.length,5);
 assert.equal(result.results[0].geo,"north-germany");
 assert.ok(result.results.every(x=>x.status==="draft"));
 const draftWrites=writes.filter(x=>x.sql.includes("INSERT INTO pp_campaign_operator_ai_drafts"));
 assert.equal(draftWrites.length,5);
 const stored=JSON.parse(draftWrites[0].args[5]);
 assert.equal(stored.language,"de");
 assert.equal(stored.channel,"owned_website");
 assert.equal(typeof stored.hypothesis,"string");
 assert.match(stored.success_signal,/keine Anmeldungen oder Verkäufe.*ableiten/);
});

test("normalizes the 70B JSON model's one-item arrays and German channel labels",()=>{
 const value={language:["Fakten und Beschreibungen auf Deutsch"],channel:["Eigene Website"],hypothesis:["Eine konkrete Überschrift könnte die Rollen von Werbetreibenden und Publishern klarer erklären"],experiment:["Die neue Überschrift „Werbung und Medienangebote auf einem Marktplatz“ ersetzt die bisherige Überschrift"],success_signal:["Vergleich von Seitenaufrufen und Verweisquellen vor und nach der Textänderung"],risk:["Die neue Formulierung könnte weniger überzeugend sein oder die Rollen unklar lassen"]};
 const result=validateCampaignDraft(JSON.stringify(value),de);
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.value.language,"de");
 assert.equal(result.value.channel,"owned_website");
 assert.match(result.value.success_signal,/keine Anmeldungen oder Verkäufe.*ableiten/);
});
test("normalizes descriptive German metadata from the 70B JSON model",()=>{
 const value={language:"Fakten und Beschreibungen auf Deutsch",channel:"Eigene Website",hypothesis:"Eine konkrete Überschrift könnte die Rollen von Werbetreibenden und Publishern klarer erklären",experiment:"Die neue Überschrift „Werbung und Medienangebote auf einem Marktplatz“ ersetzt die bisherige Überschrift",success_signal:"Vergleich von Seitenaufrufen und Verweisquellen vor und nach der Textänderung",risk:"Die neue Formulierung könnte weniger überzeugend sein oder die Rollen unklar lassen"};
 const result=validateCampaignDraft(JSON.stringify(value),de);
 assert.equal(result.ok,true,JSON.stringify(result));
});
test("rejects multi-item arrays instead of guessing at model fields",()=>{
 const value={language:["de","en"],channel:["owned_website"],hypothesis:["Eine klare Überschrift könnte Rollen erklären"],experiment:["Die neue Überschrift „Werbung und Medienangebote auf einem Marktplatz“ ersetzt die bisherige Überschrift"],success_signal:["Seitenaufrufe und Verweisquellen vergleichen"],risk:["Die Formulierung könnte weniger überzeugend sein"]};
 assert.equal(validateCampaignDraft(JSON.stringify(value),de).reason,"schema_mismatch");
});

test("validates representative 70B private drafts across all six geographic markets",()=>{
 const deDrafts=[
  {language:"Fakten und Beschreibungen auf Deutsch",channel:"Eigene Website",hypothesis:"Eine konkrete Überschrift könnte die Rollen von Werbetreibenden und Publishern klarer erklären",experiment:"Die neue Überschrift „Werbung und Medienangebote auf einem Marktplatz“ ersetzt die bisherige Überschrift",success_signal:"Vergleich von Seitenaufrufen und Verweisquellen vor und nach der Textänderung",risk:"Die neue Formulierung könnte weniger überzeugend sein oder die Rollen unklar lassen"},
  {language:["de"],channel:"owned_website",hypothesis:"Eine neue Überschrift kann die Funktionsweise des Marktplatzes besser erklären",experiment:"Werbung und Medienangebote auf einem Marktplatz",success_signal:"Vergleichen Sie die Seitenaufrufe und Verweise nach der Änderung der Überschrift",risk:"Die Formulierung könnte weniger überzeugend sein oder die Rollen nicht klar erklären"},
  {language:["de"],channel:"owned_website",hypothesis:"Eine neue Überschrift kann die Funktionsweise des Marktplatzes besser erklären",experiment:"Werbung und Medienangebote auf einem Marktplatz",success_signal:"Vergleichen Sie die Seitenaufrufe und Verweisquellen nach der Änderung der Überschrift",risk:"Die Formulierung könnte weniger überzeugend sein oder die Rollen nicht klar erklären"},
  {language:["de"],channel:"owned_website",hypothesis:"Eine neue Überschrift kann die Rollen von Werbetreibenden und Publishern klarer erklären",experiment:"Werbung und Medienangebote auf einem Marktplatz",success_signal:"Seitenaufrufe und Verweisquellen nach der Änderung vergleichen",risk:"Die Formulierung könnte weniger überzeugend sein oder die Rollen unklar lassen"}
 ];
 for(const value of deDrafts)assert.equal(validateCampaignDraft(JSON.stringify(value),de).ok,true,JSON.stringify(validateCampaignDraft(JSON.stringify(value),de)));
 const enDraft={language:"en",channel:"owned_website",hypothesis:"A clear marketplace description may help prospective users understand the platform",experiment:"New marketplace for advertisers and publishers to connect",success_signal:"Compare page views and referrers after the wording change; do not infer business outcomes",risk:"The wording may be less persuasive or may fail to clarify the roles"};
 assert.equal(validateCampaignDraft(JSON.stringify(enDraft),en).ok,true,JSON.stringify(validateCampaignDraft(JSON.stringify(enDraft),en)));
});

test("replaces a model-generated German improvement claim with a neutral hypothesis",()=>{
 const value={language:["de"],channel:"owned_website",hypothesis:"Eine neue Wortwahl kann die Beschreibung des Marktplatzes verbessern",experiment:"Werbung und Medienangebote auf einem Marktplatz",success_signal:"Vergleichen Sie die Seitenaufrufe und Verweisquellen nach der Wortwahländerung",risk:"Die Wortwahl könnte weniger überzeugend sein oder die Rollen nicht klar erklären"};
 const result=validateCampaignDraft(JSON.stringify(value),de);
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.value.hypothesis,"Eine neue Überschrift kann die Rollen von Werbetreibenden und Publishern klarer erklären.");
});

test("processes all six markets in one scheduled tick without exceeding the daily cap",async()=>{
 const writes=[];
 const DB={prepare(sql){const state={sql,args:[]};return {bind(...args){state.args=args;return this},async first(){if(state.sql.includes("SELECT requests,neurons_used"))return {requests:0,neurons_used:0};if(state.sql.includes("SELECT draft_id"))return null;return null},async all(){return {results:[]}},async run(){writes.push({sql:state.sql,args:state.args});return {success:true}}}}};
 const AI={async run(model,options){const user=options?.messages?.find(x=>x.role==="user")?.content||"";return {response:safe(user.includes("required language code: en")?"en":"de"),usage:{neurons:30}}}};
 const result=await runCampaignAiDrafts({DB,AI},6);
 assert.equal(result.requests,6);
 assert.equal(result.results.length,6);
 assert.deepEqual(result.results.map(x=>x.geo),["hamburg-de","north-germany","germany","dach","europe","global"]);
 assert.ok(result.results.every(x=>x.status==="draft"));
 assert.equal(writes.filter(x=>x.sql.includes("INSERT INTO pp_campaign_operator_ai_drafts")).length,6);
});

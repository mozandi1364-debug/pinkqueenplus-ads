// Free Workers AI ideation. Drafts remain private and are never published or sent.
import { campaignMarkets } from "./operator.mjs";
const MODEL="@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_DAILY_REQUESTS=12,MAX_DAILY_NEURONS=9000,QUARANTINE_REJECTIONS=6;
const hash=s=>Array.from(new Uint8Array(new TextEncoder().encode(s))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);

export function extractModelText(result){
 const candidates=[result?.choices?.[0]?.message?.content,result?.response,result?.result?.response,result?.result?.choices?.[0]?.message?.content];
 for(const item of candidates){
  if(typeof item==="string"&&item.trim())return item.trim().slice(0,4000);
  if(item&&typeof item==="object"&&!Array.isArray(item))return JSON.stringify(item).slice(0,4000);
 }
 return "";
}
function languageLooksRight(text,language){
 const words=String(text).toLowerCase().match(/[a-zäöüß]+/g)||[],set=new Set(words);
 const de=["und","der","die","das","den","dem","des","für","mit","auf","eine","einen","einer","ist","sind","werden","sie","ihre","eigene","website","anzeigen","einträge","nach","ohne","kann","könnte","mehr","nicht","aus","im","zu","eine","klarheit","text","seite","bestehenden","beschreibung","ersten","messung"];
 const en=["the","and","for","with","your","from","this","that","are","is","can","website","listing","publishers","advertisers","after","once","measure","first","party","risk","could","may","without"];
 return (language==="de"?de:en).filter(w=>set.has(w)).length>=3;
}
export function validateCampaignDraft(raw,market){
 let value;try{value=JSON.parse(String(raw||""))}catch{return {ok:false,reason:"invalid_json"}}
 const keys=["hypothesis","experiment","success_signal","risk"];
 if(!value||keys.some(k=>typeof value[k]!=="string"||!value[k].trim()||value[k].length>500))return {ok:false,reason:"schema_mismatch"};
 if(value.language!==market.language)return {ok:false,reason:"language_mismatch"};
 if(value.channel!=="owned_website")return {ok:false,reason:"not_owned_channel"};
 const combined=keys.map(k=>value[k]).join(" "),success=value.success_signal,risk=value.risk;
 if(!languageLooksRight(combined,market.language))return {ok:false,reason:"text_language_mismatch"};
 if(/cold email|unsolicited|scrap(?:e|ing)|guarantee|guaranteed|buy followers|paid ads|fake review|fake engagement|invent(?:ed)? metrics|promise(?:d)? revenue|instagram|facebook|linkedin|tiktok|youtube|telegram|x\.com|twitter|city account|third.party|third-party/i.test(combined))return {ok:false,reason:"policy_or_channel_risk"};
 if(/\b\d+(?:[.,]\d+)?\s*%|\b\d+\b/.test(combined))return {ok:false,reason:"unsupported_numeric_claim"};
 if(/\b(?:venue|event hall|stadium|city office|rathaus|veranstaltungsort|messehalle)\b|\b(?:bringt|verbindet)\b.{0,80}\b(?:aus|in)\s+hamburg\b/i.test(combined))return {ok:false,reason:"unsupported_specific_claim"};
 if(/interaktiv|konfigurator|configurator|new feature|neue funktion|add a feature|funktion hinzufügen/i.test(value.experiment))return {ok:false,reason:"requires_product_development"};
 if(/create your free listing|create a free listing|kostenlosen eintrag erstellen|kostenloses inserat erstellen/i.test(value.experiment))return {ok:false,reason:"role_specific_cta_requires_review"};
 if(!/analytics|mess|tracking|instrument|erfassung|messsystem|measurement/i.test(success))return {ok:false,reason:"unmeasurable_success_signal"};
 if(!/kann|könnte|möglicherweis|führt|nicht|risk|may|could|reduz|verringer|missverständ|unklar|confus|lower|less/i.test(risk))return {ok:false,reason:"risk_not_specific"};
 return {ok:true,value};
}
export async function runCampaignAiDrafts(env,limit=6){
 if(!env.AI||typeof env.AI.run!=="function")return {status:"ai_binding_missing",requests:0};
 const day=new Date().toISOString().slice(0,10),out=[];
 const daily=await env.DB.prepare("SELECT requests,neurons_used FROM pp_campaign_operator_ai_daily WHERE usage_day=?").bind(day).first();
 let requests=Number(daily?.requests||0),neurons=Number(daily?.neurons_used||0);
 if(requests>=MAX_DAILY_REQUESTS||neurons>=MAX_DAILY_NEURONS)return {status:"daily_budget_reached",requests:0,usedRequests:requests,reportedNeurons:neurons};
 const recent=await env.DB.prepare("SELECT status FROM pp_campaign_operator_ai_drafts WHERE model=? ORDER BY created_at DESC LIMIT 6").bind(MODEL).all();
 const recentStatuses=(recent?.results||[]).map(x=>x.status);
 if(recentStatuses.length===QUARANTINE_REJECTIONS&&recentStatuses.every(x=>x==="rejected"))return {status:"model_quarantined",model:MODEL,reason:"six_consecutive_quality_rejections",requests:0};
 for(const market of campaignMarkets().slice(0,Math.min(MAX_DAILY_REQUESTS,Math.max(1,limit)))){
  if(requests>=MAX_DAILY_REQUESTS||neurons>=MAX_DAILY_NEURONS)break;
  const prior=await env.DB.prepare("SELECT draft_id FROM pp_campaign_operator_ai_drafts WHERE geo_key=? AND usage_day=? AND model=?").bind(market.key,day,MODEL).first();
  if(prior)continue;
  requests++;
  let status="failed",draftText=null,used=0;
  try{
   const jsonSchema={type:"object",additionalProperties:false,properties:{
    language:{type:"string",enum:[market.language]},channel:{type:"string",enum:["owned_website"]},
    hypothesis:{type:"string",minLength:1,maxLength:500},experiment:{type:"string",minLength:1,maxLength:500},
    success_signal:{type:"string",minLength:1,maxLength:500},risk:{type:"string",minLength:1,maxLength:500}
   },required:["language","channel","hypothesis","experiment","success_signal","risk"]};
   const result=await env.AI.run(MODEL,{messages:[
    {role:"system",content:"Return only a JSON object matching the supplied schema. All natural-language text must be in the requested language. Suggest one copy-only experiment on an existing PinkQueenPlus Ads landing page; do not propose new features or code. Do not claim that advertisers, publishers, customers, listings or activity already exist in the target market. Address prospective audiences conditionally. Do not invent traffic, signups, conversions, percentages, numeric targets, companies, audience facts or results. The website has no verified analytics instrumentation yet; success_signal must explicitly say first-party measurement/analytics must be installed before impact can be assessed. risk must name one realistic downside of the wording experiment. Use only our owned website; never suggest third-party platforms, email, DMs, scraping, paid ads, fabricated facts, dated events, venues, testimonials or guarantees. Do not publish, contact anyone or create contacts. This is a private draft, not evidence."},
    {role:"user",content:"Market: "+market.name+"; required language: "+market.language+". Verified product facts only: a new two-sided advertising marketplace; advertisers browse approved publisher media listings and can start direct conversations; publishers submit media listings for moderator review; advertisers do not create publisher media listings; basic listings are free; performance statistics and success stories are not independently verified; no outcomes are guaranteed. No claim that approved listings currently exist in this market. Suggest one concise text improvement for the existing geographic landing page, aimed at prospective advertisers and publishers. Prefer neutral account-onboarding wording that applies to both roles; never tell advertisers to create publisher media listings. Keep all fields short."}
   ],max_tokens:400,temperature:0.1,response_format:{type:"json_schema",json_schema:jsonSchema}});
   draftText=extractModelText(result);
   used=Number(result?.usage?.neurons??result?.usage?.total_neurons??result?.result?.usage?.neurons??0);
   const validation=validateCampaignDraft(draftText,market);
   status=validation.ok?"draft":"rejected";
  }catch(error){draftText=String(error?.message||error).slice(0,500)}
  await env.DB.prepare("INSERT INTO pp_campaign_operator_ai_drafts(draft_id,geo_key,usage_day,provider,model,status,draft_text,neurons_used) VALUES(?,?,?,'cloudflare-workers-ai',?,?,?,?)").bind("aid-"+hash(market.key+day+MODEL),market.key,day,MODEL,status,draftText,Number.isFinite(used)?used:0).run();
  neurons+=Number.isFinite(used)?used:0;
  await env.DB.prepare("INSERT INTO pp_campaign_operator_ai_daily(usage_day,requests,neurons_used) VALUES(?,?,?) ON CONFLICT(usage_day) DO UPDATE SET requests=excluded.requests,neurons_used=excluded.neurons_used,updated_at=CURRENT_TIMESTAMP").bind(day,requests,neurons).run();
  out.push({geo:market.key,status,reportedNeurons:used});
 }
 return {status:"completed",requests:out.length,usedRequests:requests,reportedNeurons:neurons,results:out,publication:"disabled_human_review_required"};
}

// Free Workers AI ideation. Drafts remain private and are never published or sent.
import { campaignMarkets } from "./operator.mjs";
const MODEL="@cf/ibm-granite/granite-4.0-h-micro";
const MAX_DAILY_REQUESTS=6,MAX_DAILY_NEURONS=9000,QUARANTINE_REJECTIONS=6;
const hash=s=>Array.from(new Uint8Array(new TextEncoder().encode(s))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);

export function extractModelText(result){
 const candidates=[result?.choices?.[0]?.message?.content,result?.response,result?.result?.response,result?.result?.choices?.[0]?.message?.content];
 for(const item of candidates)if(typeof item==="string"&&item.trim())return item.trim().slice(0,4000);
 return "";
}
function languageLooksRight(text,language){
 const words=String(text).toLowerCase().match(/[a-zäöüß]+/g)||[];
 const set=new Set(words);
 const de=["und","der","die","das","für","mit","auf","eine","einen","ist","werden","sie","ihre","eigene","website","anzeigen","einträge"];
 const en=["the","and","for","with","your","from","this","that","are","is","can","website","listing","publishers","advertisers"];
 const hits=(language==="de"?de:en).filter(w=>set.has(w)).length;
 return hits>=3;
}
export function validateCampaignDraft(raw,market){
 let value;try{value=JSON.parse(String(raw||""))}catch{return {ok:false,reason:"invalid_json"}}
 const keys=["hypothesis","experiment","success_signal","risk"];
 if(!value||keys.some(k=>typeof value[k]!=="string"||!value[k].trim()||value[k].length>500))return {ok:false,reason:"schema_mismatch"};
 if(value.language!==market.language)return {ok:false,reason:"language_mismatch"};
 if(value.channel!=="owned_website")return {ok:false,reason:"not_owned_channel"};
 const combined=keys.map(k=>value[k]).join(" ");
 if(!languageLooksRight(combined,market.language))return {ok:false,reason:"text_language_mismatch"};
 if(/cold email|unsolicited|scrap(?:e|ing)|guarantee|guaranteed|buy followers|paid ads|fake review|fake engagement|invent(?:ed)? metrics|promise(?:d)? revenue|instagram|facebook|linkedin|tiktok|youtube|telegram|x\.com|twitter|city account|third.party|third-party/i.test(combined))return {ok:false,reason:"policy_or_channel_risk"};
 if(/\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b|\b(?:venue|event hall|stadium|city office|rathaus|veranstaltungsort|messehalle)\b/i.test(combined))return {ok:false,reason:"unsupported_specific_claim"};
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
  const prior=await env.DB.prepare("SELECT draft_id FROM pp_campaign_operator_ai_drafts WHERE geo_key=? AND usage_day=?").bind(market.key,day).first();
  if(prior)continue;
  requests++;
  let status="failed",draftText=null,used=0;
  try{
   const result=await env.AI.run(MODEL,{messages:[
    {role:"system",content:"Return strict JSON only: language, channel, hypothesis, experiment, success_signal, risk. channel must be exactly owned_website. All text must be in the requested language. Propose one free, measurable experiment using only the marketplace's own website/landing page; never recommend third-party social accounts, email, DMs, scraping, paid ads, fabricated facts, dated events, venues, testimonials, traffic, customers, metrics, or guaranteed outcomes. Do not publish, contact anyone, or create contacts. This is a private draft, not evidence."},
    {role:"user",content:"Market: "+market.name+"; required language: "+market.language+". Verified facts only: a new two-sided advertising marketplace; basic listings are free; performance statistics and success stories are not independently verified; no outcomes are guaranteed. Suggest one small experiment on our own website only, and a measurable signal available from our own first-party site analytics. Be concise."}
   ],max_tokens:300,temperature:0.1,response_format:{type:"json_object"}});
   draftText=extractModelText(result);
   used=Number(result?.usage?.neurons??result?.usage?.total_neurons??result?.result?.usage?.neurons??0);
   const validation=validateCampaignDraft(draftText,market);
   status=validation.ok?"draft":"rejected";
  }catch(error){draftText=String(error?.message||error).slice(0,500)}
  await env.DB.prepare("INSERT INTO pp_campaign_operator_ai_drafts(draft_id,geo_key,usage_day,provider,model,status,draft_text,neurons_used) VALUES(?,?,?,'cloudflare-workers-ai',?,?,?,?)").bind("aid-"+hash(market.key+day),market.key,day,MODEL,status,draftText,Number.isFinite(used)?used:0).run();
  neurons+=Number.isFinite(used)?used:0;
  await env.DB.prepare("INSERT INTO pp_campaign_operator_ai_daily(usage_day,requests,neurons_used) VALUES(?,?,?) ON CONFLICT(usage_day) DO UPDATE SET requests=excluded.requests,neurons_used=excluded.neurons_used,updated_at=CURRENT_TIMESTAMP").bind(day,requests,neurons).run();
  out.push({geo:market.key,status,reportedNeurons:used});
 }
 return {status:"completed",requests:out.length,usedRequests:requests,reportedNeurons:neurons,results:out,publication:"disabled_human_review_required"};
}

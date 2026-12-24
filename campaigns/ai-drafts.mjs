// Free Workers AI campaign ideation: one bounded, private task per geographic market/day.
import { campaignMarkets } from "./operator.mjs";
const MODEL="@cf/ibm-granite/granite-4.0-h-micro";
const MAX_DAILY_REQUESTS=6,MAX_DAILY_NEURONS=9000;
const hash=s=>Array.from(new Uint8Array(new TextEncoder().encode(s))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);
export function validateCampaignDraft(raw,market){
 let value;try{value=JSON.parse(String(raw||""))}catch{return {ok:false,reason:"invalid_json"}}
 const keys=["hypothesis","experiment","success_signal","risk"];
 if(!value||keys.some(k=>typeof value[k]!=="string"||!value[k].trim()||value[k].length>500))return {ok:false,reason:"schema_mismatch"};
 if(value.language!==market.language)return {ok:false,reason:"language_mismatch"};
 const combined=keys.map(k=>value[k]).join(" ");
 if(/cold email|unsolicited|scrap(?:e|ing)|guarantee|guaranteed|buy followers|paid ads|fake review|fake engagement|invent(?:ed)? metrics|promise(?:d)? revenue/i.test(combined))return {ok:false,reason:"policy_or_claim_risk"};
 return {ok:true,value};
}
export async function runCampaignAiDrafts(env,limit=6){
 if(!env.AI||typeof env.AI.run!=="function")return {status:"ai_binding_missing",requests:0};
 const day=new Date().toISOString().slice(0,10),out=[];
 const daily=await env.DB.prepare("SELECT requests,neurons_used FROM pp_campaign_operator_ai_daily WHERE usage_day=?").bind(day).first();
 let requests=Number(daily?.requests||0),neurons=Number(daily?.neurons_used||0);
 if(requests>=MAX_DAILY_REQUESTS||neurons>=MAX_DAILY_NEURONS)return {status:"daily_budget_reached",requests:0,usedRequests:requests,reportedNeurons:neurons};
 for(const market of campaignMarkets().slice(0,Math.min(MAX_DAILY_REQUESTS,Math.max(1,limit)))){
  if(requests>=MAX_DAILY_REQUESTS||neurons>=MAX_DAILY_NEURONS)break;
  const prior=await env.DB.prepare("SELECT draft_id FROM pp_campaign_operator_ai_drafts WHERE geo_key=? AND usage_day=?").bind(market.key,day).first();
  if(prior)continue;
  requests++;
  let status="failed",draftText=null,used=0;
  try{
   const result=await env.AI.run(MODEL,{messages:[
    {role:"system",content:"You are a specialist campaign operator for PinkQueenPlus Ads. Return strict JSON only with fields language, hypothesis, experiment, success_signal, risk. language must equal the requested language code. Suggest one concrete, free, organic experiment for the supplied geography. Never invent companies, market facts, customers, traffic, impressions, audience metrics, testimonials or results. Never suggest cold email, unsolicited DMs, scraping, paid ads, fake engagement or guaranteed outcomes. Do not write to anyone, publish anything, or create contacts. The output is a private internal draft for human review, not evidence."},
    {role:"user",content:"Geographic market: "+market.name+"; language: "+market.language+". Verified product facts only: a new two-sided advertising marketplace; basic listings are free; performance statistics and success stories are not independently verified; no outcomes are guaranteed. Return one actionable experiment and one measurable success signal. Keep all four text fields concise."}
   ],max_tokens:300,temperature:0.1});
   draftText=String(result?.response??result?.result?.response??"").slice(0,4000);
   used=Number(result?.usage?.neurons??result?.usage?.total_neurons??0);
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

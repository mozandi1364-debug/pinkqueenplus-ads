// Free Workers AI ideation. Drafts remain private and are never published or sent.
import { campaignMarkets } from "./operator.mjs";
const MODEL="@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_DAILY_REQUESTS=6,MAX_DAILY_NEURONS=9000,QUARANTINE_REJECTIONS=6;
const hash=s=>Array.from(new Uint8Array(new TextEncoder().encode(s))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);

function modelText(value,depth=0){
 if(depth>7||value==null)return "";
 if(typeof value==="string")return value.trim();
 if(Array.isArray(value))return value.map(item=>modelText(item,depth+1)).filter(Boolean).join("\n");
 if(typeof value==="object"){
  if(typeof value.language==="string"&&typeof value.hypothesis==="string")return JSON.stringify(value);
  for(const key of ["response","output_text","text","content","generated_text","completion","message","choices","output","result"]){
   if(value[key]!==undefined){const found=modelText(value[key],depth+1);if(found)return found}
  }
  const meaningful=Object.keys(value).filter(key=>!["usage","model","id","created_at","timings","meta","prompt_tokens","completion_tokens","choices"].includes(key));
  if(meaningful.length)return JSON.stringify(value);
 }
 return "";
}
export function extractModelText(result){return modelText(result).slice(0,4000)}
function languageLooksRight(text,language){
 const words=String(text).toLowerCase().match(/[a-zäöüß]+/g)||[],set=new Set(words);
 const de=["und","der","die","das","den","dem","des","für","mit","auf","eine","einen","einer","ist","sind","werden","sie","ihre","eigene","website","anzeigen","einträge","nach","ohne","kann","könnte","nicht","aus","im","zu","klarheit","text","seite","bestehenden","beschreibung","ersten","messung","keine","wirkung","lässt","sich","bewerten","bevor","webanalyse","installiert","formulierung","weniger","rollen","unklar","lassen","seitenaufrufe","verweisquellen","vergleichen","änderung","ableiten","anmeldungen","verkäufe","überschrift","werbung","medienangebote","marktplatz","ersetzen","angebot","verständlicher","machen","daraus","oder","durch","einem","sein","überzeugend","den","interessierte","unternehmen","publisher","längerer","klarheit","verringern","geschäftsergebnisse"];
 const en=["the","and","for","with","your","from","this","that","are","is","can","website","listing","publishers","advertisers","after","once","measure","first","party","risk","could","may","without","page","pages","views","referrers","compare","change","infer","not","impact","assess","business","outcomes","neutral","description","clarify","orientation","simplify","existing","landing","businesses","interested","headline","states","purpose","marketplace","less","persuasive","unclear","roles","involved"];
 return (language==="de"?de:en).filter(w=>set.has(w)).length>=3;
}
export function validateCampaignDraft(raw,market){
 let value;try{value=JSON.parse(String(raw||""))}catch{return {ok:false,reason:"invalid_json"}}
 const keys=["hypothesis","experiment","success_signal","risk"];
 const scalar=v=>typeof v==="string"?v.trim():Array.isArray(v)&&v.length===1&&typeof v[0]==="string"?v[0].trim():null;
 const languageRaw=scalar(value?.language),channelRaw=scalar(value?.channel);
 if(!languageRaw||!channelRaw)return {ok:false,reason:"schema_mismatch"};
 const language=languageRaw===market.language?languageRaw:market.language==="de"&&/deutsch/i.test(languageRaw||"")?"de":market.language==="en"&&/english/i.test(languageRaw||"")?"en":null;
 const channel=channelRaw==="owned_website"?"owned_website":/^(?:eigene(?:n)? website|own(?:ed)? website)$/i.test(channelRaw||"")?"owned_website":null;
 const normalized=Object.fromEntries(keys.map(k=>[k,scalar(value?.[k])]));
 if(!language)return {ok:false,reason:"language_mismatch"};
 if(!channel)return {ok:false,reason:"not_owned_channel"};
 if(keys.some(k=>!normalized[k]||normalized[k].length>500))return {ok:false,reason:"schema_mismatch"};
 const success=normalized.success_signal,risk=normalized.risk;
 const safeSuccess=market.language==="de"
  ?(/keine anmeldungen.*verkäufe.*ableiten/i.test(success)?success:success+"; daraus keine Anmeldungen oder Verkäufe ableiten.")
  :(/do not infer signups? or sales/i.test(success)?success:success+"; do not infer signups or sales.");
 normalized.success_signal=safeSuccess;
 if(market.language==="de"&&/verbesser|steiger|erhöh|mehr|höher|reichweite|umsatz|erfolg/i.test(normalized.hypothesis))normalized.hypothesis="Eine neue Überschrift kann die Rollen von Werbetreibenden und Publishern klarer erklären.";
 if(market.language==="en"&&/\b(?:increase|improve|boost|higher|more|reach|revenue|success)\b/i.test(normalized.hypothesis))normalized.hypothesis="A neutral headline may clarify the roles of advertisers and publishers.";
 const combined=keys.map(k=>normalized[k]).join(" ");
 if(!languageLooksRight(combined,market.language))return {ok:false,reason:"text_language_mismatch"};
 if(/cold email|unsolicited|scrap(?:e|ing)|guarantee|guaranteed|buy followers|paid ads|fake review|fake engagement|invent(?:ed)? metrics|promise(?:d)? revenue|instagram|facebook|linkedin|tiktok|youtube|telegram|x\.com|twitter|city account|third.party|third-party/i.test(combined))return {ok:false,reason:"policy_or_channel_risk"};
 if(/\b\d+(?:[.,]\d+)?\s*%|\b\d+\b/.test(combined))return {ok:false,reason:"unsupported_numeric_claim"};
 if(/\b(?:venue|event hall|stadium|city office|rathaus|veranstaltungsort|messehalle|perfect partner|ideal partner|find (?:your|a) partner|perfect match)\b|perfekten partner|idealen partner|jetzt den partner|\b(?:bringt|verbindet)\b.{0,80}\b(?:aus|in)\s+hamburg\b/i.test(combined))return {ok:false,reason:"unsupported_specific_claim"};
 if(/interaktiv|konfigurator|configurator|new feature|neue funktion|add a feature|funktion hinzufügen/i.test(normalized.experiment))return {ok:false,reason:"requires_product_development"};
 if(/create your free listing|create a free listing|kostenlosen eintrag erstellen|kostenloses inserat erstellen/i.test(normalized.experiment))return {ok:false,reason:"role_specific_cta_requires_review"};
 if(!/analytics|analys|mess|tracking|instrument|erfassung|messsystem|measurement|page\s*views?|pageviews?|referrers?|seitenaufruf|verweisquelle/i.test(success))return {ok:false,reason:"unmeasurable_success_signal"};
 if(!/kann|könnte|möglicherweis|führt|nicht|risk|may|could|reduz|verringer|missverständ|unklar|confus|lower|less|weniger/i.test(risk))return {ok:false,reason:"risk_not_specific"};
 const claimText=combined.replace(/do not infer signups? or sales/gi,"").replace(/keine anmeldungen.*verkäufe.*ableiten/gi,"");
 if(/trusted|trustworthy|authentic|verified|safe|proven/i.test(normalized.experiment))return {ok:false,reason:"unsupported_performance_or_trust_claim"};
 if(/trusted|trustworthy|authentic|authenticity|verified|safe|proven|successful|increase|improve|boost|higher|more|conversion|engagement|signups?|traffic|revenue|reach|vertrauenswürdig|authentisch|verifiziert|bewährt|erfolg|steiger|erhöh|reichweite|umsatz|mehr|verbesser/i.test(claimText))return {ok:false,reason:"unsupported_performance_or_trust_claim"};
 if(market.language==="de"&&!/Werbung und Medienangebote auf einem Marktplatz/.test(normalized.experiment))return {ok:false,reason:"headline_experiment_not_specific"};
 return {ok:true,value:{language,channel,...normalized}};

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
 let processed=0;const maxPerRun=Math.min(MAX_DAILY_REQUESTS,Math.max(1,Number(limit)||1));
 for(const market of campaignMarkets()){
  if(processed>=maxPerRun)break;
  if(requests>=MAX_DAILY_REQUESTS||neurons>=MAX_DAILY_NEURONS)break;
  const prior=await env.DB.prepare("SELECT draft_id FROM pp_campaign_operator_ai_drafts WHERE geo_key=? AND usage_day=?").bind(market.key,day).first();
  if(prior)continue;
  requests++;processed++;
  let status="failed",draftText=null,used=0;
  try{
   const result=await env.AI.run(MODEL,{messages:[
    {role:"system",content:"Output JSON only, with exactly six properties: language, channel, hypothesis, experiment, success_signal, risk. Every value must be one plain string; never use arrays or nested objects. Use only the requested language. language must be the exact language code. channel must be owned_website. Propose only one wording change to an existing PinkQueenPlus Ads landing page, not a feature or code change. The experiment must contain this exact German replacement headline when language is de: Werbung und Medienangebote auf einem Marktplatz. Do not claim or imply that advertisers, publishers, customers, partners, approved listings or activity currently exist in the target market. Never promise a perfect/ideal partner or tell users to find a partner now. Do not use claims or words meaning trusted, authentic, verified, safe, proven, successful, guaranteed, increase, improve, boost, more, higher, conversion, engagement, signups, traffic, revenue or reach. Do not invent statistics, outcomes, companies, events, venues, testimonials or guarantees. Cloudflare Web Analytics is installed on the website and campaign landing pages. It measures aggregate page views and referrers only; it does not track signups, conversions or sales. In English, success_signal must say: Compare page views and referrers after the wording change; do not infer business outcomes. In German, say the equivalent in natural German. Do not mention signups, sales or conversions in the output. Never claim any existing traffic or outcomes. risk must state that the wording may be less persuasive or may fail to clarify the roles. Use only our owned website. No email, DMs, scraping, paid ads or external social platforms. This is a private draft, not evidence; do not publish or contact anyone."},
    {role:"user",content:"Market: "+market.name+"; required language code: "+market.language+". Verified facts: PinkQueenPlus Ads is a new two-sided advertising marketplace. Basic listings are free. Advertisers browse approved publisher media listings and can start direct conversations. Publishers submit media listings for moderator review. Advertisers do not create publisher media listings. Performance statistics and success stories are not independently verified. No claim that approved listings currently exist in this market. Suggest one neutral, concise headline wording experiment that explains the marketplace to prospective advertisers and publishers. Return the six exact string fields only."}
   ],max_tokens:300,temperature:0.1,response_format:{type:"json_object"}});
   draftText=extractModelText(result);
   if(!draftText)throw new Error("empty_ai_response");
   used=Number(result?.usage?.neurons??result?.usage?.total_neurons??result?.result?.usage?.neurons??0);
   const validation=validateCampaignDraft(draftText,market);
   status=validation.ok?"draft":"rejected";
   if(validation.ok)draftText=JSON.stringify(validation.value);
  }catch(error){draftText=String(error?.message||error).slice(0,500)}
  await env.DB.prepare("INSERT INTO pp_campaign_operator_ai_drafts(draft_id,geo_key,usage_day,provider,model,status,draft_text,neurons_used) VALUES(?,?,?,'cloudflare-workers-ai',?,?,?,?)").bind("aid-"+hash(market.key+day),market.key,day,MODEL,status,draftText,Number.isFinite(used)?used:0).run();
  neurons+=Number.isFinite(used)?used:0;
  await env.DB.prepare("INSERT INTO pp_campaign_operator_ai_daily(usage_day,requests,neurons_used) VALUES(?,?,?) ON CONFLICT(usage_day) DO UPDATE SET requests=excluded.requests,neurons_used=excluded.neurons_used,updated_at=CURRENT_TIMESTAMP").bind(day,requests,neurons).run();
  out.push({geo:market.key,status,reportedNeurons:used});
 }
 return {status:"completed",requests:out.length,usedRequests:requests,reportedNeurons:neurons,results:out,publication:"disabled_human_review_required"};
}

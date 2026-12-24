// Scheduled owned-channel geographic campaign operator. No cold outreach, scraping or paid spend.
const DESTINATION="https://pinkqueenplus-ads-preview.pages.dev/#choose-role";
const WORKER_ANALYTICS_TOKEN="7db6ea2931ec408a8811b1237e18e869";
const MARKETS=[
{key:"hamburg-de",name:"Hamburg, Germany",country:"DE",language:"de",title:"Werbemöglichkeiten in Hamburg entdecken",body:"PinkQueenPlus Ads bringt Werbetreibende und Publisher zusammen. Entdecken Sie Werbemöglichkeiten nach Thema, Format und Region. Basis-Einträge sind kostenlos. Die Plattform befindet sich im Aufbau; Reichweite, Traffic, Verkäufe und Kampagnenergebnisse werden nicht garantiert."},
{key:"north-germany",name:"Northern Germany",country:"DE",language:"de",title:"Publisher und Werbetreibende in Norddeutschland",body:"Entdecken Sie passende Werbemöglichkeiten in Norddeutschland. Publisher können Website, Kanal, Sprache und Themengebiet vorstellen. Werbetreibende können verfügbare Angebote prüfen. Basis-Einträge sind kostenlos; Ergebnisse werden nicht garantiert."},
{key:"germany",name:"Germany",country:"DE",language:"de",title:"Kostenlose Basis-Einträge für Publisher und Werbetreibende",body:"PinkQueenPlus Ads ist ein Marktplatz, auf dem Publisher Werbemöglichkeiten präsentieren und Werbetreibende passende Angebote entdecken können. Basis-Einträge sind kostenlos. Leistungsdaten sind nicht automatisch verifiziert; Reichweite und Ergebnisse werden nicht garantiert."},
{key:"dach",name:"DACH region (Germany, Austria and Switzerland)",country:"DE-AT-CH",language:"de",title:"Werbemöglichkeiten im deutschsprachigen Raum entdecken",body:"Entdecken Sie Werbemöglichkeiten aus Deutschland, Österreich und der Schweiz. Publisher können Formate, Themen und Zielregionen transparent beschreiben. Basis-Einträge sind kostenlos. Die Plattform garantiert weder Reichweite noch Kampagnenergebnisse."},
{key:"europe",name:"Europe",country:"EU",language:"en",title:"Discover advertising opportunities across Europe",body:"PinkQueenPlus Ads helps advertisers and publishers discover advertising opportunities across markets and formats. Basic listings are free. The marketplace is at an early stage; audience figures are not automatically verified and reach, traffic, sales or campaign outcomes are not guaranteed."},
{key:"global",name:"Worldwide",country:"GLOBAL",language:"en",title:"Discover advertising opportunities worldwide",body:"Explore a growing marketplace where publishers can present advertising opportunities and advertisers can discover relevant formats, topics and markets. Basic listings are free. The platform is at an early stage; no reach, traffic, sales or campaign outcomes are guaranteed."}
];
const hash=s=>Array.from(new Uint8Array(new TextEncoder().encode(s))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);
export function campaignMarkets(){return MARKETS.map(x=>({...x,cta_url:DESTINATION}));}
export async function runCampaignOperator(env,limit=3){
 const day=new Date().toISOString().slice(0,10),results=[];
 for(const m of MARKETS.slice(0,Math.max(1,Math.min(6,limit)))){
  const action=day+":owned-landing-v2",prior=await env.DB.prepare("SELECT run_id FROM pp_campaign_operator_runs WHERE geo_key=? AND action_key=?").bind(m.key,action).first();
  if(prior){results.push({geo:m.key,status:"already_executed"});continue;}
  const old=await env.DB.prepare("SELECT asset_id FROM pp_campaign_operator_assets WHERE geo_key=?").bind(m.key).first(),assetId=old?.asset_id||"geo-"+hash(m.key),slug="market-"+m.key;
  await env.DB.prepare("INSERT INTO pp_campaign_operator_assets(asset_id,slug,geo_key,country_code,language,title,description,body,cta_url,status) VALUES(?,?,?,?,?,?,?,?,?,'published') ON CONFLICT(geo_key) DO UPDATE SET title=excluded.title,description=excluded.description,body=excluded.body,cta_url=excluded.cta_url,status='published',updated_at=CURRENT_TIMESTAMP").bind(assetId,slug,m.key,m.country,m.language,m.title,m.body.slice(0,180),m.body,DESTINATION).run();
  const result={assetSlug:slug,channel:"owned_worker_landing_page",publicPath:"/campaign/market/"+slug,language:m.language,country:m.country,externalContact:false,aiDrafting:"private_drafts_enabled_human_review_required"};
  await env.DB.prepare("INSERT INTO pp_campaign_operator_runs(run_id,geo_key,action_key,status,result_json) VALUES(?,?,?,'completed',?)").bind("run-"+hash(m.key+action),m.key,action,JSON.stringify(result)).run();
  results.push({geo:m.key,status:"published_owned_asset",...result});
 }
 return {date:day,processed:results.length,results};
}
export async function getCampaignAsset(env,slug){
 if(typeof slug!=="string"||!/^[a-z0-9-]{3,80}$/.test(slug))return null;
 return env.DB.prepare("SELECT slug,geo_key,country_code,language,title,description,body,cta_url,status FROM pp_campaign_operator_assets WHERE slug=? AND status='published'").bind(slug).first();
}
export function renderCampaignAsset(a){
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const german=a.language==="de";
 const cta=german?"PinkQueenPlus Ads entdecken":"Explore PinkQueenPlus Ads";
 const disclaimer=german?"Basis-Einträge sind kostenlos. Reichweite und Kampagnenergebnisse werden nicht garantiert.":"Basic listings are free. No reach or campaign outcome is guaranteed.";
 return `<!doctype html><html lang="${esc(a.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(a.title)} | PinkQueenPlus Ads</title><meta name="description" content="${esc(a.description)}"><meta name="robots" content="index,follow"><script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${WORKER_ANALYTICS_TOKEN}"}'></script><link rel="canonical" href="https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/campaign/market/${esc(a.slug)}"></head><body style="font:17px/1.65 system-ui;max-width:760px;margin:8vh auto;padding:24px;color:#251b25"><p><a href="${esc(a.cta_url)}">PinkQueenPlus Ads</a></p><h1>${esc(a.title)}</h1><p>${esc(a.body)}</p><p><a href="${esc(a.cta_url)}">${cta}</a></p><small>${disclaimer}</small></body></html>`;
}

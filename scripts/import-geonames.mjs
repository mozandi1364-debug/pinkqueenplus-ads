import fs from "node:fs";
import https from "node:https";

const API = process.env.HIVE_API_URL || "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";
const KEY = process.env.HIVE_ADMIN_KEY;
const DATASET = process.env.GEO_DATASET || "admin2";
const START = Number(process.env.GEO_START_ROW || 0);
const MAX = Number(process.env.GEO_MAX_ROWS || 30000);
if (!KEY) throw new Error("Missing HIVE_ADMIN_KEY repository secret");
if (!["admin2","cities5000"].includes(DATASET)) throw new Error("GEO_DATASET must be admin2 or cities5000");
const lines = fs.readFileSync(DATASET === "admin2" ? "data/admin2Codes.txt" : "data/cities5000.txt","utf8").split(/\r?\n/).filter(Boolean);
const records = [];
if (DATASET === "admin2") {
  for (const line of lines) {
    const [code,name] = line.split("\t");
    const parts = (code || "").split(".");
    if (parts.length < 3 || !/^[A-Z]{2}$/.test(parts[0]) || !name) continue;
    const countryCode = parts[0], parentGeoId = "subdivision:" + parts[0] + "-" + parts[1];
    records.push({level:"admin2",name,countryCode,parentGeoId,source:"GeoNames",sourceRef:code,geoId:"admin2:"+code});
  }
} else {
  for (const line of lines) {
    const c = line.split("\t");
    if (c.length < 15) continue;
    const [geonameId,name,, , , , featureClass,featureCode,countryCode,,admin1,admin2] = c;
    if (!/^[A-Z]{2}$/.test(countryCode) || !admin1 || !name || !geonameId) continue;
    const admin2Ref = [countryCode,admin1,admin2].join(".");
    const parentGeoId = admin2 ? "admin2:"+admin2Ref : "subdivision:"+countryCode+"-"+admin1;
    records.push({level:"city",name,countryCode,parentGeoId,source:"GeoNames",sourceRef:geonameId,geoId:"city:"+geonameId,metadata:{featureClass,featureCode,admin1,admin2}});
  }
}
const selected = records.slice(START, START + MAX);
let imported = 0, skipped = 0, batches = 0;
for (let i=0;i<selected.length;i+=100) {
  const units = selected.slice(i,i+100);
  const response = await fetch(API+"/api/admin/hive/geography/units", {
    method:"POST",
    headers:{"Content-Type":"application/json","X-Admin-Key":KEY},
    body:JSON.stringify({units})
  });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error("Import failed at row "+(START+i)+": HTTP "+response.status+" "+JSON.stringify(body));
  imported += body.agentsRegistered || 0;
  skipped += body.skipped || 0;
  batches++;
  if (batches % 20 === 0) console.log(JSON.stringify({dataset:DATASET,batches,processed:Math.min(i+100,selected.length),selected:selected.length,agentsRegistered:imported,skipped}));
  await new Promise(resolve=>setTimeout(resolve,250));
}
console.log(JSON.stringify({dataset:DATASET,totalSourceRecords:records.length,startRow:START,selectedRows:selected.length,agentsRegistered:imported,skipped,batches,hasMore:START+selected.length<records.length,nextStartRow:START+selected.length}));

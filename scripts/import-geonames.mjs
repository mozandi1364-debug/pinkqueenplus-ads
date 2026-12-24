import fs from "node:fs";
// Import retries remain idempotent; keep this workflow-triggering file in sync with Worker parent-resolution changes.
// Re-run after the route-level diagnostic handler is deployed.
// This retry also exercises the admin authorization path after its diagnostic wrapper is active.

const API = process.env.HIVE_API_URL || "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";
const KEY = process.env.HIVE_ADMIN_KEY;
const DATASET = process.env.GEO_DATASET || "admin2";
let START = Number(process.env.GEO_START_ROW || 0);
const MAX = Number(process.env.GEO_MAX_ROWS || 1000);
const AUTO_BATCH = process.env.GEO_AUTO_BATCH === "1";
if (!KEY) throw new Error("Missing HIVE_ADMIN_KEY repository secret");
if (!["admin1","admin2","cities5000","cities1000","cities500"].includes(DATASET)) throw new Error("GEO_DATASET must be admin1, admin2, cities5000, cities1000 or cities500");
if (!Number.isInteger(START) || START < 0 || !Number.isInteger(MAX) || MAX < 1 || MAX > 3000) throw new Error("GEO_START_ROW must be non-negative and GEO_MAX_ROWS must be an integer from 1 to 3000.");

const admin1Lines = fs.readFileSync("data/admin1CodesASCII.txt","utf8").split(/\r?\n/).filter(Boolean);
const admin1Names = new Map();
for (const line of admin1Lines) {
  const [code,name] = line.split("\t");
  if (code && name) admin1Names.set(code,name);
}
console.log(JSON.stringify({ diagnostic:"GeoNames admin1 parent map", lines:admin1Lines.length, mappedCodes:admin1Names.size, firstLine:admin1Lines[0], firstTabFields:(admin1Lines[0]||"").split("\t"), sampleParents:["AE.01","AF.01","BF.01","US.AL"].map(code=>({code,name:admin1Names.get(code)||null})) }));
if (admin1Names.size < 1000) throw new Error("GeoNames admin1 parent map is unexpectedly small; refusing to import unparented administrative units.");
const dataFile = DATASET === "admin1" ? "data/admin1CodesASCII.txt" : DATASET === "admin2" ? "data/admin2Codes.txt" : `data/${DATASET}.txt`;
const lines = fs.readFileSync(dataFile,"utf8").split(/\r?\n/).filter(Boolean);
const records = [];
if (DATASET === "admin1") {
  for (const line of lines) {
    const [code,name] = line.split("\t");
    const parts = (code || "").split(".");
    if (parts.length !== 2 || !/^[A-Z]{2}$/.test(parts[0]) || !name) continue;
    const countryCode = parts[0];
    records.push({ level:"admin1", name, countryCode, parentGeoId:"country:"+countryCode, parentName:"", source:"GeoNames", sourceRef:code, geoId:"geonames-admin1:"+code, metadata:{original_name:name,geonames_code:code} });
  }
} else if (DATASET === "admin2") {
  for (const line of lines) {
    const [code,name] = line.split("\t");
    const parts = (code || "").split(".");
    if (parts.length < 3 || !/^[A-Z]{2}$/.test(parts[0]) || !name) continue;
    const countryCode = parts[0];
    const parentCode = parts[0] + "." + parts[1];
    const parentName = admin1Names.get(parentCode);
    records.push({
      level:"admin2", name, countryCode,
      parentGeoId:"geonames-admin1:"+parentCode, parentName:parentName || "",
      source:"GeoNames", sourceRef:code, geoId:"admin2:"+code
    });
  }
} else {
  for (const line of lines) {
    const c = line.split("\t");
    if (c.length < 15) continue;
    const [geonameId,name,,,,,featureClass,featureCode,countryCode,,admin1,admin2] = c;
    if (!/^[A-Z]{2}$/.test(countryCode) || !admin1 || !name || !geonameId) continue;
    const admin1Code = countryCode + "." + admin1;
    const parentName = admin1Names.get(admin1Code) || "";
    const admin2Ref = [countryCode,admin1,admin2].join(".");
    const parentGeoId = admin2 ? "admin2:"+admin2Ref : "";
    records.push({
      level:"city", name, countryCode, parentGeoId,
      parentName:parentName || "",
      source:"GeoNames", sourceRef:geonameId, geoId:"city:"+geonameId,
      metadata:{featureClass,featureCode,admin1,admin2}
    });
  }
}
if (!records.length) throw new Error("No geographic records parsed from "+dataFile+"; check the downloaded source and tab/newline parsing.");
if (AUTO_BATCH) {
  const dailyChunks = Math.ceil(records.length / MAX);
  const utcDay = Math.floor(Date.now() / 86400000);
  START = (utcDay % dailyChunks) * MAX;
}
if (START >= records.length) throw new Error("GEO_START_ROW is beyond the available source records.");
const selected = records.slice(START, START + MAX);
let unitsInserted=0, agentsRegistered=0, skipped=0, skippedParent=0, skippedInvalid=0, batches=0;
const batchSize = DATASET === "admin1" ? 25 : 100;
for (let i=0;i<selected.length;i+=batchSize) {
  const units = selected.slice(i,i+batchSize);
  let response, body, lastError;
  for (let attempt=1;attempt<=4;attempt++) {
    try {
      response = await fetch(API+"/api/admin/hive/geography/units", {
        method:"POST",
        headers:{"Content-Type":"application/json","X-Admin-Key":KEY},
        body:JSON.stringify({units}),
        signal:AbortSignal.timeout(25000)
      });
      body = await response.json();
      if (response.ok && body.success) break;
      lastError = new Error("HTTP "+response.status+" "+JSON.stringify(body));
    } catch (error) { lastError = error; }
    if (attempt<4) await new Promise(resolve=>setTimeout(resolve,1000*attempt));
  }
  if (!response?.ok || !body?.success) throw new Error("Import failed at row "+(START+i)+" after retries: "+String(lastError));
  unitsInserted += body.unitsInserted || 0;
  agentsRegistered += body.agentsRegistered || 0;
  skipped += body.skipped || 0;
  skippedParent += body.skippedParent || 0;
  skippedInvalid += body.skippedInvalid || 0;
  batches++;
  if (batches % 10 === 0 || i + units.length === selected.length) console.log(JSON.stringify({dataset:DATASET,batches,batchSize,processed:Math.min(i+units.length,selected.length),selected:selected.length,unitsInserted,agentsRegistered,skipped,skippedParent,skippedInvalid}));
  await new Promise(resolve=>setTimeout(resolve,150));
}
console.log(JSON.stringify({
  dataset:DATASET,totalSourceRecords:records.length,startRow:START,selectedRows:selected.length,
  unitsInserted,agentsRegistered,skipped,skippedParent,skippedInvalid,batches,
  hasMore:START+selected.length<records.length,nextStartRow:START+selected.length
}));

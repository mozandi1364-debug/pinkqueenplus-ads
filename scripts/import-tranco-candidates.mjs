const API = process.env.HIVE_API_URL || "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";
const KEY = process.env.HIVE_ADMIN_KEY;
const LIST_ID = "79Z6X";
const MAX = Number(process.env.HIVE_MAX_DOMAINS || 10000);
if (!KEY) throw new Error("Missing HIVE_ADMIN_KEY repository secret");
if (!Number.isInteger(MAX) || MAX < 1 || MAX > 1000000) throw new Error("HIVE_MAX_DOMAINS must be between 1 and 1000000");

const sourceUrl = `https://tranco-list.eu/download/${LIST_ID}/1000000`;
const source = await fetch(sourceUrl, { signal: AbortSignal.timeout(60000) });
if (!source.ok) throw new Error(`Tranco download failed: HTTP ${source.status}`);
const csv = await source.text();
const records = [];
for (const line of csv.split(/\\r?\\n/)) {
  if (!line.trim()) continue;
  const [rankText, domainText] = line.split(",");
  const rank = Number(rankText);
  const domain = String(domainText || "").trim().toLowerCase().replace(/\\.$/, "");
  if (!Number.isInteger(rank) || rank < 1 || rank > 1000000) continue;
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$/.test(domain)) continue;
  records.push({ rank, domain });
  if (records.length >= MAX) break;
}
if (records.length !== MAX) throw new Error(`Expected ${MAX} valid Tranco rows, parsed ${records.length}; refusing partial import.`);

let imported = 0;
for (let offset = 0; offset < records.length; offset += 250) {
  const domains = records.slice(offset, offset + 250).map(({ rank, domain }) => ({ rank, domain }));
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(API + "/api/admin/hive/domains/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Key": KEY },
        body: JSON.stringify({ listId: LIST_ID, domains }),
        signal: AbortSignal.timeout(25000)
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.success && result.imported === domains.length) {
        imported += result.imported;
        lastError = null;
        break;
      }
      lastError = new Error(`HTTP ${response.status}: ${JSON.stringify(result)}`);
    } catch (error) { lastError = error; }
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
  }
  if (lastError) throw new Error(`Tranco import failed at rank ${domains[0].rank}: ${String(lastError)}`);
  if (imported % 1000 === 0 || imported === records.length) {
    console.log(JSON.stringify({ listId: LIST_ID, sourceUrl, imported, total: records.length, crawling: false, agentsActivated: false }));
  }
  await new Promise(resolve => setTimeout(resolve, 200));
}
console.log(JSON.stringify({ success: true, listId: LIST_ID, imported, total: records.length, note: "Candidate registry only; no domains were crawled, contacted, or activated." }));

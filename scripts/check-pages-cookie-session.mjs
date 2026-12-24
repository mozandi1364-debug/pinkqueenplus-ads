import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const proxy = read("functions/api/[[path]].js");
const worker = read("worker.js");

for (const required of [
  'const COOKIE_NAME = "__Host-pp_ads_session";',
  'HttpOnly; SameSite=Lax',
  'headers.delete("Authorization");',
  'headers.set("Authorization", "Bearer " + sessionToken);',
  'origin !== url.origin',
  'fetchSite === "cross-site"',
  'delete data.token;'
]) assert.ok(proxy.includes(required), "Missing Pages proxy safeguard: " + required);

assert.ok(worker.includes('WHERE s.token_hash=? AND julianday(s.expires_at)>julianday(\'now\') AND u.status=\'active\' AND u.email_verified_at IS NOT NULL'), "Worker must validate hashed, unexpired sessions for active, email-verified accounts.");

const clientFiles = [
  "index.html",
  "listing/index.html",
  "listings/index.html",
  "messages/index.html",
  "campaigns/index.html",
  "publisher/index.html",
  "admin/index.html",
  "admin/outreach.html",
  "admin/prospects.html",
  "admin/hive.html"
];
for (const path of clientFiles) {
  const source = read(path);
  assert.ok(source.includes('location.hostname.endsWith(".pages.dev")'), path + " must select same-origin API on Pages.");
}

for (const path of ["index.html","listing/index.html","listings/index.html","messages/index.html","campaigns/index.html"]) {
  const source = read(path);
  assert.ok(source.includes("cookieMode"), path + " must support HttpOnly cookie sessions.");
}
assert.ok(read("messages/index.html").includes("if(!token&&!cookieMode)"), "Messages must allow a cookie-authenticated session without localStorage.");
assert.ok(read("campaigns/index.html").includes("if(!token&&!cookieMode)"), "Campaigns must allow a cookie-authenticated session without localStorage.");
assert.ok(read("listings/index.html").includes("if(!token&&!cookieMode)"), "Listing contact flow must allow a cookie-authenticated session.");
assert.ok(read("listing/index.html").includes("if(!token&&!cookieMode)"), "Listing detail contact flow must allow a cookie-authenticated session.");

console.log("PAGES COOKIE SESSION CLIENT CONFIGURATION: PASS");

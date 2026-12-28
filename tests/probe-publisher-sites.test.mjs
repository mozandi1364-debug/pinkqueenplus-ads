import test from "node:test";
import assert from "node:assert/strict";
import { parseRobots, robotsAllows, probePublisherDomains } from "../scripts/probe-publisher-sites.mjs";

test("robots rules honor longest match and allow override", () => {
 const rules=parseRobots("User-agent: *\nDisallow: /\nAllow: /about\nDisallow: /private");
 assert.equal(robotsAllows(rules,"/"),false); assert.equal(robotsAllows(rules,"/about"),true); assert.equal(robotsAllows(rules,"/private"),false);
});
test("uses runtime fetch when no custom fetch implementation is provided", async () => {
 const originalFetch = globalThis.fetch;
 globalThis.fetch = async () => new Response("User-agent: *\\nDisallow: /", {
  status: 200, headers: { "content-type": "text/plain" }
 });
 try {
  const report = await probePublisherDomains(["example.com"], { maxRequests: 1, delayMs: 0 });
  assert.equal(report.results[0].robotsStatus, "fetched");
  assert.equal(report.requestsMade, 1);
 } finally {
  globalThis.fetch = originalFetch;
 }
});

test("invalid and duplicate domains are filtered", async()=>{
 const report=await probePublisherDomains(["example.com","https://www.example.com","not a domain"],{maxRequests:1,delayMs:0,fetchImpl:async()=>new Response("User-agent: *\nDisallow: /",{status:200,headers:{"content-type":"text/plain"}})});
 assert.equal(report.domainsProcessed,1); assert.equal(report.requestsMade,1);
});
test("advertising language is a review signal only",async()=>{
 const fetchImpl=async url=>url.endsWith("/robots.txt")?new Response("User-agent: *\nAllow: /",{status:200,headers:{"content-type":"text/plain"}}):new Response('<html><head><title>Example News</title></head><body><a href="/advertise">Advertise with us</a></body></html>',{status:200,headers:{"content-type":"text/html"}});
 const report=await probePublisherDomains(["example.com"],{maxRequests:7,delayMs:0,fetchImpl});
 assert.equal(report.results[0].candidateAdvertisingEvidence,true); assert.equal(report.results[0].reviewStatus,"needs_human_review");
});
test("non-HTML pages are rejected",async()=>{
 const fetchImpl=async url=>url.endsWith("/robots.txt")?new Response("User-agent: *\nAllow: /",{status:200,headers:{"content-type":"text/plain"}}):new Response("{}",{status:200,headers:{"content-type":"application/json"}});
 const report=await probePublisherDomains(["example.org"],{maxRequests:7,delayMs:0,fetchImpl}); assert.equal(report.results[0].candidateAdvertisingEvidence,false);
});
test("domain and request caps are enforced",async()=>{
 let calls=0; const report=await probePublisherDomains(["a.example","b.example","c.example"],{maxDomains:2,maxRequests:2,delayMs:0,fetchImpl:async()=>{calls++;return new Response("User-agent: *\nDisallow: /",{status:200,headers:{"content-type":"text/plain"}})}});
 assert.equal(report.domainsProcessed,2); assert.equal(report.requestsMade,2); assert.equal(calls,2);
});

test("classifies nested AggregateError causes from Node fetch", async () => {
 const dnsError = Object.assign(new Error("DNS lookup failed"), { code: "ENOTFOUND" });
 const aggregate = new AggregateError([dnsError], "network failure");
 const outer = new TypeError("fetch failed", { cause: aggregate });
 const report = await probePublisherDomains(["example.com"], {
  maxRequests: 1, delayMs: 0, fetchImpl: async () => { throw outer; }
 });
 const row = report.results[0];
 assert.equal(row.robotsFailureReason, "dns_error");
 assert.equal(row.robotsErrorCode, "ENOTFOUND");
 assert.equal(row.robotsErrorName, "TypeError");
 assert.equal(row.pages.every(page => page.status === "blocked"), true);
});

test("classifies DNS, TLS, reset, timeout and egress failures without crawling when robots is unavailable", async()=>{
 const cases=[
  [{code:"ENOTFOUND",name:"Error"},"dns_error"],
  [{code:"ERR_TLS_CERT_ALTNAME_INVALID",name:"Error"},"tls_error"],
  [{code:"ECONNRESET",name:"Error"},"connection_reset"],
  [{name:"TimeoutError"},"timeout"],
  [{code:"ENETUNREACH",name:"Error"},"egress_error"]
 ];
 for(const [cause,expected] of cases){
  const report=await probePublisherDomains(["example.com"],{maxRequests:1,delayMs:0,fetchImpl:async()=>{const e=new Error("network failure");e.cause=cause;throw e;}});
  const row=report.results[0];
  assert.equal(row.robotsStatus,"unavailable");
  assert.equal(row.robotsFailureReason,expected);
  assert.equal(row.pages.every(page=>page.status==="blocked"),true);
  assert.equal(typeof row.elapsedMs,"number");
 }
});

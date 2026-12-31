#!/usr/bin/env node
// Bounded, read-only publisher-site probe. No contact harvesting or writes to marketplace data.
import { readFile } from "node:fs/promises";

const PATHS = ["/", "/advertise", "/advertising", "/media-kit", "/mediakit", "/about", "/contact"];
const DEFAULTS = Object.freeze({ maxDomains: 25, maxRequests: 175, maxBytes: 512_000, robotsMaxBytes: 128_000, timeoutMs: 8_000, delayMs: 1_000, userAgent: "PinkQueenPlusResearchBot/0.1 (+https://mozandi1364-debug.github.io/pinkqueenplus-ads/)" });

function validDomain(value) {
  const domain = String(value || "").trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
  if (!domain || domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return null;
  return domain;
}

function selectRobotsGroups(text, agent) {
  const groups = [];
  let group = null;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line || !line.includes(":")) continue;
    const i = line.indexOf(":");
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === "user-agent") {
      if (!group || group.hasRules) { group = { agents: [], rules: [], crawlDelays: [], hasRules: false }; groups.push(group); }
      group.agents.push(value.toLowerCase());
    } else if ((key === "allow" || key === "disallow") && group) {
      group.hasRules = true;
      if (value) group.rules.push({ allow: key === "allow", path: value });
    } else if (key === "crawl-delay" && group) {
      group.hasRules = true;
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 120) group.crawlDelays.push(seconds);
    }
  }
  const exact = groups.filter(g => g.agents.some(a => a === agent.toLowerCase()));
  return exact.length ? exact : groups.filter(g => g.agents.includes("*"));
}

export function parseRobots(text, agent = "PinkQueenPlusResearchBot") {
  return selectRobotsGroups(text, agent).flatMap(g => g.rules);
}

export function parseCrawlDelay(text, agent = "PinkQueenPlusResearchBot") {
  const delays = selectRobotsGroups(text, agent).flatMap(g => g.crawlDelays);
  return delays.length ? Math.max(...delays) : 0;
}

export function robotsAllows(rules, pathname) {
  let best = null;
  for (const rule of rules || []) {
    if (!pathname.startsWith(rule.path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

async function readLimited(response, maxBytes) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new Error("response_too_large"); }
    chunks.push(value);
  }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

function htmlEvidence(html, pageUrl) {
  const title = (html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().slice(0, 180);
  const description = (html.match(/<meta\\b[^>]*(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']*)["'][^>]*>/i)?.[1] || "").replace(/&amp;/g, "&").slice(0, 300);
  const siteName = (html.match(/<meta\\b[^>]*property=["']og:site_name["'][^>]*content=["']([^"']*)["'][^>]*>/i)?.[1] || title).replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").trim().slice(0, 120);
  const canonicalHref = html.match(/<link\\b(?=[^>]*rel=["'][^"']*canonical[^"']*["'])(?=[^>]*href=["']([^"']+)["'])[^>]*>/i)?.[1] || pageUrl;
  let canonicalUrl = pageUrl;
  try { const u = new URL(canonicalHref, pageUrl); if (["https:", "http:"].includes(u.protocol)) { u.hash = ""; u.search = ""; if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\\/+$/, ""); canonicalUrl = u.href; } } catch {}
  const visibleText = String(html).replace(/<script\\b[\\s\\S]*?<\\/script\\s*>/gi, " ").replace(/<style\\b[\\s\\S]*?<\\/style\\s*>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").slice(0, 12_000);
  const evidenceMatch = visibleText.match(/.{0,100}(?:advertis|media.?kit|sponsor|partnership|rate.?card|partner with us).{0,140}/i);
  const evidenceExcerpt = evidenceMatch ? evidenceMatch[0].trim().slice(0, 240) : (description || title).slice(0, 240);
  const sectorHints = [...new Set((title + " " + description + " " + visibleText.slice(0, 3000)).match(/\\b(?:technology|finance|health|travel|food|education|business|sports|fashion|entertainment|automotive|real estate|gaming|news|media)\\b/gi) || [])].map(x => x.toLowerCase()).slice(0, 8);
  const isLikelyErrorPage = /(?:^|\b)(?:404|page not found|not found|page unavailable|access denied|request blocked)(?:\b|$)/i.test(title) ||
    /(?:the page you (?:requested|are looking for) (?:was|could not be) found|we can.t find that page|this page does not exist)/i.test(visibleText);
  if (isLikelyErrorPage) return { title, description, siteName, canonicalUrl, evidenceExcerpt: "", sectorHints: [], adLinks: [], signals: [], isLikelyErrorPage: true };
  const adLinks = [];
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)) {
    const href = match[1].trim();
    const label = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    if (!/(advertis|media.?kit|sponsor|partnership|rate.?card)/i.test(href + " " + label)) continue;
    try {
      const url = new URL(href, pageUrl);
      if (url.origin === new URL(pageUrl).origin && ["http:", "https:"].includes(url.protocol)) adLinks.push({ url: url.href, label });
    } catch {}
  }
  const signals = [];
  if (/(advertis|media.?kit|sponsor|rate.?card|partner with us)/i.test(html)) signals.push("advertising_language");
  if (/(publisher|magazine|journal|news|newsletter|podcast|creator|media company)/i.test(title + " " + description)) signals.push("media_identity_language");
  return { title, description, siteName, canonicalUrl, evidenceExcerpt, sectorHints, adLinks: [...new Map(adLinks.map(x => { try { const u = new URL(x.url); u.hash = ""; u.search = ""; if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\\/+$/, ""); return [u.href, { ...x, url: u.href }]; } catch { return [x.url, x]; } })).values()].slice(0, 20), signals, isLikelyErrorPage: false };
}

function samePublisherOrigin(candidate, origin) {
  try {
    const a = new URL(candidate), b = new URL(origin);
    const hostA = a.hostname.replace(/^www\./, "");
    const hostB = b.hostname.replace(/^www\./, "");
    return a.protocol === "https:" && b.protocol === "https:" && hostA === hostB && (!a.port || a.port === "443");
  } catch { return false; }
}

async function requestSameOrigin(url, origin, options, state) {
  let current = new URL(url);
  for (let hop = 0; hop <= 3; hop++) {
    if (!samePublisherOrigin(current.href, origin)) return { blocked: "cross_origin_redirect" };
    if (state.requests >= options.maxRequests) return { blocked: "request_budget_exhausted" };
    if (options.delayMs > 0 && state.lastRequestAt) await new Promise(r => setTimeout(r, Math.max(0, options.delayMs - (Date.now() - state.lastRequestAt))));
    state.lastRequestAt = Date.now();
    state.requests++;
    let response;
    try {
      response = await options.fetchImpl(current.href, { method: "GET", redirect: "manual", headers: { "User-Agent": options.userAgent, "Accept": "text/html,text/plain;q=0.8,*/*;q=0.1" }, signal: AbortSignal.timeout(options.timeoutMs) });
    } catch (error) {
      const cause = error?.cause || {};
      const diagnostic = {
        name: String(error?.name || "Error").slice(0, 80),
        code: String(cause?.code || error?.code || "").slice(0, 80) || null,
        message: String(error?.message || "Fetch failed").slice(0, 180)
      };
      return { blocked: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network_error", networkDiagnostic: diagnostic };
    }
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) return { blocked: "redirect_without_location", status: response.status };
      try { current = new URL(location, current); } catch { return { blocked: "invalid_redirect", status: response.status }; }
      continue;
    }
    if (response.status < 200 || response.status >= 300) return { blocked: "http_status", status: response.status };
    const type = response.headers.get("content-type") || "";
    if (!(options.allowText && /text\/plain/i.test(type)) && !/text\/html|application\/xhtml\+xml/i.test(type)) return { blocked: "non_html_content_type", status: response.status };
    try { return { status: response.status, finalUrl: current.href, html: await readLimited(response, options.maxBytes) }; }
    catch (error) { return { blocked: error.message === "response_too_large" ? "response_too_large" : "body_read_error", status: response.status }; }
  }
  return { blocked: "too_many_redirects" };
}

export async function probePublisherDomains(inputDomains, overrides = {}) {
  const options = { ...DEFAULTS, ...overrides };
  if (typeof options.fetchImpl !== "function") options.fetchImpl = globalThis.fetch.bind(globalThis);
  const domains = [...new Set((inputDomains || []).map(validDomain).filter(Boolean))].slice(0, options.maxDomains);
  const state = { requests: 0, lastRequestAt: 0 };
  const results = [];
  for (const domain of domains) {
    const origin = "https://" + domain;
    const robotsResponse = await requestSameOrigin(origin + "/robots.txt", origin, { ...options, maxBytes: options.robotsMaxBytes, allowText: true }, state);
    let rules = [];
    let robotsStatus = "unavailable";
    let crawlDelaySeconds = 0;
    if (robotsResponse.html !== undefined) {
      rules = parseRobots(robotsResponse.html);
      crawlDelaySeconds = parseCrawlDelay(robotsResponse.html);
      robotsStatus = "fetched";
    } else if (robotsResponse.status === 404) robotsStatus = "not_found";
    else if (robotsResponse.blocked === "http_status" && [401, 403].includes(robotsResponse.status)) robotsStatus = "denied";
    else robotsStatus = "unavailable";
    const pageOptions = { ...options, delayMs: Math.max(options.delayMs, crawlDelaySeconds * 1000) };
    const pages = [];
    for (const path of PATHS) {
      if (robotsStatus === "unavailable" || robotsStatus === "denied") { pages.push({ path, status: "blocked", reason: "robots_unavailable_or_denied" }); continue; }
      if (!robotsAllows(rules, path)) { pages.push({ path, status: "blocked", reason: "robots_disallow" }); continue; }
      const page = await requestSameOrigin(origin + path, origin, pageOptions, state);
      if (page.html === undefined) { pages.push({ path, status: "blocked", reason: page.blocked, httpStatus: page.status || null }); continue; }
      const evidence = htmlEvidence(page.html, page.finalUrl);
      pages.push({ path, status: "fetched", httpStatus: page.status, finalUrl: page.finalUrl, ...evidence });
    }
    const adPages = pages.filter(p => p.status === "fetched" && !p.isLikelyErrorPage && (p.adLinks.length || p.signals.includes("advertising_language")));
    results.push({ domain, observedAt: new Date().toISOString(), robotsStatus, crawlDelaySeconds, robotsFailureReason: robotsResponse.blocked || null, robotsNetworkDiagnostic: robotsResponse.networkDiagnostic || null, robotsHttpStatus: robotsResponse.status || null, pages, candidateAdvertisingEvidence: adPages.length > 0, reviewStatus: adPages.length ? "needs_human_review" : "no_advertising_signal_found", note: "Research signal only; not a verified publisher or confirmed ad inventory. No contact details collected." });
    if (state.requests >= options.maxRequests) break;
  }
  return { success: true, inputCount: (inputDomains || []).length, domainsProcessed: results.length, requestsMade: state.requests, requestBudget: options.maxRequests, results };
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: node scripts/probe-publisher-sites.mjs domains.txt (one domain per line)");
  const input = (await readFile(file, "utf8")).split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith("#"));
  const report = await probePublisherDomains(input);
  for (const result of report.results) console.log(JSON.stringify(result));
  console.error(JSON.stringify({ summary: { domainsProcessed: report.domainsProcessed, requestsMade: report.requestsMade, requestBudget: report.requestBudget, candidateSignals: report.results.filter(x => x.candidateAdvertisingEvidence).length } }));
}
if (import.meta.url === new URL(process.argv[1] || "", "file:").href) main().catch(error => { console.error(error.message); process.exitCode = 1; });

import { runOutreachSpecialists } from "./outreach/email-specialists.mjs";
import { encodeBase32, generateTotp, verifyTotp, encryptTotpSecret, decryptTotpSecret } from "./auth/totp.mjs";
import { normalizeProspectCandidate, scoreProspectCandidate, outreachHandoffGate } from "./outreach/prospecting.mjs";
import { runCampaignOperator, getCampaignAsset, renderCampaignAsset } from "./campaigns/operator.mjs";
import { runCampaignAiDrafts } from "./campaigns/ai-drafts.mjs";
import { validateMatchCriteria, matchesHardConstraints, scorePublisherMatch, semanticQueryText, semanticTextForListing, cosineSimilarity, combineSemanticMatch } from "./matching.mjs";
import { publisherDiscoveryAdminReportResponse } from "./lib/publisher-discovery-admin-route.mjs";
import { createCandidateDomainChallenge } from "./outreach/publisher-domain-challenge-route.mjs";
import { verifyCandidateDomainChallenge } from "./outreach/publisher-domain-challenge-route.mjs";
const ALLOWED_ORIGINS = new Set(["https://mozandi1364-debug.github.io", "https://pinkqueenplus-ads-preview.pages.dev", "https://pinkqueenplus-ads-global.pages.dev"]);

export function matchingHardConstraintSql(criteria = {}) {
  const columns = [["category","category"],["country","country"],["language","language"],["mediaFormat","media_format"]];
  const clauses = [], values = [];
  for (const [key, column] of columns) {
    if (criteria[key]) { clauses.push("LOWER(TRIM("+column+"))=LOWER(TRIM(?))"); values.push(criteria[key]); }
  }
  if (criteria.minMonthlyReach > 0) {
    clauses.push("COALESCE(monthly_reach,0)>=?");
    values.push(criteria.minMonthlyReach);
  }
  return { where: clauses.length ? " AND " + clauses.join(" AND ") : "", values };
}

export async function semanticVectorsForListings(env, criteria, listings) {
  if (!env.AI || !Array.isArray(listings) || !listings.length || listings.length > 30) return null;
  const inputs = [semanticQueryText(criteria), ...listings.map(semanticTextForListing)];
  const estimatedTokens = inputs.reduce((total, value) => total + value.length, 0);
  if (!estimatedTokens || estimatedTokens > 7000) return null;
  const estimatedNeurons = Math.max(0.1, estimatedTokens * 154 / 1000000 * 2);
  const usageDay = new Date().toISOString().slice(0, 10);
  try {
    const reservation = await env.DB.prepare(
      "INSERT INTO pp_semantic_match_daily(usage_day,requests,neurons_reserved) VALUES(?,1,?) " +
      "ON CONFLICT(usage_day) DO UPDATE SET requests=requests+1,neurons_reserved=neurons_reserved+excluded.neurons_reserved,updated_at=CURRENT_TIMESTAMP " +
      "WHERE requests<100 AND neurons_reserved+excluded.neurons_reserved<=500"
    ).bind(usageDay, estimatedNeurons).run();
    if (!reservation.meta || reservation.meta.changes !== 1) return null;
    const result = await env.AI.run("@cf/google/embeddinggemma-2", { input: inputs, dimensions: 256 });
    if (!Array.isArray(result?.data) || result.data.length !== inputs.length) return null;
    const vectors = result.data.map(item => item?.embedding);
    if (vectors.some(vector => !Array.isArray(vector) || vector.length !== 256)) return null;
    return vectors;
  } catch {
    console.warn("SEMANTIC_MATCH_INFERENCE_UNAVAILABLE");
    return null;
  }
}
export async function pruneInactiveVectorizeListings(env) {
  if (!env.DB || !env.VECTORIZE || typeof env.VECTORIZE.deleteByIds !== "function") return false;
  try {
    const indexed = await env.DB.prepare("SELECT i.listing_id,i.vector_id FROM pp_semantic_vector_index i LEFT JOIN pp_listings l ON l.id=i.listing_id AND l.status='active' AND l.owner_verification_status='verified' AND l.availability_status='confirmed' AND l.availability_expires_at IS NOT NULL AND julianday(l.availability_expires_at)>julianday('now') WHERE l.id IS NULL LIMIT 500").all();
    const stale = (indexed.results || []).filter(item => item.vector_id);
    for (let offset = 0; offset < stale.length; offset += 100) {
      const batch = stale.slice(offset, offset + 100);
      await env.VECTORIZE.deleteByIds(batch.map(item => String(item.vector_id)));
      await env.DB.batch(batch.map(item => env.DB.prepare(
        "DELETE FROM pp_semantic_vector_index WHERE listing_id=? AND vector_id=?"
      ).bind(item.listing_id, item.vector_id)));
    }
    return true;
  } catch {
    console.warn("VECTORIZE_STALE_VECTOR_CLEANUP_UNAVAILABLE");
    return false;
  }
}

export async function vectorizeSemanticScores(env, listings, vectors) {
  if (!env.VECTORIZE || !Array.isArray(listings) || !Array.isArray(vectors) ||
      vectors.length !== listings.length + 1 || !listings.length || listings.length > 30) return null;
  const records = listings.map((listing, index) => ({
    id: "listing-" + String(listing.id).slice(0, 56),
    values: vectors[index + 1],
    namespace: "approved-listings",
    metadata: { listingId: String(listing.id), updatedAt: String(listing.updated_at || "") }
  }));
  if (records.some(record => !record.id || !Array.isArray(record.values) || record.values.length !== 256)) return null;
  try {
    if (typeof env.VECTORIZE.getByIds !== "function") return null;
    let existing;
    try {
      const response = await env.VECTORIZE.getByIds(records.map(record => record.id));
      existing = Array.isArray(response) ? response : Array.isArray(response?.vectors) ? response.vectors : [];
    } catch {
      return null;
    }
    const existingById = new Map(existing.map(vector => [vector.id, vector]));
    const changed = records.filter(record => {
      const current = existingById.get(record.id);
      return !current || String(current.metadata?.updatedAt || "") !== record.metadata.updatedAt;
    });
    let needsTracking = [];
    if (env.DB) {
      if (typeof env.DB.prepare !== "function") return null;
      try {
        const placeholders = records.map(() => "?").join(",");
        const trackedResult = await env.DB.prepare(
          "SELECT listing_id,vector_id,updated_at FROM pp_semantic_vector_index WHERE listing_id IN (" + placeholders + ")"
        ).bind(...records.map(record => record.metadata.listingId)).all();
        const tracked = new Map((trackedResult.results || []).map(row => [String(row.listing_id), row]));
        needsTracking = records.filter(record => {
          const row = tracked.get(record.metadata.listingId);
          return !row || String(row.vector_id) !== record.id || String(row.updated_at || "") !== record.metadata.updatedAt;
        });
      } catch {
        return null;
      }
    }
    if (changed.length) await env.VECTORIZE.upsert(changed);
    if (needsTracking.length && env.DB?.batch) {
      await env.DB.batch(needsTracking.map(record => env.DB.prepare(
        "INSERT INTO pp_semantic_vector_index(listing_id,vector_id,updated_at) VALUES(?,?,?) ON CONFLICT(listing_id) DO UPDATE SET vector_id=excluded.vector_id,updated_at=excluded.updated_at,indexed_at=CURRENT_TIMESTAMP"
      ).bind(record.metadata.listingId, record.id, record.metadata.updatedAt)));
    }
    const result = await env.VECTORIZE.query(vectors[0], {
      topK: listings.length,
      namespace: "approved-listings",
      returnMetadata: "all"
    });
    if (!Array.isArray(result?.matches) || !result.matches.length) return null;
    const byVectorId = new Map(records.map(record => [record.id, String(record.metadata.listingId)]));
    const scores = new Map();
    for (const match of result.matches) {
      const listingId = byVectorId.get(match?.id);
      const score = Number(match?.score);
      if (listingId && Number.isFinite(score)) scores.set(listingId, Math.max(0, Math.min(1, score)));
    }
    return scores.size ? scores : null;
  } catch {
    console.warn("VECTORIZE_MATCH_UNAVAILABLE");
    return null;
  }
}
const baseHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-XSS-Protection": "0",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Vary": "Origin"
};
const response = (request, body, status = 200) => {
  const headers = new Headers(baseHeaders);
  const origin = request.headers.get("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
};
const E = new TextEncoder();
const H = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", E.encode(value))), x => x.toString(16).padStart(2, "0")).join("");
const R = size => { const bytes = new Uint8Array(size); crypto.getRandomValues(bytes); return Array.from(bytes, x => x.toString(16).padStart(2, "0")).join(""); };
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", E.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: E.encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits), x => x.toString(16).padStart(2, "0")).join("");
}
export async function sendTransactionalEmail(env, { to, subject, text }, fetcher = fetch) {
  if (!env.GMAIL_BRIDGE_URL || !env.GMAIL_BRIDGE_SECRET) return { ok: false, reason: "bridge_unavailable" };
  let bridgeUrl;
  try {
    bridgeUrl = new URL(env.GMAIL_BRIDGE_URL);
    if (bridgeUrl.protocol !== "https:" || !bridgeUrl.pathname.endsWith("/exec")) return { ok: false, reason: "invalid_bridge_url" };
  } catch {
    return { ok: false, reason: "invalid_bridge_url" };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const result = await fetcher(bridgeUrl.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send", secret: env.GMAIL_BRIDGE_SECRET, to, subject, text }),
      redirect: "follow",
      signal: controller.signal
    });
    const payload = await result.json().catch(() => null);
    return result.ok && payload?.ok === true && payload?.accepted === true
      ? { ok: true }
      : { ok: false, reason: typeof payload?.error === "string" ? payload.error : "bridge_rejected" };
  } catch (error) {
    console.error("AUTH_EMAIL_SEND_FAILED", String(error?.message || error || "unknown").slice(0, 120));
    return { ok: false, reason: "bridge_unreachable" };
  } finally {
    clearTimeout(timeout);
  }
}
export function authActionLink(token, purpose) {
  const action = purpose === "verify_email" ? "verify" : "reset";
  return "https://pinkqueenplus-ads-global.pages.dev/?" + action + "=" + encodeURIComponent(token) + "#account";
}

async function issueAuthEmailToken(env, user, purpose) {
  const token = R(32);
  const expiresAt = new Date(Date.now() + (purpose === "verify_email" ? 86400000 : 1800000)).toISOString();
  await env.DB.prepare("UPDATE pp_auth_tokens SET used_at=CURRENT_TIMESTAMP WHERE user_id=? AND purpose=? AND used_at IS NULL").bind(user.id, purpose).run();
  await env.DB.prepare("INSERT INTO pp_auth_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?,?,?)").bind(await H(token), user.id, purpose, expiresAt).run();
  const link = authActionLink(token, purpose);
  const subject = purpose === "verify_email" ? "Verify your PinkQueenPlus Ads email" : "Reset your PinkQueenPlus Ads password";
  const text = purpose === "verify_email"
    ? "Hello "+user.display_name+",\n\nVerify your email address to activate your PinkQueenPlus Ads account:\n"+link+"\n\nThis link expires in 24 hours. If you did not create this account, you can ignore this message.\n\nPinkQueenPlus Ads"
    : "Hello "+user.display_name+",\n\nUse this link to reset your PinkQueenPlus Ads password:\n"+link+"\n\nThis link expires in 30 minutes. If you did not request a reset, you can ignore this message.\n\nPinkQueenPlus Ads";
  const delivery = await sendTransactionalEmail(env, { to: user.email, subject, text });
  return { sent: delivery.ok };
}
async function userFor(request, env) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || token.length > 200) return null;
  return env.DB.prepare("SELECT u.id,u.email,u.display_name,u.role FROM pp_sessions s JOIN pp_users u ON u.id=s.user_id WHERE s.token_hash=? AND julianday(s.expires_at)>julianday('now') AND u.status='active' AND u.email_verified_at IS NOT NULL").bind(await H(token)).first();
}
const validText = (value, max) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
async function limited(request, env, route, maximum = 10) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = await H(ip + ":" + route);
  const now = Math.floor(Date.now() / 1000);
  let row;
  try {
    row = await env.DB.prepare("INSERT INTO pp_rate_limits(key,count,window_start) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END,window_start=CASE WHEN window_start<=? THEN ? ELSE window_start END RETURNING count").bind(key, now, now - 900, now - 900, now).first();
  } catch (error) {
    console.error("RATE_LIMIT_STORE_UNAVAILABLE", JSON.stringify({ route, detail: String(error?.message || error || "unknown").slice(0,160) }));
    throw new Error("RATE_LIMIT_UNAVAILABLE");
  }
  return !!row && row.count <= maximum;
}
async function jsonBody(request) {
  if (!(request.headers.get("Content-Type") || "").toLowerCase().includes("application/json")) throw new Error("JSON_REQUIRED");
  return request.json();
}

const HIVE_BATCH_SIZE = 20;
const HIVE_QUEUE_SOFT_LIMIT = 80;
const HIVE_LEASE_SECONDS = 120;
async function hiveQueueDepth(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_hive_tasks WHERE status='queued'").first();
  return Number(row?.count || 0);
}
const HIVE_LOGICAL_CAPACITY = 1000000;

async function hiveAgentResult(env, kind, geoId = null, siteKey = null) {
  if (kind === "api_health") {
    const r = await env.DB.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name LIKE 'pp_%'").first();
    return { check: kind, status: r && r.count >= 10 ? "ok" : "warning", applicationTables: r?.count || 0 };
  }
  if (kind === "publisher_supply") {
    const r = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active, COUNT(DISTINCT country) AS countries FROM pp_listings").first();
    return { check: kind, status: (r?.active || 0) > 0 ? "ok" : "needs_attention", totalListings: r?.total || 0, activeListings: r?.active || 0, countries: r?.countries || 0, recommendation: (r?.active || 0) === 0 ? "Recruit and approve the first genuine publishers; do not fabricate listings." : "Review supply by country and category." };
  }
  if (kind === "member_growth") {
    const r = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN role IN ('publisher','both') THEN 1 ELSE 0 END) AS publishers, SUM(CASE WHEN role IN ('advertiser','both') THEN 1 ELSE 0 END) AS advertisers FROM pp_users WHERE status='active'").first();
    return { check: kind, status: "ok", activeMembers: r?.total || 0, publisherAccounts: r?.publishers || 0, advertiserAccounts: r?.advertisers || 0 };
  }
  if (kind === "campaign_activity") {
    const r = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('proposed','accepted','active') THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed FROM pp_campaigns").first();
    return { check: kind, status: "ok", campaigns: r?.total || 0, openCampaigns: r?.open || 0, completedCampaigns: r?.completed || 0 };
  }
  if (kind === "trust_queue") {
    const listings = await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_listings WHERE status='pending'").first();
    const reports = await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_reports WHERE status='open'").first();
    return { check: kind, status: "ok", pendingListings: listings?.count || 0, openReports: reports?.count || 0, recommendation: "Human moderation remains required; agents must not approve or reject listings." };
  }


  if (kind === "ai_quality_factor_scan") {
    const agent = await env.DB.prepare("SELECT agent_id,scope_key,factor_key,title,check_mode,priority FROM pp_hive_ai_quality_agents WHERE agent_id=? AND status='active'").bind(siteKey).first();
    if (!agent) throw new Error("AI_QUALITY_AGENT_NOT_FOUND");
    let evidence = null, status = "needs_code_review", recommendation = "Collect direct evidence from the production site and add a regression test before changing code.";
    if (agent.factor_key === "api_health") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name LIKE 'pp_%'").first(); evidence = { applicationTables: x?.n || 0 }; status = (x?.n || 0) >= 10 ? "pass" : "needs_attention"; recommendation = status === "pass" ? "Core application tables are present." : "Inspect missing application tables and migrations.";
    } else if (agent.factor_key === "publisher_supply") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active FROM pp_listings").first(); evidence = { total: x?.total || 0, active: x?.active || 0 }; status = (x?.active || 0) > 0 ? "pass" : "needs_attention"; recommendation = status === "pass" ? "Review listing quality and geographic coverage." : "Acquire genuine publisher listings; never fabricate inventory.";
    } else if (agent.factor_key === "authentication_sessions") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS active FROM pp_sessions WHERE julianday(expires_at)>julianday('now')").first(); evidence = { activeSessions: x?.active || 0 }; status = "observed"; recommendation = "Verify expiry, revocation, secure token storage and account recovery with automated tests.";
    } else if (agent.factor_key === "moderation_queue") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS pending FROM pp_listings WHERE status='pending'").first(); evidence = { pendingListings: x?.pending || 0 }; status = "observed"; recommendation = "Keep human approval for listing publication and measure moderation response time.";
    } else if (agent.factor_key === "task_queue_health") {
      const x = await env.DB.prepare("SELECT status,COUNT(*) AS n FROM pp_hive_tasks GROUP BY status").all(); evidence = { taskStatuses: x.results || [] }; status = "observed"; recommendation = "Alert on stale running tasks, retry storms and growing queued-task age.";
    } else if (agent.factor_key === "database_connectivity") {
      const x = await env.DB.prepare("SELECT 1 AS connected").first(); evidence = { connected: x?.connected === 1 }; status = evidence.connected ? "pass" : "needs_attention"; recommendation = evidence.connected ? "D1 query succeeded during this check." : "Investigate the production D1 connection.";
    } else if (agent.factor_key === "audit_trail") {
      const x = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM pp_audit_events) AS adminEvents,(SELECT COUNT(*) FROM pp_hive_events) AS hiveEvents").first(); evidence = { auditEvents: x?.adminEvents || 0, hiveEvents: x?.hiveEvents || 0 }; status = evidence.auditEvents + evidence.hiveEvents > 0 ? "observed" : "needs_attention"; recommendation = "Verify that all sensitive admin actions and agent task transitions create durable audit events.";
    } else if (agent.factor_key === "rate_limits") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS trackedKeys,COALESCE(MAX(count),0) AS highestWindowCount FROM pp_rate_limits").first(); evidence = { trackedKeys: x?.trackedKeys || 0, highestWindowCount: x?.highestWindowCount || 0, windowSeconds: 900 }; status = "observed"; recommendation = "Run endpoint-level abuse tests; stored counters alone do not prove every route is correctly protected.";
    } else if (agent.factor_key === "retry_policy") {
      const x = await env.DB.prepare("SELECT SUM(CASE WHEN attempts>0 THEN 1 ELSE 0 END) AS retried,SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,COALESCE(MAX(attempts),0) AS maxAttempts FROM pp_hive_tasks").first(); evidence = { retried: x?.retried || 0, failed: x?.failed || 0, maxAttempts: x?.maxAttempts || 0 }; status = (x?.failed || 0) > 0 ? "needs_attention" : "observed"; recommendation = "Test retry backoff, lease expiry and terminal failure handling under forced transient errors.";
    } else if (agent.factor_key === "error_handling") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS failedTasks,COUNT(DISTINCT error_code) AS errorTypes FROM pp_hive_tasks WHERE status='failed'").first(); evidence = { failedTasks: x?.failedTasks || 0, errorTypes: x?.errorTypes || 0 }; status = (x?.failedTasks || 0) > 0 ? "needs_attention" : "observed"; recommendation = "Exercise malformed input, D1 failures and external timeouts; confirm safe public errors and actionable private diagnostics.";
    } else if (agent.factor_key === "observability") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS events,MAX(created_at) AS latestEvent FROM pp_hive_events").first(); evidence = { events: x?.events || 0, latestEvent: x?.latestEvent || null }; status = (x?.events || 0) > 0 ? "observed" : "needs_attention"; recommendation = "Verify event freshness, trace correlation and alert delivery; event storage alone is not full observability.";
    } else if (agent.factor_key === "listing_quality") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS active,SUM(CASE WHEN trim(title)='' OR trim(description)='' OR trim(category)='' OR trim(country)='' THEN 1 ELSE 0 END) AS incomplete FROM pp_listings WHERE status='active'").first(); evidence = { activeListings: x?.active || 0, incompleteListings: x?.incomplete || 0 }; status = (x?.active || 0) === 0 || (x?.incomplete || 0) > 0 ? "needs_attention" : "pass"; recommendation = (x?.active || 0) === 0 ? "No approved publisher inventory exists; recruit genuine publishers and review submissions." : "Review completeness, evidence quality and policy compliance of approved listings.";
    } else if (agent.factor_key === "advertiser_demand") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS advertisers FROM pp_users WHERE status='active' AND role IN ('advertiser','both')").first(); evidence = { activeAdvertiserAccounts: x?.advertisers || 0 }; status = (x?.advertisers || 0) > 0 ? "observed" : "needs_attention"; recommendation = "Measure genuine advertiser signups and qualified campaign enquiries; do not fabricate demand.";
    } else if (agent.factor_key === "category_coverage") {
      const x = await env.DB.prepare("SELECT COUNT(DISTINCT category) AS categories,COUNT(*) AS listings FROM pp_listings WHERE status='active'").first(); evidence = { activeCategories: x?.categories || 0, activeListings: x?.listings || 0 }; status = (x?.categories || 0) > 0 ? "observed" : "needs_attention"; recommendation = "Assess category coverage from approved publisher inventory and identify genuine gaps.";
    } else if (agent.factor_key === "geographic_coverage") {
      const x = await env.DB.prepare("SELECT COUNT(DISTINCT country_code) AS mappedCountries FROM pp_hive_geo_units WHERE level='country' AND active=1").first(); const y = await env.DB.prepare("SELECT COUNT(DISTINCT country) AS listingCountries FROM pp_listings WHERE status='active'").first(); evidence = { mappedCountries: x?.mappedCountries || 0, countriesWithActiveListings: y?.listingCountries || 0 }; status = (y?.listingCountries || 0) > 0 ? "observed" : "needs_attention"; recommendation = "Geography reference data is not the same as marketplace supply; recruit real publishers across countries.";
    } else if (agent.factor_key === "language_coverage") {
      const x = await env.DB.prepare("SELECT COUNT(DISTINCT language) AS languages FROM pp_listings WHERE status='active' AND language IS NOT NULL AND trim(language)<>''").first(); evidence = { activeListingLanguages: x?.languages || 0 }; status = (x?.languages || 0) > 0 ? "observed" : "needs_attention"; recommendation = "Collect publisher-declared languages and test translated critical user journeys with human reviewers.";
    } else if (agent.factor_key === "conversion_tracking") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS links,COALESCE(SUM(click_count),0) AS clicks FROM pp_tracking_links").first(); evidence = { trackingLinks: x?.links || 0, trackedClicks: x?.clicks || 0 }; status = "observed"; recommendation = "Validate attribution and consent behavior with a real test campaign before using these figures for decisions.";
    } else if (agent.factor_key === "feedback_loop") {
      const x = await env.DB.prepare("SELECT COUNT(*) AS reviews FROM pp_campaign_reviews").first(); const y = await env.DB.prepare("SELECT COUNT(*) AS campaignsWithFeedback FROM pp_campaigns WHERE advertiser_feedback IS NOT NULL OR publisher_report IS NOT NULL").first(); evidence = { reviews: x?.reviews || 0, campaignsWithFeedback: y?.campaignsWithFeedback || 0 }; status = (x?.reviews || 0) + (y?.campaignsWithFeedback || 0) > 0 ? "observed" : "needs_attention"; recommendation = "Collect feedback only after genuine campaign interactions; never manufacture ratings or testimonials.";
    } else {
      const externalChecks = {
        mobile_layout: ["Run responsive layout checks across narrow, standard and wide viewports, including overflow, touch target size, sticky elements and orientation changes.", "Verify key advertiser and publisher journeys on real Android and iOS devices; record screenshots and repeatable browser evidence."],
        authorization_boundaries: ["Attempt cross-account and unauthenticated access against every admin and user endpoint; verify 401/403 responses and no data leakage.", "Run an API authorization matrix for guest, advertiser, publisher, both-role and admin accounts."],
        input_validation: ["Fuzz every public and admin input with oversized, malformed, Unicode, HTML and SQL-like payloads; verify schema rejection and safe errors.", "Run property-based tests for all JSON request validators and upload limits."],
        output_validation: ["Inspect all API and UI outputs for unsafe HTML, unescaped user content and sensitive-field leakage; run XSS regression tests.", "Verify response schemas and redact secrets from every public error path."],
        alerting: ["Trigger controlled API, queue and Worker failures and verify an alert reaches an owner with a traceable incident identifier.", "Verify alert routing, deduplication, escalation and recovery notifications."],
        latency: ["Run repeated production-like p50/p95/p99 latency measurements from multiple regions under documented load.", "Measure browser Core Web Vitals with repeated mobile and desktop runs; do not infer SLA from one smoke test."],
        throughput: ["Run a bounded load test with documented concurrency and request mix; record saturation, error rate and D1 consumption.", "Verify rate limiting and graceful degradation under expected peak load."],
        caching: ["Inspect Cache-Control, CDN cache keys, invalidation and authenticated-response isolation for every cacheable route.", "Test stale content behavior after listing updates and confirm private responses are never shared."],
        keyboard_access: ["Complete all advertiser and publisher journeys using keyboard only; verify visible focus, logical order, skip links, dialogs and escape behavior.", "Record a manual WCAG 2.2 AA keyboard review."],
        screen_reader: ["Test full registration, listing, search and reporting journeys with NVDA and VoiceOver; verify names, roles, states and announcements.", "Have a human accessibility reviewer inspect dynamic loading and error messages."],
        color_contrast: ["Measure text, controls, focus rings, hover states, gradients and image overlays against WCAG AA ratios.", "Manually review contrast in all themes and responsive breakpoints."],
        navigation_clarity: ["Run task-based usability tests with first-time advertisers and publishers; measure whether each can find the correct first action.", "Verify all navigation links, breadcrumbs, current-page state and meaningful link names."],
        onboarding_completion: ["Complete advertiser and publisher onboarding with fresh non-admin accounts and measure drop-off at each step.", "Verify both-role users can switch tasks without losing progress."],
        form_friction: ["Submit every form with valid, invalid, missing, duplicate and boundary values on mobile and desktop.", "Measure completion and error recovery with real test accounts; ensure field errors are associated accessibly."],
        search_quality: ["Create a labelled test set of publisher listings and verify search relevance, empty states, typo handling and result stability.", "Compare search results against human-rated expected matches."],
        filter_quality: ["Test every filter independently and in combinations; verify result counts, reset behavior and URL/state consistency.", "Check that filtering never exposes pending, rejected or expired listings."],
        content_accuracy: ["Fact-check every public product claim, pricing statement, limitation and help article against the live implementation.", "Remove unverified performance promises, fabricated metrics and stale instructions."],
        trust_signals: ["Verify every trust badge, metric, verification label and testimonial against source evidence and an accountable owner.", "Test report, appeal and moderation transparency with real cases."],
        fraud_detection: ["Run a controlled abuse test set for duplicate listings, impersonation, link abuse and manipulated self-reported metrics.", "Review false-positive/false-negative rates with human moderators; do not auto-ban on unverified signals."],
        privacy_controls: ["Test account data export, deletion, session revocation and access boundaries with dedicated test accounts.", "Complete a privacy threat model and verify that precise location and sensitive attributes are not collected unnecessarily."],
        data_minimization: ["Trace personal data from forms through Worker, D1, logs and analytics; remove fields without a documented purpose.", "Verify public API responses never expose private account or moderation data."],
        consent_management: ["Test consent capture, withdrawal and downstream preference enforcement for each optional analytics or marketing integration.", "Verify no non-essential tracking occurs before valid consent where legally required."],
        retention_policy: ["Verify documented retention periods against actual D1 rows, logs, backups and deletion jobs.", "Test deletion and expiry with seeded records and retain only legally required audit evidence."],
        backup_recovery: ["Perform a documented restore drill from a recent backup into an isolated environment and compare row counts and integrity.", "Record recovery time and recovery point against a defined objective."],
        deployment_rollback: ["Deploy a known test release, verify health checks, then roll back to the prior version and confirm data compatibility.", "Document rollback owner, trigger and recovery verification."],
        cost_controls: ["Measure Worker requests, D1 reads/writes, scheduled executions and third-party usage against free-plan quotas.", "Test hard limits and safe degradation before any paid resource can incur charges."],
        localization_accuracy: ["Have native speakers review critical advertiser/publisher journeys, dates, currencies, pluralization and legal copy in each claimed language.", "Verify locale negotiation and fallback behavior with browser language settings."],
        seo_metadata: ["Validate title, description, canonical, robots, sitemap and social metadata for all public routes, not only the homepage.", "Check duplicate URL variants and rendered metadata after client-side navigation."],
        structured_data: ["Validate JSON-LD with Google's Rich Results Test and Schema.org validator; ensure every claim matches visible page content.", "Do not add ratings, reviews, offers or inventory counts without real supporting data."],
        canonical_sitemap: ["Fetch robots.txt and sitemap.xml; verify every canonical URL is indexable, returns 200 and is present exactly once.", "Check redirects, trailing-slash variants and noindex/disallow conflicts."],
        asset_optimization: ["Measure image/font/script transfer sizes, responsive sources, compression, caching and Core Web Vitals across representative devices.", "Verify lazy loading does not hide above-the-fold content or delay primary interactions."],
        regression_testing: ["Run the full automated suite after every production change and add a regression test for each verified defect.", "Include API, browser, migration and role-based acceptance coverage."]
      };
      const contract = externalChecks[agent.factor_key];
      status = "needs_external_probe";
      evidence = { sourceChecked: "D1 production evidence", limitation: "Database evidence alone cannot establish this factor.", requiredValidation: contract?.[0] || "Perform a factor-specific test against the live site and document reproducible evidence.", followUpValidation: contract?.[1] || null };
      recommendation = contract?.[0] || "This factor remains blocked pending external evidence; do not mark it pass from database metadata alone.";
    }
    const result = { check: "ai_quality_factor_scan", agentId: agent.agent_id, scope: agent.scope_key, factor: agent.factor_key, title: agent.title, status, evidence, recommendation, automationBoundary: "This micro-agent audits and recommends. Code changes require tests and a reviewed pull request; no production mutation is performed by this check." };
    await env.DB.prepare("UPDATE pp_hive_ai_quality_agents SET last_run=?,next_run=?,last_result_json=?,last_status=?,updated_at=CURRENT_TIMESTAMP WHERE agent_id=?").bind(Math.floor(Date.now()/1000),Math.floor(Date.now()/1000)+86400,JSON.stringify(result),status,agent.agent_id).run();
    if (status === "needs_attention") {
      const severity = agent.priority >= 95 ? "high" : agent.priority >= 80 ? "medium" : "low";
      await env.DB.prepare("INSERT INTO pp_hive_ai_quality_findings(finding_id,agent_id,severity,status,evidence_json,recommendation) SELECT ?,?,?,'open',?,? WHERE NOT EXISTS (SELECT 1 FROM pp_hive_ai_quality_findings WHERE agent_id=? AND status='open' AND recommendation=?)").bind(R(16),agent.agent_id,severity,JSON.stringify(evidence),recommendation,agent.agent_id,recommendation).run();
    }
    return result;
  }

  if (kind === "site_needs_scan") {
    if (!siteKey) throw new Error("SITE_KEY_REQUIRED");
    const site = await env.DB.prepare("SELECT site_key,domain,country,language,category,media_format,audience_description,listing_count,source_listing_id FROM pp_hive_site_agents WHERE site_key=?").bind(siteKey).first();
    if (!site) throw new Error("SITE_AGENT_NOT_FOUND");
    const language = String(site.language || "").trim();
    const category = String(site.category || "").trim();
    const format = String(site.media_format || "").trim();
    const audience = String(site.audience_description || "").trim();
    const advertiserCategories = category ? [category] : [];
    const recommendedFormats = format ? [format] : ["Native placement", "Contextual display", "Sponsored content (publisher review required)"];
    const safeguards = [
      "Use the publisher-declared language; request a human translation review for other languages.",
      "Review local advertising law and platform rules before launch.",
      "Check cultural references and claims with a qualified local reviewer; do not stereotype audiences.",
      "Do not infer sensitive personal traits or target individuals using sensitive attributes.",
      "Confirm placement availability, creative requirements and audience fit directly with the publisher."
    ];
    const gaps = [];
    if (!language) gaps.push("declared_language");
    if (!category) gaps.push("site_category");
    if (!audience) gaps.push("publisher_audience_context");
    if (!format) gaps.push("available_ad_formats");
    const result = {
      check: kind, siteKey: site.site_key, domain: site.domain,
      context: { country: site.country || null, language: language || null, category: category || null, mediaFormat: format || null, audienceDescription: audience || null },
      listingCount: site.listing_count || 1,
      advertiserCategoryMatches: advertiserCategories,
      recommendedAdFormats: recommendedFormats,
      localizationGuidance: language ? "Prepare creative in the publisher-declared language and obtain local review." : "Ask the publisher to declare the primary audience language before recommending localized creative.",
      culturalSafety: "Use declared context and human review; no demographic or cultural stereotypes.",
      safeguards, missingInformation: gaps,
      status: gaps.length ? "needs_more_context" : "ready_for_human_review",
      automationBoundary: "Recommendations only. No ad is created, sent, approved or published automatically."
    };
    await env.DB.prepare("UPDATE pp_hive_site_agents SET last_result_json=?,last_run=?,next_run=?,status='active',updated_at=CURRENT_TIMESTAMP WHERE site_key=?").bind(JSON.stringify(result), Math.floor(Date.now()/1000), Math.floor(Date.now()/1000)+86400, siteKey).run();
    return result;
  }

  if (kind === "geo_market_scan") {
    if (!geoId) throw new Error("GEO_ID_REQUIRED");
    const unit = await env.DB.prepare("SELECT geo_id,level,name,country_code,source,source_ref FROM pp_hive_geo_units WHERE geo_id=? AND active=1").bind(geoId).first();
    if (!unit) throw new Error("GEO_UNIT_NOT_FOUND");
    let supply = null;
    let precision = "not_available";
    if (unit.level === "country") {
      supply = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active FROM pp_listings WHERE lower(country)=lower(?) OR lower(country)=lower(?)").bind(unit.name,unit.country_code).first();
      precision = "country";
    } else if (unit.level === "city") {
      const country = await env.DB.prepare("SELECT name FROM pp_hive_geo_units WHERE geo_id=?").bind("country:"+unit.country_code).first();
      supply = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active FROM pp_listings WHERE lower(city)=lower(?) AND lower(country)=lower(?)").bind(unit.name,country?.name || unit.country_code).first();
      precision = "city_and_country";
    } else {
      const country = await env.DB.prepare("SELECT name FROM pp_hive_geo_units WHERE geo_id=?").bind("country:"+unit.country_code).first();
      supply = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active FROM pp_listings WHERE lower(country)=lower(?) OR lower(country)=lower(?)").bind(country?.name || unit.country_code,unit.country_code).first();
      precision = "country_context_only";
    }
    return {check:kind,geoId:unit.geo_id,level:unit.level,name:unit.name,countryCode:unit.country_code,source:unit.source,sourceRef:unit.source_ref,listingSupply:{total:supply?.total||0,active:supply?.active||0},locationPrecision:precision,status:precision==="not_available"?"needs_location_data":((supply?.active||0)>0?"ok":"needs_attention"),recommendation:precision==="country_context_only"?"Collect verified administrative-area fields before reporting province/district/neighborhood-level supply.":((supply?.active||0)===0?"Recruit genuine publishers for this area; never fabricate listings.":"Review genuine publisher coverage and listing quality.")};
  }

  throw new Error("UNKNOWN_HIVE_AGENT");
}


const QUALITY_HANDOFF_STAGE_FACTORS = Object.freeze({evidence_review:"audit_trail",independent_verification:"output_validation",root_cause:"error_handling",remediation_proposal:"deployment_rollback",test_design:"regression_testing",independent_review:"privacy_controls",report:"observability"});
const QUALITY_HANDOFF_PILOT_FACTORS = new Set(["api_health","database_connectivity","task_queue_health","retry_policy","error_handling","observability","rate_limits","authentication_sessions","authorization_boundaries","input_validation","output_validation","latency","throughput","caching","asset_optimization","regression_testing","cost_controls","backup_recovery","deployment_rollback","audit_trail"]);
const QUALITY_HANDOFF_STAGES = Object.keys(QUALITY_HANDOFF_STAGE_FACTORS);
const QUALITY_HANDOFF_TEST_PLANS = Object.freeze({
  api_health:["GET /health returns 200","Worker returns database=connected","Repeat from a second region and record timestamp."],
  database_connectivity:["Run SELECT 1 through the Worker D1 binding","Force an isolated test failure and verify fail-closed behavior","Record request ID and error class without secrets."],
  task_queue_health:["Compare queued/running/done/failed counts","Detect tasks older than the lease window","Verify a completed predecessor releases only one successor."],
  retry_policy:["Inject a controlled transient failure in staging","Verify bounded exponential backoff and max attempts","Confirm terminal failure is visible and not silently retried."],
  error_handling:["Submit malformed JSON and boundary-sized inputs","Simulate D1 timeout in staging","Verify safe client errors and private diagnostic correlation."],
  observability:["Trace one task from enqueue through completion","Verify event IDs and timestamps correlate","Check alert delivery separately; stored events alone are not alerting."],
  rate_limits:["Repeat a permitted test request to the documented limit","Verify the next request is throttled","Confirm counters expire and do not leak across users."],
  authentication_sessions:["Test valid, expired, revoked and logged-out sessions","Verify unauthenticated access returns 401","Check session revocation after password/security changes."],
  authorization_boundaries:["Test guest, advertiser, publisher and admin roles","Attempt cross-account object access","Verify forbidden access returns 403 without data leakage."],
  input_validation:["Test missing, malformed, oversized and Unicode payloads","Verify invalid fields are rejected before writes","Check safe error messages."],
  output_validation:["Render untrusted text containing HTML/script-like strings","Verify response schema and sensitive-field redaction","Check UI uses text-safe rendering."],
  latency:["Measure p50/p95/p99 over repeated mobile and desktop runs","Record region, payload size and cache state","Compare only with a documented baseline."],
  throughput:["Run a bounded staging load test with fixed concurrency","Record error rate, queue age and D1 usage","Stop before quota or service thresholds are approached."],
  caching:["Inspect Cache-Control on public and authenticated responses","Verify private responses are not shared","Test invalidation after a listing update."],
  asset_optimization:["Measure transfer sizes and compression on mobile","Check responsive image sources and lazy loading","Record repeatable Core Web Vitals."],
  regression_testing:["Run the full CI suite after a proposed fix","Add a test reproducing the original defect","Verify API, browser and migration compatibility."],
  cost_controls:["Measure D1 reads/writes and Worker invocations per cycle","Verify bounded batch size and cooldowns","Stop scheduling when configured quota guard is reached."],
  backup_recovery:["Restore a recent backup into an isolated database","Compare row counts and foreign-key integrity","Record recovery time and missing data."],
  deployment_rollback:["Deploy a non-production test version","Verify health and compatibility","Rollback and confirm prior version recovers."],
  audit_trail:["Perform a controlled admin action in staging","Verify actor, action, target and timestamp are recorded","Check sensitive values are not stored in audit payloads."]
});
async function enqueueQualityHandoff(env, sourceResult) {
  if (!sourceResult || sourceResult.scope !== "reliability" || !QUALITY_HANDOFF_PILOT_FACTORS.has(sourceResult.factor)) return null;
  const now=Math.floor(Date.now()/1000), day=Math.floor(now/86400), workflowId=("wf:"+sourceResult.agentId+":"+day).slice(0,160);
  const assignees=Object.fromEntries(QUALITY_HANDOFF_STAGES.map(stage=>[stage,"ai-quality:reliability:"+QUALITY_HANDOFF_STAGE_FACTORS[stage]]));
  const assigneeFactors=Object.values(QUALITY_HANDOFF_STAGE_FACTORS);
  const assigneeCheck=await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_hive_ai_quality_agents WHERE scope_key='reliability' AND status='active' AND factor_key IN (?,?,?,?,?,?,?)").bind(...assigneeFactors).first();
  if((assigneeCheck?.count||0)!==7) throw new Error("QUALITY_HANDOFF_AGENT_REGISTRY_INCOMPLETE");
  await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_workflow_runs(workflow_id,source_agent_id,scope_key,factor_key,status,input_evidence_json) VALUES(?,?,?,?,'queued',?)").bind(workflowId,sourceResult.agentId,sourceResult.scope,sourceResult.factor,JSON.stringify(sourceResult)).run();
  for(let i=0;i<QUALITY_HANDOFF_STAGES.length;i++){
    const stage=QUALITY_HANDOFF_STAGES[i],taskId=workflowId+":"+stage;
    await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_workflow_tasks(workflow_task_id,workflow_id,stage_key,sequence_no,assigned_agent_id,depends_on_json,status,input_json,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?)").bind(taskId,workflowId,stage,i+1,assignees[stage],JSON.stringify(i?[workflowId+":"+QUALITY_HANDOFF_STAGES[i-1]]:[]),i?"blocked":"queued",JSON.stringify({sourceAgentId:sourceResult.agentId,scopeKey:sourceResult.scope,factorKey:sourceResult.factor}),taskId).run();
  }
  const firstTaskId=workflowId+":"+QUALITY_HANDOFF_STAGES[0];
  await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_tasks(task_id,goal_id,agent_kind,site_key,priority,available_at) VALUES(?,?,?,?,?,?)").bind("handoff-"+firstTaskId,"hive-site-health-v1","ai_quality_handoff_stage",firstTaskId,160,now).run();
  await env.DB.prepare("INSERT INTO pp_hive_workflow_events(event_id,workflow_id,workflow_task_id,event_type,payload_json) VALUES(?,?,?,?,?)").bind(R(16),workflowId,firstTaskId,"workflow.created",JSON.stringify({sourceAgentId:sourceResult.agentId,stageCount:QUALITY_HANDOFF_STAGES.length,distinctAssignees:7})).run();
  return workflowId;
}
async function runQualityHandoffStage(env, workflowTaskId) {
  const task=await env.DB.prepare("SELECT t.workflow_task_id,t.workflow_id,t.stage_key,t.sequence_no,t.assigned_agent_id,t.depends_on_json,r.input_evidence_json,r.source_agent_id,r.factor_key,r.scope_key FROM pp_hive_workflow_tasks t JOIN pp_hive_workflow_runs r ON r.workflow_id=t.workflow_id WHERE t.workflow_task_id=?").bind(workflowTaskId).first();
  if(!task) throw new Error("QUALITY_HANDOFF_TASK_NOT_FOUND");
  const dependencies=JSON.parse(task.depends_on_json||"[]");
  for(const depId of dependencies){const dep=await env.DB.prepare("SELECT status,output_json FROM pp_hive_workflow_tasks WHERE workflow_task_id=?").bind(depId).first();if(!dep||dep.status!=="completed"||!dep.output_json)throw new Error("QUALITY_HANDOFF_DEPENDENCY_BLOCKED");}
  await env.DB.prepare("UPDATE pp_hive_workflow_tasks SET status='running',attempts=attempts+1,updated_at=CURRENT_TIMESTAMP WHERE workflow_task_id=? AND status IN ('queued','running')").bind(workflowTaskId).run();
  const source=JSON.parse(task.input_evidence_json);
  const predecessorOutput=dependencies.length?JSON.parse((await env.DB.prepare("SELECT output_json FROM pp_hive_workflow_tasks WHERE workflow_task_id=?").bind(dependencies[0]).first()).output_json):null;
  const stageAgent=await env.DB.prepare("SELECT factor_key,status FROM pp_hive_ai_quality_agents WHERE agent_id=? AND status='active'").bind(task.assigned_agent_id).first();
  if(!stageAgent || stageAgent.factor_key!==QUALITY_HANDOFF_STAGE_FACTORS[task.stage_key]) throw new Error("QUALITY_HANDOFF_ASSIGNEE_MISMATCH");
  const sourceStatus=source.status||"unknown";
  let verdict="reviewed",detail="",recommendation=source.recommendation||"Collect more evidence before making changes.";
  if(task.stage_key==="evidence_review"){verdict=source.evidence&&typeof source.evidence==="object"?"evidence_present":"evidence_incomplete";detail="Source evidence structure checked; this does not establish an external browser or device test.";}
  else if(task.stage_key==="independent_verification"){verdict=sourceStatus==="needs_external_probe"?"schema_checked_external_probe_still_required":source.evidence&&typeof source.evidence==="object"?"source_evidence_schema_checked":"source_evidence_incomplete";detail="The output-validation specialist checked the source result structure and allowed status; it did not independently reproduce external browser/device evidence.";}
  else if(task.stage_key==="root_cause"){verdict=sourceStatus==="needs_attention"?"root_cause_candidate":sourceStatus==="needs_external_probe"?"blocked_external_evidence":"no_confirmed_defect";detail=sourceStatus==="needs_attention"?recommendation:sourceStatus==="needs_external_probe"?"Root cause cannot be confirmed until the required external probe is supplied.":"No defect is asserted from observational or pass evidence alone.";}
  else if(task.stage_key==="remediation_proposal"){verdict=sourceStatus==="needs_attention"?"proposal_ready_for_human_review":"no_change_proposed";detail="Advisory proposal only; no source files, production settings, or user data are changed.";}
  else if(task.stage_key==="test_design"){verdict="test_plan_created";detail="A factor-specific regression plan was prepared; execution requires a controlled test environment."; }
  else if(task.stage_key==="independent_review"){verdict=sourceStatus==="pass"?"source_pass_claim_reviewed_not_externally_proven":"review_limited_no_automatic_pass";detail="The governance reviewer blocks unsupported pass claims and keeps external-probe requirements open.";}
  else if(task.stage_key==="report"){verdict=sourceStatus==="needs_external_probe"?"report_with_external_blocker":sourceStatus==="needs_attention"?"report_attention_required":sourceStatus==="pass"?"report_source_pass_unverified":"report_observation";detail="Workflow completed with evidence and limitations retained; production remediation still requires a reviewed PR and release approval.";}
  const output={stage:task.stage_key,agentId:task.assigned_agent_id,agentFactor:stageAgent.factor_key,verdict,sourceAgentId:task.source_agent_id,sourceFactor:task.factor_key,sourceStatus,sourceEvidence:source.evidence||null,predecessorOutput,testPlan:task.stage_key==="test_design"?(QUALITY_HANDOFF_TEST_PLANS[task.factor_key]||["Define reproducible input","Capture expected and actual output","Review evidence before closure"]):null,detail,recommendation,automationBoundary:"Audit and proposals only. No production code or marketplace records are modified."};
  const agentStatus=sourceStatus==="needs_attention"?"needs_attention":sourceStatus==="needs_external_probe"?"needs_external_probe":"observed";
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("UPDATE pp_hive_ai_quality_agents SET last_run=?,next_run=?,last_status=?,last_result_json=?,updated_at=CURRENT_TIMESTAMP WHERE agent_id=?").bind(now,now+86400,agentStatus,JSON.stringify({check:"quality_handoff_stage",...output}),task.assigned_agent_id).run();
  await env.DB.prepare("UPDATE pp_hive_workflow_tasks SET status='completed',output_json=?,evidence_refs_json=?,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE workflow_task_id=? AND status IN ('queued','running')").bind(JSON.stringify(output),JSON.stringify(["d1:quality-agent:"+task.source_agent_id,"d1:quality-agent:"+task.assigned_agent_id]),workflowTaskId).run();
  await env.DB.prepare("INSERT INTO pp_hive_workflow_events(event_id,workflow_id,workflow_task_id,event_type,payload_json) VALUES(?,?,?,?,?)").bind(R(16),task.workflow_id,workflowTaskId,"stage.completed",JSON.stringify({stage:task.stage_key,agentId:task.assigned_agent_id,verdict})).run();
  const next=await env.DB.prepare("SELECT workflow_task_id FROM pp_hive_workflow_tasks WHERE workflow_id=? AND sequence_no=? AND status='blocked'").bind(task.workflow_id,task.sequence_no+1).first();
  if(next){
    await env.DB.prepare("UPDATE pp_hive_workflow_tasks SET status='queued',updated_at=CURRENT_TIMESTAMP WHERE workflow_task_id=? AND status='blocked'").bind(next.workflow_task_id).run();
    await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_tasks(task_id,goal_id,agent_kind,site_key,priority,available_at) VALUES(?,?,?,?,?,?)").bind("handoff-"+next.workflow_task_id,"hive-site-health-v1","ai_quality_handoff_stage",next.workflow_task_id,160,Math.floor(Date.now()/1000)).run();
    await env.DB.prepare("UPDATE pp_hive_workflow_runs SET status='running',updated_at=CURRENT_TIMESTAMP WHERE workflow_id=?").bind(task.workflow_id).run();
  } else {
    await env.DB.prepare("UPDATE pp_hive_workflow_runs SET status='completed',summary_json=?,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE workflow_id=?").bind(JSON.stringify({finalVerdict:verdict,sourceStatus,completedStages:QUALITY_HANDOFF_STAGES.length}),task.workflow_id).run();
  }
  return output;
}
async function runHiveBatch(env, requestedLimit = HIVE_BATCH_SIZE) {
  const limit = Math.max(1, Math.min(HIVE_BATCH_SIZE, Number(requestedLimit) || HIVE_BATCH_SIZE));
  const now = Math.floor(Date.now() / 1000);
  const due = await env.DB.prepare("SELECT task_id,goal_id,agent_kind,geo_id,site_key,attempts,max_attempts FROM pp_hive_tasks WHERE status='queued' AND available_at<=? ORDER BY priority DESC,created_at ASC LIMIT ?").bind(now, limit).all();
  let completed = 0, failed = 0;
  for (const task of due.results || []) {
    const lease = now + HIVE_LEASE_SECONDS;
    const claim = await env.DB.prepare("UPDATE pp_hive_tasks SET status='running',attempts=attempts+1,locked_until=?,updated_at=CURRENT_TIMESTAMP WHERE task_id=? AND status='queued'").bind(lease, task.task_id).run();
    if (!claim.meta.changes) continue;
    try {
      const result = task.agent_kind === "ai_quality_handoff_stage" ? await runQualityHandoffStage(env, task.site_key) : await hiveAgentResult(env, task.agent_kind, task.geo_id, task.site_key);
      if (task.agent_kind === "ai_quality_factor_scan") await enqueueQualityHandoff(env, result);
      await env.DB.prepare("UPDATE pp_hive_tasks SET status='done',result_json=?,locked_until=NULL,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE task_id=? AND status='running'").bind(JSON.stringify(result), task.task_id).run();
      await env.DB.prepare("INSERT INTO pp_hive_events(event_id,task_id,goal_id,event_type,payload_json) VALUES(?,?,?,?,?)").bind(R(16),task.task_id,task.goal_id,"task.completed",JSON.stringify(result)).run();
      if (task.geo_id) await env.DB.prepare("UPDATE pp_hive_geo_agents SET status='active',last_run=?,next_run=?,updated_at=CURRENT_TIMESTAMP WHERE geo_id=?").bind(now,now+86400,task.geo_id).run();
      if (task.agent_kind === "ai_quality_factor_scan" && task.site_key) await env.DB.prepare("UPDATE pp_hive_ai_quality_agents SET status='active' WHERE agent_id=?").bind(task.site_key).run();
      completed++;
    } catch (error) {
      const terminal = task.attempts + 1 >= task.max_attempts;
      if (task.agent_kind === "ai_quality_handoff_stage" && task.site_key) {
        await env.DB.prepare("UPDATE pp_hive_workflow_tasks SET status=?,updated_at=CURRENT_TIMESTAMP WHERE workflow_task_id=?").bind(terminal ? "failed" : "queued",task.site_key).run();
        if (terminal) await env.DB.prepare("UPDATE pp_hive_workflow_runs SET status='failed',updated_at=CURRENT_TIMESTAMP WHERE workflow_id=(SELECT workflow_id FROM pp_hive_workflow_tasks WHERE workflow_task_id=?)").bind(task.site_key).run();
      }
      await env.DB.prepare("UPDATE pp_hive_tasks SET status=?,error_code=?,locked_until=NULL,available_at=?,updated_at=CURRENT_TIMESTAMP WHERE task_id=?").bind(terminal ? "failed" : "queued", "AGENT_CHECK_FAILED", now + Math.min(3600, 30 * Math.pow(2, task.attempts)), task.task_id).run();
      await env.DB.prepare("INSERT INTO pp_hive_events(event_id,task_id,goal_id,event_type,payload_json) VALUES(?,?,?,?,?)").bind(R(16),task.task_id,task.goal_id,"task.retry",JSON.stringify({ terminal, message: "Agent check failed; details withheld from public response." })).run();
      if (task.geo_id) await env.DB.prepare("UPDATE pp_hive_geo_agents SET status='active',next_run=?,updated_at=CURRENT_TIMESTAMP WHERE geo_id=?").bind(now+3600,task.geo_id).run();
      if (task.site_key) await env.DB.prepare("UPDATE pp_hive_site_agents SET status='active',next_run=?,updated_at=CURRENT_TIMESTAMP WHERE site_key=?").bind(now+3600,task.site_key).run();
      if (task.agent_kind === "ai_quality_factor_scan" && task.site_key) await env.DB.prepare("UPDATE pp_hive_ai_quality_agents SET status='active',next_run=?,updated_at=CURRENT_TIMESTAMP WHERE agent_id=?").bind(now+3600,task.site_key).run();
      failed++;
    }
  }
  await env.DB.prepare("UPDATE pp_hive_goals SET updated_at=CURRENT_TIMESTAMP WHERE goal_id='hive-site-health-v1'").run();
  return { processed: completed + failed, completed, failed, batchLimit: limit };
}


async function enqueueHiveCycle(env) {
  if (await hiveQueueDepth(env) >= HIVE_QUEUE_SOFT_LIMIT) return;
  const bucket = Math.floor(Date.now() / 60000);
  const agents = ["api_health","publisher_supply","member_growth","campaign_activity","trust_queue"];
  for (let i = 0; i < agents.length; i++) {
    await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_tasks(task_id,goal_id,agent_kind,priority,available_at) VALUES(?,?,?,?,?)")
      .bind("hive-" + agents[i] + "-" + bucket,"hive-site-health-v1",agents[i],100-i,bucket*60).run();
  }
  if (bucket % 1440 === 0) {
    await env.DB.prepare("DELETE FROM pp_hive_events WHERE created_at < datetime('now','-30 days')").run();
    await env.DB.prepare("DELETE FROM pp_hive_tasks WHERE status IN ('done','failed') AND completed_at < datetime('now','-30 days')").run();
  }
}



async function registerHiveSiteAgent(env, listing, enqueueTask = true) {
  if (!listing.website) return null;
  let domain;
  try {
    const url = new URL(listing.website);
    if (!["http:","https:"].includes(url.protocol)) return null;
    domain = url.hostname.toLowerCase().replace(/^www\./,"");
    if (!domain || domain.length > 253) return null;
  } catch { return null; }
  const now = Math.floor(Date.now()/1000);
  const existed = await env.DB.prepare("SELECT site_key FROM pp_hive_site_agents WHERE site_key=?").bind(domain).first();
  await env.DB.prepare("INSERT INTO pp_hive_site_agents(site_key,agent_id,domain,source_listing_id,country,language,category,media_format,audience_description,listing_count,status,next_run) VALUES(?,?,?,?,?,?,?,?,?,1,'active',?) ON CONFLICT(site_key) DO UPDATE SET source_listing_id=excluded.source_listing_id,country=COALESCE(pp_hive_site_agents.country,excluded.country),language=COALESCE(pp_hive_site_agents.language,excluded.language),category=COALESCE(pp_hive_site_agents.category,excluded.category),media_format=COALESCE(pp_hive_site_agents.media_format,excluded.media_format),audience_description=COALESCE(pp_hive_site_agents.audience_description,excluded.audience_description),listing_count=MAX(pp_hive_site_agents.listing_count,1),updated_at=CURRENT_TIMESTAMP")
    .bind(domain,"site-agent:"+domain,domain,listing.id,listing.country || null,listing.language || null,listing.category || null,listing.media_format || listing.mediaFormat || null,listing.audience_description || listing.audienceDescription || null,now).run();
  if (enqueueTask && !existed) {
    const taskId = "site-" + R(16);
    await env.DB.prepare("INSERT INTO pp_hive_tasks(task_id,goal_id,agent_kind,site_key,priority,available_at) VALUES(?,?,?,?,?,?)")
      .bind(taskId,"hive-site-health-v1","site_needs_scan",domain,110,now).run();
  }
  return domain;
}

async function enqueueHiveSiteCycle(env) {
  if (await hiveQueueDepth(env) >= HIVE_QUEUE_SOFT_LIMIT) return;
  const rows = await env.DB.prepare("SELECT id,website,country,language,category,media_format,audience_description FROM pp_listings WHERE status='active' AND website IS NOT NULL AND website<>'' ORDER BY created_at DESC LIMIT 50").all();
  for (const listing of rows.results || []) await registerHiveSiteAgent(env,listing,false);
  const now = Math.floor(Date.now()/1000);
  const due = await env.DB.prepare("SELECT site_key FROM pp_hive_site_agents WHERE status='active' AND next_run<=? ORDER BY next_run ASC,site_key ASC LIMIT 5").bind(now).all();
  for (const site of due.results || []) {
    await env.DB.prepare("INSERT INTO pp_hive_tasks(task_id,goal_id,agent_kind,site_key,priority,available_at) VALUES(?,?,?,?,?,?)")
      .bind("site-cycle-"+R(16),"hive-site-health-v1","site_needs_scan",site.site_key,100,now).run();
    await env.DB.prepare("UPDATE pp_hive_site_agents SET status='queued',next_run=? WHERE site_key=? AND status='active'").bind(now+86400,site.site_key).run();
  }
}

async function enqueueHiveQualityCycle(env) {
  if (await hiveQueueDepth(env) >= HIVE_QUEUE_SOFT_LIMIT) return;
  const now = Math.floor(Date.now()/1000);
  const remaining = await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_hive_ai_quality_agents WHERE status='active' AND last_run IS NULL").first();
  const batchLimit = (remaining?.count || 0) > 0 ? 15 : 5;
  const due = await env.DB.prepare("SELECT agent_id FROM pp_hive_ai_quality_agents WHERE status='active' AND next_run<=? ORDER BY CASE WHEN scope_key='reliability' AND factor_key IN ('api_health','database_connectivity','task_queue_health','retry_policy','error_handling','observability','rate_limits','authentication_sessions','authorization_boundaries','input_validation','output_validation','latency','throughput','caching','asset_optimization','regression_testing','cost_controls','backup_recovery','deployment_rollback','audit_trail') THEN 0 ELSE 1 END,priority DESC,next_run ASC,agent_id ASC LIMIT ?").bind(now,batchLimit).all();
  for (const agent of due.results || []) {
    const taskId = "quality-" + agent.agent_id + "-" + Math.floor(now/60);
    await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_tasks(task_id,goal_id,agent_kind,site_key,priority,available_at) VALUES(?,?,?,?,?,?)").bind(taskId,"hive-site-health-v1","ai_quality_factor_scan",agent.agent_id,150,now).run();
    await env.DB.prepare("UPDATE pp_hive_ai_quality_agents SET next_run=? WHERE agent_id=? AND status='active'").bind(now+86400,agent.agent_id).run();
  }
}

async function enqueueHiveGeoCycle(env) {
  if (await hiveQueueDepth(env) >= HIVE_QUEUE_SOFT_LIMIT) return;
  const now = Math.floor(Date.now()/1000);
  const due = await env.DB.prepare("SELECT agent_id,geo_id FROM pp_hive_geo_agents WHERE status='active' AND next_run<=? ORDER BY next_run ASC,agent_id ASC LIMIT 5").bind(now).all();
  for (const agent of due.results || []) {
    const taskId = "geo-" + agent.geo_id.replace(/[^a-zA-Z0-9_-]/g,"-") + "-" + Math.floor(now/60);
    await env.DB.prepare("INSERT OR IGNORE INTO pp_hive_tasks(task_id,goal_id,agent_kind,geo_id,priority,available_at) VALUES(?,?,?,?,?,?)").bind(taskId,"hive-site-health-v1","geo_market_scan",agent.geo_id,120,now).run();
    await env.DB.prepare("UPDATE pp_hive_geo_agents SET status='queued',next_run=?,updated_at=CURRENT_TIMESTAMP WHERE geo_id=? AND status='active'").bind(now+86400,agent.geo_id).run();
  }
}

const MODERATOR_COOKIE_NAME = "__Host-pp_admin_session";
async function moderatorSessionFor(request, env) {
  const header = request.headers.get("Cookie") || "";
  if (header.length > 8192) return null;
  let token = "";
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0 || part.slice(0,index).trim() !== MODERATOR_COOKIE_NAME) continue;
    if (token) return null;
    token = part.slice(index+1).trim();
  }
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  return env.DB.prepare(
    "SELECT u.id,u.email,u.display_name FROM pp_moderator_sessions s " +
    "JOIN pp_users u ON u.id=s.user_id " +
    "JOIN pp_moderator_access a ON a.user_id=u.id AND a.revoked_at IS NULL " +
    "JOIN pp_user_mfa m ON m.user_id=u.id AND m.enabled_at IS NOT NULL " +
    "WHERE s.token_hash=? AND s.revoked_at IS NULL AND julianday(s.expires_at)>julianday('now') " +
    "AND u.status='active' AND u.email_verified_at IS NOT NULL"
  ).bind(await H(token)).first();
}
async function hiveAdminAuthorized(request, env) {
  try {
    const config = await env.DB.prepare("SELECT key_hash FROM pp_admin_config WHERE id=1").first();
    const supplied = request.headers.get("X-Admin-Key") || "";
    return !!config && !!supplied && await H(supplied) === config.key_hash;
  } catch (error) {
    console.error("ADMIN_AUTH_CHECK_FAILED", JSON.stringify({ error: String(error?.message || error || "unknown").slice(0,200) }));
    throw error;
  }
}

export default {
  async scheduled(controller, env, ctx) {
    const stages = [enqueueHiveQualityCycle, enqueueHiveCycle, enqueueHiveGeoCycle, enqueueHiveSiteCycle];
    for (const stage of stages) {
      try { await stage(env); }
      catch (error) { console.error("hive scheduler stage failed:", stage.name); }
    }
    try { await runHiveBatch(env, HIVE_BATCH_SIZE); }
    catch (error) { console.error("hive batch failed"); }
    try { await runCampaignOperator(env, 6); }
    catch (error) { console.error("geographic campaign operator failed:", String(error?.message || error).slice(0,160)); }
    try { await runCampaignAiDrafts(env, 6); }
    catch (error) { console.error("campaign AI drafting failed:", String(error?.message || error).slice(0,160)); }
  },
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403, headers: { "Vary": "Origin", "X-Content-Type-Options": "nosniff" } });
    if (request.method === "OPTIONS") {
      const headers = new Headers(baseHeaders);
      if (origin) headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Max-Age", "600");
      return new Response(null, { status: 204, headers });
    }
    const path = new URL(request.url).pathname;
    try {
      if (path === "/api/health" && request.method === "GET") {
        try {
          const result = await env.DB.prepare("SELECT 1 AS ok").first();
          const connected = result?.ok === 1;
          return response(request, { service: "PinkQueenPlus Ads API", status: connected ? "operational" : "degraded", database: connected ? "connected" : "unavailable", checkedAt: new Date().toISOString() }, connected ? 200 : 503);
        } catch {
          return response(request, { service: "PinkQueenPlus Ads API", status: "degraded", database: "unavailable", checkedAt: new Date().toISOString() }, 503);
        }
      }
      const campaignMatch = path.match(/^\/campaign\/market\/([a-z0-9-]{3,80})$/);
      if (campaignMatch && request.method === "GET") {
        const asset = await getCampaignAsset(env, campaignMatch[1]);
        if (!asset) return new Response("Campaign page not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=300" } });
        return new Response(renderCampaignAsset(asset), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Cache-Control": "public, max-age=300", "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src https://static.cloudflareinsights.com; connect-src https://cloudflareinsights.com; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; object-src 'none'" } });
      }
      if (path === "/api/gmail-bridge-check" && request.method === "GET") {
        if (!env.GMAIL_BRIDGE_URL || !env.GMAIL_BRIDGE_SECRET) {
          return response(request, { ok: false, status: "configuration_missing", missing: [!env.GMAIL_BRIDGE_URL ? "GMAIL_BRIDGE_URL" : null, !env.GMAIL_BRIDGE_SECRET ? "GMAIL_BRIDGE_SECRET" : null].filter(Boolean) }, 503);
        }
        let bridgeUrl;
        try {
          bridgeUrl = new URL(env.GMAIL_BRIDGE_URL);
          if (bridgeUrl.protocol !== "https:" || !bridgeUrl.pathname.endsWith("/exec")) throw new Error("invalid_url");
        } catch {
          return response(request, { ok: false, status: "invalid_bridge_url" }, 503);
        }
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
          const bridgeResponse = await fetch(bridgeUrl.toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "ping", secret: env.GMAIL_BRIDGE_SECRET }),
            redirect: "follow",
            signal: controller.signal
          });
          const payload = await bridgeResponse.json().catch(() => null);
          if (!bridgeResponse.ok || !payload || payload.ok !== true || payload.service !== "pinkqueenplus-gmail-bridge") {
            return response(request, { ok: false, status: "bridge_rejected", httpStatus: bridgeResponse.status, bridgeError: payload && typeof payload.error === "string" ? payload.error : "unexpected_response" }, 502);
          }
          return response(request, { ok: true, status: "connected", service: payload.service });
        } catch (error) {
          console.error("GMAIL_BRIDGE_CHECK_FAILED", String(error?.message || error || "unknown").slice(0,160));
          return response(request, { ok: false, status: "bridge_unreachable" }, 502);
        } finally {
          clearTimeout(timeout);
        }
      }
      if (path === "/api/gmail-test-once" && request.method === "GET") {
        if (!env.GMAIL_BRIDGE_URL || !env.GMAIL_BRIDGE_SECRET) return response(request,{ok:false,status:"configuration_missing"},503);
        const suppliedToken = new URL(request.url).searchParams.get("token") || "";
        if (!/^[a-f0-9]{64}$/.test(suppliedToken)) return response(request,{ok:false,status:"invalid_or_expired_test_link"},403);
        if (!await limited(request,env,"gmail_test_once",3)) return response(request,{ok:false,status:"rate_limited"},429);
        const tokenHash = await H(suppliedToken);
        const claim = await env.DB.prepare("UPDATE pp_gmail_test_state SET claimed_at=CURRENT_TIMESTAMP WHERE id=1 AND token_hash=? AND claimed_at IS NULL RETURNING id").bind(tokenHash).first();
        if (!claim) return response(request,{ok:false,status:"test_link_already_used_or_invalid"},409);
        const bridgeUrl = new URL(env.GMAIL_BRIDGE_URL);
        if (bridgeUrl.protocol !== "https:" || !bridgeUrl.pathname.endsWith("/exec")) return response(request,{ok:false,status:"invalid_bridge_url"},503);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(),10000);
        try {
          const bridgeResponse = await fetch(bridgeUrl.toString(),{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({action:"send",secret:env.GMAIL_BRIDGE_SECRET,to:"mo.zandi1364@gmail.com",subject:"PinkQueenPlus Ads — Gmail delivery test",text:"This is a one-time delivery test from PinkQueenPlus Ads. The Cloudflare Worker successfully called the Google Apps Script Gmail bridge."}),
            redirect:"follow",signal:controller.signal
          });
          const payload = await bridgeResponse.json().catch(()=>null);
          if (!bridgeResponse.ok || !payload || payload.ok !== true) {
            console.error("GMAIL_TEST_SEND_REJECTED",JSON.stringify({httpStatus:bridgeResponse.status,reason:payload?.error||"unexpected_response"}));
            return response(request,{ok:false,status:"bridge_send_rejected",httpStatus:bridgeResponse.status,bridgeError:["unauthorized","invalid_action","invalid_message","busy","rate_limited","gmail_daily_quota_exhausted","bridge_error"].includes(payload?.error) ? payload.error : "unexpected_response"},502);
          }
          return response(request,{ok:true,status:"email_accepted",recipient:"mo.zandi1364@gmail.com",note:"Google Apps Script accepted the send request; inbox delivery must be checked separately."});
        } catch (error) {
          console.error("GMAIL_TEST_SEND_FAILED",String(error?.message||error||"unknown").slice(0,160));
          return response(request,{ok:false,status:"bridge_unreachable"},502);
        } finally { clearTimeout(timeout); }
      }
      
      if (path === "/api/hive/agents/report" && request.method === "GET") {
        const registry = await env.DB.prepare("SELECT COUNT(*) AS registered,SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN last_run IS NOT NULL THEN 1 ELSE 0 END) AS executed,SUM(CASE WHEN last_run IS NULL THEN 1 ELSE 0 END) AS neverRun,MAX(last_run) AS latestRun FROM pp_hive_ai_quality_agents").first();
        const results = await env.DB.prepare("SELECT COALESCE(last_status,'not_run') AS resultStatus,COUNT(*) AS agents FROM pp_hive_ai_quality_agents GROUP BY COALESCE(last_status,'not_run') ORDER BY resultStatus").all();
        const queue = await env.DB.prepare("SELECT status,COUNT(*) AS tasks FROM pp_hive_tasks WHERE agent_kind IN ('ai_quality_factor_scan','ai_quality_handoff_stage') GROUP BY status ORDER BY status").all();
        const taskQueue = await env.DB.prepare("SELECT status,COUNT(*) AS tasks FROM pp_hive_tasks GROUP BY status ORDER BY status").all();
        const queuedTasks = Number((taskQueue.results || []).find(item => item.status === "queued")?.tasks || 0);
        const queueControl = { queuedTasks, softLimit: HIVE_QUEUE_SOFT_LIMIT, batchLimit: HIVE_BATCH_SIZE, routineEnqueuePaused: queuedTasks >= HIVE_QUEUE_SOFT_LIMIT };
        const workflows = await env.DB.prepare("SELECT status,COUNT(*) AS workflows FROM pp_hive_workflow_runs GROUP BY status ORDER BY status").all();
        const stages = await env.DB.prepare("SELECT stage_key,status,COUNT(*) AS tasks FROM pp_hive_workflow_tasks GROUP BY stage_key,status ORDER BY stage_key,status").all();
        return response(request,{system:"PinkQueenPlus quality-agent operations",registry,results:results.results||[],queue:queue.results||[],taskQueue:taskQueue.results||[],queueControl,workflows:workflows.results||[],stages:stages.results||[],executionModel:"Deterministic evidence-based micro-agents, not 1,000 separate LLM models. Seven-stage handoffs are enabled for a bounded 20-factor reliability pilot. No production code is modified automatically."});
      }
      if (path === "/health" && request.method === "GET") {
        await env.DB.prepare("SELECT 1 AS connected").first();
        return response(request, { status: "ok", database: "connected" });
      }
      if (env.STAGING_TEST_MODE === "true" && path === "/__test/cleanup-auth-account" && request.method === "POST") {
        const body = await jsonBody(request);
        const email = String(body.email || "").trim().toLowerCase();
        const allowedTestAddress = /^(?:isolation-[abc]-[a-f0-9-]+|mfa-[0-9a-f-]+)@example\.invalid$/.test(email) &&
          (/^isolation-[abc]-/.test(email) || /^mfa-/.test(email));
        if (!allowedTestAddress) return response(request,{error:"Only generated staging test accounts can be cleaned up."},400);
        const user = await env.DB.prepare("SELECT id FROM pp_users WHERE email=?").bind(email).first();
        if (!user) return response(request,{cleaned:true,alreadyAbsent:true});
        await env.DB.prepare("DELETE FROM pp_listings WHERE owner_id=?").bind(user.id).run();
        await env.DB.prepare("DELETE FROM pp_users WHERE id=?").bind(user.id).run();
        return response(request,{cleaned:true});
      }
      if (env.STAGING_TEST_MODE === "true" && path === "/__test/activate-listing" && request.method === "POST") {
        const body = await jsonBody(request);
        const email = String(body.email || "").trim().toLowerCase();
        const listingId = String(body.listingId || "").trim();
        if (!/^[a-f0-9]{32}$/.test(listingId) ||
            !/^isolation-[abc]-[a-f0-9-]+@example\.invalid$/.test(email)) {
          return response(request,{error:"Generated staging account and listing ID required."},400);
        }
        const user = await env.DB.prepare("SELECT id FROM pp_users WHERE email=? AND status='active'").bind(email).first();
        if (!user) return response(request,{error:"Staging test account not found."},404);
        const result = await env.DB.prepare(
          "UPDATE pp_listings SET status='active',updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND status='pending' AND title LIKE 'TEST ONLY — %'"
        ).bind(listingId,user.id).run();
        if (!result.meta || result.meta.changes !== 1) {
          return response(request,{error:"Only an owned, pending TEST ONLY staging listing can be activated."},409);
        }
        return response(request,{activated:true,listingId});
      }
      if (env.STAGING_TEST_MODE === "true" && path === "/__test/issue-auth-token" && request.method === "POST") {
        const body = await jsonBody(request);
        if (!validText(body.email,190) || !body.email.endsWith("@example.invalid") || !["verify_email","password_reset"].includes(body.purpose)) return response(request,{error:"Test-only address and purpose required."},400);
        const user = await env.DB.prepare("SELECT id FROM pp_users WHERE email=? AND status='active'").bind(body.email.trim().toLowerCase()).first();
        if (!user) return response(request,{error:"Test account not found."},404);
        const token=R(32),expiresAt=new Date(Date.now()+3600000).toISOString();
        await env.DB.prepare("INSERT INTO pp_auth_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?,?,?)").bind(await H(token),user.id,body.purpose,expiresAt).run();
        return response(request,{token,expiresAt});
      }
      if (path === "/api/auth/mfa/status" && request.method === "GET") {
        const user = await userFor(request,env);
        if (!user) return response(request,{error:"Authentication required."},401);
        const row = await env.DB.prepare("SELECT enabled_at FROM pp_user_mfa WHERE user_id=?").bind(user.id).first();
        return response(request,{enabled:!!row?.enabled_at,setupRequired:!row?.enabled_at});
      }
      if (path === "/api/auth/mfa/enroll/start" && request.method === "POST") {
        if (!await limited(request,env,"mfa_enroll_start",3)) return response(request,{error:"Too many MFA enrollment attempts. Try again later."},429);
        const user = await userFor(request,env);
        if (!user) return response(request,{error:"Authentication required."},401);
        if (!env.MFA_ENCRYPTION_KEY) return response(request,{error:"MFA enrollment is temporarily unavailable."},503);
        const existing = await env.DB.prepare("SELECT enabled_at FROM pp_user_mfa WHERE user_id=?").bind(user.id).first();
        if (existing?.enabled_at) return response(request,{error:"MFA is already enabled."},409);
        const secret = encodeBase32(crypto.getRandomValues(new Uint8Array(20)));
        const encrypted = await encryptTotpSecret(secret,env.MFA_ENCRYPTION_KEY);
        await env.DB.prepare("INSERT INTO pp_user_mfa(user_id,pending_secret_ciphertext,secret_ciphertext,enabled_at,last_counter) VALUES(?,?,NULL,NULL,-1) ON CONFLICT(user_id) DO UPDATE SET pending_secret_ciphertext=excluded.pending_secret_ciphertext,updated_at=CURRENT_TIMESTAMP WHERE pp_user_mfa.enabled_at IS NULL").bind(user.id,encrypted).run();
        const uri = "otpauth://totp/"+encodeURIComponent("PinkQueenPlus Ads:"+user.email)+"?secret="+secret+"&issuer=PinkQueenPlus%20Ads&algorithm=SHA1&digits=6&period=30";
        return response(request,{setupRequired:true,manualEntryKey:secret,otpauthUri:uri,notice:"Add this key to your authenticator, then confirm a current six-digit code. Do not share the key."});
      }
      if (path === "/api/auth/mfa/enroll/confirm" && request.method === "POST") {
        const user = await userFor(request,env);
        if (!user) return response(request,{error:"Authentication required."},401);
        if (!env.MFA_ENCRYPTION_KEY) return response(request,{error:"MFA enrollment is temporarily unavailable."},503);
        if (!await limited(request,env,"mfa_enroll_confirm",5)) return response(request,{error:"Too many MFA attempts. Try again later."},429);
        const body=await jsonBody(request);
        const row=await env.DB.prepare("SELECT pending_secret_ciphertext,enabled_at FROM pp_user_mfa WHERE user_id=?").bind(user.id).first();
        if (!row?.pending_secret_ciphertext || row.enabled_at) return response(request,{error:"No pending MFA enrollment was found."},409);
        let secret;
        try { secret=await decryptTotpSecret(row.pending_secret_ciphertext,env.MFA_ENCRYPTION_KEY); } catch { return response(request,{error:"MFA enrollment could not be verified."},503); }
        const counter=await verifyTotp(secret,String(body.code||""),{window:1,lastCounter:-1});
        if (counter===null) return response(request,{error:"The authenticator code is invalid or expired."},400);
        const activated=await env.DB.prepare("UPDATE pp_user_mfa SET secret_ciphertext=pending_secret_ciphertext,pending_secret_ciphertext=NULL,enabled_at=CURRENT_TIMESTAMP,last_counter=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND enabled_at IS NULL AND pending_secret_ciphertext=? RETURNING user_id").bind(counter,user.id,row.pending_secret_ciphertext).first();
        if (!activated) return response(request,{error:"MFA enrollment changed during confirmation. Start again."},409);
        const codes=Array.from({length:10},()=>R(8).toUpperCase());
        const statements=[
          env.DB.prepare("DELETE FROM pp_mfa_recovery_codes WHERE user_id=?").bind(user.id),
          ...await Promise.all(codes.map(async code=>env.DB.prepare("INSERT INTO pp_mfa_recovery_codes(code_hash,user_id) VALUES(?,?)").bind(await H(code),user.id)))
        ];
        try { await env.DB.batch(statements); }
        catch {
          // If recovery-code persistence fails, revert activation so the user can retry setup.
          await env.DB.prepare("UPDATE pp_user_mfa SET secret_ciphertext=NULL,enabled_at=NULL,pending_secret_ciphertext=?,last_counter=-1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND secret_ciphertext=? AND enabled_at IS NOT NULL").bind(row.pending_secret_ciphertext,user.id,row.pending_secret_ciphertext).run().catch(()=>{});
          return response(request,{error:"Recovery codes could not be saved. MFA was not finalized; retry enrollment."},503);
        }
        return response(request,{enabled:true,recoveryCodes:codes,notice:"MFA is enabled. Save these recovery codes now; they will not be shown again."});
      }
      if (path === "/api/auth/mfa/verify" && request.method === "POST") {
        if (!await limited(request,env,"mfa_verify",8)) return response(request,{error:"Too many MFA attempts. Sign in again later."},429);
        const body=await jsonBody(request),challenge=String(body.challenge||""),code=String(body.code||"");
        if (!/^[a-f0-9]{64}$/i.test(challenge) || !/^(?:\d{6}|[A-F0-9]{16})$/.test(code)) return response(request,{error:"A valid challenge and authenticator or recovery code are required."},400);
        const challengeHash=await H(challenge);
        const claim=await env.DB.prepare("UPDATE pp_mfa_challenges SET attempts=attempts+1 WHERE challenge_hash=? AND used_at IS NULL AND julianday(expires_at)>julianday('now') AND attempts<5 RETURNING user_id,attempts").bind(challengeHash).first();
        if (!claim) return response(request,{error:"MFA challenge is invalid, expired or locked. Sign in again."},401);
        const user=await env.DB.prepare("SELECT id,email,display_name,role FROM pp_users WHERE id=? AND status='active' AND email_verified_at IS NOT NULL").bind(claim.user_id).first();
        if (!user) return response(request,{error:"MFA challenge is invalid."},401);
        let verified=false;
        if (/^\d{6}$/.test(code)) {
          if (!env.MFA_ENCRYPTION_KEY) return response(request,{error:"MFA verification is temporarily unavailable."},503);
          const mfa=await env.DB.prepare("SELECT secret_ciphertext,last_counter FROM pp_user_mfa WHERE user_id=? AND enabled_at IS NOT NULL").bind(user.id).first();
          if (!mfa?.secret_ciphertext) return response(request,{error:"MFA is not configured for this account."},401);
          const secret=await decryptTotpSecret(mfa.secret_ciphertext,env.MFA_ENCRYPTION_KEY);
          const counter=await verifyTotp(secret,code,{window:1,lastCounter:Number(mfa.last_counter??-1)});
          if (counter!==null) {
            const updated=await env.DB.prepare("UPDATE pp_user_mfa SET last_counter=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND enabled_at IS NOT NULL AND last_counter<?").bind(counter,user.id,counter).run();
            verified=!!updated.meta?.changes;
          }
        } else {
          const codeHash=await H(code);
          const consumed=await env.DB.prepare("UPDATE pp_mfa_recovery_codes SET used_at=CURRENT_TIMESTAMP WHERE code_hash=? AND user_id=? AND used_at IS NULL RETURNING code_hash").bind(codeHash,user.id).first();
          verified=!!consumed;
        }
        if (!verified) {
          if (claim.attempts>=5) await env.DB.prepare("UPDATE pp_mfa_challenges SET used_at=CURRENT_TIMESTAMP WHERE challenge_hash=? AND used_at IS NULL").bind(challengeHash).run();
          return response(request,{error:"The authenticator or recovery code is invalid, expired or already used."},401);
        }
        const used=await env.DB.prepare("UPDATE pp_mfa_challenges SET used_at=CURRENT_TIMESTAMP WHERE challenge_hash=? AND used_at IS NULL").bind(challengeHash).run();
        if (!used.meta?.changes) return response(request,{error:"MFA challenge was already used. Sign in again."},401);
        const token=R(32),expires=new Date(Date.now()+604800000).toISOString();
        await env.DB.prepare("INSERT INTO pp_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await H(token),user.id,expires).run();
        return response(request,{token,expiresAt:expires,user:{id:user.id,email:user.email,displayName:user.display_name,role:user.role}});
      }
      if (path === "/api/register" && request.method === "POST") {
        if (!await limited(request, env, "register", 6)) return response(request, { error: "Too many registration attempts. Try again in 15 minutes." }, 429);
        const body = await jsonBody(request);
        if (!validText(body.email, 190) || !/^\S+@\S+\.\S+$/.test(body.email) || !validText(body.password, 128) || body.password.length < 10 || !validText(body.displayName, 80)) return response(request, { error: "Valid email, name and password (10+ characters) required." }, 400);
        const role = ["advertiser", "publisher", "both"].includes(body.role) ? body.role : "advertiser";
        const id = R(16), salt = R(16), email = body.email.trim().toLowerCase();
        const hash = await passwordHash(body.password, salt);
        try {
          await env.DB.prepare("INSERT INTO pp_users(id,email,password_salt,password_hash,display_name,role) VALUES(?,?,?,?,?,?)").bind(id, email, salt, hash, body.displayName.trim(), role).run();
        } catch {
          return response(request, { error: "Email already registered. If the account is not verified, request a new verification link." }, 409);
        }
        const user = { id, email, display_name: body.displayName.trim(), role };
        const delivery = await issueAuthEmailToken(env, user, "verify_email");
        return response(request, { verificationRequired: true, deliveryStatus: delivery.sent ? "accepted" : "unavailable", notice: delivery.sent ? "Account created. Check your email to verify the address before signing in." : "Account created but the verification email could not be sent. Use the resend-verification option." }, 201);
      }
      if (path === "/api/auth/resend-verification" && request.method === "POST") {
        if (!await limited(request, env, "resend_verification", 3)) return response(request, { notice: "If an unverified account matches that address, a verification link will be sent." }, 200);
        const body = await jsonBody(request);
        if (validText(body.email,190) && /^\S+@\S+\.\S+$/.test(body.email)) {
          const user = await env.DB.prepare("SELECT id,email,display_name,role FROM pp_users WHERE email=? AND status='active' AND email_verified_at IS NULL").bind(body.email.trim().toLowerCase()).first();
          if (user) await issueAuthEmailToken(env,user,"verify_email");
        }
        return response(request, { notice: "If an unverified account matches that address, a verification link will be sent." });
      }
      if (path === "/api/auth/verify-email" && request.method === "POST") {
        const body = await jsonBody(request);
        if (!/^[a-f0-9]{64}$/i.test(String(body.token||""))) return response(request,{error:"Verification link is invalid or expired."},400);
        const tokenHash = await H(body.token);
        const record = await env.DB.prepare("SELECT t.user_id,u.email,u.display_name,u.role FROM pp_auth_tokens t JOIN pp_users u ON u.id=t.user_id WHERE t.token_hash=? AND t.purpose='verify_email' AND t.used_at IS NULL AND julianday(t.expires_at)>julianday('now') AND u.status='active' AND u.email_verified_at IS NULL").bind(tokenHash).first();
        if (!record) return response(request,{error:"Verification link is invalid or expired."},400);
        const claimed = await env.DB.prepare("UPDATE pp_auth_tokens SET used_at=CURRENT_TIMESTAMP WHERE token_hash=? AND purpose='verify_email' AND used_at IS NULL AND julianday(expires_at)>julianday('now')").bind(tokenHash).run();
        if (!claimed.meta?.changes) return response(request,{error:"Verification link is invalid or expired."},400);
        await env.DB.prepare("UPDATE pp_users SET email_verified_at=CURRENT_TIMESTAMP WHERE id=? AND email_verified_at IS NULL").bind(record.user_id).run();
        // Email verification must never create an authenticated session: the user
        // must sign in normally so enabled MFA cannot be bypassed by this link.
        return response(request,{verified:true,signInRequired:true,notice:"Email verified. Sign in with your password and complete two-step verification if enabled."});
      }
      if (path === "/api/auth/request-password-reset" && request.method === "POST") {
        if (!await limited(request,env,"password_reset_request",3)) return response(request,{notice:"If a verified account matches that address, a reset link will be sent."});
        const body = await jsonBody(request);
        if (validText(body.email,190) && /^\S+@\S+\.\S+$/.test(body.email)) {
          const user = await env.DB.prepare("SELECT id,email,display_name,role FROM pp_users WHERE email=? AND status='active' AND email_verified_at IS NOT NULL").bind(body.email.trim().toLowerCase()).first();
          if (user) await issueAuthEmailToken(env,user,"password_reset");
        }
        return response(request,{notice:"If a verified account matches that address, a reset link will be sent."});
      }
      if (path === "/api/auth/reset-password" && request.method === "POST") {
        if (!await limited(request,env,"password_reset",5)) return response(request,{error:"Too many password reset attempts. Try again later."},429);
        const body = await jsonBody(request);
        if (!/^[a-f0-9]{64}$/i.test(String(body.token||"")) || !validText(body.password,128) || body.password.length<10) return response(request,{error:"A valid reset link and a password of at least 10 characters are required."},400);
        const tokenHash = await H(body.token);
        const record = await env.DB.prepare("SELECT user_id FROM pp_auth_tokens WHERE token_hash=? AND purpose='password_reset' AND used_at IS NULL AND julianday(expires_at)>julianday('now')").bind(tokenHash).first();
        if (!record) return response(request,{error:"Password reset link is invalid or expired."},400);
        const claimed = await env.DB.prepare("UPDATE pp_auth_tokens SET used_at=CURRENT_TIMESTAMP WHERE token_hash=? AND purpose='password_reset' AND used_at IS NULL AND julianday(expires_at)>julianday('now')").bind(tokenHash).run();
        if (!claimed.meta?.changes) return response(request,{error:"Password reset link is invalid or expired."},400);
        const salt=R(16),hash=await passwordHash(body.password,salt);
        await env.DB.prepare("UPDATE pp_users SET password_salt=?,password_hash=? WHERE id=? AND status='active' AND email_verified_at IS NOT NULL").bind(salt,hash,record.user_id).run();
        await env.DB.prepare("DELETE FROM pp_sessions WHERE user_id=?").bind(record.user_id).run();
        return response(request,{success:true,notice:"Password updated. Sign in with your new password."});
      }
      if (path === "/api/login" && request.method === "POST") {
        if (!await limited(request, env, "login", 10)) return response(request, { error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
        const body = await jsonBody(request);
        if (!validText(body.email, 190) || !validText(body.password, 128)) return response(request, { error: "Email and password are required." }, 400);
        const user = await env.DB.prepare("SELECT * FROM pp_users WHERE email=?").bind(body.email.trim().toLowerCase()).first();
        if (!user || user.status !== "active" || await passwordHash(body.password, user.password_salt) !== user.password_hash) return response(request, { error: "Invalid email or password." }, 401);
        if (!user.email_verified_at) return response(request,{error:"Please verify your email address before signing in.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
        const mfa = await env.DB.prepare("SELECT enabled_at FROM pp_user_mfa WHERE user_id=?").bind(user.id).first();
        if (mfa?.enabled_at) {
          const challenge = R(32), expiresAt = new Date(Date.now()+300000).toISOString();
          await env.DB.prepare("INSERT INTO pp_mfa_challenges(challenge_hash,user_id,expires_at) VALUES(?,?,?)").bind(await H(challenge),user.id,expiresAt).run();
          return response(request,{mfaRequired:true,challenge,expiresAt});
        }
        const token = R(32), expires = new Date(Date.now() + 604800000).toISOString();
        await env.DB.prepare("INSERT INTO pp_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").bind(await H(token), user.id, expires).run();
        return response(request, { token, expiresAt: expires, user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role } });
      }
      if (path === "/api/logout" && request.method === "POST") {
        const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
        if (token) await env.DB.prepare("DELETE FROM pp_sessions WHERE token_hash=?").bind(await H(token)).run();
        return response(request, { success: true });
      }
      if (path === "/api/me" && request.method === "GET") {
        const user = await userFor(request, env);
        return user ? response(request, { user }) : response(request, { error: "Authentication required." }, 401);
      }
      if (path === "/api/conversations" && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        if (!await limited(request, env, "conversation_create", 15)) return response(request, { error: "Too many new conversations. Try again in 15 minutes." }, 429);
        const body = await jsonBody(request);
        if (!validText(body.listingId, 64)) return response(request, { error: "A listing ID is required." }, 400);
        const listing = await env.DB.prepare("SELECT id,owner_id FROM pp_listings WHERE id=? AND status='active'").bind(body.listingId).first();
        if (!listing) return response(request, { error: "Approved listing not found." }, 404);
        if (listing.owner_id === user.id) return response(request, { error: "You cannot start a conversation with your own listing." }, 400);
        const id = R(16);
        await env.DB.prepare("INSERT OR IGNORE INTO pp_conversations(id,listing_id,advertiser_id,publisher_id) VALUES(?,?,?,?)").bind(id, listing.id, user.id, listing.owner_id).run();
        const conversation = await env.DB.prepare("SELECT id FROM pp_conversations WHERE listing_id=? AND advertiser_id=? AND publisher_id=?").bind(listing.id, user.id, listing.owner_id).first();
        return response(request, { conversation }, 201);
      }
      if (path === "/api/conversations" && request.method === "GET") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        const result = await env.DB.prepare("SELECT c.id,c.listing_id,l.title listing_title,c.advertiser_id,c.publisher_id,CASE WHEN c.advertiser_id=? THEN p.display_name ELSE a.display_name END other_party, (SELECT body FROM pp_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) last_message, (SELECT created_at FROM pp_messages m WHERE m.conversation_id=c.id ORDER BY m.created_at DESC LIMIT 1) last_message_at FROM pp_conversations c JOIN pp_listings l ON l.id=c.listing_id JOIN pp_users a ON a.id=c.advertiser_id JOIN pp_users p ON p.id=c.publisher_id WHERE c.advertiser_id=? OR c.publisher_id=? ORDER BY COALESCE(last_message_at,c.created_at) DESC LIMIT 100").bind(user.id,user.id,user.id).all();
        return response(request, { conversations: result.results });
      }
      const conversationMatch = path.match(new RegExp("^/api/conversations/([a-f0-9]+)/messages$"));
      if (conversationMatch && (request.method === "GET" || request.method === "POST")) {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        if (request.method === "POST" && !await limited(request, env, "message_send", 40)) return response(request, { error: "Too many messages. Try again in 15 minutes." }, 429);
        const conversation = await env.DB.prepare("SELECT id FROM pp_conversations WHERE id=? AND (advertiser_id=? OR publisher_id=?)").bind(conversationMatch[1],user.id,user.id).first();
        if (!conversation) return response(request, { error: "Conversation not found." }, 404);
        if (request.method === "GET") {
          const result = await env.DB.prepare("SELECT m.id,m.sender_id,u.display_name sender_name,m.body,m.created_at,m.read_at FROM pp_messages m JOIN pp_users u ON u.id=m.sender_id WHERE m.conversation_id=? ORDER BY m.created_at ASC LIMIT 300").bind(conversation.id).all();
          await env.DB.prepare("UPDATE pp_messages SET read_at=CURRENT_TIMESTAMP WHERE conversation_id=? AND sender_id<>? AND read_at IS NULL").bind(conversation.id,user.id).run();
          return response(request, { messages: result.results });
        }
        const body = await jsonBody(request);
        if (!validText(body.body,3000)) return response(request, { error: "Message must contain 1 to 3000 characters." }, 400);
        const id = R(16);
        await env.DB.prepare("INSERT INTO pp_messages(id,conversation_id,sender_id,body) VALUES(?,?,?,?)").bind(id,conversation.id,user.id,body.body.trim()).run();
        return response(request, { message: { id, conversationId: conversation.id, senderId: user.id, body: body.body.trim() } }, 201);
      }
      if (path === "/api/matching/preview" && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Sign in as an advertiser to preview publisher matches." }, 401);
        if (!["advertiser","both"].includes(user.role)) return response(request, { error: "Publisher matching previews are available to advertiser accounts." }, 403);
        if (!await limited(request, env, "publisher_match_preview", 10)) return response(request, { error: "Too many matching previews. Try again later." }, 429);
        const body = await jsonBody(request);
        const parsed = validateMatchCriteria(body);
        if (!parsed.ok) return response(request, { error: parsed.error }, 400);
        const hard = matchingHardConstraintSql(parsed.criteria);
        const query = env.DB.prepare("SELECT id,title,description,category,country,city,media_format,language,audience_description,monthly_reach,metrics_status FROM pp_listings WHERE status='active' AND owner_verification_status='verified' AND availability_status='confirmed' AND availability_expires_at IS NOT NULL AND julianday(availability_expires_at)>julianday('now')" + hard.where + " ORDER BY created_at DESC LIMIT 200");
        const result = hard.values.length ? await query.bind(...hard.values).all() : await query.all();
        const matches = (result.results || []).filter(listing => matchesHardConstraints(listing, parsed.criteria)).map(listing => {
          const scored = scorePublisherMatch(listing, parsed.criteria);
          return {
            listingId: listing.id,
            title: listing.title,
            category: listing.category,
            country: listing.country,
            city: listing.city || null,
            mediaFormat: listing.media_format,
            language: listing.language,
            matchScore: scored.score,
            matchedFactors: scored.matchedFactors,
            factors: scored.factors,
            monthlyReach: scored.monthlyReach,
            metricsStatus: scored.metricsStatus
          };
        }).filter(item => item.matchScore > 0)
          .sort((a,b) => b.matchScore-a.matchScore || b.monthlyReach-a.monthlyReach)
          .slice(0,20);
        const reachCandidates = matches.filter(item => item.matchScore >= 40).slice(0,10);
        const estimatedCombinedMonthlyReach = reachCandidates.reduce((sum,item) => sum + item.monthlyReach, 0);
        const verifiedMonthlyReach = reachCandidates.filter(item => item.metricsStatus === "verified").reduce((sum,item) => sum + item.monthlyReach, 0);
        const nonVerifiedMonthlyReach = estimatedCombinedMonthlyReach - verifiedMonthlyReach;
        return response(request, {
          criteria: parsed.criteria,
          matches,
          reachEstimate: {
            selectedListings: reachCandidates.length,
            estimatedCombinedMonthlyReach,
            verifiedMonthlyReach,
            selfReportedOrUnverifiedMonthlyReach: nonVerifiedMonthlyReach,
            basis: "Publisher-declared monthly reach; audiences may overlap and are not deduplicated.",
            disclaimer: "This is a planning estimate, not a promise of impressions, clicks, visits, sales or results."
          },
          notice: "Explainable contextual matching only. No campaign, payment, contact or ad placement is created."
        });
      }
      if (path === "/api/matching/semantic-preview" && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Sign in as an advertiser to preview semantic publisher matches." }, 401);
        if (!["advertiser","both"].includes(user.role)) return response(request, { error: "Publisher matching previews are available to advertiser accounts." }, 403);
        if (!await limited(request, env, "publisher_semantic_match_preview", 5)) return response(request, { error: "Too many semantic matching previews. Try again later." }, 429);
        const body = await jsonBody(request);
        const parsed = validateMatchCriteria(body);
        if (!parsed.ok) return response(request, { error: parsed.error }, 400);
        const hard = matchingHardConstraintSql(parsed.criteria);
        const query = env.DB.prepare("SELECT id,title,description,category,country,city,media_format,language,monthly_reach,metrics_status,updated_at FROM pp_listings WHERE status='active' AND owner_verification_status='verified' AND availability_status='confirmed' AND availability_expires_at IS NOT NULL AND julianday(availability_expires_at)>julianday('now')" + hard.where + " ORDER BY created_at DESC LIMIT 30");
        const result = hard.values.length ? await query.bind(...hard.values).all() : await query.all();
        const listings = (result.results || []).filter(listing => matchesHardConstraints(listing, parsed.criteria));
        await pruneInactiveVectorizeListings(env);
        if (!listings.length) {
          return response(request, {
            criteria: parsed.criteria,
            matches: [],
            matchingMode: "no_inventory",
            semanticAvailable: !!env.AI,
            reachEstimate: { selectedListings: 0, estimatedCombinedMonthlyReach: 0, verifiedMonthlyReach: 0, selfReportedOrUnverifiedMonthlyReach: 0 },
            notice: "No approved active publisher listings are available yet. No sample or fabricated listings are shown."
          });
        }
        const vectors = await semanticVectorsForListings(env, parsed.criteria, listings);
        const semanticAvailable = Array.isArray(vectors);
        const vectorizeScores = semanticAvailable ? await vectorizeSemanticScores(env, listings, vectors) : null;
        const vectorizeAvailable = vectorizeScores instanceof Map && vectorizeScores.size > 0;
        const matches = listings.map((listing, index) => {
          const scored = scorePublisherMatch(listing, parsed.criteria);
          let matchScore = scored.score;
          let semanticScore = null;
          let factors = scored.factors;
          let matchedFactors = scored.matchedFactors;
          if (semanticAvailable) {
            const vectorizeScore = vectorizeAvailable ? vectorizeScores.get(String(listing.id)) : null;
            const similarity = Number.isFinite(vectorizeScore)
              ? vectorizeScore
              : Math.max(0, cosineSimilarity(vectors[0], vectors[index + 1]));
            const combined = combineSemanticMatch(scored.score, similarity);
            matchScore = combined.matchScore;
            semanticScore = combined.semanticScore;
            factors = [
              ...scored.factors.map(factor => ({ ...factor, weight: Math.round(factor.weight * 0.4) })),
              { factor: "semantic_similarity", weight: 60, matched: similarity, detail: "multilingual_embedding_similarity" }
            ];
            matchedFactors = [...scored.matchedFactors, ...(similarity > 0.25 ? ["semantic_similarity"] : [])];
          }
          return {
            listingId: listing.id,
            title: listing.title,
            category: listing.category,
            country: listing.country,
            city: listing.city || null,
            mediaFormat: listing.media_format,
            language: listing.language,
            matchScore,
            semanticScore,
            matchedFactors,
            factors,
            monthlyReach: scored.monthlyReach,
            metricsStatus: scored.metricsStatus
          };
        }).filter(item => item.matchScore > 0)
          .sort((a,b) => b.matchScore-a.matchScore || b.monthlyReach-a.monthlyReach)
          .slice(0,20);
        const reachCandidates = matches.filter(item => item.matchScore >= 40).slice(0,10);
        const estimatedCombinedMonthlyReach = reachCandidates.reduce((sum,item) => sum + item.monthlyReach, 0);
        const verifiedMonthlyReach = reachCandidates.filter(item => item.metricsStatus === "verified").reduce((sum,item) => sum + item.monthlyReach, 0);
        return response(request, {
          criteria: parsed.criteria,
          matches,
          matchingMode: vectorizeAvailable
            ? "vectorize_semantic_plus_explainable_rules"
            : semanticAvailable ? "multilingual_semantic_plus_explainable_rules" : "explainable_rules_fallback",
          semanticAvailable,
          vectorizeAvailable,
          semanticModel: semanticAvailable ? "@cf/google/embeddinggemma-2" : null,
          reachEstimate: {
            selectedListings: reachCandidates.length,
            estimatedCombinedMonthlyReach,
            verifiedMonthlyReach,
            selfReportedOrUnverifiedMonthlyReach: estimatedCombinedMonthlyReach - verifiedMonthlyReach,
            basis: "Publisher-declared monthly reach; audiences may overlap and are not deduplicated.",
            disclaimer: "This is a planning estimate, not a promise of impressions, clicks, visits, sales or results."
          },
          notice: "Multilingual text similarity is combined with explainable listing criteria. Sensitive audience targeting is excluded. No campaign, contact or placement is created."
        });
      }
      if (path === "/api/listings" && request.method === "GET") {
        const url = new URL(request.url);
        const category = url.searchParams.get("category"), country = url.searchParams.get("country"), language = url.searchParams.get("language"), format = url.searchParams.get("format"), search = (url.searchParams.get("q") || "").trim().slice(0, 100), minReachValue = Number(url.searchParams.get("minReach") || 0);
        let sql = "SELECT l.owner_id AS publisher_id,p.display_name AS publisher_name,p.created_at AS publisher_since,l.id,l.title,l.description,l.category,l.country,l.city,l.website,l.media_format,l.language,l.audience_description,l.monthly_reach,l.metrics_evidence_url,l.metrics_status,l.created_at,(SELECT COUNT(*) FROM pp_campaigns c WHERE c.publisher_id=l.owner_id AND c.status='completed') AS completed_campaigns,(SELECT COUNT(*) FROM pp_campaigns c WHERE c.publisher_id=l.owner_id) AS total_campaigns,(SELECT AVG(r.rating) FROM pp_campaign_reviews r WHERE r.reviewee_id=l.owner_id) AS average_rating,(SELECT COUNT(*) FROM pp_campaign_reviews r WHERE r.reviewee_id=l.owner_id) AS rating_count,(SELECT COUNT(*) FROM pp_conversations c WHERE c.publisher_id=l.owner_id AND EXISTS (SELECT 1 FROM pp_messages m WHERE m.conversation_id=c.id AND m.sender_id=l.owner_id)) AS responded_conversations,(SELECT COUNT(*) FROM pp_conversations c WHERE c.publisher_id=l.owner_id) AS total_conversations FROM pp_listings l JOIN pp_users p ON p.id=l.owner_id WHERE l.status='active' AND l.owner_verification_status='verified' AND l.availability_status='confirmed' AND l.availability_expires_at IS NOT NULL AND julianday(l.availability_expires_at)>julianday('now')";
        const values = [];
        if (category) { sql += " AND l.category=?"; values.push(category.slice(0, 80)); }
        if (country) { sql += " AND l.country=?"; values.push(country.slice(0, 80)); }
        if (language) { sql += " AND l.language=?"; values.push(language.slice(0, 80)); }
        if (format) { sql += " AND l.media_format=?"; values.push(format.slice(0, 80)); }
        if (Number.isSafeInteger(minReachValue) && minReachValue > 0 && minReachValue <= 1000000000) { sql += " AND l.monthly_reach>=?"; values.push(minReachValue); }
        if (search) { sql += " AND (l.title LIKE ? OR l.description LIKE ? OR COALESCE(l.city,'') LIKE ? OR l.category LIKE ? OR l.country LIKE ? OR COALESCE(l.media_format,'') LIKE ? OR COALESCE(l.language,'') LIKE ? OR COALESCE(l.audience_description,'') LIKE ?)"; const pattern = "%" + search + "%"; values.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern); }
        sql += " ORDER BY l.created_at DESC LIMIT 100";
        const query = env.DB.prepare(sql);
        const result = values.length ? await query.bind(...values).all() : await query.all();
        return response(request, { listings: result.results, notice: "Only approved listings are public." });
      }
      if (path === "/api/reports" && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Sign in to report a listing." }, 401);
        if (!await limited(request, env, "listing_report", 5)) return response(request, { error: "Too many reports. Try again later." }, 429);
        const body = await jsonBody(request);
        const allowed = ["misleading_information","spam","prohibited_content","fraud_or_impersonation","other"];
        if (!validText(body.listingId, 64) || !allowed.includes(body.reason)) return response(request, { error: "Choose a valid report reason and listing." }, 400);
        const listing = await env.DB.prepare("SELECT id,owner_id FROM pp_listings WHERE id=? AND status='active'").bind(body.listingId).first();
        if (!listing) return response(request, { error: "Approved listing not found." }, 404);
        if (listing.owner_id === user.id) return response(request, { error: "You cannot report your own listing." }, 400);
        const existing = await env.DB.prepare("SELECT id FROM pp_reports WHERE reporter_id=? AND listing_id=? AND status='open'").bind(user.id, listing.id).first();
        if (existing) return response(request, { error: "You already have an open report for this listing." }, 409);
        const id = R(16);
        await env.DB.prepare("INSERT INTO pp_reports(id,reporter_id,listing_id,reason,details) VALUES(?,?,?,?,?)").bind(id,user.id,listing.id,body.reason,validText(body.details,1000)?body.details.trim():null).run();
        return response(request, { report: { id, status: "open" }, notice: "Report submitted for moderator review." }, 201);
      }
      const publicListingMatch = path.match(/^\/api\/listings\/([a-f0-9]+)$/);
      if (publicListingMatch && request.method === "GET") {
        const listing = await env.DB.prepare("SELECT l.owner_id AS publisher_id,p.display_name AS publisher_name,p.created_at AS publisher_since,l.id,l.title,l.description,l.category,l.country,l.city,l.website,l.media_format,l.language,l.audience_description,l.monthly_reach,l.metrics_evidence_url,l.metrics_status,l.created_at,(SELECT COUNT(*) FROM pp_campaigns c WHERE c.publisher_id=l.owner_id AND c.status='completed') AS completed_campaigns,(SELECT COUNT(*) FROM pp_campaigns c WHERE c.publisher_id=l.owner_id) AS total_campaigns,(SELECT AVG(r.rating) FROM pp_campaign_reviews r WHERE r.reviewee_id=l.owner_id) AS average_rating,(SELECT COUNT(*) FROM pp_campaign_reviews r WHERE r.reviewee_id=l.owner_id) AS rating_count,(SELECT COUNT(*) FROM pp_conversations c WHERE c.publisher_id=l.owner_id AND EXISTS (SELECT 1 FROM pp_messages m WHERE m.conversation_id=c.id AND m.sender_id=l.owner_id)) AS responded_conversations,(SELECT COUNT(*) FROM pp_conversations c WHERE c.publisher_id=l.owner_id) AS total_conversations FROM pp_listings l JOIN pp_users p ON p.id=l.owner_id WHERE l.id=? AND l.status='active' AND l.owner_verification_status='verified' AND l.availability_status='confirmed' AND l.availability_expires_at IS NOT NULL AND julianday(l.availability_expires_at)>julianday('now')").bind(publicListingMatch[1]).first();
        return listing ? response(request, { listing, notice: "Publisher-provided information; review details directly before making a decision." }) : response(request, { error: "Approved listing not found." }, 404);
      }
      if (path === "/api/listings" && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Sign in required." }, 401);
        if (!["publisher", "both"].includes(user.role)) return response(request, { error: "Only a publisher can submit an advertising listing." }, 403);
        if (!await limited(request, env, "listing_submit", 10)) return response(request, { error: "Too many listing submissions. Try again in 15 minutes." }, 429);
        const body = await jsonBody(request);
        if (!validText(body.title, 120) || !validText(body.description, 3000) || !validText(body.category, 80) || !validText(body.country, 80) || !validText(body.contact, 190) || !validText(body.mediaFormat, 80) || !validText(body.language, 80) || !validText(body.audienceDescription, 1000)) return response(request, { error: "Title, description, category, country, media format, audience language, audience description and contact are required." }, 400);
        if (body.website && (!validText(body.website, 300) || !(body.website.startsWith("https://") || body.website.startsWith("http://")))) return response(request, { error: "Website URL must use http or https." }, 400);
        if (body.metricsEvidenceUrl && (!validText(body.metricsEvidenceUrl, 500) || !(body.metricsEvidenceUrl.startsWith("https://") || body.metricsEvidenceUrl.startsWith("http://")))) return response(request, { error: "Metrics evidence URL must use http or https." }, 400);
        const monthlyReach = body.monthlyReach === "" || body.monthlyReach === null || body.monthlyReach === undefined ? null : Number(body.monthlyReach);
        if (monthlyReach !== null && (!Number.isSafeInteger(monthlyReach) || monthlyReach < 0 || monthlyReach > 1000000000)) return response(request, { error: "Monthly reach must be a whole number between 0 and 1,000,000,000." }, 400);
        // Free-only marketplace: legacy pricing columns remain for compatibility but no longer accept or expose prices.
        const pricingModel = "negotiable";
        const metricsStatus = body.metricsEvidenceUrl ? "evidence_submitted" : monthlyReach !== null ? "self_reported" : "not_provided";
        const id = R(16);
        await env.DB.prepare("INSERT INTO pp_listings(id,owner_id,title,description,category,country,city,website,contact,price_text,media_format,language,audience_description,monthly_reach,metrics_evidence_url,pricing_model,metrics_status,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')").bind(id, user.id, body.title.trim(), body.description.trim(), body.category.trim(), body.country.trim(), validText(body.city, 100) ? body.city.trim() : null, body.website || null, body.contact.trim(), null, body.mediaFormat.trim(), body.language.trim(), body.audienceDescription.trim(), monthlyReach, body.metricsEvidenceUrl || null, pricingModel, metricsStatus).run();
        if (body.website) await registerHiveSiteAgent(env,{id,website:body.website,country:body.country,language:body.language,category:body.category,mediaFormat:body.mediaFormat,audienceDescription:body.audienceDescription});
        return response(request, { listing: { id, title: body.title.trim(), status: "pending", metricsStatus }, notice: "Sent for moderation; not public until approved. Website intelligence will assess the publisher-declared context." }, 201);
      }
      if (path === "/api/my/listings" && request.method === "GET") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        const result = await env.DB.prepare("SELECT id,title,category,country,media_format,language,monthly_reach,metrics_status,status,rejection_reason,created_at FROM pp_listings WHERE owner_id=? ORDER BY created_at DESC LIMIT 100").bind(user.id).all();
        return response(request, { listings: result.results });
      }
      const publisherProfileMatch = path.match(new RegExp("^/api/publishers/([a-f0-9]+)$"));
      if (publisherProfileMatch && request.method === "GET") {
        const profile = await env.DB.prepare("SELECT u.id,u.display_name,u.created_at,(SELECT COUNT(*) FROM pp_listings l WHERE l.owner_id=u.id AND l.status='active' AND l.owner_verification_status='verified' AND l.availability_status='confirmed' AND l.availability_expires_at IS NOT NULL AND julianday(l.availability_expires_at)>julianday('now')) AS active_listings,(SELECT COUNT(*) FROM pp_campaigns c WHERE c.publisher_id=u.id AND c.status='completed') AS completed_campaigns,(SELECT COUNT(*) FROM pp_campaigns c WHERE c.publisher_id=u.id) AS total_campaigns,(SELECT AVG(r.rating) FROM pp_campaign_reviews r WHERE r.reviewee_id=u.id) AS average_rating,(SELECT COUNT(*) FROM pp_campaign_reviews r WHERE r.reviewee_id=u.id) AS rating_count,(SELECT COUNT(*) FROM pp_conversations c WHERE c.publisher_id=u.id) AS total_conversations,(SELECT COUNT(*) FROM pp_conversations c WHERE c.publisher_id=u.id AND EXISTS (SELECT 1 FROM pp_messages m WHERE m.conversation_id=c.id AND m.sender_id=u.id)) AS responded_conversations FROM pp_users u WHERE u.id=? AND u.status='active'").bind(publisherProfileMatch[1]).first();
        if (!profile) return response(request, { error: "Publisher profile not found." }, 404);
        const listings = await env.DB.prepare("SELECT id,title,category,country,media_format,language,monthly_reach,metrics_status FROM pp_listings WHERE owner_id=? AND status='active' AND owner_verification_status='verified' AND availability_status='confirmed' AND availability_expires_at IS NOT NULL AND julianday(availability_expires_at)>julianday('now') ORDER BY created_at DESC LIMIT 50").bind(profile.id).all();
        return response(request, { publisher: profile, listings: listings.results });
      }
      const trackedRedirectMatch = path.match(new RegExp("^/r/([a-f0-9]+)$"));
      if (trackedRedirectMatch && request.method === "GET") {
        const link = await env.DB.prepare("SELECT t.destination_url FROM pp_tracking_links t JOIN pp_campaigns c ON c.id=t.campaign_id WHERE t.id=? AND c.status IN ('active','delivered')").bind(trackedRedirectMatch[1]).first();
        if (!link) return new Response("This campaign link is no longer active.", { status: 410, headers: { "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" } });
        await env.DB.prepare("UPDATE pp_tracking_links SET click_count=click_count+1,last_click_at=CURRENT_TIMESTAMP WHERE id=?").bind(trackedRedirectMatch[1]).run();
        return new Response(null,{status:302,headers:{Location:link.destination_url,"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
      }
      const trackingCreateMatch = path.match(new RegExp("^/api/campaigns/([a-f0-9]+)/tracking-links$"));
      if (trackingCreateMatch && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        if (!await limited(request, env, "tracking_link_create", 15)) return response(request, { error: "Too many tracking links. Try again later." }, 429);
        const campaign = await env.DB.prepare("SELECT id,advertiser_id,status FROM pp_campaigns WHERE id=? AND advertiser_id=?").bind(trackingCreateMatch[1],user.id).first();
        if (!campaign) return response(request, { error: "Campaign not found for this advertiser." }, 404);
        if (campaign.status !== "active") return response(request, { error: "Tracking links can be created after the campaign is active." }, 409);
        const body = await jsonBody(request);
        if (!validText(body.destinationUrl,1000)) return response(request, { error: "A destination URL is required." }, 400);
        let destination;try{destination=new URL(body.destinationUrl.trim())}catch{return response(request,{error:"Enter a valid HTTPS destination URL."},400)}
        if(destination.protocol!=="https:" || destination.username || destination.password) return response(request,{error:"Only public HTTPS destination URLs are allowed."},400);
        const id=R(16);
        await env.DB.prepare("INSERT INTO pp_tracking_links(id,campaign_id,destination_url) VALUES(?,?,?)").bind(id,campaign.id,destination.toString()).run();
        return response(request,{trackingLink:{id,url:new URL("/r/"+id,request.url).toString(),destinationUrl:destination.toString(),clickCount:0},notice:"Tracking link created. Redirect requests are counted; this is not a unique-human click metric."},201);
      }
      if (path === "/api/campaigns" && request.method === "GET") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        const result = await env.DB.prepare("SELECT c.id,c.conversation_id,c.listing_id,c.advertiser_id,c.publisher_id,c.title,c.deliverables,NULL AS budget_text,c.start_date,c.end_date,c.status,c.impressions,c.clicks,c.publisher_report,c.advertiser_feedback,c.created_at,c.updated_at,(SELECT COALESCE(SUM(t.click_count),0) FROM pp_tracking_links t WHERE t.campaign_id=c.id) AS tracked_clicks FROM pp_campaigns c WHERE c.advertiser_id=? OR c.publisher_id=? ORDER BY c.updated_at DESC LIMIT 100").bind(user.id,user.id).all();
        return response(request, { campaigns: result.results });
      }
      if (path === "/api/campaigns" && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        if (!["advertiser","both"].includes(user.role)) return response(request, { error: "Only an advertiser can propose a campaign." }, 403);
        if (!await limited(request, env, "campaign_create", 10)) return response(request, { error: "Too many campaign proposals. Try again later." }, 429);
        const body = await jsonBody(request);
        if (!validText(body.conversationId,64) || !validText(body.title,160) || !validText(body.deliverables,3000)) return response(request, { error: "Conversation, campaign title and deliverables are required." }, 400);
        const conversation = await env.DB.prepare("SELECT c.id,c.listing_id,c.publisher_id FROM pp_conversations c JOIN pp_listings l ON l.id=c.listing_id WHERE c.id=? AND c.advertiser_id=? AND l.status='active'").bind(body.conversationId,user.id).first();
        if (!conversation) return response(request, { error: "An active listing conversation owned by this advertiser is required." }, 404);
        const id = R(16);
        await env.DB.prepare("INSERT INTO pp_campaigns(id,conversation_id,listing_id,advertiser_id,publisher_id,title,deliverables,budget_text,start_date,end_date,status) VALUES(?,?,?,?,?,?,?,?,?,?,'proposed')").bind(id,conversation.id,conversation.listing_id,user.id,conversation.publisher_id,body.title.trim(),body.deliverables.trim(),null,validText(body.startDate,10)?body.startDate:null,validText(body.endDate,10)?body.endDate:null).run();
        await env.DB.prepare("INSERT INTO pp_campaign_events(id,campaign_id,actor_id,from_status,to_status,note) VALUES(?,?,?,NULL,'proposed','Campaign proposal created')").bind(R(16),id,user.id).run();
        return response(request, { campaign: { id,status:"proposed",title:body.title.trim() }, notice:"Proposal sent to the publisher. Agree on all terms directly before proceeding." }, 201);
      }
      const campaignReviewMatch = path.match(new RegExp("^/api/campaigns/([a-f0-9]+)/reviews$"));
      if (campaignReviewMatch && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        if (!await limited(request, env, "campaign_review", 5)) return response(request, { error: "Too many review submissions. Try again later." }, 429);
        const campaign = await env.DB.prepare("SELECT id,advertiser_id,publisher_id,status FROM pp_campaigns WHERE id=? AND (advertiser_id=? OR publisher_id=?)").bind(campaignReviewMatch[1],user.id,user.id).first();
        if (!campaign) return response(request, { error: "Campaign not found." }, 404);
        if (campaign.status !== "completed") return response(request, { error: "Reviews are available after a campaign is completed." }, 409);
        const body = await jsonBody(request), rating = Number(body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return response(request, { error: "Choose a rating from 1 to 5." }, 400);
        const reviewee = user.id === campaign.advertiser_id ? campaign.publisher_id : campaign.advertiser_id;
        try {
          await env.DB.prepare("INSERT INTO pp_campaign_reviews(id,campaign_id,reviewer_id,reviewee_id,rating,review_text) VALUES(?,?,?,?,?,?)").bind(R(16),campaign.id,user.id,reviewee,rating,validText(body.review,1000)?body.review.trim():null).run();
        } catch {
          return response(request, { error: "You have already reviewed this completed campaign." }, 409);
        }
        return response(request, { success:true,notice:"Your campaign review has been recorded." }, 201);
      }
      const campaignStatusMatch = path.match(new RegExp("^/api/campaigns/([a-f0-9]+)/status$"));
      if (campaignStatusMatch && request.method === "POST") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        if (!await limited(request, env, "campaign_status", 20)) return response(request, { error: "Too many campaign updates. Try again later." }, 429);
        const body = await jsonBody(request);
        const campaign = await env.DB.prepare("SELECT * FROM pp_campaigns WHERE id=? AND (advertiser_id=? OR publisher_id=?)").bind(campaignStatusMatch[1],user.id,user.id).first();
        if (!campaign) return response(request, { error: "Campaign not found." }, 404);
        const next = body.status;
        const isAdvertiser = user.id === campaign.advertiser_id;
        const isPublisher = user.id === campaign.publisher_id;
        const allowed = (campaign.status === "proposed" && ((next === "accepted" && isPublisher) || (next === "cancelled" && isAdvertiser || next === "cancelled" && isPublisher))) ||
          (campaign.status === "accepted" && ((next === "active" && isAdvertiser) || next === "cancelled")) ||
          (campaign.status === "active" && next === "delivered" && isPublisher) ||
          (campaign.status === "delivered" && next === "completed" && isAdvertiser);
        if (!allowed) return response(request, { error: "This status change is not allowed for your role or the current campaign stage." }, 409);
        let impressions = campaign.impressions, clicks = campaign.clicks, publisherReport = campaign.publisher_report, advertiserFeedback = campaign.advertiser_feedback;
        if (next === "delivered") {
          impressions = body.impressions === undefined || body.impressions === "" ? null : Number(body.impressions);
          clicks = body.clicks === undefined || body.clicks === "" ? null : Number(body.clicks);
          if ((impressions !== null && (!Number.isSafeInteger(impressions) || impressions < 0 || impressions > 1000000000000)) || (clicks !== null && (!Number.isSafeInteger(clicks) || clicks < 0 || clicks > 1000000000000)) || (clicks !== null && impressions !== null && clicks > impressions)) return response(request, { error: "Enter valid non-negative delivery totals; clicks cannot exceed impressions." }, 400);
          publisherReport = validText(body.report,2000) ? body.report.trim() : null;
        }
        if (next === "completed") advertiserFeedback = validText(body.feedback,2000) ? body.feedback.trim() : null;
        await env.DB.prepare("UPDATE pp_campaigns SET status=?,impressions=?,clicks=?,publisher_report=?,advertiser_feedback=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(next,impressions,clicks,publisherReport,advertiserFeedback,campaign.id).run();
        await env.DB.prepare("INSERT INTO pp_campaign_events(id,campaign_id,actor_id,from_status,to_status,note) VALUES(?,?,?,?,?,?)").bind(R(16),campaign.id,user.id,campaign.status,next,validText(body.note,1000)?body.note.trim():null).run();
        return response(request, { success:true,campaign:{id:campaign.id,status:next,impressions,clicks},notice:"Campaign status updated." });
      }
      const campaignDetailMatch = path.match(new RegExp("^/api/campaigns/([a-f0-9]+)$"));
      if (campaignDetailMatch && request.method === "GET") {
        const user = await userFor(request, env);
        if (!user) return response(request, { error: "Authentication required." }, 401);
        const campaign = await env.DB.prepare("SELECT c.*,a.display_name advertiser_name,p.display_name publisher_name,l.title listing_title FROM pp_campaigns c JOIN pp_users a ON a.id=c.advertiser_id JOIN pp_users p ON p.id=c.publisher_id JOIN pp_listings l ON l.id=c.listing_id WHERE c.id=? AND (c.advertiser_id=? OR c.publisher_id=?)").bind(campaignDetailMatch[1],user.id,user.id).first();
        if (!campaign) return response(request, { error: "Campaign not found." }, 404);
        const events = await env.DB.prepare("SELECT e.from_status,e.to_status,e.note,e.created_at,u.display_name actor_name FROM pp_campaign_events e JOIN pp_users u ON u.id=e.actor_id WHERE e.campaign_id=? ORDER BY e.created_at ASC").bind(campaign.id).all();
        const trackingLinks=await env.DB.prepare("SELECT id,destination_url,click_count,created_at,last_click_at FROM pp_tracking_links WHERE campaign_id=? ORDER BY created_at ASC").bind(campaign.id).all();
        const reviews=await env.DB.prepare("SELECT r.reviewer_id,r.reviewee_id,r.rating,r.review_text,r.created_at,u.display_name reviewer_name FROM pp_campaign_reviews r JOIN pp_users u ON u.id=r.reviewer_id WHERE r.campaign_id=? ORDER BY r.created_at ASC").bind(campaign.id).all();
        return response(request, { campaign,events:events.results,trackingLinks:trackingLinks.results,reviews:reviews.results });
      }
      if (path === "/api/admin/moderator/session" && request.method === "GET") {
        const moderator = await moderatorSessionFor(request, env);
        return response(request, moderator
          ? { authenticated: true, role: "moderator", user: { id: moderator.id, email: moderator.email, displayName: moderator.display_name } }
          : { authenticated: false });
      }
      if (path === "/api/admin/moderator/logout" && request.method === "POST") {
        const moderator = await moderatorSessionFor(request, env);
        if (moderator) {
          const header = request.headers.get("Cookie") || "";
          const token = header.split(";").map(part => part.trim()).find(part => part.startsWith(MODERATOR_COOKIE_NAME + "="))?.slice(MODERATOR_COOKIE_NAME.length + 1) || "";
          if (/^[a-f0-9]{64}$/i.test(token)) {
            await env.DB.prepare("UPDATE pp_moderator_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=? AND user_id=? AND revoked_at IS NULL").bind(await H(token), moderator.id).run();
          }
        }
        return response(request, { success: true });
      }
      if (path === "/api/admin/moderator/login" && request.method === "POST") {
        if (!await limited(request, env, "moderator_login", 8)) return response(request, { error: "Too many moderator sign-in attempts. Try again later." }, 429);
        const body = await jsonBody(request);
        if (body.action === "password") {
          if (!validText(body.email,190) || !validText(body.password,128)) return response(request,{error:"Email and password are required."},400);
          const user = await env.DB.prepare(
            "SELECT u.id,u.email,u.password_salt,u.password_hash,u.display_name FROM pp_users u " +
            "JOIN pp_moderator_access a ON a.user_id=u.id AND a.revoked_at IS NULL " +
            "WHERE lower(u.email)=? AND u.status='active' AND u.email_verified_at IS NOT NULL"
          ).bind(body.email.trim().toLowerCase()).first();
          if (!user || await passwordHash(body.password,user.password_salt) !== user.password_hash) return response(request,{error:"Invalid moderator credentials or access."},401);
          const mfa = await env.DB.prepare("SELECT enabled_at FROM pp_user_mfa WHERE user_id=?").bind(user.id).first();
          if (!mfa?.enabled_at) return response(request,{error:"Moderator MFA must be enabled before access can be granted."},403);
          if (!env.MFA_ENCRYPTION_KEY) return response(request,{error:"Moderator MFA verification is temporarily unavailable."},503);
          const challenge = R(32), expiresAt = new Date(Date.now()+300000).toISOString();
          await env.DB.prepare("INSERT INTO pp_mfa_challenges(challenge_hash,user_id,expires_at) VALUES(?,?,?)").bind(await H(challenge),user.id,expiresAt).run();
          return response(request,{mfaRequired:true,challenge,expiresAt});
        }
        if (body.action === "mfa") {
          const challenge = String(body.challenge || ""), code = String(body.code || "").trim();
          if (!/^[a-f0-9]{64}$/i.test(challenge) || !/^(?:\d{6}|[a-f0-9]{16})$/i.test(code)) return response(request,{error:"A valid challenge and authenticator or recovery code are required."},400);
          if (!env.MFA_ENCRYPTION_KEY) return response(request,{error:"Moderator MFA verification is temporarily unavailable."},503);
          const challengeHash = await H(challenge);
          const claim = await env.DB.prepare("UPDATE pp_mfa_challenges SET attempts=attempts+1 WHERE challenge_hash=? AND used_at IS NULL AND julianday(expires_at)>julianday('now') AND attempts<5 RETURNING user_id,attempts").bind(challengeHash).first();
          if (!claim) return response(request,{error:"MFA challenge is invalid, expired or locked. Sign in again."},401);
          const user = await env.DB.prepare(
            "SELECT u.id,u.email,u.display_name FROM pp_users u " +
            "JOIN pp_moderator_access a ON a.user_id=u.id AND a.revoked_at IS NULL " +
            "JOIN pp_user_mfa m ON m.user_id=u.id AND m.enabled_at IS NOT NULL " +
            "WHERE u.id=? AND u.status='active' AND u.email_verified_at IS NOT NULL"
          ).bind(claim.user_id).first();
          if (!user) return response(request,{error:"Moderator MFA challenge is invalid."},401);
          let verified = false;
          if (/^\d{6}$/.test(code)) {
            const mfa = await env.DB.prepare("SELECT secret_ciphertext,last_counter FROM pp_user_mfa WHERE user_id=? AND enabled_at IS NOT NULL").bind(user.id).first();
            if (mfa?.secret_ciphertext) {
              try {
                const secret = await decryptTotpSecret(mfa.secret_ciphertext,env.MFA_ENCRYPTION_KEY);
                const counter = await verifyTotp(secret,code,{window:1,lastCounter:Number(mfa.last_counter ?? -1)});
                if (counter !== null) {
                  const updated = await env.DB.prepare("UPDATE pp_user_mfa SET last_counter=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND enabled_at IS NOT NULL AND last_counter<?").bind(counter,user.id,counter).run();
                  verified = !!updated.meta?.changes;
                }
              } catch (error) {
                console.error("MODERATOR_TOTP_VERIFY_FAILED",String(error?.message || error || "unknown").slice(0,120));
                return response(request,{error:"Moderator MFA verification is temporarily unavailable."},503);
              }
            }
          } else {
            const consumed = await env.DB.prepare("UPDATE pp_mfa_recovery_codes SET used_at=CURRENT_TIMESTAMP WHERE code_hash=? AND user_id=? AND used_at IS NULL RETURNING code_hash").bind(await H(code.toLowerCase()),user.id).first();
            verified = !!consumed;
          }
          if (!verified) {
            if (claim.attempts >= 5) await env.DB.prepare("UPDATE pp_mfa_challenges SET used_at=CURRENT_TIMESTAMP WHERE challenge_hash=? AND used_at IS NULL").bind(challengeHash).run();
            return response(request,{error:"The authenticator or recovery code is invalid, expired or already used."},401);
          }
          const used = await env.DB.prepare("UPDATE pp_mfa_challenges SET used_at=CURRENT_TIMESTAMP WHERE challenge_hash=? AND used_at IS NULL").bind(challengeHash).run();
          if (!used.meta?.changes) return response(request,{error:"MFA challenge was already used. Sign in again."},401);
          const token = R(32), now = new Date().toISOString(), expiresAt = new Date(Date.now()+8*60*60*1000).toISOString();
          await env.DB.prepare("INSERT INTO pp_moderator_sessions(token_hash,user_id,created_at,expires_at,mfa_verified_at) VALUES(?,?,?,?,?)").bind(await H(token),user.id,now,expiresAt,now).run();
          await env.DB.prepare("INSERT INTO pp_audit_events(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)").bind(R(16),user.id,"moderator.login","moderator_session",await H(token)).run();
          return response(request,{authenticated:true,token,expiresAt,user:{id:user.id,email:user.email,displayName:user.display_name}});
        }
        return response(request,{error:"Unsupported moderator login action."},400);
      }
      if (path.startsWith("/api/admin/")) {
        const isGeoImport = path === "/api/admin/hive/geography/units" && request.method === "POST";
        const isDomainImport = path === "/api/admin/hive/domains/import" && request.method === "POST";
        const adminLimit = isGeoImport ? 1000 : isDomainImport ? 100 : 20;
        const adminRoute = isGeoImport ? "hive_geo_import" : isDomainImport ? "hive_domain_import" : "admin";
        // The public moderator workspace has its own MFA-backed cookie session.
        // Internal automation endpoints retain the separate server-only admin key.
        const isModeratorWorkspaceRoute =
          path === "/api/admin/listings" || path === "/api/admin/reports" ||
          /^\/api\/admin\/listings\/[a-f0-9]+\/(verify-owner|verify-metrics|approve|reject)$/.test(path) ||
          /^\/api\/admin\/reports\/[a-f0-9]+\/(review|dismiss)$/.test(path) ||
          /^\/api\/admin\/publisher-candidates\/[a-zA-Z0-9_-]{8,100}\/domain-challenge(?:\/[a-f0-9]{32}\/verify)?$/.test(path);
        let moderator = null;
        let actorId = "admin-service";
        try {
          if (!await limited(request, env, adminRoute, adminLimit)) return response(request, { error: "Too many administrative requests. Try again in 15 minutes." }, 429);
          if (isModeratorWorkspaceRoute) {
            moderator = await moderatorSessionFor(request, env);
            if (!moderator) return response(request, { error: "Moderator authentication required." }, 401);
            actorId = moderator.id;
          } else {
            const config = await env.DB.prepare("SELECT key_hash FROM pp_admin_config WHERE id=1").first();
            const supplied = request.headers.get("X-Admin-Key") || "";
            if (!config) return response(request, { error: "Admin access is not initialized." }, 503);
            if (!supplied || await H(supplied) !== config.key_hash) return response(request, { error: "Forbidden." }, 403);
          }
        } catch (error) {
          const detail = String(error?.message || error || "unknown admin guard error").slice(0,240);
          console.error("ADMIN_GUARD_FAILED", JSON.stringify({ path, detail }));
          return response(request, { error: "ADMIN_GUARD_FAILED" }, 503);
        }
        const domainChallengeMatch = path.match(/^\/api\/admin\/publisher-candidates\/([a-zA-Z0-9_-]{8,100})\/domain-challenge$/);
        if (domainChallengeMatch && request.method === "POST") {
          if (env.PUBLISHER_DOMAIN_CHALLENGE_TEST_MODE !== "enabled") {
            return response(request, { error: "Not found." }, 404);
          }
          if (!env.PUBLISHER_DOMAIN_CHALLENGE_DB) {
            return response(request, { error: "STAGING_CHALLENGE_DATABASE_NOT_CONFIGURED" }, 503);
          }
          try {
            const result = await createCandidateDomainChallenge({
              db: env.PUBLISHER_DOMAIN_CHALLENGE_DB,
              candidateId: domainChallengeMatch[1],
              enabled: true
            });
            return response(request, result.ok ? { challenge: result.challenge } : { error: result.error }, result.status);
          } catch (error) {
            console.error("PUBLISHER_DOMAIN_CHALLENGE_CREATE_FAILED", JSON.stringify({
              reason: String(error?.message || error || "unknown").slice(0, 120)
            }));
            return response(request, { error: "DOMAIN_CHALLENGE_UNAVAILABLE" }, 503);
          }
        }
        const domainVerifyMatch = path.match(/^\/api\/admin\/publisher-candidates\/([a-zA-Z0-9_-]{8,100})\/domain-challenge\/([a-f0-9]{32})\/verify$/);
        if (domainVerifyMatch && request.method === "POST") {
          if (env.PUBLISHER_DOMAIN_CHALLENGE_TEST_MODE !== "enabled") {
            return response(request, { error: "Not found." }, 404);
          }
          if (!env.PUBLISHER_DOMAIN_CHALLENGE_DB) {
            return response(request, { error: "STAGING_CHALLENGE_DATABASE_NOT_CONFIGURED" }, 503);
          }
          try {
            const result = await verifyCandidateDomainChallenge({
              db: env.PUBLISHER_DOMAIN_CHALLENGE_DB,
              candidateId: domainVerifyMatch[1],
              challengeId: domainVerifyMatch[2],
              enabled: true
            });
            return response(request, result.ok
              ? { verified: true, method: result.verification.method, verifiedAt: result.verification.verifiedAt }
              : { verified: false, error: result.error }, result.status);
          } catch (error) {
            console.error("PUBLISHER_DOMAIN_CHALLENGE_VERIFY_FAILED", JSON.stringify({
              reason: String(error?.message || error || "unknown").slice(0, 120)
            }));
            return response(request, { error: "DOMAIN_CHALLENGE_VERIFICATION_UNAVAILABLE" }, 503);
          }
        }
        if (path === "/api/admin/publisher-discovery/report" && request.method === "GET") {
          return publisherDiscoveryAdminReportResponse(request, env.DB);
        }
        if (path === "/api/admin/gmail-test" && request.method === "POST") {
          if (!env.GMAIL_BRIDGE_URL || !env.GMAIL_BRIDGE_SECRET) {
            return response(request, { ok: false, error: "GMAIL_BRIDGE_NOT_CONFIGURED" }, 503);
          }
          if (!await limited(request, env, "admin_gmail_test", 1)) {
            return response(request, { ok: false, error: "GMAIL_TEST_RATE_LIMITED" }, 429);
          }
          const bridgeUrl = new URL(env.GMAIL_BRIDGE_URL);
          if (bridgeUrl.protocol !== "https:" || !bridgeUrl.pathname.endsWith("/exec")) {
            return response(request, { ok: false, error: "INVALID_GMAIL_BRIDGE_URL" }, 503);
          }
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 15000);
          try {
            const bridgeResponse = await fetch(bridgeUrl.toString(), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "send",
                secret: env.GMAIL_BRIDGE_SECRET,
                to: "mo.zandi1364@gmail.com",
                subject: "PinkQueenPlus Ads — Gmail connection test",
                text: "This is a test email confirming that the PinkQueenPlus Ads Gmail bridge can send email successfully. No action is required."
              }),
              redirect: "follow",
              signal: controller.signal
            });
            const payload = await bridgeResponse.json().catch(() => null);
            if (!bridgeResponse.ok || !payload || payload.ok !== true || payload.accepted !== true) {
              return response(request, {
                ok: false,
                status: "send_rejected",
                httpStatus: bridgeResponse.status,
                bridgeError: payload && typeof payload.error === "string" ? payload.error : "unexpected_response"
              }, 502);
            }
            return response(request, { ok: true, status: "email_accepted", recipient: "mo.zandi1364@gmail.com" });
          } catch (error) {
            console.error("GMAIL_TEST_SEND_FAILED", String(error?.message || error || "unknown").slice(0,160));
            return response(request, { ok: false, status: "send_unreachable" }, 502);
          } finally {
            clearTimeout(timeout);
          }
        }
        if (path === "/api/admin/users" && request.method === "GET") {
          const result = await env.DB.prepare("SELECT id,email,display_name,role,status,created_at FROM pp_users ORDER BY created_at DESC LIMIT 200").all();
          return response(request, { users: result.results });
        }
        const userMatch = path.match(/^\/api\/admin\/users\/([a-f0-9]+)\/(suspend|restore)$/);
        if (userMatch && request.method === "POST") {
          const status = userMatch[2] === "suspend" ? "suspended" : "active";
          const result = await env.DB.prepare("UPDATE pp_users SET status=? WHERE id=?").bind(status,userMatch[1]).run();
          if (!result.meta.changes) return response(request, { error: "User not found." }, 404);
          await env.DB.prepare("DELETE FROM pp_sessions WHERE user_id=?").bind(userMatch[1]).run();
          await env.DB.prepare("INSERT INTO pp_audit_events(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)").bind(R(16),actorId,"user."+status,"user",userMatch[1]).run();
          return response(request, { id: userMatch[1], status, sessionsRevoked: true });
        }
        if (path === "/api/admin/reports" && request.method === "GET") {
          const result = await env.DB.prepare("SELECT r.id,r.listing_id,l.title listing_title,r.reason,r.details,r.status,r.created_at,u.email reporter_email,u.display_name reporter_name FROM pp_reports r JOIN pp_listings l ON l.id=r.listing_id JOIN pp_users u ON u.id=r.reporter_id WHERE r.status='open' ORDER BY r.created_at ASC LIMIT 100").all();
          return response(request, { reports: result.results });
        }
        const reportMatch = path.match(/^\/api\/admin\/reports\/([a-f0-9]+)\/(review|dismiss)$/);
        if (reportMatch && request.method === "POST") {
          const status = reportMatch[2] === "review" ? "reviewed" : "dismissed";
          const result = await env.DB.prepare("UPDATE pp_reports SET status=? WHERE id=? AND status='open'").bind(status,reportMatch[1]).run();
          if (!result.meta.changes) return response(request, { error: "Open report not found." }, 404);
          await env.DB.prepare("INSERT INTO pp_audit_events(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)").bind(R(16),actorId,"listing.report_"+status,"report",reportMatch[1]).run();
          return response(request, { id: reportMatch[1], status });
        }
        if (path === "/api/admin/listings" && request.method === "GET") {
          const result = await env.DB.prepare("SELECT l.*,u.email owner_email,u.display_name owner_name FROM pp_listings l JOIN pp_users u ON u.id=l.owner_id WHERE l.status='pending' ORDER BY l.created_at LIMIT 100").all();
          return response(request, { listings: result.results });
        }
        const ownerVerifyMatch = path.match(/^\/api\/admin\/listings\/([a-f0-9]+)\/verify-owner$/);
        if (ownerVerifyMatch && request.method === "POST") {
          const body = await jsonBody(request);
          const method = ["website_control","official_social","domain_email","manual_document","other_public_evidence"].includes(body.method) ? body.method : "";
          if (!method || !validText(body.note, 1000)) return response(request, { error: "A verification method and review note are required." }, 400);
          const result = await env.DB.prepare("UPDATE pp_listings SET owner_verification_status='verified',owner_verification_method=?,owner_verification_note=?,owner_verified_at=CURRENT_TIMESTAMP,owner_verified_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND ownership_evidence_url IS NOT NULL AND status IN ('pending','active')").bind(method,body.note.trim(),actorId,ownerVerifyMatch[1]).run();
          if (!result.meta.changes) return response(request, { error: "Listing not found or no ownership evidence was submitted." }, 404);
          await env.DB.prepare("INSERT INTO pp_audit_events(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)").bind(R(16),actorId,"listing.owner_verified","listing",ownerVerifyMatch[1]).run();
          return response(request, { id: ownerVerifyMatch[1], ownerVerificationStatus: "verified", method, notice: "Ownership evidence reviewed and recorded. Listing publication still requires separate moderation approval." });
        }
        const verifyPath = path.split("/");
        if (path.endsWith("/verify-metrics") && request.method === "POST" && verifyPath[4]) {
          const result = await env.DB.prepare("UPDATE pp_listings SET metrics_status='verified',updated_at=CURRENT_TIMESTAMP WHERE id=? AND metrics_evidence_url IS NOT NULL").bind(verifyPath[4]).run();
          if (result.meta.changes) { await env.DB.prepare("INSERT INTO pp_audit_events(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)").bind(R(16), actorId, "listing.metrics_evidence_verified", "listing", verifyPath[4]).run(); return response(request, { id: verifyPath[4], metricsStatus: "verified" }); }
          return response(request, { error: "Listing not found or no evidence URL was supplied." }, 404);
        }
        const match = path.match(/^\/api\/admin\/listings\/([a-f0-9]+)\/(approve|reject)$/);
        if (match && request.method === "POST") {
          const body = await jsonBody(request);
          if (match[2] === "approve") {
            const ownership = await env.DB.prepare("SELECT owner_verification_status FROM pp_listings WHERE id=? AND status='pending'").bind(match[1]).first();
            if (!ownership || ownership.owner_verification_status !== "verified") return response(request, { error: "Owner or authorised-representative verification is required before publication." }, 409);
          }
          const status = match[2] === "approve" ? "active" : "rejected";
          const reason = match[2] === "reject" && validText(body.reason, 1000) ? body.reason.trim() : null;
          if (status === "rejected" && !reason) return response(request, { error: "A clear rejection reason is required." }, 400);
          const result = await env.DB.prepare("UPDATE pp_listings SET status=?,rejection_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(status, reason, match[1]).run();
          if (result.meta.changes) { await env.DB.prepare("INSERT INTO pp_audit_events(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)").bind(R(16), actorId, "listing." + status, "listing", match[1]).run(); return response(request, { id: match[1], status, rejectionReason: reason }); }
          return response(request, { error: "Pending listing not found." }, 404);
        }
      }

      if (path === "/api/admin/prospects/candidates" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const rows = await env.DB.prepare("SELECT prospect_id,business_name,country_code,website_url,website_host,source_url,source_type,observed_at,evidence_excerpt,industry,city,discovery_language_hint,evidence_score,review_status,review_note,created_at FROM pp_prospect_candidates ORDER BY evidence_score DESC, observed_at DESC LIMIT 100").all();
        const counts = await env.DB.prepare("SELECT review_status,COUNT(*) AS count FROM pp_prospect_candidates GROUP BY review_status").all();
        return response(request, { candidates: rows.results || [], counts: counts.results || [], limit: 100 });
      }
      if (path === "/api/admin/prospects/candidates" && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!Array.isArray(body.candidates) || body.candidates.length < 1 || body.candidates.length > 25) return response(request, { error: "Provide 1 to 25 evidence-backed business candidates." }, 400);
        const statements = [];
        const seen = new Set();
        const rejected = [];
        const accepted = [];
        for (let i = 0; i < body.candidates.length; i++) {
          const normalized = normalizeProspectCandidate(body.candidates[i] || {});
          if (normalized.status !== "candidate") { rejected.push({ index: i, reasons: normalized.errors }); continue; }
          const candidate = normalized.candidate;
          const host = candidate.websiteHost;
          const key = candidate.countryCode + ":" + host;
          if (seen.has(key)) { rejected.push({ index: i, reason: "duplicate_in_submission" }); continue; }
          seen.add(key);
          const existing = await env.DB.prepare("SELECT prospect_id FROM pp_prospect_candidates WHERE country_code=? AND website_host=?").bind(candidate.countryCode, host).first();
          if (existing) { rejected.push({ index: i, reason: "candidate_already_exists", prospectId: existing.prospect_id }); continue; }
          const score = scoreProspectCandidate(candidate);
          const prospectId = "prospect-" + R(16);
          statements.push(env.DB.prepare("INSERT INTO pp_prospect_candidates(prospect_id,business_name,country_code,website_url,website_host,source_url,source_type,observed_at,evidence_excerpt,industry,city,discovery_language_hint,evidence_score,review_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(prospectId,candidate.businessName,candidate.countryCode,candidate.websiteUrl,host,candidate.sourceUrl,candidate.sourceType,candidate.observedAt,candidate.evidenceExcerpt,candidate.industry,candidate.city,candidate.discoveryLanguageHint,score.score,score.status));
          accepted.push({ prospectId, businessName: candidate.businessName, countryCode: candidate.countryCode, evidenceScore: score.score, reviewStatus: score.status });
        }
        if (statements.length) await env.DB.batch(statements);
        return response(request, { success: true, submitted: body.candidates.length, saved: accepted.length, accepted, rejected, note: "Prospects are stored for human review only. No contact details are collected, no email is prepared or sent, and no marketplace listing is created." });
      }
      const prospectHandoffMatch = path.match(/^\/api\/admin\/prospects\/candidates\/([A-Za-z0-9_-]+)\/handoff$/);
      if (prospectHandoffMatch && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const permissionEvidence = typeof body.permissionEvidence === "string" ? body.permissionEvidence.trim().slice(0,1000) : "";
        if (permissionEvidence.length < 20) return response(request, { error: "Evidence of explicit business opt-in is required (at least 20 characters)." }, 400);
        const candidate = await env.DB.prepare("SELECT prospect_id,business_name,country_code,website_url,website_host,source_url,evidence_excerpt,industry,city,discovery_language_hint,review_status FROM pp_prospect_candidates WHERE prospect_id=?").bind(prospectHandoffMatch[1]).first();
        if (!candidate) return response(request, { error: "Prospect not found." }, 404);
        if (candidate.review_status !== "reviewed") return response(request, { error: "Review this candidate before handing it to email specialists." }, 409);
        const suppression = await env.DB.prepare("SELECT reason FROM pp_outreach_suppressions WHERE email_hash=?").bind(await H(email)).first();
        const suppressionStatus = !suppression ? "clear" : suppression.reason === "opt_out" ? "opted_out" : suppression.reason === "bounce" ? "bounced" : suppression.reason === "complaint" ? "complaint" : "blocked";
        const gate = outreachHandoffGate(
          { countryCode: candidate.country_code },
          {
            email,
            permissionBasis: body.explicitOptInConfirmed === true ? "explicit_opt_in" : "unknown",
            permissionEvidence,
            suppressionStatus,
            jurisdictionReview: body.jurisdictionReview,
            businessContactConfirmed: body.businessContactConfirmed === true
          }
        );
        if (gate.status !== "ready_for_existing_email_specialists") return response(request, { error: "Prospect handoff blocked.", blockers: gate.blockers }, 409);
        const preferredLanguage = typeof body.preferredLanguage === "string" ? body.preferredLanguage.trim().toLowerCase().split(/[-_]/)[0] : "";
        if (body.preferredLanguageConfirmed !== true || !["en", "fa"].includes(preferredLanguage)) {
          return response(request, { error: "The business must explicitly choose a supported email language (English or Persian).", blockers: ["preferred_language_not_explicit_or_supported"] }, 409);
        }
        const existing = await env.DB.prepare("SELECT contact_id FROM pp_outreach_contacts WHERE email=?").bind(email).first();
        if (existing) return response(request, { error: "This email already exists in outreach contacts.", contactId: existing.contact_id }, 409);
        const contactId = "outreach-" + R(16);
        const context = {
          website: candidate.website_url,
          sourceUrl: candidate.source_url,
          sourceExcerpt: candidate.evidence_excerpt,
          prospectId: candidate.prospect_id,
          industry: candidate.industry,
          city: candidate.city
        };
        await env.DB.prepare("INSERT INTO pp_outreach_contacts(contact_id,business_name,email,website_host,country_code,city,preferred_language,industry,business_context_json,source_type,permission_basis,permission_evidence,suppression_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(
          contactId,candidate.business_name,email,candidate.website_host,candidate.country_code,candidate.city,preferredLanguage,candidate.industry,JSON.stringify(context),"user_supplied","explicit_opt_in",permissionEvidence,suppressionStatus
        ).run();
        return response(request, {
          success: true,
          contactId,
          prospectId: candidate.prospect_id,
          handoff: "ready_for_existing_email_specialists",
          dispatch: "disabled_human_approval_required",
          note: "The opted-in business contact is now available in the email-specialist workspace. No draft was sent and no email was sent."
        });
      }
      const prospectReviewMatch = path.match(/^\/api\/admin\/prospects\/candidates\/([A-Za-z0-9_-]+)\/review$/);
      if (prospectReviewMatch && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        const reviewStatus = body.reviewStatus;
        if (!["reviewed", "not_relevant"].includes(reviewStatus)) return response(request, { error: "reviewStatus must be reviewed or not_relevant." }, 400);
        const reviewNote = typeof body.reviewNote === "string" ? body.reviewNote.trim().slice(0,1000) : "";
        if (reviewStatus === "not_relevant" && !reviewNote) return response(request, { error: "A reason is required when marking a candidate not relevant." }, 400);
        const result = await env.DB.prepare("UPDATE pp_prospect_candidates SET review_status=?,review_note=?,updated_at=CURRENT_TIMESTAMP WHERE prospect_id=? AND review_status IN ('new','needs_more_evidence','qualified_for_human_review','reviewed')").bind(reviewStatus,reviewNote || null,prospectReviewMatch[1]).run();
        if (result.meta.changes) return response(request, { success: true, prospectId: prospectReviewMatch[1], reviewStatus, note: "Review recorded. This does not create a contact or authorize outreach." });
        return response(request, { error: "Prospect not found or no longer reviewable." }, 404);
      }

      if (path === "/api/admin/outreach/contacts" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const rows = await env.DB.prepare("SELECT contact_id,business_name,email,country_code,preferred_language,industry,permission_basis,suppression_status,created_at FROM pp_outreach_contacts ORDER BY created_at DESC LIMIT 50").all();
        return response(request, { contacts: rows.results || [] });
      }
      if (path === "/api/admin/outreach/contacts" && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!Array.isArray(body.contacts) || body.contacts.length < 1 || body.contacts.length > 25) return response(request, { error: "Provide 1 to 25 business contacts." }, 400);
        const allowedSources = new Set(["user_supplied","inbound","public_business_contact"]);
        const allowedPermissions = new Set(["explicit_opt_in","existing_relationship","legitimate_interest_review_required","unknown"]);
        const statements = [];
        const seen = new Set();
        const rejected = [];
        const acceptedContacts = [];
        for (let i = 0; i < body.contacts.length; i++) {
          const item = body.contacts[i] || {};
          const businessName = typeof item.businessName === "string" ? item.businessName.trim().slice(0,180) : "";
          const email = typeof item.email === "string" ? item.email.trim().toLowerCase() : "";
          const sourceType = allowedSources.has(item.sourceType) ? item.sourceType : "user_supplied";
          const permissionBasis = allowedPermissions.has(item.permissionBasis) ? item.permissionBasis : "unknown";
          const context = item.context && typeof item.context === "object" && !Array.isArray(item.context) ? item.context : {};
          if (!businessName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(email) || JSON.stringify(context).length > 8000) { rejected.push({ index: i, reason: "invalid_or_duplicate_contact_or_context_too_large" }); continue; }
          seen.add(email);
          const existing = await env.DB.prepare("SELECT contact_id FROM pp_outreach_contacts WHERE email=?").bind(email).first();
          if (existing) { rejected.push({ index: i, reason: "contact_already_exists", contactId: existing.contact_id }); continue; }
          const website = typeof context.website === "string" ? context.website.trim().slice(0,500) : "";
          let websiteHost = null;
          try { const parsed = new URL(website); if (["https:","http:"].includes(parsed.protocol)) websiteHost = parsed.hostname.toLowerCase(); } catch {}
          const suppression = await env.DB.prepare("SELECT reason FROM pp_outreach_suppressions WHERE email_hash=?").bind(await H(email)).first();
          const suppressionStatus = !suppression ? "clear" : suppression.reason === "opt_out" ? "opted_out" : suppression.reason === "bounce" ? "bounced" : suppression.reason === "complaint" ? "complaint" : "blocked";
          const contactId = "outreach-" + R(16);
          statements.push(env.DB.prepare("INSERT INTO pp_outreach_contacts(contact_id,business_name,email,website_host,country_code,region,city,preferred_language,industry,business_context_json,source_type,permission_basis,permission_evidence,suppression_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(contactId,businessName,email,websiteHost,typeof item.countryCode === "string" ? item.countryCode.toUpperCase().slice(0,2) : null,typeof item.region === "string" ? item.region.slice(0,120) : null,typeof item.city === "string" ? item.city.slice(0,120) : null,typeof item.preferredLanguage === "string" ? item.preferredLanguage.slice(0,20) : null,typeof item.industry === "string" ? item.industry.slice(0,120) : null,JSON.stringify(context),sourceType,permissionBasis,typeof item.permissionEvidence === "string" ? item.permissionEvidence.slice(0,1000) : null,suppressionStatus));
          acceptedContacts.push({ contactId, businessName, email, suppressionStatus });
        }
        if (statements.length) await env.DB.batch(statements);
        return response(request, { success: true, submitted: body.contacts.length, processed: statements.length, acceptedContacts, rejected, note: "Contacts are stored for review only. No emails are sent." });
      }
      if (path === "/api/admin/outreach/suppress" && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const reason = body.reason;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !["opt_out","bounce","complaint","manual_block"].includes(reason)) return response(request, { error: "Valid email and suppression reason required." }, 400);
        await env.DB.prepare("INSERT INTO pp_outreach_suppressions(email_hash,reason) VALUES(?,?) ON CONFLICT(email_hash) DO UPDATE SET reason=excluded.reason,created_at=CURRENT_TIMESTAMP").bind(await H(email),reason).run();
        await env.DB.prepare("UPDATE pp_outreach_contacts SET suppression_status=?,updated_at=CURRENT_TIMESTAMP WHERE email=?").bind(reason === "opt_out" ? "opted_out" : reason === "bounce" ? "bounced" : reason === "complaint" ? "complaint" : "blocked",email).run();
        return response(request, { success: true, email, reason, note: "Contact is suppressed. No email was sent." });
      }
      if (path === "/api/admin/outreach/prepare" && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!validText(body.contactId, 120)) return response(request, { error: "A valid contactId is required." }, 400);
        const contact = await env.DB.prepare("SELECT * FROM pp_outreach_contacts WHERE contact_id=?").bind(body.contactId.trim()).first();
        if (!contact) return response(request, { error: "Outreach contact not found." }, 404);
        let context = {};
        try { context = JSON.parse(contact.business_context_json || "{}"); } catch { return response(request, { error: "Stored business context is invalid." }, 500); }
        const suppressed = await env.DB.prepare("SELECT reason FROM pp_outreach_suppressions WHERE email_hash=?").bind(await H(contact.email.toLowerCase())).first();
        const suppressionStatus = suppressed ? suppressed.reason === "opt_out" ? "opted_out" : suppressed.reason === "bounce" ? "bounced" : suppressed.reason === "complaint" ? "complaint" : "blocked" : contact.suppression_status;
        const result = runOutreachSpecialists({ ...context, businessName: contact.business_name, email: contact.email, industry: contact.industry, countryCode: contact.country_code, region: contact.region, city: contact.city, preferredLanguage: contact.preferred_language, permissionBasis: contact.permission_basis, permissionEvidence: contact.permission_evidence, suppressionStatus });
        const agents = [
          ["language",result.analysis.language],["culture_context",result.analysis.culture],["local_market",result.analysis.localMarket],["industry_role",result.analysis.industry],["communication_style",result.analysis.communication],["ethical_persuasion",result.analysis.persuasion],["copywriter",result.draft],["quality_gate",result.quality]
        ];
        const statements = agents.map(([kind,value]) => env.DB.prepare("INSERT INTO pp_outreach_analyses(analysis_id,contact_id,agent_kind,status,evidence_json,result_json,completed_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)").bind("analysis-" + R(16),contact.contact_id,kind,kind === "quality_gate" && result.quality.blockers.length ? "blocked" : kind === "copywriter" && result.draft.status !== "drafted" ? "blocked" : kind === "language" && result.analysis.language.status !== "ready" ? "blocked" : "done",JSON.stringify({ source: "contact_record_and_business_context" }),JSON.stringify(value)));
        await env.DB.batch(statements);
        let draftId = null;
        if (result.draft.status === "drafted") {
          draftId = "draft-" + R(16);
          await env.DB.prepare("INSERT INTO pp_outreach_drafts(draft_id,contact_id,language,subject,body,personalization_evidence_json,quality_status) VALUES(?,?,?,?,?,?,?)").bind(draftId,contact.contact_id,result.draft.language,result.draft.subject,result.draft.body,JSON.stringify({ claimsUsed: result.draft.claimsUsed, evidenceUsed: result.draft.evidenceUsed, style: result.draft.style }),result.quality.blockers.length ? "needs_human_review" : "passed").run();
        }
        return response(request, { success: true, contactId: contact.contact_id, draftId, analysis: result.analysis, quality: result.quality, dispatch: "disabled_human_approval_required", note: "Draft saved for human review only; Gmail bridge was not called." });
      }
      const outreachDraftMatch = path.match(/^\/api\/admin\/outreach\/drafts\/([A-Za-z0-9_-]+)(\/send)?$/);
      if (outreachDraftMatch && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const draft = await env.DB.prepare("SELECT d.draft_id,d.contact_id,d.language,d.subject,d.body,d.personalization_evidence_json,d.quality_status,d.human_approval_status,d.send_status,d.created_at,c.business_name,c.email,c.permission_basis,c.suppression_status FROM pp_outreach_drafts d JOIN pp_outreach_contacts c ON c.contact_id=d.contact_id WHERE d.draft_id=?").bind(outreachDraftMatch[1]).first();
        if (!draft) return response(request, { error: "Draft not found." }, 404);
        return response(request, { draft, automaticSending: false });
      }
      if (outreachDraftMatch && request.method === "POST" && new URL(request.url).pathname.endsWith("/send")) {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        if (!env.GMAIL_BRIDGE_URL || !env.GMAIL_BRIDGE_SECRET) return response(request, { error: "GMAIL_BRIDGE_NOT_CONFIGURED" }, 503);
        if (!await limited(request, env, "outreach_single_send", 5)) return response(request, { error: "OUTREACH_SEND_RATE_LIMITED", note: "Maximum five individually approved sends per 15-minute window." }, 429);
        const draft = await env.DB.prepare("SELECT d.draft_id,d.subject,d.body,d.quality_status,d.human_approval_status,d.send_status,c.email,c.permission_basis,c.suppression_status,c.business_context_json FROM pp_outreach_drafts d JOIN pp_outreach_contacts c ON c.contact_id=d.contact_id WHERE d.draft_id=?").bind(outreachDraftMatch[1]).first();
        if (!draft) return response(request, { error: "Draft not found." }, 404);
        if (draft.quality_status !== "passed" || draft.human_approval_status !== "approved" || draft.send_status !== "not_sent") return response(request, { error: "Draft must pass quality review, be individually approved, and not have a prior send attempt." }, 409);
        if (draft.suppression_status !== "clear") return response(request, { error: "Contact is suppressed." }, 409);
        if (!["explicit_opt_in","existing_relationship","legitimate_interest_review_required"].includes(draft.permission_basis)) return response(request, { error: "Permission basis is not cleared." }, 409);
        let context = {};
        try { context = JSON.parse(draft.business_context_json || "{}"); } catch { return response(request, { error: "Stored contact context is invalid." }, 500); }
        if (context.jurisdictionReview !== "cleared" || context.senderIdentityVerified !== true) return response(request, { error: "Jurisdiction review and sender identity confirmation are required." }, 409);
        const suppressed = await env.DB.prepare("SELECT reason FROM pp_outreach_suppressions WHERE email_hash=?").bind(await H(draft.email.toLowerCase())).first();
        if (suppressed) return response(request, { error: "Contact is suppressed." }, 409);
        let bridgeUrl;
        try { bridgeUrl = new URL(env.GMAIL_BRIDGE_URL); } catch { return response(request, { error: "INVALID_GMAIL_BRIDGE_URL" }, 503); }
        if (bridgeUrl.protocol !== "https:" || !bridgeUrl.pathname.endsWith("/exec")) return response(request, { error: "INVALID_GMAIL_BRIDGE_URL" }, 503);
        const lock = await env.DB.prepare("UPDATE pp_outreach_drafts SET send_status='failed' WHERE draft_id=? AND send_status='not_sent' AND quality_status='passed' AND human_approval_status='approved'").bind(draft.draft_id).run();
        if (!lock.meta || lock.meta.changes !== 1) return response(request, { error: "SEND_ALREADY_ATTEMPTED" }, 409);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
          const bridgeResponse = await fetch(bridgeUrl.toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "send", secret: env.GMAIL_BRIDGE_SECRET, to: draft.email, subject: draft.subject, text: draft.body }),
            redirect: "follow",
            signal: controller.signal
          });
          const payload = await bridgeResponse.json().catch(() => null);
          if (!bridgeResponse.ok || !payload || payload.ok !== true || payload.accepted !== true) {
            console.error("OUTREACH_BRIDGE_REJECTED", JSON.stringify({ draftId: draft.draft_id, httpStatus: bridgeResponse.status, error: payload?.error || "unexpected_response" }));
            return response(request, { ok: false, status: "send_rejected", sendStatus: "failed", note: "The send attempt is locked to prevent duplicate delivery. Check Gmail before any retry." }, 502);
          }
          await env.DB.prepare("UPDATE pp_outreach_drafts SET send_status='sent',sent_at=CURRENT_TIMESTAMP WHERE draft_id=? AND send_status='failed'").bind(draft.draft_id).run();
          return response(request, { ok: true, status: "email_accepted", recipient: draft.email, draftId: draft.draft_id, sendStatus: "sent", note: "Gmail accepted this individually approved email; inbox delivery is not guaranteed." });
        } catch (error) {
          console.error("OUTREACH_SEND_UNCERTAIN", JSON.stringify({ draftId: draft.draft_id, detail: String(error?.message || error || "unknown").slice(0,160) }));
          return response(request, { ok: false, status: "send_outcome_unknown", sendStatus: "failed", note: "The send attempt is locked to prevent duplicates. Check Gmail before any retry." }, 502);
        } finally {
          clearTimeout(timeout);
        }
      }
      if (outreachDraftMatch && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!["approved","rejected"].includes(body.decision)) return response(request, { error: "decision must be approved or rejected." }, 400);
        const draft = await env.DB.prepare("SELECT d.draft_id,d.contact_id,d.quality_status,d.human_approval_status,c.email,c.suppression_status FROM pp_outreach_drafts d JOIN pp_outreach_contacts c ON c.contact_id=d.contact_id WHERE d.draft_id=?").bind(outreachDraftMatch[1]).first();
        if (!draft) return response(request, { error: "Draft not found." }, 404);
        if (body.decision === "approved") {
          if (draft.quality_status !== "passed" || draft.suppression_status !== "clear") return response(request, { error: "Draft is not eligible for approval; quality or suppression gate is not clear." }, 409);
          const suppressed = await env.DB.prepare("SELECT reason FROM pp_outreach_suppressions WHERE email_hash=?").bind(await H(draft.email.toLowerCase())).first();
          if (suppressed) return response(request, { error: "Contact is suppressed and cannot be approved." }, 409);
        }
        await env.DB.prepare("UPDATE pp_outreach_drafts SET human_approval_status=?,approved_at=CASE WHEN ?='approved' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE draft_id=? AND send_status='not_sent'").bind(body.decision,body.decision,draft.draft_id).run();
        return response(request, { success: true, draftId: draft.draft_id, humanApprovalStatus: body.decision, sendStatus: "not_sent", note: "Approval records review only. No email was sent." });
      }
      if (path === "/api/admin/outreach/status" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const contacts = await env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN suppression_status<>'clear' THEN 1 ELSE 0 END) AS suppressed FROM pp_outreach_contacts").first();
        const drafts = await env.DB.prepare("SELECT quality_status,human_approval_status,send_status,COUNT(*) AS count FROM pp_outreach_drafts GROUP BY quality_status,human_approval_status,send_status").all();
        const recent = await env.DB.prepare("SELECT draft_id,contact_id,language,quality_status,human_approval_status,send_status,created_at FROM pp_outreach_drafts ORDER BY created_at DESC LIMIT 20").all();
        return response(request, { system: "PinkQueenPlus Email Outreach Specialists", contacts: contacts || { total: 0, suppressed: 0 }, draftStatuses: drafts.results || [], recentDrafts: recent.results || [], automaticSending: false });
      }
      if (path === "/api/admin/hive/status" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const counts = await env.DB.prepare("SELECT status,COUNT(*) AS count FROM pp_hive_tasks GROUP BY status").all();
        const recent = await env.DB.prepare("SELECT task_id,agent_kind,status,attempts,created_at,completed_at FROM pp_hive_tasks ORDER BY created_at DESC LIMIT 12").all();
        const goal = await env.DB.prepare("SELECT goal_id,title,status,created_at,updated_at FROM pp_hive_goals WHERE goal_id='hive-site-health-v1'").first();
        return response(request, { system: "PinkQueenPlus Hive Intelligence", logicalAgentCapacity: HIVE_LOGICAL_CAPACITY, executionModel: "bounded event-driven microtasks", concurrentBatchLimit: HIVE_BATCH_SIZE, goal, counts: counts.results, recentTasks: recent.results, note: "Logical capacity is not a count of deployed or simultaneously running AI models." });
      }
      if (path === "/api/admin/hive/tick" && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        await enqueueHiveGeoCycle(env);
        await enqueueHiveSiteCycle(env);
        await enqueueHiveQualityCycle(env);
        return response(request, { success: true, run: await runHiveBatch(env, HIVE_BATCH_SIZE) });
      }
      if (path === "/api/admin/hive/domains/import" && request.method === "POST") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!Array.isArray(body.domains) || body.domains.length < 1 || body.domains.length > 250) return response(request, { error: "Provide between 1 and 250 domain records per batch." }, 400);
        const listId = typeof body.listId === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(body.listId) ? body.listId : null;
        const statements = [];
        for (const item of body.domains) {
          const domain = typeof item?.domain === "string" ? item.domain.trim().toLowerCase().replace(/\.$/, "") : "";
          const rank = Number(item?.rank);
          if (domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) || !Number.isInteger(rank) || rank < 1 || rank > 1000000) {
            return response(request, { error: "Invalid domain or rank in batch." }, 400);
          }
          statements.push(env.DB.prepare("INSERT INTO pp_hive_domain_candidates(domain,rank,source,list_id,status,first_seen,last_seen) VALUES(?,?,'tranco',?,'candidate',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) ON CONFLICT(domain) DO UPDATE SET rank=excluded.rank,list_id=excluded.list_id,last_seen=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP")
            .bind(domain, rank, listId));
        }
        await env.DB.batch(statements);
        return response(request, { success: true, imported: statements.length, listId, note: "Domains are discovery candidates only; no website was crawled and no site agent was activated." });
      }
      if (path === "/api/admin/hive/domains/status" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const totals = await env.DB.prepare("SELECT COUNT(*) AS candidates,COUNT(DISTINCT list_id) AS source_lists FROM pp_hive_domain_candidates").first();
        const byStatus = await env.DB.prepare("SELECT status,COUNT(*) AS count FROM pp_hive_domain_candidates GROUP BY status ORDER BY status").all();
        const latest = await env.DB.prepare("SELECT domain,rank,list_id,status,last_seen FROM pp_hive_domain_candidates ORDER BY rank ASC LIMIT 20").all();
        return response(request, { system: "PinkQueenPlus Global Domain Discovery", totals, byStatus: byStatus.results, topCandidates: latest.results, note: "Candidate domains are not verified reachable websites and do not receive active agents until separately reviewed and opted in." });
      }
      if (path === "/api/admin/hive/quality/evidence" && request.method === "POST") {
        try {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!Array.isArray(body.results) || body.results.length < 1 || body.results.length > 50) return response(request, { error: "Provide 1 to 50 factor evidence results." }, 400);
        const allowedStatuses = new Set(["pass","needs_attention","observed","needs_external_probe"]);
        const factors = await env.DB.prepare("SELECT DISTINCT factor_key FROM pp_hive_ai_quality_agents").all();
        const allowedFactors = new Set((factors.results || []).map(x => x.factor_key));
        const statements = [];
        const now = Math.floor(Date.now()/1000);
        const seen = new Set();
        for (const item of body.results) {
          const factor = String(item?.factor || "");
          const status = String(item?.status || "");
          const recommendation = String(item?.recommendation || "");
          if (!allowedFactors.has(factor) || !allowedStatuses.has(status) || !recommendation || seen.has(factor)) return response(request, { error: "Invalid or duplicate factor evidence item.", factor }, 400);
          seen.add(factor);
          const evidence = JSON.stringify({ ...(item.evidence && typeof item.evidence === "object" ? item.evidence : {}), source: "production-browser-audit", checkedAt: new Date().toISOString(), limitations: item.limitations || [] });
          statements.push(env.DB.prepare("UPDATE pp_hive_ai_quality_agents SET last_run=?,next_run=?,last_result_json=?,last_status=?,updated_at=CURRENT_TIMESTAMP WHERE factor_key=? AND status='active'").bind(now,now+86400,JSON.stringify({check:"browser_quality_evidence",factor,status,evidence:JSON.parse(evidence),recommendation}),status,factor));
          if (status === "needs_attention") {
            statements.push(env.DB.prepare("INSERT INTO pp_hive_ai_quality_findings(finding_id,agent_id,severity,status,evidence_json,recommendation) SELECT ? || '-' || agent_id,agent_id,CASE WHEN priority>=95 THEN 'high' WHEN priority>=80 THEN 'medium' ELSE 'low' END,'open',?,? FROM pp_hive_ai_quality_agents a WHERE factor_key=? AND status='active' AND NOT EXISTS (SELECT 1 FROM pp_hive_ai_quality_findings f WHERE f.agent_id=a.agent_id AND f.status='open' AND f.recommendation=?)").bind(R(16),evidence,recommendation,factor,recommendation));
          }
        }
        if (statements.length) {
          for (let i=0;i<statements.length;i+=80) {
            try {
              await env.DB.batch(statements.slice(i,i+80));
            } catch (error) {
              const detail = String(error?.message || error || "unknown D1 evidence batch error").slice(0,240);
              console.error("QUALITY_EVIDENCE_BATCH_FAILED", JSON.stringify({ detail, batchStart:i, batchSize:Math.min(80,statements.length-i), factors:[...seen] }));
              return response(request,{error:"QUALITY_EVIDENCE_BATCH_FAILED",batchStart:i},500);
            }
          }
        }
        return response(request,{success:true,updatedFactors:[...seen],scopedAgentsUpdated:seen.size*20,statements:statements.length,source:"production-browser-audit"});
        } catch (error) {
          const detail = String(error?.message || error || "unknown quality evidence handler error").slice(0,240);
          console.error("QUALITY_EVIDENCE_HANDLER_FAILED", JSON.stringify({ detail }));
          return response(request,{error:"QUALITY_EVIDENCE_HANDLER_FAILED"},500);
        }
      }
      
      if (path === "/api/admin/hive/quality/workflows" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const statuses = await env.DB.prepare("SELECT status,COUNT(*) AS count FROM pp_hive_workflow_runs GROUP BY status ORDER BY status").all();
        const stageStatuses = await env.DB.prepare("SELECT stage_key,status,COUNT(*) AS count FROM pp_hive_workflow_tasks GROUP BY stage_key,status ORDER BY stage_key,status").all();
        const recent = await env.DB.prepare("SELECT workflow_id,source_agent_id,scope_key,factor_key,status,created_at,updated_at,completed_at,summary_json FROM pp_hive_workflow_runs ORDER BY created_at DESC LIMIT 25").all();
        const latestTasks = await env.DB.prepare("SELECT workflow_id,stage_key,assigned_agent_id,status,attempts,updated_at,completed_at FROM pp_hive_workflow_tasks WHERE workflow_id IN (SELECT workflow_id FROM pp_hive_workflow_runs ORDER BY created_at DESC LIMIT 10) ORDER BY workflow_id,sequence_no").all();
        return response(request,{system:"PinkQueenPlus Quality-Agent Handoff Orchestrator",workflowStatuses:statuses.results||[],stageStatuses:stageStatuses.results||[],recentWorkflows:(recent.results||[]).map(x=>({...x,summary_json:undefined,summary:x.summary_json?JSON.parse(x.summary_json):null})),recentTasks:latestTasks.results||[],stageOrder:QUALITY_HANDOFF_STAGES,executionModel:"Seven distinct existing factor agents execute a dependency-gated chain. External probes remain blocked; no production code is changed automatically."});
      }
if (path === "/api/admin/hive/quality/status" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const totals = await env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active FROM pp_hive_ai_quality_agents").first();
        const statuses = await env.DB.prepare("SELECT last_status,COUNT(*) AS count FROM pp_hive_ai_quality_agents GROUP BY last_status").all();
        const tasks = await env.DB.prepare("SELECT status,COUNT(*) AS count FROM pp_hive_tasks WHERE agent_kind='ai_quality_factor_scan' GROUP BY status").all();
        const recent = await env.DB.prepare("SELECT agent_id,scope_key,factor_key,last_status,last_run,next_run FROM pp_hive_ai_quality_agents ORDER BY last_run DESC LIMIT 20").all();
        const findings = await env.DB.prepare("SELECT f.finding_id,f.agent_id,f.severity,f.recommendation,f.created_at,a.scope_key,a.factor_key,a.title FROM pp_hive_ai_quality_findings f JOIN pp_hive_ai_quality_agents a ON a.agent_id=f.agent_id WHERE f.status='open' ORDER BY CASE f.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,f.created_at DESC LIMIT 50").all();
        const findingsSummary = await env.DB.prepare("SELECT severity,COUNT(*) AS count FROM pp_hive_ai_quality_findings WHERE status='open' GROUP BY severity").all();
        return response(request,{system:"PinkQueenPlus AI Quality Micro-Agent Registry",registeredAgents:totals?.total||0,activeAgents:totals?.active||0,agentStatuses:statuses.results||[],taskStatuses:tasks.results||[],recentChecks:recent.results||[],openFindings:findings.results||[],findingsBySeverity:findingsSummary.results||[],executionModel:"Up to 15 quality micro-agent checks are queued per minute during the initial scan, then five per minute; each agent is a scoped deterministic evaluator, not a separate LLM instance."});
      }
      if (path === "/api/admin/hive/sites/status" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const counts = await env.DB.prepare("SELECT status,COUNT(*) AS agents FROM pp_hive_site_agents GROUP BY status").all();
        const recent = await env.DB.prepare("SELECT site_key,domain,country,language,category,listing_count,status,last_run,last_result_json FROM pp_hive_site_agents ORDER BY updated_at DESC LIMIT 25").all();
        const tasks = await env.DB.prepare("SELECT status,COUNT(*) AS tasks FROM pp_hive_tasks WHERE agent_kind='site_needs_scan' GROUP BY status").all();
        const total = await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_hive_site_agents").first();
        return response(request,{system:"PinkQueenPlus Website Intelligence Hive",logicalAgentCount:total?.count||0,agents:counts.results,tasks:tasks.results,recent:recent.results.map(x=>({...x,last_result_json:undefined,last_result:x.last_result_json?JSON.parse(x.last_result_json):null})),scope:"Unique hostnames represented by publisher listings; no arbitrary internet crawling."});
      }
      if (path === "/api/admin/hive/geography/status" && request.method === "GET") {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const units = await env.DB.prepare("SELECT level,COUNT(*) AS units FROM pp_hive_geo_units WHERE active=1 GROUP BY level ORDER BY level").all();
        const agents = await env.DB.prepare("SELECT status,COUNT(*) AS agents FROM pp_hive_geo_agents GROUP BY status").all();
        const recent = await env.DB.prepare("SELECT t.geo_id,t.status,t.completed_at,g.level,g.name,g.country_code FROM pp_hive_tasks t JOIN pp_hive_geo_units g ON g.geo_id=t.geo_id WHERE t.geo_id IS NOT NULL ORDER BY t.created_at DESC LIMIT 20").all();
        const total = await env.DB.prepare("SELECT COUNT(*) AS count FROM pp_hive_geo_agents").first();
        return response(request,{system:"PinkQueenPlus Geographic Hive",units:units.results,agents:agents.results,recent:recent.results,logicalAgentCount:total?.count||0,note:"Country and ISO first-level subdivisions are seeded. Finer units are created only from verifiable geographic datasets."});
      }
      if (path === "/api/admin/hive/geography/units" && request.method === "POST") {
        try {
        if (!await hiveAdminAuthorized(request, env)) return response(request, { error: "Forbidden." }, 403);
        const body = await jsonBody(request);
        if (!Array.isArray(body.units) || body.units.length<1 || body.units.length>100) return response(request,{error:"Submit between 1 and 100 geographic units."},400);
        const allowed = new Set(["admin1","admin2","region","district","city","neighborhood"]);
        const normalizeGeoName = value => String(value||"").toLowerCase()
          .replace(/[äæ]/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss")
          .replace(/ø/g,"o").replace(/å/g,"a").replace(/ł/g,"l").replace(/ı/g,"i")
          .normalize("NFKD").replace(/\p{M}/gu,"").replace(/&/g," and ")
          .replace(/[^a-z0-9]+/g," ").trim();
        const parentCache = new Map();
        const loadParents = async (countryCode, level) => {
          const key = countryCode + ":" + level;
          if (!parentCache.has(key)) {
            const rows = await env.DB.prepare("SELECT geo_id,name,country_code,metadata_json FROM pp_hive_geo_units WHERE level=? AND country_code=? AND active=1").bind(level,countryCode).all();
            const byId = new Map(), byName = new Map();
            for (const row of rows.results || []) {
              byId.set(row.geo_id,row);
              let original = "";
              try { original = JSON.parse(row.metadata_json||"{}").original_name||""; } catch {}
              for (const name of [row.name,original]) {
                const normalized = normalizeGeoName(name);
                if (!normalized) continue;
                if (!byName.has(normalized)) byName.set(normalized,[]);
                byName.get(normalized).push(row);
              }
            }
            parentCache.set(key,{byId,byName});
          }
          return parentCache.get(key);
        };
        const uniqueNameMatch = (parents, name) => {
          const matches = parents.byName.get(normalizeGeoName(name)) || [];
          const unique = [...new Map(matches.map(row=>[row.geo_id,row])).values()];
          return unique.length===1 ? unique[0] : null;
        };
        const statements = [];
        const statementKinds = [];
        const pendingAdmin1Names = new Set();
        let inserted=0,agentsRegistered=0,skipped=0,skippedParent=0,skippedInvalid=0,skippedExisting=0;
        for (const item of body.units) {
          if (!item || !allowed.has(item.level) || !validText(item.name,160) || !/^[A-Z]{2}$/.test(item.countryCode||"") || !validText(item.source,80) || !validText(item.sourceRef,160)) { skipped++; skippedInvalid++; continue; }
          const countryCode = item.countryCode;
          const parentGeoIdCandidate = validText(item.parentGeoId,180) ? item.parentGeoId.trim() : "";
          let parent = null;
          if (item.level === "admin1") {
            const existing = await loadParents(countryCode,"admin1");
            const normalizedName = normalizeGeoName(item.name);
            if ((existing.byName.get(normalizedName)||[]).length || pendingAdmin1Names.has(countryCode+":"+normalizedName)) { skippedExisting++; continue; }
            const countries = await loadParents(countryCode,"country");
            parent = countries.byId.get(parentGeoIdCandidate) || countries.byId.get("country:"+countryCode);
            pendingAdmin1Names.add(countryCode+":"+normalizedName);
          } else if (item.level === "city" && parentGeoIdCandidate.startsWith("admin2:")) {
            const admin2Parents = await loadParents(countryCode,"admin2");
            parent = admin2Parents.byId.get(parentGeoIdCandidate) || null;
            if (!parent && validText(item.parentName,160)) {
              const admin1Parents = await loadParents(countryCode,"admin1");
              parent = uniqueNameMatch(admin1Parents,item.parentName);
            }
          } else {
            const admin1Parents = await loadParents(countryCode,"admin1");
            parent = admin1Parents.byId.get(parentGeoIdCandidate) || null;
            if (!parent && validText(item.parentName,160)) parent = uniqueNameMatch(admin1Parents,item.parentName);
          }
          if (!parent || parent.country_code!==countryCode) { skipped++; skippedParent++; continue; }
          const geoId = item.geoId && validText(item.geoId,180) ? item.geoId.trim() : item.level+":"+item.sourceRef.trim();
          statements.push(env.DB.prepare("INSERT OR IGNORE INTO pp_hive_geo_units(geo_id,level,name,country_code,parent_geo_id,source,source_ref,metadata_json) VALUES(?,?,?,?,?,?,?,?)").bind(geoId,item.level,item.name.trim(),countryCode,parent.geo_id,item.source.trim(),item.sourceRef.trim(),JSON.stringify(item.metadata||{})));
          statementKinds.push("unit");
          statements.push(env.DB.prepare("INSERT OR IGNORE INTO pp_hive_geo_agents(agent_id,geo_id,status,next_run) VALUES(?,?,'active',?)").bind("geo-agent:"+geoId,geoId,Math.floor(Date.now()/1000)));
          statementKinds.push("agent");
        }
        if (statements.length) {
          let results;
          try {
            results = await env.DB.batch(statements);
          } catch (error) {
            const detail = String(error?.message || error || "unknown D1 batch error").slice(0,240);
            console.error("GEO_IMPORT_BATCH_FAILED", JSON.stringify({ detail, statementCount: statements.length, inputUnits: body.units.length, insertedBeforeBatch: inserted, skippedParent, skippedInvalid }));
            return response(request,{error:"GEO_IMPORT_BATCH_FAILED"},500);
          }
          for (let i=0;i<results.length;i++) {
            if (results[i]?.meta?.changes) {
              if (statementKinds[i]==="unit") inserted++;
              else if (statementKinds[i]==="agent") agentsRegistered++;
            }
          }
        }
        return response(request,{success:true,unitsInserted:inserted,agentsRegistered,skipped,skippedParent,skippedInvalid,skippedExisting,maximumBatch:100,parentCacheEntries:parentCache.size,writeMode:"batched"});
        } catch (error) {
          const detail = String(error?.message || error || "unknown geography handler error").slice(0,240);
          console.error("GEO_IMPORT_HANDLER_FAILED", JSON.stringify({ detail }));
          return response(request,{error:"GEO_IMPORT_HANDLER_FAILED"},500);
        }
      }
      return response(request, { service: "PinkQueenPlus Ads API", status: "running" }, 404);
    } catch (error) {
      const rateLimitUnavailable = error && error.message === "RATE_LIMIT_UNAVAILABLE";
      const status = error && error.message === "JSON_REQUIRED" ? 415 : rateLimitUnavailable ? 503 : 500;
      console.error("API_REQUEST_FAILED", JSON.stringify({ path, error: String(error?.message || error || "unknown").slice(0,240) }));
      return response(request, { error: status === 415 ? "Content-Type must be application/json." : rateLimitUnavailable ? "Service temporarily unavailable. Please retry shortly." : "Request failed." }, status);
    }
  }
};

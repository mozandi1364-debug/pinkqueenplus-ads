const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RECORD_AGE_DAYS = 90;
const DEFAULT_MAX_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 5000;

function fail(reason) {
  return { status: "unverified_registry_evidence", eligibleForHumanReview: false, eligibleForInventoryApproval: false, reason };
}
function requiredString(value, field, max = 512) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("invalid_" + field);
  return value.trim();
}
function normalizeLegalName(value) {
  return requiredString(value, "legal_name", 256).normalize("NFKC").toLocaleLowerCase("en").replace(/\s+/g, " ");
}
function normalizeRegistrationId(value) {
  return requiredString(value, "registration_id", 128).normalize("NFKC").toUpperCase().replace(/[\s-]+/g, "");
}
function normalizeHostname(value) {
  const hostname = requiredString(value, "hostname", 253).toLowerCase().replace(/\.$/, "");
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) throw new Error("invalid_hostname");
  return hostname;
}
function validateTrustedSource(source) {
  if (!source || typeof source !== "object") throw new Error("trusted_registry_source_required");
  const originUrl = new URL(requiredString(source.origin, "registry_origin", 512));
  if (originUrl.protocol !== "https:" || originUrl.username || originUrl.password || originUrl.pathname !== "/" || originUrl.search || originUrl.hash) throw new Error("invalid_registry_origin");
  const pathPrefix = requiredString(source.pathPrefix, "registry_path_prefix", 256);
  if (!pathPrefix.startsWith("/") || !pathPrefix.endsWith("/") || pathPrefix.startsWith("//") || pathPrefix.includes("//") || pathPrefix.includes("..") || pathPrefix.includes("\\\\") || /%2e|%2f|%5c/i.test(pathPrefix)) throw new Error("invalid_registry_path_prefix");
  const id = requiredString(source.id, "registry_source_id", 128);
  const allowedContentTypes = Array.isArray(source.allowedContentTypes) ? source.allowedContentTypes.filter(value => typeof value === "string" && value.length <= 128) : [];
  const activeStatuses = Array.isArray(source.activeStatuses) ? source.activeStatuses.filter(value => typeof value === "string" && value.length <= 64) : [];
  const maxBytes = Number.isSafeInteger(source.maxBytes) && source.maxBytes > 0 ? Math.min(source.maxBytes, DEFAULT_MAX_BYTES) : DEFAULT_MAX_BYTES;
  if (!allowedContentTypes.includes("application/json") || activeStatuses.length === 0) throw new Error("registry_source_policy_incomplete");
  return { id, origin: originUrl.origin, pathPrefix, allowedContentTypes, activeStatuses, maxBytes };
}
function validateRecordUrl(value, source) {
  const url = new URL(requiredString(value, "registry_record_url", 2048));
  if (url.protocol !== "https:" || url.origin !== source.origin || url.username || url.password || url.hash || !url.pathname.startsWith(source.pathPrefix) || url.pathname.length <= source.pathPrefix.length) throw new Error("registry_record_url_not_allowlisted");
  return url;
}
function domainLinked(hostname, domains) {
  if (!Array.isArray(domains) || domains.length === 0 || domains.length > 50) return false;
  return domains.some(value => {
    try { const domain = normalizeHostname(value); return hostname === domain || hostname.endsWith("." + domain); }
    catch { return false; }
  });
}

/**
 * Server-side registry fetch boundary. source and parseRecord MUST be selected
 * by trusted server configuration, never directly from a client. parseRecord
 * is a source-specific adapter that extracts one official record.
 */
export async function verifyOfficialRegistryEvidence({
  candidate, source, recordUrl, fetchImpl = globalThis.fetch,
  parseRecord, now = Date.now(), timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  try {
    if (!candidate || typeof candidate !== "object" || typeof fetchImpl !== "function" || typeof parseRecord !== "function") return fail("verification_dependencies_missing");
    if (!Number.isSafeInteger(now) || now < 0 || !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10_000) return fail("invalid_verifier_clock_or_timeout");
    const policy = validateTrustedSource(source);
    const url = validateRecordUrl(recordUrl, policy);
    const candidateId = requiredString(candidate.candidateId, "candidate_id", 128);
    const hostname = normalizeHostname(candidate.hostname);
    const legalName = normalizeLegalName(candidate.legalName);
    const registrationId = normalizeRegistrationId(candidate.registrationId);
    const response = await fetchImpl(url.href, {
      method: "GET", redirect: "error", headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response || response.status !== 200) return fail("registry_http_status_not_200");
    const contentType = (response.headers?.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!policy.allowedContentTypes.includes(contentType)) return fail("registry_content_type_not_allowed");
    const declaredLength = Number(response.headers?.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > policy.maxBytes) return fail("registry_response_too_large");
    if (!response.body || typeof response.body.getReader !== "function") return fail("registry_response_unreadable");
    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > policy.maxBytes) {
          await reader.cancel("registry_response_too_large");
          return fail("registry_response_too_large");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    let body;
    try { body = new TextDecoder("utf-8", { fatal: true }).decode(combined); }
    catch { return fail("registry_response_invalid_utf8"); }
    let payload;
    try { payload = JSON.parse(body); } catch { return fail("registry_response_invalid_json"); }
    const record = await parseRecord(payload);
    if (!record || typeof record !== "object" || Array.isArray(record)) return fail("registry_record_not_found_or_malformed");
    const digestBuffer = await globalThis.crypto.subtle.digest("SHA-256", combined);
    const evidenceSha256 = Array.from(new Uint8Array(digestBuffer), byte => byte.toString(16).padStart(2, "0")).join("");
    if (normalizeRegistrationId(record.registrationId) !== registrationId) return fail("registry_registration_id_mismatch");
    if (normalizeLegalName(record.legalName) !== legalName) return fail("registry_legal_name_mismatch");
    if (!policy.activeStatuses.includes(requiredString(record.status, "registry_status", 64).toUpperCase())) return fail("registry_entity_not_active");
    const updatedAt = Date.parse(requiredString(record.recordUpdatedAt, "record_updated_at", 64));
    if (!Number.isFinite(updatedAt) || updatedAt > now || now - updatedAt > MAX_RECORD_AGE_DAYS * DAY_MS) return fail("registry_record_stale_or_future_dated");
    if (!domainLinked(hostname, record.websiteDomains)) return fail("publisher_domain_not_linked_in_official_record");
    return {
      status: "official_record_match_pending_human_review",
      eligibleForHumanReview: true,
      eligibleForInventoryApproval: false,
      candidateId,
      evidence: {
        sourceId: policy.id, recordUrl: url.href, observedAt: new Date(now).toISOString(), evidenceSha256,
        recordUpdatedAt: new Date(updatedAt).toISOString(), registrationId, legalName,
        entityStatus: record.status.toUpperCase(), hostname, evidenceType: "official_registry_record"
      },
      limitations: [
        "This confirms only the fields returned by the configured official registry adapter.",
        "Human review is still required to confirm contracting authority and advertising inventory.",
        "This result does not approve a publisher or any advertising inventory."
      ]
    };
  } catch (error) {
    const reason = typeof error?.message === "string" && /^[a-z0-9_]+$/.test(error.message) ? error.message : "registry_evidence_unverifiable";
    return fail(reason);
  }
}

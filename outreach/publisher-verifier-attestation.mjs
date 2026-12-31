const encoder = new TextEncoder();
const decoder = new TextDecoder();
const HEADER = Object.freeze({ alg: "HS256", typ: "PQPA", v: 1 });

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function unbase64url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid_base64url");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function encodeJson(value) {
  return base64url(encoder.encode(JSON.stringify(value)));
}
function decodeJson(value) {
  return JSON.parse(decoder.decode(unbase64url(value)));
}
function requiredString(value, name, max = 512) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error("invalid_" + name);
  }
  return value;
}
function normalizeHostname(value) {
  const hostname = requiredString(value, "hostname", 253).toLowerCase().replace(/\.$/, "");
  if (hostname.includes("://") || hostname.includes("/") || hostname.includes("@") ||
      hostname.includes(":") || !hostname.includes(".") ||
      !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) {
    throw new Error("invalid_hostname");
  }
  return hostname;
}
function assertPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_payload");
  return {
    candidateId: requiredString(payload.candidateId, "candidate_id", 128),
    hostname: normalizeHostname(payload.hostname),
    challengeId: requiredString(payload.challengeId, "challenge_id", 128),
    authorityRecordId: requiredString(payload.authorityRecordId, "authority_record_id", 256),
    evidenceDigest: requiredString(payload.evidenceDigest, "evidence_digest", 128)
  };
}

export async function importVerifierHmacKey(secret, cryptoProvider = globalThis.crypto) {
  const bytes = typeof secret === "string" ? encoder.encode(secret) : secret;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 32) {
    throw new Error("verifier_secret_must_be_at_least_32_bytes");
  }
  return cryptoProvider.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/**
 * Server-only primitive. The caller must provide data produced by independent
 * server-side verification; this function does not perform DNS/HTTP/registry checks.
 */
export async function issueVerifierAttestation(payload, {
  key, issuer, audience, now = Date.now(), ttlSeconds = 300,
  cryptoProvider = globalThis.crypto, jti
} = {}) {
  if (!key) throw new Error("signing_key_required");
  const verified = assertPayload(payload);
  const iss = requiredString(issuer, "issuer", 256);
  const aud = requiredString(audience, "audience", 256);
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isInteger(ttlSeconds) || ttlSeconds < 30 || ttlSeconds > 900) {
    throw new Error("invalid_attestation_time");
  }
  const tokenId = requiredString(jti, "jti", 128);
  const claims = {
    iss, aud, sub: verified.candidateId, hostname: verified.hostname,
    challenge_id: verified.challengeId, authority_record_id: verified.authorityRecordId,
    evidence_digest: verified.evidenceDigest,
    iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + ttlSeconds,
    jti: tokenId
  };
  const signingInput = encodeJson(HEADER) + "." + encodeJson(claims);
  const signature = await cryptoProvider.subtle.sign("HMAC", key, encoder.encode(signingInput));
  return signingInput + "." + base64url(new Uint8Array(signature));
}

/**
 * consumeJti must atomically mark a token ID as used and return true only once.
 * Without that replay store the token is rejected (fail-closed).
 */
export async function verifyVerifierAttestation(token, {
  key, issuer, audience, candidateId, hostname, now = Date.now(),
  consumeJti, cryptoProvider = globalThis.crypto
} = {}) {
  try {
    if (!key || typeof consumeJti !== "function") return { valid: false, reason: "verification_dependencies_missing" };
    if (typeof token !== "string" || token.length > 8192) return { valid: false, reason: "invalid_token" };
    const parts = token.split(".");
    if (parts.length !== 3) return { valid: false, reason: "invalid_token" };
    const header = decodeJson(parts[0]);
    const claims = decodeJson(parts[1]);
    if (JSON.stringify(header) !== JSON.stringify(HEADER)) return { valid: false, reason: "unsupported_token_header" };
    const validSignature = await cryptoProvider.subtle.verify(
      "HMAC", key, unbase64url(parts[2]), encoder.encode(parts[0] + "." + parts[1])
    );
    if (!validSignature) return { valid: false, reason: "invalid_signature" };
    if (claims.iss !== issuer || claims.aud !== audience) return { valid: false, reason: "issuer_or_audience_mismatch" };
    if (claims.sub !== candidateId || claims.hostname !== normalizeHostname(hostname)) {
      return { valid: false, reason: "candidate_binding_mismatch" };
    }
    if (!Number.isSafeInteger(now) || now < 0) return { valid: false, reason: "invalid_verifier_clock" };
    const nowSeconds = Math.floor(now / 1000);
    if (!Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
        claims.iat > nowSeconds || claims.exp <= nowSeconds || claims.exp - claims.iat > 900) {
      return { valid: false, reason: "token_expired_or_invalid_time" };
    }
    for (const field of ["challenge_id", "authority_record_id", "evidence_digest", "jti"]) {
      requiredString(claims[field], field, 256);
    }
    const consumed = await consumeJti(claims.jti, claims.exp);
    if (consumed !== true) return { valid: false, reason: "replay_or_jti_store_unavailable" };
    return { valid: true, claims };
  } catch {
    return { valid: false, reason: "malformed_or_unverifiable_attestation" };
  }
}

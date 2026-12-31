function required(value, field, max = 256) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("invalid_" + field);
  return value;
}
function hostname(value) {
  const host = required(value, "hostname", 253).toLowerCase().replace(/\.$/, "");
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) throw new Error("invalid_hostname");
  return host;
}
function randomHex(cryptoProvider, bytes = 32) {
  const data = new Uint8Array(bytes);
  cryptoProvider.getRandomValues(data);
  return [...data].map(value => value.toString(16).padStart(2, "0")).join("");
}
async function digestHex(value, cryptoProvider) {
  const digest = await cryptoProvider.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Store contract persists nonceDigest, never the plaintext challenge nonce.
 * consume(id, digest, now) must atomically delete only a matching unexpired row.
 * proofResolver is server-only; this module performs no DNS/HTTP requests.
 */
export async function createDomainControlChallenge({
  candidateId, hostname: rawHostname, store, now = Date.now(),
  cryptoProvider = globalThis.crypto, ttlSeconds = 900
} = {}) {
  const candidate = required(candidateId, "candidate_id");
  const host = hostname(rawHostname);
  if (!store || typeof store.put !== "function") throw new Error("challenge_store_required");
  if (!cryptoProvider?.subtle || !Number.isSafeInteger(now) || now < 0 ||
      !Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 900) throw new Error("invalid_challenge_lifetime");
  const challengeId = randomHex(cryptoProvider, 16);
  const nonce = randomHex(cryptoProvider, 32);
  const nonceDigest = await digestHex(nonce, cryptoProvider);
  const expiresAt = now + ttlSeconds * 1000;
  await store.put(Object.freeze({ challengeId, candidateId: candidate, hostname: host, nonceDigest, expiresAt }));
  const value = "pinkqueenplus-verification=" + nonce;
  return Object.freeze({
    challengeId, candidateId: candidate, hostname: host,
    dnsTxt: Object.freeze({ name: "_pinkqueenplus-verification." + host, value }),
    httpsPath: "/.well-known/pinkqueenplus-verification",
    httpsBody: value, expiresAt
  });
}

/** A successful result proves hostname control only, not legal identity or inventory. */
export async function verifyDomainControlChallenge({
  challengeId, candidateId, hostname: rawHostname, store, proofResolver,
  now = Date.now(), cryptoProvider = globalThis.crypto
} = {}) {
  try {
    if (!store || typeof store.get !== "function" || typeof store.consume !== "function" ||
        typeof proofResolver !== "function" || !cryptoProvider?.subtle) {
      return { verified: false, reason: "verification_dependencies_missing" };
    }
    if (!Number.isSafeInteger(now) || now < 0) return { verified: false, reason: "invalid_verifier_clock" };
    const id = required(challengeId, "challenge_id");
    const candidate = required(candidateId, "candidate_id");
    const host = hostname(rawHostname);
    const record = await store.get(id);
    if (!record) return { verified: false, reason: "challenge_not_found_or_consumed" };
    if (record.candidateId !== candidate || record.hostname !== host) return { verified: false, reason: "challenge_binding_mismatch" };
    if (!Number.isSafeInteger(record.expiresAt) || record.expiresAt <= now) return { verified: false, reason: "challenge_expired" };
    const proof = await proofResolver(Object.freeze({
      challengeId: id, candidateId: candidate, hostname: host,
      dnsTxtName: "_pinkqueenplus-verification." + host,
      httpsPath: "/.well-known/pinkqueenplus-verification"
    }));
    if (!proof || proof.hostname !== host || !["dns_txt", "https_well_known"].includes(proof.method) ||
        typeof proof.value !== "string" || !proof.value.startsWith("pinkqueenplus-verification=")) {
      return { verified: false, reason: "domain_control_proof_mismatch" };
    }
    const nonce = proof.value.slice("pinkqueenplus-verification=".length);
    if (!/^[a-f0-9]{64}$/.test(nonce) || await digestHex(nonce, cryptoProvider) !== record.nonceDigest) {
      return { verified: false, reason: "domain_control_proof_mismatch" };
    }
    const consumed = await store.consume(id, record.nonceDigest, now);
    if (consumed !== true) return { verified: false, reason: "challenge_replayed_or_raced" };
    return { verified: true, candidateId: candidate, hostname: host, method: proof.method, challengeId: id, verifiedAt: now };
  } catch {
    return { verified: false, reason: "malformed_or_unverifiable_challenge" };
  }
}

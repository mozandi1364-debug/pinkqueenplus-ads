const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DOCUMENT_BYTES = 1024 * 1024;
const MAX_OFFICER_RECORD_AGE_DAYS = 90;
const MAX_AUTHORIZATION_AGE_DAYS = 365;
const REQUIRED_SCOPE = ["advertising_partnership", "publisher_profile_submission"];

function fail(reason) {
  return {
    status: "unverified_representative_evidence",
    eligibleForHumanReview: false,
    eligibleForInventoryApproval: false,
    reason
  };
}
function normalizeName(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 256) throw new Error("invalid_legal_name");
  return value.normalize("NFKC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
}
function normalizeRegistrationId(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 128) throw new Error("invalid_registration_id");
  return value.normalize("NFKC").toUpperCase().replace(/[\s-]+/g, "");
}
function normalizeHostname(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 253) throw new Error("invalid_hostname");
  const host = value.toLowerCase().replace(/\.$/, "");
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) throw new Error("invalid_hostname");
  return host;
}
function isHash(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
function activeOfficer(officer, now) {
  return officer && isHash(officer.subjectHash) &&
    ["director", "company_secretary"].includes(officer.role) &&
    Number.isSafeInteger(officer.appointedAt) && officer.appointedAt <= now &&
    (officer.resignedAt === null || officer.resignedAt === undefined ||
      (Number.isSafeInteger(officer.resignedAt) && officer.resignedAt > now));
}

/**
 * Server-only representative-evidence review gate.
 *
 * verifyOfficialOfficerRecord and verifySignedAuthorization MUST be trusted
 * server-side adapters. The first obtains/parses an official officer record.
 * The second cryptographically validates the submitted signed document and
 * extracts claims only from the verified signed payload. Neither adapter's
 * result may be accepted from a browser request or caller-supplied JSON.
 *
 * This function does not decide whether local company law, articles, or a
 * board resolution give the signer sufficient authority. A positive result
 * is therefore only a human-review candidate, never an approved publisher.
 */
export async function verifyPublisherRepresentativeEvidence({
  candidateId, documentBytes, candidateStore,
  verifyOfficialOfficerRecord, verifySignedAuthorization, authorizationReplayStore,
  now = Date.now()
} = {}) {
  try {
    if (typeof candidateId !== "string" || !/^[a-z0-9_-]{8,100}$/i.test(candidateId)) {
      return fail("invalid_candidate_reference");
    }
    if (!candidateStore || typeof candidateStore.getById !== "function" ||
        typeof verifyOfficialOfficerRecord !== "function" ||
        typeof verifySignedAuthorization !== "function") {
      return fail("trusted_authority_verifiers_missing");
    }
    if (!authorizationReplayStore || typeof authorizationReplayStore.claimOnce !== "function") {
      return fail("authorization_replay_store_missing");
    }
    if (!Number.isSafeInteger(now) || now < 0) return fail("invalid_verifier_clock");
    if (!(documentBytes instanceof Uint8Array) || documentBytes.byteLength < 1 ||
        documentBytes.byteLength > MAX_DOCUMENT_BYTES) return fail("authorization_document_size_invalid");

    let candidate;
    try { candidate = await candidateStore.getById(candidateId); }
    catch { return fail("candidate_store_unavailable"); }
    if (!candidate || candidate.candidateId !== candidateId) return fail("candidate_not_found");

    // Copy candidate identity primitives immediately; the store may return
    // a mutable object that must not change across later asynchronous calls.
    const candidateLegalName = candidate.legalName;
    const candidateRegistrationId = candidate.registrationId;
    const candidateHostname = candidate.hostname;
    let legalName, registrationId, hostname;
    try {
      legalName = normalizeName(candidateLegalName);
      registrationId = normalizeRegistrationId(candidateRegistrationId);
      hostname = normalizeHostname(candidateHostname);
    } catch {
      return fail("candidate_identity_incomplete");
    }

    // Snapshot caller-owned bytes before crossing the asynchronous verifier boundary.
    // Give the adapter its own copy so neither caller nor adapter can mutate the
    // exact bytes whose digest is checked below.
    const documentSnapshot = new Uint8Array(documentBytes);
    let official, signed;
    try {
      signed = await verifySignedAuthorization(new Uint8Array(documentSnapshot), Object.freeze({
        candidateId, legalName: candidateLegalName,
        registrationId: candidateRegistrationId, hostname: candidateHostname, now
      }));
    } catch {
      return fail("authorization_signature_unverifiable");
    }
    if (!signed || signed.signatureValid !== true) return fail("authorization_signature_invalid");
    if (!isHash(signed.documentDigest)) return fail("authorization_document_digest_invalid");
    const submittedDigest = await globalThis.crypto.subtle.digest("SHA-256", documentSnapshot);
    const submittedDigestHex = Array.from(new Uint8Array(submittedDigest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (signed.documentDigest !== submittedDigestHex) return fail("authorization_document_digest_mismatch");
    if (!["board_resolution", "power_of_attorney"].includes(signed.documentType)) {
      return fail("authorization_document_type_invalid");
    }
    if (normalizeRegistrationId(signed.candidateRegistrationId) !== registrationId ||
        normalizeName(signed.candidateLegalName) !== legalName ||
        normalizeHostname(signed.candidateHostname) !== hostname) {
      return fail("authorization_candidate_binding_mismatch");
    }
    if (!Array.isArray(signed.scope) ||
        !REQUIRED_SCOPE.every(scope => signed.scope.includes(scope))) {
      return fail("authorization_scope_insufficient");
    }
    if (!Number.isSafeInteger(signed.issuedAt) ||
        !Number.isSafeInteger(signed.expiresAt) ||
        signed.issuedAt > now || signed.expiresAt <= now ||
        now - signed.issuedAt > MAX_AUTHORIZATION_AGE_DAYS * DAY_MS ||
        signed.expiresAt <= signed.issuedAt) {
      return fail("authorization_document_expired_or_stale");
    }
    if (!Array.isArray(signed.signers) || signed.signers.length < 1 || signed.signers.length > 5 ||
        signed.signers.some(signer => !signer || !isHash(signer.subjectHash) ||
          !isHash(signer.certificateFingerprint) ||
          typeof signer.subjectName !== "string" || !signer.subjectName.trim() || signer.subjectName.length > 256)) {
      return fail("authorization_signers_invalid");
    }

    // Snapshot every verified claim before the next asynchronous boundary.
    // Adapter-owned arrays/objects must not be able to change the identity
    // subsequently compared with the official officer record.
    const authorizationDigest = signed.documentDigest;
    const authorizationDocumentType = signed.documentType;
    const authorizationIssuedAt = signed.issuedAt;
    const authorizationExpiresAt = signed.expiresAt;
    const verifiedScope = Object.freeze([...signed.scope]);
    const verifiedSigners = Object.freeze(signed.signers.map(signer => Object.freeze({
      subjectHash: signer.subjectHash,
      subjectName: signer.subjectName,
      certificateFingerprint: signer.certificateFingerprint
    })));

    // The cryptographic adapter has verified each certificate/signature.
    // Pass only snapshotted verified identities to the official-register adapter.
    try {
      official = await verifyOfficialOfficerRecord(Object.freeze({
        candidateId, legalName: candidateLegalName,
        registrationId: candidateRegistrationId, now,
        signerIdentities: verifiedSigners.map(signer => Object.freeze({ ...signer }))
      }));
    } catch {
      return fail("official_officer_record_unavailable");
    }
    if (!official || official.verified !== true ||
        typeof official.sourceId !== "string" || !official.sourceId.trim() ||
        normalizeRegistrationId(official.registrationId) !== registrationId ||
        normalizeName(official.legalName) !== legalName) {
      return fail("official_officer_record_mismatch");
    }
    if (!Number.isSafeInteger(official.retrievedAt) ||
        official.retrievedAt > now ||
        now - official.retrievedAt > MAX_OFFICER_RECORD_AGE_DAYS * DAY_MS) {
      return fail("official_officer_record_stale");
    }
    if (!Array.isArray(official.officers) || official.officers.length > 500) {
      return fail("official_officer_list_invalid");
    }
    const officers = official.officers.filter(officer => activeOfficer(officer, now));
    const signerHashes = new Set();
    for (const signer of verifiedSigners) {
      if (!signer || !isHash(signer.subjectHash) ||
          !isHash(signer.certificateFingerprint) || signerHashes.has(signer.subjectHash)) {
        return fail("authorization_signer_identity_invalid");
      }
      signerHashes.add(signer.subjectHash);
      if (!officers.some(officer => officer.subjectHash === signer.subjectHash)) {
        return fail("signer_not_in_active_officer_record");
      }
    }

    // Atomically consume this authorization only after all evidence checks pass.
    // Production adapters must implement claimOnce as a durable, cross-instance
    // atomic insert-if-absent with expiry; a process-local Set is not sufficient.
    try {
      const claimed = await authorizationReplayStore.claimOnce(Object.freeze({
        key: `${candidateId}:${authorizationDigest}`,
        candidateId,
        documentDigest: authorizationDigest,
        expiresAt: authorizationExpiresAt,
        now
      }));
      if (claimed !== true) return fail("authorization_replay_detected");
    } catch {
      return fail("authorization_replay_store_unavailable");
    }

    return {
      status: "representative_evidence_pending_human_review",
      eligibleForHumanReview: true,
      eligibleForInventoryApproval: false,
      candidateId,
      evidence: {
        officialOfficerSourceId: official.sourceId,
        officialOfficerRecordRetrievedAt: new Date(official.retrievedAt).toISOString(),
        authorizationDocumentDigest: authorizationDigest,
        authorizationDocumentType,
        signerCount: verifiedSigners.length,
        issuedAt: new Date(authorizationIssuedAt).toISOString(),
        expiresAt: new Date(authorizationExpiresAt).toISOString(),
        scope: [...REQUIRED_SCOPE]
      },
      approval: "human_legal_review_required",
      limitations: [
        "This matches verified document signers to active officers in an official record.",
        "It does not establish that the signers have sufficient legal authority under local law or the company's governing documents.",
        "It does not establish advertising consent, audience metrics, or free inventory.",
        "Publisher and inventory approval remain false until a human reviewer independently assesses the underlying evidence."
      ]
    };
  } catch {
    return fail("malformed_or_unverifiable_representative_evidence");
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { verifyPublisherRepresentativeEvidence } from "../outreach/publisher-representative-evidence.mjs";

const now = Date.parse("2027-01-01T12:00:00.000Z");
const candidate = Object.freeze({
  candidateId: "candidate_12345678",
  hostname: "publisher.example",
  legalName: "Publisher Example Ltd",
  registrationId: "REG-123"
});
const documentBytes = new TextEncoder().encode("signed authorization document fixture");
const digest = "5a24e3d24b31baf548cd52bada17bf6e65f7109ddd6df142c576a13dc55b5af4";
const signerHash = "b".repeat(64);

function base(overrides = {}) {
  return {
    candidateId: candidate.candidateId,
    documentBytes,
    candidateStore: { getById: async id => id === candidate.candidateId ? candidate : null },
    authorizationReplayStore: (() => {
      const claimed = new Set();
      return { claimOnce: async ({ key }) => {
        if (claimed.has(key)) return false;
        claimed.add(key);
        return true;
      } };
    })(),
    verifyOfficialOfficerRecord: async () => ({
      verified: true,
      sourceId: "official-register",
      registrationId: "REG123",
      legalName: candidate.legalName,
      retrievedAt: now,
      officers: [{ subjectHash: signerHash, role: "director", appointedAt: now - 86400000, resignedAt: null }]
    }),
    verifySignedAuthorization: async () => ({
      signatureValid: true,
      documentDigest: digest,
      documentType: "board_resolution",
      candidateRegistrationId: "REG-123",
      candidateLegalName: candidate.legalName,
      candidateHostname: candidate.hostname,
      scope: ["advertising_partnership", "publisher_profile_submission"],
      issuedAt: now - 60000,
      expiresAt: now + 86400000,
      signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
    }),
    now,
    ...overrides
  };
}

test("matching active official officer and verified scoped authorization enters human review only", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base());
  assert.equal(result.status, "representative_evidence_pending_human_review");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.evidence.signerCount, 1);
});

test("browser-supplied verification flags cannot replace trusted verification adapters", async () => {
  const result = await verifyPublisherRepresentativeEvidence({
    candidateId: candidate.candidateId,
    documentBytes,
    verified: true,
    signatureValid: true,
    officers: [{ subjectHash: signerHash, role: "director" }]
  });
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "trusted_authority_verifiers_missing");
});

test("rejects a signer who is not listed as an active officer in the official record", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifyOfficialOfficerRecord: async () => ({
      verified: true, sourceId: "official-register", registrationId: "REG123",
      legalName: candidate.legalName, retrievedAt: now,
      officers: [{ subjectHash: "d".repeat(64), role: "director", appointedAt: now - 1000, resignedAt: null }]
    })
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "signer_not_in_active_officer_record");
});

test("rejects unsigned or invalid authorization documents", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifySignedAuthorization: async () => ({ signatureValid: false })
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "authorization_signature_invalid");
});

test("rejects a signed document for another hostname or legal entity", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifySignedAuthorization: async () => ({
      signatureValid: true, documentDigest: digest, documentType: "board_resolution",
      candidateRegistrationId: "REG-123", candidateLegalName: candidate.legalName,
      candidateHostname: "other.example",
      scope: ["advertising_partnership", "publisher_profile_submission"],
      issuedAt: now - 60000, expiresAt: now + 86400000,
      signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
    })
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "authorization_candidate_binding_mismatch");
});

test("rejects expired, future-dated, or stale official officer evidence", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifyOfficialOfficerRecord: async () => ({
      verified: true, sourceId: "official-register", registrationId: "REG123",
      legalName: candidate.legalName, retrievedAt: now - 91 * 86400000,
      officers: [{ subjectHash: signerHash, role: "director", appointedAt: now - 86400000, resignedAt: null }]
    })
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "official_officer_record_stale");
});

test("rejects a document without the required partnership and profile scope", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifySignedAuthorization: async () => ({
      signatureValid: true, documentDigest: digest, documentType: "board_resolution",
      candidateRegistrationId: "REG-123", candidateLegalName: candidate.legalName,
      candidateHostname: candidate.hostname, scope: ["general_correspondence"],
      issuedAt: now - 60000, expiresAt: now + 86400000,
      signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
    })
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "authorization_scope_insufficient");
});


test("official officer adapter receives only cryptographically verified signer identity claims", async () => {
  let received;
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifyOfficialOfficerRecord: async input => {
      received = input.signerIdentities;
      return {
        verified: true, sourceId: "official-register", registrationId: "REG123",
        legalName: candidate.legalName, retrievedAt: now,
        officers: [{ subjectHash: signerHash, role: "director", appointedAt: now - 86400000, resignedAt: null }]
      };
    }
  }));
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(received.length, 1);
  assert.equal(received[0].subjectName, "Director Example");
  assert.equal(received[0].subjectHash, signerHash);
});

test("does not claim to establish legal authority or approve inventory", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base());
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.status, "representative_evidence_pending_human_review");
  assert.ok(result.limitations.some(value => value.includes("does not establish that the signers have sufficient legal authority")));
});


test("rejects a verifier digest that is not the SHA-256 of the submitted document bytes", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifySignedAuthorization: async () => ({
      signatureValid: true,
      documentDigest: "a".repeat(64),
      documentType: "board_resolution",
      candidateRegistrationId: "REG-123",
      candidateLegalName: candidate.legalName,
      candidateHostname: candidate.hostname,
      scope: ["advertising_partnership", "publisher_profile_submission"],
      issuedAt: now - 60000,
      expiresAt: now + 86400000,
      signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
    })
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "authorization_document_digest_mismatch");
});

test("snapshots submitted bytes before asynchronous signature verification", async () => {
  const submitted = new TextEncoder().encode("signed authorization document fixture");
  const result = await verifyPublisherRepresentativeEvidence(base({
    documentBytes: submitted,
    verifySignedAuthorization: async bytes => {
      const verifiedDigest = Array.from(
        new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes)),
        byte => byte.toString(16).padStart(2, "0")
      ).join("");
      submitted[0] ^= 0xff;
      return {
        signatureValid: true,
        documentDigest: verifiedDigest,
        documentType: "board_resolution",
        candidateRegistrationId: "REG-123",
        candidateLegalName: candidate.legalName,
        candidateHostname: candidate.hostname,
        scope: ["advertising_partnership", "publisher_profile_submission"],
        issuedAt: now - 60000,
        expiresAt: now + 86400000,
        signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
      };
    }
  }));
  assert.equal(result.status, "representative_evidence_pending_human_review");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
});

test("snapshots verified signer claims before awaiting the official registry adapter", async () => {
  const signed = {
    signatureValid: true,
    documentDigest: digest,
    documentType: "board_resolution",
    candidateRegistrationId: "REG-123",
    candidateLegalName: candidate.legalName,
    candidateHostname: candidate.hostname,
    scope: ["advertising_partnership", "publisher_profile_submission"],
    issuedAt: now - 60000,
    expiresAt: now + 86400000,
    signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
  };
  const result = await verifyPublisherRepresentativeEvidence(base({
    verifySignedAuthorization: async () => signed,
    verifyOfficialOfficerRecord: async () => {
      signed.signers[0].subjectHash = "d".repeat(64);
      signed.signers[0].subjectName = "Mutated Identity";
      signed.scope.splice(0, signed.scope.length, "unrelated_scope");
      return {
        verified: true, sourceId: "official-register", registrationId: "REG123",
        legalName: candidate.legalName, retrievedAt: now,
        officers: [{ subjectHash: signerHash, role: "director", appointedAt: now - 86400000, resignedAt: null }]
      };
    }
  }));
  assert.equal(result.status, "representative_evidence_pending_human_review");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.evidence.signerCount, 1);
});

test("snapshots candidate identity before asynchronous verification adapters run", async () => {
  const mutableCandidate = { ...candidate };
  let registryInput;
  const result = await verifyPublisherRepresentativeEvidence(base({
    candidateStore: { getById: async () => mutableCandidate },
    verifySignedAuthorization: async () => {
      mutableCandidate.legalName = "Attacker Controlled Ltd";
      mutableCandidate.registrationId = "REG-ATTACKER";
      mutableCandidate.hostname = "attacker.example";
      return {
        signatureValid: true, documentDigest: digest, documentType: "board_resolution",
        candidateRegistrationId: "REG-123", candidateLegalName: candidate.legalName,
        candidateHostname: candidate.hostname,
        scope: ["advertising_partnership", "publisher_profile_submission"],
        issuedAt: now - 60000, expiresAt: now + 86400000,
        signers: [{ subjectHash: signerHash, certificateFingerprint: "c".repeat(64), subjectName: "Director Example" }]
      };
    },
    verifyOfficialOfficerRecord: async input => {
      registryInput = input;
      return {
        verified: true, sourceId: "official-register", registrationId: "REG123",
        legalName: candidate.legalName, retrievedAt: now,
        officers: [{ subjectHash: signerHash, role: "director", appointedAt: now - 86400000, resignedAt: null }]
      };
    }
  }));
  assert.equal(result.status, "representative_evidence_pending_human_review");
  assert.equal(registryInput.legalName, candidate.legalName);
  assert.equal(registryInput.registrationId, candidate.registrationId);
});

test("requires an atomic replay store and rejects an authorization already consumed", async () => {
  const consumed = new Set();
  const authorizationReplayStore = {
    claimOnce: async ({ key }) => {
      if (consumed.has(key)) return false;
      consumed.add(key);
      return true;
    }
  };
  const input = base({ authorizationReplayStore });
  const first = await verifyPublisherRepresentativeEvidence(input);
  const second = await verifyPublisherRepresentativeEvidence(input);
  assert.equal(first.eligibleForHumanReview, true);
  assert.equal(second.eligibleForHumanReview, false);
  assert.equal(second.reason, "authorization_replay_detected");
});

test("fails closed when the durable atomic replay store is unavailable", async () => {
  const result = await verifyPublisherRepresentativeEvidence(base({
    authorizationReplayStore: { claimOnce: async () => { throw new Error("store unavailable"); } }
  }));
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.reason, "authorization_replay_store_unavailable");
});

test("does not treat an absent replay store as replay protection", async () => {
  const input = base();
  delete input.authorizationReplayStore;
  const result = await verifyPublisherRepresentativeEvidence(input);
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "authorization_replay_store_missing");
});

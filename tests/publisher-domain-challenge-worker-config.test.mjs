import test from "node:test";
import assert from "node:assert/strict";
import { getPublisherDomainChallengeDb } from "../outreach/publisher-domain-challenge-route.mjs";

const db = { prepare() {} };

test("uses the existing DB binding only when explicit staging test mode is enabled", () => {
  assert.equal(getPublisherDomainChallengeDb({ STAGING_TEST_MODE: "true", DB: db }), db);
  assert.equal(getPublisherDomainChallengeDb({ STAGING_TEST_MODE: "false", DB: db }), null);
  assert.equal(getPublisherDomainChallengeDb({ DB: db }), null);
});

test("requires both explicit challenge test flag and dedicated binding outside staging", () => {
  assert.equal(getPublisherDomainChallengeDb({
    PUBLISHER_DOMAIN_CHALLENGE_TEST_MODE: "enabled",
    PUBLISHER_DOMAIN_CHALLENGE_DB: db
  }), db);
  assert.equal(getPublisherDomainChallengeDb({
    PUBLISHER_DOMAIN_CHALLENGE_TEST_MODE: "enabled"
  }), null);
  assert.equal(getPublisherDomainChallengeDb({
    PUBLISHER_DOMAIN_CHALLENGE_DB: db
  }), null);
});

test("rejects malformed bindings and keeps production disabled by default", () => {
  assert.equal(getPublisherDomainChallengeDb({ STAGING_TEST_MODE: "true", DB: {} }), null);
  assert.equal(getPublisherDomainChallengeDb({}), null);
});

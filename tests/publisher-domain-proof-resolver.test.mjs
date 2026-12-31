import test from "node:test";
import assert from "node:assert/strict";
import { resolveDomainTxtProof } from "../outreach/publisher-domain-proof-resolver.mjs";

const host = "publisher.example";
const name = "_pinkqueenplus-verification.publisher.example";
const token = "pinkqueenplus-verification=" + "a".repeat(64);
function response(payload, ok = true) {
  return { ok, async json() { return payload; } };
}

test("queries only the fixed DoH endpoint for the exact TXT name", async () => {
  let requested, options;
  const result = await resolveDomainTxtProof({
    hostname: host, dnsTxtName: name,
    fetchImpl: async (url, init) => {
      requested = new URL(url);
      options = init;
      return response({ Status: 0, Answer: [{ name: name + ".", type: 16, data: '"' + token + '"' }] });
    }
  });
  assert.deepEqual(result, { hostname: host, method: "dns_txt", value: token });
  assert.equal(requested.origin, "https://cloudflare-dns.com");
  assert.equal(requested.pathname, "/dns-query");
  assert.equal(requested.searchParams.get("name"), name);
  assert.equal(requested.searchParams.get("type"), "TXT");
  assert.equal(options.redirect, "error");
  assert.equal(options.cache, "no-store");
});

test("joins DNS TXT character strings before validating the challenge", async () => {
  const result = await resolveDomainTxtProof({
    hostname: host, dnsTxtName: name,
    fetchImpl: async () => response({ Status: 0, Answer: [{
      name, type: 16, data: '"pinkqueenplus-verification=" "' + "b".repeat(64) + '"'
    }] })
  });
  assert.equal(result?.value, "pinkqueenplus-verification=" + "b".repeat(64));
});

test("rejects mismatched names, invalid hosts, wrong DNS records and malformed tokens", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return response({ Status: 0, Answer: [] }); };
  assert.equal(await resolveDomainTxtProof({ hostname: host, dnsTxtName: "_other." + host, fetchImpl }), null);
  assert.equal(await resolveDomainTxtProof({ hostname: "localhost", dnsTxtName: "_pinkqueenplus-verification.localhost", fetchImpl }), null);
  assert.equal(calls, 0);
  assert.equal(await resolveDomainTxtProof({
    hostname: host, dnsTxtName: name,
    fetchImpl: async () => response({ Status: 0, Answer: [{ name, type: 1, data: token }] })
  }), null);
  assert.equal(await resolveDomainTxtProof({
    hostname: host, dnsTxtName: name,
    fetchImpl: async () => response({ Status: 0, Answer: [{ name, type: 16, data: '"forged"' }] })
  }), null);
});

test("fails closed on DNS errors, HTTP errors, malformed JSON and fetch failures", async () => {
  assert.equal(await resolveDomainTxtProof({ hostname: host, dnsTxtName: name, fetchImpl: async () => response({ Status: 3, Answer: [] }) }), null);
  assert.equal(await resolveDomainTxtProof({ hostname: host, dnsTxtName: name, fetchImpl: async () => response({}, false) }), null);
  assert.equal(await resolveDomainTxtProof({ hostname: host, dnsTxtName: name, fetchImpl: async () => ({ ok: true, json: async () => { throw new Error("bad json"); } }) }), null);
  assert.equal(await resolveDomainTxtProof({ hostname: host, dnsTxtName: name, fetchImpl: async () => { throw new Error("network"); } }), null);
});

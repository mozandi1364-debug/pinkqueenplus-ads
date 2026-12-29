import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("public security statements agree with the capability registry", async () => {
  const [registryText, about, privacy] = await Promise.all([
    read("../status/capabilities.json"),
    read("../about/index.html"),
    read("../privacy/index.html")
  ]);
  const registry = JSON.parse(registryText);
  const mfa = registry.capabilities.find(item => item.name === "Multi-factor authentication (MFA)");
  assert.ok(mfa, "MFA capability must exist in the public registry");
  assert.match(mfa.state, /Available/i, "registry must describe the implemented optional MFA capability");
  assert.match(about, /Optional multi-factor authentication using a time-based one-time password/i);
  assert.match(privacy, /Optional multi-factor authentication using a time-based one-time password/i);
  assert.doesNotMatch(about, /Multi-factor authentication is not currently available/i);
  assert.doesNotMatch(privacy, /Multi-factor authentication is not currently available/i);
});

test("privacy and cookie policies describe the current Pages host and HttpOnly session", async () => {
  const [privacy, cookies] = await Promise.all([
    read("../privacy/index.html"),
    read("../cookies/index.html")
  ]);
  for (const [name, html] of [["privacy", privacy], ["cookies", cookies]]) {
    assert.match(html, /pinkqueenplus-ads-preview\.pages\.dev/);
    assert.match(html, /Secure, HttpOnly and SameSite=Lax/);
    assert.doesNotMatch(html, /mozandi1364-debug\.github\.io/);
    assert.doesNotMatch(html, /GitHub Pages/);
  }
  assert.match(privacy, /Cloudflare Workers/);
  assert.match(privacy, /Cloudflare D1/);
  assert.match(cookies, /Cloudflare Pages Functions/);
});

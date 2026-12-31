const base = process.env.STAGING_API_URL || "https://pinkqueenplus-ads-staging.mo-zandi1364.workers.dev";
const health = await fetch(new URL("/health", base), { redirect: "error" });
if (!health.ok) throw new Error(`staging health failed: HTTP ${health.status}`);
const healthBody = await health.json();
if (healthBody.status !== "ok" || healthBody.database !== "connected") {
  throw new Error("staging health response did not confirm database connectivity");
}
const target = new URL(
  "/api/admin/publisher-candidates/invalid-candidate/domain-challenge/0123456789abcdef0123456789abcdef/verify",
  base
);
const response = await fetch(target, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
  redirect: "error"
});
if (![401, 403, 404].includes(response.status)) {
  const body = (await response.text()).slice(0, 500);
  throw new Error(`unauthenticated domain challenge route should fail closed; got HTTP ${response.status}: ${body}`);
}
console.log("Staging health is connected; unauthenticated domain challenge request is denied:", response.status);

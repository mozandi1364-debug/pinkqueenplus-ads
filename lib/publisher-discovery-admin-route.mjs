import { getPublisherDiscoveryAdminReport } from "./publisher-discovery-admin-report.mjs";

export async function publisherDiscoveryAdminReportResponse(request, db) {
  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  const limit = rawLimit === null ? 100 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    return new Response(JSON.stringify({ error: "INVALID_REPORT_LIMIT", maximum: 200 }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private" }
    });
  }
  try {
    const report = await getPublisherDiscoveryAdminReport({
      db, principal: { authenticated: true, role: "admin" }, limit
    });
    return new Response(JSON.stringify(report), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private" }
    });
  } catch {
    return new Response(JSON.stringify({ error: "PUBLISHER_DISCOVERY_STORAGE_NOT_READY" }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store, private" }
    });
  }
}

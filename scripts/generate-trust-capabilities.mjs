import { readFile, writeFile } from "node:fs/promises";

const startMarker = "<!-- TRUST_CAPABILITY_REGISTRY_START -->";
const endMarker = "<!-- TRUST_CAPABILITY_REGISTRY_END -->";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function validateCapabilityRegistry(registry) {
  if (!registry || typeof registry !== "object") throw new Error("Capability registry must be an object.");
  if (typeof registry.revision !== "string" || !registry.revision.trim()) {
    throw new Error("Capability registry revision is required.");
  }
  if (typeof registry.reviewedAt !== "string" || !registry.reviewedAt.trim()) {
    throw new Error("Capability registry reviewedAt is required.");
  }
  if (!Array.isArray(registry.capabilities) || registry.capabilities.length === 0) {
    throw new Error("Capability registry capabilities must be a non-empty array.");
  }
  for (const [index, item] of registry.capabilities.entries()) {
    for (const field of ["name", "state", "note"]) {
      if (typeof item?.[field] !== "string" || !item[field].trim()) {
        throw new Error(`Capability ${index + 1} requires a non-empty ${field}.`);
      }
    }
  }
}

export function generateCapabilitySection(registry) {
  validateCapabilityRegistry(registry);
  const rows = registry.capabilities.map(item => (
    `<div class="row"><strong>${escapeHtml(item.name)}</strong><span><b>${escapeHtml(item.state)}</b><br><span class="muted">${escapeHtml(item.note)}</span></span></div>`
  ));
  return [
    startMarker,
    '<section class="panel" id="platform-capabilities">',
    "<h2>Published capability status</h2>",
    `<p class="muted">Registry revision ${escapeHtml(registry.revision)} · Reviewed ${escapeHtml(registry.reviewedAt)}.</p>`,
    rows.join("\n"),
    "</section>",
    endMarker
  ].join("\n");
}

export function generateTrustPage(html, registry) {
  if (!html.includes(startMarker) || !html.includes(endMarker)) {
    throw new Error("Trust page is missing capability registry markers.");
  }
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start) + endMarker.length;
  if (start < 0 || end < endMarker.length) {
    throw new Error("Trust page capability registry markers are invalid.");
  }
  return html.slice(0, start) + generateCapabilitySection(registry) + html.slice(end);
}

export async function generateTrustCapabilityPage(trustPath, registryPath) {
  const registry = JSON.parse(await readFile(registryPath, "utf8"));
  const html = await readFile(trustPath, "utf8");
  await writeFile(trustPath, generateTrustPage(html, registry), "utf8");
}

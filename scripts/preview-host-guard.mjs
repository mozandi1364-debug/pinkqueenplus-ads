export const RESTRICTED_PREVIEW_HOST = "pinkqueenplus-ads-preview.pages.dev";

export function isRestrictedPreviewHostname(hostname) {
  if (typeof hostname !== "string") return false;
  const normalized = hostname.toLowerCase().replace(/\.$/, "");
  return normalized === RESTRICTED_PREVIEW_HOST ||
    normalized.endsWith("." + RESTRICTED_PREVIEW_HOST);
}

// The build embeds this same tested predicate in the generated Pages Worker.
export const previewHostGuardSource = `const RESTRICTED_PREVIEW_HOST = ${JSON.stringify(RESTRICTED_PREVIEW_HOST)};\n${isRestrictedPreviewHostname.toString()}`;

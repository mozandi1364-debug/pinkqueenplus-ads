import { parse } from "parse5";

const OMIT_TAGS = new Set(["head", "title", "script", "style", "template", "noscript", "iframe", "object", "embed", "svg", "canvas"]);
const AD_SIGNALS = /\b(advertis(?:e|es|ed|ing)|advertisement|media[ -]?kit|sponsor(?:ship|ed)?|display placements?|newsletter placements?|paid partnerships?)\b/i;
const DIRECTORY_SIGNALS = /\b(directory|listed in|business listing|company profile|aggregator)\b/i;
const STALE_SIGNALS = /\b(archived|no longer maintained|expired|through (?:19|20)\d{2}|valid until (?:19|20)\d{2})\b/i;\nconst PRICE_SIGNALS = /(?:[$€£¥₹]\\s*\\d|\\b(?:USD|EUR|GBP|JPY|CNY|INR|SGD|VND|MYR|IDR)\\s*\\d|\\b\\d+(?:[.,]\\d+)?\\s*(?:USD|EUR|GBP|JPY|CNY|INR|SGD|VND|MYR|IDR)\\b|\\b(?:pricing|price list|advertising rates|rate card|per month|per post|per placement)\\b)/i;

function attrsOf(node) {
  return Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name.toLowerCase(), value]));
}

function hiddenClassNames(document) {
  const hidden = new Set();
  const visit = (node) => {
    if (node.tagName === "style") {
      const css = (node.childNodes ?? []).filter((child) => child.nodeName === "#text").map((child) => child.value).join(" ");
      const pattern = /\.([_a-zA-Z][\w-]*)[^{}]*\{[^}]*\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b[^}]*\}/gi;
      for (const match of css.matchAll(pattern)) hidden.add(match[1]);
    }
    for (const child of node.childNodes ?? []) visit(child);
  };
  visit(document);
  return hidden;
}

function collectVisibleText(node, hiddenClasses, output) {
  if (node.nodeName === "#text") {
    const value = node.value.replace(/\s+/g, " ").trim();
    if (value) output.push(value);
    return;
  }
  if (!node.tagName) {
    for (const child of node.childNodes ?? []) collectVisibleText(child, hiddenClasses, output);
    return;
  }
  const tag = node.tagName.toLowerCase();
  const attrs = attrsOf(node);
  if (OMIT_TAGS.has(tag) || Object.hasOwn(attrs, "hidden") ||
      String(attrs["aria-hidden"] ?? "").toLowerCase() === "true" ||
      /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:;|$)/i.test(attrs.style ?? "") ||
      (attrs.class ?? "").split(/\s+/).some((name) => hiddenClasses.has(name))) return;
  for (const child of node.childNodes ?? []) collectVisibleText(child, hiddenClasses, output);
}

export function extractPublisherEvidence({
  html,
  sourceUrl,
  homepageUrl,
  sourceRelationship = "unknown",
  observedAt = new Date().toISOString()
}) {
  const empty = (reason) => ({
    sourceUrl: typeof sourceUrl === "string" ? sourceUrl : null,
    observedAt,
    evidenceClass: "none",
    status: "candidate_only",
    excerpt: null,
    reason
  });
  if (typeof html !== "string" || html.length > 512_000) return empty("invalid_or_oversize_html");
  let source;
  let home;
  try {
    source = new URL(sourceUrl);
    home = new URL(homepageUrl);
    if (source.protocol !== "https:" || home.protocol !== "https:") return empty("https_required");
    if (!["first_party", "third_party", "unknown"].includes(sourceRelationship)) return empty("invalid_source_relationship");
    if (sourceRelationship === "first_party" && source.origin !== home.origin) return empty("first_party_origin_mismatch");
    if (Number.isNaN(Date.parse(observedAt))) return empty("invalid_observation_time");
  } catch {
    return empty("invalid_source_metadata");
  }

  const parseErrors = [];
  let document;
  try {
    document = parse(html, {
      scriptingEnabled: false,
      sourceCodeLocationInfo: true,
      onParseError: (error) => parseErrors.push(error)
    });
  } catch {
    return empty("html_parse_failed");
  }
  if (parseErrors.length > 0) return empty("malformed_html_fail_closed");

  const hiddenClasses = hiddenClassNames(document);
  const visible = [];
  collectVisibleText(document, hiddenClasses, visible);
  const text = visible.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return empty("no_visible_text");

  const excerpt = visible.find((part) => AD_SIGNALS.test(part) && !PRICE_SIGNALS.test(part)) ?? null;
  if (STALE_SIGNALS.test(text)) {
    return { sourceUrl: source.href, observedAt, evidenceClass: "stale", status: "candidate_only", excerpt: excerpt ?? visible.find((part) => STALE_SIGNALS.test(part)) ?? null, reason: "stale_claim_detected" };
  }
  if (sourceRelationship === "third_party" || DIRECTORY_SIGNALS.test(text)) {
    return { sourceUrl: source.href, observedAt, evidenceClass: "directory_discovery", status: "candidate_only", excerpt: visible.find((part) => DIRECTORY_SIGNALS.test(part)) ?? null, reason: "third_party_or_directory_source" };
  }
  if (sourceRelationship !== "first_party") return empty("first_party_provenance_required");
  if (excerpt) {
    return { sourceUrl: source.href, observedAt, evidenceClass: "advertising_inventory_candidate", status: "candidate_only", excerpt, reason: "first_party_advertising_language_found" };
  }
  return { sourceUrl: source.href, observedAt, evidenceClass: "publisher_identity_candidate", status: "candidate_only", excerpt: visible[0] ?? null, reason: "no_advertising_inventory_signal" };
}

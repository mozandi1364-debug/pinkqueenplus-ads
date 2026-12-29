// Convert a short natural-language campaign brief into bounded contextual phrases.
// The existing multilingual embedding endpoint compares meaning; this helper does not invent criteria.
export function briefToKeywords(value) {
  const text = String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 320);
  if (!text) return [];
  const words = text.split(" ");
  const chunks = [];
  let current = "";
  for (const word of words) {
    if (!word) continue;
    if (word.length > 40) {
      if (current) { chunks.push(current); current = ""; }
      for (let offset = 0; offset < word.length; offset += 40) chunks.push(word.slice(offset, offset + 40));
      continue;
    }
    const next = current ? current + " " + word : word;
    if (next.length > 40) { chunks.push(current); current = word; }
    else current = next;
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 8);
}

// Keep the advertiser's natural-language brief ahead of optional manual terms.
export function combineBriefKeywords(brief, manual = "") {
  const manualKeywords = String(manual ?? "").split(",").map(value => value.trim()).filter(Boolean);
  return [...new Set([...briefToKeywords(brief), ...manualKeywords])].slice(0, 8);
}

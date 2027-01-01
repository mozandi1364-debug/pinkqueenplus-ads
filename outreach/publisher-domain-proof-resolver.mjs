/**
 * DNS-only domain proof resolver.
 *
 * Uses a fixed DNS-over-HTTPS endpoint; it never fetches a publisher URL,
 * follows redirects, or accepts a caller-supplied resolver URL. HTTPS proof
 * retrieval is deliberately unsupported until a hardened egress design exists.
 */
const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";
const TXT_TYPE = 16;

function normalizeHostname(value) {
  if (typeof value !== "string" || value.length > 253) return null;
  const host = value.toLowerCase().replace(/\.$/, "");
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  return host;
}

function decodeTxtData(data) {
  if (typeof data !== "string" || data.length > 2048) return null;
  // DNS TXT presentation format may contain one or more quoted character strings.
  const chunks = [...data.matchAll(/"((?:\\.|[^"\\])*)"/g)];
  if (!chunks.length) return null;
  let cursor = 0;
  for (const item of chunks) {
    if (data.slice(cursor, item.index).trim() !== "") return null;
    cursor = item.index + item[0].length;
  }
  if (data.slice(cursor).trim() !== "") return null;
  return chunks.map(item => item[1].replace(/\\([\\"])/g, "$1")).join("");
}

/**
 * Resolve the exact challenge TXT name through a fixed DoH service.
 * Returns null on every network, protocol, DNS, or parsing failure.
 */
export async function resolveDomainTxtProof({ dnsTxtName, hostname, fetchImpl = globalThis.fetch } = {}) {
  const host = normalizeHostname(hostname);
  const expectedName = host ? "_pinkqueenplus-verification." + host : null;
  if (!expectedName || dnsTxtName !== expectedName || typeof fetchImpl !== "function") return null;

  const url = new URL(DOH_ENDPOINT);
  url.searchParams.set("name", expectedName);
  url.searchParams.set("type", "TXT");
  let response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { accept: "application/dns-json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(5000)
    });
  } catch {
    return null;
  }
  if (!response?.ok) return null;

  let payload;
  try { payload = await response.json(); } catch { return null; }
  if (!payload || payload.Status !== 0 || payload.TC === true || !Array.isArray(payload.Answer)) return null;

  for (const answer of payload.Answer) {
    if (answer?.type !== TXT_TYPE || typeof answer.name !== "string" ||
        answer.name.toLowerCase().replace(/\.$/, "") !== expectedName ||
        typeof answer.data !== "string") continue;
    const value = decodeTxtData(answer.data);
    if (value && /^pinkqueenplus-verification=[a-f0-9]{64}$/.test(value)) {
      return { hostname: host, method: "dns_txt", value };
    }
  }
  return null;
}

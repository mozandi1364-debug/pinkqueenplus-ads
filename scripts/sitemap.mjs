import path from "node:path";
import { execFileSync } from "node:child_process";

export function addSitemapLastmod(xml, resolveLastmod) {
  return String(xml).replace(/<url>\s*<loc>([^<]+)<\/loc>\s*<\/url>/g, (entry, loc) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(loc).pathname); } catch { return entry; }
    const relative = path.posix.normalize(pathname.replace(/^\/+/, "") || "index.html");
    if (relative === ".." || relative.startsWith("../")) return entry;
    const file = relative.endsWith("/") ? relative + "index.html" : relative;
    const value = resolveLastmod(file);
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T[^<]+)?$/.test(value)) return entry;
    return entry.replace("</loc>", "</loc><lastmod>" + value + "</lastmod>");
  });
}

export function gitLastmod(root, relativeFile) {
  try {
    const value = execFileSync("git", ["log", "-1", "--format=%cI", "--", relativeFile], {
      cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]
    }).trim();
    return value ? value.slice(0, 10) : null;
  } catch {
    return null;
  }
}

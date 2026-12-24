import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(root, process.env.PAGES_OUTPUT_DIR || "dist");
const siteUrl = (process.env.PAGES_SITE_URL || "https://pinkqueenplus-ads-preview.pages.dev").replace(/\/+$/, "");
const excluded = new Set([
  ".git", ".github", "node_modules", "dist", "functions", "scripts", "tests",
  "docs", "migrations", "hive", "outreach", "google-apps-script"
]);
const excludedFiles = new Set([
  "README.md", "CONTRIBUTING.md", "SECURITY.md", "package.json", "package-lock.json"
]);
const textExtensions = new Set([".html", ".js", ".mjs", ".json", ".webmanifest", ".xml", ".txt", ".svg", ".css", ".md"]);

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

async function copyTree(source, destination, relative = "") {
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const rel = relative ? path.posix.join(relative, entry.name) : entry.name;
    if (!relative && excluded.has(entry.name)) continue;
    if (!relative && excludedFiles.has(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      await mkdir(to, { recursive: true });
      await copyTree(from, to, rel);
      continue;
    }
    if (!entry.isFile()) continue;
    await mkdir(path.dirname(to), { recursive: true });
    if (textExtensions.has(path.extname(entry.name).toLowerCase())) {
      let text = await readFile(from, "utf8");
      text = text
        .replaceAll("https://mozandi1364-debug.github.io/pinkqueenplus-ads", siteUrl)
        .replaceAll("https://mozandi1364-debug.github.io", siteUrl)
        .replaceAll("/pinkqueenplus-ads/", "/")
        .replaceAll("/pinkqueenplus-ads", "")
        .replace('navigator.serviceWorker.register(location.hostname.endsWith(".pages.dev")?"/sw.js":"/sw.js",{scope:location.hostname.endsWith(".pages.dev")?"/":"/"})', 'navigator.serviceWorker.register("/sw.js",{scope:"/"})');
      await writeFile(to, text, "utf8");
    } else {
      await cp(from, to);
    }
  }
}

await copyTree(root, output);
const functionSource = await readFile(path.join(root, "functions", "api", "[[path]].js"), "utf8");
const pagesWorker = functionSource + `
\nexport default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return onRequest({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  }
};
`;
await writeFile(path.join(output, "_worker.js"), pagesWorker, "utf8");
console.log(JSON.stringify({ output: path.relative(root, output), siteUrl, mode: "Cloudflare Pages root-path build with advanced Worker", status: "complete" }));

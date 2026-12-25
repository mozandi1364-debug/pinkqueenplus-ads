import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const page = readFileSync(path.join(root, "admin", "hive.html"), "utf8");
const worker = readFileSync(path.join(root, "worker.js"), "utf8");
if (!page.includes("Restricted workspace") || /<script|Admin key|Moderator console|Hive dashboard/i.test(page)) {
  throw new Error("Public Hive admin route must remain disabled until protected hosting is enabled.");
}
if (!worker.includes("X-Admin-Key") || !worker.includes("ADMIN_AUTH")) {
  throw new Error("Server-side admin authorization guards must remain in the Worker.");
}
console.log("PUBLIC ADMIN ROUTE RESTRICTION AND SERVER AUTHORIZATION: PASS");

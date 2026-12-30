import { readFileSync } from "node:fs";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import process from "node:process";

const html = readFileSync("index.html", "utf8");
const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attrs, body]) => !/\bsrc\s*=/.test(attrs) && !/application\/(?:ld\+)?json/i.test(attrs) && body.trim());

if (!blocks.length) throw new Error("No inline JavaScript blocks were found.");
for (let i = 0; i < blocks.length; i++) {
  const [, attrs, body] = blocks[i];
  const filename = `index.html:inline-script-${i + 1}`;
  if (/\\btype\\s*=\\s*["']module["']/i.test(attrs)) {
    const checked = spawnSync(process.execPath, ["--check", "--input-type=module"], {
      input: body,
      encoding: "utf8"
    });
    if (checked.status !== 0) {
      throw new Error(`${filename}: ${checked.stderr || checked.stdout || "module syntax check failed"}`);
    }
  } else {
    new vm.Script(body, { filename });
  }
}

if (!html.includes("There are no approved advertising opportunities published yet.")) {
  throw new Error("The public marketplace empty state is missing.");
}
if (!html.includes('retry.addEventListener("click",loadListings)')) {
  throw new Error("The public listings retry action is missing.");
}
console.log(`Validated ${blocks.length} inline JavaScript blocks and marketplace empty/retry states.`);

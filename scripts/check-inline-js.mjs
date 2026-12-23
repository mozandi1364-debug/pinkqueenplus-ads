import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync("index.html", "utf8");
const blocks = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
  .filter(([, attrs, body]) => !/\\bsrc\\s*=/.test(attrs) && !/application\\/(?:ld\\+)?json/i.test(attrs) && body.trim());

if (!blocks.length) throw new Error("No inline JavaScript blocks were found.");
for (let i = 0; i < blocks.length; i++) {
  new vm.Script(blocks[i][2], { filename: `index.html:inline-script-${i + 1}` });
}

if (!html.includes("There are no approved advertising opportunities published yet.")) {
  throw new Error("The public marketplace empty state is missing.");
}
if (!html.includes('retry.addEventListener("click",loadListings)')) {
  throw new Error("The public listings retry action is missing.");
}
console.log(`Validated ${blocks.length} inline JavaScript blocks and marketplace empty/retry states.`);

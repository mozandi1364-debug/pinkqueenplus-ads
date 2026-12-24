import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync("admin/hive.html","utf8");
const blocks=[...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)].filter(([,attrs,body])=>!/\\bsrc\\s*=/.test(attrs)&&body.trim());
if(blocks.length!==1) throw new Error("Expected one inline dashboard script.");
new vm.Script(blocks[0][2],{filename:"admin/hive.html:inline-script"});
if(!html.includes("/api/hive/agents/report")) throw new Error("Live agent report endpoint missing.");
console.log("Validated live Hive dashboard JavaScript and API binding.");

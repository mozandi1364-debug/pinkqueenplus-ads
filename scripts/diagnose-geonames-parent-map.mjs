import fs from "node:fs";

const admin1Lines = fs.readFileSync("data/admin1CodesASCII.txt", "utf8").split(/\r?\n/).filter(Boolean);
const names = new Map();
for (const line of admin1Lines) {
  const [code, name] = line.split("\t");
  if (code && name) names.set(code, name);
}
const admin2Lines = fs.readFileSync("data/admin2Codes.txt", "utf8").split(/\r?\n/).filter(Boolean);
const sample = admin2Lines.slice(0, 20).map(line => {
  const [code, name] = line.split("\t");
  const parts = (code || "").split(".");
  const parentCode = parts.length >= 2 ? parts[0] + "." + parts[1] : "";
  return { code, name, parentCode, parentName: names.get(parentCode) || null, directIsoParent: parts.length >= 2 ? `subdivision:${parts[0]}-${parts[1]}` : null };
});
console.log(JSON.stringify({
  admin1LineCount: admin1Lines.length,
  parsedParentCodes: names.size,
  firstAdmin1Line: JSON.stringify(admin1Lines[0] || ""),
  firstAdmin1TabFieldCount: (admin1Lines[0] || "").split("\t").length,
  sampleParentLookups: ["AE.01", "AF.01", "BF.01", "US.AL"].map(code => ({ code, name: names.get(code) || null })),
  first20Admin2Rows: sample
}, null, 2));
if (names.size < 1000) throw new Error("Parent-code file was not parsed as expected.");
if (sample.some(row => !row.parentName)) throw new Error("One or more sample admin2 rows have no admin1 parent name.");

import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
const requiredPublicErrors = [
  'return response(request, { error: "ADMIN_GUARD_FAILED" }, 503);',
  'return response(request,{error:"QUALITY_EVIDENCE_BATCH_FAILED",batchStart:i},500);',
  'return response(request,{error:"QUALITY_EVIDENCE_HANDLER_FAILED"},500);',
  'return response(request,{error:"GEO_IMPORT_BATCH_FAILED"},500);',
  'return response(request,{error:"GEO_IMPORT_HANDLER_FAILED"},500);'
];
const missing = requiredPublicErrors.filter(fragment => !source.includes(fragment));
if (missing.length) {
  console.error("Expected redacted error responses were not found:", missing);
  process.exit(1);
}
const leakedPatterns = [
  /return response\(request,\s*\{\s*error:\s*"ADMIN_GUARD_FAILED",\s*detail\s*\}/,
  /return response\(request,\s*\{\s*error:\s*"QUALITY_EVIDENCE_BATCH_FAILED",\s*detail\s*[,}]/,
  /return response\(request,\s*\{\s*error:\s*"QUALITY_EVIDENCE_HANDLER_FAILED",\s*detail\s*\}/,
  /return response\(request,\s*\{\s*error:\s*"GEO_IMPORT_BATCH_FAILED",\s*detail\s*\}/,
  /return response\(request,\s*\{\s*error:\s*"GEO_IMPORT_HANDLER_FAILED",\s*detail\s*\}/
];
if (leakedPatterns.some(pattern => pattern.test(source))) {
  console.error("An internal error detail is still exposed in an API response.");
  process.exit(1);
}
console.log("ADMIN ERROR DETAIL REDACTION: PASS");

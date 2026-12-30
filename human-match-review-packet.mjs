import { createHash } from "node:crypto";

const own = (value, key) => Object.hasOwn(value, key);
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const allowed = (value, keys, path, errors) => {
  for (const key of Object.keys(value)) if (!keys.includes(key)) errors.push(path + "." + key + ": unknown field");
};
const required = (value, keys, path, errors) => {
  for (const key of keys) if (!own(value, key)) errors.push(path + "." + key + ": required field missing");
};
const string = (value, path, errors, { min = 0, max = Infinity, pattern } = {}) => {
  if (typeof value !== "string") { errors.push(path + ": must be a string"); return; }
  if (value.length < min || value.length > max) errors.push(path + ": string length out of bounds");
  if (pattern && !pattern.test(value)) errors.push(path + ": invalid format");
};

export function canonicalizeReviewPacket(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) throw new Error("NON_CANONICAL_NUMBER");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonicalizeReviewPacket).join(",") + "]";
  if (!isObject(value)) throw new Error("NON_CANONICAL_VALUE");
  const keys = Object.keys(value).sort();
  return "{" + keys.map(key => JSON.stringify(key) + ":" + canonicalizeReviewPacket(value[key])).join(",") + "}";
}

export function calculateReviewPacketHash(packet) {
  if (!isObject(packet)) throw new Error("PACKET_MUST_BE_OBJECT");
  const { snapshot_sha256: ignored, ...hashable } = packet;
  return createHash("sha256").update(canonicalizeReviewPacket(hashable), "utf8").digest("hex");
}

export function validateReviewPacket(packet) {
  const errors = [];
  if (!isObject(packet)) return { valid: false, errors: ["$: must be an object"] };
  const top = ["schema_version","case_id","snapshot_sha256","brief","candidates"];
  allowed(packet, top, "$", errors);
  required(packet, top, "$", errors);
  if (packet.schema_version !== "pinkqueenplus.match-review-packet/1.0") errors.push("$.schema_version: unsupported version");
  string(packet.case_id, "$.case_id", errors, {min:1,max:64,pattern:/^[a-zA-Z0-9_-]+$/});
  string(packet.snapshot_sha256, "$.snapshot_sha256", errors, {min:64,max:64,pattern:/^[a-f0-9]{64}$/});

  if (!isObject(packet.brief)) errors.push("$.brief: must be an object");
  else {
    allowed(packet.brief, ["text","hard_constraints"], "$.brief", errors);
    required(packet.brief, ["text","hard_constraints"], "$.brief", errors);
    string(packet.brief.text, "$.brief.text", errors, {min:1,max:320});
    if (!isObject(packet.brief.hard_constraints)) errors.push("$.brief.hard_constraints: must be an object");
    else {
      const constraints = packet.brief.hard_constraints;
      const keys = ["country","language","category","media_format","minimum_declared_reach"];
      allowed(constraints, keys, "$.brief.hard_constraints", errors);
      if (own(constraints,"country")) string(constraints.country,"$.brief.hard_constraints.country",errors,{min:2,max:2,pattern:/^[A-Z]{2}$/});
      for (const [key,max] of [["language",35],["category",80],["media_format",80]]) {
        if (own(constraints,key)) string(constraints[key],"$.brief.hard_constraints."+key,errors,{max});
      }
      if (own(constraints,"minimum_declared_reach") &&
          (!Number.isSafeInteger(constraints.minimum_declared_reach) || constraints.minimum_declared_reach < 0)) {
        errors.push("$.brief.hard_constraints.minimum_declared_reach: must be a non-negative safe integer");
      }
    }
  }

  if (!Array.isArray(packet.candidates) || packet.candidates.length < 1 || packet.candidates.length > 500) {
    errors.push("$.candidates: must contain between 1 and 500 candidates");
  } else {
    const ids = new Set();
    packet.candidates.forEach((candidate,index) => {
      const path = "$.candidates[" + index + "]";
      if (!isObject(candidate)) { errors.push(path + ": must be an object"); return; }
      allowed(candidate,["candidate_id","profile_summary","evidence"],path,errors);
      required(candidate,["candidate_id","profile_summary","evidence"],path,errors);
      string(candidate.candidate_id,path+".candidate_id",errors,{min:1,max:64,pattern:/^[a-zA-Z0-9_-]+$/});
      if (typeof candidate.candidate_id === "string") {
        if (ids.has(candidate.candidate_id)) errors.push(path+".candidate_id: duplicate candidate ID");
        ids.add(candidate.candidate_id);
      }
      string(candidate.profile_summary,path+".profile_summary",errors,{max:1200});
      if (!Array.isArray(candidate.evidence) || candidate.evidence.length > 20) errors.push(path+".evidence: must be an array of at most 20 items");
      else candidate.evidence.forEach((item,evidenceIndex) => {
        const ep = path+".evidence["+evidenceIndex+"]";
        if (!isObject(item)) { errors.push(ep+": must be an object"); return; }
        allowed(item,["claim","status","observed_at"],ep,errors);
        required(item,["claim","status"],ep,errors);
        string(item.claim,ep+".claim",errors,{max:300});
        if (!["publisher_declared","independently_verified","not_verified","expired"].includes(item.status)) errors.push(ep+".status: invalid evidence status");
        if (own(item,"observed_at")) {
          string(item.observed_at,ep+".observed_at",errors,{min:1});
          if (typeof item.observed_at === "string" && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(item.observed_at) || !Number.isFinite(Date.parse(item.observed_at)))) {
            errors.push(ep+".observed_at: must be an ISO date-time");
          }
        }
      });
    });
  }

  if (errors.length === 0) {
    try {
      const actual = calculateReviewPacketHash(packet);
      if (actual !== packet.snapshot_sha256) errors.push("$.snapshot_sha256: hash mismatch");
    } catch (error) { errors.push("$: " + error.message); }
  }
  return { valid: errors.length === 0, errors };
}

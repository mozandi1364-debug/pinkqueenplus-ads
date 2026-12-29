import assert from "node:assert/strict";
import test from "node:test";
import { calculateReviewPacketHash, canonicalizeReviewPacket, validateReviewPacket } from "../human-match-review-packet.mjs";

const packet=()=>{
 const value={
  schema_version:"pinkqueenplus.match-review-packet/1.0",
  case_id:"case_demo_01",
  snapshot_sha256:"",
  brief:{text:"Find German-language technology publishers",hard_constraints:{country:"DE",language:"German"}},
  candidates:[{candidate_id:"pub_001",profile_summary:"Publisher summary without contact details.",evidence:[{claim:"Offers a technology newsletter",status:"publisher_declared",observed_at:"2026-12-29T12:00:00Z"}]}]
 };
 value.snapshot_sha256=calculateReviewPacketHash(value);
 return value;
};

test("accepts a valid packet with matching canonical SHA-256",()=>{
 const result=validateReviewPacket(packet());
 assert.deepEqual(result,{valid:true,errors:[]});
});

test("canonical hash ignores object key order and the hash field itself",()=>{
 const a=packet();
 const b={candidates:a.candidates,brief:a.brief,case_id:a.case_id,schema_version:a.schema_version,snapshot_sha256:"f".repeat(64)};
 assert.equal(calculateReviewPacketHash(a),calculateReviewPacketHash(b));
 assert.equal(canonicalizeReviewPacket({z:1,a:2}),canonicalizeReviewPacket({a:2,z:1}));
});

test("rejects tampered content and incorrect snapshot hash",()=>{
 const value=packet(); value.brief.text="Changed after snapshot";
 assert.ok(validateReviewPacket(value).errors.includes("$.snapshot_sha256: hash mismatch"));
});

test("rejects private, ranking, and unknown fields at all packet levels",()=>{
 const value=packet(); value.candidates[0].owner_id="private-user";
 value.snapshot_sha256=calculateReviewPacketHash(value);
 const result=validateReviewPacket(value);
 assert.ok(result.errors.some(error=>error.includes("owner_id: unknown field")));
});

test("rejects duplicate IDs, invalid evidence status, and malformed timestamp",()=>{
 const value=packet();
 value.candidates.push({...value.candidates[0]});
 value.candidates[0].evidence[0].status="unverified-ish";
 value.candidates[0].evidence[0].observed_at="yesterday";
 value.snapshot_sha256=calculateReviewPacketHash(value);
 const errors=validateReviewPacket(value).errors;
 assert.ok(errors.some(error=>error.includes("duplicate candidate ID")));
 assert.ok(errors.some(error=>error.includes("invalid evidence status")));
 assert.ok(errors.some(error=>error.includes("ISO date-time")));
});

test("rejects oversized briefs and unsafe numeric reach values",()=>{
 const value=packet(); value.brief.text="x".repeat(321);
 value.brief.hard_constraints.minimum_declared_reach=Number.MAX_SAFE_INTEGER+1;
 value.snapshot_sha256=calculateReviewPacketHash(value);
 const errors=validateReviewPacket(value).errors;
 assert.ok(errors.some(error=>error.includes("string length out of bounds")));
 assert.ok(errors.some(error=>error.includes("non-negative safe integer")));
});

test("rejects non-canonical numeric values",()=>{
 assert.throws(()=>canonicalizeReviewPacket({n:Number.POSITIVE_INFINITY}),/NON_CANONICAL_NUMBER/);
 assert.throws(()=>canonicalizeReviewPacket({n:Number.MAX_SAFE_INTEGER+1}),/NON_CANONICAL_NUMBER/);
});

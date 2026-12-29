import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { calculateReviewPacketHash } from "../human-match-review-packet.mjs";

const script=fileURLToPath(new URL("../scripts/validate-human-match-review-packet.mjs",import.meta.url));
const makePacket=()=>{
 const packet={
  schema_version:"pinkqueenplus.match-review-packet/1.0",case_id:"cli_case",
  snapshot_sha256:"",
  brief:{text:"German technology publishers",hard_constraints:{country:"DE"}},
  candidates:[{candidate_id:"pub_a",profile_summary:"Public publisher profile summary.",evidence:[{claim:"Newsletter available",status:"publisher_declared"}]}]
 };
 packet.snapshot_sha256=calculateReviewPacketHash(packet);
 return packet;
};

test("CLI validates a local packet and prints no packet contents",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"pp-review-"));
 try {
  const file=join(dir,"packet.json");
  await writeFile(file,JSON.stringify(makePacket()));
  const result=spawnSync(process.execPath,[script,file],{encoding:"utf8"});
  assert.equal(result.status,0);
  assert.match(result.stdout,/snapshot SHA-256 verified/);
  assert.doesNotMatch(result.stdout,/German technology|pub_a|Newsletter/);
  assert.equal(result.stderr,"");
 } finally { await rm(dir,{recursive:true,force:true}); }
});

test("CLI rejects a tampered packet without echoing private packet text",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"pp-review-"));
 try {
  const file=join(dir,"packet.json");
  const packet=makePacket(); packet.brief.text="PRIVATE BRIEF SHOULD NOT BE ECHOED";
  await writeFile(file,JSON.stringify(packet));
  const result=spawnSync(process.execPath,[script,file],{encoding:"utf8"});
  assert.equal(result.status,1);
  assert.match(result.stderr,/snapshot_sha256: hash mismatch/);
  assert.doesNotMatch(result.stderr,/PRIVATE BRIEF SHOULD NOT BE ECHOED/);
 } finally { await rm(dir,{recursive:true,force:true}); }
});

test("CLI reports malformed JSON without echoing the file contents",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"pp-review-"));
 try {
  const file=join(dir,"packet.json");
  await writeFile(file,'{"secret":"not for logs",');
  const result=spawnSync(process.execPath,[script,file],{encoding:"utf8"});
  assert.equal(result.status,1);
  assert.match(result.stderr,/invalid JSON/);
  assert.doesNotMatch(result.stderr,/not for logs/);
 } finally { await rm(dir,{recursive:true,force:true}); }
});

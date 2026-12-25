import test from "node:test";
import assert from "node:assert/strict";
import { decodeBase32, encodeBase32, generateTotp, verifyTotp, encryptTotpSecret, decryptTotpSecret } from "../auth/totp.mjs";

test("Base32 encoding round-trips bytes",()=>{
  const bytes=new Uint8Array([0,1,2,253,254,255]);
  assert.deepEqual(decodeBase32(encodeBase32(bytes)),bytes);
});

test("RFC 6238 SHA-1 six-digit vector at 59 seconds",async()=>{
  const secret=encodeBase32(new TextEncoder().encode("12345678901234567890"));
  const result=await generateTotp(secret,{now:59000});
  assert.equal(result.code,"287082");
  assert.equal(result.counter,1);
});

test("TOTP accepts current code once and rejects replay",async()=>{
  const secret=encodeBase32(new TextEncoder().encode("12345678901234567890"));
  const {code,counter}=await generateTotp(secret,{now:60000});
  assert.equal(await verifyTotp(secret,code,{now:60000,lastCounter:-1}),2);
  assert.equal(await verifyTotp(secret,code,{now:60000,lastCounter:2}),null);
});

test("TOTP rejects malformed codes",async()=>{
  const secret=encodeBase32(new TextEncoder().encode("12345678901234567890"));
  assert.equal(await verifyTotp(secret,"12x456",{now:60000}),null);
});

test("TOTP seed encryption authenticates ciphertext",async()=>{
  const key="11".repeat(32), secret="JBSWY3DPEHPK3PXP";
  const encrypted=await encryptTotpSecret(secret,key);
  assert.equal(await decryptTotpSecret(encrypted,key),secret);
  await assert.rejects(()=>decryptTotpSecret(encrypted,"22".repeat(32)));
});

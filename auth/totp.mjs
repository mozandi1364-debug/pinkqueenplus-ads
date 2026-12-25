const encoder = new TextEncoder();
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function decodeBase32(value) {
  const input = String(value || "").toUpperCase().replace(/=+$/,"").replace(/\\s+/g,"");
  if (!input || !/^[A-Z2-7]+$/.test(input)) throw new TypeError("Invalid Base32 secret");
  let bits = 0, buffer = 0;
  const output = [];
  for (const char of input) {
    buffer = (buffer << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) { bits -= 8; output.push((buffer >> bits) & 255); }
  }
  return new Uint8Array(output);
}

export function encodeBase32(bytes) {
  let bits = 0, buffer = 0, output = "";
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) { bits -= 5; output += BASE32[(buffer >> bits) & 31]; }
  }
  if (bits) output += BASE32[(buffer << (5 - bits)) & 31];
  return output;
}

export async function generateTotp(secret, { now = Date.now(), period = 30, digits = 6 } = {}) {
  if (!Number.isInteger(period) || period < 15 || period > 120 || ![6,8].includes(digits)) throw new TypeError("Invalid TOTP parameters");
  const counter = Math.floor(now / 1000 / period);
  const msg = new Uint8Array(8);
  let n = BigInt(counter);
  for (let i=7;i>=0;i--) { msg[i] = Number(n & 255n); n >>= 8n; }
  const key = await crypto.subtle.importKey("raw", decodeBase32(secret), {name:"HMAC",hash:"SHA-1"}, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const offset = mac[mac.length-1] & 15;
  const binary = ((mac[offset]&127)<<24) | (mac[offset+1]<<16) | (mac[offset+2]<<8) | mac[offset+3];
  return { code: String(binary % (10 ** digits)).padStart(digits,"0"), counter };
}

export async function verifyTotp(secret, suppliedCode, { now = Date.now(), window = 1, lastCounter = -1 } = {}) {
  if (!/^\\d{6}$/.test(String(suppliedCode)) || !Number.isInteger(window) || window < 0 || window > 2) return null;
  const current = Math.floor(now / 30000);
  for (let delta=-window; delta<=window; delta++) {
    const counter = current + delta;
    if (counter <= lastCounter || counter < 0) continue;
    const {code} = await generateTotp(secret,{now:counter*30000});
    if (constantTimeEqual(code,String(suppliedCode))) return counter;
  }
  return null;
}

function constantTimeEqual(a,b) {
  if (a.length !== b.length) return false;
  let diff=0;
  for(let i=0;i<a.length;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}

function hexToBytes(hex) {
  if (!/^[a-f0-9]{64}$/i.test(String(hex||""))) throw new Error("MFA_ENCRYPTION_KEY must be 64 hexadecimal characters");
  return Uint8Array.from(hex.match(/../g),x=>parseInt(x,16));
}

export async function encryptTotpSecret(secret, encryptionKeyHex) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.importKey("raw",hexToBytes(encryptionKeyHex),"AES-GCM",false,["encrypt"]);
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(secret));
  const bytes=new Uint8Array(ciphertext);
  const combined=new Uint8Array(iv.length+bytes.length); combined.set(iv); combined.set(bytes,iv.length);
  return Array.from(combined,x=>x.toString(16).padStart(2,"0")).join("");
}

export async function decryptTotpSecret(encryptedHex, encryptionKeyHex) {
  if (!/^(?:[a-f0-9]{2}){29,}$/i.test(String(encryptedHex||""))) throw new Error("Invalid encrypted MFA secret");
  const all=Uint8Array.from(encryptedHex.match(/../g),x=>parseInt(x,16));
  const iv=all.slice(0,12),ciphertext=all.slice(12);
  const key=await crypto.subtle.importKey("raw",hexToBytes(encryptionKeyHex),"AES-GCM",false,["decrypt"]);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,ciphertext);
  return new TextDecoder().decode(plain);
}

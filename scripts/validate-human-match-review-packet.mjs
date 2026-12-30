#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { validateReviewPacket } from "../human-match-review-packet.mjs";

const file = process.argv[2];
if (!file || process.argv.length > 3) {
  process.stderr.write("Usage: node scripts/validate-human-match-review-packet.mjs <packet.json>\n");
  process.exitCode = 2;
} else {
  try {
    const packet = JSON.parse(await readFile(file, "utf8"));
    const result = validateReviewPacket(packet);
    if (!result.valid) {
      process.stderr.write("Review packet invalid:\n" + result.errors.map(error => "- " + error).join("\n") + "\n");
      process.exitCode = 1;
    } else {
      process.stdout.write("Review packet valid; snapshot SHA-256 verified.\n");
    }
  } catch (error) {
    process.stderr.write("Unable to validate review packet: " + (error instanceof SyntaxError ? "invalid JSON" : error.code === "ENOENT" ? "file not found" : "read or validation error") + "\n");
    process.exitCode = 1;
  }
}

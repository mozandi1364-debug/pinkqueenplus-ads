# Local Review Packet Validator

The review packet can now be checked locally before a human review begins.

## Commands
```sh
node scripts/validate-human-match-review-packet.mjs path/to/review-packet.json
```

The command reads the supplied file locally and prints only a pass/fail message or bounded validation errors. It does not upload, transmit, save, or log packet contents. It does not access the network, Workers AI, Cloudflare, D1, or any production service.

## Snapshot integrity
The SHA-256 is calculated from the packet with the `snapshot_sha256` property omitted, preventing a self-referential hash. Object properties are sorted and JSON primitives serialized deterministically before hashing. This follows the canonical-JSON rationale in RFC 8785, but this small project helper is not claimed to be a complete RFC 8785 implementation: https://www.rfc-editor.org/rfc/rfc8785.html.

Any content change requires recalculating the snapshot hash. The validator checks the supplied digest against the current content; it is an integrity identifier, not a digital signature or proof of publisher identity.

## Validation
- Strict allowed fields at every object level; unexpected fields such as owner IDs, email, phone, ranking score or model score are rejected.
- Bounded brief, candidate count, summaries and evidence claims.
- Unique opaque candidate IDs.
- Valid country code, safe integer reach, evidence states and ISO date-time values.
- SHA-256 integrity check.

The validator is dependency-free and runs on Node.js 22+. It handles no real user data unless an operator explicitly supplies a local file. Keep real packets and reviewer judgments private; never commit them to the public repository.

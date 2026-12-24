# Quality-agent handoff pilot

## Scope and live integration

The existing 1,000 scoped quality-agent identities remain the registry. This pilot adds a durable seven-stage orchestration path to the Cloudflare Worker queue for 20 reliability factors. It does not duplicate agent identities, call an external model, change marketplace data, send email, or autonomously write production code.

## Seven-stage handoff

1. Evidence review — audit-trail specialist checks the source evidence structure.
2. Independent verification — output-validation specialist checks the evidence schema and status. This is not represented as an external browser/device verification.
3. Root-cause assessment — error-handling specialist classifies a candidate cause or preserves an external-evidence blocker.
4. Remediation proposal — deployment/rollback specialist prepares a release-safe advisory next step; no code is changed.
5. Test design — regression-testing specialist emits a factor-specific test plan.
6. Independent review — privacy-controls specialist checks data-minimization and safe automation boundaries.
7. Report — observability specialist records the final evidence-backed summary and traceable status.

Each stage is assigned to a distinct existing agent in the reliability scope. A stage remains blocked until its direct predecessor is completed. Each task has a stable idempotency key, explicit assignee, dependency list, bounded retry fields, evidence references, and structured input/output slots. The preceding stage output is passed to the next stage. Ready work remains bounded by the existing Worker batch size.

## Pilot boundaries and safety

- The Worker prioritizes 20 reliability factors for the first pilot, then continues the existing registry scan.
- Existing 1,000 agent identities and marketplace records are preserved.
- `needs_external_probe` remains an explicit evidence blocker, never a pass.
- A completed workflow means its seven review/analysis stages completed; it does not mean every external test passed.
- Remediation is advisory. Production changes require a reviewed PR, passing CI, and release approval.
- The public aggregate status endpoint is `/api/hive/agents/report`; admin-only workflow detail is `/api/admin/hive/quality/workflows`.
- The additive D1 migration must be applied before the updated Worker is deployed.
- The 3D design branches are outside this pilot and must remain untouched.

## Acceptance checks

- Seven distinct existing agent identities are assigned per workflow.
- Only the first stage is initially queued.
- A task cannot advance until its predecessor has a completed output.
- Completing a stage releases only its immediate successor.
- Failed tasks follow bounded retry handling; terminal failures remain visible.
- External evidence gaps are never converted into a pass.

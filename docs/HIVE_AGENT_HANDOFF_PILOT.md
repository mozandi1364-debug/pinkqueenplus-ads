# Quality-agent handoff pilot
## Scope and safety
This first orchestration slice adds durable workflow/task/event storage and a deterministic dependency planner for the existing 1,000-agent registry. It does not duplicate agent identities, call an external model, change marketplace data, send email, or write production code.
## Seven-stage handoff
1. Evidence review
2. Independent verification
3. Root-cause analysis
4. Remediation proposal
5. Test design
6. Independent review
7. Report
A stage remains blocked until its direct predecessor completes. Each task has a stable idempotency key, explicit assignee, dependency list, bounded retry fields, evidence references, and structured input/output slots. The seven stages are assigned to seven distinct existing factor agents within the same scope (audit trail, output validation, error handling, architecture, regression testing, AI governance, and analytics). Ready batches are capped at five.
## Pilot boundaries
- Preserve the existing agent identities and factor registry.
- Start with one separately identified factor/scope workflow; do not enqueue all 1,000 at once.
- needs_external_probe remains blocked pending external evidence, never a pass.
- Remediation is advisory. Production changes require a reviewed PR, passing CI, and explicit release approval.
- Apply the additive migration only after CI and integration review.
- This branch-only step does not deploy the Worker or migrate production D1.
## Acceptance checks
- Seven serial stages; only the first initially runnable.
- A task cannot complete before its dependencies.
- Completing a stage releases only its immediate successor.
- Invalid identities/evidence are rejected.

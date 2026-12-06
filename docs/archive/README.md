# Archive — Frozen Records

This directory holds **frozen, point-in-time documentation**: execution plans, design specs,
audit reports, and phase logs that record what was decided and done at a specific moment.

These files are **not maintained**. Their paths and links reflect the repository tree at the
time they were written, so they are intentionally excluded from `npm run docs:check` and may
contain links that no longer resolve. Do not "fix" them to match the current tree — the value
of a frozen record is that it stays exactly as it was written.

If a frozen record is again needed as a live document, move it back into the living surface
(e.g. `docs/architecture/`, `docs/adr/`, `docs/runbooks/`) and update it in place.

## Contents

- `plans/` — dated implementation plans (phase, launch, hardening, migration work)
- `superpowers/` — dated brainstorms/specs (`specs/`) and their work-plans (`plans/`)
- `reports/` — dated audit and migration reports
- `security/` — dated security audit reports (the living operator contract remains at `docs/security/`)
- `art/` — exploratory visual work
- `root/` — repository-root execution logs relocated here

See [docs/standards/REPOSITORY_MAINTENANCE_SPEC.md](../standards/REPOSITORY_MAINTENANCE_SPEC.md)
for the retention and sunsetting rules.

# Documentation Index

This directory contains the engineering documentation baseline for `Journal Club Asia / Okkhor`.

## Sections

- `ROADMAP.md` - the forward-looking development roadmap (baseline, launch blockers, debt, milestones)
- `architecture/` - system design, boundaries, flows, and context
- `adr/` - Architecture Decision Records and ADR templates
- `configuration.md` - environment variables, migration commands, and local validation setup
- `qa/` - the QA testing surface (verified sign-in fixtures and credential reference)
- `runbooks/` - operational procedures, postmortems, and incident guidance
- `standards/` - engineering process standards and supporting practices
- `security/` - living operator contracts (e.g. media-delivery hardening)
- `brand/` - brand identity, content contracts, and export presets
- `archive/` - **frozen records** (plans, specs, reports, audit logs); not maintained - see `archive/README.md`

## Usage Rule

When a technical decision, incident workflow, or operational pattern becomes repeatable, it must be documented here instead of remaining only in chat or memory.

## Living docs vs. frozen records

Docs here are one of two kinds. **Living docs** stay in sync with the code and are checked by
`npm run docs:check` (run in CI). **Frozen records** under `archive/` are point-in-time snapshots and
are never updated - link to one by its `docs/archive/...` path. When a living doc stops being
maintained, archive it rather than deleting it (see `standards/REPOSITORY_MAINTENANCE_SPEC.md` §11).

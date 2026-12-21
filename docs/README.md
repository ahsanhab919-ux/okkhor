# Documentation Index

This directory contains the engineering documentation baseline for `Journal Club Asia / Okkhor`.

## Sections

- `ROADMAP.md` - the forward-looking development roadmap (baseline, launch blockers, debt, milestones)
- `architecture/` - system design, boundaries, flows, and context
- `adr/` - Architecture Decision Records and ADR templates
- `configuration.md` - environment variables, migration commands, and local validation setup
- `qa/` - the QA testing surface (verified sign-in fixtures, credential reference, [Testing Playbook](qa/testing-playbook.md), and [Frontend Production Readiness Report](qa/frontend-production-readiness-report.md))
- `runbooks/` - operational procedures, postmortems, and incident guidance
- `standards/` - engineering process standards and supporting practices
- `security/` - living operator contracts (e.g. media-delivery hardening)
- `brand/` - brand identity, content contracts, and export presets
- `archive/` - **frozen records** (plans, specs, reports, audit logs); not maintained - see `archive/README.md`

## Active Plans & Design Specs

### Implementation Plans (`plans/`)

- [Edge Surface Full QA](plans/2026-12-11-edge-surface-full-qa.md)
- [QoE Delivered Minutes Telemetry](plans/2026-12-11-qoe-delivered-minutes-telemetry.md)
- [Staff Identity and Scoped Admin Rights](plans/2026-12-12-staff-identity-and-scoped-admin-rights.md)
- [Netflix-Style Page Conversion](plans/2026-12-14-netflix-style-page-conversion.md)
- [Netflix-Style Page Conversion — Wave 2](plans/2026-12-14-netflix-style-page-conversion-wave-2.md)
- [Netflix-Style Page Conversion — Wave 3](plans/2026-12-14-netflix-style-page-conversion-wave-3.md)
- [Netflix-Style Page Conversion — Wave 4](plans/2026-12-14-netflix-style-page-conversion-wave-4.md)
- [Netflix-Style Page Conversion — Wave 5](plans/2026-12-14-netflix-style-page-conversion-wave-5.md)
- [App-Open Sonic Logo Intro](plans/2026-12-16-app-open-sonic-logo-intro.md)
- [Comms, Commerce, Finance, and Action Patterns](plans/2026-12-16-comms-commerce-finance-and-action-patterns.md)
- [Disney Surfaces, Netflix Flow](plans/2026-12-16-disney-surfaces-netflix-flow.md)
- [Post-Signup Onboarding and Taste Picker](plans/2026-12-16-post-signup-onboarding-and-taste-picker.md)
- [Signup Funnel Payment](plans/2026-12-16-signup-funnel-payment.md)
- [Watch History Removal and Recommendations](plans/2026-12-16-watch-history-removal-and-recommendations.md)

### Design Specs (`superpowers/specs/`)

- [Frontend Audit Design](superpowers/specs/2026-12-12-frontend-audit-design.md)
- [Netflix-Style Page Conversion Design](superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md)
- [Watch History Removal and Recommendations Design](superpowers/specs/2026-12-16-watch-history-removal-and-recommendations-design.md)

### Repository Guides & Reports

- [Agent Instructions](../AGENTS.md)
- [Migration Report](../MIGRATION_REPORT.md)

## Usage Rule

When a technical decision, incident workflow, or operational pattern becomes repeatable, it must be documented here instead of remaining only in chat or memory.

## Living docs vs. frozen records

Docs here are one of two kinds. **Living docs** stay in sync with the code and are checked by
`npm run docs:check` (run in CI). **Frozen records** under `archive/` are point-in-time snapshots and
are never updated - link to one by its `docs/archive/...` path. When a living doc stops being
maintained, archive it rather than deleting it (see `standards/REPOSITORY_MAINTENANCE_SPEC.md` §11).

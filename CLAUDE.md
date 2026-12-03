# CLAUDE.md — Okkhor

Project guidance for AI agents working in this repository.

## Project Overview

**Okkhor** is a bilingual (EN/BN) research-archive, Scholar OS, and operational
platform. It is a Next.js 15 / React 19 application backed by PostgreSQL (Supabase),
Redis, and Cloudflare R2, deployed as a modular monolith.

- **Stack:** Next.js 15 (App Router) · React 19 · TypeScript · PostgreSQL 17 (Supabase) · Redis · Cloudflare R2
- **Package manager:** npm (lockfile `package-lock.json`)
- **Node:** `>=22`

## Repository Layout

| Path | Purpose |
|---|---|
| `app/` | Next.js App Router routes (consumer + admin surfaces) |
| `src/modules/` | Domain modules (modular monolith boundaries) |
| `migrations/` | `node-pg-migrate` migrations (`.cjs`) |
| `scripts/` | Operational + verification scripts |
| `tests/` | `unit/`, `integration/`, `postgres/` test suites (Vitest) |
| `docs/` | ADRs, architecture slices, plans, runbooks, specs |
| `infrastructure/` | Docker/Caddy/compose + required-secrets manifest |

## Common Commands

```bash
npm run dev            # Next.js dev server (turbopack)
npm run build          # production build
npm run lint           # eslint
npm run typecheck      # tsc --noEmit
npm run test           # vitest run
npm run test:postgres  # postgres-backed suites (needs DATABASE_URL)
npm run db:migrate     # apply migrations
npm run db:verify:postgres  # connectivity + CRUD verification
```

## Conventions

- **Migrations:** never edit an applied migration; add a new timestamped `.cjs` file.
- **Secrets:** sourced from Doppler (project `okkhor`; configs `dev` / `stg` / `prd`). Never commit secrets.
- **Docs:** design specs live in `docs/superpowers/specs/`, execution plans in `docs/plans/`, reports in `docs/reports/`, runbooks in `docs/runbooks/`.
- **ADRs:** architectural decisions live in `docs/adr/`.

## Session Config

```yaml
vcs: github
package-manager: npm
test-command: npm run test
typecheck-command: npm run typecheck
lint-command: npm run lint
build-command: npm run build
postgres-test-command: npm run test:postgres
agents-per-wave: 6
waves: 5
persistence: true
enforcement: warn
```

## Guardrails

- Do not commit `.env*`, credentials, or the `required-secrets` values.
- Do not modify applied migrations or the `schema_migrations` table by hand.
- Run `npm run lint && npm run typecheck && npm run test` before proposing a commit.

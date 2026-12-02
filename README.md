# Okkhor

Okkhor powers Journal Club Asia, a knowledge platform focused on research comprehension for South Asian learners.

## Repository Status

- Visibility: public
- Default branch: `main`
- Stack baseline: `Next.js 15 App Router`, `React 19`, `TypeScript`, `PostgreSQL`, `Redis`, `Cloudflare R2`, `Tailwind 4 (scoped)`, `Vitest`, `GitHub Actions`
- Architecture direction: `Modular Monolith` (20 domain modules, 26 PostgreSQL migrations, `ADR-001`–`ADR-010`)
- UI surfaces: `Consumer Archive & Learner Home (/home, /archive, /scholars)`, `Scholar OS (/scholar-os/*)`, `Admin Governance Console (/admin-console/*)`, plus legacy compatibility routes

## Getting Started

```bash
cp .env.example .env.local          # set AUTH_JWT_SECRET (>=32 chars)
docker compose up -d postgres       # start local PostgreSQL 17 (add `redis` if needed)
npm install
npm run db:migrate                  # apply all PostgreSQL migrations
npm run db:bootstrap-admin          # optional: create initial admin account
npm run db:seed-demo                # optional: load 12 sample monographs, 3 scholars & sessions
npm run dev                         # starts Next.js with --turbopack
```

Open `http://localhost:3000` and verify readiness at `http://localhost:3000/api/health/ready`.

## Primary Routes

- `/` - public landing surface
- `/home` - authenticated learner dashboard (middleware-protected)
- `/archive` & `/archive/[id]` - All Episodes library and bilingual EN/BN research reader with BibTeX/HTML/Markdown exports
- `/scholars` & `/u/[id]` - verified Scholars & Experts directory and public researcher profiles
- `/scholar-os/*` - verified Scholar OS workspace (`analytics`, `creator-studio`, `repository`, `revenue`, `wallet`, `permissions`)
- `/admin-console/*` - unified Administrator Governance Console (11 screens including `users`, `scholars`, `content`, `upload`, `payments`, `analytics`, `communications`, `tasks`, `permissions`, `settings`)
- `/community`, `/sessions`, `/library`, `/notifications`, `/profile`, `/settings`, `/scholar-verify`, `/auth` - member workflows
- `/api/health` - runtime health endpoint

## Authentication Slice

- Identity baseline: `phone-number-first`
- Backend credential path: `phone + password`
- Session model: `JWT access cookie + JWT refresh cookie`
- Persistence drivers: `PostgreSQL` by default, `memory` only for tests and non-durable local work
- Schema management: `node-pg-migrate` versioned migrations with rollback support
- Frontend session behavior: `session lookup -> refresh retry -> protected workspace restore`
- Auth gateway behavior: `safe next-path validation -> auth-page refresh recovery -> redirect to requested protected route`
- Password reset: `request` and `confirm` endpoints included
- Architecture reference: `docs/architecture/authentication-backend-slice.md`
- Configuration reference: `docs/configuration.md`

## Environment Notes

- copy `.env.example` to `.env.local` before local PostgreSQL validation
- `AUTH_STORAGE_DRIVER=postgres` is the example default and requires `DATABASE_URL`
- `AUTH_STORAGE_DRIVER=memory` is only for tests and non-durable local work
- `AUTH_STORAGE_DRIVER=auto` uses memory under `NODE_ENV=test` and PostgreSQL when `DATABASE_URL` is present
- outside tests, a missing `DATABASE_URL` fails loudly instead of falling back to memory
- run `npm run db:migrate` before using the PostgreSQL-backed auth path
- run `npm run db:verify:postgres` to validate connectivity, privileges, CRUD, rollback, and pool reuse
- secrets (membership payment providers, R2, AI keys, …) live in Doppler; `.doppler.yaml` pins project `okkhor` / config `dev`, so run the app with `doppler run -- npm run dev` instead of committing them to `.env.local`

## Validation Commands

```bash
npm run db:migrate
npm run db:verify:postgres
npm run lint
npm run typecheck
npm run test:ci
npm run build
```

## Repository Standards

- Engineering process: `ENGINEERING_HANDBOOK.md`
- Contribution workflow: `CONTRIBUTING.md`
- Branch protection policy: `docs/standards/BRANCH_PROTECTION_RULES.md`
- Execution trace: `REPOSITORY_INFRA_EXECUTION_LOG.md`

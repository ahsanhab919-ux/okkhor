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
npm install
npm run supabase:start              # local Supabase Postgres 17 on 127.0.0.1:64322
npm run db:migrate                  # apply supabase/migrations
npm run db:role:local               # once: set the local okkhor_app password
docker compose up -d redis          # optional: local Redis on 6380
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
- `/community` & `/categories` - view-open community browser (threads, topics, replies); posting, commenting, voting, and saving require sign-in
- `/scholar-verify` - view-open Scholar-access request page; submitting an application requires sign-in
- `/sessions`, `/library`, `/notifications`, `/profile`, `/settings`, `/auth` - member workflows
- `/api/health` - runtime health endpoint

## Authentication Slice

- Identity baseline: `phone-number-first`
- Backend credential path: `phone + password`
- Session model: `JWT access cookie + JWT refresh cookie`
- Persistence drivers: `PostgreSQL` by default, `memory` only for tests and non-durable local work
- Schema management: Supabase CLI migrations in `supabase/migrations` (forward-only; `npm run db:migrate`)
- Frontend session behavior: `session lookup -> refresh retry -> protected workspace restore`
- Auth gateway behavior: `safe next-path validation -> auth-page refresh recovery -> redirect to requested protected route`
- Password reset: `request` and `confirm` endpoints included
- Architecture reference: `docs/architecture/authentication-backend-slice.md`
- Configuration reference: `docs/configuration.md`

## Environment Notes

- copy `.env.example` to `.env.local`, then start the local Supabase stack with `npm run supabase:start` before local database validation
- run `npm run db:migrate` and, once, `npm run db:role:local` so the app connects as `okkhor_app`
- `AUTH_STORAGE_DRIVER=postgres` is the example default and requires `DATABASE_URL`
- `AUTH_STORAGE_DRIVER=memory` is only for tests and non-durable local work
- `AUTH_STORAGE_DRIVER=auto` uses memory under `NODE_ENV=test` and PostgreSQL when `DATABASE_URL` is present
- outside tests, a missing `DATABASE_URL` fails loudly instead of falling back to memory
- run `npm run db:migrate` before using the database-backed auth path
- run `npm run db:verify:postgres` to validate connectivity, privileges, CRUD, rollback, and pool reuse

## Validation Commands

```bash
npm run supabase:start
npm run db:migrate
npm run db:role:local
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
- Execution trace: `docs/archive/root/REPOSITORY_INFRA_EXECUTION_LOG.md`

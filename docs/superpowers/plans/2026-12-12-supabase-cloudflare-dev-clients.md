# Supabase and Cloudflare development clients Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the official Supabase and Cloudflare server clients and a single local start command, without changing Okkhor auth or the `pg` query path.

**Architecture:** Server-only helpers construct `@supabase/supabase-js` from `SUPABASE_URL` plus `SUPABASE_SECRET_KEY`, and construct `cloudflare` from `CLOUDFLARE_APP_API_TOKEN`. `npm run dev:local` starts the local Supabase stack, fills those Supabase settings when they are absent, migrates, sets the local app-role password, and starts Next.js. Repositories stay on `pg`.

**Tech Stack:** Next.js 15, `@supabase/supabase-js`, `cloudflare`, Supabase CLI, Vitest.

## Global Constraints

- Sign-in stays Okkhor's own auth. Do not add `@supabase/ssr`.
- Repositories stay on `pg` and `okkhor_app`.
- Do not add a `NEXT_PUBLIC_` Supabase or Cloudflare secret.
- The app Cloudflare client reads `CLOUDFLARE_APP_API_TOKEN` only. It does not read `CLOUDFLARE_API_TOKEN`, which Doppler uses for Worker deploy and cache purge.
- `CLOUDFLARE_APP_API_TOKEN` is optional. Local playback and uploads work when it is unset.
- `anon` and `authenticated` keep no table grants.

---

### Task 1: Server client helpers

**Files:**
- Create: `src/modules/platform/infrastructure/supabase-client.ts`
- Create: `src/modules/platform/infrastructure/cloudflare-client.ts`
- Test: `tests/unit/platform/server-clients.test.ts`

**Interfaces:**
- Produces: `getSupabaseServerClient()` and `getCloudflareClient()`, each returning `{ configured: false, client: null }` or `{ configured: true, client }`.

- [ ] Write the failing helper tests.
- [ ] Run `npx vitest run tests/unit/platform/server-clients.test.ts` and confirm failure.
- [ ] Implement the helpers.
- [ ] Re-run the helper tests and confirm they pass.

### Task 2: Local start command

**Files:**
- Create: `scripts/dev-local.mjs`
- Modify: `package.json`
- Test: `tests/unit/platform/dev-local-env.test.ts`

**Interfaces:**
- Produces: `parseStatusEnv(text)` and `missingLocalSupabaseEnv(existing, status)`.

- [ ] Write the failing env-merge tests.
- [ ] Implement `scripts/dev-local.mjs` and the `dev:local` script.
- [ ] Re-run the env-merge tests.

### Task 3: Configuration and docs

**Files:**
- Modify: `.env.example`
- Modify: `docs/configuration.md`
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-12-12-supabase-cloudflare-dev-clients-design.md`

- [ ] Document `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `CLOUDFLARE_APP_API_TOKEN`.
- [ ] Document `npm run dev:local` as the short local path.
- [ ] Run typecheck, lint, the new tests, `npm test`, and `npm run docs:check`.

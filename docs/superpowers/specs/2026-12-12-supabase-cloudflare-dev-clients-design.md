# Supabase and Cloudflare development clients

**Date:** 2026-12-12
**Status:** Approved
**Author:** brainstorming session (user-directed)
**Related:** ADR-011 (application-layer authorization), [configuration.md](../../configuration.md), [database-roles-and-rls.md](../../runbooks/database-roles-and-rls.md)
**Scope:** Add the official Supabase and Cloudflare client libraries, server-only helpers, and one local start command. Sign-in stays Okkhor's own auth. Database queries stay on `pg` and the `okkhor_app` role.

---

## 1. Problem

Local development already uses Supabase Postgres and Cloudflare R2, Workers, and Stream. The app reaches Postgres with `pg` and reaches R2 and Stream with its own HTTP calls. The official client libraries are not installed, and a developer still runs several commands in order: copy env, start Supabase, migrate, set the local app-role password, then start Next.js.

The chosen change adds those libraries and a shorter local start path. It does not move sign-in to Supabase Auth, and it does not move queries onto the Supabase Data API.

## 2. Goals

1. Install `@supabase/supabase-js` and `cloudflare`, with versions pinned in the lockfile.
2. Add server-only helpers that construct each client from environment variables.
3. Add `npm run dev:local`, which starts the local Supabase stack, applies migrations, sets the local `okkhor_app` password, writes the local Supabase URL and server key into `.env.local` when those keys are absent, and starts the Next.js dev server.
4. Keep Okkhor login, cookies, and every repository on the current `pg` path.
5. Keep the secret Supabase key and the Cloudflare API token off the browser. No new `NEXT_PUBLIC_` Supabase or Cloudflare secret is added.
6. Leave `anon` and `authenticated` without table grants. The Data API stays unused by the app.

## 3. Non-goals

- Replacing Supabase Auth, or adding `@supabase/ssr`.
- Rewriting repositories from `pg` to `supabase-js`.
- Exposing tables to the browser through the anon or publishable key.
- Replacing the R2 object store, the Stream signing code, or the Worker packages. Those keep their current clients. The `cloudflare` package is the server helper for Cloudflare API calls.
- Requiring a Cloudflare API token for `npm run dev` or `npm run dev:local`. Local playback and uploads keep working when the app token is unset.
- Reusing `CLOUDFLARE_API_TOKEN` for the app client. That name is the Doppler credential for Worker deploy, cache purge, and `qa-edge.mjs`. The app client reads `CLOUDFLARE_APP_API_TOKEN` instead.
- Changing QA or production deploy, Doppler project layout, or the release process.

## 4. Design

### 4.1 Packages

The root app depends on:

- `@supabase/supabase-js` — official Supabase client.
- `cloudflare` — official TypeScript client for the Cloudflare API.

Both are imported only from server modules. The Worker packages keep `cf` and `@cloudflare/workers-types`.

### 4.2 Server helpers

`src/modules/platform/infrastructure/supabase-client.ts` creates one Supabase client when `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are both set. The client disables session persistence. If either variable is missing, the helper reports that the client is unconfigured and returns no client. It does not fall back to a publishable key.

`src/modules/platform/infrastructure/cloudflare-client.ts` creates one Cloudflare client when `CLOUDFLARE_APP_API_TOKEN` is set. The helper passes that token explicitly. It does not read `CLOUDFLARE_API_TOKEN`, so a Doppler-injected edge-admin token does not configure the app client. If the app token is missing, the helper reports that the client is unconfigured.

Neither helper is imported by a client component, a repository, or the auth service.

### 4.3 Local start command

`npm run dev:local` runs `scripts/dev-local.mjs`:

1. If `.env.local` is missing, copy `.env.example` to `.env.local`.
2. Start the local Supabase stack with the same `supabase start` exclusions as `npm run supabase:start`, unless the stack is already running.
3. Read `supabase status --output env` and, when `.env.local` does not already define them, set `SUPABASE_URL` from the local API URL and `SUPABASE_SECRET_KEY` from the local secret or service-role key printed by the CLI. Existing values in `.env.local` stay as they are.
4. Run `npm run db:migrate` and `npm run db:role:local`.
5. Start `npm run dev`.

`npm run dev` stays available for a developer who already started Supabase. Redis stays optional and is not started by `dev:local`.

### 4.4 Configuration

`.env.example` documents the new server-only variables, left blank for hosted environments:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `CLOUDFLARE_APP_API_TOKEN`

`docs/configuration.md` and the README getting-started block describe `npm run dev:local` as the short local path. The existing note that repositories use `pg` stays accurate. The docs add that the Supabase JS client is a server helper and is not the query path.

### 4.5 Tests

Unit tests cover the helpers:

- Supabase helper returns no client when either required variable is absent.
- Supabase helper creates a client when both are present, and the created client is not given a publishable key.
- Cloudflare helper returns no client when `CLOUDFLARE_APP_API_TOKEN` is absent, including when `CLOUDFLARE_API_TOKEN` is set, and creates a client when the app token is present.
- A source check confirms the new helpers are not imported from a `"use client"` module.

`npm run typecheck`, `npm run lint`, and the new unit tests must pass.

## 5. Acceptance

- `package.json` lists `@supabase/supabase-js` and `cloudflare`.
- `npm run dev:local` is the documented short path for local development.
- Auth routes, session cookies, and repository code are unchanged.
- No secret key is added to a `NEXT_PUBLIC_` variable.
- The helper tests pass.

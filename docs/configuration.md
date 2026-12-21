# Configuration Reference

## Local Environment Bootstrap

Start the local database with `npm run supabase:start` before the migrate step below. That stack is the local Supabase Postgres described in *Local Supabase stack*. Redis is optional and is started separately.

1. Copy `.env.example` to `.env.local`.
2. Set a real `AUTH_JWT_SECRET`.
3. Set `AUTH_STORAGE_DRIVER=postgres` (the example default) for durable work; use `memory` only for non-durable local work.
4. Set `CONTENT_STORAGE_DRIVER=postgres` (the example default) for durable content; use `memory` only for non-durable local work.
5. Set `VERIFICATION_STORAGE_DRIVER=postgres` (the example default) for durable scholar-verification applications; use `memory` only for non-durable local work.
6. Set `COMMUNITY_STORAGE_DRIVER=postgres` (the example default) for durable community threads and replies; use `memory` only for non-durable local work.
7. Set `SEARCH_STORAGE_DRIVER=postgres` (the example default) for durable discovery search; use `memory` only for non-durable local work.
8. Set `LIBRARY_STORAGE_DRIVER=postgres` (the example default) for durable per-member saved items ("My Library"); use `memory` only for non-durable local work.
9. Set `SESSIONS_STORAGE_DRIVER=postgres` (the example default) for durable journal-club sessions and RSVPs (`/sessions`); use `memory` only for non-durable local work.
10. Set `NOTIFICATIONS_STORAGE_DRIVER=postgres` (the example default) for durable member notifications (the `/notifications` inbox); use `memory` only for non-durable local work.
11. AI summarization is optional locally. Leave `AI_SUMMARY_DRIVER=auto` and set `OPENROUTER_API_KEY` (preferred) or `GEMINI_API_KEY` to exercise a live provider, or set `AI_SUMMARY_DRIVER=fake` to run the deterministic offline provider. Without a key, `auto` returns `AI_UNAVAILABLE` (503) when a submit tries to summarize.
12. Set `DATABASE_URL` to the local Supabase stack — the least-privilege `okkhor_app` role — and `MIGRATION_DATABASE_URL` to the owner (`postgres`) role, so local dev enforces RLS exactly as QA/Prod do (see *Local Supabase stack* below).
13. Run `npm run db:migrate`, then `npm run db:role:local` (once, to set the local app-role password), before `npm run dev`.
14. Optionally run `npm run db:seed:content` to insert illustrative research items into `content_items`.
15. Redis is optional. To exercise the Redis path locally, start it (see below) and leave `EPHEMERAL_STORAGE_DRIVER=auto` with `REDIS_URL` set. Without `REDIS_URL` the application falls back to in-memory ephemeral state.
16. Notification delivery (your password-reset code, and moderation/report/session outcomes to the inbox) is optional locally. Leave `NOTIFICATION_CHANNEL_DRIVER=auto`: outside production with no gateway configured it resolves to the `log` channel, which prints the message to the server log so you can complete a reset without SMS/email. Set `sms`/`email` (or `sms+email`) plus the matching `NOTIFICATION_*_WEBHOOK_URL` to exercise a real gateway (see the notification variables below).
17. Media ingestion (the `/admin/upload` surface) is optional locally. Set `MEDIA_STORAGE_DRIVER=postgres` (the example default) for durable batch metadata and leave `MEDIA_OBJECT_DRIVER=auto`: outside tests, with no R2 configuration, `auto` resolves to the in-memory object store, whose objects are not storable, so the upload workbench reports that object storage is unconfigured rather than faking an upload. Set the `R2_*` variables (see below) to exercise real direct-to-storage uploads against Cloudflare R2. `npm run dev:doppler` reaches R2 with no extra flags: the shared Doppler `dev` config carries QA-scoped R2 values (`MEDIA_OBJECT_DRIVER=r2`, bucket `okkhor-media-qa`, never the production `okkhor-media`).
18. Set `SETTINGS_STORAGE_DRIVER=postgres` (the example default) for durable member account preferences (the `/settings` page); use `memory` only for non-durable local work.
19. Set `FEEDBACK_STORAGE_DRIVER=postgres` (the example default) for durable member feedback submissions (the `/feedback` page); use `memory` only for non-durable local work.
20. Set `CURRICULUM_STORAGE_DRIVER=postgres` (the example default) for durable curriculum units (the `/admin/curriculum` console); use `memory` only for non-durable local work.
21. Set `PAYMENTS_STORAGE_DRIVER=postgres` (the example default) for durable revenue entries (the `/admin/payments` console); use `memory` only for non-durable local work.
22. Set `VIDEO_STORAGE_DRIVER=postgres` (the example default) for durable video productions (the `/admin/video` studio); use `memory` only for non-durable local work.
23. Set `COMMUNICATIONS_STORAGE_DRIVER=postgres` (the example default) for durable announcements (the `/admin/communications` Broadcast Center); use `memory` only for non-durable local work. Publishing really fans out notifications, so the notification channel (step 16) governs delivery.
24. Set `OPERATIONAL_CALENDAR_STORAGE_DRIVER=postgres` (the example default) for durable operational-calendar events and recorded preparation actions (the `/api/operational-calendar/**` API); use `memory` only for non-durable local work.

### Running with Doppler

`doppler.yaml` pins the `okkhor` project's `dev` config, so `npm run dev:doppler` starts the dev
server with the shared secrets injected. The launcher (`scripts/dev-doppler.mjs`) makes `.env.local`
win: it loads the local file, seeds those values into the child environment, and asks Doppler to
preserve exactly those keys (`--preserve-env`). Without this, `doppler run` injects the shared config
*before* Next.js boots, and Next.js never overrides an already-set value from `.env.local` — so a
blank shared secret would silently shadow the local one. `.env.local` therefore overrides Doppler
key-by-key, and Doppler supplies every key the local file leaves out.

## Local Supabase stack (PostgreSQL, Auth, API)

The local database is the **Supabase CLI stack** (`supabase/config.jsonc`) — Supabase-managed
Postgres 17 plus the local API (Kong/PostgREST), Auth, Studio and Mailpit sidecars. Ports are
remapped to `643xx` so they never clash with another local Supabase project.

- start: `npm run supabase:start`
- stop: `npm run supabase:stop`

The database listens on `127.0.0.1:64322` (database `postgres`; owner user `postgres`, password
`postgres`). The other remapped ports are API `64321`, Studio `64323`, and Mailpit / local SMTP
`64324`.

The app follows the deployed two-role model (`ADR-011`): the `DATABASE_URL` example authenticates as
the least-privilege, `NOBYPASSRLS` `okkhor_app` role — created by the migrations — while
`MIGRATION_DATABASE_URL` is the owner (`postgres`) used by DDL and privileged test fixtures. Run
`npm run db:role:local` once after `npm run db:migrate` to set the local `okkhor_app` password, so
local dev exercises the same RLS path as `stg`/`prd`.

The schema lives in `supabase/migrations` and is applied with the Supabase CLI — `npm run db:migrate`
wraps `supabase db push --remote=<url>`, which works against any Postgres URL (this database, CI's
vanilla `postgres:17-alpine`, the self-hosted stack, and the hosted projects alike) and records what
it ran in `supabase_migrations.schema_migrations`. The legacy `node-pg-migrate` tool and its
`public.schema_migrations` ledger are retired. A new `public` table therefore requires an explicit
`GRANT`; `auto_expose_new_tables` is set to `false` locally (`supabase/config.jsonc`) so the Supabase
default-privileges trap cannot recur in dev (and it is not relied on in `stg`/`prd`, where the
baseline migration already revokes the API-role default privileges).

### Supabase is used as PostgreSQL only

The application treats Supabase as its **PostgreSQL host** — nothing more. Every module reads the
database over the standard `pg` driver through the single `DATABASE_URL` connection string
(`MIGRATION_DATABASE_URL` for DDL), and no repository imports the Supabase JS client or PostgREST.
Supabase **Auth**, **PostgREST**, **Storage** and **Realtime** are deliberately unused: identity is
a first-class in-app module (email-first, custom sessions), authorization lives in the application
layer (`ADR-011`) with RLS as defence-in-depth, and the runtime connects as the `okkhor_app` role
while migrations use the owner role. So "moving to Supabase" is an environment change only — point
`DATABASE_URL` (and `MIGRATION_DATABASE_URL`) at the hosted instance and set `DB_SSL=true`; no
repository code changes.

### Integration tests provision their own database

`npm run test:postgres` does **not** run against the local Supabase stack. It starts a throwaway
`postgres:17-alpine` container on a loopback port, applies the same `supabase/migrations` through the
same applier (`scripts/db-migrate.mjs`), runs `tests/postgres` against it, and removes the container
on the way out — including when the suite fails. It reads `.env.local` only to inherit unrelated
variables; its `DATABASE_URL` is deliberately replaced. The wrapper lives in
`scripts/test-postgres-ephemeral.mjs`.

This makes the command mean the same thing locally and in CI, where the isolation has always come
from a disposable service container (`.github/workflows/ci.yml`) rather than from the tests. Three
consequences are worth knowing:

- The dev database is never a candidate target, so the suite cannot leave fixture users behind in it.
- The suite runs as the least-privilege `okkhor_app` role locally **and** in CI. A test that needs
  owner rights must connect with `MIGRATION_DATABASE_URL` rather than the shared runtime pool.
- Docker must be running. The wrapper refuses to fall back to `DATABASE_URL` — falling back is the
  behaviour it exists to prevent.

It does not use a sibling database inside the local Supabase stack because
`supabase/migrations/20261207100122_okkhor_baseline.sql` installs `pg_cron` whenever the extension is
available, and pg_cron only installs in the database named by `cron.database_name` — a
`postmaster`-context GUC that cannot be overridden per database. A vanilla container has no pg_cron,
so the migration's availability guard skips it and the full migration set applies. A run that is
killed outright can leave its container behind; clear those with
`docker rm -f $(docker ps -aq --filter label=okkhor.test-ephemeral)`.

### Other PostgreSQL hosts

The local Supabase stack above is the default development database. The application and the
`tests/postgres` suite are `DATABASE_URL`-agnostic, so they can also run against any other PG 17
host (for example a plain Docker Postgres container) by pointing `DATABASE_URL` at it — no code or
test change is needed.

## Local Redis

`infrastructure/docker-compose.yml` provisions a local Redis instance that matches the `REDIS_URL`
example below. It is optional: the application runs without it.

- start: `docker compose -f infrastructure/docker-compose.yml up -d redis`
- stop: `docker compose -f infrastructure/docker-compose.yml down`

The instance listens on `localhost:6380` (container port `6379`, remapped on the host so it never clashes with another local Redis). Persistence is deliberately disabled (no RDB snapshots, no AOF), because Redis holds cache and ephemeral state only and is never the source of truth (`ADR-005`).

## Ephemeral State

Ephemeral state is reached through one boundary in `src/modules/platform/infrastructure/ephemeral-store.ts`. Every key class it serves is short-lived, reconstructible, or safe to drop, and losing the store must degrade behaviour rather than lose data.

Key convention: every key is namespaced `okkhor:<class>:<name>[:<hashed-identifier>]`. Identifiers that could carry personal data, such as a client address, are hashed before they reach a key so raw values never appear in the keyspace or in logs.

| Key class | Namespace | TTL | Invalidation |
| --- | --- | --- | --- |
| Auth rate-limit counter (login) | `okkhor:ratelimit:auth:login:<hash>` | `300s` | automatic expiry; window budget is `10` attempts |
| Auth rate-limit counter (register) | `okkhor:ratelimit:auth:register:<hash>` | `3600s` | automatic expiry; window budget is `5` attempts |
| Auth rate-limit counter (password reset) | `okkhor:ratelimit:auth:password-reset:<hash>` | `3600s` | automatic expiry; window budget is `5` attempts |
| Auth rate-limit counter (password reset confirm) | `okkhor:ratelimit:auth:password-reset-confirm:<hash>` | `900s` | automatic expiry; window budget is `10` attempts; the window matches the reset-code lifetime (`PASSWORD_RESET_MAX_AGE_SECONDS`) |

TTL defaults are set on first write and are never extended on later writes, so a counter window always closes a fixed interval after it started. No manual invalidation is required; every key class expires on its own and is safe to lose at any time.

## Variables

### `AUTH_JWT_SECRET`

- required for non-demo environments
- signs access and refresh tokens

### `AUTH_JWT_ISSUER`

- the `iss` claim every minted JWT carries and every verify path asserts (`getAuthIssuer`, backend-audit F-4)
- default: `okkhor`; set a distinct value only when a deployment is one authority among several that share the signing secret — a token whose `iss` names a different authority is then refused with `AUTH_TOKEN_INVALID` (401) instead of being accepted as ours
- optional and not listed in `.env.example`: the platform default is correct for the single-service deployment, so set it in Doppler only to override
- an **absent** `iss` is accepted, so a token minted before the binding shipped keeps working until it expires (the same absent-tolerant contract the access-token `aud` read follows); a present `iss` must match exactly
- the access token's `aud` is a **domain** audience (`member`/`staff`), not a JWT service audience; a present `aud` outside that closed set is rejected

### `ADMIN_TOTP_BYPASS`

- development-only switch that skips the admin authenticator step-up: with a valid password an administrator is signed in directly, so a local session needs no paired device
- honored only when `NODE_ENV` is not `production` (`isAdminTotpBypassEnabled`); production ignores it entirely, so a leaked local env file can never weaken a deployed instance
- truthy values: `1`, `true`, `yes`, `on` (case-insensitive); anything else — or unset — keeps the mandatory factor
- when it fires, the sign-in is audited as `totp_bypass` (after `password_ok`) so the trail records that no code was requested
- the flag **never** applies to the owner: an owner sign-in always requires the second factor, whatever this is set to
- the shared Doppler `dev` config sets it to `true`; `stg`/`prd` leave it blank

### `AUTH_OWNER_ACCESS_TTL_SECONDS`

- the owner's access-token lifetime in seconds (`OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS`); default `600`
- members and admins stay on the fixed 900-second `ACCESS_TOKEN_MAX_AGE_SECONDS`

### `AUTH_OWNER_REFRESH_TTL_SECONDS`

- the owner's refresh-token lifetime in seconds (`OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS`); default `43200`
- members and admins stay on the fixed 604800-second `REFRESH_TOKEN_MAX_AGE_SECONDS`

### `AUTH_MAX_ACTIVE_SESSIONS_OWNER`

- the number of concurrent session families an owner may hold (`MAX_ACTIVE_SESSIONS_OWNER`); default `2`
- `AUTH_MAX_ACTIVE_SESSIONS_ADMIN` stays `5` and the member `AUTH_MAX_ACTIVE_SESSIONS` stays `10`

### `AUTH_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `PASSWORD_BREACH_DRIVER`

- supported values: `local`, `hibp`
- selects the breached-password check the identity module runs on `registerUser`, `confirmPasswordReset`, and `changePassword`
- `local` (the default; any other value falls back to `local`) uses only the bundled offline denylist — a roughly 10,000-entry common/breached-password set normalized with NFKC + lowercase
- `hibp` additionally queries the Pwned Passwords range API (`https://api.pwnedpasswords.com/range/`) with k-anonymity: only the first 5 hex characters of `SHA-1(password)` leave the server and the remaining suffix is matched locally
- the online layer is fail-open — a timeout (2.5 s, `AbortController`), a network error, or a non-2xx response accepts the password and logs `[security] password_breach_check_failed`; the offline denylist has already run
- a refused password returns HTTP 400 with code `AUTH_PASSWORD_BREACHED`; the trusted `provisionUser`/seed path is not checked

### `CONTENT_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `content` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `VERIFICATION_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `verification` module's repository only; it is independent of `AUTH_STORAGE_DRIVER` and `CONTENT_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `COMMUNITY_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `community` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, and `VERIFICATION_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `SEARCH_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `search` module's read-only repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, and `COMMUNITY_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository (which projects the content and community memory stores) and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `LIBRARY_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `library` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, and `SEARCH_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `NOTIFICATIONS_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `notifications` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, and `LIBRARY_STORAGE_DRIVER`, and `SESSIONS_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `SESSIONS_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `sessions` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, and `MEDIA_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`

### `MEDIA_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `media` module's batch/asset metadata repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, and `SESSIONS_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- this selects the workflow metadata store only; the object bytes are selected separately by `MEDIA_OBJECT_DRIVER`

### `SETTINGS_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `settings` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, and `MEDIA_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the member account-preferences store only (`/settings`); it stores no avatar and no credentials

### `FEEDBACK_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `feedback` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, `MEDIA_STORAGE_DRIVER`, and `SETTINGS_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the member feedback-submission store only (`/feedback`); a submission is private to its author and no queue consumes it yet

### `CURRICULUM_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `curriculum` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, `MEDIA_STORAGE_DRIVER`, `SETTINGS_STORAGE_DRIVER`, and `FEEDBACK_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the curriculum-unit store only (`/admin/curriculum`); curation is administrator-only and the units carry no personal data

### `PAYMENTS_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `payments` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, `MEDIA_STORAGE_DRIVER`, `SETTINGS_STORAGE_DRIVER`, `FEEDBACK_STORAGE_DRIVER`, and `CURRICULUM_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the revenue-entry store only (`/admin/payments`); ledger administration is administrator-only and the entries carry no personal data

### `VIDEO_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `video` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, `MEDIA_STORAGE_DRIVER`, `SETTINGS_STORAGE_DRIVER`, `FEEDBACK_STORAGE_DRIVER`, `CURRICULUM_STORAGE_DRIVER`, and `PAYMENTS_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the video-production store only (`/admin/video`); studio administration is administrator-only and the productions carry no personal data

### `COMMUNICATIONS_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `communications` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, `MEDIA_STORAGE_DRIVER`, `SETTINGS_STORAGE_DRIVER`, `FEEDBACK_STORAGE_DRIVER`, `CURRICULUM_STORAGE_DRIVER`, `PAYMENTS_STORAGE_DRIVER`, and `VIDEO_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the announcement store only (`/admin/communications`); Broadcast Center administration is administrator-only and announcements carry no credential and no personal data. Publishing fans out through the `notifications` module, so notification delivery is governed by the notification channel variables above

### `OPERATIONAL_CALENDAR_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `postgres`
- selects the `operational-calendar` module's repository only; it is independent of `AUTH_STORAGE_DRIVER`, `CONTENT_STORAGE_DRIVER`, `VERIFICATION_STORAGE_DRIVER`, `COMMUNITY_STORAGE_DRIVER`, `SEARCH_STORAGE_DRIVER`, `LIBRARY_STORAGE_DRIVER`, `NOTIFICATIONS_STORAGE_DRIVER`, `SESSIONS_STORAGE_DRIVER`, `MEDIA_STORAGE_DRIVER`, `SETTINGS_STORAGE_DRIVER`, `FEEDBACK_STORAGE_DRIVER`, `CURRICULUM_STORAGE_DRIVER`, `PAYMENTS_STORAGE_DRIVER`, `VIDEO_STORAGE_DRIVER`, and `COMMUNICATIONS_STORAGE_DRIVER`
- `postgres` forces the PostgreSQL repository and requires `DATABASE_URL`; this is the example default
- `memory` forces the in-memory repository and is only valid for local, non-durable work and tests
- `auto` uses `memory` when `NODE_ENV=test`, and PostgreSQL when `DATABASE_URL` is present
- outside tests, `auto` or `postgres` without a `DATABASE_URL` fails loudly instead of falling back to `memory`
- it selects the operational-calendar event store and its recorded preparation actions only (`/api/operational-calendar/**`); calendar administration is administrator-only, entries carry no personal data (region is geographical only), and a recorded action is a human-confirmed, reversible record — the platform does not itself warm a cache, warm a manifest, or reduce jobs

### `MEDIA_OBJECT_DRIVER`

- supported values: `auto`, `memory`, `r2`
- selects the `media` module's object store — where the uploaded **bytes** live — independently of `MEDIA_STORAGE_DRIVER`
- `memory` forces the in-memory object store, whose presigned URLs are `memory://…` and not actually storable: an upload attempted against it is reported as unconfigured rather than faked (valid for local work and tests)
- `r2` forces the Cloudflare R2 (S3-compatible) store and requires a complete R2 configuration (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`); when incomplete the selector fails loudly
- `auto` (the default) uses `memory` when `NODE_ENV=test` or when no complete R2 configuration is present, and R2 otherwise
- the R2 driver is the platform's first **outbound-network** object store: it signs a `HEAD` (to verify an upload) and a `DELETE` (to remove an object); the file bytes never pass through the application

### `MEDIA_MAX_UPLOAD_BYTES`

- the per-file size ceiling the ingestion workbench enforces; a declared file above it is rejected with `MEDIA_VALIDATION_FAILED` (400)
- default: `2147483648` (2 GiB), matching the size the workbench advertises

### `MEDIA_UPLOAD_URL_TTL_SECONDS`

- how long a presigned upload ticket stays valid
- default: `900` (15 minutes)

### `R2_ACCOUNT_ID`

- the Cloudflare account id whose R2 endpoint the `r2` object driver signs against
- when any of the required R2 values is missing, the complete set does not resolve, so `MEDIA_OBJECT_DRIVER=auto` falls back to the memory store and `MEDIA_OBJECT_DRIVER=r2` fails loudly

### `R2_ACCESS_KEY_ID`

- the R2 (S3-compatible) access key id used to sign presigned upload URLs and the `HEAD`/`DELETE` calls

### `R2_SECRET_ACCESS_KEY`

- the R2 secret access key paired with `R2_ACCESS_KEY_ID`; server-side only, never sent to the browser
- the browser receives only the short-lived, single-purpose presigned URL, never these credentials

### `R2_BUCKET`

- the name of the R2 bucket the objects are written to

### `R2_PUBLIC_BASE_URL`

- optional: the public/CDN base URL when the bucket is fronted for public delivery
- when set, a trailing slash is trimmed; when unset, the object store reports no public URL (delivery remains deferred — see [media-ingestion-slice.md](architecture/media-ingestion-slice.md) §4)

### `MEDIA_CDN_BASE_URL`

- optional: the Cloudflare edge host that fronts the R2 bucket for **paid video** (e.g. `https://media.okkhor.io`)
- set together with `MEDIA_CDN_TOKEN_SECRET` to have the HLS broker sign each variant/segment URI onto
  the edge instead of the R2 S3 origin; a trailing slash is trimmed
- unset (or set without the secret) falls back to direct presigned R2 GETs — the local/CI default
- the host is added to the CSP `media-src`/`connect-src` allow-list so the player can fetch from it
- the edge must validate the token before reading R2 — see [media-delivery-hardening.md](security/media-delivery-hardening.md)

### `MEDIA_CDN_TOKEN_SECRET`

- optional: the shared HMAC secret the broker signs HLS delivery tokens with and the edge verifies
- the token is `base64url(HMAC-SHA256(secret, "<key>\n<expires>\n<viewer>"))`; required for `MEDIA_CDN_BASE_URL` to take effect
- `viewer` is `""` for unbound (free) delivery and `"<userId>:<deviceId>"` for a members-only title, so a copied segment URL is only valid for the device holding the matching signed viewer cookie (`M8`)

### `MEDIA_VIEWER_COOKIE_DOMAIN`

- optional: the registrable domain the signed `okkhor_media` viewer cookie is scoped to, so the player's credentialed segment fetches to the media host carry it (e.g. `.okkhor.io` when the app is on `okkhor.io` and bytes come from `media.okkhor.io`)
- only meaningful with `MEDIA_CDN_BASE_URL`/`MEDIA_CDN_TOKEN_SECRET` set; leave blank on a single-host deployment, where the cookie is host-only
- see [media-delivery-hardening.md](security/media-delivery-hardening.md) for the viewer-binding contract

### `CLOUDFLARE_ACCOUNT_ID`

- the Cloudflare account id that scopes the Stream API

### `CLOUDFLARE_ZONE_ID`

- the Cloudflare zone id for `okkhor.io`; the `cf` CLI and the Rulesets API read it to scope the
  zone-level Cache Rules commands; distinct from `CLOUDFLARE_ACCOUNT_ID`, which scopes the Stream API

### `CLOUDFLARE_STREAM_API_TOKEN`

- the server-side Stream API token (upload + read); never shipped to the browser

### `CLOUDFLARE_STREAM_SIGNING_KEY_ID`

- the `kid` of the Stream signing key

### `CLOUDFLARE_STREAM_SIGNING_KEY`

- the PKCS#8 RSA private key (PEM) the playback tokens are signed with

### `CLOUDFLARE_STREAM_CUSTOMER_CODE`

- the Stream customer code (`customer-<code>.cloudflarestream.com`)

### `CLOUDFLARE_STREAM_WEBHOOK_SECRET`

- the shared secret the `video.ready` webhook signature is verified with
- the Stream lane is dark unless the whole set resolves (`resolveStreamConfig`); the signing key and key
  id come from `POST /accounts/{account_id}/stream/keys`

### `CSP_MODE`

- controls the Content-Security-Policy the edge middleware attaches to every document response:
  `off` (emit nothing), `report-only` (emit `Content-Security-Policy-Report-Only`, block nothing), or
  `enforce` (emit `Content-Security-Policy`, block violations)
- default: `report-only`; any other value falls back to `report-only`
- the policy is nonce-based (`script-src 'self' 'nonce-…' 'strict-dynamic'`) and reports violations
  to `POST /api/csp-report`
- the media origins in the policy come from `R2_PUBLIC_BASE_URL` and `MEDIA_CDN_BASE_URL` (plus the QA
  media host `https://media-qa.okkhor.io`) and the R2 S3 endpoint from `R2_ACCOUNT_ID`
- promote to `enforce` only after `/api/csp-report` shows a clean report for the full navigation set

### Page-edge Worker (Phase 4)

The `workers/page-edge/` Worker is a separate package with its own bindings
(`workers/page-edge/cloudflare.config.ts`); the Node app does not read these. It serves the raw
delivery artifact out of the same R2 bucket Next writes through its cache handler.

- `PAGE_BUCKET` — the R2 binding that holds the `cache/delivery/` artifacts
- `CSP_MODE` — shared with the origin (above); the Worker emits the same policy string with a fresh
  per-request nonce
- `CSP_ORIGINS` — the additional origins the Worker's policy allows, comma-separated
- `SESSION_COOKIE_NAME` — the session cookie the Worker checks for **presence** only, to route
  signed-in visitors past the cache (never validated at the edge)
- `HOME_PATH` — the path `/`'s signed-in landing route redirects to
- `MEMBER_TOPICS_PATH` — the members-only topics path the Worker gates by cookie presence

### `MEMBERSHIP_PAYMENT_PROVIDER`

- supported values: `bkash` (default), `sslcommerz`, `stripe`
- `bkash` uses bKash Tokenized Checkout and requires `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`
- bKash returns the customer to `GET /api/payments/webhooks/bkash?paymentID=…&status=…`; the route executes/queries the payment with bKash (the query string is never trusted), applies it, and redirects to `/account/welcome?status=success` (confirmed) or `/account/plan?status=failed|cancelled`

### `BKASH_BASE_URL`

- default (blank): sandbox `https://tokenized.sandbox.bka.sh/v1.2.0-beta`
- production: `https://tokenized.pay.bka.sh/v1.2.0-beta` with live merchant credentials
- `prd` currently uses the **sandbox** base URL and the public **sandbox** bKash credentials as a temporary placeholder (so the Doppler drift check passes and the app can boot). At go-live, set `BKASH_BASE_URL` to the production URL and replace `BKASH_USERNAME`/`BKASH_PASSWORD`/`BKASH_APP_KEY`/`BKASH_APP_SECRET` with the live merchant credentials from bKash PGW onboarding before accepting real payments.

### `AI_SUMMARY_DRIVER`

- supported values: `auto`, `fake`, `openrouter`, `gemini`
- selects the `summarization` module's provider (there is no repository or store)
- `fake` forces the deterministic offline provider (no network); useful for local work and tests
- `openrouter` forces the OpenRouter provider and requires `OPENROUTER_API_KEY`
- `gemini` forces the Google Gemini provider and requires `GEMINI_API_KEY`
- `auto` (the default) uses `fake` when `NODE_ENV=test`, `openrouter` when `OPENROUTER_API_KEY` is present, then `gemini` when `GEMINI_API_KEY` is present, and otherwise fails with `AI_UNAVAILABLE` (503) when a submit tries to summarize
- independent of the storage drivers above; only scholars/admins can trigger a summarization call (on submit)

### `OPENROUTER_API_KEY`

- the OpenRouter API key (https://openrouter.ai/keys) used by the `openrouter` provider; preferred over Gemini under `auto`
- read in `src/modules/summarization/infrastructure/openrouter-summary-provider.ts`, `summarization-config.ts`, and reported (set / not set only) on `/admin/ai`

### `OPENROUTER_MODEL`

- the OpenRouter model slug; must support structured outputs (`response_format: json_schema`)
- default: `google/gemini-3.1-flash-lite`

### `GEMINI_API_KEY`

- the Google Gemini API key used by the `gemini` provider
- read in `src/modules/summarization/infrastructure/gemini-summary-provider.ts` (to call the API), in `src/modules/summarization/domain/summarization-config.ts` (`auto` provider resolution), and by the read-only `/admin/ai` surface (to report whether it is set, never its value)
- when unset, `AI_SUMMARY_DRIVER=auto` returns `AI_UNAVAILABLE` (503) for a submit that needs a summary

### `GEMINI_MODEL`

- the Gemini model id passed to `generateContent`
- default: `gemini-2.0-flash`

### `AI_SUMMARY_TIMEOUT_MS`

- how long a single summarization call may run before it is aborted
- default: `15000`
- an aborted or failed call surfaces as `AI_SUMMARY_FAILED` (502) and the submit is rejected

### `DATABASE_URL`

- PostgreSQL connection string for migrations and runtime queries
- local example (Supabase CLI stack): `postgres://okkhor_app:okkhor_app@127.0.0.1:64322/postgres`

### `DB_POOL_MAX`

- maximum PostgreSQL connections per application process
- default: `10`

### `DB_POOL_IDLE_TIMEOUT_MS`

- how long idle pooled connections stay open
- default: `10000`

### `DB_POOL_CONNECTION_TIMEOUT_MS`

- maximum wait time for opening a new PostgreSQL connection
- default: `5000`

### `DB_POOL_MAX_USES`

- maximum reuse count per connection before recycling
- default: `7500`

### `DB_STATEMENT_TIMEOUT_MS`

- how long a single statement may run on the application pool before it is aborted by the server
- default: `15000`

### `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS`

- how long a connection may sit idle inside an open transaction before the server terminates it
- default: `15000`
- the application role (`okkhor_app`) also carries `statement_timeout` and
  `idle_in_transaction_session_timeout` set at the role level; see
  [runbooks/database-roles-and-rls.md](runbooks/database-roles-and-rls.md)

### `EPHEMERAL_STORAGE_DRIVER`

- supported values: `auto`, `memory`, `redis`
- `redis` forces the Redis-backed ephemeral store and requires `REDIS_URL`
- `memory` forces the in-memory ephemeral store; state is process-local and not shared across instances
- `auto` (the default) uses `memory` when `NODE_ENV=test`, Redis when `REDIS_URL` is present, and `memory` otherwise
- Redis is optional: the application runs with or without it, and falls back to `memory` when `REDIS_URL` is unset

### `REDIS_URL`

- Redis connection string for the ephemeral store (cache, rate-limit counters, and short-lived state)
- local example: `redis://localhost:6380`
- never the source of truth; unset it to run without Redis

### `NOTIFICATION_CHANNEL_DRIVER`

- supported values: `auto`, `log`, `sms`, `email`, `sms+email`
- selects the notification channels the application delivers through (password reset in `identity`, and moderation/report outcomes in `notifications`)
- `log` forces the dev/test channel, which records the message and never makes a network call
- locally (`auto` with no gateway configured) this is where verification and sign-in codes go: they are printed to the dev-server output as `[notification:log] <recipient> :: <message>` (e.g. `… :: Your Okkhor sign-in code is 081569.`). Read them there — they are **not** delivered to Mailpit. Mailpit (`64324`) captures only the emails the Supabase Auth sidecar (GoTrue) sends, never the application's notification layer.
- `sms` / `email` / `sms+email` force that exact set and require the matching `NOTIFICATION_*_WEBHOOK_URL`
- `auto` (the default) resolves to `log` when `NODE_ENV=test`, and otherwise to every channel whose gateway URL is configured (`sms`, `email`, or both); outside production with nothing configured it falls back to `log`, and in production with nothing configured it resolves to no channels (a send fails and is swallowed into the neutral response — see [api-contracts.md](architecture/api-contracts.md) §4.6)
- the selector mirrors `AI_SUMMARY_DRIVER` ([data-models.md](architecture/data-models.md) §5.11)

### `NOTIFICATION_SMS_WEBHOOK_URL`

- the HTTPS gateway the `sms` channel POSTs to
- when unset, `auto` does not select the `sms` channel

### `NOTIFICATION_SMS_API_KEY`

- bearer credential sent as `Authorization: Bearer …` to the SMS gateway

### `NOTIFICATION_SMS_SENDER`

- sender id/name presented in the SMS gateway request body

### `NOTIFICATION_SMS_TIMEOUT_MS`

- how long a single SMS send may run before it is aborted
- default: `10000`

### `NOTIFICATION_EMAIL_WEBHOOK_URL`

- the HTTPS gateway the `email` channel POSTs to
- the request body is `{ to, from, subject, text, body }`, which matches the Resend API; okkhor uses `https://api.resend.com/emails`
- when unset, `auto` does not select the `email` channel; the channel also skips a recipient with no email on file

### `NOTIFICATION_EMAIL_API_KEY`

- bearer credential sent as `Authorization: Bearer …` to the email gateway

### `NOTIFICATION_EMAIL_FROM`

- the `From` address presented in the email gateway request body

### `NOTIFICATION_EMAIL_TIMEOUT_MS`

- how long a single email send may run before it is aborted
- default: `10000`

### `NOTIFICATION_DELIVERY_WEBHOOK_SECRET`

- the shared HMAC-SHA256 secret the outbound gateway signs its **bounce/complaint** callback with
- the callback (`POST /api/notifications/webhooks/delivery`) carries the hex digest in the
  `x-okkhorsignature` header (a leading `sha256=` is accepted); the endpoint reads the **raw** body
  and verifies the signature over those exact bytes before it trusts the payload
  ([notifications-slice.md](architecture/notifications-slice.md) §6.7, §7)
- when unset the ingest endpoint **fails closed** with `401 NOTIFICATION_SIGNATURE_INVALID`, so a blank
  value is a valid "no inbound bounce callback configured yet" state in any environment
- a verified event records a suppression, and the fan-out then skips that destination, so a
  known-bad contact point is never messaged again ([notifications-slice.md](architecture/notifications-slice.md) §9.2)

### Notification categories & member preferences (WP3)

The Account & Identity Hub's Notifications work package
([account-identity-hub-design.md](archive/superpowers/specs/2026-12-05-account-identity-hub-design.md) §5)
added notification **categories** and per-category **member preferences**. These are data/behaviour,
not new environment variables — **no new migration variable is required**: the `notifications.category`
column, its index, and the five `member_preferences.notify_*` columns all shipped in
`20261205160000_account_identity_hub.cjs` (see
[notifications-slice.md](architecture/notifications-slice.md) §16).

**Categories** (`NotificationCategory`, derived from the notification's `type` by the single
`categoryForType` mapping):

| Category | Transactional? | Muted by |
| --- | --- | --- |
| `security` | **yes — never muted** (`D9`) | nothing |
| `membership` | no | `notifyMembership` |
| `content` | no | `notifyContent` |
| `community` | no | `notifyCommunity` |
| `sessions` | no | `notifySessions` |
| `announcement` | yes — operator-authored, never muted | nothing |

**Member preferences** (each on `member_preferences`, `boolean not null default true`, edited through
`PATCH /api/settings`):

| Column | TS field | Default | Consulted? |
| --- | --- | --- | --- |
| `notify_security` | `notifySecurity` | `true` | never (security is transactional) |
| `notify_membership` | `notifyMembership` | `true` | yes |
| `notify_content` | `notifyContent` | `true` | yes |
| `notify_community` | `notifyCommunity` | `true` | yes |
| `notify_sessions` | `notifySessions` | `true` | yes |

Each toggle is compared `=== false`, so an absent field fails **open**, and the delivery gate
(`app/api/notification-preferences.ts`) fails open on a preferences-read error. `systemPush` and
`emailDispatch` continue to apply to every category as before.

**Expiry reminder window.** `EXPIRY_REMINDER_DAYS` (a constant in
`app/api/membership/notify-producers.ts`, **default `3`**) sets how many days before access ends the
daily `membership-expiring` job reminds a member. It is **not** an environment variable; change the
constant to tune it. The job is the **in-process** recurring runner (`OPERATIONAL_SCHEDULER_ENABLED`
gates it), not pg_cron.

### `OPERATIONAL_SCHEDULER_ENABLED`

- supported values: anything other than the literal string `false` enables the scheduler; the literal `false` disables it
- gates the in-repo `ADR-008` recurring-job runner started from `instrumentation.ts` once per server boot
- when disabled, no recurring job is registered and no timer is created — the weekly-roundups digest producer is simply never called
- the runner only ever reaches the composition root (`app/scheduler/**`); it warms no cache, warms no manifest, and reduces no jobs — it triggers the opt-in weekly digest producer ([weekly-roundups-slice.md](architecture/weekly-roundups-slice.md), [operational-calendar.md](architecture/operational-calendar.md) §7)
- the start is also skipped during the production build phase and when `NEXT_RUNTIME` is not `nodejs` (so the edge compilation never pulls the Node-only producer graph); there is no separate variable for those — they are runtime phases, not configuration
- default: unset (enabled)

### `NEXT_PUBLIC_SITE_URL`

- the absolute site origin used to resolve relative metadata URLs (the Open Graph and Twitter card image)
- public by design: the `NEXT_PUBLIC_` prefix inlines it at build time, and it is a canonical origin rather than a secret
- when unset, metadata resolves against `http://localhost:3000` and the Open Graph image points there
- default: `http://localhost:3000`

## Production (Docker Compose)

Production runs `infrastructure/docker-compose.prod.yml` with `.env.production` (mode 600, never
committed). The app runs a single replica because `OPERATIONAL_SCHEDULER_ENABLED=true` starts the
in-process ADR-008 scheduler. Caddy terminates TLS and reaches `app:3000` over the Compose network;
`app` publishes no host port. The daily off-site database backup runs as a **systemd timer on the
VPS** (`infrastructure/install-backup-timer.sh`) — see `docs/runbooks/backup-restore.md`.

## Migration Operations

Migrations are **forward-only** — `supabase/migrations` is applied with the Supabase CLI
(`npm run db:migrate` wraps `supabase db push --remote=<url>`), and there is no `down`/`redo`.

- apply pending migrations: `npm run db:migrate`
- preview what would be applied (no writes): `npm run db:migrate:dry`
- list local vs remote migration history: `npm run db:migrate:list`
- create a new migration: `npm run db:migrate:create -- migration-name`
- seed illustrative content items: `npm run db:seed:content` (upserts the `content` module's sample rows; re-runnable)

## PostgreSQL Full-Link Verification

- ensure `.env.local` points to a running PostgreSQL instance
- run `npm run db:migrate`
- run `npm run db:verify:postgres`

The verification script checks:

- network-level connectivity
- required table presence
- table privileges
- CRUD operations
- transaction rollback behavior
- pool reuse behavior

# Okkhor — Development Roadmap

- **Created:** 2026-12-05
- **Branch:** `development` → `main` (via CI + CD)
- **Status:** code complete for phase-one paid launch — remaining work is configuration, one merchant
  account, and the production deploy.
- **Sources reconciled:** `docs/phase-one-prd.md`, `docs/archive/plans/2026-12-03-okkhor-phase-one-paid-launch.md`,
  `docs/archive/plans/2026-12-05-api-gate-matrix.md`, `docs/archive/plans/2026-12-03-okkhor-supabase-migration.md`,
  `docs/runbooks/*`, `docs/security/*`, and the 2026-12-05 environment reconciliation (GitHub /
  Supabase QA+PRD / Cloudflare / Doppler).

This is the single forward-looking plan. Plans under `docs/archive/plans/` are the task-level detail; this
document sequences them, states their gates, and tracks the decisions still owed.

---

## 1. Verified baseline (2026-12-05)

| Area | State |
|---|---|
| Local dev DB | Supabase CLI stack, Postgres PG 17 on `127.0.0.1:64322` (`npm run supabase:start`). The old plain-Docker `okkhor-postgres` container is **retired**. |
| Supabase QA (`qkvbgrtfjaeaulkaupck`) | Healthy. 38 public tables, 52 applied migrations. `get_issues` clean at warning+ (only info-level advisories). |
| Supabase PRD (`djpvihxvjbcyxyomfvmi`) | Healthy. 37 public tables, 49 applied migrations — **deliberately 3 behind QA** (`20261205120000` identity timestamp normalization, `20261205160000` account-identity hub, `20261205170000` profile bio); PRD is held at the launch baseline until the L4 `main` deploy applies them. |
| stage | == QA (same Supabase project). |
| Migration ledger | QA = 52 applied; PRD = 49 (deliberately 3 behind, pending the L4 `main` deploy). Disk also carries `20261205180000_playback_streams_covering_indexes` (created 2026-12-05), not yet applied to any hosted database. |
| Dopppler (`okkhor`) | `dev` / `dev_personal` / `stg` / `prd` all carry the same 99 key names. dev points at the local stack; stg → QA, prd → PRD via the correct poolers (`aws-0-…` / `aws-1-…`). |
| Cloudflare | Zone `okkhor.io` healthy; R2 buckets `okkhor-media`, `okkhor-media-qa`, `okkhor-db-dr`. Media response-header hardening **done** (issue #218, closed). |
| GitHub | `origin/main` = `e485126`; local `main` fast-forwarded and in sync; `development` in sync. **0 open issues.** Stale local branches pruned. |
| Deploy pipeline | CI → `workflow_run` → `deploy.yml`: `development` → QA (`qa.okkhor.io`), `main` → production (`okkhor.io`), via SSH to VPS. |
| Live health | `https://okkhor.io/api/health/ready` and `https://qa.okkhor.io/api/health/ready` both return `{"status":"ready","database":"connected"}`. |
| Releases | Only tag `brand-v1.0`. **No `v0.1.0` product tag yet.** |

**Reconciliation outcome:** no hard mismatches remain. Every environment sits on one shared schema
and one shared secret contract. The items that surfaced are either **intentional deviations** or
**latent debt** — both enumerated below as roadmap work, not as defects.

---

## 2. Intentional deviations (do NOT "fix")

These are deliberate designs. They were reviewed on 2026-12-05 and left as-is.

| Finding | Why it is correct |
|---|---|
| `public.maintenance_reports` — RLS enabled, no policy | Owner-only `pg_cron` reporting table (created by the baseline at `supabase/migrations`). No `okkhor_app` grant, so no policy is needed or wanted. |
| Migration ledger — outside `public` | The ledger now lives in the Supabase CLI's `supabase_migrations.schema_migrations`, not `public`, so it is unreachable from the API roles by construction; the legacy `public.schema_migrations` table is dropped. |
| `auth_db_connections_absolute` (info) | Informational connection-count advisory, not a fault. |

`tests/postgres/rls-access-control.test.ts` already excludes `maintenance_reports` from
`BUSINESS_TABLES`, which is why the parity suite is green.

---

## 3. Launch-blocking work (P0) — the critical path

The product surface is built and configured. Launch is gated on three things.

| ID | Task | Owner | Depends on | Exit gate |
|---|---|---|---|---|
| **L2** | Live bKash credentials — `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` are empty while `MEMBERSHIP_PAYMENT_PROVIDER=bkash`. | user | merchant KYC | A live checkout can take money end-to-end. **Long pole: merchant KYC.** |
| **L3** | Set `BOOTSTRAP_ADMIN_EMAIL` + `BOOTSTRAP_ADMIN_PASSWORD` for the first administrator. The bootstrap is **email-first** (`scripts/bootstrap-admin.ts` requires the email; `phone` is optional since `20261204120000_identity_email_first`), so an empty `BOOTSTRAP_ADMIN_PHONE` does **not** block the first admin — the earlier "phone is the only remaining prod secret gap" note was stale. | user | — | `npm run db:bootstrap-admin` can create the first admin. |
| **L4** | Apply pending migrations to PRD → bootstrap admin → deploy → tag `v0.1.0`. | deployment-engineer | L2, L3 | Production serves the phase-one paid journey; `v0.1.0` released. |

**Critical path:** `L2 (merchant KYC)` → `L4 (deploy)`. L3 can be cleared immediately and is only
blocking the admin bootstrap step inside L4.

Acceptance is the PRD §5 criteria: an authorized publisher ships a paper-backed episode draft→catalog;
a learner on desktop and mobile can find a free sample and play it; a subscriber can start a paid
episode and resume on another signed-in device; a visitor cannot obtain paid playback; replayed
payment events leave membership consistent; the launch metrics are instrumented.

---

## 4. Technical-debt backlog (non-blocking, sequenced)

| ID | Item | Detail | Risk if deferred |
|---|---|---|---|
| **D1** | Timestamp columns stored as `text` — **fix authored 2026-12-05, applied to QA** | The email-first identity tables added their `*_at` columns as ISO-8601 `text`, escaping the earlier `20261203180000_normalize_timestamp_columns` pass. A widening migration `20261205120000_normalize_identity_timestamp_columns` now converts the remaining nine text columns (`auth_users.email_verified_at`/`phone_verified_at`, `auth_sessions.last_seen_at`/`rotated_at`, `auth_devices.created_at`/`last_seen_at`, `auth_verification_codes.created_at`/`expires_at`/`used_at`) to `timestamptz`, and `postgres-auth-repository.ts` maps them through `toIso`/`toIsoRequired` (safe whether or not the migration has run). **Applied to QA 2026-12-05** (verified: all nine columns are `timestamp with time zone` and the ledger lists `20261205120000`); **PRD pending** the L4 `main` deploy. | String ordering ≠ chronological ordering; range queries and time arithmetic are unsafe. |
| **D2** | Unused-index advisory — **re-audited 2026-12-17** | The Supabase `unused_index` advisor flags **39** indexes on QA, but the signal is a **low-traffic false positive**: **58 of the 134** public indexes report `idx_scan = 0` since the last `stats_reset` (2026-11-19) — **including 16 primary-key / unique-constraint indexes** (e.g. `analytics_events_pkey`, 11,917 rows, 0 scans), which is impossible if the database were actually read. Every one of the 39 is a purposeful index whose covering query simply has not executed at QA volume, so **none of the 39 was dropped**. A direction-aware structural pass over the whole schema found exactly **one** genuinely redundant index: `auth_staff_scope_grants_user_idx (user_id)` is a strict prefix of its own PK `(user_id, scope)` and is served by that PK for every access path — **dropped** in `20261217120000_drop_redundant_staff_scope_user_idx`. The two `qoe_rollup_*_bucket_idx` indexes were checked and **kept**: they lead `(bucket_start DESC, lane)` and are not a prefix of the `(bucket_start, lane, episode_id)` PK. (PRD was not reachable from this environment's tooling — only the QA project is wired in — so the count is QA's.) | None — nothing worth dropping at QA volume. Re-audit only once real read traffic makes `idx_scan` meaningful; the advisor should not be acted on while nearly half of all indexes read zero. |
| **D3** | Runtime connects as owner, not least-privilege — **resolved 2026-12-05** | Both `stg` and `prd` now authenticate the runtime `DATABASE_URL` as `okkhor_app.<ref>` while `MIGRATION_DATABASE_URL` keeps DDL on the owner (`postgres.<ref>`). Verified live: `okkhor_app` is a `LOGIN`, non-superuser, `NOBYPASSRLS` role with a password, holding a grant + RLS policy on every business table, with `anon`/`authenticated` holding none. Local `dev`/CI keep the single owner role on the throwaway stack. | None. |
| **D4** | `REPLICA_DATABASE_URL` is a placeholder | No read replica wired. | Read scaling deferred — acceptable for launch. |
| **D5** | `fix/cdn-r2-delivery` salvage — **resolved 2026-12-05** | Merging the branch wholesale would regress 121 newer `development` commits, so it is salvaged selectively. **Ported:** off-site R2 DB backup (`db:backup`, `backup-object-key`, `db-backup.yml`), Doppler drift check (+ `required-secrets.txt`), the Supabase backup/DR runbook, the membership **refund / payment-admin increment** (commit `5ce51a8`) — `refundMembershipPayment`, `listMembershipPayments`, gateway payment ids on checkout, the bKash `/payment/refund` call, the admin refund route, the read-only payments console, and `payment-log` — the **observability subset** — `media/media-log.ts`, `media/delivery-health.ts`, and the advisory `delivery` sub-signal wired into `GET /api/health/ready` (never a standalone 503; database stays the hard dependency) — the **per-rendition HLS broker** — `hls-broker.ts` (shared auth + `withDeliveryFaultBoundary` fault boundary) + the gated `[rendition]/index.m3u8` route, with `hls-playlist.ts` now returning `{ playlist, dropped, kept }` so one transient presign failure cannot take a whole playlist offline — and the **consumer brand assets** — `brand-intro`/`brand-endcard`/`brand-watermark`, the branded buffering scrim + watermark + intro-sting + full-screen end-card in `watch-player.tsx`, the bounded hls.js self-heal (`playback_recovery`), `episodeId`-based HLS routing (`playback-source.ts`, `watch-screen.tsx`, both archive pages), the four new analytics/playback event names, and the `theme.css` brand styles. **Deliberately not carried:** the branch's row-locking `transactPayment`/reconciliation model (development keeps a narrower non-transactional repository), and the shared `platform/timestamp-mapping.ts` (development keeps its per-repository `toIso` copies — a pure refactor with no behaviour change). **Still on the branch (un-ported):** the membership activation-concurrency test — **now ported** as `tests/postgres/membership-activation-concurrency.test.ts`, not via the branch's row-locking `transactPayment` but with an atomic conditional confirm (`UPDATE … WHERE status = 'pending'`) that keeps development's narrower repository. | None — the double-activation race is closed. |
| **D6** | CDN-ize cover art / brand assets — **resolved 2026-12-05** | The CDN resolver now covers brand assets too: `resolveCdnAssetUrl(assetPath)` generalizes `resolveResearchCover`, and `app/layout.tsx` serves the OG/Twitter image through it. The R2 buckets were **out of sync**: `media.okkhor.io` (`okkhor-media`) served only 1 of 6 covers (the rest 404) while `media-qa.okkhor.io` served all — so production cover art was broken. A new idempotent `scripts/sync-public-assets-to-r2.ts` (`npm run assets:sync:r2`, run under `doppler run --config <env>`) mirrors `public/images` + `public/brand` into the env's bucket; it was run against `stg` and `prd`, and all 21 objects now return 200 with correct content-types on both origins. | None. |
| **D7** | Unbounded list reads backing a total — **resolved 2026-12-17** | F-1 (2026-12-12) bounded the three genuinely display-only reads (`listAnnouncements`, `listEpisodes`, the **author** branch of `listItems`). The six reads that computed a `COUNT`/`SUM` over their own rows now each have an exact aggregate wired to the console that tallies it, with the display list capped at 200: `listByStatus`+`countByStatus`, `listEntries`+`sumEntriesByStatus`, `listProductions`+`countProductionsByStatus`, `listUnits`+`countUnitsByStatus`, `listEvents`+`countEvents`, and the review queue (`listItemsByStatus`)+`countItemsByStatus` — no page derives a figure from a truncated array any more. Two reads stay deliberately unbounded because their callers need the whole set, not a screen: `listWeeklyRoundupRecipients` feeds the roundup fan-out (a `LIMIT` would silently drop recipients — F-1 caps its concurrency instead), and `listItems` (both branches) feeds the author vault, the Scholar OS analytics id-fetch, and the search index. | None outstanding at phase-one scale. Revisit the admin `listItems` display read (a full-table read on `/studio`) only if the catalogue grows past a few hundred rows. |

---

## 5. Product roadmap (milestones)

Rollout runs alongside the product phases. The web launch is a phase-one requirement; mobile and TV
extend the learner experience; verified scholar publishing is phase two.

### Phase 1 — Paid launch on the responsive web (now)

- Complete L2 → L4 above.
- Gate: pass discovery, sample playback, checkout, captions, paid playback, and resume on desktop,
  Android Chrome, and iPhone Safari, including one constrained-network test per mobile platform.
- Publish and admin tools stay web-only.
- Measures: sample→checkout conversion, checkout→paid-playback conversion, playback start failures,
  rebuffering, successful resumes by browser.

### Phase 1.5 — Hardening after launch

- Debt backlog (§4): **D1** (applied to QA; PRD pending L4), **D2** (re-audited 2026-12-17 — advisory
  is a low-traffic false positive; one structurally-redundant index dropped), **D3** (resolved
  2026-12-05), **D5** (resolved 2026-12-05) and **D6** (resolved 2026-12-05) are cleared; the only
  remaining item is **D4** (`REPLICA_DATABASE_URL`).
- bKash robustness increments beyond the idempotency work already landed.

### Phase 2 — Android and iOS subscriber apps

- Deliverable: dedicated apps reusing existing accounts, membership access, catalog, and progress.
- Gate: web↔app resume verified both ways; store billing and distribution requirements confirmed
  **before** release; release order chosen from web-cohort device usage and playback friction.
- Measures: app sign-in→first-play conversion, playback start/rebuffering by OS, cross-device resume
  success, seven-day return rate.

### Phase 3 — TV pilot

- Deliverable: casting to compatible TVs.
- Gate: playback authorization, captions, and progress sync validated for phone-start → TV-finish.
- Decision: whether to build dedicated TV apps (remote navigation, large-screen layouts) based on
  pilot demand and reliability.
- Measures: cast session start success, playback failures by receiver, resume success after TV
  viewing, repeat TV usage.

### Phase 4 — Verified scholar publishing (product phase two)

- Deliverable: verified scholar uploads and linked videos, supporting assets (datasets), and final
  approval by designated platform staff. Paid scholar offerings, commission, refunds, and payouts
  follow once the submission workflow works.
- Shares the episode catalog and player with phase one.

### Shared platform requirements (all phases)

- Stable episode IDs and shared server-side rules for catalog, membership access, playback
  authorization, and watch progress.
- Adaptive streaming with a low-data rendition and reusable caption tracks; interrupted sessions
  resume near the last saved position.
- Consistent measurement definitions across platforms; report sample sizes with rates and segment by
  device and connection. Baseline web metrics with the first cohort before setting mobile/TV targets.

---

## 6. Open product decisions (owed before/at launch)

From PRD §"Phase two and open decisions":

- Initial markets
- Membership price and term
- Renewal policy
- Payment provider (currently bKash; `sslcommerz` and `stripe` providers exist in code)
- **Playback hosting — decided 2026-12-08.** Paid HLS bytes are served from the private R2 bucket
  through the Cloudflare edge (the `media.okkhor.io` R2 custom domain), never from the app or the raw
  S3 origin. The app broker keeps the membership gate, the per-rendition authorization, and the
  admitted-stream check, then signs each variant/segment URI with a short-lived HMAC token
  (`MEDIA_CDN_BASE_URL` + `MEDIA_CDN_TOKEN_SECRET`); an edge Worker validates the token before reading
  R2, so the CDN caches segments without ever serving them unauthenticated. With no CDN host
  configured the broker falls back to direct presigned R2 GETs — the local/CI default, so the seam is
  inert until the operator opts in. _Remaining operator step: stand up the edge token check and set
  the two secrets — see `docs/security/media-delivery-hardening.md`._
- Release cadence

Optional expansions (not committed): audio editions, release emails, team seats, courses. The first
release assumes an individual membership plus free samples.

---

## 7. Working agreements

- **Branches:** feature work on `development`; promotion to `main` triggers production CD.
- **Migrations:** Supabase CLI migrations — the schema lives in `supabase/migrations` and is applied
  with `npm run db:migrate` (wraps `supabase db push --remote=<url>`, forward-only; the ledger is
  `supabase_migrations.schema_migrations`). Two-role model (ADR-011): `DATABASE_URL` = runtime
  (`okkhor_app`, NOBYPASSRLS); `MIGRATION_DATABASE_URL` = DDL owner (`postgres`).
- **New tables:** require an explicit `GRANT`; `auto_expose_new_tables = false` locally, and the
  baseline migration revokes the API-role default privileges everywhere.
- **RLS:** one `"<table>_app_all"` `FOR ALL TO okkhor_app USING (true) WITH CHECK (true)` policy per
  business table; authorization stays application-layer authoritative (ADR-011).
- **Commits:** conventional commits; commit at task boundaries.
- **Verification:** `npm run db:verify:postgres`, the `tests/postgres` suite, and the API gate matrix
  (`tests/postgres/api-gate-matrix.test.ts`) before promotion.

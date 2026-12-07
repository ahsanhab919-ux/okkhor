# Backend ↔ Frontend Gap Audit — 2026-12-07

## Scope

Audit the **backend ↔ frontend gap** across four dimensions, evidence-backed, **read-only** (no code
changes). Driven by static inspection (Glob/Grep/Read) plus the live role sweep from
`2026-12-04-route-role-audit.md`.

- Environment: local dev (`next dev --turbopack`, Next.js 15.5.29), branch `development`
- Dimensions: (1) full route/contract audit · (2) known deferred features · (3) security/authorization
  gaps · (4) frontend UX / i18n gaps
- Route tree under audit: `app/api/**/route.ts` (**93 route files**) + the `app/(okhor)/*` and
  `app/*` page trees

Severity legend: **H**igh / **M**edium / **L**ow · **Info** (by-design, no action).

---

## Re-audit (2026-12-07 — post-ship)

A second **read-only** pass was run *after* the three fix commits landed on `development`
(`83e087b` episodes description/tags · `e95a46c` transcode-job timestamp casts · `2c539bd`
protected-surface gates + local RLS alignment). Evidence = a live local-DB sweep (runtime
`okkhor_app` + owner `postgres`) plus a static route/guard/i18n re-enumeration.

### Finding status

| # | Original | Now | Evidence |
|---|----------|-----|----------|
| 1 | **[H]** `url` provider + `members_only` leaks the raw asset | ✅ **Fixed** | `GATED_VIDEO_PROVIDER = "hls"` and `assertPublishableEpisode` rejects any `members_only` episode whose provider ≠ `hls` ([episode-service.ts:41,108](file:///c:/Users/USER/New%20folder/src/modules/episodes/application/episode-service.ts#L41-L110)); no episode row carries a `url` provider |
| 2 | **[M]** ~13 backend surfaces with no consumer | ⏳ **25 now** — triage: **keep** | route tree is **94** files (was 93). The wider re-enumeration adds webhook / health / csp-report / HLS-segment / ops endpoints that are **not `fetch()`-called by design**; the original 13 are in §1.3. All documented / tested / ops-only — same keep decision |
| 3 | **[M]** 25 guarded pages `return null` → blank screen | ✅ **Closed** | no page-level `return null` role guard remains; the only hits are `auth/bounce/page.tsx` (transient client redirect) and the `analytics-actor` helper — not guards |
| 4 | **[L]** `scholar-os`/`studio` sub-pages rely on the layout only | ✅ **Closed** | every sub-page carries its own guard — `redirect("/auth")` in **23** files (all `admin-console/*`) or the shared `ScholarOsGateCard` (7 files) / `StudioGateCard` (3 files) |
| 5 | **[Info]** RLS inert *locally* (app connected as `postgres`) | ✅ **Closed — now parity** | local runtime session is `okkhor_app`, `rolbypassrls = false`, `rolsuper = false` → RLS **runs locally**, matching QA/Prod |
| 6 | **[Info]** `maintenance_reports` RLS-enabled, 0 policies | ✅ **explained — by design** | it is written **only** by the pg_cron index-usage job (owner role, `BYPASSRLS`) and has no application consumer → 0 policies is intentional (see *Supabase function inspection*) |
| 7 | **[Info]** edge middleware gates only `/admin*` | ↺ by design | layouts + the new per-page guards cover scholar/author trees |
| 8 | **[Info]** local 1 migration ahead of QA | ✅ **Closed — QA at parity** | re-checked live via Doppler `stg` (QA, `aws-0-ap-south-1` pooler, role `postgres`): QA ledger is **58**, includes `20261207010000_add_episode_description_tags`, and `episodes.description`/`tags` exist → no lag remains |
| 9 | **[Info]** CI label "all 26 PostgreSQL tables" (actual 43) | ✅ **Fixed** | label now reads "Verify PostgreSQL tables, privileges, pool reuse & transactions" ([ci.yml:161](file:///c:/Users/USER/New%20folder/.github/workflows/ci.yml#L161)) |

**No new findings.** No authorization bypass, no privilege escalation, no dangling
`fetch("/api/…")`, no HTTP-method mismatch. i18n remains at **compile-time parity**
(`Record<MessageKey, string>` on both catalogs — raw grep diff of 1391 EN vs 1389 BN is a
multi-line-string artifact, not a missing key).

### Re-audit DB evidence (local, 2026-12-07)

```
runtime session : okkhor_app  ·  rolbypassrls = false  ·  rolsuper = false
public tables   : 43  (RLS-enabled: 42;  only schema_migrations has none)
0-policy RLS    : maintenance_reports        1-policy RLS: all others (no multi-policy tables)
grants          : postgres 301 · service_role 301 · okkhor_app 165 · anon 0 · authenticated 0
migration ledger: 58 rows, last = 20261207010000_add_episode_description_tags
episodes        : 0 rows (nothing seeded locally); columns description + tags present
supabase db lint: no schema errors (schemas: extensions, public)   [Supabase CLI 3.5.0]
QA (doppler stg): host aws-0-ap-south-1.pooler.supabase.com · role postgres ·
                  58 migrations incl. 20261207010000_add_episode_description_tags ·
                  episodes.description + tags present · 43 public tables
```

Both the DB sweep and the static counts (94 route files; 23 `redirect("/auth")`; no page-level
`return null` guards) are **identical** to the prior pass — no code shipped between runs.

The DB pass confirms **#5 flipped from drift to parity**, **#6 is by design** (see the function
inspection), and the schema now carries the episodes columns the shipped migration adds. A live
**QA** cross-check (Doppler `stg`) shows the **same 58-migration ledger** with
`episodes.description`/`tags` present — so **#8 is closed on QA** (the migration is already applied
there; nothing to push).

### Supabase function inspection (2026-12-07)

A requested pass over the Supabase layer for **functions** (Edge + database) and scheduled jobs.

- **Edge Functions: none.** There is no `supabase/functions/` directory, and `supabase functions list`
  needs a hosted login (not linked). Okkhor defines **zero** edge functions — Supabase is used as
  PostgreSQL only.
- **Database functions: no Okkhor-owned function.** The `public` schema holds **0** functions. Every
  function present lives in a Supabase-managed schema (`auth`: `uid()`/`role()`/`jwt()`/`email()`;
  `cron`; `extensions`; `realtime`; `storage`; `vault`; `graphql_public`; `supabase_functions`).
- **Business triggers: none.** The only non-internal trigger is `cron.job → job_cache_invalidate`
  (pg_cron internal). No Okkhor table carries a trigger.
- **Scheduled jobs: 3, all Okkhor-defined** — created via migrations, so they apply to QA/Prod with
  the rest of the ledger:

  | Job | Schedule | Action | Defined in |
  |-----|----------|--------|------------|
  | VACUUM ANALYZE | `30 18 * * *` | vacuum 8 hot tables | `20261203220000_schedule_pg_cron_maintenance.cjs` |
  | index-usage report | `0 19 * * 0` | snapshot → `maintenance_reports` | same |
  | outbox prune | `15 18 * * *` | delete published `outbox_events` > 30d | `20261207000000_outbox_events.cjs` |

- **Extensions:** `pg_cron 1.6.4`, `pg_stat_statements 1.11`, `pgcrypto 1.3`, `plpgsql 1.0`,
  `supabase_vault 0.3.2`, `uuid-ossp 1.1`.

**Resolves §5.1 / #6:** `maintenance_reports` is RLS-enabled with **0 policies by design** — it is
written only by the pg_cron index-usage job (which runs as the owner role, `BYPASSRLS`) and has no
application consumer, so its deny-all for app roles is intentional, not an oversight.

---

## Executive summary (severity-ranked)

| # | Gap | Severity | Evidence |
|---|-----|----------|----------|
| 1 | `url`-provider episodes embed the raw asset URL with **no membership check** — a `members_only` + `url` title is publicly fetchable (HLS is correctly gated) — **fixed 2026-12-07 (§3.1)** | **H** | [playback-source.ts](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/playback-source.ts#L41-L43) vs [master.m3u8/route.ts](file:///c:/Users/USER/New%20folder/app/api/media/hls/%5BepisodeId%5D/master.m3u8/route.ts#L31-L35) |
| 2 | ~13 backend surfaces have **no frontend consumer** (documented/tested/ops-only) — dead weight & drift risk | **M** | §1.3 |
| 3 | **25 guarded pages** return `null` on guard failure → a **blank screen** for a (mis-)authorized user instead of an access-denied message | **M** | §4.1 |
| 4 | `/scholar-os` and `/studio` sub-pages rely **solely on the layout** for role enforcement (edge is auth-only) | **L** | §3.2 |
| 5 | **RLS is inert *locally* only** — the local app connects as `postgres` (**BYPASSRLS**), so RLS never runs; QA/Prod run as `okkhor_app` (**NOBYPASSRLS**), where RLS **is** enforced — a real local↔deployed drift | **Info** | §5.2 |
| 6 | `maintenance_reports` has RLS **enabled with 0 policies** (deny-all) | **Info** | §5.1 |
| 7 | Edge middleware role-gates only `/admin*`; scholar/author gates live in layouts | **Info** | §3.2 |
| 8 | **Local dev DB is 1 migration ahead of QA** (58 vs 57): `20261207010000_add_episode_description_tags` is **uncommitted** → QA lacks `episodes.description`/`episodes.tags` | **Info** | §5.4 |
| 9 | CI workflow label stale: "all **26** PostgreSQL tables" (actual **43**) | **Info** | §5.5 |

No authorization bypass, no privilege escalation, no 5xx, **no broken frontend → backend calls**, and
**no HTTP method mismatches** were found. The single security-relevant defect is #1.

---

## 1. Full route/contract audit

### 1.1 Consumer ↔ route coverage — clean

Every `fetch("/api/…")` in `src/` and the non-API `app/` tree resolves to a matching route file. No
dangling frontend calls, no orphaned method expectations. (93 routes enumerated; consumer audit below.)

### 1.2 Admin Users surface — page loads server-side, not via a list API

`/admin-console/users` renders the identity roster, but there is **no `GET /api/admin/users` route** —
only [`app/api/admin/users/[id]/roles/route.ts`](file:///c:/Users/USER/New%20folder/app/api/admin/users/%5Bid%5D/roles/route.ts)
(POST). The live sweep confirmed `GET /api/admin/users` → **404**. The page reads through the server
composition root, so this is a page-vs-API asymmetry, not a break. **Info.**

### 1.3 Backend surfaces with no frontend consumer (verified)

No bare-path `fetch()` exists anywhere in `src/` or non-API `app/` for the following (grep-verified
across the repo). Several are documented in `docs/architecture/*` and the OpenAPI/postman specs, and
exercised by tests — but the current UI reads them **server-side** or not at all:

| Route | Status | Note |
|-------|--------|------|
| `GET /api/admin/audit` | Deferred consumer | audit-trail viewer **deferred to WP-E** (`docs/architecture/admin-auth-slice.md:39`) |
| `GET /api/account/sessions?history=1` | Documented, no consumer | login-activity history (`docs/archive/superpowers/specs/2026-12-05-account-identity-hub-design.md:184`) |
| `GET /api/episodes/workspace` | No consumer | scholar-scoped episode list (tests only) |
| `GET /api/episodes/reviews` | No consumer | bare list; `…/reviews/[id]` **is** used (`admin-episodes-screen.tsx:273`) |
| `GET /api/community/moderation/threads` | No consumer | bare list; `…/threads/[id]` **is** used |
| `GET /api/community/moderation/reports` | No consumer | bare list; `…/reports/[id]` **is** used (`report-triage-controls.tsx:53`) |
| `GET /api/auth/sessions` | No consumer | bare list; `…/sessions/[id]` + `…/revoke-all` **are** used |
| `GET /api/library` | No consumer | bare list; `/api/library/items*` **is** used everywhere |
| `GET /api/membership` | No consumer | read server-side |
| `GET /api/notifications/unread-count` | No consumer | count now resolved server-side in layouts (`countUnreadNotifications`) |
| `GET/POST /api/sessions` | No consumer (bare) | sub-route `/api/sessions/[id]/rsvp` **is** used |
| `GET/POST /api/operational-calendar/{actions,events,readiness}` | Ops-only | no UI consumer |
| `GET /api/metrics` | Ops-only | deploy smoke test (`src/modules/platform/infrastructure/metrics.ts:7`) |

> Note: `POST /api/episodes/publishers` was initially suspected dead but **is** consumed —
> [admin-episodes-screen.tsx:307](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/admin-console/admin-episodes-screen.tsx#L307). Not a gap.

**Triage (2026-12-07) — decision: keep (documented ops-only / deferred).** These 13 surfaces are
**retained**, not deleted. Each maps to a documented purpose (the `/api/metrics` deploy smoke test; the
ops-only operational-calendar API), a scheduled follow-up (the admin audit-trail viewer "WP-E"; the
login/activity history list), or a "bare list" sibling whose `[id]`/action sub-route **is** consumed —
so the collection is already part of the published contract even where the current UI reads the data
server-side. Deleting working, tested, spec'd backend surfaces would be a larger, riskier change than
the drift risk it removes; that risk is instead pinned by the status column above and by the
OpenAPI/Postman specs. Revisit any route that is still consumer-less after its deferred feature ships.

---

## 2. Known deferred features

| Feature | Backend state | Frontend state | Source |
|---------|---------------|----------------|--------|
| Admin audit-trail viewer | `GET /api/admin/audit` implemented + admin-gated | **Not built** (deferred "WP-E") | `docs/architecture/admin-auth-slice.md:39,108` |
| Login/activity history list | `GET /api/account/sessions?history=1` implemented | Not surfaced in `/account/devices` (devices list only) | `docs/archive/superpowers/specs/2026-12-05-account-identity-hub-design.md:184` |
| Gated media via `hls` provider | Broker implemented + gated | Demo seed now uses the `hls` provider (see #1, fixed) | `scripts/seed-demo.ts` |

**Seed note (updated 2026-12-07):** the demo DB seeds exactly **one** episode — the `members_only`
fixture `2b3c4d5e-6f70-4a81-9b02-c3d4e5f60719`, now `video_provider 'hls'`, `video_reference` = the
master-playlist key `media/demo/<id>/hls/master.m3u8`. The seed transcodes the bundled launch clip
(`public/media/first-episode.mp4`, override `SEED_GATED_VIDEO_PATH`) into an HLS ladder in object
storage via `buildHlsTranscodeArgs` and the store's `putObject`, so the paid content-lock path stays
exercisable end to end through the gated broker. This resolves gap **#1** on the data side.

---

## 3. Security / authorization gaps

### 3.1 **[HIGH] `url`-provider media is not membership-gated**

`resolvePlaybackSource` returns the **raw asset URL** for any `url`-provider episode with no access
check:

```ts
// src/modules/experience/ui/consumer/playback-source.ts:41-43
if (episode.videoProvider === "url" && episode.videoReference) {
  return { kind: "file", src: episode.videoReference }; // raw public URL — no gate
}
```

Contrast the **HLS** path, which is correctly gated: the master-playlist route authorizes before
serving via `authorizeHlsEpisode` (broker → `resolvePlaybackAccess`, `members_only` requires an
admitted stream; segment URLs are signed with a 4h TTL):
[master.m3u8/route.ts:31-35](file:///c:/Users/USER/New%20folder/app/api/media/hls/%5BepisodeId%5D/master.m3u8/route.ts#L31-L35).

**Impact:** a `members_only` episode stored with the `url` provider (exactly the demo fixture) is
fetchable by **anyone** who knows the reference. The live sweep confirmed a free tier gets **HTTP 200**
on `/media/first-episode.mp4` — the gated asset is a **static public file** under `public/media/`.

**Why the UI hides yet the asset leaks:** the watch page *does* show "This video is for members" for
free users (the `accessLevel` copy gate holds), but the underlying file URL is still embedded in the
served HTML/payload and directly retrievable. The lock is cosmetic for `url`-provider titles.

**Fix (applied 2026-12-07):** two parts, so the leaky combination can no longer exist in the data
model *and* the demo stays faithful:

1. **Publish-time rejection.** `assertPublishableEpisode`
   ([episode-service.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/application/episode-service.ts))
   now rejects any `members_only` episode whose `videoProvider` is not `hls` (via a module-local
   `GATED_VIDEO_PROVIDER` constant mirroring `HLS_VIDEO_PROVIDER`), so a paid title can never be
   stored with a directly-fetchable file URL. Locked by two unit tests in
   [episodes.test.ts](file:///c:/Users/USER/New%20folder/tests/unit/episodes.test.ts)
   (refuse `members_only` + `url`; accept `members_only` + `hls`).
2. **Seed routed through the broker.** [seed-demo.ts](file:///c:/Users/USER/New%20folder/scripts/seed-demo.ts)
   transcodes the launch clip into an HLS ladder and seeds the gated episode as
   `video_provider 'hls'` with the master-playlist key — so playback goes through
   `/api/media/hls/{episodeId}/master.m3u8` and hits `resolvePlaybackAccess`.

`resolvePlaybackSource`'s `url` branch is intentionally left intact — it is still the correct delivery
for `free` episodes, and is covered by the unchanged `playback-source` unit tests.

**Verified:** local DB row is now `video_provider=hls` (`/media/first-episode.mp4` no longer
referenced by any episode); an anonymous `GET /api/media/hls/<id>/master.m3u8` returns **403**.

### 3.2 Edge gate vs layout gate — defense-in-depth, not a bypass

`middleware` `PROTECTED_PATH_PREFIXES` gates auth + `emailVerified`, but **only** `/admin*` +
`/admin-console*` additionally require the `admin` role. `/scholar-os` and `/studio` are **auth-only
at the edge**; role enforcement (`canAuthor` = `scholar|admin`) happens in the layouts:
[scholar-os/layout.tsx:80](file:///c:/Users/USER/New%20folder/app/(okhor)/scholar-os/layout.tsx#L80),
[studio/layout.tsx:33](file:///c:/Users/USER/New%20folder/app/(okhor)/studio/layout.tsx#L33).

This is **by design** (layouts render a proper restricted card), but note: scholar-os/studio
**sub-pages** (creator-studio, permissions, wallet, revenue, repository) rely **solely on the layout**
for the role check — there is no per-page or edge role guard. A future route added under these trees
without the layout in its path would be auth-only. **Low** (no current exploit; hardening item).

No UI↔backend authorization mismatches were found otherwise; app-layer predicates
(`canAuthor`/`canReviewContent`/`canPrepareEpisodes`/`hasActiveAccess`) are consistent with the edge
gate and the API gates.

### 3.3 **[Info, dev-only] Turbopack dev serializes raw DB rows into the RSC payload**

While verifying finding #1 in `next dev --turbopack`, the episode page's RSC flight stream embedded a
**raw `snake_case` DB row** (e.g. `video_provider`, `video_reference`, `editorial_brief`, `approved_by`,
plus serialized `pg.Result` objects). The repository layer is clean — every episode read maps through
`mapEpisodeRow` and `toPublicEpisode` strips `editorialBrief`/`reviewNote` — so this is a
dev-serialization artifact, **not** a repository bug.

**Verified dev-only (2026-12-07):** against a production build (`npm run build` + standalone start,
with the trusted-edge `cf-connecting-ip` header) the same page renders **200 with no raw row, no
`videoReference`, no `editorial_brief`**. No action required for deployed tiers; noted so the dev
artifact is not mistaken for a leak during future audits.

---

## 4. Frontend UX / i18n gaps

### 4.1 **[MEDIUM] 25 guarded pages render `null` → blank screen — FIXED 2026-12-07**

22 `admin-console/*` pages + 3 `scholar-os/*` pages returned `null` when the guard fails, producing a
**blank screen** rather than an access-denied message. The **layouts** render a proper restricted
card, so a user reaching the tree via the layout still sees copy — but any direct/edge case that
lands on the page body (or a layout-less render) shows nothing.

- 22 × `app/(okhor)/admin-console/**/page.tsx` — e.g. [page.tsx:19](file:///c:/Users/USER/New%20folder/app/(okhor)/admin-console/page.tsx#L19), [users/page.tsx:12](file:///c:/Users/USER/New%20folder/app/(okhor)/admin-console/users/page.tsx#L12)
- 3 × `app/(okhor)/scholar-os/{analytics,revenue,repository}/page.tsx` — e.g. [analytics/page.tsx:72-74](file:///c:/Users/USER/New%20folder/app/(okhor)/scholar-os/analytics/page.tsx#L72-L74)

**Fix (applied 2026-12-07):** the 22 `admin-console` guards now `redirect("/auth")`, matching
`admin-console/layout.tsx`; the 3 `scholar-os` guards (and the layout-less sub-pages) now render the
shared `ScholarOsGateCard` / `StudioGateCard` extracted into
`src/modules/experience/ui/`, matching their layouts. Verified with `typecheck`, `lint` and the four
affected screen test suites.

### 4.2 i18n — full parity, no gap

Both catalogs carry **1636 keys** (`en` + `bn`); the `Record<Key, string>` typing against the sibling
catalog makes any drift a **compile-time error**. No untranslated or orphaned keys. **Info.**

### 4.3 List-screen states — complete

All list screens audited expose empty and error states. No gap. **Info.**

---

## 5. Local Postgres / Supabase layer (read-only DB pass)

The local "Supabase" is a **Postgres 17** instance (`supabase/config.jsonc`, DB `64322`, API `64321`,
Studio `64323`; the storage/edge containers are excluded from `supabase:start`). The app migrates and
connects via `node-pg-migrate` / `DATABASE_URL` — **not** `supabase db push`. Queried live via `pg`
(read-only) on `2026-12-07`.

### 5.1 RLS coverage — complete except two intentional cases

- **43 public tables; 42 have RLS enabled.**
- The only table **without** RLS is `schema_migrations` (migration ledger — expected, no app data).
- **`maintenance_reports` has RLS enabled but 0 policies** → deny-all for non-superuser roles. Not a
  leak (fail-closed), but if any UI/API path is meant to read it via a non-privileged role it would be
  silently blocked. **Info / verify intent.**
- Every other table carries exactly one `ALL` policy (the project's standard shape).

### 5.2 **[Info] RLS is inert *locally only* — a local↔deployed drift**

Table grants (`information_schema.role_table_grants`, `public` schema) are **identical** locally and on
QA:

| grantee | privileges | local | QA |
|---------|-----------|-------|----|
| `postgres` (schema owner) | all 7 | 301 | 301 |
| `service_role` | all 7 | 301 | 301 |
| `okkhor_app` (runtime) | SELECT/INSERT/UPDATE/DELETE | 165 | 165 |
| `anon` | — | **0** | **0** |
| `authenticated` | — | **0** | **0** |

Consequences:

- The Data API (PostgREST on `64321`) is **fail-closed** for `anon`/`authenticated` — they hold **zero
  table grants**, so the grant lockdown (not the policies) is what stops them.
- **`okkhor_app` holds 165 grants** (SELECT/INSERT/UPDATE/DELETE on the app tables). Because
  `okkhor_app` is **`NOBYPASSRLS`**, in **QA/Prod the RLS policies *do* run** for every app query —
  RLS is a live control there.
- **Locally the app connects as `postgres`** (`DATABASE_URL=…postgres@127.0.0.1:64322/postgres`),
  which carries **`BYPASSRLS`** (verified on both local and QA `postgres`: `rolbypassrls = true`,
  `rolsuper = false`). So **locally RLS never executes.**

**This is the real parity risk, not a vulnerability:** the same code path that is policed in QA/Prod
is *unpoliced* on a developer machine. An app-layer authorization bug is still not backstopped by the
DB anywhere (authorization is app-layer: `canAuthor`, `canReview`, `hasActiveAccess`, …), and locally
even the RLS backstop is absent. This ties to finding **#1** — the `members_only` leak is an app-layer
source decision; nothing at the DB level catches it.

**Fix direction (not applied):** point the local `DATABASE_URL` at `okkhor_app` (or a dedicated
`NOBYPASSRLS` local role) so local dev exercises the same RLS path as deployed. ADR-011 already
defines the two-role model — only the local connection string lags.

### 5.3 Data-layer facts that confirm §1–§3 findings

- `episodes` holds **exactly 1 row** — the gated fixture, `status=published`,
  `access_level=members_only`. At audit time it was `video_provider=url`,
  `video_reference=/media/first-episode.mp4` (the finding **#1** evidence at the data layer); after the
  fix it is `video_provider=hls`, `video_reference=media/demo/<id>/hls/master.m3u8` (see §3.1).
- `auth_users.roles` is a `jsonb` **array** (no separate `user_roles` table).
- `memberships` = `(user_id, access_starts_at, access_ends_at, revoked_at, tier, plan_code)`; "active"
  = `revoked_at IS NULL AND access_ends_at > now()`.
- No local storage bucket is used for media in this dev profile — objects go to **R2**
  (`MEDIA_OBJECT_DRIVER=r2`, bucket `okkhor-media-qa`) per `.env.local`. *(Note: `.env.local` carries
  live R2 credentials; ensure it stays git-ignored / rotated for any environment using this profile.)*

### 5.4 Local ↔ QA Supabase parity audit (schema fingerprint diff)

Environment→DB mapping: **local** = Supabase CLI Postgres 17 (`127.0.0.1:64322`, role `postgres`);
**QA** = hosted Supabase project `okkhor-qa` (ref `qkvbgrtfjaeaulkaupck`); **Prod** = `okkhor-prod`.
Both hosted tiers use the same two-role model (`okkhor_app` runtime / `postgres.<ref>` DDL). "Supabase"
is used as **PostgreSQL only** — no PostgREST/Auth/Storage client is imported anywhere.

Per-section `md5` fingerprints were computed with an identical `string_agg` query on both sides
(2026-12-07):

| Section | Result |
|---------|--------|
| tables · constraints · indexes · policies · grants · extensions · sequences | ✅ **match** |
| triggers · functions | ✅ match (both empty) |
| **roles** | ⚠️ local has 1 extra: **`supabase_functions_admin`** (benign local-CLI role; not Okkhor-owned) |
| **columns** | ❌ local has 2 extra: **`episodes.description`**, **`episodes.tags`** |

Drilling the column diff to the migration ledger (**§5.4 finding #8**) pins the cause exactly:

- local `schema_migrations` = **58** rows; QA `schema_migrations` = **57**.
- **Only-local migration:** `20261207010000_add_episode_description_tags` — which adds exactly the two
  columns above. It exists in the repo at
  [20261207010000_add_episode_description_tags.cjs](file:///c:/Users/USER/New%20folder/migrations/20261207010000_add_episode_description_tags.cjs)
  but is **untracked in git** (`??`), i.e. the episodes description/tags feature is **uncommitted
  working-tree work**. QA therefore lags local by precisely that one migration.

**Net:** table shape, constraints, indexes, **RLS policies**, and grants are in **full parity**; the
only substantive delta is the single uncommitted migration. Everything else is expected cluster-role
noise.

> Note: QA's MCP `list_migrations` reports only **2** entries — it reads Supabase's own
> `supabase_migrations.schema_migrations`, which Okkhor **does not use** (`node-pg-migrate` →
> `schema_migrations`). Do not treat that tool's output as the app migration ledger.

### 5.5 CI label drift (doc-only)

[ci.yml:161](file:///c:/Users/USER/New%20folder/.github/workflows/ci.yml#L161) labels the
`postgres-integration` job "all **26** PostgreSQL tables"; the live count is **43**. Cosmetic
doc-drift in a workflow comment — worth a one-line correction.

---

## 6. Triage recommendation

| Priority | Item | Effort |
|----------|------|--------|
| P0 | ~~Gate `url`-provider `members_only` playback (#1)~~ **DONE 2026-12-07** — publish-time rejection in `assertPublishableEpisode` + seeded gated episode flipped to `hls` (see §3.1) | S–M |
| P1 | Replace the 25 `return null` guards with the restricted card / redirect (#3) | S |
| P2 | Decide keep-or-remove for the 13 consumer-less routes (#2) — document as ops-only or delete | S |
| P3 | Harden scholar-os/studio sub-pages with a per-page (or edge) role guard (#4) | S |
| P3 | Point local `DATABASE_URL` at `okkhor_app` so local dev exercises RLS (#5) | S |
| — | Commit + deploy `20261207010000_add_episode_description_tags` to close the QA schema lag (#8) | XS |
| — | Fix the stale "26 tables" CI label (#9) | XS |
| — | Build the deferred audit-trail viewer (WP-E) and login-history list when scheduled (§2) | M |

The audit itself made **no code changes**. The single security-relevant defect (**#1**) was
subsequently fixed on 2026-12-07 — publish-time rejection plus a broker-routed seed (§3.1); the
remaining items above await triage.

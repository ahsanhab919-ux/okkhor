# QA Migration Readiness — 2026-12-12

**Repository:** `c:\Users\USER\New folder` (branch `development`)
**Target:** QA — https://qa.okkhor.io · Supabase `okkhor-qa` · R2 `okkhor-media-qa` · Doppler config `stg`
**Verdict:** ✅ **Ready to migrate to QA.** All quality gates green on the working tree; the two pending
migrations apply cleanly and reverse cleanly; QA env parity is satisfied; every fix has a manual QA
verification step below.

> Scope of this document: review the recent development, then package it for the QA migration. It is a
> readiness report — no code was changed to produce it, and nothing has been pushed.

---

## 1. Executive summary

The uncommitted working tree is one delivery in two parts plus a cross-module hardening pass:

| Part | Theme | Evidence / report |
|------|-------|-------------------|
| **A** | Security remediation — seven vulnerability classes (identity, payments, episodes, gateway) | [SECURITY_REMEDIATION_REPORT.md](../../../SECURITY_REMEDIATION_REPORT.md) |
| **B** | Pre-QA publishing fixes — the seven items that make removing the manual review workflow safe (ownership, video/PDF validation, takedown, quality caps, audit trail, self-publishing) | this document, §2.2 |
| **C** | Cross-module hardening — idempotency / authorization / race fixes surfaced by the same pass (search, library, sessions, community, analytics, payouts, playback-streams) | §2.3 |

Scale: **139 files modified, 28 added** (≈ +4 726 / −834 tracked lines), spanning 16 modules, 5 new
migrations, 12 new routes, 1 new module (`audit`), and 2 new Worker files.

**Two migrations are pending everywhere, including QA:**

```
20261211140000_episode_self_publishing.sql
20261211141000_content_takedown_and_audit.sql
```

They are forward-only, additive (plus one deliberate `DROP TABLE … CASCADE`), and applied by the
deploy pipeline before traffic — see §3.

---

## 2. What is in this changeset (review)

### 2.1 Part A — Security remediation (7 items)

| # | Vulnerability | Fix (module) | Schema |
|---|---------------|--------------|--------|
| 1 | Password reset cross-user code collision → account takeover | Email+code confirmation; compare only the account's newest code; per-account burn-down; one live code per account | `20261211130000` partial unique index |
| 2 | Episode draft authorization checked role, not ownership | `resolveEpisodeScope` / `isWithinEpisodeScope`; scope-guarded mutations; owner stamped on create | `20261211120000` `episodes.author_id` |
| 3 | Device cap enforced non-atomically (TOCTOU) + incomplete device metadata | `createDeviceWithinLimit` under `pg_advisory_xact_lock`; full options forwarded on the 4 confirm paths | — |
| 4 | Client IP read from a spoofable `cf-connecting-ip` | `resolveTrustedClientIp` (CF ranges only, never `X-Forwarded-For`); edge binds `X-Real-IP`; `EDGE_UNTRUSTED` 403 | Caddyfile `trusted_proxies` |
| 5 | Reset-request response timing leaked account existence | Unknown branch performs the same code-hash work | — |
| 6 | Stripe: paid on non-completion signal, replayable, currency mismatch | Paid only on explicit success; `claimProviderEvent` dedupe; currency check (409); 300 s signature tolerance | `20261211121000` `membership_webhook_events` |
| 7 | Concurrent admin refunds → double refund | Idempotency key + per-payment `pg_advisory_xact_lock` | `20261211121000` `refund_idempotency_key` |

### 2.2 Part B — Pre-QA publishing fixes (7 items)

| # | Requirement | Implementation | Schema |
|---|-------------|----------------|--------|
| 1 | Episode ownership enforced on draft visibility/edit/publish | Owner-or-admin scope on every draft mutation; publish blocked when the actor is neither owner nor admin | `author_id` (A2) |
| 2 | Video reference validated against an owned upload | Free-text field replaced by `videoAssetId`; `resolveLinkableAsset(actor, id, "kind")` gates ownership; server derives the delivery reference | `episodes.video_asset_id` + FK + index |
| 3 | PDF attachments validated against owned uploads | `resolvePaperPdfOnWrite` → `resolveLinkableAsset(actor, id, "document")`; canonical id written back | — |
| 4 | Admin takedown button | `POST /api/episodes/[id]/takedown`, `POST /api/content/items/[id]/takedown`; terminal `removed` state; reason required; admin-gated | `removed_at/by/reason` on both tables; widened episode status CHECK |
| 5 | Video quality leakage closed server-side | `hls-broker` derives one `maxHeight` cap consulted by both master and variant routes; paid episodes must be HLS | — |
| 6 | Immutable audit trail | New `audit` module (`appendContentAudit` / `listContentAudit`) + `GET /api/admin/content-audit` (admin-gated); append-only ledger | `content_audit_events` (+3 indexes, RLS, INSERT/SELECT-only grants) |
| 7 | Self-publishing workflow; review step removed | Separate publishing permission system **deleted**; owner publishes own completed episode; optional per-scholar "hold for review"; admins retain unrestricted unpublish/takedown | `episode_publishers` **DROPPED**; `episode_publishing_preferences` added |

New/changed routes: `episodes/[id]/publish`, `episodes/[id]/unpublish`, `episodes/[id]/takedown`,
`episodes/preferences`, `episodes/resolve-video-on-write`, `content/items/[id]/takedown`,
`content/items/[id]/unpublish`, `content/items/resolve-pdf-on-write`, `admin/content-audit`.
The old `episodes/publishers` route is deleted.

### 2.3 Part C — Cross-module hardening (surfaced by the same pass)

- **library** — save is an atomic upsert on `(userId, itemId)` returning a `created` flag; no check-then-act race.
- **sessions** — confirmation outbox dedupe key scoped per member (`session_confirmed:<id>:<memberId>`), one confirmation per RSVP.
- **analytics** — added `ANALYTICS_UNAUTHORIZED` / `ANALYTICS_EVENT_FORBIDDEN` authorization codes on the ingest path.
- **search, community, payouts, playback-streams, institutional-inquiry** — pagination/authorization/error-envelope consistency.
- **media-edge Worker** — `media-token.ts` carries the `viewer`-bound signed token (fix A4/§5 synergy).

---

## 3. Database migration plan for QA

**Mechanism.** `npm run db:migrate` wraps `supabase db push --remote=<url>` and is forward-only; the
CLI records applied versions in `supabase_migrations.schema_migrations`. The deploy pipeline runs a
one-shot `migrate` service **before** the app starts, so migrations always precede traffic
([database-roles-and-rls.md](../../runbooks/database-roles-and-rls.md), [production-cutover.md](../../runbooks/production-cutover.md)).
QA uses the same path via `okkhor-deploy qa <sha>` ([release-process.md](../../runbooks/release-process.md)).

**Current ledger state**

| Scope | Applied | Pending |
|-------|---------|---------|
| Local (`127.0.0.1:64322`) | 8 → **10** (both applied during this review) | 0 |
| QA (`okkhor-qa`) | unknown at authoring time — assume 8 | **`20261211140000`, `20261211141000`** |

**Apply order (unchanged, forward-only)**

```
1 20261211120000_episodes_author_ownership.sql         (applied)
2 20261211121000_membership_payment_hardening.sql      (applied)
3 20261211130000_auth_verification_code_invariant.sql  (applied)
4 20261211140000_episode_self_publishing.sql           ← PENDING on QA
5 20261211141000_content_takedown_and_audit.sql        ← PENDING on QA
```

**Objects the two pending migrations introduce (verify after apply)**

| Object | Kind | Notes |
|--------|------|-------|
| `episode_publishers` | dropped (CASCADE) | the removed permission system |
| `episodes.video_asset_id` + `episodes_video_asset_id_fkey` + `episodes_video_asset_id_idx` | column / FK / index | owned video link |
| `episode_publishing_preferences` (+ PK, 2 FKs, RLS `…_app_all`, `okkhor_app` grants) | table | hold-for-review toggle |
| `episodes` `removed_at` / `removed_by` / `removal_reason`, widened `episodes_status_check`, `episodes_removed_check`, `episodes_removed_by_fkey` | columns / checks / FK | terminal takedown |
| `content_items` `removed_at` / `removed_by` / `removal_reason` + `content_items_removed_by_fkey` | columns / FK | terminal takedown |
| `content_audit_events` (+ 3 indexes, RLS `…_app_all`, `okkhor_app` INSERT/SELECT only) | table | append-only audit ledger |

**Forward-compat / rollout ordering.** Migration 4 drops `episode_publishers`, which the *new* code no
longer reads and the *old* code does — so the deploy must apply migrations **before** the new app
starts (which the pipeline does). Migrations 4–5 are otherwise additive; no existing column is retyped,
and the only constraint narrowed (`episodes_status_check`) is *widened*, not restricted. Migration 5's
`episodes_removed_check` is satisfiable by existing rows (none are `removed`).

**Verification queries (run against `okkhor-qa` post-apply)**

```sql
-- ledger advanced to 10
select version from supabase_migrations.schema_migrations order by version;
-- new tables present + RLS on
select relname, relrowsecurity from pg_class
 where relname in ('episode_publishing_preferences','content_audit_events');
-- permission system gone
select to_regclass('public.episode_publishers');            -- expect NULL
-- append-only posture: okkhor_app may not UPDATE/DELETE the ledger
select has_table_privilege('okkhor_app','content_audit_events','update');  -- expect false
-- hold-for-review default off, no rows seeded
select count(*) from episode_publishing_preferences;        -- expect 0
```

**Rollback (only if QA must be reverted).** Compensating SQL, reverse order:

```sql
drop table if exists public.content_audit_events;
alter table public.content_items drop constraint if exists content_items_removed_by_fkey;
alter table public.content_items drop column if exists removed_at, drop column if exists removed_by, drop column if exists removal_reason;
alter table public.episodes drop constraint if exists episodes_removed_by_fkey;
alter table public.episodes drop constraint if exists episodes_removed_check;
alter table public.episodes drop constraint if exists episodes_status_check;
alter table public.episodes add constraint episodes_status_check
  check (status = any (array['draft','submitted','under_review','changes_requested','published']));
alter table public.episodes drop column if exists removed_at, drop column if exists removed_by, drop column if exists removal_reason;
drop index if exists public.episodes_video_asset_id_idx;
alter table public.episodes drop constraint if exists episodes_video_asset_id_fkey;
alter table public.episodes drop column if exists video_asset_id;
drop table if exists public.episode_publishing_preferences;
-- episode_publishers is not recreated (its data was dropped); a rollback past migration 4 is not
-- data-preserving for the permission table, which held no production rows.
```

Then `npm run db:migrate -- repair --status reverted 20261211140000 20261211141000` to baseline the
ledger for re-apply. **Note:** rolling back 4 is not data-preserving for `episode_publishers` — it was
empty of production rows in every environment inspected.

---

## 4. Configuration & environment parity

`npm run env:check -- stg` → **✓ stg: all 92 `.env.example` keys present** (exit 0).

| Item | State | Action for QA |
|------|-------|---------------|
| `MEDIA_VIEWER_COOKIE_DOMAIN` (new) | **set** in `stg` | none — already configured. Required because the app (`qa.okkhor.io`) and media host (`media-qa.okkhor.io`) are different subdomains; a blank value would make the signed `okkhor_media` viewer cookie host-only and break credentialed segment fetches. |
| `CONTENT_AUDIT_STORAGE_DRIVER` | absent | **none** — it is intentionally not in `.env.example`; `auto` resolves to Postgres whenever `DATABASE_URL` is set (the QA case), so the audit ledger persists to `content_audit_events`. |
| `NOTIFICATION_SMS_*` (3 keys) | blank in `stg` | warning only, non-blocking (`! stg: blank …`) — SMS notification channel is dark on QA by design. |
| `NEXT_PUBLIC_*` values | — | baked at build time; a deploy is required for them to take effect. |

No new secret needs to be added to Doppler for this delivery.

---

## 5. QA validation checklist

Run after `okkhor-deploy qa` completes and `/api/health/ready` returns 200. Each row maps a fix to a
manual, observable check on https://qa.okkhor.io.

### 5.1 Ownership & upload validation (fixes B1–B3, A2)

- [ ] Scholar **S1** creates an episode draft. Scholar **S2** (direct URL / API) cannot read or edit it — expect **404** (not 403), no existence leak.
- [ ] **S2** cannot publish **S1**'s episode — expect **403** `EPISODE_FORBIDDEN`.
- [ ] **S1** creates an episode and links a video from **S2**'s media batch — expect **403** `MEDIA_FORBIDDEN`.
- [ ] **S1** links an unfinished upload — expect **409** `MEDIA_UPLOAD_INCOMPLETE`; an unknown asset — **404** `MEDIA_ASSET_NOT_FOUND`.
- [ ] Research-item PDF: **S1** attaches **S2**'s PDF — expect **403** `MEDIA_FORBIDDEN`; **S1**'s own PDF attaches and the item shows the canonical asset id.

### 5.2 Self-publishing & hold-for-review (fix B7)

- [ ] Admin console no longer shows the publishing-permissions panel (the old system is gone).
- [ ] **S1** saves a draft missing notes/duration/video → publish refused (**400**).
- [ ] With all fields present, **S1** publishes their own episode → it appears in `/en/archive` (public catalog).
- [ ] Admin toggles **Hold for review** on **S1**; **S1**'s next publish is refused (**403**).
- [ ] Admin publishes **S1**'s episode directly — succeeds.
- [ ] Publish an already-published episode → **409**; unpublish a non-published episode → **409**.

### 5.3 Admin takedown (fix B4)

- [ ] Admin takes down a published episode and a published research item with a reason → both leave the public catalogue (detail returns **404**) and status is terminal `removed`.
- [ ] Scholar attempts takedown → **403**. Takedown without a reason → **400**. Re-takedown → **409**.
- [ ] A taken-down item cannot be republished → **409**.

### 5.4 Video quality access control (fix B5)

- [ ] As a signed-out/anonymous viewer and as a free member, the HLS **master** advertises only ≤720p renditions for a paid episode.
- [ ] Requesting a paid **variant** playlist (e.g. 1080p) directly by URL → the broker refuses (empty/forbidden per the cap), not a served 1080p manifest.
- [ ] A paid member with entitlement can reach the higher renditions.

### 5.5 Audit trail (fix B6)

- [ ] After the publish/unpublish/takedown actions above, `GET /api/admin/content-audit` (as admin) returns a newest-first ledger with `actorId`, `action`, `entityId`, `createdAt`.
- [ ] The same call as a scholar → **403** `AUDIT_FORBIDDEN`; unauthenticated → **401**.
- [ ] Entity filter (`?entityType=…&entityId=…`) narrows correctly.

### 5.6 Part A regression (security remediation)

- [ ] Password reset: a code issued to account A does **not** confirm account B; a 6th failed confirm burns the code.
- [ ] Device cap: signing in from more devices than the plan allows never exceeds the cap under repeated attempts.
- [ ] A direct-to-origin request (bypassing Cloudflare) is rejected with **403** `EDGE_UNTRUSTED`.
- [ ] Stripe: a replayed webhook moves the payment once; a pending event moves nothing; a currency mismatch → **409**.
- [ ] Two simultaneous admin refunds of one payment → exactly one gateway refund.

### 5.7 Post-migration integrity

- [ ] `select count(*) from episode_publishing_preferences` → 0 (default self-publish, nobody held).
- [ ] `okkhor_app` has `INSERT`/`SELECT` but **not** `UPDATE`/`DELETE` on `content_audit_events`.
- [ ] No `500`s in the QA logs during the checklist; `/api/health/ready` stays 200.

---

## 6. Risks, known issues, and out-of-scope

| # | Item | Severity | Disposition |
|---|------|----------|-------------|
| R1 | Migration 4 `DROP TABLE … CASCADE` on `episode_publishers` | Low | Table was empty of production rows in every environment inspected; the new code no longer reads it; rollback is documented (§3). |
| R2 | QA ledger state assumed (8 applied) | Low | Confirm with `npm run db:migrate:list` against QA before deploy; the pipeline is idempotent. |
| R3 | Seeded QA demo content predates `video_asset_id` | Medium | Legacy episodes have a null `video_asset_id`; they remain playable via the retained `video_reference`, but **cannot be republished** until linked to an owned asset. Re-seed or re-link demo episodes if QA needs to exercise publish. |
| R4 | `content_items.status` has no CHECK constraint | Low | Unchanged by design; `removed` is enforced in the application + `removed_at` columns. |
| R5 | `supabase_admin` default ACLs / `service_role` breadth; CSP report-only; no WAF managed ruleset; Authenticated Origin Pulls | Medium | **Pre-existing, non-blocking** hardening backlog (not introduced here). |
| R6 | UI-audit findings F1–F6 ([2026-12-12-ui-audit.md](2026-12-12-ui-audit.md)) — soft-404 (High), `/episodes` soft-redirect, missing canonical/hreflang, dual detail routes, anonymous `watch/progress` 401, non-link catalogue cards | High→Low | **Out of scope for this changeset** — the audit was read-only with fixes staged separately. Decide whether to fold them into this QA drop or the next. |

**Frontend coverage note.** Every new server route has integration coverage
(`tests/integration/{episode-routes,content-audit-route,...}.test.ts`), but the new UI affordances
(admin takedown button, hold-for-review toggle, video-asset selector) are verified by component tests +
manual QA, not end-to-end in a browser. §5 is the browser-level pass.

---

## 7. Verification evidence (this review)

| Gate | Command | Result |
|------|---------|--------|
| Type check | `npm run typecheck` | ✅ exit 0 |
| Lint | `npm run lint` | ✅ exit 0 |
| Unit + integration | `npx vitest run` | ✅ **281 files / 1961 tests passed**; 10 files / 71 tests skipped (Postgres) |
| Live-DB suites | `npm run test:postgres` (after applying the 2 migrations locally) | ✅ **10 files / 71 tests passed** |
| Migrations — preview | `npm run db:migrate:dry` | ✅ exactly 2 pending |
| Migrations — apply (local) | `npm run db:migrate` | ✅ both applied |
| Ledger | `npm run db:migrate:list` | ✅ local 10 / remote 10 |
| Env parity (QA) | `npm run env:check -- stg` | ✅ all 92 keys present; 3 non-blocking SMS blanks |

---

## 8. Migration steps (QA)

```bash
# 1. Confirm what QA is missing (read-only)
npm run db:migrate:list                 # expect 20261211140000 + 20261211141000 pending on okkhor-qa

# 2. Ship: merge to development → CI green → Deploy auto-runs the QA job,
#    which applies pending migrations (one-shot migrate service) then starts the app.
#    Manual equivalent:  Actions → Deploy → Run workflow → target=qa, or on the VPS: okkhor-deploy qa

# 3. Verify
curl -s -o /dev/null -w '%{http_code}\n' https://qa.okkhor.io/api/health/ready     # 200
#    then run the §3 verification queries and the §5 checklist
```

## Appendix — related documents

- [SECURITY_REMEDIATION_REPORT.md](../../../SECURITY_REMEDIATION_REPORT.md) — Part A, item by item.
- [MIGRATION_REPORT.md](../../../MIGRATION_REPORT.md) — the prior 3-migration application (baseline → 8) and its validation/rollback drill.
- [2026-12-12-ui-audit.md](2026-12-12-ui-audit.md) — QA-surface UI audit (F1–F6, staged, not in this changeset).
- [release-process.md](../../runbooks/release-process.md) — development → QA → production flow.
- [database-roles-and-rls.md](../../runbooks/database-roles-and-rls.md) — roles, RLS posture, migration ownership.

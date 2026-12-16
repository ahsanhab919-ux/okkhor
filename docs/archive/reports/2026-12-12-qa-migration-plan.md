# QA Migration Plan — 2026-12-12

- Status: `Phases 0 + 2 verified` — Phase 1 correctly skipped; Phase 3 (manual QA sign-off) outstanding. See §0.1.
- Target: **QA** — https://qa.okkhor.io · Supabase `okkhor-qa` · R2 `okkhor-media-qa` · Doppler `stg`
- Branch: `development` (HEAD `0664cf3`)
- Companion: [2026-12-12-qa-migration-prep.md](2026-12-12-qa-migration-prep.md) (readiness report; **its §3 ledger assumption is now superseded — see §0**)
- Deliverable: this plan only. No commands were run against QA, no code changed.

---

## 0. Verified current state — read this first

The readiness report assumed QA was at ledger 8 with two migrations **pending**. That
assumption is **no longer true**. Verified evidence:

| # | Check | Command | Observed |
| --- | --- | --- | --- |
| 1 | Changeset is pushed (not uncommitted) | `git status -sb` / `git rev-list --left-right --count origin/development...development` | `0 0` — `development` == `origin/development`; HEAD `0664cf3` |
| 2 | A QA deploy ran after the changeset landed | `gh run list --workflow=Deploy` | Run `48840942332`, `deploy-qa`, **success**, 2026-12-11T17:51:50Z |
| 3 | That deploy was the `development` head | `gh run view 48840942332` | triggered by CI success on `development` @ `0664cf3` (CI run `48840133271`) |
| 4 | Migrations run **before** the app starts | [docker-compose.prod.yml](../../../infrastructure/docker-compose.prod.yml#L113-L118) | app `depends_on: migrate: condition: service_completed_successfully` |
| 5 | QA is live on that build | `GET https://qa.okkhor.io/api/health/ready` | **200** `{"status":"ready","database":"connected","scheduler":{"state":"running","leader":true},"outbox":{"pending":0,"failed":0}}` |

**Conclusion.** Because the app container cannot start until the one-shot `migrate`
service exits `0` (row 4), and `deploy-qa` succeeded with a passing health check (rows
2, 5), migrations `20261211140000` and `20261211141000` are **already applied on QA**.

The remaining work is therefore **verification and functional QA sign-off**, not an
apply. Phase 1 (apply) is retained as a fallback for the unexpected case where Phase 0
shows the ledger still behind.

> Why still verify? A green deploy is strong but indirect evidence of ledger contents;
> it proves the app *started*, not which versions the ledger holds. Phase 0 is the
> only authoritative check and is cheap.

### 0.1 Execution record (run 2026-12-12)

**Phase 0 — ledger check.** `doppler run --config stg -- node ./scripts/db-migrate.mjs list`
→ Local and Remote identical across all 10 versions, ending at `20261211141000`.
**Gate result: already applied → Phase 1 skipped.**

**Phase 2 — schema verification** (read-only queries against `okkhor-qa` via the owner
connection from Doppler `stg`):

| Check | Query | Result | Expected | Verdict |
| --- | --- | --- | --- | --- |
| Ledger | `select version from supabase_migrations.schema_migrations order by version` | 10 rows, last `20261211141000` | ends at `…141000` | ✅ |
| RLS on new tables | `pg_class.relrowsecurity` | both `true` | `true` | ✅ |
| Permission system gone | `to_regclass('public.episode_publishers')` | `null` | `null` | ✅ |
| Audit ledger append-only | `has_table_privilege('okkhor_app', …)` | select `t`, insert `t`, update **`f`**, delete **`f`** | update/delete `false` | ✅ |
| Default self-publish | `count(*) from episode_publishing_preferences` | `0` | `0` | ✅ |
| Video link column | `information_schema.columns` | `video_asset_id`, nullable `YES` | present, nullable | ✅ |
| Video link index | `pg_indexes` | `episodes_video_asset_id_idx` | present | ✅ |
| Takedown columns | `information_schema.columns` | 6 rows — `removed_at`/`removed_by`/`removal_reason` on both `episodes` and `content_items` | 6 | ✅ |

Every Phase 2 assertion passed; no compensating action was required.

**Phase 3 — outstanding.** Requires a human tester on https://qa.okkhor.io with two
scholar accounts and an entitled paid member (risk R5). Not performed by this run.


---

## 1. What the two migrations change (verification inventory)

| Object | Kind | Migration |
| --- | --- | --- |
| `episode_publishers` | **dropped** (`DROP TABLE … CASCADE`) | `20261211140000` |
| `episodes.video_asset_id` + `episodes_video_asset_id_fkey` + `episodes_video_asset_id_idx` | column / FK / index | `20261211140000` |
| `episode_publishing_preferences` (PK, 2 FKs, RLS `…_app_all`, `okkhor_app` grants) | table | `20261211140000` |
| `episodes.removed_at` / `removed_by` / `removal_reason`, widened `episodes_status_check`, `episodes_removed_check`, `episodes_removed_by_fkey` | columns / checks / FK | `20261211141000` |
| `content_items.removed_at` / `removed_by` / `removal_reason` + `content_items_removed_by_fkey` | columns / FK | `20261211141000` |
| `content_audit_events` (+ 3 indexes, RLS `…_app_all`, `okkhor_app` **INSERT/SELECT only**) | table | `20261211141000` |

Both are forward-only and additive except the deliberate `DROP TABLE episode_publishers
CASCADE`. Apply order is fixed: `20261211140000` → `20261211141000`.

---

## 2. Execution plan

### Phase 0 — Confirm the ledger (read-only, required gate)

**Purpose:** prove QA's ledger state before deciding whether Phases 1–2 are needed.
**Owner:** Release engineer (has QA/Doppler `stg` access).

Run **one** of the following; both are read-only.

**Option A — local, via Doppler `stg` (preferred):**

```bash
doppler run --config stg -- node ./scripts/db-migrate.mjs list
# expect both 20261211140000 and 20261211141000 under "applied" (local 10 / remote 10)
```

**Option B — authoritative SQL against `okkhor-qa` (owner connection):**

```sql
select version from supabase_migrations.schema_migrations order by version;
-- expect the list to end at 20261211141000 (ledger = 10)
```

**Gate:**

| Result | Next |
| --- | --- |
| Ledger ends at `20261211141000` | **Skip Phase 1** → Phase 2 (verify objects) → Phase 3 (checklist) |
| Ledger ends before `20261211140000` | Run **Phase 1** (apply), then Phase 2–3 |
| Any other mismatch / partial apply | **Abort.** Do not improvise; escalate to the Engineering Lead with the ledger output. |

### Phase 1 — Apply (fallback only; forward-only, idempotent)

Only if Phase 0 shows the migrations still pending. The applier is ledger-gated, so a
re-run against an already-migrated DB is a no-op.

```bash
# Preferred: the standard QA deploy path (applies pending migrations via the one-shot
# migrate service, then starts the app). The commit SHA must be on `development`.
#   GitHub → Actions → Deploy → Run workflow → target=qa (optional sha)
# or on the VPS:
okkhor-deploy qa 0664cf3
```

Direct-to-DB alternative (bypasses the pipeline; use only if the pipeline is
unavailable and the Lead approves):

```bash
MIGRATION_DATABASE_URL="<qa-owner-url>" npm run db:migrate
```

**Expected:** exit 0; the `migrate` service applies exactly the 2 pending versions.
**Abort if:** the migrator reports a non-zero exit, a constraint error on
`episodes_removed_check`, or an unresolved object conflict — stop, capture output,
escalate. Do **not** hand-edit the QA schema.

### Phase 2 — Verify schema objects (read-only)

Run the readiness report's §3 verification queries against `okkhor-qa`:

```sql
select version from supabase_migrations.schema_migrations order by version;      -- → 10
select relname, relrowsecurity from pg_class
 where relname in ('episode_publishing_preferences','content_audit_events');     -- both t
select to_regclass('public.episode_publishers');                                -- NULL
select has_table_privilege('okkhor_app','content_audit_events','update');       -- false
select count(*) from episode_publishing_preferences;                            -- 0
```

### Phase 3 — Functional QA sign-off (browser pass)

Gated on `/api/health/ready` = 200 (already confirmed). Full checklist:
[readiness §5](2026-12-12-qa-migration-prep.md). Condensed gates:

- [ ] **Ownership (A2/B1–B3)** — cross-user draft read/edit → 404 (no leak); cross-user publish → 403 `EPISODE_FORBIDDEN`; linking another user's media → 403 `MEDIA_FORBIDDEN`.
- [ ] **Self-publishing (B7)** — no publishing-permissions panel remains; owner publishes a complete episode → appears in `/en/archive`; with **Hold for review** on, publish → 403; admin publish still works; republish → 409.
- [ ] **Takedown (B4)** — admin takedown with reason → detail 404, status terminal `removed`; scholar takedown → 403; no reason → 400; re-takedown → 409.
- [ ] **Video quality (B5)** — anonymous/free viewer sees only ≤720p in the HLS master; direct 1080p variant request refused; entitled paid member reaches higher renditions.
- [ ] **Audit trail (B6)** — `GET /api/admin/content-audit` as admin → newest-first ledger; as scholar → 403 `AUDIT_FORBIDDEN`; unauthenticated → 401.
- [ ] **Part A regression** — reset code is account-scoped; device cap holds under repetition; direct-to-origin → 403 `EDGE_UNTRUSTED`; Stripe replay/pending/currency cases; concurrent refunds → one gateway refund.
- [ ] **Integrity** — `episode_publishing_preferences` = 0 rows; `okkhor_app` lacks UPDATE/DELETE on `content_audit_events`; no 500s in QA logs; `/api/health/ready` stays 200.

### Phase 4 — Rollback (only if QA must be reverted)

Compensating SQL, reverse order — see [readiness §3](2026-12-12-qa-migration-prep.md).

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
```

Then baseline the ledger:

```bash
MIGRATION_DATABASE_URL="<qa-owner-url>" node ./scripts/db-migrate.mjs repair --status reverted 20261211140000 20261211141000
```

**Not data-preserving for `episode_publishers`** — its rows were dropped by `CASCADE`
and are not recreated. It held no production rows in any inspected environment.

---

## 3. Ownership

| Workstream | Owner | Responsibility |
| --- | --- | --- |
| Phases 0–2 (ledger, apply, schema verify) | Release engineer | Run the commands, capture output, gate on Phase 0 |
| Phase 3 (functional sign-off) | QA lead | Execute the browser checklist, file defects |
| Rollback decision (Phase 4) | Engineering Lead | Sole authority to trigger a revert |
| Production promotion (future) | Engineering Lead | Separate `development → main` release PR; out of scope here |

## 4. Dependency & ordering

```
Phase 0 (ledger check)  ──gate──►  [pending?] ──yes──► Phase 1 (apply) ──► Phase 2 ──► Phase 3 ──► (Phase 4 only on failure)
                                          └──no──────────────────────────────► Phase 2 ──► Phase 3
```

Phases 2 and 3 are strictly sequential (objects before behavior). Phase 3's checks are
independent of one another and may be run in parallel by one tester.

## 5. Risk register

| # | Risk | Severity | Mitigation |
| --- | --- | --- | --- |
| R1 | **Plan premise is stale** — migration already applied (confirmed §0) | — | Phase 0 proves it; never re-apply blind. `db:migrate` is ledger-gated, so a re-run is a safe no-op. |
| R2 | `DROP TABLE episode_publishers CASCADE` on QA | Low | Table was empty of production rows; old code no longer reads it; rollback documented (Phase 4). |
| R3 | Seeded QA demo episodes predate `video_asset_id` | Medium | Legacy episodes play via retained `video_reference` but **cannot be republished** until re-linked. Re-seed/re-link demo episodes if QA must exercise publish (B7). |
| R4 | `content_items.status` has no CHECK | Low | By design; `removed` enforced in the app + `removed_at`. |
| R5 | Phase 3 needs an entitled paid member and two scholar accounts | Medium | Confirm test fixtures exist on QA before starting; otherwise Part A/B/C items block. |
| R6 | No automated ledger assertion in the deploy | Medium | Phase 0 is manual. Consider adding a post-migrate ledger assertion to the pipeline (aligns with backend-audit **F-3** verifier-coverage gap). |

## 6. Critical-path summary

- **Only blocking step:** Phase 0 (read-only). Everything downstream branches off it.
- **Expected path today:** Phase 0 → *already applied* → Phase 2 → Phase 3 sign-off.
- **Fastest confirmation:** Option A in Phase 0 (`doppler run --config stg … list`).
- **No code changes, no new secrets, no Doppler edits** are required for this delivery
  (`MEDIA_VIEWER_COOKIE_DOMAIN` is already set in `stg`; `NOTIFICATION_SMS_*` blanks are
  non-blocking).

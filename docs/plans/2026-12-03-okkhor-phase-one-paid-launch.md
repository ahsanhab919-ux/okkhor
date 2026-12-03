# Plan: Phase-One Paid Launch (P0) — Okkhor

**Source:** `docs/superpowers/specs/2026-12-02-phase-one-launch-design.md` (§5 acceptance, §6 P0)
**Created:** 2026-12-03 (revised 2026-12-03 after code/status reconciliation)
**Status:** code complete — remaining work is configuration, accounts, and deploy
**Goal:** make Okkhor a **working paid product** — the acceptance criteria in the spec §5 (routes 1–8).
**DB note:** the enterprise database framework (P4/P5) is frozen to **cheap wins only** (see
`2026-12-03-okkhor-database-performance-ops.md` §1a).

---

## Correction to the spec (read this first)

The source spec was authored 2026-12-02 and its §2 assessment is **stale**. It marks commerce,
server-side enforcement, adaptive streaming, and measurement as *Absent*. **They are present in the
repository** — verified by inspection:

| Claimed absent (spec §2) | Actual state (verified) |
|---|---|
| Payment provider | **Present** — `src/modules/membership/infrastructure/providers/{bkash,sslcommerz,stripe}-provider.ts`, `payment-provider-selector.ts` |
| Checkout flow | **Present** — `app/api/payments/checkout/route.ts` |
| Webhook / idempotency | **Present** — `app/api/payments/webhooks/[provider]/route.ts` |
| Server-side enforcement | **Present** — `app/api/episodes/[id]/route.ts` strips `videoReference` for non-members; `src/modules/membership/application/access-service.ts` |
| Adaptive streaming | **Present** — `app/api/media/hls/[episodeId]/master.m3u8/route.ts`, `hls-broker.ts`, migration `20261202120000_create_media_transcode_jobs.cjs` |
| Measurement | **Present** — migration `20261202130000_create_analytics_events.cjs` |

**Conclusion:** the product surface is built. The launch is blocked on **operational configuration,
one external merchant account, and the deploy** — not on writing features.

---

## The gap in one line

The app is a complete paid product in code and is **almost fully configured**; it is blocked on
**(a) live bKash credentials**, **(b) the first-admin phone**, and **(c) applying 10 pending
migrations to `okkhor-prod` + deploy**.

---

## P0 task breakdown (verified 2026-12-03)

| ID | Task | Owner | Deps | Why it blocks launch |
|---|---|---|---|---|
| **L1** | Real email/SMS gateway — **✅ satisfied**: `NOTIFICATION_EMAIL_*` is set to Resend (`https://api.resend.com/emails`); the boot guard `assertNotificationDeliveryConfigured` passes. SMS left empty (optional). | — | — | — |
| **L2** | Live payment credentials — **open: `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` are empty** while `MEMBERSHIP_PAYMENT_PROVIDER=bkash`. **Long pole: merchant KYC.** | user | merchant account | No way to take money |
| **L3** | Remaining prod secrets — **✅ satisfied except `BOOTSTRAP_ADMIN_PHONE` (empty)**: `AUTH_JWT_SECRET`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `REDIS_URL`, R2 keys, `NEXT_PUBLIC_*` all set (verified 2026-12-03). | user | — | Cannot create the first admin (`db:bootstrap-admin` throws without the phone) |
| **L4** | Apply **10 pending migrations** to `okkhor-prod` + bootstrap admin + deploy + tag `v0.1.0` (see "Verified go-live checklist") | deployment-engineer | L2, L3 | Nothing is live |
| **D1** | DB cheap win — statement/idle-in-transaction timeouts — **✅ applied to staging** | backend-engineer | — | — (cheap, isolated) |
| **D2** | DB cheap win — `pg_cron` maintenance — **✅ applied to staging** | backend-engineer | — | — (cheap, isolated) |
| **D3** | DB cheap win — pool sizing + `DB_POOL_MAX` — **✅ documented** (`DB_POOL_MAX=10` stands) | backend-engineer | — | — (cheap, isolated) |

### Post-launch hardening (NOT launch-blocking; from reconciliation)
- CDN-ize cover art / brand assets (spec §4.5) — currently local `public/images/*.webp`.
- bKash robustness increments (only `20261203120000_membership_payment_gateway_ids.cjs` landed).
- Media delivery hardening increments.
- Email ownership verification for email change (spec §5.9).

---

## Verified go-live checklist (2026-12-03)

Evidence gathered directly from Doppler `okkhor/prd` (87 keys) and the migrations directory (45
files). This is the concrete, executable form of L2–L4.

### A. Secret gaps in `okkhor/prd` (14 empty of 87)

Only **two** block a bKash launch:

| Key(s) | State | Needed for |
|---|---|---|
| `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` | **empty** | membership checkout (`MEMBERSHIP_PAYMENT_PROVIDER=bkash`) |
| `BOOTSTRAP_ADMIN_PHONE` | **empty** | first admin (`db:bootstrap-admin` throws without it) |
| `GEMINI_API_KEY` *(optional)* | empty | AI summaries (`auto` → 503 when absent) |

Empty but **not needed** for a bKash launch: `SSLCOMMERZ_STORE_ID/PASSWORD`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `NOTIFICATION_SMS_WEBHOOK_URL/API_KEY/SENDER`, `OPENROUTER_API_KEY`.

Already correct (value shapes verified): `AUTH_JWT_SECRET`; `DATABASE_URL` + `MIGRATION_DATABASE_URL`
→ `okkhor-prod` pooler with `DB_SSL=require`; `REDIS_URL` → Upstash `rediss://`; `R2_*` +
`R2_PUBLIC_BASE_URL=https://media.okkhor.io`; `NEXT_PUBLIC_SITE_URL=https://okkhor.io`;
`NEXT_PUBLIC_CDN_BASE_URL=https://media.okkhor.io`; `NOTIFICATION_EMAIL_*` → Resend; `BKASH_BASE_URL`
live host; `OPERATIONAL_SCHEDULER_ENABLED=true`.

### B. Migrations — `okkhor-prod` is 10 behind (35 → 45)

Verified 2026-12-03 from the prod pooler: `okkhor-prod.schema_migrations` holds **35** rows;
`20261203120000` + `20261203130000` were already applied out-of-band. The 10 remaining, to apply:

```
20261203140000_create_app_roles
20261203150000_enable_rls_all_tables
20261203160000_app_role_policies
20261203170000_consolidate_app_policies
20261203180000_normalize_timestamp_columns
20261203190000_add_password_reset_user_index
20261203200000_add_revenue_amount_check
20261203210000_set_app_role_timeouts
20261203220000_schedule_pg_cron_maintenance
20261203230000_ensure_app_role_grants
```

Staging (`okkhor-qa`) is at **45**. The prod ledger's application order matches the file order
(`check-order` clean), so `db:migrate` will apply exactly these 10 with no reordering error.

```bash
# prefer CI/the deploy workflow; the prod pooler is also reachable from the dev host
doppler run --project okkhor --config prd -- npm run db:migrate
doppler run --project okkhor --config prd -- npm run db:verify:postgres
```

### C. Bootstrap + deploy + tag

```bash
doppler run --project okkhor --config prd -- npm run db:bootstrap-admin
# deploy the app (build with the prd NEXT_PUBLIC_* values), then:
curl -fsS https://okkhor.io/api/health/ready
git tag -a v0.1.0 -m "Release v0.1.0"
```

### D. Known gaps / open decisions

- **App role:** `DATABASE_URL` authenticates as the owner `postgres.<ref>`, not the least-privilege
  `okkhor_app.<ref>` created by P1. Role-level timeouts/RLS bind only after re-pointing it (needs
  `ALTER ROLE okkhor_app WITH PASSWORD`). Connection-level timeouts apply regardless.
- **Prod reachability:** the prod **pooler** (`aws-1-ap-south-1.pooler.supabase.com:5432`) was
  reachable from the dev host on 2026-12-03 (read-only connect + ledger check succeeded), so
  migrations *can* run from here; CI/the deploy workflow remains the preferred path.
- `REPLICA_DATABASE_URL` is a placeholder (read-replica routing is deferred, P4 Task 7).

---

## Dependency matrix (parallelisation)

| Task | Depends on | Parallel-safe with |
|---|---|---|
| L1 Delivery gateway | gateway account (user) | L2, L3, D1–D3 |
| L2 Payment credentials | merchant account (user, external lead time) | L1, L3, D1–D3 |
| L3 Remaining secrets | — | L1, L2, D1–D3 |
| L4 Deploy | L1, L2, L3 | D1–D3 (ride-along) |

**Critical path:** `L2 (merchant KYC) → L4 (deploy)`. L2 is the only step whose duration is outside
the team's control.

## Recommended execution order

1. **Start L2 now** — merchant KYC has the longest lead time; everything else can proceed without it.
2. **L1 + L3** in parallel — fill secrets; verify the boot guard passes locally.
3. **D1–D3 ride-along** — cheap, isolated DB wins at any time.
4. **L4** — migrate, bootstrap, deploy, verify health, tag `v0.1.0`.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Payment merchant KYC lead time | Blocks L2 (and therefore L4) | Start immediately; build/verify against sandbox meanwhile |
| Email/SMS gateway choice | Blocks L1 / prod boot | Resend/SES + a BD SMS gateway is an ops choice, not architectural |
| `NEXT_PUBLIC_*` inlined at build time | Missing values mis-resolve assets after deploy | Set before `up --build` (runbook §1) |
| Migrations are forward-only | A bad rollback crosses a migration boundary | Restore the pre-deploy dump (see `backup-restore.md`) rather than `down` in prod |

# QA Credentials

Centralized reference for the QA sign-in fixtures used to test role-gated behaviour on the QA
environment. Every account listed here has been **provisioned and verified against
`https://qa.okkhor.io`** — the fixture exists, the password resolves, and a live `POST
/api/auth/login` returns a valid authenticated status.

**No password value is stored in this file.** Secrets live in Doppler and are injected at run time;
this document records only the *Doppler key* each password comes from. Treat the key names as the
secret handle.

- Project: Doppler project `okkhor`, config **`stg`** (= QA)
- Target: `https://qa.okkhor.io` (`QA_BASE` to override)
- Database: `remote-supabase` (`aws-0-ap-south-1.pooler.supabase.com`)

## Verify the whole set

```bash
npm run qa:audit      # live audit: DB state + live sign-in probe for every account
npm run qa:bootstrap  # reseed admin + demo users + memberships + role fixtures (idempotent)
```

`qa:audit` prints, per account, its roles, membership, scholar-verification status, TOTP state,
device count, and the live sign-in outcome. It exits with a `SUMMARY` block; every fixture below is
expected to show `pass`.

## Credential matrix

| Category | Account | Roles | Membership | Password source | Live sign-in |
|---|---|---|---|---|---|
| **Super admin** | `admin@okkhor.io` | `learner, scholar, admin, super_admin` | active (`premium`) | `BOOTSTRAP_ADMIN_PASSWORD` | `totp_required` |
| **Admin** (staff, no owner) | `admin.qa@okkhor.io` | `learner, admin` | none | `QA_ROLE_PASSWORD` → `DEMO_SEED_PASSWORD` | `totp_enroll_required` / `totp_required` |
| **Free user** | `free.user@demo.okkhor.io` | `learner` | none | `QA_ROLE_PASSWORD` → `DEMO_SEED_PASSWORD` | `step_up_required` |
| **Paid user** | `elena.rostova@demo.okkhor.io` | `learner, scholar` | active (`standard`) | `DEMO_SEED_PASSWORD` | `step_up_required` |
| **Scholar** | `miriam.gault@demo.okkhor.io` · `elena.rostova@demo.okkhor.io` · `arnab.chatterjee@demo.okkhor.io` | `learner, scholar` (scholar verification `approved`) | active (`standard`) | `DEMO_SEED_PASSWORD` | `step_up_required` |

Additional paid fixture at the **lowest tier** (`mobile`, `maxSignedInDevices: 1`):

| Category | Account | Roles | Membership | Password source | Live sign-in |
|---|---|---|---|---|---|
| Paid (mobile tier) | `nadia.rahman@demo.okkhor.io` | `learner` | active (`mobile`) | `DEMO_SEED_PASSWORD` | `step_up_required` |

The three scholar accounts double as the paid-user fixtures: each has an `approved`
`scholar_verifications` row **and** an active `standard` membership. `admin@okkhor.io` also carries
`learner` and `scholar`.

## Password sources

Password values live only in Doppler; this document records the *key names*.

| Doppler key (config `stg`) | Applies to | Rotation behaviour |
|---|---|---|
| `BOOTSTRAP_ADMIN_PASSWORD` | `admin@okkhor.io` | create-only — never overwrites an existing hash |
| `DEMO_SEED_PASSWORD` | every `*@demo.okkhor.io` account | `qa:seed:demo` re-hashes on conflict |
| `QA_ROLE_PASSWORD` | the role fixtures (`free.user`, `admin.qa`) | `qa:provision-roles` re-hashes on conflict |
| `BOOTSTRAP_ADMIN_EMAIL` | the super-admin email (default `admin@okkhor.io`) | — |

All four keys are **set** in `stg`, so no QA fixture depends on a code default.

Two deliberate asymmetries worth knowing before rotating anything:

- **`admin@okkhor.io` cannot be rotated by re-running a seeder.**
  [`scripts/bootstrap-admin.ts`](../../scripts/bootstrap-admin.ts) is create-only: for an existing
  account it re-asserts the `admin` / `scholar` / `super_admin` roles and leaves the password hash
  untouched. Changing `BOOTSTRAP_ADMIN_PASSWORD` alone therefore does **not** change that account.
- **The demo and role seeders *do* re-hash.**
  [`seed-demo.ts`](../../scripts/seed-demo.ts) and
  [`provision-role-users.mjs`](../../scripts/qa/provision-role-users.mjs) both set
  `password_hash = EXCLUDED.password_hash` on conflict, so changing the key and re-running the
  seeder rotates those accounts. Follow a rotation with `npm run qa:audit` to prove sign-in.

QA does **not** share the production bootstrap secret: `BOOTSTRAP_ADMIN_PASSWORD` holds a
**different** value in `stg` and `prd` (verified).

The `OkkhorDemo2026` literal survives only as a code-level fallback for local runs without Doppler;
it is never reached under `doppler run --config stg`.

Override any fixture address without editing code: `QA_FREE_USER_EMAIL`, `QA_PLAIN_ADMIN_EMAIL`,
`QA_MOBILE_MEMBER_EMAIL`.

## What each sign-in outcome means

- `authenticated` — password accepted and the device is already trusted; no further step.
- `step_up_required` — a member signing in from an unrecognised device; the API issues an email
  step-up. **Expected** for the free and paid fixtures on a clean client.
- `totp_enroll_required` — the account takes the **administrator** branch (`roles.includes("admin")`
  short-circuits before the device logic) and has no **confirmed** authenticator — either no
  credential or an enrolment left pending. This branch re-issues a fresh secret and `otpauth://` URI,
  so it is safe to re-run. `admin.qa@okkhor.io` returns it; `npm run qa:verify` completes enrolment
  (sets `confirmed_at`), after which the account returns `totp_required`.
- `totp_required` — administrator whose authenticator is confirmed (`admin@okkhor.io`).

All four are **PASS** outcomes for `qa:audit`; `401`/`429` are failures.

## Fixtures

The two accounts the demo/admin seeders do not cover are created by
[`scripts/qa/provision-role-users.mjs`](../../scripts/qa/provision-role-users.mjs) (`npm run
qa:provision-roles`, also the last step of `qa:bootstrap`):

| Fixture | User id | Purpose |
|---|---|---|
| `free.user@demo.okkhor.io` | `b4abffb0-7b4c-4954-bcfb-993ab0e79185` | learner **without** membership — paywall / limited-access paths |
| `admin.qa@okkhor.io` | `4ab83881-9547-46aa-8114-e7c86b731c8c` | `admin` **without** `super_admin` — admin console *minus* owner-only controls |

Both are re-verified and stripped of any membership row on every run, so "free" stays free and the
plain admin never inherits the super admin's `premium` device cap.

## Known caveats

- **Device cap.** Only *new* devices are gated (`AUTH_DEVICE_LIMIT_REACHED`, HTTP 409). The `mobile`
  tier allows a single signed-in device, so `nadia.rahman` can be blocked once a test device is
  registered; `qa:provision-roles` clears her stale `auth_devices` rows each run.
- **Rate limits.** Sign-in is throttled per client IP **and** per account (10 attempts / 300s,
  fail-closed → `429 AUTH_RATE_LIMITED`). This is the app behaving as designed (ADR-005 / audit L5) —
  it is **not** weakened for QA. `qa:audit` spaces its probes, and on a `429` it reports
  `THROTTLED`, waits out the full 300s window, and retries (≈8 × 60s budget, longer than the window)
  so a throttle can never be mistaken for a bad credential. It exits non-zero if any account fails or
  stays unverified. If a run reports `THROTTLED`, wait the 300s window out and re-run.
- **`ADMIN_TOTP_BYPASS` is inert on QA.** It is honoured only when `NODE_ENV !== "production"`, and
  QA runs `NODE_ENV=production`. Use the real TOTP flow (`qa:verify`) instead.
- **Trusted-device helper.** `npm run qa:trust-device -- <email>` pre-registers a device and prints a
  `DEVICE_TOKEN` for the `okkhor_device` cookie (feed it to `qa:verify` as `MEMBER_DEVICE_TOKEN`) to
  exercise the known-device path instead of step-up.

## Not usable for QA

These rows exist in the database but have **no known password**, so they are skipped by the audit and
must be ignored when selecting credentials:

- `ahsanhab919@gmail.com` — `learner`, no membership.
- `legacy+…@migrated.okkhor.local` (~38 rows) — migrated records (`[learner]`; four also
  `[learner, scholar, admin]`). No password and not part of the QA fixture set.

## Gap and misconfiguration check

All five required categories are present and verified: super admin, admin (staff), free user, paid
user, and scholar — plus a lowest-tier paid fixture. No credential gap remains, and no permission
misconfiguration was found: roles, memberships, and scholar-verification state match the intended
category for every fixture, and every fixture signs in successfully. Re-run `npm run qa:audit` at the
start of any testing session to re-confirm this against the live environment.

## Verification evidence

Credentials were verified in three layers; all green against QA.

| Layer | Command | Result | Proves |
|---|---|---|---|
| Credential / role state | `npm run qa:audit` | 7/7 `pass`, exit 0 — re-verified after the `stg` `DEMO_SEED_PASSWORD` / `QA_ROLE_PASSWORD` rotation | every fixture's password works and its roles / membership / scholar state match its category |
| Server authorization | `npx vitest run tests/integration/admin-tasks-and-roles-routes.test.ts` | 3/3 pass | `401` unauth · `403` for a learner · admin may grant `scholar` · **only `super_admin` may grant `admin`** — the plain-admin boundary this fixture set exists to exercise |
| Browser (real Chromium) | `npm run test:e2e:public` then `npm run test:e2e:member` | 8/8 + 4/4 pass | signed-out gating (members gate O-4, save gate O-5), a wrong password genuinely rejected (O-7), and a real browser sign-in reaching the protected experience (O-6) |

Run the member suite with `--workers=1`. It is `fullyParallel`, so each member spec would otherwise
sign in on its own worker; serializing keeps the run inside the sign-in rate limit (10/300s), and
running it in the same 300s window as `qa:audit` can otherwise trip the limiter.

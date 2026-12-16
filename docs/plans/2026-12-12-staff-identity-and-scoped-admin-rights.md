# Plan: Staff Identity & Scoped Admin Rights

Source: [2026-12-12-staff-identity-and-scoped-admin-rights-design.md](../superpowers/specs/2026-12-12-staff-identity-and-scoped-admin-rights-design.md) (§2 the decision log D1–D10, §2.1 the YouTube mapping, §3 the identity model & data changes, §4 the portals / cookie classes / owner policy, §5 scholars incl. the deliberate behaviour changes, §6 the 13-scope catalogue and the assignment flow, §7 the migration order, §8 the verification matrix, §10 the touch-point inventory).
Created: 2026-12-12
Status: draft

## Summary

This plan separates the platform's **internal identity** (owner + admins) from its **public identity**
(members), and replaces the all-or-nothing `admin` role with a curated, revocable, audited
**scope-grant** table. It delivers the spec in seventeen file-disjoint tasks, in the order §7
prescribes: the schema migration (Task 1) → the contract types and the audience-carrying token
(Tasks 2–6) → the scope-grant store and the owner sign-in/staff-management service (Tasks 7–8) → the
`/auth/owner` portal, its routes and the owner console (Tasks 9–10) → the edge gate and the staff
layouts (Tasks 11–12) → the per-module `can*` predicates becoming `hasScope` (Tasks 13–15) → the
owner bootstrap (Task 16) → the terminal retirement of the `admin`/`super_admin` role values
(Task 17).

Three properties of the plan matter more than the task list:

- **It is additive until the very end.** `MemberRole` is *introduced* in Task 2 while `UserRole`
  keeps its four values, and the two retired values are only removed in Task 17, after every
  consumer has been converted. This is the code-side echo of §7's graceful deploy window and it is
  what keeps each task's test suite green instead of red.
- **Nothing is rebuilt that already works.** Scholar analytics is already self-scoped (§1.2) and
  `resolveContentScope` already returns **404, not 403** for another author's item. Tasks 13–15
  *change the principal those predicates accept*, they do not re-derive the scoping.
- **Every task ends in a green run of `npm run typecheck`, `npm run lint` and `npm test`.** A task
  that leaves the tree red is not finished.

## Files (whole-plan)

- Create:
  - `supabase/migrations/20261212130000_staff_identity_and_scope_grants.sql` — the columns, the two index swaps, the scope-grant table with its RLS backstop, and the one-time session revocation (Task 1)
  - `src/modules/identity/domain/staff-scopes.ts` — `STAFF_SCOPES`, `StaffScope`, `isStaffScope` (Task 3)
  - `src/modules/identity/domain/staff-authorization.ts` — `isStaff`, `isOwner`, `hasScope`, `ownerScopeSet` (Task 3)
  - `src/modules/identity/infrastructure/staff-scope-repository.ts` — the port, the memory driver, the Postgres driver, `getStaffScopeRepository` (Task 7)
  - `src/modules/identity/application/owner-bootstrap.ts` — `resolveOwnerBootstrapPlan`, `applyOwnerBootstrap` (Task 16)
  - `app/api/auth/owner/login/route.ts`, `app/api/auth/owner/totp/route.ts`, `app/api/auth/owner/totp/enroll/route.ts`, `app/api/auth/owner/refresh/route.ts`, `app/api/auth/owner/logout/route.ts`, `app/api/auth/owner/security-actor.ts` — the owner portal's HTTP surface (Task 9)
  - `app/api/owner/staff/route.ts`, `app/api/owner/staff/[id]/scopes/route.ts`, `app/api/owner/staff/[id]/deactivate/route.ts` — the owner console's staff-management data plane (Task 9)
  - `src/modules/identity/ui/owner-signin-panel.tsx` — the owner credential + TOTP panel (Task 10)
  - `app/(staff)/auth/owner/page.tsx` — the owner sign-in screen (Task 10)
  - `app/(staff)/owner/layout.tsx`, `app/(staff)/owner/page.tsx` — the owner-only staff-management section (Task 10)
  - `src/modules/experience/ui/owner/owner-staff-screen.tsx` — the invite / scope / deactivate screen (Task 10)
  - `src/modules/experience/ui/admin-console/console-nav-scopes.ts` — the path → scope nav map (Task 12)
  - `app/api/content/items/[id]/trash/route.ts`, `app/api/content/items/[id]/restore/route.ts` — the creator's trash and restore endpoints (Task 13)
  - `app/scheduler/content-trash-purge-runner.ts` — the ~30-day `author_trash` purge job (Task 13)
- Modify:
  - `tests/postgres/rls-access-control.test.ts` — add the new table to `BUSINESS_TABLES` (Task 1)
  - `src/modules/identity/domain/auth-types.ts` — `AccountKind`, `StaffTier`, `MemberRole`, the `AccessClaims` union, `AuthSessionRecord.audience`, `UserProfile.accountKind`/`staffTier` (Task 2); `StaffDirectoryEntry` (Task 10); the narrowed unions (Task 17)
  - `src/modules/identity/domain/auth-schemas.ts` — the kind/tier fields and the claim schema (Task 2)
  - `src/modules/identity/domain/auth-config.ts` — owner cookie names, owner TTLs, the owner session cap (Task 4)
  - `src/modules/identity/domain/auth-jwt.ts` — audience-typed mint/verify with absent-`aud`-as-member (Task 4)
  - `docs/configuration.md` — the four new `AUTH_OWNER_*` keys (Task 4)
  - `src/modules/identity/api/auth-http.ts` — the owner cookie class (Task 5)
  - `src/modules/identity/infrastructure/auth-repository.ts`, `postgres-auth-repository.ts`, `auth-store.ts` — `accountKind`/`staffTier` on the user row, `audience` on the session row (Task 6)
  - `src/modules/identity/application/auth-service.ts` — `beginOwnerSignIn`, `confirmOwnerTotp`, portal-bound member/admin sign-in, `inviteStaffAccount`, `grantStaffScope`, `revokeStaffScope`, `listStaffDirectory` (Task 8)
  - `app/api/auth/login/route.ts`, `src/modules/identity/client/session-client.ts`, `src/modules/identity/ui/admin-signin-panel.tsx`, `app/api/auth/refresh/route.ts`, `app/api/auth/admin/totp/route.ts` — the login route's portal binding and the audience-match check (Task 9)
  - `src/modules/experience/i18n/messages/en/identity.ts`, `.../bn/identity.ts` — the `identity.ownerAuth.*` keys (Task 10)
  - `src/modules/identity/client/session-client.ts` — the owner twins `ownerLogin` / `confirmOwnerTotp` / `confirmOwnerRecovery` / `confirmOwnerEnrollment` / `ownerLogout` and the five `owner*` staff-management calls (Task 10)
  - `src/modules/gateway/filters/auth-gate-filter.ts` — route area → required audience (Task 11)
  - `tests/unit/gateway/auth-gate-filter.test.ts` — the audience matrix (Task 11)
  - `app/(staff)/admin-console/layout.tsx`, `app/(staff)/scholar-os/layout.tsx`, `app/settings-session.ts`, `src/modules/identity/application/auth-service.ts` (`getSessionFromAccessToken` returns the claims), `src/modules/experience/ui/admin-console/admin-console-shell.tsx` (a `nav` prop) — staff-only / member-only shells and the scoped nav (Task 12)
  - `src/modules/content/domain/content-state.ts`, `src/modules/content/domain/content-authorization.ts`, `src/modules/content/domain/content-access.ts`, `src/modules/content/domain/content-types.ts`, `src/modules/content/application/content-service.ts`, `src/modules/content/infrastructure/content-store.ts`, `src/modules/content/infrastructure/postgres-content-repository.ts`, `app/api/content/content-actor.ts`, `app/api/content/items/summarize-on-submit.ts`, `app/(staff)/studio/studio-session.ts`, `app/(staff)/studio/layout.tsx`, `app/(staff)/studio/new/page.tsx`, `app/(staff)/studio/[id]/page.tsx`, `app/(staff)/studio/page.tsx`, `app/(staff)/scholar-os/layout.tsx`, `app/(staff)/scholar-os/{analytics,creator-studio,permissions,repository,revenue,wallet}/page.tsx`, `app/(staff)/admin-console/{page,analytics,ai,content/page,content/[id]/page}.tsx`, `app/(site)/[locale]/account/profile/page.tsx`, `app/scheduler/scheduled-jobs.ts` — scopes + creator trash (Task 13)
  - `src/modules/episodes/domain/episode-authorization.ts`, `src/modules/episodes/application/episode-service.ts`, `src/modules/media/domain/media-authorization.ts`, `src/modules/media/application/media-service.ts` — scopes + the episode trash window (Task 14)
  - `src/modules/payments/{domain/payment-authorization,application/payment-service}.ts`, `src/modules/payouts/{domain/payout-authorization,application/payout-service}.ts`, `src/modules/verification/{domain/verification-authorization,application/verification-service}.ts`, `src/modules/communications/{domain/announcement-authorization,application/announcement-service}.ts`, `src/modules/video/{domain/video-authorization,application/video-service}.ts`, `src/modules/operational-calendar/{domain/calendar-authorization,application/calendar-service}.ts`, `src/modules/audit/domain/audit-authorization.ts`, `src/modules/community/{domain/community-authorization,application/community-service}.ts`, `src/modules/curriculum/domain/curriculum-authorization.ts` — the remaining staff predicates become `hasScope` (Task 15)
  - `scripts/bootstrap-admin.ts` — repointed at `applyOwnerBootstrap` (Task 16)
  - `src/modules/experience/ui/admin-console/admin-users-screen.tsx` — drop the retired role values (Task 17)
- Test:
  - `tests/unit/auth-staff-contract.test.ts` (Task 2)
  - `tests/unit/staff-authorization.test.ts` (Task 3)
  - `tests/unit/auth-jwt-audience.test.ts` (Task 4)
  - `tests/unit/auth-http-owner-cookies.test.ts` (Task 5)
  - `tests/unit/auth-session-audience.test.ts` (Task 6)
  - `tests/unit/staff-scope-repository.test.ts`, `tests/postgres/staff-scope-repository.test.ts` (Task 7)
  - `tests/unit/auth-owner-service.test.ts` (Task 8)
  - `tests/integration/auth-owner-routes.test.ts` (Task 9)
  - `tests/unit/owner-signin-panel.test.tsx` (Task 10)
  - `tests/unit/console-nav-scopes.test.ts` (Task 12)
  - `tests/unit/content-scope-and-trash.test.ts` (Task 13)
  - `tests/unit/episode-media-scope-and-trash.test.ts` (Task 14)
  - `tests/unit/scoped-staff-predicates.test.ts` (Task 15)
  - `tests/unit/owner-bootstrap.test.ts` (Task 16)
  - `tests/unit/content-access.test.ts`, `tests/unit/content-authoring.test.ts`, `tests/unit/content-corrections.test.ts`, `tests/unit/content-takedown.test.ts`, `tests/unit/media.test.ts`, `tests/unit/episodes.test.ts`, `tests/unit/payments.test.ts`, `tests/unit/payouts.test.ts`, `tests/unit/communications.test.ts`, `tests/unit/scholar-verification.test.ts`, `tests/unit/community.test.ts`, `tests/unit/curriculum.test.ts`, `tests/unit/learning-path.test.ts`, `tests/unit/membership-service.test.ts`, `tests/unit/tasks.test.ts` — each is updated by the task that changes the predicate it exercises (Tasks 13–15)
  - `tests/unit/auth-service.test.ts`, `tests/integration/auth-routes.test.ts`, `tests/integration/auth-login-stepup.test.ts`, `tests/integration/admin-auth-routes.test.ts`, `tests/unit/admin-auth-service.test.ts`, `tests/unit/auth-session-rotation.test.ts`, `tests/postgres/postgres-repositories.test.ts` — **must stay green** through Tasks 1–16 and are updated only where a task's own step says so (Task 8 for the admin sign-in service, Task 6 for the repositories, Task 17 for the role fixtures)

## Execution notes

- **PowerShell 5.** No heredocs, no `&&`; chain with `;`. Quote any path containing `()` or `[]` —
  `app/(staff)/owner/page.tsx` and `app/api/auth/owner/totp/enroll/route.ts` need quoting in a shell,
  though the `npm run test -- <path>` arguments below are test paths and are safe unquoted. `git` and
  `gh` write progress to stderr, so a clean command can still print `NativeCommandError`; read the
  exit code, not the colour.
- **Order and parallelism.** Task 1 is the only hard prerequisite for everything and must land first.
  Tasks 2, 3, 4 and 7 are then file-disjoint and **parallel-safe** — start them together. **Task 5
  depends on Task 4** (the owner cookie constants); **Task 6 depends on Task 2** (`AccountKind`);
  **Task 8 depends on Tasks 2, 3, 4, 6 and 7**; **Task 9 depends on Tasks 5 and 8**; **Task 10
  depends on Tasks 3 and 9**; **Task 11 depends on Tasks 2 and 4**; **Task 12 depends on Tasks 2, 3
  and 11**; **Tasks 13, 14 and 15 depend on Tasks 2, 3, 8 and 12**; **Task 16 depends on Tasks 2 and
  7**; **Task 17 depends on every other task**. Within a dependency level the tasks are
  parallel-safe because no file appears in two tasks.
- **Two deliberate, disclosed file overlaps.** Everything else in the plan is file-disjoint.
  1. **Task 17 re-touches `auth-types.ts` and `auth-schemas.ts`**, which Task 2 also touches. This is
     unavoidable: narrowing a union type is a **terminal** step — it cannot be done before the code
     that consumes the wide union has been converted, or every one of the ~40 fixtures that still
     writes `roles: ["admin"]` stops typechecking at once. Task 17 is therefore sequenced last and
     its `### Files` block names both files explicitly.
  2. **The seven `app/(staff)/scholar-os/**` pages are touched by Tasks 13, 14 and 15.** Each page
     builds several different actor literals at once — a content actor (Task 13), an episode actor
     (Task 14), a media-batch actor (Task 14) and a payouts actor (Task 15) — and a literal may only
     gain the `claims` field once **its own** actor type does. No task can convert another task's
     literal, because an excess property on a typed literal is a `typecheck` error. These three
     tasks therefore run in **numeric order** (13 → 14 → 15) rather than in parallel, and Task 13's
     `### Files` block names every one of the seven pages. `app/(staff)/studio/**` has the same
     shape but happens to need only the content actor, so it is wholly Task 13's.
- **`ci` must not change colour by accident.** Task 2 is the riskiest task in the plan: it adds the
  `AccessClaims` union without removing anything, so the member variant must keep
  `roles: UserRole[]` (the four-value union) until Task 17. Narrowing it in Task 2 would break
  `tests/integration/auth-middleware.test.ts`, `tests/unit/gateway/auth-gate-filter.test.ts` and
  every `UserProfile` fixture at once. The narrowing lands in Task 17 and nowhere else.
- **API work (AGENTS.md).** Tasks 9 and 11 touch the auth HTTP contract and the edge gate. Read
  `postman/skills/api-engineer/SKILL.md` before either. The contracts are settled by the design: a
  cross-portal sign-in answers the generic `400`/`401` with `Invalid email or password.` and never
  names the portal; the owner routes mirror the admin routes' status codes exactly
  (`tests/integration/admin-auth-routes.test.ts` is the reference). No Postman collection is checked
  in today; if one is added, the owner routes join it.
- **Coverage.** New source under `src/**` and `app/**` counts toward the thresholds
  (`statements 66 / branches 53 / functions 61 / lines 66`). Each task adds the test that exercises
  its new code; the scope predicates, the token audience switch, the nav map and the bootstrap
  planner are pure and fully unit-tested.
- **Secrets never reach a response, the client, or the bundle.** The owner's TOTP secret stays
  encrypted at rest under `AUTH_JWT_SECRET` (§4.4, unchanged machinery); no route returns a scope
  list to anyone but the owner, and none returns another admin's session. The owner cookie class is
  server-set only.
- **The migration is destructive in exactly one place, on purpose.** Task 1's final statement revokes
  every live session (the token shape changed). Your current local session will be signed out when
  the migration runs — that is §7 step 5, not an accident.
- **No commit beyond the task steps.** Each task ends in its own commit; the standing "never commit
  unless asked" still governs — treat the Step 5 messages as the intended history, not an instruction
  to push.

---

## Task 1: The schema — account kind, session audience, scope grants, the two index swaps

**Owner: backend-engineer**

`auth_users` has no account-kind concept and `auth_sessions` has no audience, so nothing downstream
can express "staff" or "member". This task adds both columns, the paired `CHECK` that makes
"exactly one of the two" a database invariant, the partial unique index that makes the owner a
singleton, the scope-grant table with its RLS backstop, the two kind-scoped unique indexes that let
one address hold a member account and a staff account, and the one-time session revocation §7
step 5 calls for.

### Files

- Create `supabase/migrations/20261212130000_staff_identity_and_scope_grants.sql`
- Modify `tests/postgres/rls-access-control.test.ts`

### Step 1: the failing test

**File:** `tests/postgres/rls-access-control.test.ts`

The suite asserts that every business table has row-level security enabled, a policy, and the
`okkhor_app` grants. Adding the new table to `BUSINESS_TABLES` (L25–34) makes the assertion fail
until the migration creates it with the same backstop `auth_sessions` has.

```ts
const BUSINESS_TABLES = [
  // …the existing entries, unchanged…
  "auth_sessions",
  "auth_staff_scope_grants",
  "auth_users",
  // …the existing entries, unchanged…
];
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/postgres/rls-access-control.test.ts
```

Expected: `auth_staff_scope_grants` is reported as a table with no RLS coverage — the table does not
exist yet. (This suite needs the local Postgres stack; `supabase_db_okkhor` is on port 64322.)

### Step 3: add the migration

**File:** `supabase/migrations/20261212130000_staff_identity_and_scope_grants.sql`

```sql
-- Staff identity & scoped admin rights (spec §3, §7). Additive except the two index swaps and the
-- one-time session revocation at the end.
--
-- Two roles hold privileges here: the migration runs as the owner role, and `okkhor_app` is the
-- NOBYPASSRLS application role that must be granted access to every business table.

-- §3.1 — account kind. A `staff` account is the platform's internal identity; a `member` account is
-- every free/paid/scholar user. An account is exactly one of the two, which the paired CHECK below
-- makes unfalsifiable rather than conventional.
ALTER TABLE public.auth_users
  ADD COLUMN "account_kind" text NOT NULL DEFAULT 'member',
  ADD COLUMN "staff_tier"   text;

ALTER TABLE public.auth_users
  ADD CONSTRAINT "auth_users_account_kind_check"
    CHECK ("account_kind" IN ('member', 'staff')),
  ADD CONSTRAINT "auth_users_staff_tier_check"
    CHECK ("staff_tier" IS NULL OR "staff_tier" IN ('owner', 'admin')),
  ADD CONSTRAINT "auth_users_kind_tier_paired_check"
    CHECK (("account_kind" = 'staff') = ("staff_tier" IS NOT NULL));

-- §3.2 — the owner is a singleton, enforced in the database rather than by convention. The partial
-- predicate pins `staff_tier` to one value, so at most one row can satisfy it.
CREATE UNIQUE INDEX auth_users_single_owner
  ON public.auth_users ("staff_tier") WHERE "staff_tier" = 'owner';

-- §7 step 2 — backfill. Every other row keeps its `member` default; the row(s) carrying the retired
-- `super_admin` role become the owner, and any other row carrying `admin` becomes a staff admin. A
-- staff account is structurally not a member (D6, D3), so its member-side `roles` are cleared rather
-- than filtered — leaving `learner`/`scholar` behind would make the account a member/staff hybrid.
UPDATE public.auth_users
SET "account_kind" = 'staff',
    "staff_tier"   = CASE WHEN "roles" @> '["super_admin"]'::jsonb THEN 'owner' ELSE 'admin' END,
    "roles"        = '[]'::jsonb
WHERE "roles" @> '["admin"]'::jsonb OR "roles" @> '["super_admin"]'::jsonb;

-- A `member` row never keeps a retired value. The statement above already converted every such row,
-- so this is a safety net; it filters to the member-side vocabulary so a member keeps its own roles.
UPDATE public.auth_users
SET "roles" = COALESCE(
                (SELECT jsonb_agg(elem)
                   FROM jsonb_array_elements("roles") AS elem
                  WHERE elem = '"learner"'::jsonb OR elem = '"scholar"'::jsonb),
                '[]'::jsonb)
WHERE "account_kind" = 'member'
  AND ("roles" @> '["admin"]'::jsonb OR "roles" @> '["super_admin"]'::jsonb);

-- §3.5 — session audience, stamped at session birth from the account kind.
ALTER TABLE public.auth_sessions
  ADD COLUMN "audience" text NOT NULL DEFAULT 'member';

ALTER TABLE public.auth_sessions
  ADD CONSTRAINT "auth_sessions_audience_check"
    CHECK ("audience" IN ('member', 'staff'));

-- §3.3 — scope grants as auditable rows. The owner holds every scope implicitly and needs no rows.
CREATE TABLE public.auth_staff_scope_grants (
  "user_id"    text        NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  "scope"      text        NOT NULL,
  "granted_by" text        NOT NULL REFERENCES public.auth_users(id),
  "granted_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "scope"),
  CONSTRAINT auth_staff_scope_grants_scope_check CHECK ("scope" IN (
    'content-review','moderation','media-manager','finance','membership-admin',
    'scholar-review','curriculum-editor','community-manager','analytics-viewer',
    'audit-viewer','settings-admin','communications','task-manager'
  ))
);

CREATE INDEX auth_staff_scope_grants_user_idx
  ON public.auth_staff_scope_grants ("user_id");

-- The RLS backstop every other business table carries: RLS on, an `okkhor_app`-only policy, and the
-- four grants. `tests/postgres/rls-access-control.test.ts` asserts all three.
ALTER TABLE public.auth_staff_scope_grants ENABLE ROW LEVEL SECURITY;

CREATE POLICY auth_staff_scope_grants_app_all
  ON public.auth_staff_scope_grants
  FOR ALL TO okkhor_app USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.auth_staff_scope_grants TO okkhor_app;

-- §3.4 — the two unique constraints that block a staff address from co-existing with a member one
-- become kind-scoped. `CONSTRAINT "auth_users_email_key" UNIQUE (email)` is a constraint;
-- `auth_users_phone_number_key` is a standalone partial index.
ALTER TABLE public.auth_users DROP CONSTRAINT "auth_users_email_key";
DROP INDEX public.auth_users_phone_number_key;

CREATE UNIQUE INDEX auth_users_email_kind_key
  ON public.auth_users (lower("email"), "account_kind");

CREATE UNIQUE INDEX auth_users_phone_number_kind_key
  ON public.auth_users ("phone_number", "account_kind") WHERE "phone_number" IS NOT NULL;

-- §7 step 5 — cutover. The access token gained an audience claim, so every token minted before this
-- deploy is revoked once. Staff must sign in again; members would have been treated as members by
-- the absent-`aud` rule, but a one-time revocation is the deterministic choice.
UPDATE public.auth_sessions
SET "revoked_at" = now(), "revoke_reason" = 'admin_revoke'
WHERE "revoked_at" IS NULL;
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/postgres/rls-access-control.test.ts
npm run typecheck
npm run lint
```

Expected: the RLS suite passes with `auth_staff_scope_grants` covered; typecheck and lint are clean
because the migration is SQL and the test edit is a string array.

The backfill's own effect is not asserted here: the per-run Postgres databases start empty, so the
two `UPDATE`s match no rows and every account stays a member. Its one observable consequence — a
converged staff account holds `roles: []`, never a `learner`/`scholar` remnant (D6, §7 step 2) — is
what Task 16's Step 4 live proof checks against the local stack, which does carry the pre-migration
rows.

### Step 5: Commit

```powershell
git add supabase/migrations/20261212130000_staff_identity_and_scope_grants.sql tests/postgres/rls-access-control.test.ts
git commit -m "feat(auth): add account kind, session audience and scope grants" -m "Introduces auth_users.account_kind/staff_tier with the paired CHECK and the single-owner partial index, auth_sessions.audience, and the auth_staff_scope_grants table with its RLS backstop. Replaces the two global unique constraints with kind-scoped equivalents and revokes live sessions once for the token-shape cutover (spec §3, §7)."
```

---

## Task 2: The contract types and the audience-carrying claim union

**Owner: backend-engineer**

Everything downstream reads `UserProfile` and `AccessTokenClaims`. This task adds the vocabulary the
rest of the plan needs — `AccountKind`, `StaffTier`, `MemberRole`, the `AccessClaims` union, the
session `audience` — while deliberately leaving `UserRole` at four values. Narrowing it here would
break the ~40 fixtures that still write `roles: ["admin"]`; that is Task 17's job, after every
consumer has moved.

### Files

- Modify `src/modules/identity/domain/auth-types.ts`
- Modify `src/modules/identity/domain/auth-schemas.ts`
- Create `tests/unit/auth-staff-contract.test.ts`

### Step 1: the failing test

**File:** `tests/unit/auth-staff-contract.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { accessClaimsSchema, staffAccountSchema } from "@/src/modules/identity/domain/auth-schemas";

describe("the staff identity contract", () => {
  it("accepts a member account with member roles only", () => {
    const parsed = staffAccountSchema.parse({
      accountKind: "member",
      staffTier: null,
      roles: ["learner", "scholar"],
    });

    expect(parsed.accountKind).toBe("member");
    expect(parsed.staffTier).toBeNull();
  });

  it("refuses a staff account that carries no staff tier", () => {
    expect(() =>
      staffAccountSchema.parse({ accountKind: "staff", staffTier: null, roles: [] }),
    ).toThrow();
  });

  it("refuses a member account that carries a staff tier", () => {
    expect(() =>
      staffAccountSchema.parse({ accountKind: "member", staffTier: "admin", roles: [] }),
    ).toThrow();
  });

  it("reads an absent audience as a member session", () => {
    const claims = accessClaimsSchema.parse({
      sub: "u-1",
      sessionId: "s-1",
      type: "access",
      emailVerified: true,
      roles: ["learner"],
    });

    expect(claims.aud).toBe("member");
  });

  it("carries the tier and the scopes on a staff claim", () => {
    const claims = accessClaimsSchema.parse({
      sub: "u-2",
      sessionId: "s-2",
      type: "access",
      emailVerified: true,
      aud: "staff",
      staffTier: "admin",
      scopes: ["content-review"],
    });

    expect(claims).toMatchObject({ aud: "staff", staffTier: "admin", scopes: ["content-review"] });
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/auth-staff-contract.test.ts
```

Expected: `auth-schemas.ts` exports neither `staffAccountSchema` nor `accessClaimsSchema`.

### Step 3: add the types and the schemas

**File:** `src/modules/identity/domain/auth-types.ts`

Add above `UserRole`, and extend the profile and the claims. `UserRole` **stays four-valued** — the
`@deprecated` values are removed in Task 17 and nowhere earlier.

```ts
/** The account's identity world (spec §3.1). Exactly one of the two, never both. */
export type AccountKind = "member" | "staff";

/** The internal rank of a `staff` account. `null` for every member. */
export type StaffTier = "owner" | "admin";

/**
 * The member-side role vocabulary (spec §3.6). `roles` is now member-only: staff-ness is
 * `accountKind`/`staffTier`. `MemberRole` is the target type; `UserRole` keeps the two retired
 * values until Task 17 removes them, so no consumer breaks before its own task converts it.
 */
export type MemberRole = "learner" | "scholar";

/** The full role vocabulary. `super_admin` always co-occurs with `admin` (it is a superset marker). */
export type UserRole = MemberRole | "admin" | "super_admin";
```

In `UserProfile`, add:

```ts
  /** `member` for every public account; `staff` for the owner and admins (spec §3.1). */
  accountKind: AccountKind;
  /** Set only when `accountKind === "staff"`; `undefined` for members (spec §3.1). */
  staffTier?: StaffTier;
```

In `AuthSessionRecord`, add:

```ts
  /** The identity world the session was minted in. Stamped from the account kind (spec §3.5). */
  audience: AccountKind;
```

Replace `AccessTokenClaims` with the union, keeping the member variant's `roles` **wide**:

```ts
/**
 * The access-token claim set (spec §3.7). The audience is the security boundary: a member token can
 * never be presented to a staff route and vice versa. During the Task 2–17 window the member
 * variant still accepts `UserRole[]` so untouched fixtures keep typechecking; Task 17 narrows it to
 * `MemberRole[]`.
 */
export type MemberAccessClaims = {
  sub: string;
  sessionId: string;
  phoneNumber?: string;
  emailVerified: boolean;
  aud: "member";
  roles: UserRole[];
  type: "access";
};

export type StaffAccessClaims = {
  sub: string;
  sessionId: string;
  emailVerified: boolean;
  aud: "staff";
  staffTier: StaffTier;
  /** The granted scopes. The owner carries every scope in `STAFF_SCOPES` (spec §3.3). */
  scopes: string[];
  type: "access";
};

export type AccessClaims = MemberAccessClaims | StaffAccessClaims;
```

Keep `AccessTokenClaims` as an alias so the remaining call sites compile until their own task
converts them:

```ts
/** @deprecated use `AccessClaims`; removed in Task 17. */
export type AccessTokenClaims = AccessClaims;
```

**File:** `src/modules/identity/domain/auth-schemas.ts`

The role enum at L70 keeps all four values (Task 17 narrows it). Add:

```ts
/** The member/staff pairing invariant of spec §3.1, applied to a user row. */
export const staffAccountSchema = z
  .object({
    accountKind: z.enum(["member", "staff"]),
    staffTier: z.enum(["owner", "admin"]).nullable(),
    roles: z.array(z.enum(["learner", "scholar", "admin", "super_admin"])),
  })
  .refine((value) => (value.accountKind === "staff") === (value.staffTier !== null), {
    message: "A staff account must carry a staff tier, and a member account must not.",
    path: ["staffTier"],
  });

/**
 * The access-token claim set as it arrives from the verifier (spec §3.7). An absent `aud` reads as
 * `member`, which is what lets a token minted before the deploy keep working (§7, graceful window).
 */
export const accessClaimsSchema = z
  .object({
    sub: z.string().min(1),
    sessionId: z.string().min(1),
    phoneNumber: z.string().optional(),
    emailVerified: z.boolean(),
    aud: z.enum(["member", "staff"]).default("member"),
    staffTier: z.enum(["owner", "admin"]).optional(),
    scopes: z.array(z.string()).optional(),
    roles: z.array(z.enum(["learner", "scholar", "admin", "super_admin"])).optional(),
    type: z.literal("access"),
  })
  .transform((value) =>
    value.aud === "staff"
      ? {
          ...value,
          aud: "staff" as const,
          staffTier: value.staffTier ?? "admin",
          scopes: value.scopes ?? [],
        }
      : { ...value, aud: "member" as const, roles: value.roles ?? ["learner"] },
  );
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/auth-staff-contract.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes; the existing auth suites are untouched because nothing yet produces
the new fields — `UserProfile.accountKind` is added as a required field, so `typecheck` will name
every construction site that must supply it. Fix them in this task (they are all test fixtures and
`auth-store.ts`/`postgres-auth-repository.ts` seeds; where a production mapper is involved, defer it
to Task 6 and give the field a temporary default of `"member"` plus `staffTier: undefined` at the
mapper — Task 6 replaces both with the real column read).

### Step 5: Commit

```powershell
git add src/modules/identity/domain/auth-types.ts src/modules/identity/domain/auth-schemas.ts tests/unit/auth-staff-contract.test.ts
git commit -m "feat(auth): introduce the account-kind contract and the audience claim union" -m "Adds AccountKind, StaffTier and MemberRole, the member/staff AccessClaims union with an absent-aud-reads-as-member default, the session audience field and the user account-kind fields. UserRole deliberately keeps its retired values until the terminal task so no consumer breaks early (spec §3.1, §3.5, §3.7)."
```

---

## Task 3: The scope catalogue and the principal predicates

**Owner: backend-engineer**

The 13 scopes in §6.1 are prose and a SQL `CHECK` today. This task makes them a typed, single-source
constant in code and adds the three predicates every later task calls: `isStaff` (does this audience
belong to the internal world), `isOwner` (the terminal authority) and `hasScope` (does this principal
hold this named power, with the owner holding everything implicitly per §3.3).

### Files

- Create `src/modules/identity/domain/staff-scopes.ts`
- Create `src/modules/identity/domain/staff-authorization.ts`
- Create `tests/unit/staff-authorization.test.ts`

### Step 1: the failing test

**File:** `tests/unit/staff-authorization.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { hasScope, isOwner, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { STAFF_SCOPES, isStaffScope } from "@/src/modules/identity/domain/staff-scopes";

const member = { aud: "member", roles: ["learner"] } as const;
const reader = { aud: "staff", staffTier: "admin", scopes: ["content-review"] } as const;
const owner = { aud: "staff", staffTier: "owner", scopes: [] } as const;

describe("the staff scope catalogue", () => {
  it("names exactly the thirteen curated scopes of the design", () => {
    expect(STAFF_SCOPES).toEqual([
      "content-review",
      "moderation",
      "media-manager",
      "finance",
      "membership-admin",
      "scholar-review",
      "curriculum-editor",
      "community-manager",
      "analytics-viewer",
      "audit-viewer",
      "settings-admin",
      "communications",
      "task-manager",
    ]);
  });

  it("refuses a scope outside the catalogue", () => {
    expect(isStaffScope("content-review")).toBe(true);
    expect(isStaffScope("staff-admin")).toBe(false);
    expect(isStaffScope("")).toBe(false);
  });
});

describe("the principal predicates", () => {
  it("counts only the staff audience as staff", () => {
    expect(isStaff(member)).toBe(false);
    expect(isStaff(reader)).toBe(true);
    expect(isStaff(owner)).toBe(true);
  });

  it("reserves owner for the owner tier", () => {
    expect(isOwner(reader)).toBe(false);
    expect(isOwner(owner)).toBe(true);
    expect(isOwner(member)).toBe(false);
  });

  it("grants a scope only to the principal that holds it", () => {
    expect(hasScope(reader, "content-review")).toBe(true);
    expect(hasScope(reader, "finance")).toBe(false);
    expect(hasScope(member, "content-review")).toBe(false);
  });

  it("gives the owner every scope implicitly, with no grant rows", () => {
    expect(hasScope(owner, "finance")).toBe(true);
    expect(hasScope(owner, "settings-admin")).toBe(true);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/staff-authorization.test.ts
```

Expected: neither module resolves.

### Step 3: add the catalogue and the predicates

**File:** `src/modules/identity/domain/staff-scopes.ts`

```ts
/**
 * The curated admin scope catalogue (spec §6.1). Eleven operational scopes and two read-only ones,
 * mapped 1:1 to console areas. Staff management itself is deliberately absent — creating an admin or
 * changing a scope is owner-only and never delegated (spec §6.1, "Deliberately not assignable").
 *
 * This array is the code mirror of the `auth_staff_scope_grants_scope_check` constraint in
 * `20261212130000_staff_identity_and_scope_grants.sql`; the two must change together.
 */
export const STAFF_SCOPES = [
  "content-review",
  "moderation",
  "media-manager",
  "finance",
  "membership-admin",
  "scholar-review",
  "curriculum-editor",
  "community-manager",
  "analytics-viewer",
  "audit-viewer",
  "settings-admin",
  "communications",
  "task-manager",
] as const;

export type StaffScope = (typeof STAFF_SCOPES)[number];

/** A read-only scope mutates nothing; the console renders its area without write affordances. */
export const READ_ONLY_STAFF_SCOPES: readonly StaffScope[] = ["analytics-viewer", "audit-viewer"];

export function isStaffScope(value: string): value is StaffScope {
  return (STAFF_SCOPES as readonly string[]).includes(value);
}
```

**File:** `src/modules/identity/domain/staff-authorization.ts`

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { STAFF_SCOPES, type StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/**
 * The three predicates that replace `roles.includes("admin")` (spec §6.5, ADR-011 service layer).
 * They take the *claims* rather than a role list, because the account kind and the granted scopes are
 * what the token now carries. A member claim is never staff, whatever its roles say.
 */
export function isStaff(claims: Pick<AccessClaims, "aud">): boolean {
  return claims.aud === "staff";
}

/** The owner tier. The owner reaches the entire staff surface and is the only actor who may manage staff. */
export function isOwner(claims: Pick<AccessClaims, "aud"> & { staffTier?: string }): boolean {
  return claims.aud === "staff" && claims.staffTier === "owner";
}

/**
 * Does this principal hold this named power? The owner holds all thirteen implicitly and needs no
 * grant rows (spec §3.3); an admin holds exactly the scopes granted to it. A member holds none.
 */
export function hasScope(
  claims:
    | (Pick<AccessClaims, "aud"> & { staffTier?: string; scopes?: readonly string[] })
    | undefined,
  scope: StaffScope,
): boolean {
  if (!claims || claims.aud !== "staff") {
    return false;
  }

  if (claims.staffTier === "owner") {
    return true;
  }

  return (claims.scopes ?? []).includes(scope);
}

/** The owner's implicit scope set, used when minting an owner token. */
export function ownerScopeSet(): string[] {
  return [...STAFF_SCOPES];
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/staff-authorization.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes. Nothing else moved: this task only adds files, so the rest of the
suite is untouched.

### Step 5: Commit

```powershell
git add src/modules/identity/domain/staff-scopes.ts src/modules/identity/domain/staff-authorization.ts tests/unit/staff-authorization.test.ts
git commit -m "feat(auth): add the staff scope catalogue and the principal predicates" -m "Adds the 13-scope typed catalogue mirroring the migration CHECK, plus isStaff/isOwner/hasScope. The owner holds every scope implicitly, so no grant rows are needed for it (spec §6.1, §3.3)."
```

---

## Task 4: Audience-aware tokens and the owner configuration

**Owner: backend-engineer**

The access token is minted and verified without any notion of account kind, so a member token and a
staff token are indistinguishable. This task makes the audience part of the token: `signAccessToken`
stamps `aud` from the account kind and picks the TTL for it, and both verifiers read an absent `aud`
as `member` — the property §7's graceful deploy window depends on.

### Files

- Modify `src/modules/identity/domain/auth-config.ts`
- Modify `src/modules/identity/domain/auth-jwt.ts`
- Modify `docs/configuration.md`
- Create `tests/unit/auth-jwt-audience.test.ts`

### Step 1: the failing test

**File:** `tests/unit/auth-jwt-audience.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { signAccessToken, verifyAccessToken, verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

function profile(overrides: Partial<UserProfile>): UserProfile {
  const now = new Date().toISOString();
  return {
    id: "u-1",
    email: "a@example.com",
    displayName: "A",
    locale: "en",
    roles: ["learner"],
    accountKind: "member",
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    ...overrides,
  };
}

describe("the access-token audience", () => {
  it("mints a member token for a member account", async () => {
    const token = await signAccessToken(profile({ accountKind: "member" }), "s-1", "member");
    const claims = await verifyAccessToken(token);

    expect(claims.aud).toBe("member");
  });

  it("mints a staff token carrying the tier and the scopes", async () => {
    const token = await signAccessToken(
      profile({ accountKind: "staff", staffTier: "admin", roles: [] }),
      "s-2",
      "staff",
      ["content-review"],
    );
    const claims = await verifyAccessToken(token);

    expect(claims).toMatchObject({ aud: "staff", staffTier: "admin", scopes: ["content-review"] });
  });

  it("reads an absent audience as a member session, on the origin and on the edge", async () => {
    const legacy = await signAccessToken(profile({}), "s-3", "member");

    for (const verify of [verifyAccessToken, verifyAccessTokenEdge]) {
      const claims = await verify(legacy);
      expect(claims.aud).toBe("member");
    }
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/auth-jwt-audience.test.ts
```

Expected: `signAccessToken` takes two arguments today, so the third is ignored and `claims.aud` is
`undefined` — both assertions fail.

### Step 3: thread the audience through the token

**File:** `src/modules/identity/domain/auth-config.ts`

Add the owner cookie names, the owner TTLs and the owner session cap beside the existing constants:

```ts
/**
 * The owner cookie class (spec §4.3). Distinct names, not a distinct path, so a member and an owner
 * session can never be swapped by rewriting a `Path`. The refresh and the second-factor handle stay
 * narrowed to `/api/auth`; the access cookie is scoped `/` because the page components read it — the
 * same split `setAuthCookies` uses, and the reason spec §4.3's "both `/api/auth`" is applied to the
 * refresh and TOTP handles only.
 */
export const OWNER_ACCESS_TOKEN_COOKIE = "okkhor_owner_access";
export const OWNER_REFRESH_TOKEN_COOKIE = "okkhor_owner_refresh";
export const OWNER_TOTP_TOKEN_COOKIE = "okkhor_owner_totp";

/** The owner's shorter lifetimes (spec §4.4), versus 900 / 604800 for members and admins. */
export const OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS = readPositiveInt("AUTH_OWNER_ACCESS_TTL_SECONDS", 600);
export const OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS = readPositiveInt("AUTH_OWNER_REFRESH_TTL_SECONDS", 43200);

/** Concurrent owner sessions (spec §4.4): two, versus five for an admin and ten for a member. */
export const MAX_ACTIVE_SESSIONS_OWNER = readPositiveInt("AUTH_MAX_ACTIVE_SESSIONS_OWNER", 2);
```

**File:** `src/modules/identity/domain/auth-jwt.ts`

Replace `signAccessToken` and both verifiers. The member TTL keeps its constant; the owner TTL is new.

```ts
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS,
  // …the existing imports…
} from "@/src/modules/identity/domain/auth-config";
import type {
  AccessClaims,
  AccountKind,
  UserProfile,
} from "@/src/modules/identity/domain/auth-types";

/**
 * Signs the access token. The audience is stamped from the account kind and decides both the claim
 * set and the TTL (spec §3.7, §4.4): a member token carries member roles, a staff token carries the
 * tier and the granted scopes, and the owner's token expires sooner.
 */
export async function signAccessToken(
  user: UserProfile,
  sessionId: string,
  audience: AccountKind,
  scopes: string[] = [],
) {
  const claims =
    audience === "staff"
      ? {
          aud: "staff" as const,
          staffTier: user.staffTier ?? "admin",
          scopes,
          emailVerified: user.emailVerifiedAt !== undefined,
          sessionId,
          type: ACCESS_TOKEN_CLAIM_TYPE,
        }
      : {
          aud: "member" as const,
          phoneNumber: user.phoneNumber,
          emailVerified: user.emailVerifiedAt !== undefined,
          roles: user.roles,
          sessionId,
          type: ACCESS_TOKEN_CLAIM_TYPE,
        };

  const maxAge =
    user.staffTier === "owner" ? OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS : ACCESS_TOKEN_MAX_AGE_SECONDS;

  if (getAuthSigningAlgorithm() === "EdDSA") {
    const privateKey = await importPKCS8(getAuthSigningPrivateKey(), "EdDSA");

    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${maxAge}s`)
      .sign(privateKey);
  }

  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(await getAuthSecretKey());
}
```

Both `verifyAccessToken` and `verifyAccessTokenEdge` currently share one body. Extract it once and
have both call it, so the absent-`aud` rule cannot drift between the origin and the edge:

```ts
/**
 * The one claim reader the origin and the edge share. An **absent** `aud` reads as `member` — that is
 * what keeps a token minted before the deploy working until it expires (spec §3.7, §7).
 */
function toAccessClaims(payload: JWTPayload): AccessClaims {
  if (payload.type !== ACCESS_TOKEN_CLAIM_TYPE || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
    throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  if (payload.aud === "staff") {
    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      emailVerified: payload.emailVerified === true,
      aud: "staff",
      staffTier: payload.staffTier === "owner" ? "owner" : "admin",
      scopes: Array.isArray(payload.scopes) ? (payload.scopes as string[]) : [],
      type: "access",
    };
  }

  return {
    sub: payload.sub,
    sessionId: payload.sessionId,
    phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
    emailVerified: payload.emailVerified === true,
    aud: "member",
    roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
    type: "access",
  };
}
```

Then `verifyAccessToken` and `verifyAccessTokenEdge` each become
`return toAccessClaims(await verifyAccessTokenPayload(token))` inside the existing `try`, keeping
their current error message.

**File:** `docs/configuration.md`

Add the four new keys to the environment reference, beside the existing `AUTH_*` entries, in the same
table shape the file already uses:

| Variable | Default | Meaning |
|---|---|---|
| `AUTH_OWNER_ACCESS_TTL_SECONDS` | `600` | The owner's access-token lifetime (§4.4); members and admins stay at 900. |
| `AUTH_OWNER_REFRESH_TTL_SECONDS` | `43200` | The owner's refresh-token lifetime; members and admins stay at 604800. |
| `AUTH_MAX_ACTIVE_SESSIONS_OWNER` | `2` | Concurrent owner sessions; `AUTH_MAX_ACTIVE_SESSIONS_ADMIN` stays 5. |

Also state, in the `ADMIN_TOTP_BYPASS` row, that the flag **never** applies to the owner (spec §4.4).

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/auth-jwt-audience.test.ts
npm run test -- tests/unit/auth-jwt-eddsa.test.ts tests/unit/auth-jwks.test.ts tests/unit/auth-service.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes and the three existing token suites stay green — `AccessTokenClaims`
is still an alias for `AccessClaims`, so the older call sites keep compiling. `signAccessToken` now
takes four arguments; `typecheck` names every caller, and each gains `"member"` as the audience
except the admin path, which Task 8 converts.

### Step 5: Commit

```powershell
git add src/modules/identity/domain/auth-config.ts src/modules/identity/domain/auth-jwt.ts docs/configuration.md tests/unit/auth-jwt-audience.test.ts
git commit -m "feat(auth): stamp the audience on access tokens and add the owner config" -m "signAccessToken takes the account kind, stamps aud, and picks the owner TTL; one shared claim reader serves the origin and the edge, so an absent aud reads as member on both (spec §3.7, §4.4). Adds the owner cookie names, the owner TTL/session-cap keys and their configuration reference."
```

---

## Task 5: The owner cookie class

**Owner: backend-engineer**

`okkhor_access` / `okkhor_refresh` are the member class. The owner needs its own set, because §4.3's
"separate session scope" is only structural if the two cannot be swapped — and a swap is exactly what
a shared cookie name would allow. This task adds the setters and the clearers, mirroring the member
helpers attribute for attribute.

### Files

- Modify `src/modules/identity/api/auth-http.ts`
- Create `tests/unit/auth-http-owner-cookies.test.ts`

### Step 1: the failing test

**File:** `tests/unit/auth-http-owner-cookies.test.ts`

```ts
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";

import {
  clearOwnerAuthCookies,
  clearOwnerTotpCookie,
  setOwnerAuthCookies,
  setOwnerTotpCookie,
} from "@/src/modules/identity/api/auth-http";
import {
  OWNER_ACCESS_TOKEN_COOKIE,
  OWNER_REFRESH_TOKEN_COOKIE,
  OWNER_TOTP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";

describe("the owner cookie class", () => {
  const TOKENS = {
    accessToken: "a",
    refreshToken: "r",
    accessExpiresAt: "2026-12-12T00:10:00.000Z",
    refreshExpiresAt: "2026-12-12T12:00:00.000Z",
  };

  it("writes two cookies under the owner names, never the member names", () => {
    const response = NextResponse.json({});
    setOwnerAuthCookies(response, TOKENS);

    const names = response.cookies.getAll().map((cookie) => cookie.name);

    expect(names).toEqual([OWNER_ACCESS_TOKEN_COOKIE, OWNER_REFRESH_TOKEN_COOKIE]);
  });

  it("narrows the owner refresh and TOTP handles to /api/auth and the owner access to /", () => {
    const response = NextResponse.json({});
    setOwnerAuthCookies(response, TOKENS);
    setOwnerTotpCookie(response, "t");

    const byName = new Map(response.cookies.getAll().map((cookie) => [cookie.name, cookie]));

    expect(byName.get(OWNER_ACCESS_TOKEN_COOKIE)?.path).toBe("/");
    expect(byName.get(OWNER_REFRESH_TOKEN_COOKIE)?.path).toBe("/api/auth");
    expect(byName.get(OWNER_TOTP_TOKEN_COOKIE)?.path).toBe("/api/auth");
  });

  it("expires every owner cookie it set, at the same path it set it", () => {
    const response = NextResponse.json({});
    setOwnerAuthCookies(response, TOKENS);
    setOwnerTotpCookie(response, "t");

    const cleared = NextResponse.json({});
    clearOwnerAuthCookies(cleared);
    clearOwnerTotpCookie(cleared);

    const byName = new Map(cleared.cookies.getAll().map((cookie) => [cookie.name, cookie]));

    expect(byName.get(OWNER_ACCESS_TOKEN_COOKIE)).toMatchObject({ value: "", path: "/" });
    expect(byName.get(OWNER_REFRESH_TOKEN_COOKIE)).toMatchObject({ value: "", path: "/api/auth" });
    expect(byName.get(OWNER_TOTP_TOKEN_COOKIE)).toMatchObject({ value: "", path: "/api/auth" });
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/auth-http-owner-cookies.test.ts
```

Expected: the four owner helpers are not exported.

### Step 3: add the owner helpers

**File:** `src/modules/identity/api/auth-http.ts`

Extend the config import with `OWNER_ACCESS_TOKEN_COOKIE`, `OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS`,
`OWNER_REFRESH_TOKEN_COOKIE`, `OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS`, `OWNER_TOTP_TOKEN_COOKIE` and
`ADMIN_TOTP_MAX_AGE_SECONDS`, then append:

```ts
/**
 * The owner cookie class (spec §4.3). A distinct *name*, not a distinct path — so a member session
 * and an owner session can be neither confused nor swapped. The refresh token and the second-factor
 * handle are narrowed to `/api/auth` where their readers live; the access token stays `/` because the
 * page components read it, exactly as the member class does.
 */
export function setOwnerAuthCookies(response: NextResponse, tokens: AuthTokens) {
  response.cookies.set(OWNER_ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS,
  });

  response.cookies.set(OWNER_REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
}

export function clearOwnerAuthCookies(response: NextResponse) {
  response.cookies.set(OWNER_ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(OWNER_REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}

/** The owner second factor: the `okkhor_admin_totp` pattern under an owner-only name (spec §4.3). */
export function setOwnerTotpCookie(response: NextResponse, token: string) {
  response.cookies.set(OWNER_TOTP_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: ADMIN_TOTP_MAX_AGE_SECONDS,
  });
}

export function clearOwnerTotpCookie(response: NextResponse) {
  response.cookies.set(OWNER_TOTP_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/auth-http-owner-cookies.test.ts tests/unit/auth-http.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes and `tests/unit/auth-http.test.ts` is untouched — the member helpers
are not modified.

### Step 5: Commit

```powershell
git add src/modules/identity/api/auth-http.ts tests/unit/auth-http-owner-cookies.test.ts
git commit -m "feat(auth): add the owner cookie class" -m "Adds setOwnerAuthCookies/clearOwnerAuthCookies and the owner TOTP handle, under distinct cookie names so an owner session and a member session can never be swapped (spec §4.3). The member helpers are unchanged."
```

---

## Task 6: Repository plumbing — the account kind on the user row, the audience on the session row

**Owner: backend-engineer**

`auth_users.account_kind`/`staff_tier` and `auth_sessions.audience` exist in the database after
Task 1 but nothing reads or writes them. This task threads both through the repository port, its two
drivers, and the mappers — including the `createSession` signature, which is where the audience is
stamped from the account kind (§3.5).

### Files

- Modify `src/modules/identity/infrastructure/auth-repository.ts`
- Modify `src/modules/identity/infrastructure/postgres-auth-repository.ts`
- Modify `src/modules/identity/infrastructure/auth-store.ts`
- Create `tests/unit/auth-session-audience.test.ts`

### Step 1: the failing test

**File:** `tests/unit/auth-session-audience.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { createAuthStore } from "@/src/modules/identity/infrastructure/auth-store";

async function seedUser(store: ReturnType<typeof createAuthStore>, accountKind: "member" | "staff") {
  const now = new Date().toISOString();

  return store.createUser({
    id: `u-${accountKind}`,
    email: `${accountKind}@example.com`,
    displayName: accountKind,
    locale: "en",
    roles: accountKind === "member" ? ["learner"] : [],
    accountKind,
    staffTier: accountKind === "staff" ? ("admin" as const) : undefined,
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash: "x",
    emailVerifiedAt: now,
  });
}

describe("the session audience", () => {
  it("stamps a member audience on a member's session", async () => {
    const store = createAuthStore();
    const user = await seedUser(store, "member");

    const session = await store.createSession({
      id: "s-1",
      userId: user.id,
      familyId: "f-1",
      refreshTokenHash: "h",
      audience: "member",
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    expect(session.audience).toBe("member");
  });

  it("stamps a staff audience on an admin's session", async () => {
    const store = createAuthStore();
    const user = await seedUser(store, "staff");

    const session = await store.createSession({
      id: "s-2",
      userId: user.id,
      familyId: "f-2",
      refreshTokenHash: "h",
      audience: "staff",
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    expect(session.audience).toBe("staff");
    expect((await store.getUserById(user.id))?.accountKind).toBe("staff");
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/auth-session-audience.test.ts
```

Expected: `createSession` does not accept `audience`, and the returned record has `audience ===
undefined`.

### Step 3: thread both fields through the port, the drivers and the mappers

**File:** `src/modules/identity/infrastructure/auth-repository.ts`

`createSession` takes the audience in its input type, and the port gains `getSessionById` so the
refresh route can read a session's audience without importing a driver (Task 7 adds the separate
scope-grant repository):

```ts
export type CreateSessionInput = {
  id: string;
  userId: string;
  familyId: string;
  parentSessionId?: string;
  deviceId?: string;
  refreshTokenHash: string;
  /** Stamped from the account kind at session birth (spec §3.5). */
  audience: AccountKind;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
};
```

and `GetSession`/`AuthRepository` gain:

```ts
  /** The audience of one session, used by the refresh route's audience-match check (spec §4.2). */
  getSessionById(sessionId: string): Promise<AuthSessionRecord | undefined>;
```

(`getSessionById` exists on the Postgres driver; promote it onto the port so the refresh route can
reach it without importing a driver.)

**File:** `src/modules/identity/infrastructure/postgres-auth-repository.ts`

Three edits, all in the auth-session and auth-user paths:

1. **`mapSessionRow` (L141)** — map the new column:

```ts
    audience: row.audience === "staff" ? "staff" : "member",
```

2. **the `createSession` insert (L374, column list at L376)** — add `audience` to both halves:

```ts
      INSERT INTO auth_sessions (
        id, user_id, family_id, parent_session_id, device_id, refresh_token_hash,
        audience, created_at, last_seen_at, expires_at, rotated_at, revoked_at, revoke_reason
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
```

with `$7 = input.audience` and the remaining parameters shifted by one. The four statement sites that
follow (`:396`, `:412`, `:422`, `:640`) and `listSessionsByUserId` (`:541`) select `*`, so they pick
the new column up through `mapSessionRow` unchanged.

3. **the user row mapper and the user writes** — map `account_kind`/`staff_tier` onto
`UserProfile.accountKind`/`staffTier` and add both columns to the `createUser` INSERT and the
`updateUser` UPDATE, exactly as `roles` is written today:

```ts
    accountKind: row.account_kind === "staff" ? "staff" : "member",
    staffTier: row.staff_tier === "owner" ? "owner" : row.staff_tier === "admin" ? "admin" : undefined,
```

**File:** `src/modules/identity/infrastructure/auth-store.ts`

`createSession` (L114) stores and returns the record verbatim, so it only needs the widened input
type; `createUser`/`updateUser` likewise store what they are given. Add no logic — the memory driver
must stay a faithful mirror of the Postgres one.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/auth-session-audience.test.ts tests/unit/auth-store.test.ts tests/unit/auth-session-rotation.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes; typecheck names every existing `createSession` call site, and each
passes the audience it already means — `"member"` everywhere except the admin path, which Task 8
converts. The Postgres driver is exercised by `tests/postgres/postgres-repositories.test.ts`, whose
`roles: ["learner", "admin"]` fixture (L86) gains the matching `accountKind`/`staffTier` in this task.

### Step 5: Commit

```powershell
git add src/modules/identity/infrastructure/auth-repository.ts src/modules/identity/infrastructure/postgres-auth-repository.ts src/modules/identity/infrastructure/auth-store.ts tests/unit/auth-session-audience.test.ts tests/postgres/postgres-repositories.test.ts
git commit -m "feat(auth): persist the account kind and the session audience" -m "Threads auth_users.account_kind/staff_tier and auth_sessions.audience through the repository port, both drivers and the mappers, and promotes getSessionById onto the port for the refresh route's audience check (spec §3.1, §3.5)."
```

---

## Task 7: The scope-grant repository

**Owner: backend-engineer**

`auth_staff_scope_grants` exists after Task 1 and nothing reads it. This task adds the port and its
two drivers — the memory one for the unit suites and the Postgres one for the real stack — following
the shape `auth-repository.ts` already established. The table is the *only* place an admin's powers
live; the owner deliberately has no rows (§3.3).

### Files

- Create `src/modules/identity/infrastructure/staff-scope-repository.ts`
- Create `tests/unit/staff-scope-repository.test.ts`
- Create `tests/postgres/staff-scope-repository.test.ts`

### Step 1: the failing test

**File:** `tests/unit/staff-scope-repository.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { createMemoryStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";

describe("the staff scope repository", () => {
  it("grants, lists and revokes a scope, recording who granted it", async () => {
    const repository = createMemoryStaffScopeRepository();

    await repository.grantScope({ userId: "u-admin", scope: "content-review", grantedBy: "u-owner" });

    expect(await repository.listScopesByUserId("u-admin")).toEqual([
      expect.objectContaining({ userId: "u-admin", scope: "content-review", grantedBy: "u-owner" }),
    ]);

    await repository.revokeScope("u-admin", "content-review");

    expect(await repository.listScopesByUserId("u-admin")).toEqual([]);
  });

  it("is idempotent — re-granting the same scope neither duplicates nor rewrites the grantor", async () => {
    const repository = createMemoryStaffScopeRepository();

    await repository.grantScope({ userId: "u-admin", scope: "finance", grantedBy: "u-owner" });
    await repository.grantScope({ userId: "u-admin", scope: "finance", grantedBy: "u-owner" });

    expect(await repository.listScopesByUserId("u-admin")).toHaveLength(1);
  });

  it("replaces a scope set in one call, which is what deactivation uses", async () => {
    const repository = createMemoryStaffScopeRepository();

    await repository.replaceScopes("u-admin", ["content-review", "moderation"], "u-owner");
    expect(await repository.listScopesByUserId("u-admin")).toHaveLength(2);

    await repository.replaceScopes("u-admin", [], "u-owner");
    expect(await repository.listScopesByUserId("u-admin")).toEqual([]);
  });

  it("returns an empty set for an admin who holds no scopes — the staged state of spec §6.2", async () => {
    const repository = createMemoryStaffScopeRepository();

    expect(await repository.listScopesByUserId("u-nobody")).toEqual([]);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/staff-scope-repository.test.ts
```

Expected: the module does not exist.

### Step 3: add the port and the two drivers

**File:** `src/modules/identity/infrastructure/staff-scope-repository.ts`

```ts
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { isStaffScope, type StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/**
 * One row of `auth_staff_scope_grants` (spec §3.3). `grantedBy`/`grantedAt` make "who gave this admin
 * finance access, and when" a query rather than a guess.
 */
export type StaffScopeGrant = {
  userId: string;
  scope: StaffScope;
  grantedBy: string;
  grantedAt?: string;
};

export type StaffScopeRepository = {
  listScopesByUserId(userId: string): Promise<StaffScopeGrant[]>;
  grantScope(grant: { userId: string; scope: StaffScope; grantedBy: string }): Promise<void>;
  revokeScope(userId: string, scope: StaffScope): Promise<void>;
  /** Set the whole scope set for one admin — the shape the owner console's save uses (spec §6.4). */
  replaceScopes(userId: string, scopes: StaffScope[], grantedBy: string): Promise<void>;
};

export function createMemoryStaffScopeRepository(): StaffScopeRepository {
  const grants = new Map<string, StaffScopeGrant[]>();

  return {
    async listScopesByUserId(userId) {
      return [...(grants.get(userId) ?? [])];
    },

    async grantScope(grant) {
      const existing = grants.get(grant.userId) ?? [];
      const index = existing.findIndex((entry) => entry.scope === grant.scope);

      if (index === -1) {
        existing.push({ ...grant, grantedAt: new Date().toISOString() });
      } else {
        existing[index] = { ...existing[index], grantedBy: grant.grantedBy };
      }

      grants.set(grant.userId, existing);
    },

    async revokeScope(userId, scope) {
      grants.set(userId, (grants.get(userId) ?? []).filter((entry) => entry.scope !== scope));
    },

    async replaceScopes(userId, scopes, grantedBy) {
      grants.set(
        userId,
        scopes.map((scope) => ({ userId, scope, grantedBy, grantedAt: new Date().toISOString() })),
      );
    },
  };
}

/**
 * The Postgres driver. A scope outside the catalogue is dropped rather than written, so a bug in a
 * caller can never make the `CHECK` constraint abort an owner's whole save.
 */
export function createPostgresStaffScopeRepository(): StaffScopeRepository {
  return {
    async listScopesByUserId(userId) {
      const result = await getSharedPostgresPool().query(
        `SELECT user_id, scope, granted_by, granted_at
           FROM auth_staff_scope_grants
          WHERE user_id = $1
          ORDER BY scope`,
        [userId],
      );

      return result.rows
        .filter((row) => isStaffScope(row.scope))
        .map((row) => ({
          userId: row.user_id,
          scope: row.scope as StaffScope,
          grantedBy: row.granted_by,
          grantedAt: row.granted_at,
        }));
    },

    async grantScope({ userId, scope, grantedBy }) {
      if (!isStaffScope(scope)) return;

      await getSharedPostgresPool().query(
        `INSERT INTO auth_staff_scope_grants (user_id, scope, granted_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, scope) DO UPDATE SET granted_by = EXCLUDED.granted_by, granted_at = now()`,
        [userId, scope, grantedBy],
      );
    },

    async revokeScope(userId, scope) {
      await getSharedPostgresPool().query(
        `DELETE FROM auth_staff_scope_grants WHERE user_id = $1 AND scope = $2`,
        [userId, scope],
      );
    },

    async replaceScopes(userId, scopes, grantedBy) {
      const accepted = scopes.filter(isStaffScope);
      const client = await getSharedPostgresPool().connect();

      try {
        await client.query("BEGIN");
        await client.query(`DELETE FROM auth_staff_scope_grants WHERE user_id = $1`, [userId]);

        for (const scope of accepted) {
          await client.query(
            `INSERT INTO auth_staff_scope_grants (user_id, scope, granted_by) VALUES ($1, $2, $3)`,
            [userId, scope, grantedBy],
          );
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

let shared: StaffScopeRepository | undefined;

/**
 * The composition root's single instance. The driver is selected exactly as `getAuthRepository`
 * selects its own, so a unit suite gets the memory driver and the running stack gets the Postgres one
 * — without this, `auth-service`'s owner mutations would reach for a pool under vitest.
 */
export function getStaffScopeRepository(): StaffScopeRepository {
  const driver = process.env.AUTH_STORAGE_DRIVER;

  if (driver === "memory" || (driver !== "postgres" && process.env.NODE_ENV === "test")) {
    shared ??= createMemoryStaffScopeRepository();

    return shared;
  }

  shared ??= createPostgresStaffScopeRepository();

  return shared;
}

/** Test seam mirroring `resetAuthStoreForTesting()` — drops the shared instance between tests. */
export function resetStaffScopeRepositoryForTesting(): void {
  shared = undefined;
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/staff-scope-repository.test.ts
npm run test:postgres -- tests/postgres/staff-scope-repository.test.ts
npm run typecheck
npm run lint
```

Expected: both suites pass. The unit suite covers the memory driver — the driver
`getStaffScopeRepository()` selects under vitest. `tests/postgres/staff-scope-repository.test.ts`
drives `createPostgresStaffScopeRepository()` against the ephemeral container Thread A added
(`npm run test:postgres`), asserting the upsert-on-conflict, the delete, and the transactional
`replaceScopes` round-trip against the real `CHECK` constraint.

### Step 5: Commit

```powershell
git add src/modules/identity/infrastructure/staff-scope-repository.ts tests/unit/staff-scope-repository.test.ts tests/postgres/staff-scope-repository.test.ts
git commit -m "feat(auth): add the staff scope-grant repository" -m "Adds the grant/list/revoke/replace port with a memory driver and a Postgres driver, recording granted_by and granted_at so each grant is auditable (spec §3.3, §6.2)."
```

---

## Task 8: Owner sign-in, portal binding and staff management in the auth service

**Owner: backend-engineer**

This is the task where the new model becomes reachable. It adds the owner sign-in pair
(`beginOwnerSignIn` / `confirmOwnerTotp`), binds each existing sign-in to its portal so a staff
password at `/auth` fails with the generic error (§4.1), and adds the owner's staff-management
operations — invite, grant, revoke, deactivate — each of which revokes the target's sessions so a
revocation bites immediately (§6.3, D9). `ADMIN_TOTP_BYPASS` explicitly does **not** apply to the
owner (§4.4).

### Files

- Modify `src/modules/identity/application/auth-service.ts`
- Modify `tests/unit/admin-auth-service.test.ts` — the five admin fixtures and their `loginUser` calls
- Create `tests/unit/auth-owner-service.test.ts`

### Step 1: the failing test

**File:** `tests/unit/auth-owner-service.test.ts`

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import {
  beginOwnerSignIn,
  confirmOwnerTotp,
  grantStaffScope,
  inviteStaffAccount,
  loginUser,
  provisionUser,
  revokeStaffScope,
} from "@/src/modules/identity/application/auth-service";
import { encryptTotpSecret } from "@/src/modules/identity/domain/admin-totp";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { generateTotpCode, generateTotpSecret } from "@/src/modules/identity/domain/totp";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

const OWNER = {
  email: "owner@example.com",
  displayName: "Owner",
  password: "correct-horse-1",
  locale: "en",
} as const;

const ADMIN = {
  email: "admin@example.com",
  displayName: "Admin",
  password: "correct-horse-1",
  locale: "en",
} as const;

/** The owner's actor claims — the shape the owner routes rebuild after the second factor. */
function ownerActor(userId: string, sessionId: string): AccessClaims {
  return {
    sub: userId,
    sessionId,
    emailVerified: true,
    aud: "staff",
    staffTier: "owner",
    scopes: [],
    type: "access",
  };
}

/**
 * Provisions an owner with a confirmed authenticator and returns the actor plus a live code. The
 * credential is seeded directly so this suite exercises the staff mutations, not the enrolment flow
 * `admin-auth-service.test.ts` already covers.
 */
async function seedOwner() {
  const grant = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });
  const secret = generateTotpSecret();
  const now = new Date().toISOString();

  await getMemoryAuthRepository().upsertTotpCredential({
    userId: grant.user.id,
    secretCiphertext: encryptTotpSecret(secret),
    confirmedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const [session] = await getMemoryAuthRepository().listSessionsByUserId(grant.user.id);

  return { actor: ownerActor(grant.user.id, session.id), secret, userId: grant.user.id };
}

async function userIdOf(email: string): Promise<string> {
  const user = Array.from(getAuthStore().usersById.values()).find((entry) => entry.email === email);

  return user!.id;
}

describe("the owner sign-in", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("refuses a staff password presented at the member portal with the generic error", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    await expect(
      loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "member"),
    ).rejects.toMatchObject({ message: "Invalid email or password." });
  });

  it("refuses an admin at the owner portal with the same generic error", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });

    await expect(
      beginOwnerSignIn({ email: ADMIN.email, password: ADMIN.password }),
    ).rejects.toMatchObject({ message: "Invalid email or password." });
  });

  it("never lets the TOTP bypass short-circuit the owner", async () => {
    process.env.ADMIN_TOTP_BYPASS = "true";

    try {
      await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });

      const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });

      // A freshly provisioned owner has no confirmed credential, so the offer is the enrolment
      // branch — never `authenticated`, which is exactly what the bypass would have produced.
      expect(started.status).toBe("totp_enroll_required");
    } finally {
      delete process.env.ADMIN_TOTP_BYPASS;
    }
  });

  it("mints an owner session once the second factor verifies", async () => {
    const { secret } = await seedOwner();
    const started = await beginOwnerSignIn({ email: OWNER.email, password: OWNER.password });

    const confirmed = await confirmOwnerTotp(started.totpHandle, { code: generateTotpCode(secret) });

    expect(confirmed.user.accountKind).toBe("staff");
    expect(confirmed.user.staffTier).toBe("owner");
    expect(confirmed.tokens.accessToken).toMatch(/\./);
  });
});

describe("the owner's staff management", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("grants a scope, recording who granted it, and revokes the admin's sessions", async () => {
    const { actor, secret } = await seedOwner();
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const targetId = await userIdOf(ADMIN.email);

    await grantStaffScope(actor, {
      userId: targetId,
      scope: "finance",
      freshTotp: generateTotpCode(secret),
    });

    const grants = await getStaffScopeRepository().listScopesByUserId(targetId);
    expect(grants.map((grant) => grant.scope)).toEqual(["finance"]);
    expect(grants[0]?.grantedBy).toBe(actor.sub);

    const sessions = await getMemoryAuthRepository().listSessionsByUserId(targetId);
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((session) => session.revokedAt !== undefined)).toBe(true);
  });

  it("revokes a scope and strips the admin's live sessions with it", async () => {
    const { actor, secret } = await seedOwner();
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const targetId = await userIdOf(ADMIN.email);
    await getStaffScopeRepository().grantScope({
      userId: targetId,
      scope: "finance",
      grantedBy: actor.sub,
    });

    await revokeStaffScope(actor, {
      userId: targetId,
      scope: "finance",
      freshTotp: generateTotpCode(secret),
    });

    expect(await getStaffScopeRepository().listScopesByUserId(targetId)).toHaveLength(0);

    const sessions = await getMemoryAuthRepository().listSessionsByUserId(targetId);
    expect(sessions.every((session) => session.revokedAt !== undefined)).toBe(true);
  });

  it("invites an admin with no scopes — the staged state of spec §6.2", async () => {
    const { actor, secret } = await seedOwner();

    const invited = await inviteStaffAccount(actor, {
      email: "new-admin@example.com",
      displayName: "New Admin",
      temporaryPassword: "correct-horse-1",
      freshTotp: generateTotpCode(secret),
    });

    expect(invited.accountKind).toBe("staff");
    expect(await getStaffScopeRepository().listScopesByUserId(invited.id)).toHaveLength(0);
    expect(getAuthStore().adminAudit.map((entry) => entry.event)).toContain("staff_invited");
  });

  it("refuses every mutation when the fresh owner second factor is absent", async () => {
    const { actor } = await seedOwner();

    await expect(
      inviteStaffAccount(actor, {
        email: "no-totp@example.com",
        displayName: "No TOTP",
        temporaryPassword: "correct-horse-1",
        freshTotp: "",
      }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID" });
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/auth-owner-service.test.ts
```

Expected: `beginOwnerSignIn`, `confirmOwnerTotp`, `inviteStaffAccount`, `grantStaffScope`,
`revokeStaffScope` and `resetStaffScopeRepositoryForTesting` are not exported, and `loginUser`'s third
parameter does not yet exist.

### Step 3: extend the auth service

**File:** `src/modules/identity/application/auth-service.ts`

Add a portal parameter to the existing member sign-in and read it before a session is minted, so the
refusal is indistinguishable from a wrong password (§4.1 — never a "wrong portal" error):

```ts
export type SignInPortal = "member" | "admin" | "owner";

/**
 * The portal a credential is being presented to (spec §4.1). A staff credential at the member portal
 * and a member credential at either staff portal both collapse into the same generic failure, so no
 * portal can be used to enumerate the others.
 */
function assertPortal(portal: SignInPortal, user: UserRecord): void {
  const permitted =
    portal === "member"
      ? user.accountKind === "member"
      : portal === "owner"
        ? user.accountKind === "staff" && user.staffTier === "owner"
        : user.accountKind === "staff" && user.staffTier !== "owner";

  if (!permitted) {
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }
}
```

`loginUser` gains a third parameter, `portal: SignInPortal = "member"`, and calls `assertPortal` after
the password verifies and **before** the `user.accountKind` dispatch — today's
`if (user.roles.includes("admin")) return beginAdminSignIn(user, options);` (L751) becomes:

```ts
  assertPortal(portal, user);

  if (user.accountKind === "staff") {
    // `assertPortal` has already rejected an owner at this portal — the owner is only ever
    // `assertPortal("owner", …)` — so every staff credential that reaches here is an admin.
    return beginAdminSignIn(user, options);
  }
```

Extract today's post-password body of `loginUser` (the known-device branch through
`issueLoginStepUp`, L755–769) into `async function beginSignIn(user: UserRecord, options?: DeviceSignInOptions)`
so the member branch is one call, and mint with `signAccessToken(user, session.id, "member")` — the
audience is `user.accountKind`, which the Task 4 signature takes explicitly.

Two helpers this task adds:

```ts
/** The owner's second-factor offer (spec §4.4): a code prompt, or a first-time enrolment. */
export type OwnerSecondFactorOffer =
  | { status: "totp_required"; totpHandle: string }
  | { status: "totp_enroll_required"; totpHandle: string; secret: string; otpAuthUri: string };

/**
 * The owner's second-factor entry, consumed by `beginOwnerSignIn` — the owner twin of
 * `beginAdminSignIn` (L581) — with one deliberate difference: the `isAdminTotpBypassEnabled()` check
 * that opens that function is **absent** here, so a local env file can never weaken the owner's
 * sign-in (§4.4). The handle is the same signed `admin_totp` JWT, carried under the owner's own
 * cookie by the route.
 */
async function issueOwnerTotpPending(user: UserRecord): Promise<OwnerSecondFactorOffer> {
  const repository = getAuthRepository();
  await recordAdminAudit("password_ok", { userId: user.id });

  const credential = await repository.getTotpCredential(user.id);

  if (credential?.confirmedAt) {
    return { status: "totp_required", totpHandle: await signAdminTotpToken(user.id) };
  }

  const now = new Date().toISOString();
  const secret = credential ? decryptTotpSecret(credential.secretCiphertext) : generateTotpSecret();

  if (!credential) {
    await repository.upsertTotpCredential({
      userId: user.id,
      secretCiphertext: encryptTotpSecret(secret),
      createdAt: now,
      updatedAt: now,
    });
    await recordAdminAudit("totp_enroll_started", { userId: user.id });
  }

  return {
    status: "totp_enroll_required",
    totpHandle: await signAdminTotpToken(user.id),
    secret,
    otpAuthUri: buildOtpAuthUri({ secret, accountName: user.email, issuer: "Okkhor" }),
  };
}

/** Re-verifies the owner's password for the `/auth/owner` route, which has no prior verification. */
async function verifyOwnerCredential(input: { email: string; password: string }): Promise<UserRecord> {
  const user = await getUserByEmail(input.email);
  const valid = user ? await compare(input.password, user.passwordHash) : false;

  if (!user || !valid) {
    await compare(input.password, DUMMY_PASSWORD_HASH).catch(() => false);

    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  return user;
}

/** The owner-only gate every staff-management mutation opens with (spec §4.4, §6.4). */
async function assertOwnerMutation(actor: AccessClaims, freshTotp: string): Promise<void> {
  if (!isOwner(actor)) {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  await assertOwnerSecondFactor(actor.sub, { code: freshTotp });
}
```

`assertOwnerSecondFactor(userId, { code?, recoveryCode? }, options?)` is the same check
`confirmAdminTotp` and `confirmAdminRecovery` already run (L837–930) factored into one function and
reused by `confirmOwnerTotp`; it throws `AUTH_VERIFICATION_INVALID` when neither a valid `code` nor a
valid `recoveryCode` is supplied. `confirmOwnerPendingSecret(userId, code, options?)` is the
enrolment-side twin of `confirmTotpEnrollment` (L878) — it verifies the *unconfirmed* pending secret,
stamps `confirmedAt`, replaces the account's recovery codes and returns them; it is the only caller
`confirmOwnerEnrollment` makes. `requireOwner(userId)` loads the user and asserts
`accountKind === "staff" && staffTier === "owner"`, throwing `AUTH_FORBIDDEN` otherwise.

`inviteStaffAccount` creates the account through the existing repository write, not a new port:

```ts
/** Creates a scoped staff account with a temporary password the invitee must change (§6.4 step 1). */
async function createStaffAccount(input: {
  email: string;
  displayName: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
}): Promise<UserProfile> {
  const now = new Date().toISOString();
  const record = await getAuthRepository().createUser({
    ...(await buildUserRecord({
      email: input.email,
      displayName: input.displayName,
      password: input.temporaryPassword,
      locale: "en",
    })),
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
    emailVerifiedAt: now,
    mustChangePassword: input.mustChangePassword,
    updatedAt: now,
  });

  return toUserProfile(record);
}
```

`buildUserRecord` is the existing hash-and-assemble helper `registerUser`/`provisionUser` share
(`createUserWithRoles`'s first half), `toUserProfile` the projection `getPublicProfile` already
performs, and `mustChangePassword` a new optional `UserRecord`/`UserProfile` flag the invite sets —
Task 10's owner console is its only reader in this plan.

`provisionUser`'s schema (`provisionUserSchema`) gains optional `accountKind`/`staffTier`, validated by
Task 2's `staffAccountSchema` pairing refinement, and accepts an empty `roles` list for a staff account
(a staff account carries no member role — §3.1).

Add the owner pair:

```ts
/**
 * The owner's first factor (spec §4.4). The owner's TOTP is **always** required: `ADMIN_TOTP_BYPASS`
 * is checked nowhere on this path, so a local env file can never weaken the owner sign-in.
 */
export async function beginOwnerSignIn(input: { email: string; password: string }) {
  const user = await verifyOwnerCredential(input);

  assertPortal("owner", user);

  return issueOwnerTotpPending(user);
}

/**
 * The owner's steady-state second factor — the twin of `confirmAdminTotp` (L831). It resolves the
 * device exactly as the admin path does (so an owner sign-in records a device and honours the device
 * cap), and the handle travels in `okkhor_owner_totp`, never the body.
 */
export async function confirmOwnerTotp(
  ownerToken: string,
  input: { code?: string; recoveryCode?: string },
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated" }> {
  const { userId } = await verifyAdminTotpToken(ownerToken);
  const user = await requireOwner(userId);

  await assertOwnerSecondFactor(userId, input, options);

  return { status: "authenticated", ...(await birthSessionFamily(user, options)) };
}

/**
 * The owner's first-time enrolment — the twin of `confirmTotpEnrollment` (L878). It proves the
 * pending secret, stamps the credential confirmed, and returns the ten single-use recovery codes in
 * plaintext exactly once (only their hashes are stored).
 */
export async function confirmOwnerEnrollment(
  ownerToken: string,
  input: { code: string },
  options?: DeviceSignInOptions,
): Promise<AuthSessionGrant & { status: "authenticated"; recoveryCodes: string[] }> {
  const { userId } = await verifyAdminTotpToken(ownerToken);
  const user = await requireOwner(userId);

  const recoveryCodes = await confirmOwnerPendingSecret(userId, input.code, options);

  return { status: "authenticated", ...(await birthSessionFamily(user, options)), recoveryCodes };
}
```

`birthSessionFamily` needs no call-site parameter for the owner's tighter cap: today's
`enforceSessionCap` (L368) picks the cap with `user.roles.includes("admin")` (L370), which becomes a
function of the account — the same place the audience is decided:

```ts
/** The concurrent-session cap by account (spec §4.4): 2 owner, 5 admin, 10 member. */
function sessionLimitFor(user: UserRecord): number {
  if (user.staffTier === "owner") {
    return MAX_ACTIVE_SESSIONS_OWNER;
  }

  return user.staffTier === "admin" ? MAX_ACTIVE_SESSIONS_ADMIN : MAX_ACTIVE_SESSIONS;
}

async function enforceSessionCap(user: UserRecord) {
  const repository = getAuthRepository();
  const cap = sessionLimitFor(user);
  // …the remainder of the body is exactly as it is today, from L371 onward…
}
```

`mintSession` (L224–254) is the **third and most important call site** of the widened
`signAccessToken`, and the single place a session row is born — every member, admin and owner session
goes through `birthSessionFamily` → `mintSession`. It passes the audience, stamps it onto the row and
loads a staff token's scopes, so the token's `aud` and the row's `audience` can never disagree
(`signRefreshToken` is unchanged — a refresh token carries no audience):

```ts
async function mintSession(user: UserRecord, lineage: SessionLineage): Promise<AuthSuccess> {
  const repository = getAuthRepository();
  const sessionId = randomUUID();
  const now = new Date().toISOString();
  const audience: AccountKind = user.accountKind;
  const accessToken = await signAccessToken(
    sanitizeUser(user),
    sessionId,
    audience,
    audience === "staff" ? await scopesForStaff(user) : [],
  );
  const refreshToken = await signRefreshToken(user.id, sessionId, lineage.deviceId);
  const accessExpiresAt = toIsoDate(ACCESS_TOKEN_MAX_AGE_SECONDS);
  const refreshExpiresAt = toIsoDate(REFRESH_TOKEN_MAX_AGE_SECONDS);

  const session: AuthSessionRecord = {
    id: sessionId,
    userId: user.id,
    familyId: lineage.familyId,
    parentSessionId: lineage.parentSessionId,
    deviceId: lineage.deviceId,
    audience,
    refreshTokenHash: hashOpaqueToken(refreshToken),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: refreshExpiresAt,
  };

  await repository.createSession(session);
  user.lastLoginAt = now;
  user.updatedAt = now;
  await repository.updateUser(user);

  return {
    user: sanitizeUser(user),
    tokens: { accessToken, refreshToken, accessExpiresAt, refreshExpiresAt },
  };
}

/** The scope set a staff token carries: the owner's full set, otherwise the granted scopes (§6.3). */
async function scopesForStaff(user: UserRecord): Promise<string[]> {
  return user.staffTier === "owner"
    ? ownerScopeSet()
    : await getStaffScopeRepository().listScopesByUserId(user.id);
}
```

The owner's shorter TTL is applied *inside* `signAccessToken` from `user.staffTier` (Task 4), so
`mintSession` needs no TTL argument and `ACCESS_TOKEN_MAX_AGE_SECONDS` remains the member/admin
default. The two new imports are `getStaffScopeRepository` (Task 7) and `ownerScopeSet` (Task 3).

Add the four staff-management operations. Every mutation re-verifies a fresh owner TOTP
(§4.4, "re-authenticate before any staff-management mutation") and revokes the target's sessions
(§6.3, D9):

```ts
/**
 * The owner's staff-management surface (spec §6.4). Each operation demands a fresh owner second
 * factor and revokes the target's sessions, so a revoked scope stops being usable immediately rather
 * than lingering for the 15-minute access-token TTL (§6.3, D9).
 */
export async function inviteStaffAccount(
  actor: AccessClaims,
  input: { email: string; displayName: string; temporaryPassword: string; freshTotp: string },
): Promise<UserProfile> {
  await assertOwnerMutation(actor, input.freshTotp);

  const account = await createStaffAccount({
    email: input.email,
    displayName: input.displayName,
    temporaryPassword: input.temporaryPassword,
    mustChangePassword: true,
  });

  await recordAdminAudit({ userId: account.id, actorId: actor.sub, event: "staff_invited" });

  return account;
}

export async function grantStaffScope(
  actor: AccessClaims,
  input: { userId: string; scope: StaffScope; freshTotp: string },
): Promise<void> {
  await assertOwnerMutation(actor, input.freshTotp);

  await getStaffScopeRepository().grantScope({
    userId: input.userId,
    scope: input.scope,
    grantedBy: actor.sub,
  });

  await revokeSessionsForScopeChange(input.userId, actor.sub);
}

export async function revokeStaffScope(
  actor: AccessClaims,
  input: { userId: string; scope: StaffScope; freshTotp: string },
): Promise<void> {
  await assertOwnerMutation(actor, input.freshTotp);

  await getStaffScopeRepository().revokeScope(input.userId, input.scope);
  await revokeSessionsForScopeChange(input.userId, actor.sub);
}

/** Deactivation keeps the account so its audit trail survives (spec §6.4 step 4). */
export async function deactivateStaffAccount(
  actor: AccessClaims,
  input: { userId: string; freshTotp: string },
): Promise<void> {
  await assertOwnerMutation(actor, input.freshTotp);

  await getStaffScopeRepository().replaceScopes(input.userId, [], actor.sub);
  await revokeSessionsForScopeChange(input.userId, actor.sub);
}
```

Also add `listStaffDirectory(actor)` returning each staff account with its granted scopes, gated on
`isOwner(actor)`; and delete the `admin`/`super_admin` branches from `grantUserRole`/`revokeUserRole`
(L1035–1113), which membership management now replaces.

`revokeSessionsForScopeChange` is the one place both the mutation and the audit write happen:

```ts
async function revokeSessionsForScopeChange(userId: string, actorId: string): Promise<void> {
  const sessions = await getAuthRepository().listSessionsByUserId(userId);

  for (const session of sessions) {
    if (session.revokedAt === undefined) {
      await getAuthRepository().updateSession(
        { ...session, revokedAt: new Date().toISOString(), revokeReason: "admin_revoke" },
        { type: "session_revoked", userId, actorId, sessionId: session.id },
      );
    }
  }

  await recordAdminAudit({ userId, actorId, event: "staff_scopes_changed" });
}
```

Add `"staff_invited" | "staff_scopes_changed" | "staff_deactivated"` to `AdminAuditEvent` in
`auth-types.ts` — the one line this task adds there, ahead of Task 17's narrowing.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/auth-owner-service.test.ts tests/unit/auth-service.test.ts tests/unit/admin-auth-service.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes. `tests/unit/admin-auth-service.test.ts` provisions admins with
`roles: ["admin"]` (L67 et al.); after this task an admin is `accountKind: "staff", staffTier:
"admin"`, so each fixture gains those two fields **and** every `loginUser` call must name its portal.
Both halves are needed: `portal` defaults to `"member"`, so a staff fixture left at the default is
refused as a cross-portal attempt and its helper throws `expected totp_enroll_required`. The two
helpers — `beginEnrolment` (L34) and `enrolAdmin` — and the five inline calls (L147, L159, L173, L194)
become `loginUser({ email: ADMIN.email, password: ADMIN.password }, undefined, "admin")`.
`tests/unit/auth-service.test.ts`'s role-grant
assertions (L721) move to the scope-grant assertions this task introduces — the role-grant path is
gone.

### Step 5: Commit

```powershell
git add src/modules/identity/application/auth-service.ts src/modules/identity/domain/auth-types.ts tests/unit/auth-owner-service.test.ts tests/unit/auth-service.test.ts tests/unit/admin-auth-service.test.ts
git commit -m "feat(auth): add owner sign-in, portal binding and scoped staff management" -m "Adds beginOwnerSignIn/confirmOwnerTotp with TOTP always required, binds each portal so a cross-portal attempt is the generic credential failure, and adds invite/grant/revoke/deactivate — each of which revokes the target's sessions so a revocation bites immediately (spec §4.1, §4.4, §6.3, §6.4, D9)."
```

---

## Task 9: The owner portal's HTTP surface

**Owner: integration-engineer**

Task 8 gave the identity module the owner's use cases; this task exposes them over HTTP and closes the
two refresh/confirm holes the new audience opens. The owner routes are **exact twins** of the admin
routes (`app/api/auth/admin/totp/route.ts`, its `enroll` sibling, `logout/route.ts`): same
`runtime = "nodejs"`, same rate-limit-first ordering, same `try`/`catch` shape, same cookie-class
mechanics. What differs is only the cookie names (`okkhor_owner_*`, Task 5) and the service functions
(Task 8). Reproduce the admin files rather than inventing a new shape — a reader who knows the admin
routes must be able to read these without a map.

Two smaller changes belong here because they are what makes the audience a real boundary rather than a
decoration:

- **`POST /api/auth/refresh` mints only the member cookie class**, so it must refuse a refresh token
  whose session carries `audience === "staff"`. Task 6 already stores the audience on the session row
  and Task 6's `getSessionById` reads it back; the check is one repository read inserted between
  `verifyRefreshToken` and the rate limiter. The owner twin does the mirror check.
- **`POST /api/auth/admin/totp` must refuse an owner.** Its handle is the same signed `admin_totp`
  JWT the owner uses, so the cookie name is the only thing keeping them apart; asserting
  `result.user.staffTier !== "owner"` on success means the two portals stay disjoint even if an
  owner's handle is presented at the admin cookie name (§4.4).

The staff-management routes (`/api/owner/staff*`) are this task's only genuinely new surface: three
paths under an owner-only actor resolver, each a thin adapter over Task 8's service. They return no
scope list to anyone but the owner (`## Execution notes` — secrets never reach a client).

Read `postman/skills/api-engineer/SKILL.md` before starting (AGENTS.md `<API_TASKS>`); the admin
routes and `tests/integration/admin-auth-routes.test.ts` are the contract of record.

### Files

- Create `app/api/auth/owner/login/route.ts`
- Create `app/api/auth/owner/totp/route.ts`
- Create `app/api/auth/owner/totp/enroll/route.ts`
- Create `app/api/auth/owner/refresh/route.ts`
- Create `app/api/auth/owner/logout/route.ts`
- Create `app/api/auth/owner/security-actor.ts`
- Create `app/api/owner/staff/route.ts`
- Create `app/api/owner/staff/[id]/scopes/route.ts`
- Create `app/api/owner/staff/[id]/deactivate/route.ts`
- Modify `app/api/auth/login/route.ts`
- Modify `app/api/auth/refresh/route.ts`
- Modify `app/api/auth/admin/totp/route.ts`
- Modify `src/modules/identity/client/session-client.ts`
- Modify `src/modules/identity/ui/admin-signin-panel.tsx`
- Create `tests/integration/auth-owner-routes.test.ts`
- Modify `tests/integration/admin-auth-routes.test.ts`

### Step 1: the failing test

**File:** `tests/integration/auth-owner-routes.test.ts`

```ts
// @vitest-environment node
import { NextRequest } from "next/server";

import {
  ACCESS_TOKEN_COOKIE,
  ADMIN_TOTP_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
  OWNER_REFRESH_TOKEN_COOKIE,
  OWNER_TOTP_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { generateTotpCode } from "@/src/modules/identity/domain/totp";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetStaffScopeRepositoryForTesting } from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as login } from "@/app/api/auth/login/route";
import { POST as ownerLogin } from "@/app/api/auth/owner/login/route";
import { POST as ownerEnroll } from "@/app/api/auth/owner/totp/enroll/route";
import { POST as ownerTotp } from "@/app/api/auth/owner/totp/route";
import { POST as ownerLogout } from "@/app/api/auth/owner/logout/route";
import { GET as listStaff, POST as inviteStaff } from "@/app/api/owner/staff/route";

const OWNER = { email: "owner@example.com", displayName: "Owner", password: "Okkhor2026", locale: "en" } as const;
const ADMIN = { email: "admin@example.com", displayName: "Admin", password: "Okkhor2026", locale: "en" } as const;

function jsonRequest(url: string, body: unknown, cookies: Record<string, string> = {}) {
  const request = new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }

  return request;
}

function getRequest(url: string, cookies: Record<string, string> = {}) {
  const request = new NextRequest(url, { method: "GET" });

  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }

  return request;
}

function cookieValue(
  response: { cookies: { get: (name: string) => { value: string } | undefined } },
  name: string,
) {
  return response.cookies.get(name)?.value;
}

/** Begins the owner's first-time enrolment and returns the pending secret plus the owner handle. */
async function beginOwnerEnrolment() {
  const response = await ownerLogin(
    jsonRequest("http://localhost/api/auth/owner/login", { email: OWNER.email, password: OWNER.password }),
  );
  const payload = (await response.json()) as { status: string; secret: string };

  return {
    status: payload.status,
    secret: payload.secret,
    ownerToken: String(cookieValue(response, OWNER_TOTP_TOKEN_COOKIE)),
  };
}

describe("the owner auth routes", () => {
  beforeEach(async () => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();

    await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });
  });

  it("offers a first-time enrolment with the secret in the body and the handle in the owner cookie", async () => {
    const response = await ownerLogin(
      jsonRequest("http://localhost/api/auth/owner/login", { email: OWNER.email, password: OWNER.password }),
    );
    const payload = (await response.json()) as { status: string; secret: string; otpAuthUri: string };

    expect(response.status).toBe(200);
    expect(payload.status).toBe("totp_enroll_required");
    expect(payload.secret).toBeTruthy();
    expect(payload.otpAuthUri).toContain("otpauth://");
    expect(cookieValue(response, OWNER_TOTP_TOKEN_COOKIE)).toBeTruthy();
    // The owner portal never mints the member cookie class.
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeUndefined();
  });

  it("enrols the owner, sets the owner cookie class and returns ten recovery codes", async () => {
    const { secret, ownerToken } = await beginOwnerEnrolment();

    const response = await ownerEnroll(
      jsonRequest(
        "http://localhost/api/auth/owner/totp/enroll",
        { code: generateTotpCode(secret) },
        { [OWNER_TOTP_TOKEN_COOKIE]: ownerToken },
      ),
    );
    const payload = (await response.json()) as { status: string; recoveryCodes: string[] };

    expect(response.status).toBe(200);
    expect(payload.status).toBe("authenticated");
    expect(payload.recoveryCodes).toHaveLength(10);
    expect(cookieValue(response, OWNER_ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, OWNER_REFRESH_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, OWNER_TOTP_TOKEN_COOKIE)).toBe("");
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeUndefined();
  });

  it("binds the owner handle: an admin's handle cannot complete the owner confirm", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const adminLogin = await login(
      jsonRequest("http://localhost/api/auth/login", { email: ADMIN.email, password: ADMIN.password }),
    );
    const adminHandle = String(cookieValue(adminLogin, ADMIN_TOTP_TOKEN_COOKIE));

    const response = await ownerTotp(
      jsonRequest(
        "http://localhost/api/auth/owner/totp",
        { code: "000000" },
        { [OWNER_TOTP_TOKEN_COOKIE]: adminHandle },
      ),
    );

    // `confirmOwnerTotp` resolves the handle's account and refuses a non-owner tier (§4.4).
    expect(response.status).toBe(403);
  });

  it("rejects an owner confirm with no owner handle", async () => {
    const response = await ownerTotp(
      jsonRequest("http://localhost/api/auth/owner/totp", { code: "123456" }),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("gates the staff directory: 401 anonymous, 403 for an admin, 200 for the owner", async () => {
    const anonymous = await listStaff(getRequest("http://localhost/api/owner/staff"));
    expect(anonymous.status).toBe(401);

    const admin = await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const forbidden = await listStaff(
      getRequest("http://localhost/api/owner/staff", {
        [OWNER_ACCESS_TOKEN_COOKIE]: admin.tokens.accessToken,
      }),
    );
    expect(forbidden.status).toBe(403);

    const owner = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });
    const allowed = await listStaff(
      getRequest("http://localhost/api/owner/staff", {
        [OWNER_ACCESS_TOKEN_COOKIE]: owner.tokens.accessToken,
      }),
    );
    const payload = (await allowed.json()) as { staff: unknown[] };

    expect(allowed.status).toBe(200);
    expect(Array.isArray(payload.staff)).toBe(true);
  });

  it("invites a staff account through the owner console route", async () => {
    const owner = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });

    const response = await inviteStaff(
      jsonRequest(
        "http://localhost/api/owner/staff",
        {
          email: "newadmin@example.com",
          displayName: "New Admin",
          temporaryPassword: "Okkhor2026",
          freshTotp: generateTotpCode("UNUSED"),
        },
        { [OWNER_ACCESS_TOKEN_COOKIE]: owner.tokens.accessToken },
      ),
    );

    // The invite requires a fresh second factor; with a wrong one it is refused, never a 200.
    const payload = (await response.json()) as { error: { code: string } };
    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VERIFICATION_INVALID");
  });

  it("clears only the owner cookie class on logout", async () => {
    const owner = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });

    const response = await ownerLogout(
      jsonRequest(
        "http://localhost/api/auth/owner/logout",
        {},
        { [OWNER_REFRESH_TOKEN_COOKIE]: owner.tokens.refreshToken },
      ),
    );

    expect(response.status).toBe(200);
    expect(cookieValue(response, OWNER_ACCESS_TOKEN_COOKIE)).toBe("");
    expect(cookieValue(response, OWNER_REFRESH_TOKEN_COOKIE)).toBe("");
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/integration/auth-owner-routes.test.ts
```

Expected: the suite fails to resolve every `@/app/api/auth/owner/**` and `@/app/api/owner/**` import —
the modules do not exist yet — and `REFRESH_TOKEN_COOKIE`/`ADMIN_TOTP_TOKEN_COOKIE` are imported but
unused in the first cut. That is the point: Task 9 is the file that makes them exist.

### Step 3: add the owner routes

`app/api/auth/owner/login/route.ts` — the first factor. The owner's TOTP is always required, so this
route never returns `authenticated`; its two success bodies are the code prompt and the first-time
enrolment:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setOwnerTotpCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { beginOwnerSignIn } from "@/src/modules/identity/application/auth-service";

export const runtime = "nodejs";

/**
 * The owner's first factor behind `POST /api/auth/owner/login` (§4.4). The owner's TOTP is always
 * required, so this route never returns `authenticated`: its only success bodies are the code prompt
 * and the first-time enrolment (secret plus `otpauth://` URI), both carrying the handle in the
 * `okkhor_owner_totp` cookie. A cross-portal attempt answers the same 401 as a wrong password —
 * `beginOwnerSignIn` → `assertPortal("owner", …)` never names the portal.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("ownerLogin", getClientIdentifier(request));

    const body = await request.json();
    const offer = await beginOwnerSignIn(body as Parameters<typeof beginOwnerSignIn>[0]);

    const response = authJson(
      offer.status === "totp_enroll_required"
        ? { status: offer.status, secret: offer.secret, otpAuthUri: offer.otpAuthUri }
        : { status: offer.status },
    );

    setOwnerTotpCookie(response, offer.totpHandle);

    return response;
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
```

`app/api/auth/owner/totp/route.ts` — the steady-state confirm, the twin of
`app/api/auth/admin/totp/route.ts`:

```ts
import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  clearOwnerTotpCookie,
  getClientIdentifier,
  setDeviceCookie,
  setOwnerAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import {
  enforceAuthRateLimit,
  recordAdminTotpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { confirmOwnerTotp } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, OWNER_TOTP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

/**
 * Confirms the owner's authenticator code behind `POST /api/auth/owner/totp` (§4.4). The account is
 * bound by the signed `okkhor_owner_totp` handle, never the body. On success the handle is cleared
 * and the owner cookie class is set; on the fifth wrong code the handle is burned. The burn reuses
 * `recordAdminTotpFailure` because the handle is the same signed `admin_totp` JWT — the failure
 * counter is per-handle, so the shared budget is correct, not a leak.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("ownerTotpConfirm", getClientIdentifier(request));

    const ownerToken = request.cookies.get(OWNER_TOTP_TOKEN_COOKIE)?.value;

    if (!ownerToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    const body = await request.json();
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    try {
      const result = await confirmOwnerTotp(
        ownerToken,
        body as Parameters<typeof confirmOwnerTotp>[1],
        {
          deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
          deviceContext: {
            userAgent: request.headers.get("user-agent"),
            lastIp: getClientIdentifier(request),
          },
          resolveDeviceLimit: resolveDeviceLimitForUser,
        },
      );

      const response = authJson({
        status: "authenticated",
        user: result.user,
        tokenMeta: {
          accessExpiresAt: result.tokens.accessExpiresAt,
          refreshExpiresAt: result.tokens.refreshExpiresAt,
        },
      });

      setOwnerAuthCookies(response, result.tokens);
      clearOwnerTotpCookie(response);

      if (result.deviceToken) {
        setDeviceCookie(response, result.deviceToken);
      }

      if (result.deviceCreated && result.user) {
        await notifyNewDeviceSignIn(result.user.id, {
          deviceId: result.deviceId ?? "",
          deviceName: classifyDevice(request.headers.get("user-agent")).suggestedName,
        });
      }

      return response;
    } catch (error) {
      if (error instanceof AuthError && error.code === "AUTH_VERIFICATION_INVALID") {
        const burned = await recordAdminTotpFailure(ownerToken);

        if (burned) {
          const response = authErrorResponse(error, request);
          clearOwnerTotpCookie(response);
          return response;
        }
      }

      throw error;
    }
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
```

`app/api/auth/owner/totp/enroll/route.ts` — the first-time enrolment, the twin of the admin `enroll`
route; the freshly minted recovery codes ride in the body exactly once:

```ts
import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  clearOwnerTotpCookie,
  getClientIdentifier,
  setDeviceCookie,
  setOwnerAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import {
  enforceAuthRateLimit,
  recordAdminTotpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { confirmOwnerEnrollment } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, OWNER_TOTP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

/**
 * Confirms the owner's first-time enrolment behind `POST /api/auth/owner/totp/enroll` (§4.4). The
 * pending secret is proven, the account is confirmed, and the ten single-use recovery codes ride in
 * the response body exactly once — only their hashes are stored.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("ownerTotpEnroll", getClientIdentifier(request));

    const ownerToken = request.cookies.get(OWNER_TOTP_TOKEN_COOKIE)?.value;

    if (!ownerToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    const body = await request.json();
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    try {
      const result = await confirmOwnerEnrollment(
        ownerToken,
        body as Parameters<typeof confirmOwnerEnrollment>[1],
        {
          deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
          deviceContext: {
            userAgent: request.headers.get("user-agent"),
            lastIp: getClientIdentifier(request),
          },
          resolveDeviceLimit: resolveDeviceLimitForUser,
        },
      );

      const response = authJson({
        status: "authenticated",
        user: result.user,
        recoveryCodes: result.recoveryCodes,
        tokenMeta: {
          accessExpiresAt: result.tokens.accessExpiresAt,
          refreshExpiresAt: result.tokens.refreshExpiresAt,
        },
      });

      setOwnerAuthCookies(response, result.tokens);
      clearOwnerTotpCookie(response);

      if (result.deviceToken) {
        setDeviceCookie(response, result.deviceToken);
      }

      if (result.deviceCreated && result.user) {
        await notifyNewDeviceSignIn(result.user.id, {
          deviceId: result.deviceId ?? "",
          deviceName: classifyDevice(request.headers.get("user-agent")).suggestedName,
        });
      }

      return response;
    } catch (error) {
      if (error instanceof AuthError && error.code === "AUTH_VERIFICATION_INVALID") {
        const burned = await recordAdminTotpFailure(ownerToken);

        if (burned) {
          const response = authErrorResponse(error, request);
          clearOwnerTotpCookie(response);
          return response;
        }
      }

      throw error;
    }
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
```

`app/api/auth/owner/refresh/route.ts` — the member refresh route's twin, reading and writing the
owner cookie class, with the mirror audience guard:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearOwnerAuthCookies,
  setOwnerAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, OWNER_REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyRefreshToken } from "@/src/modules/identity/domain/auth-jwt";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

export const runtime = "nodejs";

/**
 * Rotates the owner's refresh-token pair behind `POST /api/auth/owner/refresh`. The session the
 * token points at must carry `audience === "staff"` (Task 6) — this route mints only the owner
 * cookie class, so a member session presented here is refused. Keyed by session id, like the member
 * route.
 */
export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get(OWNER_REFRESH_TOKEN_COOKIE)?.value;

    if (!refreshToken) {
      throw new AuthError("Refresh token is required.", "AUTH_UNAUTHORIZED", 401);
    }

    const payload = await verifyRefreshToken(refreshToken).catch(() => {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    });

    const session = await getAuthRepository().getSessionById(payload.sessionId);

    if (!session || session.audience !== "staff") {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    await enforceAuthRateLimit("refresh", payload.sessionId);

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await refreshUserSession(refreshToken, {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
    });
    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setOwnerAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    if (error instanceof AuthError && error.status === 429) {
      return authErrorResponse(error, request);
    }

    const response = authErrorResponse(error, request);
    clearOwnerAuthCookies(response);

    return response;
  }
}
```

`app/api/auth/owner/logout/route.ts` — the twin of `app/api/auth/logout/route.ts`:

```ts
import { NextRequest } from "next/server";

import { authJson, clearOwnerAuthCookies } from "@/src/modules/identity/api/auth-http";
import { logoutUser } from "@/src/modules/identity/application/auth-service";
import { OWNER_REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

/** Revokes the owner's session and clears only the owner cookie class. */
export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(OWNER_REFRESH_TOKEN_COOKIE)?.value;

  await logoutUser(refreshToken);

  const response = authJson({ success: true });

  clearOwnerAuthCookies(response);

  return response;
}
```

`app/api/auth/owner/security-actor.ts` — the owner console's actor resolver, the twin of
`app/api/auth/security-actor.ts`. It returns the verification claims (not just `{ id, sessionId }`)
because Task 8's `assertOwnerMutation` takes `AccessClaims`:

```ts
import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyAccessToken } from "@/src/modules/identity/domain/auth-jwt";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * Composition-root helper for the owner console routes: reads the owner access-token cookie,
 * verifies it, and refuses anything that is not a live **owner** staff session. The audience check
 * is what makes the separate owner cookie a real boundary: a member cookie under this name resolves
 * to a token whose `aud` is not `staff`, and an admin's is not `owner` — both are `AUTH_FORBIDDEN`.
 */
export async function resolveOwnerActor(
  request: NextRequest,
): Promise<{ actor: AccessClaims; sessionId: string }> {
  const accessToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Owner access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const claims = await verifyAccessToken(accessToken);

  if (claims.aud !== "staff" || claims.staffTier !== "owner") {
    throw new AuthError("Owner privileges are required.", "AUTH_FORBIDDEN", 403);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return { actor: claims, sessionId: session.sessionId };
}
```

The three staff-management routes are thin adapters over Task 8. `app/api/owner/staff/route.ts`:

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import {
  inviteStaffAccount,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** The scoped staff directory — owner only (§6.1: staff management is deliberately not assignable). */
export async function GET(request: NextRequest) {
  try {
    const { actor } = await resolveOwnerActor(request);

    return authJson({ staff: await listStaffDirectory(actor) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Creates a scoped staff account. The body carries a fresh second factor (`freshTotp`). */
export async function POST(request: NextRequest) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const body = await request.json();

    return authJson({ staff: await inviteStaffAccount(actor, body) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
```

`app/api/owner/staff/[id]/scopes/route.ts`:

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import {
  grantStaffScope,
  revokeStaffScope,
} from "@/src/modules/identity/application/auth-service";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** Grants one curated scope to a staff account; revokes the account's sessions so it re-mints. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const { id } = await context.params;
    const body = await request.json();

    return authJson({ scopes: await grantStaffScope(actor, { ...body, userId: id }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Revokes one curated scope from a staff account; revokes the account's sessions so it re-mints. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const { id } = await context.params;
    const body = await request.json();

    return authJson({ scopes: await revokeStaffScope(actor, { ...body, userId: id }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
```

`app/api/owner/staff/[id]/deactivate/route.ts`:

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { deactivateStaffAccount } from "@/src/modules/identity/application/auth-service";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** Deactivates a staff account and revokes its sessions; the account is never deletable (§6.4). */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const { id } = await context.params;
    const body = await request.json();

    await deactivateStaffAccount(actor, { ...body, userId: id });

    return authJson({ success: true });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
```

Then the three modifications. In `app/api/auth/refresh/route.ts`, insert the audience check between
`verifyRefreshToken` and `enforceAuthRateLimit` (L32–35):

```ts
    const payload = await verifyRefreshToken(refreshToken).catch(() => {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    });

    // The session the token points at carries the audience (Task 6). This route mints only the
    // member cookie class, so a staff session presented here is refused — the audience match is
    // what keeps a leaked owner refresh token from being redeemed into a member session.
    const session = await getAuthRepository().getSessionById(payload.sessionId);

    if (!session || session.audience !== "member") {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    await enforceAuthRateLimit("refresh", payload.sessionId);
```

adding `import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";`
to that file's imports. In `app/api/auth/admin/totp/route.ts`, insert the owner refusal immediately
after `confirmAdminTotp` returns, before the response is built (L62):

```ts
      if (result.user.staffTier === "owner") {
        // The owner never signs in through the admin portal (§4.4); refusing here keeps the two
        // portals disjoint even if an owner's handle is presented at the admin cookie name.
        throw new AuthError("Administrator access required.", "AUTH_FORBIDDEN", 403);
      }
```

`AuthError` and `AUTH_FORBIDDEN` are already reachable from that file's imports.

Finally, the admin portal's first factor. The admin sign-in screen posts to `/api/auth/login`, the same
route the member screen uses (spec §4.1's `/auth/admin` is an *entry point*, not a separate API), so
the route must be told which portal the credential is being presented to. A `portal` field in the body
is the smallest change that keeps the two portals disjoint without a second route: the failure is the
generic `Invalid email or password.` for either portal, so the field discloses nothing an attacker
cannot already learn from guessing. In `app/api/auth/login/route.ts`, read it beside the credentials:

```ts
    // The portal the credential is being presented to (spec §4.1). `member` is the default so the
    // existing member screen needs no change; `/auth/admin` sends `admin`. A wrong-portal credential
    // answers the same generic failure as a wrong password, so neither portal is an oracle for the
    // other — `assertPortal` is where that guarantee lives.
    const portal = body.portal === "admin" ? "admin" : "member";

    const result = await loginUser(body, options, portal);
```

Add `portal: z.enum(["member", "admin"]).optional()` to the body schema the route parses (the field is
absent on every member request, so `undefined` must stay legal and mean `member`).

In `src/modules/identity/client/session-client.ts`, `login` gains the same third parameter and sends it:

```ts
export async function login(
  email: string,
  password: string,
  portal: "member" | "admin" = "member",
): Promise<CredentialLoginResult> {
  const payload = await postAuthJson<{ /* unchanged */ }>("/api/auth/login", {
    email,
    password,
    portal,
  });
```

and `src/modules/identity/ui/admin-signin-panel.tsx` L129 becomes `await login(email, password, "admin")`.
The member panel is untouched — its call keeps the default.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/integration/auth-owner-routes.test.ts tests/integration/admin-auth-routes.test.ts tests/integration/auth-routes.test.ts
npm run typecheck
npm run lint
```

Expected: the new suite passes. `tests/integration/auth-routes.test.ts` stays green — the member
refresh route gains a session read that every existing member session satisfies
(`audience === "member"`), and its login requests carry no `portal`, so they keep the `member`
default. `tests/integration/admin-auth-routes.test.ts` must be updated, and this task is where: its
`beforeEach` provisions `roles: ["admin"]` (L78–84) and its `beginEnrolment` posts
`{ email, password }` to `/api/auth/login` (L58–63), and after Task 8 that fixture is a staff account
presented to the member portal, so the shared helper fails with the generic credential error. Give the
fixture `roles: [], accountKind: "staff", staffTier: "admin"` and add `portal: "admin"` to the login
body. The admin route's one owner refusal is not triggered by any fixture in this file.

### Step 5: Commit

```powershell
git add app/api/auth/owner app/api/owner app/api/auth/login/route.ts src/modules/identity/client/session-client.ts src/modules/identity/ui/admin-signin-panel.tsx app/api/auth/refresh/route.ts app/api/auth/admin/totp/route.ts tests/integration/auth-owner-routes.test.ts tests/integration/admin-auth-routes.test.ts
git commit -m "feat(auth): expose the owner portal and staff-management routes" -m "Mirrors the admin HTTP surface under /api/auth/owner and /api/owner, binds the refresh and admin-confirm routes to the session audience so the two cookie classes cannot cross, tells the shared login route which portal the credential belongs to, and adds the owner-only staff directory, invite, scope and deactivate endpoints (spec §4.1, §4.4, §6.3, §6.4)."
```

---

## Task 10: The owner sign-in screen and the owner console

**Owner: frontend-specialist**

Task 9 gave the owner portal an HTTP surface; nothing renders it yet. This task builds the three
screens the owner actually touches — `/auth/owner` (credential + authenticator), the `/owner` console
shell, and the staff-management screen that consumes Task 9's `/api/owner/staff` endpoints — plus the
browser client the console needs and the `identity.ownerAuth.*` / `identity.ownerConsole.*` copy.

Two shapes are deliberately **not** twins of the admin screens:

- **There is no `notOwner` state.** `/api/auth/owner/login` can only ever answer `totp_required` or
  `totp_enroll_required` — `beginOwnerSignIn` (Task 8) throws the generic `Invalid email or
  password.` for anyone who is not the owner, because the portal is not allowed to be an oracle for
  "this account exists but is not the owner" (§4.1). The admin panel's `notAdmin` step has no
  analogue, so `OwnerSigninPanelLabels` is the admin label set **minus `notAdmin`**.
- **The owner console is cookie-disjoint, not role-disjoint.** `/owner` resolves the viewer from
  `OWNER_ACCESS_TOKEN_COOKIE`, never from `okkhor_access`. A signed-in admin therefore cannot reach
  it by typing the URL, and the owner cannot reach `/admin-console` — the separation Task 11's edge
  gate will also enforce, asserted here where the session is actually read.

### Files

- Create:
  - `src/modules/identity/ui/owner-signin-panel.tsx` — the owner credential + TOTP island
  - `app/(staff)/auth/owner/page.tsx` — the `/auth/owner` screen
  - `app/(staff)/owner/layout.tsx` — the owner-only composition root
  - `app/(staff)/owner/page.tsx` — the staff-directory page
  - `src/modules/experience/ui/owner/owner-staff-screen.tsx` — the invite / scope / deactivate island
  - `tests/unit/owner-signin-panel.test.tsx`
- Modify:
  - `src/modules/identity/client/session-client.ts` — the owner twins and the five staff-management calls
  - `src/modules/identity/domain/auth-types.ts` — `StaffDirectoryEntry` and `UserProfile.mustChangePassword` (Task 8 already adds the flag to `UserRecord`; this task adds it to the projection so the island can read it)
  - `src/modules/experience/i18n/messages/en/identity.ts`, `src/modules/experience/i18n/messages/bn/identity.ts` — the owner copy

> `catalogs: Record<Locale, Record<MessageKey, string>>` ([index.ts](file:///c:/Users/USER/New%20folder/src/modules/experience/i18n/index.ts#L20-L28)) makes `MessageKey` total, so **both** locales must gain every new key in the same step or `typecheck` fails. Step 3 lists the Bengali strings alongside the English ones for exactly this reason.

### Step 1: the failing test

**File:** `tests/unit/owner-signin-panel.test.tsx`

jsdom is the repo-wide default ([vitest.config.ts](file:///c:/Users/USER/New%20folder/vitest.config.ts#L22-L26)), so no environment pragma is needed; only the two client modules are mocked.

```tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OwnerSigninPanel, type OwnerSigninPanelLabels } from "@/src/modules/identity/ui/owner-signin-panel";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

const ownerLogin = vi.fn();
const confirmOwnerTotp = vi.fn();
const confirmOwnerRecovery = vi.fn();
const confirmOwnerEnrollment = vi.fn();

vi.mock("@/src/modules/identity/client/session-client", () => ({
  ownerLogin: (...args: unknown[]) => ownerLogin(...args),
  confirmOwnerTotp: (...args: unknown[]) => confirmOwnerTotp(...args),
  confirmOwnerRecovery: (...args: unknown[]) => confirmOwnerRecovery(...args),
  confirmOwnerEnrollment: (...args: unknown[]) => confirmOwnerEnrollment(...args),
}));

vi.mock("@/src/modules/identity/ui/signin-sting", () => ({
  markSignInSting: vi.fn(),
}));

const labels: OwnerSigninPanelLabels = {
  heading: "Owner Sign-In",
  lead: "lead",
  fieldEmail: "Email address",
  fieldPassword: "Password",
  signIn: "Continue",
  signingIn: "Checking...",
  totpTitle: "Enter your authenticator code",
  totpLead: "totp lead",
  fieldCode: "Authenticator code",
  verify: "Verify and sign in",
  verifying: "Verifying...",
  useRecovery: "Use a recovery code instead",
  useAuthenticator: "Use your authenticator instead",
  recoveryTitle: "Enter a recovery code",
  recoveryLead: "recovery lead",
  recoveryField: "Recovery code",
  redeem: "Redeem and sign in",
  redeeming: "Redeeming...",
  enrolTitle: "Set up your authenticator",
  enrolLead: "enrol lead",
  secretLabel: "Setup key",
  uriLabel: "Setup link",
  copy: "Copy",
  copied: "Copied",
  enrolConfirm: "Confirm and continue",
  enrolling: "Confirming...",
  recoveryCodesTitle: "Save your recovery codes",
  recoveryCodesLead: "codes lead",
  recoveryCodesNote: "codes note",
  continue: "Continue to the console",
  backToMember: "Back to member sign-in",
  invalid: "That code is not valid. Try again.",
  requestFailed: "The request failed.",
};

function typeCode(code: string) {
  const boxes = screen.getAllByLabelText(/^Authenticator code \d$/);

  boxes.forEach((box, index) => {
    fireEvent.change(box, { target: { value: code[index] } });
  });
}

async function signInWithCredentials() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "owner@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("the owner sign-in panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ownerLogin.mockResolvedValue({ status: "totp_required" });
    confirmOwnerTotp.mockResolvedValue({ id: "u-owner" });
  });

  it("advances to the authenticator step when the owner already has a credential", async () => {
    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    expect(await screen.findByText("Enter your authenticator code")).toBeInTheDocument();
    expect(ownerLogin).toHaveBeenCalledWith("owner@example.com", "correct-horse-1");
  });

  it("shows the pending secret and the setup link on a first-time enrolment", async () => {
    ownerLogin.mockResolvedValue({
      status: "totp_enroll_required",
      secret: "JBSWY3DPEHPK3PXP",
      otpAuthUri: "otpauth://totp/Okkhor:owner@example.com?secret=JBSWY3DPEHPK3PXP",
    });

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(screen.getByText(/^otpauth:\/\/totp\//)).toBeInTheDocument();
  });

  it("lists the ten recovery codes once enrolment is confirmed", async () => {
    ownerLogin.mockResolvedValue({
      status: "totp_enroll_required",
      secret: "JBSWY3DPEHPK3PXP",
      otpAuthUri: "otpauth://totp/Okkhor:owner@example.com?secret=JBSWY3DPEHPK3PXP",
    });
    confirmOwnerEnrollment.mockResolvedValue({
      id: "u-owner",
      recoveryCodes: Array.from({ length: 10 }, (_, index) => `CODE${index}-XXXXX`),
    });

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    await screen.findByText("JBSWY3DPEHPK3PXP");
    typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirm and continue" }));

    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(10);
    });
    expect(screen.getByText("CODE0-XXXXX")).toBeInTheDocument();
  });

  it("stays on the authenticator step and reports the failure after a wrong code", async () => {
    confirmOwnerTotp.mockRejectedValue(new Error("That code is not valid. Try again."));

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    typeCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid. Try again.");
    expect(screen.getByText("Enter your authenticator code")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends the owner back to credentials after the attempt limit burns the handle", async () => {
    confirmOwnerTotp.mockRejectedValue(new Error("That code is not valid. Try again."));

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      typeCode("000000");
      fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
      await waitFor(() => {
        expect(confirmOwnerTotp).toHaveBeenCalledTimes(attempt + 1);
      });
    }

    expect(await screen.findByLabelText("Password")).toBeInTheDocument();
  });

  it("redeems a recovery code through the same owner endpoint and finishes the sign-in", async () => {
    confirmOwnerRecovery.mockResolvedValue({ id: "u-owner" });

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");
    fireEvent.click(screen.getByRole("button", { name: "Use a recovery code instead" }));
    fireEvent.change(screen.getByLabelText("Recovery code"), {
      target: { value: "ABCDE-FGHIJ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Redeem and sign in" }));

    await waitFor(() => {
      expect(confirmOwnerRecovery).toHaveBeenCalledWith("ABCDE-FGHIJ");
    });
    expect(replace).toHaveBeenCalledWith("/owner");
    expect(refresh).toHaveBeenCalled();
  });

  it("never offers a portal-selection step — a non-owner credential is just a failed sign-in", async () => {
    ownerLogin.mockRejectedValue(new Error("Invalid email or password."));

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(screen.queryByText("Authenticator code")).not.toBeInTheDocument();
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/owner-signin-panel.test.tsx
```

Expected: the suite fails to resolve `@/src/modules/identity/ui/owner-signin-panel` — that module does
not exist yet, so every case errors at import. That is the failing state this task removes.

### Step 3: build the owner sign-in screen, console and client

**File (1 of 8):** `src/modules/identity/ui/owner-signin-panel.tsx`

Copy the whole of [admin-signin-panel.tsx](file:///c:/Users/USER/New%20folder/src/modules/identity/ui/admin-signin-panel.tsx) and apply exactly these ten changes. Everything not named below — the four `*_CLASSES` constants, `statusBlock`, the `statusToneClass` ternary, `resetStatus`, `finishSignIn`, the `copyUri` handler, and every element's markup — is byte-identical, which is what keeps the two portals looking like one product. The island still takes its copy as props (`ADR-002`), so **no `t` import is added**.

1. Replace the `session-client` import block with the owner quartet; `CodeInput`,
   `ADMIN_TOTP_MAX_FAILED_ATTEMPTS`, `markSignInSting`, `Link`, `useRouter` and `useState` stay:

```tsx
import {
  confirmOwnerEnrollment,
  confirmOwnerRecovery,
  confirmOwnerTotp,
  ownerLogin,
} from "@/src/modules/identity/client/session-client";
```

   `ADMIN_TOTP_MAX_FAILED_ATTEMPTS` is unchanged on purpose: the owner verifies against the same
   signed `admin_totp` handle as an admin, so they share one per-handle budget (spec §4.4).

2. Rename `AdminSigninPanelLabels` to `OwnerSigninPanelLabels` and **delete its `notAdmin` member**.
   The remaining 32 keys keep their names and order.

3. Rename the step union and drop the removed state:

```tsx
type OwnerStep = "credentials" | "totp" | "enrol" | "recovery" | "codes";
```

4. Rename the component to `OwnerSigninPanel` and replace the doc comment:

```tsx
/**
 * The dedicated owner sign-in island on `/auth/owner` (spec §4.4). It walks the same four states the
 * admin island does — credentials → authenticator, or a first-time enrolment (secret + `otpauth://`
 * URI, then a confirm code → the one-time recovery codes), or a recovery-code fallback — with one
 * difference: there is no "not an owner" state, because the owner portal answers a non-owner with the
 * generic `Invalid email or password.` and the island renders it as a plain failure. The
 * second-factor handle rides in `okkhor_owner_totp`, so the island only ever sends the code.
 */
```

5. `handleCredentials` — call `ownerLogin` and delete the non-owner branch:

```tsx
      const result = await ownerLogin(email, password);

      if (result.status === "totp_required") {
        setCode("");
        setStep("totp");
        return;
      }

      if (result.status === "totp_enroll_required") {
        setSecret(result.secret);
        setOtpAuthUri(result.otpAuthUri);
        setCode("");
        setStep("enrol");
        return;
      }

      // `ownerLogin` has no other branch — a non-owner never reaches here.
      setStatusTone("error");
      setStatusMessage(labels.requestFailed);
```

6. `handleTotp` calls `await confirmOwnerTotp(code.trim());`.
7. `handleRecovery` calls `await confirmOwnerRecovery(recoveryInput.trim());`.
8. `handleEnrol` calls `const result = await confirmOwnerEnrollment(code.trim());` — the rest is unchanged.
9. Delete the whole `{step === "notAdmin" ? ( … ) : null}` block.
10. Rename every DOM id/name from `admin-…` to `owner-…`: `owner-email`, `owner-password`,
    `owner-totp-code`, `owner-recovery-code`, `owner-enrol-code` (the `htmlFor`/`id`/`name` triples
    move together).

**File (2 of 8):** `src/modules/identity/client/session-client.ts`

Append the owner twins beside their admin counterparts and the five staff-management calls the
console uses. The owner's recovery code is redeemed through the **same** `/api/auth/owner/totp`
endpoint as the authenticator code — `confirmOwnerTotp` accepts `{ code?, recoveryCode? }` (Task 8) —
so the owner portal needs no separate `/recovery` route.

```ts
/** The two branches `/api/auth/owner/login` can answer with — the owner portal has no other state. */
export type OwnerLoginResult =
  | { status: "totp_required" }
  | { status: "totp_enroll_required"; secret: string; otpAuthUri: string };

/**
 * The owner's first factor (spec §4.4). Unlike `login`, this can never resolve `authenticated`: the
 * owner's authenticator is unconditional, so the portal always asks for a second factor.
 */
export async function ownerLogin(email: string, password: string): Promise<OwnerLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    secret?: string;
    otpAuthUri?: string;
  }>("/api/auth/owner/login", { email, password });

  if (payload.status === "totp_enroll_required" && payload.secret && payload.otpAuthUri) {
    return { status: "totp_enroll_required", secret: payload.secret, otpAuthUri: payload.otpAuthUri };
  }

  if (payload.status === "totp_required") {
    return { status: "totp_required" };
  }

  throw new Error("Authentication request failed.");
}

/** Confirms the owner's authenticator code; the account is bound by the `okkhor_owner_totp` cookie. */
export async function confirmOwnerTotp(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/owner/totp", { code });

  return payload.user;
}

/** Redeems a single-use owner recovery code through the same endpoint as the authenticator code. */
export async function confirmOwnerRecovery(recoveryCode: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/owner/totp", { recoveryCode });

  return payload.user;
}

/** Confirms a first-time owner enrolment and returns the ten single-use recovery codes once. */
export async function confirmOwnerEnrollment(
  code: string,
): Promise<{ user: UserProfile; recoveryCodes: string[] }> {
  const payload = await postAuthJson<{ user: UserProfile; recoveryCodes: string[] }>(
    "/api/auth/owner/totp/enroll",
    { code },
  );

  return { user: payload.user, recoveryCodes: payload.recoveryCodes };
}

export async function ownerLogout(): Promise<void> {
  await fetch("/api/auth/owner/logout", { method: "POST", credentials: "include" });
}

/**
 * The owner console's five mutations (Task 9's `/api/owner/staff` surface). Every one carries a
 * `freshTotp` — the owner's current authenticator code, re-checked server-side per call (§6.4) — so a
 * stolen console session alone cannot change anyone's powers.
 */
async function sendOwnerJson<T>(method: "POST" | "DELETE", url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new Error(payload?.error?.message || "The request failed.");
  }

  return parseJson<T>(response);
}

export async function ownerListStaff(): Promise<StaffDirectoryEntry[]> {
  const response = await fetch("/api/owner/staff", { method: "GET", credentials: "include", cache: "no-store" });

  if (!response.ok) {
    const payload = await parseJson<ApiErrorShape>(response).catch(() => undefined);
    throw new Error(payload?.error?.message || "The request failed.");
  }

  return (await parseJson<{ staff: StaffDirectoryEntry[] }>(response)).staff;
}

export async function ownerInviteStaff(input: {
  email: string;
  displayName: string;
  temporaryPassword: string;
  freshTotp: string;
}): Promise<UserProfile> {
  const payload = await sendOwnerJson<{ staff: UserProfile }>("POST", "/api/owner/staff", input);

  return payload.staff;
}

export async function ownerGrantScope(input: {
  userId: string;
  scope: string;
  freshTotp: string;
}): Promise<void> {
  const { userId, ...body } = input;
  await sendOwnerJson<{ scopes: unknown }>("POST", `/api/owner/staff/${userId}/scopes`, body);
}

export async function ownerRevokeScope(input: {
  userId: string;
  scope: string;
  freshTotp: string;
}): Promise<void> {
  const { userId, ...body } = input;
  await sendOwnerJson<{ scopes: unknown }>("DELETE", `/api/owner/staff/${userId}/scopes`, body);
}

export async function ownerDeactivateStaff(input: { userId: string; freshTotp: string }): Promise<void> {
  const { userId, ...body } = input;
  await sendOwnerJson<{ success: boolean }>("POST", `/api/owner/staff/${userId}/deactivate`, body);
}
```

Add `import type { StaffDirectoryEntry } from "@/src/modules/identity/domain/auth-types";` to the
existing type-only import at the top of the file.

**File (3 of 8):** `src/modules/identity/domain/auth-types.ts`

Append the directory projection the console renders and the projection of Task 8's invite flag. The
shape is the exact contract `listStaffDirectory(actor)` (Task 8) returns.

```ts
/**
 * One row of the owner console's staff directory (spec §6.4). It is a projection of the account plus
 * its granted scopes, so the console never sees a password hash or a TOTP ciphertext.
 */
export type StaffDirectoryEntry = {
  id: string;
  email: string;
  displayName: string;
  staffTier: StaffTier;
  scopes: string[];
  /** False once the owner has deactivated the account (§6.4 step 4 — the row survives). */
  active: boolean;
  /** True until the invitee replaces the temporary password the invite generated (§6.4 step 1). */
  mustChangePassword: boolean;
};
```

Add the flag to the already-declared `UserProfile`:

```ts
  /** Set by the staff invite; the owner console is its only reader (spec §6.4 step 1). */
  mustChangePassword?: boolean;
```

Task 8's `listStaffDirectory` must return `StaffDirectoryEntry[]`; if its Step 3 body was written with
an ad-hoc shape, replace that return type with this one — the field set above is the only one the
console reads.

**File (4 of 8):** `app/(staff)/auth/owner/page.tsx`

The mirror of [admin/page.tsx](file:///c:/Users/USER/New%20folder/app/(staff)/auth/admin/page.tsx), differing only in the 32 keys' prefix and the panel it renders.

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import {
  OwnerSigninPanel,
  type OwnerSigninPanelLabels,
} from "@/src/modules/identity/ui/owner-signin-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Owner Sign-In | Okkhor",
};

/**
 * The dedicated owner sign-in screen (spec §4.4). Like `/auth/admin` it resolves no privileged data —
 * the account is bound by the `okkhor_owner_totp` cookie, not the URL — and only reads `next`. It is
 * not in the middleware matcher, so it renders before any session exists.
 */
export default async function OwnerSigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const labels: OwnerSigninPanelLabels = {
    heading: t(locale, "identity.ownerAuth.heading"),
    lead: t(locale, "identity.ownerAuth.lead"),
    fieldEmail: t(locale, "identity.ownerAuth.fieldEmail"),
    fieldPassword: t(locale, "identity.ownerAuth.fieldPassword"),
    signIn: t(locale, "identity.ownerAuth.signIn"),
    signingIn: t(locale, "identity.ownerAuth.signingIn"),
    totpTitle: t(locale, "identity.ownerAuth.totpTitle"),
    totpLead: t(locale, "identity.ownerAuth.totpLead"),
    fieldCode: t(locale, "identity.ownerAuth.fieldCode"),
    verify: t(locale, "identity.ownerAuth.verify"),
    verifying: t(locale, "identity.ownerAuth.verifying"),
    useRecovery: t(locale, "identity.ownerAuth.useRecovery"),
    useAuthenticator: t(locale, "identity.ownerAuth.useAuthenticator"),
    recoveryTitle: t(locale, "identity.ownerAuth.recoveryTitle"),
    recoveryLead: t(locale, "identity.ownerAuth.recoveryLead"),
    recoveryField: t(locale, "identity.ownerAuth.recoveryField"),
    redeem: t(locale, "identity.ownerAuth.redeem"),
    redeeming: t(locale, "identity.ownerAuth.redeeming"),
    enrolTitle: t(locale, "identity.ownerAuth.enrolTitle"),
    enrolLead: t(locale, "identity.ownerAuth.enrolLead"),
    secretLabel: t(locale, "identity.ownerAuth.secretLabel"),
    uriLabel: t(locale, "identity.ownerAuth.uriLabel"),
    copy: t(locale, "identity.ownerAuth.copy"),
    copied: t(locale, "identity.ownerAuth.copied"),
    enrolConfirm: t(locale, "identity.ownerAuth.enrolConfirm"),
    enrolling: t(locale, "identity.ownerAuth.enrolling"),
    recoveryCodesTitle: t(locale, "identity.ownerAuth.recoveryCodesTitle"),
    recoveryCodesLead: t(locale, "identity.ownerAuth.recoveryCodesLead"),
    recoveryCodesNote: t(locale, "identity.ownerAuth.recoveryCodesNote"),
    continue: t(locale, "identity.ownerAuth.continue"),
    backToMember: t(locale, "identity.ownerAuth.backToMember"),
    invalid: t(locale, "identity.ownerAuth.invalid"),
    requestFailed: t(locale, "identity.ownerAuth.requestFailed"),
  };

  return (
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex flex-col justify-between editorial-grid">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <Link
          href="/"
          className="text-2xl font-extrabold font-headline tracking-tight text-on-surface"
        >
          Okkhor
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
          >
            {t(locale, "identity.auth.landingLink")}
          </Link>
          <span className="px-3 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-primary">language</span>
            {t(locale, "identity.auth.language")}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md p-8 sm:p-10">
          <OwnerSigninPanel labels={labels} nextPath={resolveSafeNextPath(params.next)} />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}
```

**File (5 of 8):** `app/(staff)/owner/layout.tsx`

```tsx
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n-cookie";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner Console | Okkhor",
};

/**
 * The owner-only composition root (spec §4.4, §6.4). It resolves the viewer from the **owner** cookie
 * class, never `okkhor_access`, so an admin session cannot reach this section by typing its URL — the
 * separation Task 11's edge gate also enforces, and here asserted where the session is actually read.
 */
export default async function OwnerConsoleLayout({ children }: { children: ReactNode }) {
  const accessToken = (await cookies()).get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    redirect("/auth/owner?next=%2Fowner");
  }

  const session = await getSessionFromAccessToken(accessToken).catch(() => undefined);

  if (!session || session.user.staffTier !== "owner") {
    redirect("/auth/owner");
  }

  const locale = await getLocale();

  return (
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex flex-col">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <span className="text-xl font-extrabold font-headline tracking-tight text-on-surface">
          {t(locale, "identity.ownerConsole.title")}
        </span>
        <span className="text-xs font-semibold text-on-surface-variant">
          {session.user.displayName}
        </span>
      </header>

      <main className="flex-1 px-4 py-10 lg:px-12">{children}</main>
    </div>
  );
}
```

**File (6 of 8):** `app/(staff)/owner/page.tsx`

```tsx
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  listStaffDirectory,
  type StaffDirectoryEntry,
} from "@/src/modules/identity/application/auth-service";
import { verifyAccessToken } from "@/src/modules/identity/domain/auth-jwt";
import { OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { STAFF_SCOPES } from "@/src/modules/identity/domain/staff-scopes";
import {
  OwnerStaffScreen,
  type OwnerStaffScreenLabels,
} from "@/src/modules/experience/ui/owner/owner-staff-screen";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n-cookie";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staff | Okkhor",
};

/**
 * The owner's staff directory (spec §6.4). The page resolves the principal from the owner cookie and
 * reads the directory server-side, so the island never handles a cookie; every mutation it makes goes
 * back through Task 9's `/api/owner/staff` routes.
 */
export default async function OwnerStaffPage() {
  const accessToken = (await cookies()).get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    redirect("/auth/owner?next=%2Fowner");
  }

  const actor = await verifyAccessToken(accessToken).catch(() => undefined);

  if (!actor) {
    redirect("/auth/owner");
  }

  const [staff, locale] = await Promise.all([listStaffDirectory(actor), getLocale()]);
  const directory: StaffDirectoryEntry[] = staff;

  const labels: OwnerStaffScreenLabels = {
    heading: t(locale, "identity.ownerConsole.heading"),
    lead: t(locale, "identity.ownerConsole.lead"),
    freshTotp: t(locale, "identity.ownerConsole.freshTotp"),
    freshTotpHint: t(locale, "identity.ownerConsole.freshTotpHint"),
    inviteTitle: t(locale, "identity.ownerConsole.inviteTitle"),
    fieldEmail: t(locale, "identity.ownerConsole.fieldEmail"),
    fieldDisplayName: t(locale, "identity.ownerConsole.fieldDisplayName"),
    fieldTemporaryPassword: t(locale, "identity.ownerConsole.fieldTemporaryPassword"),
    invite: t(locale, "identity.ownerConsole.invite"),
    inviting: t(locale, "identity.ownerConsole.inviting"),
    invited: t(locale, "identity.ownerConsole.invited"),
    directoryTitle: t(locale, "identity.ownerConsole.directoryTitle"),
    columnAccount: t(locale, "identity.ownerConsole.columnAccount"),
    columnScopes: t(locale, "identity.ownerConsole.columnScopes"),
    columnActions: t(locale, "identity.ownerConsole.columnActions"),
    noStaff: t(locale, "identity.ownerConsole.noStaff"),
    scopeGranted: t(locale, "identity.ownerConsole.scopeGranted"),
    scopeRevoked: t(locale, "identity.ownerConsole.scopeRevoked"),
    deactivate: t(locale, "identity.ownerConsole.deactivate"),
    deactivating: t(locale, "identity.ownerConsole.deactivating"),
    deactivated: t(locale, "identity.ownerConsole.deactivated"),
    waitForFreshCode: t(locale, "identity.ownerConsole.waitForFreshCode"),
    ownerBadge: t(locale, "identity.ownerConsole.ownerBadge"),
    adminBadge: t(locale, "identity.ownerConsole.adminBadge"),
    pendingPassword: t(locale, "identity.ownerConsole.pendingPassword"),
    requestFailed: t(locale, "identity.ownerConsole.requestFailed"),
  };

  return <OwnerStaffScreen labels={labels} scopes={[...STAFF_SCOPES]} staff={directory} />;
}
```

Because `owner-staff-screen.tsx` lives in the experience module and takes `StaffDirectoryEntry`
(re-exported by `auth-service`), keep the `type StaffDirectoryEntry` import from `auth-service` only
if Task 8 re-exports it there; otherwise import it from `@/src/modules/identity/domain/auth-types`
directly and drop it from the `auth-service` import.

**File (7 of 8):** `src/modules/experience/ui/owner/owner-staff-screen.tsx`

```tsx
"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";

import {
  ownerDeactivateStaff,
  ownerGrantScope,
  ownerInviteStaff,
  ownerRevokeScope,
} from "@/src/modules/identity/client/session-client";
import type { StaffDirectoryEntry } from "@/src/modules/identity/domain/auth-types";

const INPUT_CLASSES =
  "w-full px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 text-sm text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "px-5 py-2.5 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const PILL_CLASSES =
  "px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors disabled:opacity-50";

/** The localized copy the owner console island needs, resolved server-side (`ADR-002`). */
export type OwnerStaffScreenLabels = {
  heading: string;
  lead: string;
  freshTotp: string;
  freshTotpHint: string;
  inviteTitle: string;
  fieldEmail: string;
  fieldDisplayName: string;
  fieldTemporaryPassword: string;
  invite: string;
  inviting: string;
  invited: string;
  directoryTitle: string;
  columnAccount: string;
  columnScopes: string;
  columnActions: string;
  noStaff: string;
  scopeGranted: string;
  scopeRevoked: string;
  deactivate: string;
  deactivating: string;
  deactivated: string;
  waitForFreshCode: string;
  ownerBadge: string;
  adminBadge: string;
  pendingPassword: string;
  requestFailed: string;
};

/**
 * The owner's staff-management screen (spec §6.1, §6.4). It renders the server-resolved directory and
 * performs every mutation straight against Task 9's routes, then `router.refresh()`es so the page's
 * server read is the single source of truth — the island never keeps its own copy of the grants.
 *
 * One "current authenticator code" field serves the whole screen: every mutation must carry a
 * `freshTotp` (§6.4), and asking for it once per action would be unusable. The server re-checks it on
 * every call, so this is ergonomics, not a weakening.
 */
export function OwnerStaffScreen({
  staff,
  scopes,
  labels,
}: {
  staff: StaffDirectoryEntry[];
  scopes: string[];
  labels: OwnerStaffScreenLabels;
}) {
  const router = useRouter();
  const [freshTotp, setFreshTotp] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [tone, setTone] = useState<"neutral" | "success" | "error">("neutral");
  const [message, setMessage] = useState("");

  const ready = freshTotp.trim().length === 6;

  async function mutate(key: string, run: () => Promise<void>, done: string) {
    setBusy(key);
    setTone("neutral");
    setMessage("");

    try {
      await run();
      setTone("success");
      setMessage(done);
      router.refresh();
    } catch (error) {
      setTone("error");
      setMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setBusy(null);
    }
  }

  async function handleInvite() {
    await mutate(
      "invite",
      async () => {
        await ownerInviteStaff({
          email: email.trim(),
          displayName: displayName.trim(),
          temporaryPassword,
          freshTotp: freshTotp.trim(),
        });
        setEmail("");
        setDisplayName("");
        setTemporaryPassword("");
      },
      labels.invited,
    );
  }

  const toneClass =
    tone === "error" ? "text-error" : tone === "success" ? "text-primary" : "text-on-surface-variant";

  return (
    <div className="space-y-10 max-w-5xl">
      <div>
        <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
          {labels.heading}
        </h1>
        <p className="text-xs text-on-surface-variant mt-1">{labels.lead}</p>
      </div>

      <div className="rounded-2xl border border-outline-variant/35 bg-surface-container-low p-5 space-y-1.5">
        <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-fresh-totp">
          {labels.freshTotp}
        </label>
        <input
          autoComplete="one-time-code"
          className={`${INPUT_CLASSES} max-w-xs font-mono tracking-widest`}
          id="owner-fresh-totp"
          inputMode="numeric"
          maxLength={6}
          name="owner-fresh-totp"
          onChange={(event) => setFreshTotp(event.target.value.replace(/\D/g, ""))}
          value={freshTotp}
        />
        <p className="text-[11px] text-on-surface-variant">{labels.freshTotpHint}</p>
      </div>

      <form
        className="rounded-2xl border border-outline-variant/35 bg-surface-container-low p-5 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleInvite();
        }}
      >
        <h2 className="font-headline font-bold text-lg text-on-surface">{labels.inviteTitle}</h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="owner-invite-email"
              name="owner-invite-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-name">
              {labels.fieldDisplayName}
            </label>
            <input
              className={INPUT_CLASSES}
              id="owner-invite-name"
              name="owner-invite-name"
              onChange={(event) => setDisplayName(event.target.value)}
              required
              value={displayName}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-invite-password">
              {labels.fieldTemporaryPassword}
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASSES}
              id="owner-invite-password"
              name="owner-invite-password"
              onChange={(event) => setTemporaryPassword(event.target.value)}
              required
              type="password"
              value={temporaryPassword}
            />
          </div>
        </div>

        <button className={PRIMARY_BUTTON_CLASSES} disabled={!ready || busy !== null} type="submit">
          {busy === "invite" ? labels.inviting : labels.invite}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-headline font-bold text-lg text-on-surface">{labels.directoryTitle}</h2>

        {staff.length === 0 ? (
          <p className="text-xs text-on-surface-variant">{labels.noStaff}</p>
        ) : (
          <ul className="divide-y divide-outline-variant/25 rounded-2xl border border-outline-variant/35 bg-surface-container-low">
            {staff.map((entry) => (
              <li className="flex flex-wrap items-center gap-3 p-4" key={entry.id}>
                <div className="min-w-[12rem] flex-1">
                  <p className="text-sm font-bold text-on-surface">{entry.displayName}</p>
                  <p className="text-[11px] text-on-surface-variant">{entry.email}</p>
                </div>

                <span className="px-2.5 py-1 rounded-lg bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
                  {entry.staffTier === "owner" ? labels.ownerBadge : labels.adminBadge}
                </span>

                {entry.mustChangePassword ? (
                  <span className="text-[11px] text-on-surface-variant">{labels.pendingPassword}</span>
                ) : null}

                <div className="flex flex-wrap gap-1.5">
                  {scopes.map((scope) => {
                    const granted = entry.scopes.includes(scope);
                    const key = `${entry.id}:${scope}`;

                    return (
                      <button
                        className={`${PILL_CLASSES} ${
                          granted
                            ? "bg-primary/15 border-primary/40 text-primary"
                            : "bg-surface-container-high border-outline-variant/35 text-on-surface-variant"
                        }`}
                        disabled={!ready || entry.staffTier === "owner" || busy !== null}
                        key={scope}
                        onClick={() =>
                          void mutate(
                            key,
                            () =>
                              granted
                                ? ownerRevokeScope({
                                    userId: entry.id,
                                    scope,
                                    freshTotp: freshTotp.trim(),
                                  })
                                : ownerGrantScope({
                                    userId: entry.id,
                                    scope,
                                    freshTotp: freshTotp.trim(),
                                  }),
                            granted ? labels.scopeRevoked : labels.scopeGranted,
                          )
                        }
                        type="button"
                      >
                        {scope}
                      </button>
                    );
                  })}
                </div>

                <button
                  className={`${PILL_CLASSES} bg-surface-container-high border-outline-variant/35 text-error hover:bg-surface-container-highest`}
                  disabled={!ready || entry.staffTier === "owner" || !entry.active || busy !== null}
                  onClick={() =>
                    void mutate(
                      entry.id,
                      () =>
                        ownerDeactivateStaff({ userId: entry.id, freshTotp: freshTotp.trim() }),
                      labels.deactivated,
                    )
                  }
                  type="button"
                >
                  {busy === entry.id ? labels.deactivating : labels.deactivate}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!ready ? <p className="text-[11px] text-on-surface-variant">{labels.waitForFreshCode}</p> : null}

      {message ? (
        <p className={`text-xs ${toneClass}`} role={tone === "error" ? "alert" : "status"}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
```

The scope toggles are one button per (account, scope) pair: filled when the grant exists, muted when
it does not, and disabled for the owner's own row, whose `ownerScopeSet()` (Task 3) cannot be
narrowed. The invite form and every toggle share the single "current authenticator code" field,
because `assertOwnerMutation` (Task 8) re-checks a fresh code on every call.

**File (8 of 8):** the copy

Add to `src/modules/experience/i18n/messages/en/identity.ts` (in the block that already holds
`identity.adminAuth.*`, which begins at [L254](file:///c:/Users/USER/New%20folder/src/modules/experience/i18n/messages/en/identity.ts#L254)):

```ts
  "identity.ownerAuth.heading": "Owner Sign-In",
  "identity.ownerAuth.lead":
    "The owner account is separate from every other sign-in and always requires an authenticator code.",
  "identity.ownerAuth.fieldEmail": "Email address",
  "identity.ownerAuth.fieldPassword": "Password",
  "identity.ownerAuth.signIn": "Continue",
  "identity.ownerAuth.signingIn": "Checking...",
  "identity.ownerAuth.totpTitle": "Enter your authenticator code",
  "identity.ownerAuth.totpLead": "Open your authenticator app and enter the current 6-digit code.",
  "identity.ownerAuth.fieldCode": "Authenticator code",
  "identity.ownerAuth.verify": "Verify and sign in",
  "identity.ownerAuth.verifying": "Verifying...",
  "identity.ownerAuth.useRecovery": "Use a recovery code instead",
  "identity.ownerAuth.useAuthenticator": "Use your authenticator instead",
  "identity.ownerAuth.recoveryTitle": "Enter a recovery code",
  "identity.ownerAuth.recoveryLead":
    "Each recovery code works once. Redeeming one signs you in and leaves your authenticator unchanged.",
  "identity.ownerAuth.recoveryField": "Recovery code",
  "identity.ownerAuth.redeem": "Redeem and sign in",
  "identity.ownerAuth.redeeming": "Redeeming...",
  "identity.ownerAuth.enrolTitle": "Set up your authenticator",
  "identity.ownerAuth.enrolLead":
    "Add this key to your authenticator app, then enter the code it shows to finish setting up.",
  "identity.ownerAuth.secretLabel": "Setup key",
  "identity.ownerAuth.uriLabel": "Setup link",
  "identity.ownerAuth.copy": "Copy",
  "identity.ownerAuth.copied": "Copied",
  "identity.ownerAuth.enrolConfirm": "Confirm and continue",
  "identity.ownerAuth.enrolling": "Confirming...",
  "identity.ownerAuth.recoveryCodesTitle": "Save your recovery codes",
  "identity.ownerAuth.recoveryCodesLead":
    "These ten codes are shown once. Each can sign you in a single time if you lose your authenticator.",
  "identity.ownerAuth.recoveryCodesNote":
    "Store them somewhere safe and offline. Anyone holding one can sign in as the owner.",
  "identity.ownerAuth.continue": "Continue to the owner console",
  "identity.ownerAuth.backToMember": "Back to member sign-in",
  "identity.ownerAuth.invalid": "That code is not valid. Try again.",
  "identity.ownerAuth.requestFailed": "The request failed. Please try again.",
  "identity.ownerConsole.title": "Owner Console",
  "identity.ownerConsole.heading": "Staff & scopes",
  "identity.ownerConsole.lead":
    "Invite administrators, grant each one only the scopes it needs, and deactivate accounts you no longer want.",
  "identity.ownerConsole.freshTotp": "Current authenticator code",
  "identity.ownerConsole.freshTotpHint":
    "Every change below is re-checked against this code, exactly as it was asked for — a change made with a code older than a minute is refused.",
  "identity.ownerConsole.inviteTitle": "Invite an administrator",
  "identity.ownerConsole.fieldEmail": "Email address",
  "identity.ownerConsole.fieldDisplayName": "Display name",
  "identity.ownerConsole.fieldTemporaryPassword": "Temporary password",
  "identity.ownerConsole.invite": "Create the account",
  "identity.ownerConsole.inviting": "Creating...",
  "identity.ownerConsole.invited": "The account was created with no scopes.",
  "identity.ownerConsole.directoryTitle": "Staff directory",
  "identity.ownerConsole.columnAccount": "Account",
  "identity.ownerConsole.columnScopes": "Scopes",
  "identity.ownerConsole.columnActions": "Actions",
  "identity.ownerConsole.noStaff": "There are no staff accounts yet.",
  "identity.ownerConsole.scopeGranted": "The scope was granted.",
  "identity.ownerConsole.scopeRevoked": "The scope was revoked.",
  "identity.ownerConsole.deactivate": "Deactivate",
  "identity.ownerConsole.deactivating": "Deactivating...",
  "identity.ownerConsole.deactivated": "The account was deactivated.",
  "identity.ownerConsole.waitForFreshCode": "Enter your current authenticator code to make changes.",
  "identity.ownerConsole.ownerBadge": "Owner",
  "identity.ownerConsole.adminBadge": "Administrator",
  "identity.ownerConsole.pendingPassword": "Temporary password not yet changed",
  "identity.ownerConsole.requestFailed": "The request failed. Please try again.",
```

And to `src/modules/experience/i18n/messages/bn/identity.ts`, in the same positions, the Bengali
equivalents — the key list must match exactly, because `MessageKey` is derived from the `en` catalog
and `catalogs` requires a total record for every locale:

```ts
  "identity.ownerAuth.heading": "মালিক সাইন-ইন",
  "identity.ownerAuth.lead":
    "মালিক অ্যাকাউন্ট অন্য সব সাইন-ইন থেকে আলাদা এবং সবসময় একটি অথেনটিকেটর কোড দরকার।",
  "identity.ownerAuth.fieldEmail": "ইমেইল ঠিকানা",
  "identity.ownerAuth.fieldPassword": "পাসওয়ার্ড",
  "identity.ownerAuth.signIn": "চালিয়ে যান",
  "identity.ownerAuth.signingIn": "যাচাই করা হচ্ছে...",
  "identity.ownerAuth.totpTitle": "আপনার অথেনটিকেটর কোড দিন",
  "identity.ownerAuth.totpLead": "অথেনটিকেটর অ্যাপ খুলে বর্তমান ৬ সংখ্যার কোডটি দিন।",
  "identity.ownerAuth.fieldCode": "অথেনটিকেটর কোড",
  "identity.ownerAuth.verify": "যাচাই করে সাইন ইন করুন",
  "identity.ownerAuth.verifying": "যাচাই করা হচ্ছে...",
  "identity.ownerAuth.useRecovery": "বরং একটি রিকভারি কোড ব্যবহার করুন",
  "identity.ownerAuth.useAuthenticator": "বরং আপনার অথেনটিকেটর ব্যবহার করুন",
  "identity.ownerAuth.recoveryTitle": "একটি রিকভারি কোড দিন",
  "identity.ownerAuth.recoveryLead":
    "প্রতিটি রিকভারি কোড একবার কাজ করে। একটি ব্যবহার করলে আপনি সাইন ইন হবেন এবং আপনার অথেনটিকেটর অপরিবর্তিত থাকবে।",
  "identity.ownerAuth.recoveryField": "রিকভারি কোড",
  "identity.ownerAuth.redeem": "ব্যবহার করে সাইন ইন করুন",
  "identity.ownerAuth.redeeming": "ব্যবহার করা হচ্ছে...",
  "identity.ownerAuth.enrolTitle": "আপনার অথেনটিকেটর সেট আপ করুন",
  "identity.ownerAuth.enrolLead":
    "এই কীটি আপনার অথেনটিকেটর অ্যাপে যোগ করুন, তারপর সেটআপ শেষ করতে অ্যাপে দেখানো কোডটি দিন।",
  "identity.ownerAuth.secretLabel": "সেটআপ কী",
  "identity.ownerAuth.uriLabel": "সেটআপ লিংক",
  "identity.ownerAuth.copy": "কপি",
  "identity.ownerAuth.copied": "কপি হয়েছে",
  "identity.ownerAuth.enrolConfirm": "নিশ্চিত করে চালিয়ে যান",
  "identity.ownerAuth.enrolling": "নিশ্চিত করা হচ্ছে...",
  "identity.ownerAuth.recoveryCodesTitle": "আপনার রিকভারি কোড সংরক্ষণ করুন",
  "identity.ownerAuth.recoveryCodesLead":
    "এই দশটি কোড একবারই দেখানো হয়। অথেনটিকেটর হারালে প্রতিটি একবার সাইন ইন করতে পারবে।",
  "identity.ownerAuth.recoveryCodesNote":
    "নিরাপদে এবং অফলাইনে সংরক্ষণ করুন। যে কেউ একটি পেলে মালিক হিসেবেই সাইন ইন করতে পারবে।",
  "identity.ownerAuth.continue": "মালিক কনসোলে যান",
  "identity.ownerAuth.backToMember": "সদস্য সাইন-ইনে ফিরে যান",
  "identity.ownerAuth.invalid": "কোডটি সঠিক নয়। আবার চেষ্টা করুন।",
  "identity.ownerAuth.requestFailed": "অনুরোধ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।",
  "identity.ownerConsole.title": "মালিক কনসোল",
  "identity.ownerConsole.heading": "কর্মী ও স্কোপ",
  "identity.ownerConsole.lead":
    "প্রশাসক আমন্ত্রণ জানান, প্রত্যেককে শুধু দরকারি স্কোপ দিন, এবং অপ্রয়োজনীয় অ্যাকাউন্ট নিষ্ক্রিয় করুন।",
  "identity.ownerConsole.freshTotp": "বর্তমান অথেনটিকেটর কোড",
  "identity.ownerConsole.freshTotpHint":
    "নিচের প্রতিটি পরিবর্তন এই কোডটি দিয়েই যাচাই করা হয় — এক মিনিটের পুরনো কোড দিয়ে করা পরিবর্তন প্রত্যাখ্যাত হবে।",
  "identity.ownerConsole.inviteTitle": "একজন প্রশাসক আমন্ত্রণ জানান",
  "identity.ownerConsole.fieldEmail": "ইমেইল ঠিকানা",
  "identity.ownerConsole.fieldDisplayName": "প্রদর্শিত নাম",
  "identity.ownerConsole.fieldTemporaryPassword": "সাময়িক পাসওয়ার্ড",
  "identity.ownerConsole.invite": "অ্যাকাউন্ট তৈরি করুন",
  "identity.ownerConsole.inviting": "তৈরি করা হচ্ছে...",
  "identity.ownerConsole.invited": "অ্যাকাউন্টটি কোনো স্কোপ ছাড়াই তৈরি হয়েছে।",
  "identity.ownerConsole.directoryTitle": "কর্মী তালিকা",
  "identity.ownerConsole.columnAccount": "অ্যাকাউন্ট",
  "identity.ownerConsole.columnScopes": "স্কোপ",
  "identity.ownerConsole.columnActions": "কার্যক্রম",
  "identity.ownerConsole.noStaff": "এখনও কোনো কর্মী অ্যাকাউন্ট নেই।",
  "identity.ownerConsole.scopeGranted": "স্কোপটি দেওয়া হয়েছে।",
  "identity.ownerConsole.scopeRevoked": "স্কোপটি প্রত্যাহার করা হয়েছে।",
  "identity.ownerConsole.deactivate": "নিষ্ক্রিয় করুন",
  "identity.ownerConsole.deactivating": "নিষ্ক্রিয় করা হচ্ছে...",
  "identity.ownerConsole.deactivated": "অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।",
  "identity.ownerConsole.waitForFreshCode": "পরিবর্তন করতে বর্তমান অথেনটিকেটর কোডটি দিন।",
  "identity.ownerConsole.ownerBadge": "মালিক",
  "identity.ownerConsole.adminBadge": "প্রশাসক",
  "identity.ownerConsole.pendingPassword": "সাময়িক পাসওয়ার্ড এখনও পরিবর্তন করা হয়নি",
  "identity.ownerConsole.requestFailed": "অনুরোধ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।",
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/owner-signin-panel.test.tsx tests/unit/code-input.test.tsx
npm run typecheck
npm run lint
```

Expected: the new suite passes and `code-input.test.tsx` stays green (`CodeInput` is untouched — the
owner panel imports it). `typecheck` is the real gate for the copy block: it fails loudly if a key was
added to `en` without `bn` or vice versa, which is the whole reason the two blocks are in one step.

### Step 5: Commit

```powershell
git add "app/(staff)/auth/owner/page.tsx" "app/(staff)/owner/layout.tsx" "app/(staff)/owner/page.tsx" src/modules/identity/ui/owner-signin-panel.tsx src/modules/experience/ui/owner/owner-staff-screen.tsx src/modules/identity/client/session-client.ts src/modules/identity/domain/auth-types.ts src/modules/experience/i18n/messages/en/identity.ts src/modules/experience/i18n/messages/bn/identity.ts tests/unit/owner-signin-panel.test.tsx
git commit -m "feat(owner): add the owner sign-in screen and the staff console" -m "Renders the owner portal's credential and authenticator states, the owner-only console shell resolved from the owner cookie class, and the invite/grant/revoke/deactivate screen over Task 9's endpoints, with the ownerAuth and ownerConsole copy in both locales (spec §4.4, §6.4)."
```

---

## Task 11: The edge gate — the route area decides the required audience

**Owner: integration-engineer**

The edge's own gate still asks a *role* question — `claims.roles.includes("admin")` at
`auth-gate-filter.ts` L162 — and the audience model retires that question. An admin is no longer a
member who happens to carry a role, and the owner is not a member at all (§4.2). This task replaces
the one admin test with a route-area → required-audience map, adds `/owner` to the protected
prefixes, and hands a wrong-audience session to **its own** home rather than to `/auth`, so a member
who lands on `/admin-console` never meets a sign-in screen the session cannot use (§4.2's "never an
auth loop").

Three properties keep this small:

- The gate sequence is unchanged — access token, then email-verified, then the area — so the verify
  redirect and its anti-loop exemption are untouched.
- It needs **no** auth-service change: the filter already calls `verifyAccessTokenEdge`, and after
  Task 4 that returns the full `AccessClaims`, `aud`/`staffTier`/`scopes` included.
- It decides the **audience** only, never a scope. A scope can be revoked inside the access-token TTL,
  so the edge must not consult it; the console's per-area scope checks are Task 12's layouts and the
  server-side checks stay authoritative (ADR-011). The audience, by contrast, is stamped at mint and
  cannot change during a token's life — which is exactly why the edge may decide it outright.

**Contract note (AGENTS.md).** This changes what the edge returns for a wrong-area request — a 307 to
a home path instead of a 307 to `/auth` — and retires the implicit rule "any token carrying the
`admin` role may enter `/admin*`". The edge gate is middleware, not an HTTP endpoint, so there is no
request in `postman/collections/Okkhor API (generated)` to add or amend for it; following
`postman/skills/api-engineer/SKILL.md`'s "decline unnecessary setup", the audience matrix is recorded
as an executable check instead — `tests/unit/gateway/auth-gate-filter.test.ts` below is that saved
check. The endpoints this plan *does* add are Task 9's owner portal, whose requests belong beside the
existing `api/auth/admin/` tree (`totp/Confirm an administrator authenticator code`,
`Redeem an administrator recovery code`).

**Hand-off to Task 12.** The console layout must not bounce an admin it cannot place back to a member
route: the edge would send them straight back. Its fallback is the console's own landing, never
`/home`.

### Files

- Modify `src/modules/gateway/filters/auth-gate-filter.ts`
- Modify `tests/unit/gateway/auth-gate-filter.test.ts`
- Modify `tests/integration/auth-middleware.test.ts` — the mock claims must carry `aud`, and the two
  `/admin*` bounces now land on `/home` rather than `/auth`
- Modify `tests/integration/middleware-parity.test.ts` — the default mock claims must carry `aud`
- Modify `tests/integration/auth-bounce.test.ts` — the default mock claims must carry `aud`

### Step 1: the failing test

The three existing tests are kept verbatim — they present no token, so the audience map does not
touch them. The matrix below is new and needs a real token, because the filter verifies one; the
minting pattern is Task 4's `signAccessToken`, and `emailVerifiedAt` must be set or every case stops
at the verify redirect before it reaches the gate under test.

**File:** `tests/unit/gateway/auth-gate-filter.test.ts`

```ts
// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { signAccessToken } from "@/src/modules/identity/domain/auth-jwt";
import type { AccountKind, UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { authGateFilter } from "@/src/modules/gateway/filters/auth-gate-filter";

function makeContext(pathname: string, overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "GET",
    pathname,
    search: "",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-42",
    ...overrides,
  };
}

function profile(overrides: Partial<UserProfile> = {}): UserProfile {
  const stamp = "2026-12-06T00:00:00.000Z";

  return {
    id: "u-1",
    email: "u-1@example.com",
    displayName: "User One",
    locale: "en",
    roles: ["learner"],
    accountKind: "member",
    emailVerifiedAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
    passwordUpdatedAt: stamp,
    ...overrides,
  };
}

const member = () => profile();
const scholar = () => profile({ id: "u-scholar", roles: ["learner", "scholar"] });
const admin = () => profile({ id: "u-admin", accountKind: "staff", staffTier: "admin", roles: [] });
const owner = () => profile({ id: "u-owner", accountKind: "staff", staffTier: "owner", roles: [] });

/** A signed-in request: the token is a real one, minted and then verified by the filter itself. */
async function signedIn(
  pathname: string,
  user: UserProfile,
  audience: AccountKind,
  scopes: string[] = [],
): Promise<EdgeContext> {
  const token = await signAccessToken(user, "session-1", audience, scopes);

  return makeContext(pathname, {
    headers: new Map([["cookie", `${ACCESS_TOKEN_COOKIE}=${token}`]]),
  });
}

/** Where the gate sent the request, or `undefined` when it let it through. */
async function destinationOf(ctx: EdgeContext): Promise<string | undefined> {
  const outcome = await authGateFilter.run(ctx);

  return outcome && outcome.kind === "respond" ? outcome.response.redirectTo : undefined;
}

describe("authGateFilter", () => {
  it("redirects a signed-out visitor from a protected path to /auth with the destination", async () => {
    const outcome = await authGateFilter.run(makeContext("/en/home"));

    expect(outcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth?next=%2Fen%2Fhome" },
    });
  });

  it("preserves a locale-prefixed path's locale in the okkhor_locale cookie (Q3)", async () => {
    const outcome = await authGateFilter.run(makeContext("/bn/community"));

    expect(outcome).toMatchObject({
      kind: "respond",
      response: {
        redirectTo: "https://okkhor.io/auth?next=%2Fbn%2Fcommunity",
        headers: { "Set-Cookie": expect.stringContaining("okkhor_locale=bn") },
      },
    });
  });

  it("leaves the visitor's language choice untouched for an unprefixed path", async () => {
    const outcome = await authGateFilter.run(makeContext("/home"));

    if (!outcome || outcome.kind !== "respond") throw new Error("expected a redirect outcome");
    expect(outcome.response.headers).toBeUndefined();
  });

  describe("the audience matrix (spec §4.2)", () => {
    it("admits a member session to a member route", async () => {
      await expect(
        authGateFilter.run(await signedIn("/home", member(), "member")),
      ).resolves.toBeUndefined();
    });

    it("admits a scholar to the creator surface", async () => {
      await expect(
        authGateFilter.run(await signedIn("/scholar-os", scholar(), "member")),
      ).resolves.toBeUndefined();
    });

    it("admits the verify screen to an unverified member", async () => {
      const unverified = profile({ emailVerifiedAt: undefined });

      await expect(
        authGateFilter.run(await signedIn("/auth/verify", unverified, "member")),
      ).resolves.toBeUndefined();
    });

    it("admits a staff session to the console", async () => {
      await expect(
        authGateFilter.run(await signedIn("/admin-console", admin(), "staff", ["content-review"])),
      ).resolves.toBeUndefined();
    });

    it("admits the owner to /owner", async () => {
      await expect(
        authGateFilter.run(await signedIn("/owner", owner(), "staff")),
      ).resolves.toBeUndefined();
    });

    it("admits the owner to the console as well — the owner holds every scope", async () => {
      await expect(
        authGateFilter.run(await signedIn("/admin-console", owner(), "staff")),
      ).resolves.toBeUndefined();
    });

    it("sends a member session at the console to /home", async () => {
      expect(await destinationOf(await signedIn("/admin-console", member(), "member"))).toBe(
        "https://okkhor.io/home",
      );
    });

    it("sends a member session at /owner to /home", async () => {
      expect(await destinationOf(await signedIn("/owner", member(), "member"))).toBe(
        "https://okkhor.io/home",
      );
    });

    it("sends a staff session on a member route to the console", async () => {
      expect(await destinationOf(await signedIn("/home", admin(), "staff"))).toBe(
        "https://okkhor.io/admin-console",
      );
    });

    it("sends a staff session off the creator surface — staff are not creators (spec §5)", async () => {
      expect(await destinationOf(await signedIn("/scholar-os", admin(), "staff"))).toBe(
        "https://okkhor.io/admin-console",
      );
    });

    it("sends an admin at /owner to the console — the owner area is never open to an admin", async () => {
      expect(await destinationOf(await signedIn("/owner", admin(), "staff"))).toBe(
        "https://okkhor.io/admin-console",
      );
    });

    it("sends the owner on a member route to /owner", async () => {
      expect(await destinationOf(await signedIn("/home", owner(), "staff"))).toBe(
        "https://okkhor.io/owner",
      );
    });

    it("keeps a locale prefix when it sends a member session home", async () => {
      expect(await destinationOf(await signedIn("/bn/admin-console", member(), "member"))).toBe(
        "https://okkhor.io/bn/home",
      );
    });

    it("never sends a wrong-area session back to /auth", async () => {
      const destination = await destinationOf(await signedIn("/admin-console", member(), "member"));

      expect(destination).not.toContain("/auth");
    });
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/gateway/auth-gate-filter.test.ts
```

Expected: the three signed-out tests still pass, and every matrix case fails. `destinationOf` returns
`undefined` for a member at `/admin-console` (today the gate only looks for the `admin` *role*, and a
member profile carries `learner`), and it returns `undefined` for a staff session on `/home` (no gate
runs there at all today, so a staff member is simply admitted). `/owner` is not in
`PROTECTED_PATH_PREFIXES`, so `match` never fires for it and the two `/owner` cases return `undefined`
too.

### Step 3: replace the role test with the audience map

One file. The whole filter is given, because four places move together: the prefix list, the new
audience helpers, the gate itself, and the comment that justified the old role test.

**File:** `src/modules/gateway/filters/auth-gate-filter.ts`

```ts
// src/modules/gateway/filters/auth-gate-filter.ts
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import type { AccessClaims, AccountKind } from "@/src/modules/identity/domain/auth-types";
import { LOCALE_COOKIE } from "@/src/modules/platform/domain/locale";
import { parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
import type { EdgeContext, EdgeOutcome } from "../domain/edge-context";
import type { EdgeFilter } from "../domain/edge-filter";

/**
 * The sections behind the access-token → email-verified → audience gates (SP4 §6.1, D-9). Moved
 * verbatim from middleware.ts (L19–36); `/owner` joins the list with the owner console — it was never
 * a member path (spec §4.2, §4.5).
 */
const PROTECTED_PATH_PREFIXES = [
  "/home",
  "/inbox",
  "/search",
  "/community",
  "/sessions",
  "/categories",
  "/scholar-verify",
  "/studio",
  "/admin",
  "/admin-console",
  "/owner",
  "/library",
  "/notifications",
  "/profile",
  "/settings",
  "/feedback",
  "/scholar-os",
];

/** The two staff areas. They differ only in tier, so one list carries both. */
const STAFF_AREA_PREFIXES = ["/admin", "/admin-console"];

const MEMBER_HOME = "/home";
const ADMIN_HOME = "/admin-console";
const OWNER_HOME = "/owner";

/** Drops a leading locale segment, so `/en/home` and `/home` gate identically. */
function stripLocale(pathname: string): string {
  const existing = parseLocaleFromPath(pathname);
  if (existing === null) return pathname;
  const rest = pathname.slice(existing.length + 1);

  return rest === "" ? "/" : rest;
}

function isProtectedPath(pathname: string): boolean {
  const path = stripLocale(pathname);

  if (path === "/auth/verify" || path.startsWith("/auth/verify/")) {
    return true;
  }

  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/** Reads one cookie value out of a raw `Cookie` header (the pipeline's framework-free view). */
function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }

  return undefined;
}

/** A top-level navigation that arrived from another site (2d §6.6) — its Strict cookies are absent. */
function isCrossSiteNavigation(ctx: EdgeContext): boolean {
  return ctx.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site";
}

/**
 * Carries the requested locale across the auth redirect (`frontend-audit` Q3). The `(staff)` tree —
 * and its `/auth` sign-in surface — carries no locale in its path, so it renders from the
 * `okkhor_locale` cookie (`app/i18n-cookie.ts`); a locale-prefixed gated path (`/bn/community`)
 * therefore has to write its locale into that cookie, or the sign-in chrome falls back to the
 * default `en` and `lang="en"`. Returns `undefined` for an unprefixed path, so the visitor's
 * existing language choice is left untouched. The attributes mirror `setLocaleAction`.
 */
function localeCookieHeader(pathname: string): string | undefined {
  const locale = parseLocaleFromPath(pathname);
  if (locale === null) return undefined;

  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`;
}

function redirectToAuth(ctx: EdgeContext): EdgeOutcome {
  const next = `${ctx.pathname}${ctx.search}`;
  const localeCookie = localeCookieHeader(ctx.pathname);

  // With `SameSite=Strict` on every auth cookie, a top-level cross-site deep link arrives without
  // them. Route it through the same-site bounce hop so the follow-up navigation presents the cookie;
  // `/auth/bounce` is not a protected path, so the catch-all matcher passes it through and it cannot
  // loop (2d §6.6, SP4 §6.1).
  if (isCrossSiteNavigation(ctx)) {
    const bounceUrl = new URL("/auth/bounce", ctx.origin);
    bounceUrl.searchParams.set("next", next);
    return respondWithRedirect(bounceUrl, localeCookie);
  }

  const authUrl = new URL("/auth", ctx.origin);
  authUrl.searchParams.set("next", next);

  return respondWithRedirect(authUrl, localeCookie);
}

/** The one hop a deep link cannot loop through: only an unverified session is ever sent here. */
function redirectToVerify(ctx: EdgeContext): EdgeOutcome {
  const url = new URL("/auth/verify", ctx.origin);
  url.searchParams.set("next", `${ctx.pathname}${ctx.search}`);

  return respondWithRedirect(url, localeCookieHeader(ctx.pathname));
}

function respondWithRedirect(url: URL, setCookie?: string): EdgeOutcome {
  return {
    kind: "respond",
    response: {
      status: 307,
      redirectTo: url.toString(),
      ...(setCookie ? { headers: { "Set-Cookie": setCookie } } : {}),
    },
  };
}

/**
 * The audience a protected path requires (spec §4.2). Three areas, in this precedence: the owner
 * console (staff, and `staffTier:"owner"`), the two staff areas (staff), and everything else — the
 * member surface. `/scholar-os` and `/scholar-verify` sit in that last group deliberately: the owner
 * and the admins are not creators, so a staff session is bounced from them (spec §5).
 */
type RequiredAudience = { aud: AccountKind; ownerOnly?: true };

function requiredAudience(path: string): RequiredAudience {
  if (path === OWNER_HOME || path.startsWith(`${OWNER_HOME}/`)) {
    return { aud: "staff", ownerOnly: true };
  }

  if (STAFF_AREA_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return { aud: "staff" };
  }

  return { aud: "member" };
}

/**
 * Does this principal's audience satisfy the area? The audience is stamped at mint, so unlike a scope
 * it cannot change within a token's life — which is what lets the edge decide it without a lookup.
 */
function admits(claims: AccessClaims, required: RequiredAudience): boolean {
  if (required.aud === "staff") {
    return claims.aud === "staff" && (required.ownerOnly !== true || claims.staffTier === "owner");
  }

  return claims.aud === "member";
}

/**
 * Where a session belongs, by audience: a member to `/home` (locale-prefixed when the blocked path
 * was), an admin to the console, the owner to `/owner`. This is the destination for a wrong-area visit
 * — sending it to `/auth` would offer a sign-in screen the session cannot use, and the member surface
 * would bounce a staff session back (spec §4.2).
 */
function homeFor(claims: AccessClaims, blockedPath: string): string {
  if (claims.aud === "staff") {
    return claims.staffTier === "owner" ? OWNER_HOME : ADMIN_HOME;
  }

  const locale = parseLocaleFromPath(blockedPath);

  return locale === null ? MEMBER_HOME : `/${locale}${MEMBER_HOME}`;
}

/** Sends a signed-in session to the area its audience owns. No cookie: the locale is already set. */
function redirectHome(ctx: EdgeContext, home: string): EdgeOutcome {
  return respondWithRedirect(new URL(home, ctx.origin));
}

/** The access-token → email-verified → audience gate for document routes (middleware.ts L178–232). */
export const authGateFilter: EdgeFilter = {
  name: "authGate",
  phase: "pre",
  order: 30,
  match: (ctx) => isProtectedPath(ctx.pathname),
  async run(ctx) {
    const accessToken = readCookie(ctx.headers.get("cookie"), ACCESS_TOKEN_COOKIE);

    if (!accessToken) {
      return redirectToAuth(ctx);
    }

    try {
      const claims = await verifyAccessTokenEdge(accessToken);
      const isVerifyArea = ctx.pathname === "/auth/verify" || ctx.pathname.startsWith("/auth/verify/");

      // The gate: an unproven email is confined to the verify screen. The verify screen itself is
      // exempt, so the redirect cannot loop (2b §6.5).
      if (!claims.emailVerified && !isVerifyArea) {
        return redirectToVerify(ctx);
      }

      // The edge sees the JWT only. The audience is the one decision it can make outright: `aud` is
      // stamped at mint and cannot change during a token's life. A *scope* can be revoked inside the
      // access-token TTL, so the edge deliberately does not consult it — the server-side scope checks
      // stay authoritative (ADR-011).
      const path = stripLocale(ctx.pathname);

      if (!admits(claims, requiredAudience(path))) {
        return redirectHome(ctx, homeFor(claims, ctx.pathname));
      }

      return undefined;
    } catch {
      return redirectToAuth(ctx);
    }
  },
};
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/gateway/auth-gate-filter.test.ts
npm run typecheck
npm run lint
npm test
```

Expected: all seventeen cases pass. Nothing else consumes `authGateFilter`'s internals — the pipeline
imports the exported filter only — so `typecheck` should be quiet apart from the two new imports.
`tests/unit/gateway/` is the only suite that imports this file (grep `auth-gate-filter` under
`tests/` to confirm before committing).

`npm test` is **not** optional here: three integration suites drive the real `middleware` and stub
`verifyAccessTokenEdge`, and their claim literals predate the audience model. The gate now reads
`aud`, so a stub without it is bounced home (a `307` where the suite expects `200`). Update
`tests/integration/auth-middleware.test.ts`, `tests/integration/middleware-parity.test.ts` and
`tests/integration/auth-bounce.test.ts`: give each default mock `aud: "member"`, and in
`auth-middleware.test.ts` the two "non-admin token away from `/admin*`" cases now assert a bounce to
`/home` — a member is sent to its own home, never to `/auth` — while the "admits an admin token"
case becomes `aud: "staff"`, `staffTier: "admin"`, `roles: []`.

### Step 5: Commit

```powershell
git add src/modules/gateway/filters/auth-gate-filter.ts tests/unit/gateway/auth-gate-filter.test.ts tests/integration/auth-middleware.test.ts tests/integration/middleware-parity.test.ts tests/integration/auth-bounce.test.ts
git commit -m "feat(gateway): gate the edge on the session audience, not on a role" -m "Replaces the admin-role test with a route-area to required-audience map: the staff areas require aud=staff, /owner additionally requires staffTier=owner, and the member surface including /scholar-os and /scholar-verify requires aud=member. A wrong-area session is sent to the area its own audience owns instead of to /auth, so no wrong-area visit can loop through a sign-in screen (spec §4.2, §5)."
```

---

## Task 12: The two shells — a staff audience for the console, a member audience for Scholar OS

**Owner: integration-engineer**

Task 11 taught the **edge** the audience. The two composition roots still ask the old question:
`app/(staff)/admin-console/layout.tsx` at L38 tests `viewer.user.roles.includes("admin")`, and
`app/(staff)/scholar-os/layout.tsx` at L80 tests `canAuthor(viewer.user.roles)` — which admits
`admin` (content-authorization.ts L3) and so lets a staff session into a creator surface the spec
now forbids (§5: "`/scholar-verify` and `/scholar-os` gain one added gate: they require
`aud:"member"`. A staff session is bounced, because the owner and admins are not creators.").

Two things have to be true before those two tests can be rewritten:

- **The viewer must carry the audience.** `getSessionFromAccessToken` (auth-service L991) returns
  only `{ user, sessionId }`, and `app/settings-session.ts` projects that into
  `actor: { id, roles }`. The claim the edge just learned — `aud`, and for staff `staffTier` and
  `scopes` — is dropped on the floor. `verifyAccessToken` already returns the full `AccessClaims`
  (Task 4's `toAccessClaims`), so this is one additive field on a return value, not a second read.
  Every one of the ~40 existing callers consumes `.user` or `.sessionId` and is unaffected.
- **The nav must become a function of the scopes.** `AdminConsoleShell` renders `ADMIN_CONSOLE_NAV`
  straight (L114 in the sidebar, L178 in the mobile drawer), so today it shows all seventeen areas
  to every admin. §6.5's route layer is explicit: *"the console layout renders only the nav a scope
  permits"*. The nav therefore gains a `nav` prop, and the path → scope map lives in a new pure
  module so it can be tested without rendering the shell.

**Why the route layer reads the token's claims and not the user row.** Task 2 puts `accountKind` and
`staffTier` on `UserProfile`, so a layout *could* gate on `viewer.user.accountKind`. It must not:
the edge and every service predicate (Task 3's `hasScope`) take **claims**, and a route check that
read a different source could disagree with both. One source of truth — the verified access claims —
and the revocation story stays exactly the one §6.3 tells: a scope mutation revokes that admin's
sessions, and the next sign-in mints the new set.

**The owner-only entries.** Two of the seventeen nav hrefs correspond to **no** member of
`STAFF_SCOPES`:

| href | why no scope |
|---|---|
| `/admin-console/users` | staff management itself — §6.1 "**Deliberately not assignable:** staff management itself… there is no `staff-admin` scope" |
| `/admin-console/permissions` | RBAC, i.e. the same thing |

They are mapped to an explicit `OWNER_ONLY_NAV` marker rather than left unmapped, so the map stays
**total** over the nav and the omission is a deliberate, tested statement instead of an accident.
Every other href maps to a real `StaffScope`.

**Hand-off from Task 11, binding here.** The console layout must not bounce a session it cannot
place back to a member route — the edge would send it straight back. Its fallback is the console's
own landing for staff, never `/home`. The only path that reaches the new guard in the console is a
**member** session (the edge already redirects members away from `/admin-console*`), so the guard's
`redirect("/home")` is the unreachable belt-and-braces that agrees with the edge rather than
fighting it. The Scholar OS bounce is the opposite direction and is likewise unreachable — a staff
session never reaches it — but it names the staff home so that if the edge were ever bypassed the
two would still agree.

### Files

- Modify: `src/modules/identity/application/auth-service.ts` — `getSessionFromAccessToken` returns the claims
- Modify: `app/settings-session.ts` — the viewer exposes them
- Create: `src/modules/experience/ui/admin-console/console-nav-scopes.ts` — the path → scope map and the nav filter
- Modify: `src/modules/experience/ui/admin-console/admin-console-shell.tsx` — a `nav` prop
- Modify: `app/(staff)/admin-console/layout.tsx` — the staff audience, and the scoped nav
- Modify: `app/(staff)/scholar-os/layout.tsx` — the member audience
- Test: `tests/unit/console-nav-scopes.test.ts`

### Step 1: the failing test

**File:** `tests/unit/console-nav-scopes.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { ADMIN_CONSOLE_NAV } from "@/src/modules/experience/ui/admin-console/admin-console-shell";
import {
  CONSOLE_NAV_SCOPES,
  OWNER_ONLY_NAV,
  visibleConsoleNav,
} from "@/src/modules/experience/ui/admin-console/console-nav-scopes";
import { STAFF_SCOPES, isStaffScope } from "@/src/modules/identity/domain/staff-scopes";

type Principal = { aud: "member" | "staff"; staffTier?: "owner" | "admin"; scopes?: string[] };

const owner: Principal = { aud: "staff", staffTier: "owner", scopes: [] };
const admin = (scopes: string[]): Principal => ({ aud: "staff", staffTier: "admin", scopes });
const member: Principal = { aud: "member" };

/** The hrefs one principal would see, in nav order. */
function visibleHrefs(claims: Principal): string[] {
  return visibleConsoleNav(claims, ADMIN_CONSOLE_NAV).map((item) => item.href);
}

const ALL_HREFS = ADMIN_CONSOLE_NAV.map((item) => item.href);

describe("the console nav → scope map (spec §6.1, §6.5)", () => {
  it("maps every console nav entry, and nothing that is not one", () => {
    expect(Object.keys(CONSOLE_NAV_SCOPES).sort()).toEqual([...ALL_HREFS].sort());
  });

  it("maps every entry to a real scope or the owner-only marker", () => {
    for (const access of Object.values(CONSOLE_NAV_SCOPES)) {
      expect(access === OWNER_ONLY_NAV || isStaffScope(access)).toBe(true);
    }
  });

  it("keeps staff management owner-only — no scope governs it (spec §6.1)", () => {
    expect(CONSOLE_NAV_SCOPES["/admin-console/users"]).toBe(OWNER_ONLY_NAV);
    expect(CONSOLE_NAV_SCOPES["/admin-console/permissions"]).toBe(OWNER_ONLY_NAV);
  });

  it("uses every scope in the catalogue except the two with their own surface", () => {
    // `moderation` rides on the content area and `audit-viewer` has no console nav entry, so both
    // are legitimately absent from this map; the rest must appear at least once.
    const mapped = Object.values(CONSOLE_NAV_SCOPES).filter(isStaffScope);
    for (const scope of STAFF_SCOPES) {
      if (scope === "moderation" || scope === "audit-viewer") {
        continue;
      }
      expect(mapped).toContain(scope);
    }
  });

  it("gives the owner every entry, the owner-only ones included", () => {
    expect(visibleHrefs(owner)).toEqual(ALL_HREFS);
  });

  it("shows an admin only the areas its scopes cover", () => {
    expect(visibleHrefs(admin(["content-review"]))).toEqual([
      "/admin-console/content",
      "/admin-console/episodes",
      "/admin-console/ai",
    ]);
  });

  it("never shows an admin an owner-only entry, even holding every scope", () => {
    const seen = visibleHrefs(admin([...STAFF_SCOPES]));
    expect(seen).not.toContain("/admin-console/users");
    expect(seen).not.toContain("/admin-console/permissions");
  });

  it("shows an admin holding every scope each area exactly once", () => {
    const seen = visibleHrefs(admin([...STAFF_SCOPES]));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBe(ALL_HREFS.length - 2);
  });

  it("gives an admin with no scopes an empty console — a valid staged state (spec §6.2)", () => {
    expect(visibleHrefs(admin([]))).toEqual([]);
  });

  it("gives a member no console nav at all", () => {
    expect(visibleHrefs(member)).toEqual([]);
  });

  it("gives an unverified-looking member no console nav either", () => {
    expect(visibleHrefs({ aud: "member", scopes: [...STAFF_SCOPES] })).toEqual([]);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/console-nav-scopes.test.ts
```

Expected: the suite cannot even collect — `@/src/modules/experience/ui/admin-console/console-nav-scopes`
does not exist yet, so every case fails at import. That is the failing test: the map, the marker and
the filter are all absent.

### Step 3: the map, the filter, the audience on the viewer, and the two guards

**File (1 of 6):** `src/modules/identity/application/auth-service.ts`

`getSessionFromAccessToken` already verifies the token into `AccessClaims`; it simply does not hand
them back. Return them. Replace L1012–L1015:

```ts
  return {
    user: sanitizeUser(user),
    sessionId: payload.sessionId,
  };
```

with

```ts
  return {
    user: sanitizeUser(user),
    sessionId: payload.sessionId,
    /**
     * The verified claims, so a composition root can read the audience and the granted scopes
     * without a second verification (spec §3.7, §6.5). Additive: every existing caller consumes
     * `user` or `sessionId` only.
     */
    claims: payload,
  };
```

`payload` is already `AccessClaims` — `verifyAccessToken` returns it (Task 4). Nothing else in the
function changes.

**File (2 of 6):** `app/settings-session.ts` — the whole file

```ts
import { cookies } from "next/headers";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { AccessClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { SettingsActor } from "@/src/modules/settings/domain/settings-types";

export type SettingsViewer = {
  user: UserProfile;
  sessionId: string;
  /** The verified access claims: the audience, and for staff the tier and the granted scopes. */
  claims: AccessClaims;
  actor: SettingsActor;
};

/**
 * Composition-root helper: resolves the current member for the settings pages from the access-token
 * cookie. The edge middleware only checks authentication, so the member scope is applied
 * server-side by the page that needs it (`ADR-001`). Returns `undefined` for an anonymous visitor.
 */
export async function getSettingsViewer(): Promise<SettingsViewer | undefined> {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return undefined;
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return {
      ...session,
      actor: { id: session.user.id, roles: session.user.roles },
    };
  } catch {
    return undefined;
  }
}
```

**File (3 of 6):** `src/modules/experience/ui/admin-console/console-nav-scopes.ts` — the new module

```ts
import type { AccountKind, StaffTier } from "@/src/modules/identity/domain/auth-types";
import { isOwner, isStaff, hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/**
 * The marker for a nav area no scope may open. Staff management is owner-only by design — spec §6.1,
 * "Deliberately not assignable: staff management itself" — so those entries are named here rather
 * than left unmapped, which keeps the map total and the omission deliberate.
 */
export const OWNER_ONLY_NAV = "owner-only" as const;

export type ConsoleNavAccess = StaffScope | typeof OWNER_ONLY_NAV;

/** The audience shape the two predicates and the filter accept — the claims a session carries. */
export type NavPrincipal = {
  aud: AccountKind;
  staffTier?: StaffTier;
  scopes?: readonly string[];
};

/**
 * The console path → scope map (spec §6.1's "Console areas" column). Mirrors `ADMIN_CONSOLE_NAV` in
 * `admin-console-shell.tsx`; `tests/unit/console-nav-scopes.test.ts` asserts the two stay in step.
 */
export const CONSOLE_NAV_SCOPES: Record<string, ConsoleNavAccess> = {
  "/admin-console": "analytics-viewer",
  "/admin-console/users": OWNER_ONLY_NAV,
  "/admin-console/scholars": "scholar-review",
  "/admin-console/content": "content-review",
  "/admin-console/community": "community-manager",
  "/admin-console/episodes": "content-review",
  "/admin-console/video": "media-manager",
  "/admin-console/curriculum": "curriculum-editor",
  "/admin-console/upload": "media-manager",
  "/admin-console/payments": "finance",
  "/admin-console/membership-payments": "membership-admin",
  "/admin-console/analytics": "analytics-viewer",
  "/admin-console/communications": "communications",
  "/admin-console/ai": "content-review",
  "/admin-console/tasks": "task-manager",
  "/admin-console/permissions": OWNER_ONLY_NAV,
  "/admin-console/settings": "settings-admin",
};

/** The access an area needs, or `undefined` if the nav gained an entry this map has not been told about. */
export function navAccessFor(href: string): ConsoleNavAccess | undefined {
  return CONSOLE_NAV_SCOPES[href];
}

/**
 * The nav a session may see (spec §6.5, route layer). The scope decision is the token's — the same
 * claim the service predicates read — so a revoked scope disappears at the next sign-in, which is
 * what §6.3 promises. A member sees nothing, an owner sees everything, and an admin sees exactly the
 * areas its grants cover. An entry the map does not know is hidden rather than shown.
 */
export function visibleConsoleNav<T extends { href: string }>(
  claims: NavPrincipal,
  nav: readonly T[],
): T[] {
  if (!isStaff(claims)) {
    return [];
  }

  if (isOwner(claims)) {
    return [...nav];
  }

  return nav.filter((item) => {
    const access = navAccessFor(item.href);

    return access !== undefined && access !== OWNER_ONLY_NAV && hasScope(claims, access);
  });
}
```

**File (4 of 6):** `src/modules/experience/ui/admin-console/admin-console-shell.tsx`

Three regions change; the rest of the file (roughly 200 lines) is untouched.

**(a)** Directly after the `ADMIN_CONSOLE_NAV` array (after L33's `] as const;`), export its element
type:

```ts
/** One console nav entry. The shell renders whichever ones the session's scopes permit (spec §6.5). */
export type ConsoleNavItem = (typeof ADMIN_CONSOLE_NAV)[number];
```

**(b)** The component signature (L41–L50) gains an optional `nav` that defaults to the full list, so
the shell keeps working unchanged wherever nothing filters it:

```tsx
export function AdminConsoleShell({
  viewerName,
  viewerInitials,
  theme: initialTheme,
  nav = ADMIN_CONSOLE_NAV,
  children,
}: {
  viewerName: string;
  viewerInitials: string;
  theme: "dark" | "light";
  nav?: readonly ConsoleNavItem[];
  children: ReactNode;
}) {
```

**(c)** Both render sites iterate `nav` instead of the constant. At L114 and at L178, replace

```tsx
{ADMIN_CONSOLE_NAV.map((item) => {
```

with

```tsx
{nav.map((item) => {
```

(one occurrence in the sidebar, one in the mobile drawer). The doc comment above the component (L37–40)
should drop "strictly gated … by `admin-console/layout.tsx`" in favour of "gated on the staff audience
by `app/(staff)/admin-console/layout.tsx`, which also filters `nav` to the session's scopes."

**File (5 of 6):** `app/(staff)/admin-console/layout.tsx` — the whole file

```tsx
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import {
  ADMIN_CONSOLE_NAV,
  AdminConsoleShell,
} from "@/src/modules/experience/ui/admin-console";
import { visibleConsoleNav } from "@/src/modules/experience/ui/admin-console/console-nav-scopes";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getSettingsViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Console | Okkhor",
};

function initialsOf(displayName: string): string {
  return (
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/**
 * The staff composition root for the Admin Console (`ADR-010`). It admits the **staff audience** —
 * not a role — and renders only the nav the session's scopes permit (spec §6.5). The redirect to
 * `/home` is unreachable in practice, because the edge already sends a member away from
 * `/admin-console*`; it agrees with the edge rather than fighting it (never `/auth`, which would
 * loop).
 */
export default async function AdminConsoleLayout({ children }: { children: ReactNode }) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!isStaff(viewer.claims)) {
    redirect("/home");
  }

  const preferences = await getPreferences(viewer.actor);
  const theme = preferences.theme === "light" ? "light" : "dark";
  const nav = visibleConsoleNav(viewer.claims, ADMIN_CONSOLE_NAV);

  return (
    <AdminConsoleShell
      theme={theme}
      viewerInitials={initialsOf(viewer.user.displayName)}
      viewerName={viewer.user.displayName}
      nav={nav}
    >
      {children}
    </AdminConsoleShell>
  );
}
```

**File (6 of 6):** `app/(staff)/scholar-os/layout.tsx`

Two edits; the shell wiring from L84 down is untouched.

**(a)** `resolveTierKey` (L36–47) drops the admin branch. Staff never reach this shell, so the badge
is scholar versus learner:

```tsx
/** The badge under the member's name. Staff never reach this shell, so it is scholar vs learner. */
function resolveTierKey(roles: readonly UserRole[]): MessageKey {
  return roles.includes("scholar")
    ? "shell.scholarOs.tier.scholar"
    : "shell.scholarOs.tier.learner";
}
```

**(b)** Immediately after the signed-out guard (L68–70), before any preferences or counters are read,
add the member-audience check and replace the `canAuthor` gate's reliance on a role list:

```tsx
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fscholar-os");
  }

  // Members only: the owner and admins are not creators (spec §5). The edge already sends a staff
  // session to its own area; this names the same destination so the two cannot disagree.
  if (viewer.claims.aud === "staff") {
    redirect(viewer.claims.staffTier === "owner" ? "/owner" : "/admin-console");
  }
```

`canAuthor(viewer.user.roles)` at L80 stays exactly as written — it still takes `roles` until
Task 13 changes its signature to take claims. Add to the imports at L1–L21:

```tsx
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/console-nav-scopes.test.ts
npm run typecheck
npm run lint
npm test
```

Expected: the eleven cases pass; `typecheck` is quiet apart from the new imports; `lint` reports
nothing. The decisive check is the full run: `getSessionFromAccessToken` gaining a field is additive,
so `tests/unit/security-hardening.test.ts` (which asserts on its resolved shape) and the ~40
`*-actor.ts` callers keep compiling and passing. Any failure there means the change was not actually
additive — fix that before committing.

### Step 5: Commit

```powershell
git add "app/(staff)/admin-console/layout.tsx" "app/(staff)/scholar-os/layout.tsx" app/settings-session.ts src/modules/identity/application/auth-service.ts src/modules/experience/ui/admin-console/admin-console-shell.tsx src/modules/experience/ui/admin-console/console-nav-scopes.ts tests/unit/console-nav-scopes.test.ts
git commit -m "feat(staff): gate the two shells on the audience and render the console nav by scope" -m "getSessionFromAccessToken returns the verified claims so the viewer can carry the audience; the admin console admits aud=staff and renders only the nav its scopes permit, with staff management owner-only; Scholar OS admits aud=member and bounces a staff session to its own area. One claim source across the edge, the route and the service (spec §5, §6.1, §6.5)."
```

---

## Task 13: The content module — scoped review, the creator trash window, and the purge job

**Owner: backend-engineer**

This is the first of the three per-module conversion tasks, and it must land before Tasks 14 and 15
because all three walk the same seven `app/(staff)/scholar-os/**` pages in numeric order (see the
disclosed overlap in `## Execution notes`).

§5.4 is the authority for the behaviour:

> | **Delete** (creator trash) | author (own) | yes, ~30-day window, then purge | removedBy = author.id, removalKind="author_trash" |
>
> - A scholar may delete **their own** upload, published or not. … Another scholar's item resolves
>   to **404, not 403**, so existence is not probeable.

Three facts about the code as it stands force a decision before the first line is written, and two
more shape the blast radius.

**1. `removalKind` does not exist.** `ResearchItem` carries `removedAt` / `removedBy` /
`removalReason` ([content-types.ts](file:///c:/Users/USER/New%20folder/src/modules/content/domain/content-types.ts#L72-L77))
and the `content_items` row has the three columns, but no kind. Rather than add a column and a
migration, **this task derives it**: under D5 staff cannot author, so `removedBy === item.authorId`
holds exactly when a creator trashed their own item. `resolveRemovalKind(item)` in `content-state.ts`
is that derivation, and it is the single source both the purge query and the restore guard read. The
three doc comments at L72–77 all say "administrator" and must be reworded to name both authorities.

**2. The purge job has no repository surface to call.** `ContentRepository` ends at
`updateItemIfUnchanged` ([content-types.ts](file:///c:/Users/USER/New%20folder/src/modules/content/domain/content-types.ts#L241-L245)).
This task adds two methods to the port and to **both** drivers. No grant is needed:
`content_items` already holds the `okkhor_app` `DELETE` grant (baseline L1457).

**3. `episodes_research_item_id_fkey` is `NO ACTION`.** The baseline FK (L903–904) carries no
`ON DELETE` clause, so it is the only referential guard on `content_items(id)` and a purge of a
referenced row would abort the statement. Both drivers therefore refuse to purge a referenced item:
Postgres with a `NOT EXISTS` guard, the memory driver by asking `getEpisodeStore()` — which
`content-store.ts` already imports at L9 for `publishedDisciplinesByItemId`, so the guard adds no
new dependency edge.

**4. The audit vocabulary is closed in two places at once** — `ContentAuditAction`
([audit-types.ts](file:///c:/Users/USER/New%20folder/src/modules/audit/domain/audit-types.ts#L16-L31))
and the SQL `content_audit_events_action_check` constraint, plus the append-only trigger from
`20261212120000_content_audit_append_only.sql`. A creator trash is therefore journalled on the
**existing** vocabulary — `content_item.removed` to trash, `content_item.unpublished` to restore —
so this task adds no migration and never touches the append-only trigger.

**5. `ContentAuthor` gains `claims` and keeps `roles`.** Every predicate in this module moves to
`hasScope(claims, …)`, and `hasScope` plus the scope catalogue are Tasks 3 and 7 — this task
**imports** them, it does not re-declare them. `roles` stays on `ContentAuthor` as the media-handoff
bridge: `resolvePaperPdfOnWrite` passes the same actor into `resolveLinkableAsset(actor: MediaActor)`
([media-service.ts](file:///c:/Users/USER/New%20folder/src/modules/media/application/media-service.ts#L404-L412)),
and `MediaActor` is only converted in Task 14. Keeping the field is what makes Task 13 and Task 14
file-disjoint instead of intertwined.

**6. Two pages lose a dead branch.** `app/(staff)/scholar-os/repository/page.tsx` L30 derives
`isAdmin` to load the media register, and `revenue/page.tsx` L28 derives it to load payment entries.
Both sit *below* `canAuthor(viewer.….)`, and Task 13 makes `canAuthor` member-only — so once it
lands, `isAdmin` is always `false` and both administrator branches are unreachable. They are removed
here rather than left as dead code. That is also what keeps the two `listBatches(…)` /
`listRevenueEntries(…)` actor literals out of this task's way: the literals disappear, so they never
have to gain a `claims` field before their own module does.

### Files

- Create `app/api/content/items/[id]/trash/route.ts` — the creator trashes their own item
- Create `app/api/content/items/[id]/restore/route.ts` — the creator undoes it inside the window
- Create `app/scheduler/content-trash-purge-runner.ts` — the ~30-day purge job
- Modify `src/modules/content/domain/content-state.ts` — `RemovalKind`, `resolveRemovalKind`
- Modify `src/modules/content/domain/content-authorization.ts` — `canAuthor`/`canReviewContent` take claims, and the new `canModerateContent` (the takedown power)
- Modify `src/modules/content/domain/content-access.ts` — `resolveContentScope` reads the scope
- Modify `src/modules/content/domain/content-types.ts` — `ContentAuthor.claims`, the two port methods, the reworded removal doc comments
- Modify `src/modules/content/application/content-service.ts` — `trashContentItem`, `restoreContentItem`, the predicate call sites, the reworded "administrator" doc comments
- Modify `src/modules/content/infrastructure/content-store.ts` — the two memory methods, with the `episodes` guard
- Modify `src/modules/content/infrastructure/postgres-content-repository.ts` — the two SQL methods, with the `NOT EXISTS` guard
- Modify `app/api/content/content-actor.ts` — carry the claims
- Modify `app/api/content/items/summarize-on-submit.ts` — both role checks, L37–41 and L112
- Modify `app/(staff)/studio/studio-session.ts` — `StudioViewer.claims` and the reworded doc comment
- Modify `app/(staff)/studio/layout.tsx`, `app/(staff)/studio/new/page.tsx`, `app/(staff)/studio/[id]/page.tsx`, `app/(staff)/studio/page.tsx`
- Modify `app/(staff)/scholar-os/layout.tsx`, `.../analytics/page.tsx`, `.../creator-studio/page.tsx`, `.../permissions/page.tsx`, `.../repository/page.tsx`, `.../revenue/page.tsx`, `.../wallet/page.tsx`
- Modify the content-actor call only in `app/(staff)/admin-console/page.tsx`, `.../analytics/page.tsx`, `.../ai/page.tsx`, `.../content/page.tsx`, `.../content/[id]/page.tsx`
- Modify `app/(site)/[locale]/account/profile/page.tsx` — the one content actor literal outside `(staff)`
- Modify `app/scheduler/scheduled-jobs.ts` — register the fifth job
- Modify `tests/unit/content-authoring.test.ts`, `tests/unit/content-access.test.ts`, `tests/unit/content-corrections.test.ts`, `tests/unit/content-takedown.test.ts`, `tests/integration/content-authoring-routes.test.ts`
- Test `tests/unit/content-scope-and-trash.test.ts`

### Step 1: the failing test

**File:** `tests/unit/content-scope-and-trash.test.ts`

```ts
import { beforeEach, describe, expect, it } from "vitest";

import {
  CONTENT_TRASH_PURGE_TICK_MS,
  runContentTrashPurge,
} from "@/app/scheduler/content-trash-purge-runner";
import { scheduledJobs } from "@/app/scheduler/scheduled-jobs";
import {
  getContentAuditStore,
  resetContentAuditStoreForTesting,
} from "@/src/modules/audit/infrastructure/audit-store";
import { resolveContentScope } from "@/src/modules/content/domain/content-access";
import {
  canAuthor,
  canModerateContent,
  canReviewContent,
} from "@/src/modules/content/domain/content-authorization";
import { resolveRemovalKind } from "@/src/modules/content/domain/content-state";
import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import {
  createContentItem,
  removeContentItem,
  restoreContentItem,
  trashContentItem,
} from "@/src/modules/content/application/content-service";
import {
  getContentStore,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import {
  getEpisodeStore,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/** A member principal: `roles` is the member vocabulary, the audience is `member`. */
function member(sub: string, roles: MemberRole[]): ContentAuthor {
  return {
    id: sub,
    roles,
    claims: {
      sub,
      sessionId: `s-${sub}`,
      emailVerified: true,
      aud: "member",
      roles,
      type: "access",
    } satisfies AccessClaims,
  };
}

/** A staff principal: no member roles, the tier and the scopes carry the authority (D5). */
function staff(sub: string, staffTier: StaffTier, scopes: StaffScope[]): ContentAuthor {
  return {
    id: sub,
    roles: [],
    claims: {
      sub,
      sessionId: `s-${sub}`,
      emailVerified: true,
      aud: "staff",
      staffTier,
      scopes,
      type: "access",
    } satisfies AccessClaims,
  };
}

const scholar = (sub = "u-scholar") => member(sub, ["scholar"]);
const learner = member("u-learner", ["learner"]);
const reviewer = staff("u-admin", "admin", ["content-review"]);
const moderator = staff("u-moderator", "admin", ["moderation"]);
const owner = staff("u-owner", "owner", []);

const NOW = new Date("2026-12-12T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

/** Writes an item straight into the store with an aged `removedAt`. */
function ageTakedown(id: string, removedAt: string, removedBy?: string) {
  const store = getContentStore();
  const current = store.items.get(id);

  if (!current) {
    throw new Error(`No item ${id} to age`);
  }

  store.items.set(id, {
    ...current,
    status: "removed",
    removedAt,
    removedBy: removedBy ?? current.authorId,
    removalReason: removedBy ? "Policy" : undefined,
    updatedAt: removedAt,
  });
}

describe("the content predicates take claims (spec §5.4, D5)", () => {
  it("lets a scholar author and nobody else", () => {
    expect(canAuthor(scholar().claims)).toBe(true);
    expect(canAuthor(learner.claims)).toBe(false);
    // Staff cannot author at all under D5 — that is what keeps `removedBy` a reliable kind.
    expect(canAuthor(reviewer.claims)).toBe(false);
    expect(canAuthor(owner.claims)).toBe(false);
  });

  it("reviews on the content-review scope, with the owner implicit", () => {
    expect(canReviewContent(reviewer.claims)).toBe(true);
    expect(canReviewContent(owner.claims)).toBe(true);
    expect(canReviewContent(scholar().claims)).toBe(false);
    expect(canReviewContent(learner.claims)).toBe(false);
  });

  it("takes content down on the moderation scope, which content-review does not imply", () => {
    expect(canModerateContent(moderator.claims)).toBe(true);
    expect(canModerateContent(owner.claims)).toBe(true);
    // Reviewing is not removing: `content-review` must not carry the takedown power (spec §5.4 row 3, §6.1).
    expect(canModerateContent(reviewer.claims)).toBe(false);
    expect(canModerateContent(scholar().claims)).toBe(false);
  });

  it("scopes a reviewer to every item and a scholar to their own", () => {
    expect(resolveContentScope(reviewer)).toEqual({ kind: "all" });
    expect(resolveContentScope(owner)).toEqual({ kind: "all" });
    expect(resolveContentScope(scholar("u-x"))).toEqual({ kind: "author", authorId: "u-x" });
  });
});

describe("the staff takedown needs the moderation scope (spec §5.4 row 3, §6.1)", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("refuses a content-review-only admin and allows a moderator", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });

    await expect(removeContentItem(reviewer, item.id, { reason: "Policy" })).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
    });
    await expect(removeContentItem(moderator, item.id, { reason: "Policy" })).resolves.toMatchObject({
      status: "removed",
      removalReason: "Policy",
    });
  });
});

describe("the creator trash window (spec §5.4)", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("trashes the author's own item and derives the kind from the actor", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });

    const trashed = await trashContentItem(author, item.id);

    expect(trashed.status).toBe("removed");
    expect(trashed.removedBy).toBe(author.id);
    expect(resolveRemovalKind(trashed)).toBe("author_trash");
  });

  it("resolves another scholar's item to 404, not 403, so existence is not probeable", async () => {
    const owned = await createContentItem(scholar("u-a"), { title: "T", abstract: "A", summaryBn: "S" });

    await expect(trashContentItem(scholar("u-b"), owned.id)).rejects.toMatchObject({
      code: "CONTENT_ITEM_NOT_FOUND",
      status: 404,
    });
  });

  it("refuses a staff principal the trash path outright", async () => {
    const item = await createContentItem(scholar("u-a"), { title: "T", abstract: "A", summaryBn: "S" });

    await expect(trashContentItem(reviewer, item.id)).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("restores a trashed item to draft and clears the takedown stamps", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);

    const restored = await restoreContentItem(author, item.id);

    expect(restored.status).toBe("draft");
    expect(restored.removedAt).toBeUndefined();
    expect(restored.removedBy).toBeUndefined();
    expect(resolveRemovalKind(restored)).toBeUndefined();
  });

  it("refuses to restore an item a staff member took down", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    ageTakedown(item.id, "2026-12-01T00:00:00.000Z", "u-admin");

    await expect(restoreContentItem(author, item.id)).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
    expect(resolveRemovalKind(getContentStore().items.get(item.id)!)).toBe("staff_takedown");
  });

  it("journals the trash and the restore on the existing audit vocabulary", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    await restoreContentItem(author, item.id);

    expect(getContentAuditStore().events.map((event) => event.action)).toEqual([
      "content_item.removed",
      "content_item.unpublished",
    ]);
  });
});

describe("the content-trash purge job (spec §5.4)", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("purges an author-trashed item once the ~30-day window has elapsed", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    ageTakedown(item.id, new Date(NOW.getTime() - 31 * DAY_MS).toISOString());

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(1);
    expect(getContentStore().items.has(item.id)).toBe(false);
  });

  it("leaves an item still inside the window alone", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("never purges a staff takedown, however old", async () => {
    const item = await createContentItem(scholar(), { title: "T", abstract: "A", summaryBn: "S" });
    ageTakedown(item.id, new Date(NOW.getTime() - 400 * DAY_MS).toISOString(), "u-admin");

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("refuses to purge an item an episode still references", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    ageTakedown(item.id, new Date(NOW.getTime() - 31 * DAY_MS).toISOString());
    getEpisodeStore().episodes.set("ep-1", {
      id: "ep-1",
      researchItemId: item.id,
      title: "Episode",
      narrationLanguage: "bn",
      accessLevel: "free",
      status: "published",
      tags: [],
      captionTracks: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("registers on the composition-root schedule", () => {
    const job = scheduledJobs.find((candidate) => candidate.name === "content-trash-purge");

    expect(job?.intervalMs).toBe(CONTENT_TRASH_PURGE_TICK_MS);
  });
});
```

The last case is the registration idiom `weekly-roundup-scheduler.test.ts` already uses
(`scheduledJobs.find((candidate) => candidate.name === …)`); the purge cases call `runContentTrashPurge`
directly rather than through `startRecurringJobs`, because the tick loop is already covered there and
the only new thing here is the retention rule.

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/content-scope-and-trash.test.ts
```

Expected: `Can't resolve '@/app/scheduler/content-trash-purge-runner'` and
`The requested module … does not provide an export named 'resolveRemovalKind'`. Nothing about the
purge or the trash exists yet.

### Step 3a: the domain — the derived kind, the two predicates, the scope

**File (1 of 6):** `src/modules/content/domain/content-state.ts`

Append. The kind is derived, never stored, and the derivation is the same expression the purge query
and the restore guard both need:

```ts
/**
 * Which authority removed an item (spec §5.4). `author_trash` is the creator's own ~30-day window;
 * `staff_takedown` is the permanent, unrecoverable removal of §5.1.
 */
export type RemovalKind = "author_trash" | "staff_takedown";

/**
 * Derives the removal kind instead of storing it. Staff cannot author (D5), so `removedBy` names the
 * creator exactly when the creator trashed their own item — which makes the field redundant with data
 * the row already carries, and keeps the purge query and the restore guard reading one expression.
 */
export function resolveRemovalKind(
  item: Pick<ResearchItem, "removedBy" | "authorId">,
): RemovalKind | undefined {
  if (!item.removedBy) {
    return undefined;
  }

  return item.removedBy === item.authorId ? "author_trash" : "staff_takedown";
}
```

Add the import at the top:

```ts
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
```

**File (2 of 6):** `src/modules/content/domain/content-authorization.ts`

Replace the whole file. Both predicates now take the verified claims, and `canAuthor` is
member-only — staff author nothing under D5:

```ts
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * A scholar authors research items. The audience check is the substance of the D5 decision: a staff
 * principal — owner or admin — is *never* an author, which is what makes `removedBy === authorId` a
 * reliable way to tell a creator's trash from a staff takedown (spec §5.4).
 */
export function canAuthor(claims: AccessClaims): boolean {
  return claims.aud === "member" && claims.roles.includes("scholar");
}

/**
 * Reviewing a submitted item — claiming it, publishing it, or sending it back — is the staff power
 * `content-review` (spec §6.1). The owner holds every scope implicitly (`hasScope`).
 */
export function canReviewContent(claims: AccessClaims): boolean {
  return hasScope(claims, "content-review");
}

/**
 * Taking an item down — the terminal removal that labels it "Removed by Okkhor" — is the staff power
 * `moderation`, and it is deliberately **not** the same grant as `content-review` (spec §5.4 row 3,
 * §6.1). An admin who may publish is not thereby an admin who may remove.
 */
export function canModerateContent(claims: AccessClaims): boolean {
  return hasScope(claims, "moderation");
}
```

**File (3 of 6):** `src/modules/content/domain/content-access.ts`

Replace `resolveContentScope` and add the import. The scope is now a staff power rather than a role
membership:

```ts
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * The single authorization choke point for authoring reads. A holder of `content-review` sees every
 * item; every other actor sees only the items they authored, which resolves another author's id to
 * not-found rather than forbidden (spec §5.4, decision D3).
 */
export function resolveContentScope(actor: ContentAuthor): ContentScope {
  return hasScope(actor.claims, "content-review")
    ? { kind: "all" }
    : { kind: "author", authorId: actor.id };
}
```

**File (4 of 6):** `src/modules/content/domain/content-types.ts`

`ContentAuthor` gains the claims. `roles` stays, as the bridge into media's `MediaActor` (Task 14
converts that), and the three removal doc comments stop saying "administrator":

```ts
/**
 * The acting user, passed into authoring use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained only so the actor remains
 * assignable to media's `MediaActor` at the composition root (`resolvePaperPdfOnWrite`).
 */
export type ContentAuthor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};
```

At L72–77 replace the three comments:

```ts
  /** When the item was removed — by its author, or by staff (spec §5.4). */
  removedAt?: string;
  /** Who removed it: the author (`author_trash`) or a staff member (`staff_takedown`). */
  removedBy?: string;
  /** The staff member's stated reason for a takedown; absent on a creator's own trash. */
  removalReason?: string;
```

And add the two port methods after `updateItemIfUnchanged`:

```ts
  /**
   * The author-trashed items whose takedown predates `cutoff` (an ISO instant) — the purge job's
   * worklist (spec §5.4). A staff takedown is never listed, however old: it is the permanent record.
   */
  listExpiredTrash(cutoff: string): Promise<ResearchItem[]>;
  /**
   * Hard-deletes an item, but only when nothing still references it. `episodes.research_item_id` is
   * a `NO ACTION` foreign key, so purging a linked item would abort and could orphan an episode.
   * Returns `false` when the row was left in place — it is gone already, or an episode still points
   * at it.
   */
  purgeItem(id: string): Promise<boolean>;
```

Add `AccessClaims` to the identity import at L2.

### Step 3b: the service — the trash, the restore, the converted call sites

**File (5 of 6):** `src/modules/content/application/content-service.ts`

The three assertion helpers lose their `roles` argument, and `removeContentItem` switches from
`assertCanReview` to the new `assertCanModerate` — the takedown is `moderation`, not `content-review`
(spec §5.4 row 3, §6.1):

```ts
function assertCanAuthor(actor: ContentAuthor) {
  if (!canAuthor(actor.claims)) {
    throw new ContentError("You do not have permission to author research items.", "CONTENT_FORBIDDEN", 403);
  }
}

function assertCanReview(actor: ContentAuthor) {
  if (!canReviewContent(actor.claims)) {
    throw new ContentError("You do not have permission to review research items.", "CONTENT_FORBIDDEN", 403);
  }
}

function assertCanModerate(actor: ContentAuthor) {
  if (!canModerateContent(actor.claims)) {
    throw new ContentError("You do not have permission to take content down.", "CONTENT_FORBIDDEN", 403);
  }
}
```

`removeContentItem`'s first line becomes `assertCanModerate(actor);`, and its forbidden message
changes from "review" to "take down". `unpublishContentItem` keeps `assertCanReview` — a retract is a
review action, not a takedown, and `assertCanReview` is what `reviewContentItem` still calls. Every
other call site in the file already passes `actor`, so the predicate signature change is absorbed for
free. Then append the two new use cases beside `removeContentItem`, and pick up `resolveRemovalKind`
**and `canModerateContent`** in the import block at L16:

```ts
/**
 * The creator's own trash (spec §5.4): a scholar takes their own item out of circulation, published
 * or not, without a stated reason — the ~30-day window is the safety net, not a justification. Only
 * the author reaches this path: `loadScopedItem` resolves every other principal's id to `404`, and a
 * staff principal is refused outright, so neither can trash a scholar's item.
 */
export async function trashContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  assertCanAuthor(actor);

  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (existing.status === "removed") {
    throw conflict("This item is already in the trash.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: "removed",
    removedAt: now,
    removedBy: actor.id,
    removalReason: undefined,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  await auditContentItemAction("content_item.removed", actor, updated);

  return updated;
}

/**
 * Undoes a creator trash inside the window (spec §5.4). The item returns to `draft`, never to
 * `published`, so a restore can never put content back in front of readers without a fresh review
 * decision — `publishedAt` therefore stays cleared. A staff takedown is *not* restorable
 * (`resolveRemovalKind`), which is what makes it the terminal state §5.1 promises.
 *
 * The restore is journalled as `content_item.unpublished`: the audit vocabulary is closed in both
 * `audit-types.ts` and the SQL `CHECK`, and "left the public catalogue" is exactly what happened.
 */
export async function restoreContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  assertCanAuthor(actor);

  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (existing.status !== "removed" || resolveRemovalKind(existing) !== "author_trash") {
    throw conflict("Only an item in your own trash can be restored.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: "draft",
    publishedAt: undefined,
    removedAt: undefined,
    removedBy: undefined,
    removalReason: undefined,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  await auditContentItemAction("content_item.unpublished", actor, updated);

  return updated;
}
```

Finally, reword the three "administrator" doc comments that now name the wrong authority —
`unpublishContentItem` L528–531 keeps its wording (a staff-only transition), but the
`removeContentItem` block at L562–567 must say staff, and the `RemovedItemInput` / `removeItemSchema`
comments are already staff-shaped. The one that changes is L562:

```ts
/**
 * The staff takedown: an immediate, permanent removal of any item regardless of its status, for
 * copyright, abuse, or any other policy violation. Only `moderation` holds this power — not
 * `content-review` — the terminal `removed` state is never republishable, and the stated reason is
 * recorded in the immutable audit ledger. Distinct from `trashContentItem`, which only an author can
 * invoke on their own item and which expires (spec §5.4, §6.1).
 */
```

**File (6 of 6):** `src/modules/content/infrastructure/content-store.ts`

Add the import and the two methods to `createMemoryContentRepository()`:

```ts
import { resolveRemovalKind } from "@/src/modules/content/domain/content-state";
```

```ts
    async listExpiredTrash(cutoff) {
      return Array.from(getContentStore().items.values())
        .filter(
          (item) =>
            item.status === "removed" &&
            resolveRemovalKind(item) === "author_trash" &&
            (item.removedAt ?? "") <= cutoff,
        )
        .sort((left, right) => (left.removedAt ?? "").localeCompare(right.removedAt ?? ""));
    },
    async purgeItem(id) {
      const store = getContentStore();

      if (!store.items.has(id)) {
        return false;
      }

      // `episodes_research_item_id_fkey` is `NO ACTION`; the purge must not orphan an episode.
      const referenced = Array.from(getEpisodeStore().episodes.values()).some(
        (episode) => episode.researchItemId === id,
      );

      if (referenced) {
        return false;
      }

      store.items.delete(id);

      return true;
    },
```

### Step 3c: the Postgres driver, the actor, the two routes, the job

**File:** `src/modules/content/infrastructure/postgres-content-repository.ts`

Append to the object literal, after `updateItemIfUnchanged`. The guard is the SQL form of the same
rule the memory driver applies:

```ts
    async listExpiredTrash(cutoff) {
      const result = await pool.query<PostgresContentItemRow>(
        `
          SELECT * FROM content_items
          WHERE status = 'removed'
            AND removed_by = author_id
            AND removed_at <= $1
          ORDER BY removed_at ASC, id ASC
        `,
        [cutoff],
      );

      return result.rows.map(mapContentItemRow);
    },
    async purgeItem(id) {
      const result = await pool.query(
        `
          DELETE FROM content_items
          WHERE id = $1
            AND NOT EXISTS (SELECT 1 FROM episodes WHERE research_item_id = content_items.id)
        `,
        [id],
      );

      return (result.rowCount ?? 0) > 0;
    },
```

**File:** `app/api/content/content-actor.ts`

```ts
  const session = await getSessionFromAccessToken(accessToken);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
```

**File:** `app/api/content/items/[id]/trash/route.ts` (create)

```ts
import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import { trashContentItem } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveContentActor } from "../../../content-actor";

export const runtime = "nodejs";

/**
 * The creator's trash: a scholar moves their own item out of circulation, published or not. Another
 * scholar's item is a 404, so the route is not an existence oracle (spec §5.4).
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveContentActor(request);
    const { id } = await context.params;
    const item = await trashContentItem(actor, id);

    return contentJson({ item });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return contentErrorResponse(error, request);
  }
}
```

**File:** `app/api/content/items/[id]/restore/route.ts` (create)

Identical shape, importing `restoreContentItem` and calling it, with the doc comment:

```ts
/**
 * Undoes a creator trash inside the ~30-day window. A staff takedown is not restorable, so the
 * terminal `removed` state stays terminal (spec §5.1, §5.4).
 */
```

**File:** `app/scheduler/content-trash-purge-runner.ts` (create)

```ts
import { resolveRemovalKind } from "@/src/modules/content/domain/content-state";
import type { ContentRepository, ResearchItem } from "@/src/modules/content/domain/content-types";
import { getContentRepository } from "@/src/modules/content/infrastructure/content-repository";

import type { RecurringJob } from "./recurring-job-runner";

/**
 * The creator-trash purge (spec §5.4): the second half of "yes, ~30-day window, then purge". It owns
 * cadence only, like the transcode drain and the QoE rollup — the retention rule is
 * `resolveRemovalKind` plus a cutoff, and the deletion belongs to the repository, which is the layer
 * that can see the `episodes` foreign key.
 */

/** Six hours: a purge is housekeeping, not a user-visible transition, so it can be lazy. */
export const CONTENT_TRASH_PURGE_TICK_MS = 6 * 60 * 60 * 1000;

/** The window a creator has to change their mind (spec §5.4). */
export const CONTENT_TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type ContentTrashPurgeDeps = {
  /** The content repository; defaults to the env-selected one. */
  repository?: ContentRepository;
  /** The clock, injectable so a test can age a takedown without waiting 30 days. */
  now?: () => Date;
};

/** The `removed_at` below which a takedown is out of window, as an ISO instant. */
function purgeCutoff(now: Date): string {
  return new Date(now.getTime() - CONTENT_TRASH_RETENTION_DAYS * DAY_MS).toISOString();
}

/**
 * Purges every author-trashed item whose window has elapsed, returning how many were deleted. A
 * staff takedown is never purged, and an item a published episode still references is skipped by the
 * repository — so the count can be lower than the worklist, which is the intended behaviour, not an
 * error.
 */
export async function runContentTrashPurge(deps: ContentTrashPurgeDeps = {}): Promise<number> {
  const repository = deps.repository ?? getContentRepository();
  const now = deps.now ? deps.now() : new Date();
  const expired: ResearchItem[] = await repository.listExpiredTrash(purgeCutoff(now));
  let purged = 0;

  for (const item of expired) {
    // Re-derived here as well as in the query: the rule is the domain function's, not a SQL detail.
    if (resolveRemovalKind(item) !== "author_trash") {
      continue;
    }

    if (await repository.purgeItem(item.id)) {
      purged += 1;
    }
  }

  return purged;
}

/** The scheduled wiring: the creator-trash purge, at its own cadence. */
export function createContentTrashPurgeRecurringJob(): RecurringJob {
  return {
    name: "content-trash-purge",
    intervalMs: CONTENT_TRASH_PURGE_TICK_MS,
    run: () => runContentTrashPurge(),
  };
}
```

**File:** `app/scheduler/scheduled-jobs.ts`

Add the import beside the other three runner imports and the entry at the end of `scheduledJobs`:

```ts
import { createContentTrashPurgeRecurringJob } from "./content-trash-purge-runner";
```

```ts
  // The creator-trash purge (`§5.4`): delete the author's own removals once the window has elapsed.
  createContentTrashPurgeRecurringJob(),
```

### Step 3d: the eleven `canAuthor` call sites and the two dead branches

Every `canAuthor(…)` in `app/**` takes `viewer.claims` now. After Task 12 both viewers carry it —
`getSettingsViewer` for `scholar-os`, and `getStudioViewer` for `studio` once this step adds it.

**File:** `app/(staff)/studio/studio-session.ts`

```ts
export type StudioViewer = {
  user: UserProfile;
  sessionId: string;
  claims: AccessClaims;
};

/**
 * Resolves the current user for the authoring studio from the access-token cookie. This is the
 * server-side half of the `/studio` gate; the edge middleware only checks authentication, so the
 * authoring rule is applied here against the verified claims (see `content-authoring-slice.md` §7).
 */
```

`getStudioViewer` already returns `getSessionFromAccessToken(...)` verbatim, so the runtime value is
already right after Task 12 — only the type and the comment change.

**Files and lines to change to `canAuthor(viewer.claims)`:**

- `app/(staff)/studio/layout.tsx:32`
- `app/(staff)/studio/new/page.tsx:18`
- `app/(staff)/studio/[id]/page.tsx:29` and `:46`
- `app/(staff)/scholar-os/layout.tsx:80`
- `app/(staff)/scholar-os/analytics/page.tsx:106`
- `app/(staff)/scholar-os/creator-studio/page.tsx:21`
- `app/(staff)/scholar-os/permissions/page.tsx:21`
- `app/(staff)/scholar-os/repository/page.tsx:26`
- `app/(staff)/scholar-os/revenue/page.tsx:24`
- `app/(staff)/scholar-os/wallet/page.tsx:34`

**File:** `app/(staff)/scholar-os/repository/page.tsx`

L26 takes the claims, and because `canAuthor` is now member-only the L30 `isAdmin` derivation is
always `false` — so delete L30 and the L43–55 media branch with it:

```tsx
  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  // A staff principal never reaches this page (the gate above), so the media register is not the
  // scholar's to see: media ingestion is a console surface (`media-manager`, spec §6.1).
  const scopedItems = await listContentItems({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  const initialItems: ScholarOsRepositoryItem[] = scopedItems.map((item) => ({
    id: item.id,
    title: item.title,
    status: item.status,
    tags: item.tags,
    hasBanglaSummary: Boolean(item.summaryBn.trim()),
    updatedAt: item.updatedAt,
    canEdit: canAuthorEdit(item.status),
  }));
```

The `isAdmin` prop on `ScholarOsRepositoryScreen` and its `mediaBatches` prop stay in the component
signature (Task 17 drops them if nothing else uses them); pass `isAdmin={false}` and
`mediaBatches={[]}`. Remove the now-unused `listBatches` and `ScholarOsMediaBatchRow` imports.

**File:** `app/(staff)/scholar-os/revenue/page.tsx`

The same collapse at L28 — `isAdmin` is always `false`, so L32–45 goes, `listRevenueEntries` and its
import are removed, and the portal renders the scholar's own published portfolio with zeroed totals.

The other `scholar-os` pages change the one `canAuthor(…)` argument and nothing else: they build
actor literals for media, payouts and payments whose actor types gain `claims` only in Tasks 14–15,
and adding it to an **inline literal** passed to one of those services is an excess-property error
today. `analytics/page.tsx` is the exception, because its L110 `actor` also feeds L113's
`listContentItems` — so that one variable gains `claims` too:

```tsx
  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const episodeActor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
```

(`episodeActor` is a variable, not a literal at the `listEpisodesByResearchItemIds` call site, so the
extra property is legal until Task 14 widens `EpisodeActor`.)

**Files:** the six remaining content-module actor sites — the pages under `admin-console/**` and
`studio/` that hand an actor to a content service. Each takes the same one-property change; every
*other* service these pages call still takes its own `{ id, roles }` actor, so none of those calls may
be touched here, or the excess property fails the build:

- `app/(staff)/studio/page.tsx:16` — `listContentItems({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims })`
- `app/(staff)/admin-console/content/page.tsx:16` — `listItemsForReview({ id, roles, claims })`
- `app/(staff)/admin-console/content/[id]/page.tsx:37` and `:63` — `getItemForReview({ id, roles, claims }, id)`
- `app/(staff)/admin-console/ai/page.tsx:67` — `listContentItems({ id, roles, claims })`
- `app/(staff)/admin-console/page.tsx:23` — the shared `actor` variable gains `claims`; L28 is unchanged
- `app/(staff)/admin-console/analytics/page.tsx:22` — the same shared-variable change; L27 is unchanged

**File:** `app/(site)/[locale]/account/profile/page.tsx`

The one content actor literal outside `(staff)`. L42 only — L44's `countSavedItems` (library) and
L51's `attachPublicScholar` (identity) are other modules' actors:

```tsx
    listContentItems({ id: memberId, roles: viewer.user.roles, claims: viewer.claims }),
```

**File:** `app/api/content/items/summarize-on-submit.ts`

`assertCanAuthor` L37–41 takes the claims, and the uncatalogued second role check at L112 collapses —
under D5 an author is never staff, so "an author may edit only their own item" is the whole rule:

```ts
function assertCanAuthor(actor: ContentAuthor) {
  if (!canAuthor(actor.claims)) {
    throw new ContentError("You do not have permission to author research items.", "CONTENT_FORBIDDEN", 403);
  }
}
```

```ts
  if (existing.authorId !== actor.id) {
    throw new ContentError("You can only edit research items that you authored.", "CONTENT_FORBIDDEN", 403);
  }
```

### Step 3e: the five existing suites

Each fixture gains the field its actor type now requires; none of the assertions change except the
two that asserted the retired rule:

- **`tests/unit/content-authoring.test.ts`** — L20/L21 `scholar`/`learner` fixtures gain
  `claims`, and the L75–82 `canAuthor` block is rewritten: `canAuthor(["admin"])` must now be
  **false**, because an admin is not an author (D5).
- **`tests/unit/content-access.test.ts`**, **`tests/unit/content-corrections.test.ts`**,
  **`tests/unit/content-takedown.test.ts`** — their `ContentAuthor` literals gain `claims`; the
  `admin`-shaped fixtures become staff principals carrying `scopes: ["content-review"]`.
- **`tests/integration/content-authoring-routes.test.ts`** — L51 `register(roles, phoneNumber)` and
  L62 `accessTokenFor(roles, phoneNumber)` become staff-aware: they must be able to mint a staff
  audience and seed the `content-review` scope through the memory staff-scope repository (Task 7).
  The seven `accessTokenFor(["admin"], …)` sites at L128, L233, L250, L263, L282, L330 and L361 each
  become a staff principal, and the `["scholar"]` sites stay member principals. **One case must be
  removed:** L304–326, *"does not notify an administrator who reviews their own submission"*, is
  impossible under D5 — a staff principal cannot create an item, so it can never review its own.
  Delete it and say so in the commit body; the property it was protecting (a reviewer is never
  notified of their own decision) is now structurally true rather than tested.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/content-scope-and-trash.test.ts
npm run test -- tests/unit/content-authoring.test.ts tests/unit/content-access.test.ts tests/unit/content-corrections.test.ts tests/unit/content-takedown.test.ts tests/integration/content-authoring-routes.test.ts
npm run typecheck
npm run lint
npm test
```

Expected: the new suite passes; `typecheck` names every remaining `ContentAuthor` construction site
that has not yet gained `claims` — there are roughly fifteen, all in `tests/unit/summarization.test.ts`,
`tests/unit/content-paper-metadata.test.ts` and the four content suites, and each is a one-line
fixture edit. The decisive check is `npm test`: `resolveContentScope` and `canAuthor` changing shape
must leave `tests/unit/content-list-filter.test.ts` and the public archive suites untouched, because
neither reads a principal — if one goes red, a predicate leaked past the actor.

### Step 5: Commit

```powershell
git add "app/api/content/items/[id]/trash/route.ts" "app/api/content/items/[id]/restore/route.ts" app/scheduler/content-trash-purge-runner.ts app/scheduler/scheduled-jobs.ts "app/(staff)/studio/studio-session.ts" "app/(staff)/studio/layout.tsx" "app/(staff)/studio/new/page.tsx" "app/(staff)/studio/[id]/page.tsx" "app/(staff)/studio/page.tsx" "app/(staff)/admin-console/page.tsx" "app/(staff)/admin-console/analytics/page.tsx" "app/(staff)/admin-console/ai/page.tsx" "app/(staff)/admin-console/content/page.tsx" "app/(staff)/admin-console/content/[id]/page.tsx" "app/(staff)/scholar-os/layout.tsx" "app/(staff)/scholar-os/analytics/page.tsx" "app/(staff)/scholar-os/creator-studio/page.tsx" "app/(staff)/scholar-os/permissions/page.tsx" "app/(staff)/scholar-os/repository/page.tsx" "app/(staff)/scholar-os/revenue/page.tsx" "app/(staff)/scholar-os/wallet/page.tsx" "app/(site)/[locale]/account/profile/page.tsx" app/api/content/content-actor.ts "app/api/content/items/summarize-on-submit.ts" src/modules/content/domain/content-state.ts src/modules/content/domain/content-authorization.ts src/modules/content/domain/content-access.ts src/modules/content/domain/content-types.ts src/modules/content/application/content-service.ts src/modules/content/infrastructure/content-store.ts src/modules/content/infrastructure/postgres-content-repository.ts tests/unit/content-scope-and-trash.test.ts tests/unit/content-authoring.test.ts tests/unit/content-access.test.ts tests/unit/content-corrections.test.ts tests/unit/content-takedown.test.ts tests/integration/content-authoring-routes.test.ts
git commit -m "feat(content): scope the review power and give a scholar a 30-day trash window" -m "canAuthor becomes member-only and canReviewContent becomes hasScope(claims, content-review); a scholar trashes and restores their own item, with another scholar's resolving to 404; the removal kind is derived from removedBy rather than stored; and a scheduled purge deletes author-trashed items past 30 days while refusing any item an episode still references. Removes the one integration case that D5 makes impossible (spec §5.4, D5)."
```

---

## Task 14: The episodes and media modules — scoped predicates and the episode trash window

**Owner: backend-engineer**

This is the second of the three per-module conversion tasks. It runs **after Task 13 and before
Task 15**, for the reason `## Execution notes` records: all three walk the same
`app/(staff)/scholar-os/**` pages in numeric order, and a page's actor may only gain `claims` once
that actor's own type does.

**One correction travels with this task.** Task 13's first draft wired the *content* takedown
(`removeContentItem`) to `assertCanReview` → `content-review`. That was an **over-grant**: spec §5.4's
table assigns the platform take-down to **staff with `moderation`**, and §6.1 defines `moderation` as
"Take down anyone's content; resolve moderation reports; label 'Removed by Okkhor'" while
`content-review` is "Claim, approve, request changes, publish, correct notes on research items &
episodes". Task 13 has been amended to export `canModerateContent` and to route `removeContentItem`
through a new `assertCanModerate`. **This task wires the episode side identically**:
`canReviewEpisodes` → `content-review`, **`canRemoveEpisode` → `moderation`**. If the
`content-authorization.ts` you are looking at does not export `canModerateContent`, make that Task 13
edit before starting.

Three facts shape the work.

**1. Both actor types are `{ id, roles }`, and both must gain `claims` — including `MediaActor`.**
`EpisodeActor` ([episode-types.ts](file:///c:/Users/USER/New%20folder/src/modules/episodes/domain/episode-types.ts#L129-L138))
and `MediaActor` ([media-types.ts](file:///c:/Users/USER/New%20folder/src/modules/media/domain/media-types.ts#L76-L83))
are the same two-field shape. `MediaActor` has to change in this task and not in Task 15, because
`resolveEpisodeVideoOnWrite` hands an `EpisodeActor` straight into
`resolveLinkableAsset(actor: MediaActor)`
([media-service.ts](file:///c:/Users/USER/New%20folder/src/modules/media/application/media-service.ts#L404-L412))
— the exact mirror of Task 13's `ContentAuthor` → `MediaActor` seam at `resolve-pdf-on-write.ts:43`.
Both actors therefore keep `roles` alongside the new `claims`, so all three actor shapes stay
mutually assignable at the composition roots. Dropping `roles` is not this task's business.

**2. The episode purge needs no `NOT EXISTS` guard — the crispest asymmetry with Task 13.**
`episodes_research_item_id_fkey` is `NO ACTION`, which is why Task 13 **guards the content purge**
against a referencing episode. Nothing points at `episodes` the same way: `episode_caption_tracks`
and `watch_progress` `ON DELETE CASCADE`, and `playback_streams` is `ON DELETE SET NULL`
(baseline L901, L928, L934). So a bare `DELETE FROM episodes WHERE id = $1` is correct and complete.
`episodes_removed_check` (L26–28 of `20261211141000_content_takedown_and_audit.sql`) requires only
that `removed_at` is set when `status = 'removed'` — it does **not** require a reason, so **a
reason-less creator trash is a valid row**. That is why this task does **not** reuse
`removeEpisodeSchema` (it requires a `reason`).

**3. The audit vocabulary is closed and already carries both actions.** `episode.removed` and
`episode.unpublished` are in both `ContentAuditAction`
([audit-types.ts](file:///c:/Users/USER/New%20folder/src/modules/audit/domain/audit-types.ts)) and the
SQL `content_audit_events_action_check` (L57–59 of the same migration), and `episodeAuditRecord`
already accepts exactly those three values. A creator trash is journalled as `episode.removed` and a
restore as `episode.unpublished`, so **this task adds no migration** and never touches the append-only
trigger. `EpisodeErrorCode` also needs no addition: `EPISODE_NOT_FOUND`, `EPISODE_FORBIDDEN` and
`EPISODE_CONFLICT` cover every branch.

One consequence of D5 is worth stating outright: because staff are never authors, the author arm of
`canPublishEpisode` can only ever be a member scholar's own draft, and the staff arm is the review
power. The two are not interchangeable and must stay separate predicates.

### Files

- Create `app/api/episodes/[id]/trash/route.ts` — the creator trashes their own episode
- Create `app/api/episodes/[id]/restore/route.ts` — the creator undoes it inside the window
- Create `app/scheduler/episode-trash-purge-runner.ts` — the ~30-day episode purge job
- Modify `src/modules/episodes/domain/episode-state.ts` — `EpisodeRemovalKind`, `resolveEpisodeRemovalKind`
- Modify `src/modules/episodes/domain/episode-authorization.ts` — every predicate takes the claims
- Modify `src/modules/episodes/domain/episode-types.ts` — `EpisodeActor.claims`, the two port methods, the reworded removal doc comments
- Modify `src/modules/episodes/application/episode-service.ts` — `trashEpisode`, `restoreEpisode`, the seven predicate call sites, the reworded messages
- Modify `src/modules/episodes/infrastructure/episode-store.ts` — the two memory methods
- Modify `src/modules/episodes/infrastructure/postgres-episode-repository.ts` — the two SQL methods
- Modify `src/modules/media/domain/media-authorization.ts` — `canManageMedia`/`canUploadMedia` take claims
- Modify `src/modules/media/domain/media-types.ts` — `MediaActor.claims`
- Modify `src/modules/media/application/media-service.ts` — the three assertion helpers take claims
- Modify `app/api/episodes/episode-actor.ts`, `app/api/media/media-actor.ts` — carry the claims
- Modify `app/(staff)/admin-console/episodes/page.tsx` — the scope guard, the actor literal, the `canReview`/`canRemove` split
- Modify `app/(staff)/admin-console/upload/page.tsx`, `app/(staff)/admin-console/upload/[id]/page.tsx` — the media-actor literals and the `media-manager` guard
- Modify `src/modules/experience/ui/admin-console/admin-episodes-screen.tsx` — replace the single `isAdmin` prop with `canReview` + `canRemove`
- Modify `app/scheduler/scheduled-jobs.ts` — register the sixth job
- Modify `tests/unit/episodes.test.ts`, `tests/unit/media.test.ts`, `tests/unit/transcode-runner.test.ts`, `tests/integration/episode-routes.test.ts`
- Test `tests/unit/episode-media-scope-and-trash.test.ts`

### Step 1: the failing test

**File:** `tests/unit/episode-media-scope-and-trash.test.ts`

```ts
// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import {
  EPISODE_TRASH_PURGE_TICK_MS,
  runEpisodeTrashPurge,
} from "@/app/scheduler/episode-trash-purge-runner";
import { scheduledJobs } from "@/app/scheduler/scheduled-jobs";
import { resetContentAuditStoreForTesting } from "@/src/modules/audit/infrastructure/audit-store";
import {
  createEpisode,
  removeEpisode,
  restoreEpisode,
  trashEpisode,
} from "@/src/modules/episodes/application/episode-service";
import {
  canPrepareEpisodes,
  canPublishEpisode,
  canRemoveEpisode,
  canReviewEpisodes,
  resolveEpisodeScope,
} from "@/src/modules/episodes/domain/episode-authorization";
import { resolveEpisodeRemovalKind } from "@/src/modules/episodes/domain/episode-state";
import type { EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import {
  getEpisodeStore,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import type { AccessClaims, MemberRole, StaffTier, UserRole } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { canManageMedia, canUploadMedia } from "@/src/modules/media/domain/media-authorization";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

/** A member principal: `roles` is the member vocabulary, the audience is `member`. */
function member(sub: string, roles: MemberRole[]): EpisodeActor {
  return { id: sub, roles: roles as UserRole[], claims: memberClaims(sub, roles) };
}

/** A staff principal: no member roles; the tier and the scopes carry the authority (D5). */
function staff(sub: string, staffTier: StaffTier, scopes: StaffScope[]): EpisodeActor {
  return { id: sub, roles: [], claims: staffClaims(sub, staffTier, scopes) };
}

const author = member("u-author", ["scholar"]);
const other = member("u-other", ["scholar"]);
const learner = member("u-learner", ["learner"]);
const reviewer = staff("u-admin", "admin", ["content-review"]);
const moderator = staff("u-moderator", "admin", ["moderation"]);
const owner = staff("u-owner", "owner", []);

const NOW = new Date("2026-12-12T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

async function draft(actor: EpisodeActor = author) {
  return createEpisode(actor, { researchItemId: "paper-1", title: "T", narrationLanguage: "en" });
}

/** Writes an episode straight into the store with an aged removal. */
function ageRemoval(id: string, removedAt: string, removedBy?: string) {
  const store = getEpisodeStore();
  const current = store.episodes.get(id);

  if (!current) {
    throw new Error(`No episode ${id} to age`);
  }

  store.episodes.set(id, {
    ...current,
    status: "removed",
    removedAt,
    removedBy: removedBy ?? current.authorId,
    removalReason: removedBy ? "Policy" : undefined,
    updatedAt: removedAt,
  });
}

describe("the episode predicates take claims (spec §5.4, §6.1, D5)", () => {
  it("lets a member scholar prepare and nobody else", () => {
    expect(canPrepareEpisodes(author.claims)).toBe(true);
    expect(canPrepareEpisodes(learner.claims)).toBe(false);
    // Staff never author an episode under D5 — that is what keeps `removedBy` a reliable kind.
    expect(canPrepareEpisodes(reviewer.claims)).toBe(false);
    expect(canPrepareEpisodes(owner.claims)).toBe(false);
  });

  it("reviews on content-review and removes on moderation, which are different grants", () => {
    expect(canReviewEpisodes(reviewer.claims)).toBe(true);
    expect(canReviewEpisodes(owner.claims)).toBe(true);
    expect(canReviewEpisodes(moderator.claims)).toBe(false);

    expect(canRemoveEpisode(moderator.claims)).toBe(true);
    expect(canRemoveEpisode(owner.claims)).toBe(true);
    // Reviewing is not removing (spec §5.4 row 3, §6.1).
    expect(canRemoveEpisode(reviewer.claims)).toBe(false);
    expect(canRemoveEpisode(author.claims)).toBe(false);
  });

  it("publishes any draft for a reviewer and only its own for an author", () => {
    const mine = { id: "ep-1", authorId: author.id } as never;

    expect(canPublishEpisode(reviewer, mine)).toBe(true);
    expect(canPublishEpisode(moderator, mine)).toBe(false);
    expect(canPublishEpisode(author, mine)).toBe(true);
    expect(canPublishEpisode(other, mine)).toBe(false);
  });

  it("scopes a reviewer to every episode and a scholar to their own", () => {
    expect(resolveEpisodeScope(reviewer)).toEqual({ kind: "all" });
    expect(resolveEpisodeScope(owner)).toEqual({ kind: "all" });
    expect(resolveEpisodeScope(member("u-x", ["scholar"]))).toEqual({
      kind: "author",
      authorId: "u-x",
    });
  });
});

describe("the media predicates take claims (spec §6.1)", () => {
  it("manages media on media-manager, with the owner implicit", () => {
    expect(canManageMedia(staff("u-media", "admin", ["media-manager"]).claims)).toBe(true);
    expect(canManageMedia(owner.claims)).toBe(true);
    expect(canManageMedia(reviewer.claims)).toBe(false);
    expect(canManageMedia(author.claims)).toBe(false);
  });

  it("uploads as a member scholar or a media-manager", () => {
    expect(canUploadMedia(author.claims)).toBe(true);
    expect(canUploadMedia(staff("u-media", "admin", ["media-manager"]).claims)).toBe(true);
    expect(canUploadMedia(owner.claims)).toBe(true);
    expect(canUploadMedia(learner.claims)).toBe(false);
    expect(canUploadMedia(reviewer.claims)).toBe(false);
  });
});

describe("the episode creator trash window (spec §5.4)", () => {
  beforeEach(() => {
    resetEpisodeStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  it("trashes the author's own episode and derives the kind from the actor", async () => {
    const episode = await draft();

    const trashed = await trashEpisode(author, episode.id);

    expect(trashed.status).toBe("removed");
    expect(trashed.removalReason).toBeUndefined();
    expect(resolveEpisodeRemovalKind(trashed)).toBe("author_trash");
  });

  it("resolves another scholar's episode to 404, not 403", async () => {
    const episode = await draft();

    await expect(trashEpisode(other, episode.id)).rejects.toMatchObject({ code: "EPISODE_NOT_FOUND" });
  });

  it("refuses a staff principal outright", async () => {
    const episode = await draft();

    await expect(trashEpisode(moderator, episode.id)).rejects.toMatchObject({
      code: "EPISODE_FORBIDDEN",
    });
  });

  it("restores only the author's own trash, back to draft", async () => {
    const episode = await draft();
    await trashEpisode(author, episode.id);

    const restored = await restoreEpisode(author, episode.id);

    expect(restored.status).toBe("draft");
    expect(restored.removedAt).toBeUndefined();
  });

  it("refuses to restore a staff takedown", async () => {
    const episode = await draft();
    await removeEpisode(moderator, episode.id, { reason: "Policy" });

    await expect(restoreEpisode(author, episode.id)).rejects.toMatchObject({
      code: "EPISODE_CONFLICT",
    });
  });
});

describe("the episode-trash purge job (spec §5.4)", () => {
  beforeEach(() => {
    resetEpisodeStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  it("purges an author trash past the window and never a staff takedown", async () => {
    const trashed = await draft();
    const takenDown = await draft();
    await trashEpisode(author, trashed.id);
    await removeEpisode(moderator, takenDown.id, { reason: "Policy" });

    const old = new Date(NOW.getTime() - 31 * DAY_MS).toISOString();
    ageRemoval(trashed.id, old);
    ageRemoval(takenDown.id, old, moderator.id);

    const purged = await runEpisodeTrashPurge({ now: () => NOW });

    expect(purged).toBe(1);
    expect(getEpisodeStore().episodes.has(trashed.id)).toBe(false);
    expect(getEpisodeStore().episodes.has(takenDown.id)).toBe(true);
  });

  it("leaves a trash that is still inside the window", async () => {
    const trashed = await draft();
    await trashEpisode(author, trashed.id);

    ageRemoval(trashed.id, new Date(NOW.getTime() - 5 * DAY_MS).toISOString());

    expect(await runEpisodeTrashPurge({ now: () => NOW })).toBe(0);
    expect(getEpisodeStore().episodes.has(trashed.id)).toBe(true);
  });

  it("is registered as a recurring job with its own cadence", () => {
    expect(EPISODE_TRASH_PURGE_TICK_MS).toBeGreaterThan(0);
    expect(scheduledJobs.map((job) => job.name)).toContain("episode-trash-purge");
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/episode-media-scope-and-trash.test.ts
```

Expected: the suite fails to transform before a single assertion runs. `resolveEpisodeRemovalKind`,
`trashEpisode`, `restoreEpisode` and `runEpisodeTrashPurge` do not exist yet, and
`canPrepareEpisodes`/`canReviewEpisodes`/`canRemoveEpisode`/`canManageMedia`/`canUploadMedia` still
take `roles`. That is the correct first failure — the compiler is naming the whole worklist.

### Step 3a: the episode domain — the derived kind, the predicates, the actor

**File (1 of 3):** `src/modules/episodes/domain/episode-state.ts`

Append. The kind is derived, never stored, exactly as `content-state.ts` derives it:

```ts
/**
 * Which authority removed an episode (spec §5.4). `author_trash` is the creator's own ~30-day
 * window; `staff_takedown` is the permanent, unrecoverable removal of §5.1.
 */
export type EpisodeRemovalKind = "author_trash" | "staff_takedown";

/**
 * Derives the removal kind instead of storing it. Staff never author an episode (D5), so `removedBy`
 * names the creator exactly when the creator trashed their own episode — which keeps the purge query
 * and the restore guard reading one expression.
 */
export function resolveEpisodeRemovalKind(
  episode: Pick<Episode, "removedBy" | "authorId">,
): EpisodeRemovalKind | undefined {
  if (!episode.removedBy) {
    return undefined;
  }

  return episode.removedBy === episode.authorId ? "author_trash" : "staff_takedown";
}
```

Add `Episode` to the type import at the top of the file.

**File (2 of 3):** `src/modules/episodes/domain/episode-authorization.ts`

Replace the whole file:

```ts
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import type { Episode, EpisodeActor } from "@/src/modules/episodes/domain/episode-types";

/**
 * A member scholar prepares an episode draft. The audience check is the substance of the D5
 * decision: a staff principal — owner or admin — never authors an episode, which is what makes
 * `removedBy === authorId` a reliable way to tell a creator's trash from a staff takedown (spec §5.4).
 */
export function canPrepareEpisodes(claims: AccessClaims): boolean {
  return claims.aud === "member" && claims.roles.includes("scholar");
}

/**
 * Reviewing episode drafts — claiming, publishing, or sending back — is the staff power
 * `content-review` (spec §6.1). The owner holds every scope implicitly (`hasScope`).
 */
export function canReviewEpisodes(claims: AccessClaims): boolean {
  return hasScope(claims, "content-review");
}

/**
 * Taking an episode down — the terminal removal that labels it "Removed by Okkhor" — is the staff
 * power `moderation`, deliberately **not** the same grant as `content-review` (spec §5.4 row 3,
 * §6.1). Mirrors `canModerateContent` in the content module.
 */
export function canRemoveEpisode(claims: AccessClaims): boolean {
  return hasScope(claims, "moderation");
}

/**
 * A `content-review` holder may publish any draft; an author may publish their own. Under D5 the
 * two arms can never overlap — a staff principal is never an author — which is why they stay
 * separate branches rather than one test.
 */
export function canPublishEpisode(actor: EpisodeActor, episode: Episode): boolean {
  return (
    canReviewEpisodes(actor.claims) ||
    (episode.authorId !== undefined && episode.authorId === actor.id)
  );
}

export function canUnpublishEpisode(actor: EpisodeActor, episode: Episode): boolean {
  return canPublishEpisode(actor, episode);
}

/**
 * Who may modify an episode draft: every draft (a `content-review` holder) or one author's own
 * drafts. Another author's identifier resolves to not-found rather than forbidden, so existence is
 * not probeable (spec §5.4, decision D3).
 */
export type EpisodeScope = { kind: "all" } | { kind: "author"; authorId: string };

export function resolveEpisodeScope(actor: EpisodeActor): EpisodeScope {
  return canReviewEpisodes(actor.claims) ? { kind: "all" } : { kind: "author", authorId: actor.id };
}

export function isWithinEpisodeScope(scope: EpisodeScope, episode: Episode): boolean {
  return scope.kind === "all" ? true : episode.authorId === scope.authorId;
}
```

**File (3 of 3):** `src/modules/episodes/domain/episode-types.ts`

`EpisodeActor` gains the claims. `roles` stays as the bridge into media's `MediaActor` (this task
converts that too, so all three actor shapes remain mutually assignable at the composition roots):

```ts
/**
 * The acting user, passed into episode use cases as plain data. `claims` is the authorization source
 * for every predicate in this module; `roles` is retained only so the actor remains assignable to
 * media's `MediaActor` at the composition root (`resolveEpisodeVideoOnWrite`).
 */
export type EpisodeActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};
```

At L119–124 the three removal doc comments stop saying "administrator":

```ts
  /** When the episode was removed — by its author, or by staff (spec §5.4). */
  removedAt?: string;
  /** Who removed it: the author (`author_trash`) or a staff member (`staff_takedown`). */
  removedBy?: string;
  /** The staff member's stated reason for a takedown; absent on a creator's own trash. */
  removalReason?: string;
```

And add the two port methods to `EpisodeRepository`, after `getPublishingPreferenceRecord` (L251):

```ts
  /**
   * The author-removed episodes whose removal predates `cutoff` (an ISO instant) — the purge job's
   * worklist (spec §5.4). A staff takedown is never listed, however old: it is the permanent record.
   */
  listExpiredTrash(cutoff: string): Promise<Episode[]>;
  /**
   * Hard-deletes an episode. Unlike the content purge there is no referential guard to apply:
   * `episode_caption_tracks` and `watch_progress` cascade on delete and `playback_streams` nulls
   * out, so nothing blocks the row. Returns `false` when the episode was already gone.
   */
  purgeEpisode(id: string): Promise<boolean>;
```

Add `AccessClaims` to the identity import at the top of the file.

### Step 3b: the media domain — the two predicates and the actor

**File (1 of 3):** `src/modules/media/domain/media-authorization.ts`

Replace the whole file. The `UserRole` import goes — these predicates read the claims now:

```ts
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * Managing media ingestion — batches, asset metadata, upload troubleshooting — is the staff power
 * `media-manager` (spec §6.1). The owner holds every scope implicitly (`hasScope`).
 */
export function canManageMedia(claims: AccessClaims): boolean {
  return hasScope(claims, "media-manager");
}

/**
 * Uploading media is open to a member scholar (a creator uploads their own assets) and to a
 * `media-manager`. The audience check keeps a staff principal out of the creator path unless the
 * scope grants it (D5).
 */
export function canUploadMedia(claims: AccessClaims): boolean {
  return (claims.aud === "member" && claims.roles.includes("scholar")) || canManageMedia(claims);
}
```

**File (2 of 3):** `src/modules/media/domain/media-types.ts`

`MediaActor` gains the claims, keeping `roles` so it stays assignable from `EpisodeActor` and
`ContentAuthor`:

```ts
export type MediaActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};
```

Add `AccessClaims` to the identity import at the top of the file.

**File (3 of 3):** `src/modules/media/application/media-service.ts`

The three assertion helpers take the claims, and their messages stop naming a role:

```ts
function assertCanManage(actor: MediaActor) {
  if (!canManageMedia(actor.claims)) {
    throw new MediaError("You do not have permission to manage media ingestion.", "MEDIA_FORBIDDEN", 403);
  }
}

function assertCanUpload(actor: MediaActor) {
  if (!canUploadMedia(actor.claims)) {
    throw new MediaError("You do not have permission to upload media.", "MEDIA_FORBIDDEN", 403);
  }
}

function assertCanWriteBatch(actor: MediaActor, batch: MediaBatch) {
  if (canManageMedia(actor.claims) || batch.ownerId === actor.id) {
    return;
  }

  throw new MediaError("You can only manage media you uploaded.", "MEDIA_FORBIDDEN", 403);
}
```

Every other media call site already passes `actor` into one of the three helpers or into
`resolveLinkableAsset`, which calls `assertCanWriteBatch` — so none of them changes.

### Step 3c: the episode service — the trash, the restore, the converted call sites

**File:** `src/modules/episodes/application/episode-service.ts`

The two assertion helpers lose their `roles` argument, and their messages stop naming the
administrator role:

```ts
function assertCanPrepare(actor: EpisodeActor) {
  if (!canPrepareEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to prepare episodes.", "EPISODE_FORBIDDEN", 403);
  }
}

function assertCanReview(actor: EpisodeActor) {
  if (!canReviewEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to review episodes.", "EPISODE_FORBIDDEN", 403);
  }
}
```

Then the seven predicate call sites, each a one-argument change. Every `actor.roles.includes("admin")`
becomes `canReviewEpisodes(actor.claims)` — the module's own predicate, so `episode-service.ts` needs
no new import:

- L314 `if (!canPrepareEpisodes(actor.roles) && !canReviewEpisodes(actor))` →
  `if (!canPrepareEpisodes(actor.claims) && !canReviewEpisodes(actor.claims))`
- L320 `actor.roles.includes("admin") ? episodes : …` → `canReviewEpisodes(actor.claims) ? episodes : …`
- L334 and L340 — the same two, in `listEpisodesByResearchItemIds`
- L537, inside `publishEpisode` —

  ```ts
  // A reviewer's own publish is never gated; an author with a hold preference routes to review.
  if (!canReviewEpisodes(actor.claims) && (await repository.getPublishingPreference(actor.id))) {
  ```

- L729 `if (!actor.roles.includes("admin") && actor.id !== authorId)` →
  `if (!canReviewEpisodes(actor.claims) && actor.id !== authorId)`
- L751 `if (!actor.roles.includes("admin"))` → `if (!canReviewEpisodes(actor.claims))`, and the
  message becomes `"You do not have permission to change a publishing preference."`

`removeEpisode` L623 becomes `if (!canRemoveEpisode(actor.claims))` and its message becomes
`"You do not have permission to take an episode down."` Its doc comment loses "administrator"
(`"The staff takedown: an immediate, permanent removal … Only `moderation` holds this power"`).

Then append the two new use cases beside `removeEpisode`, and pick up `resolveEpisodeRemovalKind` in
the import block at the top:

```ts
/**
 * The creator's own trash (spec §5.4): a scholar takes their own episode out of circulation,
 * published or not, without a stated reason — the ~30-day window is the safety net, not a
 * justification. Only the author reaches this path: the scope check resolves every other principal's
 * identifier to `notFound()`, and a staff principal is refused by `assertCanPrepare` outright, so
 * neither can trash a scholar's episode.
 */
export async function trashEpisode(actor: EpisodeActor, id: string): Promise<Episode> {
  assertCanPrepare(actor);

  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing || !isWithinEpisodeScope(resolveEpisodeScope(actor), existing)) {
    throw notFound();
  }

  if (existing.status === "removed") {
    throw conflict("This episode is already in the trash.");
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "removed",
    removedAt: now,
    removedBy: actor.id,
    removalReason: undefined,
    updatedAt: now,
  };

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.removed", actor, updated),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Undoes a creator trash inside the window (spec §5.4). The episode returns to `draft`, never to
 * `published`, so a restore can never put an episode back in front of viewers without a fresh review
 * decision — `publishedAt` therefore stays cleared. A staff takedown is *not* restorable
 * (`resolveEpisodeRemovalKind`), which is what makes it the terminal state §5.1 promises.
 *
 * The restore is journalled as `episode.unpublished`: the audit vocabulary is closed in both
 * `audit-types.ts` and the SQL `CHECK`, and "left the public catalogue" is exactly what happened.
 */
export async function restoreEpisode(actor: EpisodeActor, id: string): Promise<Episode> {
  assertCanPrepare(actor);

  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing || !isWithinEpisodeScope(resolveEpisodeScope(actor), existing)) {
    throw notFound();
  }

  if (existing.status !== "removed" || resolveEpisodeRemovalKind(existing) !== "author_trash") {
    throw conflict("Only an episode in your own trash can be restored.");
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "draft",
    publishedAt: undefined,
    removedAt: undefined,
    removedBy: undefined,
    removalReason: undefined,
    updatedAt: now,
  };

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.unpublished", actor, updated),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}
```

`episodeAuditRecord` is private to this file and already accepts `"episode.removed"` and
`"episode.unpublished"`, so neither the audit vocabulary nor a migration changes.

### Step 3d: the drivers, the two actor roots, the routes and the job

**File (1 of 6):** `src/modules/episodes/infrastructure/episode-store.ts`

Add the two methods to `createMemoryEpisodeRepository()`, after `getPublishingPreferenceRecord`:

```ts
    async listExpiredTrash(cutoff) {
      return Array.from(getEpisodeStore().episodes.values())
        .filter(
          (episode) =>
            episode.status === "removed" &&
            resolveEpisodeRemovalKind(episode) === "author_trash" &&
            (episode.removedAt ?? "") <= cutoff,
        )
        .sort((left, right) => (left.removedAt ?? "").localeCompare(right.removedAt ?? ""));
    },
    async purgeEpisode(id) {
      // Nothing references `episodes` in a blocking way: the caption tracks and watch progress
      // cascade, and playback streams null out — so unlike the content purge there is no guard.
      return getEpisodeStore().episodes.delete(id);
    },
```

Add the import:

```ts
import { resolveEpisodeRemovalKind } from "@/src/modules/episodes/domain/episode-state";
```

**File (2 of 6):** `src/modules/episodes/infrastructure/postgres-episode-repository.ts`

Add the two methods after `getPublishingPreferenceRecord` (L453), reusing `loadCaptions` and
`mapEpisodeRow` exactly as `listEpisodes` does:

```ts
    async listExpiredTrash(cutoff) {
      const result = await pool.query<PostgresEpisodeRow>(
        `
          SELECT * FROM episodes
          WHERE status = 'removed'
            AND removed_by = author_id
            AND removed_at <= $1::timestamptz
          ORDER BY removed_at ASC, id ASC
          LIMIT $2
        `,
        [cutoff, EPISODE_LIST_LIMIT],
      );
      const captions = await loadCaptions(result.rows.map((row) => row.id));

      return result.rows.map((row) => mapEpisodeRow(row, captions.get(row.id) ?? []));
    },

    async purgeEpisode(id) {
      const result = await pool.query("DELETE FROM episodes WHERE id = $1", [id]);

      return (result.rowCount ?? 0) > 0;
    },
```

**File (3 of 6):** `app/api/episodes/episode-actor.ts`

```ts
  const session = await getSessionFromAccessToken(accessToken);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
```

**File (4 of 6):** `app/api/media/media-actor.ts`

The identical one-line change.

**File (5 of 6):** `app/api/episodes/[id]/trash/route.ts` (create)

```ts
import type { NextRequest } from "next/server";

import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { trashEpisode } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../../episode-actor";

export const runtime = "nodejs";

/**
 * The creator's trash: a scholar moves their own episode out of circulation, published or not.
 * Another scholar's episode is a 404, so the route is not an existence oracle (spec §5.4).
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveEpisodeActor(request);
    const { id } = await context.params;
    const episode = await trashEpisode(actor, id);

    return episodeJson({ episode });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return episodeErrorResponse(error, request);
  }
}
```

**File (6 of 6):** `app/api/episodes/[id]/restore/route.ts` (create)

Identical shape, importing `restoreEpisode` and calling it, with the doc comment:

```ts
/**
 * Undoes a creator trash inside the ~30-day window. A staff takedown is not restorable, so the
 * terminal `removed` state stays terminal (spec §5.1, §5.4).
 */
```

**File:** `app/scheduler/episode-trash-purge-runner.ts` (create)

```ts
import { resolveEpisodeRemovalKind } from "@/src/modules/episodes/domain/episode-state";
import type { Episode, EpisodeRepository } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";

import type { RecurringJob } from "./recurring-job-runner";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The purge cadence: twice a day is ample for a 30-day retention window. */
export const EPISODE_TRASH_PURGE_TICK_MS = 6 * 60 * 60 * 1000;

/** The creator-trash retention window (spec §5.4): ~30 days, then the row is purged. */
export const EPISODE_TRASH_RETENTION_DAYS = 30;

export type EpisodeTrashPurgeDeps = {
  /** The episode repository; defaults to the env-selected one. */
  repository?: EpisodeRepository;
  /** The clock, injectable so a test can age a removal without waiting 30 days. */
  now?: () => Date;
};

/** The `removed_at` below which a removal is out of window, as an ISO instant. */
function purgeCutoff(now: Date): string {
  return new Date(now.getTime() - EPISODE_TRASH_RETENTION_DAYS * DAY_MS).toISOString();
}

/**
 * Purges every author-removed episode whose window has elapsed, returning how many were deleted. A
 * staff takedown is never purged. The episode half has no referential guard to respect, so the count
 * equals the worklist unless a concurrent delete intervened.
 */
export async function runEpisodeTrashPurge(deps: EpisodeTrashPurgeDeps = {}): Promise<number> {
  const repository = deps.repository ?? getEpisodeRepository();
  const now = deps.now ? deps.now() : new Date();
  const expired: Episode[] = await repository.listExpiredTrash(purgeCutoff(now));
  let purged = 0;

  for (const episode of expired) {
    // Re-derived here as well as in the query: the rule is the domain function's, not a SQL detail.
    if (resolveEpisodeRemovalKind(episode) !== "author_trash") {
      continue;
    }

    if (await repository.purgeEpisode(episode.id)) {
      purged += 1;
    }
  }

  return purged;
}

/** The scheduled wiring: the creator-trash purge, at its own cadence. */
export function createEpisodeTrashPurgeRecurringJob(): RecurringJob {
  return {
    name: "episode-trash-purge",
    intervalMs: EPISODE_TRASH_PURGE_TICK_MS,
    run: () => runEpisodeTrashPurge(),
  };
}
```

**File:** `app/scheduler/scheduled-jobs.ts`

Add the import beside the other runner imports and the entry after Task 13's:

```ts
import { createEpisodeTrashPurgeRecurringJob } from "./episode-trash-purge-runner";
```

```ts
  // The episode creator-trash purge (`§5.4`): delete the author's own removals once the window has elapsed.
  createEpisodeTrashPurgeRecurringJob(),
```

### Step 3e: the pages and the episode screen

**File (1 of 4):** `app/(staff)/admin-console/episodes/page.tsx`

The guard reads the scope rather than the role — the nav map (Task 12) opens `/admin-console/episodes`
on `content-review`, so the page agrees with the map:

```tsx
  if (!viewer || !hasScope(viewer.claims, "content-review")) {
    redirect("/auth");
  }
```

The actor literal gains `claims`, and the staff list stops admitting a member role that D5 makes
impossible:

```tsx
  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };

  const [episodes, papers, members] = await Promise.all([
    listEpisodes(actor),
    listPublishedItems({ limit: 50 }),
    listMembers({ id: viewer.user.id, roles: viewer.user.roles }),
  ]);

  // Staff are a separate account kind under D5, so a publisher preference exists only for a scholar.
  const staff = members.filter((member) => member.roles.includes("scholar")).slice(0, 100);
```

`listMembers` still takes its own `{ id, roles }` actor (the identity module is Task 15's), so its
argument is left alone — `actor` is a variable, which is why the extra property is legal.

Finally the two capability props are derived from the two distinct predicates:

```tsx
      canPrepare={canPrepareEpisodes(actor.claims)}
      canReview={canReviewEpisodes(actor.claims)}
      canRemove={canRemoveEpisode(actor.claims)}
```

Add `canRemoveEpisode` to the `episode-authorization` import and `hasScope` to the import block.

**File (2 of 4):** `src/modules/experience/ui/admin-console/admin-episodes-screen.tsx`

The single `isAdmin` prop conflated reviewing and removing; under §5.4 they are two grants, so the
prop splits. Replace the destructure and the type (L136–148):

```tsx
export function AdminEpisodesConsoleScreen({
  initialEpisodes,
  papers,
  staff,
  canPrepare,
  canReview,
  canRemove,
}: {
  initialEpisodes: AdminEpisodeRow[];
  papers: AdminEpisodePaperOption[];
  staff: AdminStaffPreference[];
  canPrepare: boolean;
  canReview: boolean;
  canRemove: boolean;
}) {
```

Then the three usages change one identifier each:

- L410 `const takedownable = isAdmin && …` → `const takedownable = canRemove && …`
- L616 `{reviewable && isAdmin && (` → `{reviewable && canReview && (`
- L685 `{isAdmin && (` → `{canReview && (` — the "Review preferences" section

The top doc comment loses `` An administrator may take any episode down `` in favour of naming the
scope: `` A holder of `content-review` may publish any draft; a holder of `moderation` may take any
episode down (spec §5.4, §6.1). ``

**File (3 of 4):** `app/(staff)/admin-console/upload/page.tsx`

```tsx
  if (!viewer || !hasScope(viewer.claims, "media-manager")) {
    redirect("/auth");
  }
```

```tsx
  const batches = await listBatches({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims });
```

**File (4 of 4):** `app/(staff)/admin-console/upload/[id]/page.tsx`

The guard appears twice (the page body and `generateMetadata`), and the batch read twice:

```tsx
  if (!viewer || !hasScope(viewer.claims, "media-manager")) {
```

```tsx
    const detail = await loadBatchDetail(
      { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
      id,
    );
```

`app/(staff)/admin-console/page.tsx` and `.../analytics/page.tsx` already gained `claims` on their
shared `actor` variables in Task 13 and their `listBatches` calls now type-check unchanged — do not
re-touch them. The same is true of `app/(staff)/scholar-os/analytics/page.tsx`'s `episodeActor`,
which Task 13 widened in anticipation of this task.

### Step 3f: the four existing suites

Because `EpisodeActor` and `MediaActor` both gained a **required** `claims` field, every fixture that
builds one must supply it. Each is a mechanical one-line edit:

- `tests/unit/episodes.test.ts` L23–26 — four constants. Add a local helper and keep the four names:

  ```ts
  function claimsFor(sub: string, roles: UserRole[]): AccessClaims {
    const memberRoles = roles.filter((role) => role !== "admin" && role !== "super_admin") as MemberRole[];
    const staffTier = roles.includes("super_admin") ? "owner" : "admin";

    return roles.includes("admin") || roles.includes("super_admin")
      ? { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes: [], type: "access" }
      : { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles: memberRoles, type: "access" };
  }

  const EDITOR: EpisodeActor = { id: "editor-1", roles: ["scholar"], claims: claimsFor("editor-1", ["scholar"]) };
  const OTHER_EDITOR: EpisodeActor = { id: "editor-2", roles: ["scholar"], claims: claimsFor("editor-2", ["scholar"]) };
  const ADMIN: EpisodeActor = { id: "admin-1", roles: ["admin"], claims: claimsFor("admin-1", ["admin"]) };
  const LEARNER: EpisodeActor = { id: "learner-1", roles: ["learner"], claims: claimsFor("learner-1", ["learner"]) };
  ```

  `ADMIN` carries `scopes: []` here, so the takedown cases in this suite keep exercising the
  `moderation` refusal — Task 15's `scoped-staff-predicates.test.ts` re-asserts the positive paths.
  Give `ADMIN` `scopes: ["content-review", "moderation"]` if a case in this suite needs the takedown
  to succeed.

- `tests/unit/media.test.ts` L39–40 — the same helper, `admin` gaining `aud: "staff"` and
  `learner` staying a member.
- `tests/unit/transcode-runner.test.ts` L16 — the same `ADMIN`.
- `tests/integration/episode-routes.test.ts` — every inline `{ id: x.user.id, roles: x.user.roles }`
  handed to an episode or media service gains `claims: x.claims`, and `uploadVideoAsset(actor:
  MediaActor)` `'s actor — built by `provisionStaff` — gains it from the provisioned session. The
  admin cases use Task 8's staff provisioning
  (`provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" })`), whose session
  claims carry `scopes`, so the takedown case seeds `["moderation"]` and the review cases seed
  `["content-review"]`.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/episode-media-scope-and-trash.test.ts
npm run test -- tests/unit/episodes.test.ts tests/unit/media.test.ts tests/unit/transcode-runner.test.ts tests/integration/episode-routes.test.ts
npm run typecheck
npm run lint
npm test
```

Expected: the new suite passes; `typecheck` names every remaining `EpisodeActor`/`MediaActor`
construction site that has not yet gained `claims` — the four suites above plus any integration
fixture — and each is a one-line edit. The decisive check is `npm test`: the public-catalogue suites
(`tests/unit/episode-catalog.test.ts`, the `(site)` archive tests) read no principal, so
`canPrepareEpisodes` and `resolveEpisodeScope` changing shape must leave them untouched — **if one
goes red, a predicate leaked past the actor**, exactly as the Task 13 checkpoint warned.

### Step 5: Commit

```powershell
git add "app/api/episodes/[id]/trash/route.ts" "app/api/episodes/[id]/restore/route.ts" app/scheduler/episode-trash-purge-runner.ts app/scheduler/scheduled-jobs.ts "app/api/episodes/episode-actor.ts" "app/api/media/media-actor.ts" "app/(staff)/admin-console/episodes/page.tsx" "app/(staff)/admin-console/upload/page.tsx" "app/(staff)/admin-console/upload/[id]/page.tsx" src/modules/episodes/domain/episode-state.ts src/modules/episodes/domain/episode-authorization.ts src/modules/episodes/domain/episode-types.ts src/modules/episodes/application/episode-service.ts src/modules/episodes/infrastructure/episode-store.ts src/modules/episodes/infrastructure/postgres-episode-repository.ts src/modules/media/domain/media-authorization.ts src/modules/media/domain/media-types.ts src/modules/media/application/media-service.ts src/modules/experience/ui/admin-console/admin-episodes-screen.tsx tests/unit/episode-media-scope-and-trash.test.ts tests/unit/episodes.test.ts tests/unit/media.test.ts tests/unit/transcode-runner.test.ts tests/integration/episode-routes.test.ts
git commit -m "feat(episodes): scope the episode and media powers and give a scholar a 30-day trash window" -m "canPrepareEpisodes becomes member-scholar-only, canReviewEpisodes becomes hasScope(claims, content-review) and canRemoveEpisode becomes hasScope(claims, moderation) — so reviewing no longer implies removing; EpisodeActor and MediaActor carry the claims; a scholar trashes and restores their own episode, another scholar's resolving to 404; the removal kind is derived from removedBy rather than stored; and a scheduled purge deletes author-removed episodes past 30 days with no referential guard, because nothing blocks an episode delete. Also splits the console's single isAdmin prop into canReview and canRemove (spec §5.4, §6.1, D5)."
```

---

## Task 15: The remaining nine modules — the staff predicates become scopes

**Owner: backend-engineer**

This is the last of the three per-module conversion tasks, and by a wide margin the broadest. It runs
**after Task 14**, for the reason `## Execution notes` records: all three walk the same
`app/(staff)/scholar-os/**` pages in numeric order, and a page's actor may only gain `claims` once
that actor's own type does.

Nine modules still answer `roles.some((role) => ADMIN_ROLES.includes(role))` — payments, payouts,
verification, communications, video, operational-calendar, audit, community and curriculum — plus the
`sessions` module, whose `session-authorization.ts` whole-plan L66 does not name at all. Each becomes
`hasScope(claims, "…")`. That much is mechanical. Three facts are not.

**1. `moderation` and the area scopes are different grants, and the console's nav map is the
arbiter.** §6.1 assigns `community-manager` "Community spaces and threads (**no takedown
authority**)" and `moderation` "Take down anyone's content; resolve moderation reports". But
[community-service.ts](file:///c:/Users/USER/New%20folder/src/modules/community/application/community-service.ts#L228-L236)
has a **single** `assertCanModerate` guarding six functions: two reads
(`listModerationQueue` L239, `getModerationThread` L254) and four that change something
(`moderateThread` L283, `moderateReply` L321, `listModerationReports` L415, `resolveReport` L463).
So the predicate **splits in two**:

| Function | Predicate | Scope |
|---|---|---|
| `listModerationQueue`, `getModerationThread` | `canManageCommunity` | `community-manager` |
| `moderateThread`, `moderateReply`, `listModerationReports`, `resolveReport` | `canModerateCommunity` | `moderation` |

The same reasoning produces a second new predicate in `sessions`: `sessions/domain/session-authorization.ts`
carries only `canHostSession`, while
[session-service.ts](file:///c:/Users/USER/New%20folder/src/modules/sessions/application/session-service.ts#L62-L70)
`assertCanManage` inlines a raw `actor.roles.includes("admin")` for "the host **or an
administrator**". That staff arm becomes `canManageSessions(claims)` → `community-manager` — journal
club is community programming, and keeping `moderation` exactly the §5.4 takedown scope stops it
drifting into every member-owned resource.

**2. `listMembers` is the console's shared roster read, so it cannot take a named scope.** Five
console pages call it — `/users` and `/permissions` (both `OWNER_ONLY_NAV`), `/episodes`
(`content-review`), `/tasks` (`task-manager`) and `/payments` (`finance`) — and the overview
(`analytics-viewer`) does too
([admin-console/page.tsx](file:///c:/Users/USER/New%20folder/app/(staff)/admin-console/page.tsx#L26)).
No single scope admits all six, and the overview's nine-call `Promise.all` throws the whole page on
one rejection. So `listMembers`, `grantUserRole` and `revokeUserRole` become **`isStaff(claims)`** —
the faithful translation of `roles.includes("admin")` once `admin` is an *audience* rather than a
role. (`grantUserRole` needs this anyway: its two callers are the owner's Users & Roles console and
the **verification approval** flow at
[applications/[id]/route.ts:42](file:///c:/Users/USER/New%20folder/app/api/verification/applications/%5Bid%5D/route.ts#L42).)
The sharp narrowing that matters is structural, not scoped: Task 8 already deleted the
`admin`/`super_admin` branches from both mutators, and Task 17 removes those values from the enum.

**3. The console root stays open to every staff member, so its data sections become
scope-conditional.** Task 12's layout admits any staff audience and renders a scope-filtered sidebar;
spec §8 then requires an admin with **zero** scopes to sign in and see an **empty console without an
error**, and `## Task 12`'s layout renders `{children}` unconditionally. But the overview awaits
eight scoped services in one `Promise.all`, so a `finance`-only admin would 403 on
`listItemsForReview` and the page would throw. The rule this task adopts, for the overview and for
`/analytics` only, is: **await a section's service only when its predicate holds; otherwise pass an
empty array.** Every *other* console page is one area, so a staff member who lacks its scope
redirects to `/admin-console` — the one page every staff member may open, and therefore the only safe
redirect target (never `/auth`, which would bounce a signed-in staff member to the member sign-in
page, and never `/home`, which the edge already refuses them).

The complete predicate→scope map this task produces:

| Predicate | Module | New rule |
|---|---|---|
| `canManagePayments` | payments | `hasScope(claims, "finance")` |
| `canRequestPayout` | payouts | member scholar **∨** `finance` |
| `canManagePayouts` | payouts | `hasScope(claims, "finance")` |
| `canReview` | verification | `hasScope(claims, "scholar-review")` |
| `canManageCommunications` | communications | `hasScope(claims, "communications")` |
| `canManageVideo` | video | `hasScope(claims, "media-manager")` |
| `canManageCalendar` | operational-calendar | `hasScope(claims, "task-manager")` |
| `canReadContentAudit` | audit | `hasScope(claims, "audit-viewer")` |
| `canManageCommunity` *(new)* | community | `hasScope(claims, "community-manager")` |
| `canModerateCommunity` *(renamed)* | community | `hasScope(claims, "moderation")` |
| `canCurate` | curriculum | `hasScope(claims, "curriculum-editor")` |
| `canHostSession` | sessions | member scholar only |
| `canManageSessions` *(new)* | sessions | `hasScope(claims, "community-manager")` |
| `listMembers`, `grantUserRole`, `revokeUserRole` | identity | `isStaff(claims)` |
| `listAdminAudit` | identity | `hasScope(claims, "audit-viewer")` |
| `listMemberRecipients`, `listScholarRecipients` | identity | `hasScope(claims, "communications")` |
| `app/api/metrics/route.ts` L40 | app | `hasScope(claims, "analytics-viewer")` |

Two deliberate non-changes. `canManageVideo` maps to **`media-manager`**, not a video scope, because
Task 12's `CONSOLE_NAV_SCOPES` maps `/admin-console/video` to `media-manager` — a production is
media. And `operational-calendar`'s `getReadinessView`
([calendar-service.ts](file:///c:/Users/USER/New%20folder/src/modules/operational-calendar/application/calendar-service.ts#L102))
carries **no** guard today and gains none: it is a read-only summary rendered by `/admin-console`
(`analytics-viewer`) *and* `/admin-console/settings` (`settings-admin`), so no single scope fits it
and it is already public to any authenticated caller.

### Files

- Modify `src/modules/payments/domain/payment-authorization.ts`, `payouts/domain/payout-authorization.ts`, `verification/domain/verification-authorization.ts`, `communications/domain/announcement-authorization.ts`, `video/domain/video-authorization.ts`, `operational-calendar/domain/calendar-authorization.ts`, `audit/domain/audit-authorization.ts`, `community/domain/community-authorization.ts`, `curriculum/domain/curriculum-authorization.ts`, `sessions/domain/session-authorization.ts` — every predicate takes the claims
- Modify the twelve actor types: `payments/domain/payment-types.ts`, `payouts/domain/payout-types.ts`, `verification/domain/verification-types.ts`, `communications/domain/announcement-types.ts`, `video/domain/video-types.ts`, `operational-calendar/domain/calendar-types.ts`, `audit/domain/audit-types.ts`, `community/domain/community-types.ts`, `curriculum/domain/curriculum-types.ts`, `sessions/domain/session-types.ts`, `membership/domain/membership-types.ts`, `tasks/domain/task-types.ts` — each gains `claims`
- Modify the thirteen service files: `payments/application/payment-service.ts`, `payouts/application/payout-service.ts`, `verification/application/verification-service.ts`, `communications/application/announcement-service.ts`, `video/application/video-service.ts`, `operational-calendar/application/calendar-service.ts`, `audit/application/audit-service.ts`, `community/application/community-service.ts`, `curriculum/application/curriculum-service.ts`, `sessions/application/session-service.ts`, `membership/application/membership-service.ts`, `tasks/application/task-service.ts`, `identity/application/auth-service.ts` — every assertion helper takes the claims
- Modify `app/api/payments/payment-actor.ts`, `app/api/payouts/payout-actor.ts`, `app/api/verification/verification-actor.ts`, `app/api/communications/communications-actor.ts`, `app/api/video/video-actor.ts`, `app/api/operational-calendar/calendar-actor.ts`, `app/api/curriculum/curriculum-actor.ts`, `app/api/sessions/session-actor.ts` — carry the claims
- Modify `app/community-session.ts`, `app/curriculum-session.ts`, `app/verification-session.ts`, `app/sessions-session.ts` — the same, plus `claims` on the viewer type
- Modify `app/api/admin/tasks/route.ts`, `app/api/admin/content-audit/route.ts`, `app/api/admin/audit/route.ts`, `app/api/admin/membership-payments/[id]/refund/route.ts`, `app/api/admin/users/[id]/roles/route.ts`, `app/api/metrics/route.ts`, `app/api/verification/applications/[id]/route.ts` — the inline actor literals and the one inline role check
- Modify `app/(staff)/admin-console/layout.tsx` — the per-area scope guard
- Modify the console pages: `admin-console/page.tsx`, `admin-console/analytics/page.tsx`, `admin-console/users/page.tsx`, `admin-console/permissions/page.tsx`, `admin-console/scholars/page.tsx`, `admin-console/scholars/[id]/page.tsx`, `admin-console/community/page.tsx`, `admin-console/community/[id]/page.tsx`, `admin-console/community/reports/page.tsx`, `admin-console/curriculum/page.tsx`, `admin-console/video/page.tsx`, `admin-console/payments/page.tsx`, `admin-console/membership-payments/page.tsx`, `admin-console/communications/page.tsx`, `admin-console/tasks/page.tsx`, `admin-console/settings/page.tsx`
- Modify `app/(staff)/scholar-os/wallet/page.tsx`, `app/(staff)/scholar-os/permissions/page.tsx` — the payout and payment actors
- Modify `app/(site)/[locale]/community/[id]/page.tsx` — drop the dead moderator branch
- Modify `tests/unit/community.test.ts`, `tests/unit/community-ranking.test.ts`, `tests/unit/thread-saves.test.ts`, `tests/unit/curriculum.test.ts`, `tests/unit/learning-path.test.ts`, `tests/integration/learning-page.test.tsx`, `tests/integration/member-profile-pages.test.tsx`, `tests/unit/payments.test.ts`, `tests/unit/payouts.test.ts`, `tests/unit/scholar-verification.test.ts`, `tests/unit/sessions.test.ts`, `tests/unit/video.test.ts`, `tests/unit/communications.test.ts`, `tests/unit/tasks.test.ts`, `tests/unit/membership-service.test.ts`, `tests/unit/settings.test.ts`, `tests/integration/metrics-route.test.ts`
- Modify `tests/integration/admin-console-screens.test.tsx`, `tests/integration/admin-tasks-and-roles-routes.test.ts` — staff provisioning with scopes
- Test `tests/unit/scoped-staff-predicates.test.ts`

### Step 1: the failing test

**File:** `tests/unit/scoped-staff-predicates.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { canReadContentAudit } from "@/src/modules/audit/domain/audit-authorization";
import {
  canManageCommunity,
  canModerateCommunity,
} from "@/src/modules/community/domain/community-authorization";
import { canManageCommunications } from "@/src/modules/communications/domain/announcement-authorization";
import { canCurate } from "@/src/modules/curriculum/domain/curriculum-authorization";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { canManageCalendar } from "@/src/modules/operational-calendar/domain/calendar-authorization";
import { canManagePayments } from "@/src/modules/payments/domain/payment-authorization";
import {
  canManagePayouts,
  canRequestPayout,
} from "@/src/modules/payouts/domain/payout-authorization";
import {
  canHostSession,
  canManageSessions,
} from "@/src/modules/sessions/domain/session-authorization";
import { canReview } from "@/src/modules/verification/domain/verification-authorization";
import { canManageVideo } from "@/src/modules/video/domain/video-authorization";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

/** A staff principal holding exactly one scope — the shape an admin actually gets. */
function scoped(sub: string, scope: StaffScope): AccessClaims {
  return staffClaims(sub, "admin", [scope]);
}

const owner = staffClaims("u-owner", "owner", []);
const scholar = memberClaims("u-scholar", ["scholar"]);
const learner = memberClaims("u-learner", ["learner"]);

describe("each predicate answers only to its own scope (spec §6.1)", () => {
  it("maps finance to the revenue ledger and the payout queue", () => {
    expect(canManagePayments(scoped("u-fin", "finance"))).toBe(true);
    expect(canManagePayments(owner)).toBe(true);
    expect(canManagePayments(scoped("u-mod", "moderation"))).toBe(false);
    expect(canManagePayments(scholar)).toBe(false);

    expect(canManagePayouts(scoped("u-fin", "finance"))).toBe(true);
    expect(canManagePayouts(owner)).toBe(true);
    // Adjudicating the queue is not the same grant as managing the ledger's siblings.
    expect(canManagePayouts(scoped("u-tasks", "task-manager"))).toBe(false);
  });

  it("lets a member scholar request a payout, and a finance holder on their behalf", () => {
    expect(canRequestPayout(scholar)).toBe(true);
    expect(canRequestPayout(scoped("u-fin", "finance"))).toBe(true);
    expect(canRequestPayout(learner)).toBe(false);
    expect(canRequestPayout(owner)).toBe(true);
  });

  it("maps the six single-area scopes", () => {
    expect(canReview(scoped("u-v", "scholar-review"))).toBe(true);
    expect(canReview(scoped("u-v", "content-review"))).toBe(false);
    expect(canReview(owner)).toBe(true);

    expect(canManageCommunications(scoped("u-c", "communications"))).toBe(true);
    expect(canManageCommunications(scoped("u-c", "finance"))).toBe(false);

    // A video production is media, so the video studio answers to media-manager (Task 12's nav map).
    expect(canManageVideo(scoped("u-vid", "media-manager"))).toBe(true);
    expect(canManageVideo(scoped("u-vid", "communications"))).toBe(false);

    expect(canManageCalendar(scoped("u-cal", "task-manager"))).toBe(true);
    expect(canManageCalendar(scoped("u-cal", "settings-admin"))).toBe(false);

    expect(canReadContentAudit(scoped("u-au", "audit-viewer"))).toBe(true);
    expect(canReadContentAudit(scoped("u-au", "analytics-viewer"))).toBe(false);

    expect(canCurate(scoped("u-cur", "curriculum-editor"))).toBe(true);
    expect(canCurate(scoped("u-cur", "content-review"))).toBe(false);
  });
});

describe("the community split — reading is not removing (spec §6.1)", () => {
  it("reads as a community-manager and moderates as a moderator", () => {
    expect(canManageCommunity(scoped("u-cm", "community-manager"))).toBe(true);
    expect(canManageCommunity(scoped("u-mod", "moderation"))).toBe(false);

    expect(canModerateCommunity(scoped("u-mod", "moderation"))).toBe(true);
    // §6.1: community-manager carries "no takedown authority".
    expect(canModerateCommunity(scoped("u-cm", "community-manager"))).toBe(false);

    expect(canManageCommunity(owner)).toBe(true);
    expect(canModerateCommunity(owner)).toBe(true);
  });
});

describe("the sessions module follows D5", () => {
  it("hosts only as a member scholar, and oversees as a community-manager", () => {
    expect(canHostSession(scholar)).toBe(true);
    expect(canHostSession(learner)).toBe(false);
    // Staff are never hosts (D5), exactly as they are never authors.
    expect(canHostSession(owner)).toBe(false);
    expect(canHostSession(scoped("u-cm", "community-manager"))).toBe(false);

    expect(canManageSessions(scoped("u-cm", "community-manager"))).toBe(true);
    expect(canManageSessions(owner)).toBe(true);
    expect(canManageSessions(scholar)).toBe(false);
  });
});

describe("no converted predicate answers to the member audience (spec §7's additive window)", () => {
  const predicates: readonly [string, (claims: AccessClaims) => boolean][] = [
    ["canManagePayments", canManagePayments],
    ["canManagePayouts", canManagePayouts],
    ["canReview", canReview],
    ["canManageCommunications", canManageCommunications],
    ["canManageVideo", canManageVideo],
    ["canManageCalendar", canManageCalendar],
    ["canReadContentAudit", canReadContentAudit],
    ["canManageCommunity", canManageCommunity],
    ["canModerateCommunity", canModerateCommunity],
    ["canCurate", canCurate],
    ["canManageSessions", canManageSessions],
  ];

  for (const [name, predicate] of predicates) {
    it(`${name} refuses a member whose roles still read "admin"`, () => {
      // During the additive deploy window a member token minted by the old build still carries
      // `roles: ["admin"]`. The audience is what decides, and it says member (spec §7, §6.5).
      const legacy = {
        sub: "u-legacy",
        sessionId: "s-legacy",
        emailVerified: true,
        aud: "member",
        roles: ["scholar", "admin", "super_admin"],
        type: "access",
      } as unknown as AccessClaims;

      expect(predicate(legacy)).toBe(false);
      expect(isStaff(legacy)).toBe(false);
    });
  }
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/scoped-staff-predicates.test.ts
```

Expected: the suite fails to compile. Every predicate still has the signature
`(roles: readonly UserRole[]) => boolean`, so passing an `AccessClaims` is a type error, and
`canManageCommunity` / `canModerateCommunity` / `canManageSessions` do not exist. That is the
expected red.

### Step 3a: the ten domain predicates

Patterned exactly on Task 13's `content-authorization.ts`: drop the `*_ROLES` constants, drop the
`UserRole` import, and take the claims.

**File (1 of 10):** `src/modules/payments/domain/payment-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `finance` may manage the revenue ledger: list entries, record them, or settle
 * them (spec §6.1, `payments-slice.md` §7). The owner holds every scope implicitly (`hasScope`).
 */
export function canManagePayments(claims: AccessClaims): boolean {
  return hasScope(claims, "finance");
}
```

**File (2 of 10):** `src/modules/payouts/domain/payout-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * A payout request is a member scholar's own withdrawal, so it is open to scholars themselves and
 * to a holder of `finance` (who may open one on a member's behalf — spec §6.1). Staff are never
 * scholars (D5), which is why the two arms are spelled out rather than folded into one predicate.
 */
export function canRequestPayout(claims: AccessClaims): boolean {
  return (claims.aud === "member" && claims.roles.includes("scholar")) || hasScope(claims, "finance");
}

/**
 * Adjudicating the payout queue — approving, paying, or rejecting a request — is the `finance`
 * power, and it is deliberately a different grant from requesting one (spec §6.1).
 */
export function canManagePayouts(claims: AccessClaims): boolean {
  return hasScope(claims, "finance");
}
```

**File (3 of 10):** `src/modules/verification/domain/verification-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/** Only a holder of `scholar-review` may list, read, or decide applications (spec §6.1). */
export function canReview(claims: AccessClaims): boolean {
  return hasScope(claims, "scholar-review");
}
```

**File (4 of 10):** `src/modules/communications/domain/announcement-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `communications` may manage announcements: list them, compose them, or publish
 * them (spec §6.1, `broadcast-center-slice.md` §7).
 */
export function canManageCommunications(claims: AccessClaims): boolean {
  return hasScope(claims, "communications");
}
```

**File (5 of 10):** `src/modules/video/domain/video-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `media-manager` may manage video productions. There is no `video` scope: Task
 * 12's `CONSOLE_NAV_SCOPES` maps the whole Video Studio area to `media-manager`, because a
 * production is media (spec §6.1).
 */
export function canManageVideo(claims: AccessClaims): boolean {
  return hasScope(claims, "media-manager");
}
```

**File (6 of 10):** `src/modules/operational-calendar/domain/calendar-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Managing the operational calendar — listing events, creating them, recording preparation actions —
 * is the `task-manager` power: §6.1 lists "the operational calendar" under that scope. The
 * readiness *view* deliberately takes no scope at all; it is a read-only summary that two console
 * pages of different areas render.
 */
export function canManageCalendar(claims: AccessClaims): boolean {
  return hasScope(claims, "task-manager");
}
```

**File (7 of 10):** `src/modules/audit/domain/audit-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Reading the content-audit ledger is the `audit-viewer` power — a read-only scope, because the
 * ledger exposes who acted on which content and why (spec §6.1).
 */
export function canReadContentAudit(claims: AccessClaims): boolean {
  return hasScope(claims, "audit-viewer");
}
```

**File (8 of 10):** `src/modules/community/domain/community-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Reading the community as staff — the moderation queue and a thread with its hidden replies — is
 * `community-manager` (spec §6.1: "Community spaces and threads"). Membership posting stays
 * role-free; this only widens *visibility*, never removes anything.
 */
export function canManageCommunity(claims: AccessClaims): boolean {
  return hasScope(claims, "community-manager");
}

/**
 * Hiding, restoring or locking a post, and triaging the report queue, is the `moderation` power.
 * §6.1 gives `community-manager` "no takedown authority", so the two are deliberately different
 * grants: an admin who may read the community is not thereby an admin who may remove from it — the
 * same distinction Task 13 drew between `content-review` and `moderation` (spec §5.4 row 3).
 */
export function canModerateCommunity(claims: AccessClaims): boolean {
  return hasScope(claims, "moderation");
}
```

**File (9 of 10):** `src/modules/curriculum/domain/curriculum-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `curriculum-editor` may curate the syllabus: list units, create them, or advance
 * their status (spec §6.1, `curriculum-slice.md` §7).
 */
export function canCurate(claims: AccessClaims): boolean {
  return hasScope(claims, "curriculum-editor");
}
```

**File (10 of 10):** `src/modules/sessions/domain/session-authorization.ts` — the whole file

```ts
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Hosting a journal-club session is a member scholar's power, exactly as authoring is (D5): a staff
 * principal is never a host, which keeps "who may run a session" a verified-member power
 * (`journal-club-sessions-slice.md` §5, §7).
 */
export function canHostSession(claims: AccessClaims): boolean {
  return claims.aud === "member" && claims.roles.includes("scholar");
}

/**
 * Staff oversight of somebody else's session — editing or cancelling it — is the
 * `community-manager` power. Journal club is community programming, and pinning it here keeps
 * `moderation` exactly the takedown scope of §5.4 rather than letting it grow to cover every
 * member-owned resource.
 */
export function canManageSessions(claims: AccessClaims): boolean {
  return hasScope(claims, "community-manager");
}
```

### Step 3b: the twelve actor types

Each actor is `{ id, roles }` today; each gains a required `claims`. **Keep `roles`** — every actor
is built by a composition root that already reads `session.user.roles`, and Task 17 is the task that
retires the field.

The shared shape, applied to all twelve:

```ts
/**
 * The acting user, passed into <module> use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type <XActor> = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};
```

**The twelve definitions and their `file:line` anchors:**

- `src/modules/payments/domain/payment-types.ts:47` — `PaymentActor`
- `src/modules/payouts/domain/payout-types.ts:44` — `PayoutActor`
- `src/modules/verification/domain/verification-types.ts:48` — `VerificationActor`
- `src/modules/communications/domain/announcement-types.ts:54` — `AnnouncementActor`
- `src/modules/video/domain/video-types.ts:49` — `VideoActor`
- `src/modules/operational-calendar/domain/calendar-types.ts:73` — `OperationalCalendarActor`
- `src/modules/audit/domain/audit-types.ts:54` — `AuditActor`
- `src/modules/community/domain/community-types.ts:120` — `CommunityActor`
- `src/modules/curriculum/domain/curriculum-types.ts:50` — `CurriculumActor`
- `src/modules/sessions/domain/session-types.ts:56` — `SessionActor`

Two are shaped differently and get the same treatment with their own field types kept:

```ts
// src/modules/tasks/domain/task-types.ts:7 — `roles` is `readonly string[]`, not `UserRole[]`.
export type TaskActor = {
  id: string;
  roles: readonly string[];
  claims: AccessClaims;
};
```

```ts
// src/modules/membership/domain/membership-types.ts:64 — `roles` is optional today and only
// `requireAdmin` reads it; it stays optional so `{ id, claims }` also satisfies the type.
export type MembershipActor = { id: string; roles?: readonly string[]; claims: AccessClaims };
```

Every one of the twelve needs `AccessClaims` added to its identity import at the top of the file
(`import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";` — the
identity import line already exists in all twelve).

Two actor types are deliberately **not** touched, and getting this wrong is the easy mistake here:
`SettingsActor` ([settings-types.ts:43](file:///c:/Users/USER/New%20folder/src/modules/settings/domain/settings-types.ts#L43))
carries member *preferences* and has no role guard anywhere in
[settings-service.ts](file:///c:/Users/USER/New%20folder/src/modules/settings/application/settings-service.ts),
so `app/settings-session.ts` keeps returning `actor: { id, roles }` and exposes `claims` beside it —
which is exactly what Task 12 already wrote. And `MembershipActorContext`
([app/api/membership/membership-actor.ts:20](file:///c:/Users/USER/New%20folder/app/api/membership/membership-actor.ts))
is a **different type** (`{ id, displayName, email, phoneNumber? }`, no roles) consumed by the
checkout routes; it must not be confused with `MembershipActor`.

### Step 3c: the thirteen service guard sites

**File (1 of 13):** `src/modules/payments/application/payment-service.ts`

Both `requirePaymentManager` (L39) and the inline check in `listScholarEarnings` (L68) lose their
`roles` argument:

```ts
/**
 * Ledger administration is the `finance` power. The endpoints and pages still gate on it, but the
 * service re-checks it so no use case can be reached without it (spec §6.1, `payments-slice.md` §7).
 */
function requirePaymentManager(actor: PaymentActor): void {
  if (!canManagePayments(actor.claims)) {
    throw new PaymentError("Only a finance operator can manage the revenue ledger.", "PAYMENT_FORBIDDEN", 403);
  }
}
```

and at L67–68:

```ts
export async function listScholarEarnings(actor: PaymentActor, scholarId: string): Promise<RevenueEntry[]> {
  if (actor.id !== scholarId && !canManagePayments(actor.claims)) {
    throw new PaymentError("You can only view your own earnings.", "PAYMENT_FORBIDDEN", 403);
  }
```

**File (2 of 13):** `src/modules/payouts/application/payout-service.ts` — both helpers, and the third
call site inside `listPayoutRequests`, which reads them in order:

```ts
/** A request is a member scholar's own withdrawal, or a finance operator acting on their behalf. */
function requirePayoutRequester(actor: PayoutActor): void {
  if (!canRequestPayout(actor.claims)) {
    throw new PayoutError("Only scholars and finance operators can request a payout.", "PAYOUT_FORBIDDEN", 403);
  }
}

/** Adjudicating the queue is the `finance` power, separate from requesting one (spec §6.1). */
function requirePayoutManager(actor: PayoutActor): void {
  if (!canManagePayouts(actor.claims)) {
    throw new PayoutError("Only a finance operator can manage payout requests.", "PAYOUT_FORBIDDEN", 403);
  }
}
```

`listPayoutRequests` keeps its exact cascade — only the argument changes:
`if (canManagePayouts(actor.claims)) { … }` then `if (canRequestPayout(actor.claims)) { … }`.

**File (3 of 13):** `src/modules/verification/application/verification-service.ts` — `assertCanReview` (L33)

```ts
function assertCanReview(actor: VerificationActor) {
  if (!canReview(actor.claims)) {
    throw new VerificationError("Only a scholar reviewer can review applications.", "VERIFICATION_FORBIDDEN", 403);
  }
}
```

**File (4 of 13):** `src/modules/communications/application/announcement-service.ts` — `requireAnnouncementManager` (L40)

```ts
function requireAnnouncementManager(actor: AnnouncementActor): void {
  if (!canManageCommunications(actor.claims)) {
    throw new CommunicationsError(
      "Only a communications operator can manage announcements.",
      "COMMUNICATIONS_FORBIDDEN",
      403,
    );
  }
}
```

**File (5 of 13):** `src/modules/video/application/video-service.ts` — `requireVideoManager` (L39)

```ts
function requireVideoManager(actor: VideoActor): void {
  if (!canManageVideo(actor.claims)) {
    throw new VideoError("Only a media manager can manage video productions.", "VIDEO_FORBIDDEN", 403);
  }
}
```

**File (6 of 13):** `src/modules/operational-calendar/application/calendar-service.ts` — `requireManager` (L40)

```ts
function requireManager(actor: OperationalCalendarActor): void {
  if (!canManageCalendar(actor.claims)) {
    throw new OperationalCalendarError(
      "Only a task manager can manage the operational calendar.",
      "CALENDAR_FORBIDDEN",
      403,
    );
  }
}
```

`getReadinessView` (L102) is **not** touched — it has no guard today and gains none (see the
opening prose).

**File (7 of 13):** `src/modules/audit/application/audit-service.ts` — the inline check at L87

```ts
  if (!canReadContentAudit(actor.claims)) {
    throw new AuditError(
      "Only an audit reader may read the content audit trail.",
      "AUDIT_FORBIDDEN",
      403,
    );
  }
```

**File (8 of 13):** `src/modules/community/application/community-service.ts` — the split

The single `assertCanModerate` (L228) becomes two helpers:

```ts
function assertCanManageCommunity(actor: CommunityActor) {
  if (!canManageCommunity(actor.claims)) {
    throw new CommunityError(
      "Only a community manager can read the moderation queue.",
      "COMMUNITY_FORBIDDEN",
      403,
    );
  }
}

function assertCanModerateCommunity(actor: CommunityActor) {
  if (!canModerateCommunity(actor.claims)) {
    throw new CommunityError(
      "Only a moderator can change community content.",
      "COMMUNITY_FORBIDDEN",
      403,
    );
  }
}
```

Then the six call sites, three to each. `listModerationQueue` (L239→L243) and `getModerationThread`
(L254→L255) take **`assertCanManageCommunity`**; `moderateThread` (L283→L288), `moderateReply`
(L321→L326), `listModerationReports` (L415→L419) and `resolveReport` (L463→L468) take
**`assertCanModerateCommunity`**. Change the import at the top from `canModerate` to
`{ canManageCommunity, canModerateCommunity }`. The doc comments on the six functions change with
them — "Administrators only" becomes "A community manager only" on the two reads and "A moderator
only" on the four mutations, and L238's "newest threads, hidden ones included" stays.

**File (9 of 13):** `src/modules/curriculum/application/curriculum-service.ts` — `requireCurator` (L54)

```ts
function requireCurator(actor: CurriculumActor): void {
  if (!canCurate(actor.claims)) {
    throw new CurriculumError("Only a curriculum editor can curate the curriculum.", "CURRICULUM_FORBIDDEN", 403);
  }
}
```

**File (10 of 13):** `src/modules/sessions/application/session-service.ts` — both helpers

```ts
function assertCanHost(actor: SessionActor) {
  if (!canHostSession(actor.claims)) {
    throw new SessionError(
      "You do not have permission to schedule a journal-club session.",
      "SESSION_FORBIDDEN",
      403,
    );
  }
}

/**
 * Only the session's host or a community manager may edit or cancel it — the raw
 * `roles.includes("admin")` this helper used to carry is now the `canManageSessions` predicate, so
 * the rule holds for every caller and not only the route (`journal-club-sessions-slice.md` §7).
 */
function assertCanManage(actor: SessionActor, session: JournalClubSession) {
  if (session.hostId !== actor.id && !canManageSessions(actor.claims)) {
    throw new SessionError(
      "Only the host or a community manager can change this session.",
      "SESSION_FORBIDDEN",
      403,
    );
  }
}
```

Change the import to `{ canHostSession, canManageSessions }`. `assertCanHost` is still called by
`createSession` (L78) and `assertCanManage` by `updateSession` (L156) and `cancelSession` (L225) —
those three lines are unchanged.

**File (11 of 13):** `src/modules/membership/application/membership-service.ts` — `requireAdmin` (L332)

```ts
/** Guards the membership-operator surfaces (`membership-admin`, spec §6.1). */
function requireAdmin(actor: MembershipActor): void {
  if (!hasScope(actor.claims, "membership-admin")) {
    throw new MembershipError("Membership administration is required.", "MEMBERSHIP_FORBIDDEN", 403);
  }
}
```

Its two callers — `listMembershipPayments` (L346) and `refundMembershipPayment` (L365) — are
unchanged. Add the `hasScope` import; the module has no other role check.

**File (12 of 13):** `src/modules/tasks/application/task-service.ts` — `assertAdmin` (L9)

```ts
function assertAdmin(actor: TaskActor) {
  if (!hasScope(actor.claims, "task-manager")) {
    throw new TaskError("Only a task manager can manage operational tasks.", "TASK_FORBIDDEN", 403);
  }
}
```

Its four callers — `listAdminTasks` L32, `createAdminTask` L37, `updateAdminTask` L60,
`deleteAdminTask` L87 — are unchanged. Add the `hasScope` import. The helper's name stays; only its
message and its body move.

**File (13 of 13):** `src/modules/identity/application/auth-service.ts` — the seven guards Task 8 left
behind.

Task 8 rewrote L751 (`beginAdminSignIn` dispatch) and deleted the `admin`/`super_admin` branches
from `grantUserRole`/`revokeUserRole`; Task 9 rewrote the session cap at L370. What remains are seven
`roles.includes("admin")` reads — the guards at L984 (`listAdminAudit`), L1031 (`grantUserRole`),
L1081 (`revokeUserRole`), L1192 (`listMembers`), L1742 (`listMemberRecipients`) and L1756
(`listScholarRecipients`), each of whose actor types also gains `claims`. Replace them as follows
(the actor parameter type in each signature loses nothing — it gains one field):

```ts
// listAdminAudit — L980–986
export async function listAdminAudit(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
  options?: ListAdminAuditOptions,
): Promise<AdminAuditRecord[]> {
  if (!hasScope(actor.claims, "audit-viewer")) {
    throw new AuthError("Audit access required.", "AUTH_FORBIDDEN", 403);
  }
```

```ts
// grantUserRole — L1026–1036. The `super_admin` branch is gone (Task 8); the audience is the rule.
export async function grantUserRole(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
  userId: string,
  role: UserRole,
): Promise<UserProfile> {
  if (!isStaff(actor.claims)) {
    throw new AuthError("Only staff can grant roles.", "AUTH_FORBIDDEN", 403);
  }
```

```ts
// revokeUserRole — L1076–1084, the same first guard, the `role === "learner"` check below it kept.
  if (!isStaff(actor.claims)) {
    throw new AuthError("Only staff can revoke roles.", "AUTH_FORBIDDEN", 403);
  }
```

```ts
// listMembers — L1191–1194: the console's shared member-roster read (five pages of five different
// areas call it), so it is the staff audience and not a named scope.
export async function listMembers(
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
): Promise<MemberRosterEntry[]> {
  if (!isStaff(actor.claims)) {
    throw new AuthError("Only staff can list members.", "AUTH_FORBIDDEN", 403);
  }
```

```ts
// listMemberRecipients — L1741–1745 and listScholarRecipients — L1755–1758: the broadcast audience,
// so `communications` (spec §6.1).
  if (!hasScope(actor.claims, "communications")) {
    throw new AuthError("Communications access required.", "AUTH_FORBIDDEN", 403);
  }
```

Add `isStaff` and `hasScope` to the existing identity-domain import block at the top, and
`AccessClaims` to the `auth-types` import.

### Step 3d: the actor roots, the four session helpers and the seven API routes

**The eight actor roots** each end `return { id: session.user.id, roles: session.user.roles };`. After
Task 12 the session carries `claims`, so each becomes:

```ts
  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
```

- `app/api/payments/payment-actor.ts:22` (`resolvePaymentActor`)
- `app/api/payouts/payout-actor.ts:22` (`resolvePayoutActor`)
- `app/api/verification/verification-actor.ts:21` (`resolveVerificationActor`)
- `app/api/communications/communications-actor.ts:22` (`resolveCommunicationsActor`)
- `app/api/video/video-actor.ts:22` (`resolveVideoActor`)
- `app/api/operational-calendar/calendar-actor.ts:22` (`resolveOperationalCalendarActor`)
- `app/api/curriculum/curriculum-actor.ts:22` (`resolveCurriculumActor`)
- `app/api/sessions/session-actor.ts:21` (`resolveSessionActor`)

`app/api/settings/settings-actor.ts:21` is **not** in this list: `SettingsActor` gains no `claims`
(Step 3b), so its return statement is unchanged.

**The four session helpers** are the same one-line change inside the `{ ...session, actor: { … } }`
object, because each viewer spreads `...session` and then re-builds the actor:

- `app/community-session.ts:31` — `actor: { id: session.user.id, roles: session.user.roles, claims: session.claims }`
- `app/curriculum-session.ts:31` — the same
- `app/verification-session.ts:31` — the same
- `app/sessions-session.ts:31` — the same

`feedback-session.ts`, `library-session.ts`, `profile-session.ts` and `settings-session.ts` are
**not** touched — their actors (`FeedbackActor`, `LibraryActor`, `SettingsActor`) gain no `claims`,
because none of their modules carries a staff predicate.

Because `CommunityActor` now requires `claims`, the `(site)` thread page's use of it is what finally
makes the dead moderator branch visible (Step 3e).

**The seven API routes.** Five carry an inline `{ id, roles }` literal that must carry `claims`; one
carries an inline role check; one passes a verification actor straight through.

- `app/api/admin/tasks/route.ts:25` — `resolveActor` returns
  `{ id: session.user.id, roles: session.user.roles, claims: session.claims }`
- `app/api/admin/content-audit/route.ts:35–42` — `listContentAudit({ id: session.user.id, roles: session.user.roles, claims: session.claims }, { entityType, entityId, limit })`
- `app/api/admin/audit/route.ts:28` — `listAdminAudit({ id: session.user.id, roles: session.user.roles, claims: session.claims })`
- `app/api/admin/membership-payments/[id]/refund/route.ts:37–45` — `refundMembershipPayment({ id: session.user.id, roles: session.user.roles, claims: session.claims }, id, { … })`
- `app/api/admin/users/[id]/roles/route.ts:56` and `:94` — the same literal on both `grantUserRole` and `revokeUserRole`
- `app/api/verification/applications/[id]/route.ts:42` — `grantUserRole({ id: actor.id, roles: actor.roles, claims: actor.claims }, application.applicantId, "scholar")`; `actor` is the `VerificationActor` that `resolveVerificationActor` now builds with claims
- `app/api/metrics/route.ts` L28–40 — the inline check collapses. `let roles: string[]` and
  `roles = session.user.roles` go; the guard becomes

```ts
    const session = await getSessionFromAccessToken(accessToken);

    if (!hasScope(session.claims, "analytics-viewer")) {
      return NextResponse.json({ error: "Analytics access is required." }, { status: 403 });
    }
```

  Add the `hasScope` import. The route's `session.user.id` reads below it are unchanged.

### Step 3e: the console pages

Every page in `app/(staff)/admin-console/**` currently opens with the same two lines:

```tsx
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }
```

They become a two-branch guard — a missing session still goes to the member sign-in with a `next`
back-reference, while **a signed-in staff member who lacks the area's scope goes to the console
root**, which every staff member may open:

```tsx
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!<predicate>(viewer.claims)) {
    redirect("/admin-console");
  }
```

The predicate per page, and the actor changes that travel with it:

| Page | Predicate | Actor change |
|---|---|---|
| `page.tsx` (overview) | **none** — any staff (Task 12's layout) | see below |
| `analytics/page.tsx` | `hasScope(…, "analytics-viewer")` | see below |
| `users/page.tsx` | `isOwner(…)` | `listMembers({ …, claims: viewer.claims })` |
| `permissions/page.tsx` | `isOwner(…)` | `listMembers({ …, claims: viewer.claims })` |
| `scholars/page.tsx`, `scholars/[id]/page.tsx` | `hasScope(…, "scholar-review")` | every `{ id, roles }` gains `claims` |
| `community/page.tsx`, `community/[id]/page.tsx` | `canManageCommunity(viewer.claims)` | see below |
| `community/reports/page.tsx` | `canModerateCommunity(viewer.claims)` | see below |
| `curriculum/page.tsx` | `hasScope(…, "curriculum-editor")` | every `{ id, roles }` gains `claims` |
| `video/page.tsx` | `hasScope(…, "media-manager")` | every `{ id, roles }` gains `claims` |
| `payments/page.tsx` | `hasScope(…, "finance")` | the shared `actor` gains `claims` |
| `membership-payments/page.tsx` | `hasScope(…, "membership-admin")` | the literal gains `claims` |
| `communications/page.tsx` | `hasScope(…, "communications")` | every `{ id, roles }` gains `claims` |
| `tasks/page.tsx` | `hasScope(…, "task-manager")` | the shared `actor` gains `claims` |
| `settings/page.tsx` | `hasScope(…, "settings-admin")` | `getReadinessView` is unguarded; no actor change |

Five pages that Tasks 13 and 14 already converted — `content/page.tsx`, `content/[id]/page.tsx`,
`episodes/page.tsx`, `upload/page.tsx`, `upload/[id]/page.tsx`, `ai/page.tsx` — keep the
`canAuthor`-era guards those tasks wrote; do not re-edit them.

**File:** `app/(staff)/admin-console/page.tsx` — the overview, the one page every staff member opens

Its guard becomes a plain `if (!viewer) redirect(…)` (Task 12's layout already refuses non-staff), and
its nine-call `Promise.all` becomes scope-conditional so a partially-scoped admin sees a partial
console instead of a 403:

```tsx
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  // Every staff member reaches this page, so each section is fetched only when its own predicate
  // holds — otherwise the whole Promise.all would reject and the console would 500 for a scoped
  // admin (spec §8: an admin with zero scopes lands on an empty console, not an error).
  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const can = {
    scholarReview: hasScope(viewer.claims, "scholar-review"),
    contentReview: hasScope(viewer.claims, "content-review"),
    moderation: hasScope(viewer.claims, "moderation"),
    media: hasScope(viewer.claims, "media-manager"),
    finance: hasScope(viewer.claims, "finance"),
    tasks: hasScope(viewer.claims, "task-manager"),
  };

  const [members, applications, items, reports, batches, entries, tasks, readiness] = await Promise.all([
    listMembers(actor),
    can.scholarReview ? listApplicationsForReview(actor) : Promise.resolve([]),
    can.contentReview ? listItemsForReview(actor) : Promise.resolve([]),
    can.moderation ? listModerationReports(actor, { status: "open" }) : Promise.resolve([]),
    can.media ? listBatches(actor) : Promise.resolve([]),
    can.finance ? listRevenueEntries(actor) : Promise.resolve([]),
    can.tasks ? listAdminTasks(actor) : Promise.resolve([]),
    getReadinessView(actor),
  ]);
```

`listMembers` is unconditional because its rule is `isStaff` (Step 3c) and this page is already past
the staff gate. The `members.filter((m) => m.roles.includes("scholar"))` on the presentational side is
a **data** filter over member rows, not a principal check — leave it.

**File:** `app/(staff)/admin-console/analytics/page.tsx`

The same treatment for its five-call `Promise.all` — the area scope is `analytics-viewer`, but two of
its inputs belong to `content-review` and `scholar-review`, so they are conditioned rather than
guarded away:

```tsx
  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "analytics-viewer")) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [items, categories, applications, metrics, qoe] = await Promise.all([
    hasScope(viewer.claims, "content-review") ? listItemsForReview(actor) : Promise.resolve([]),
    listDistinctCategories(),
    hasScope(viewer.claims, "scholar-review") ? listApplicationsForReview(actor) : Promise.resolve([]),
    buildActivationMetrics(window),
    buildQoeMetrics(window),
  ]);
```

**Files:** the three community pages — the `moderation`/`community-manager` split made visible

```tsx
// app/(staff)/admin-console/community/page.tsx — reads the queue, so a community-manager may open it.
  if (!canManageCommunity(viewer.claims)) {
    redirect("/admin-console");
  }
```

```tsx
// app/(staff)/admin-console/community/reports/page.tsx — the report queue is moderation's (spec
// §6.1: "resolve moderation reports"), so a community-manager is sent back to the console root.
  if (!canModerateCommunity(viewer.claims)) {
    redirect("/admin-console");
  }
```

`community/[id]/page.tsx` is the page where the split shows *inside* one screen: it has **two** guards
(L30 in `generateMetadata`, L56 in the page) and **two** `getModerationThread` calls (L35–38,
L60–62). Both guards become `canManageCommunity(viewer.claims)` — reading a thread is the
community-manager's — and the presentational screen's moderation actions keep working only for a
moderator, so pass the capability down:

```tsx
  const canModerate = canModerateCommunity(viewer.claims);
```

and thread it to the screen as its existing moderation-affordance prop. A `community-manager` without
`moderation` therefore *reads* the thread and sees no hide/restore/lock controls; the service would
refuse them anyway (`assertCanModerateCommunity`), which is the ADR-011 service layer doing its job.

**File:** `app/(site)/[locale]/community/[id]/page.tsx`

The one `(site)` consumer of a community predicate, and the one the edge gate makes unreachable: L6's
`canModerate` import and L123's `const moderator = viewer ? canModerate(viewer.user.roles) : false;`
both go, and L132 becomes `moderator={false}` with a comment recording why:

```tsx
        {/* Staff never reach a member route (Task 11's edge gate), so no viewer of this page can
            moderate. The console keeps the real moderation surface (spec §6.1). */}
        moderator={false}
```

**File:** `app/(staff)/admin-console/layout.tsx`

Unchanged by this task — Task 12's version already gates on `isStaff` and filters `nav`. It is listed
here only so the implementer does not re-add a page-level `roles.includes("admin")` to it.

**File:** the two `scholar-os` pages this task still owns

- `app/(staff)/scholar-os/wallet/page.tsx` L38–40 — the actor literal gains `claims` and both
  predicates take them:
  ```tsx
  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const isAdmin = canManagePayouts(viewer.claims);
  const canRequest = canRequestPayout(viewer.claims);
  ```
  Because Task 13 already made the L34 gate `canAuthor(viewer.claims)` and `canAuthor` is
  member-only, `isAdmin` is now always `false`: a scholar always sees their own ledger and their own
  withdrawal requests. Keep the branch — it is the honest expression of the rule, and the console's
  `/payments` and `/membership-payments` pages are where a finance operator works.
- `app/(staff)/scholar-os/permissions/page.tsx` L31 — `getMyApplication({ id: viewer.user.id, roles:
  viewer.user.roles, claims: viewer.claims })`.

`scholar-os/repository/page.tsx`, `revenue/page.tsx`, `analytics/page.tsx` and `creator-studio/page.tsx`
are **not** touched — Task 13 completed them (it collapsed the two now-dead `isAdmin` branches and
added `claims` to the actor variables), and Task 14 converted the episode actor they pass.

### Step 3f: the tests

**The seventeen suites that construct an actor fixture.** Every one follows the same shape: the
typed `admin`/`member`/`other` constants gain staff/member split. Reuse Task 14's bridging helper —
copy `claimsFor(sub, roles)` from `tests/unit/episode-media-scope-and-trash.test.ts` (Task 14 wrote
it at L7460–7476) into each file that lacks one, or give each fixture its claims literally.

- `tests/unit/community.test.ts` L41–43 — `member`/`other` stay members; `admin` becomes
  `{ id, roles: [], claims: staffClaims("u-admin", "admin", ["community-manager", "moderation"]) }`,
  because the suite exercises both the queue read and the hide/restore/lock actions. `canModerate`
  assertions become `canManageCommunity`/`canModerateCommunity`.
- `tests/unit/community-ranking.test.ts` L22–23, `tests/unit/thread-saves.test.ts` L21–22 — member
  fixtures only; they need `claims` on the actor and nothing else.
- `tests/unit/curriculum.test.ts` L18–19 and `tests/unit/learning-path.test.ts` L11,
  `tests/integration/learning-page.test.tsx` L31 — `admin` becomes staff with `["curriculum-editor"]`.
  `learning-path` and `learning-page` read the public catalogue, so if either goes red a predicate
  leaked past the actor.
- `tests/unit/payments.test.ts` L18–19 — `admin` staff with `["finance"]`.
- `tests/unit/payouts.test.ts` L11–14 — `admin` staff with `["finance"]`; `scholar`/`other`/`learner`
  stay members.
- `tests/integration/member-profile-pages.test.tsx` L335 — the `applicant` `VerificationActor` gains
  `claims` as a member.
- `tests/unit/scholar-verification.test.ts` L24–26 and L345/L383 — `admin` and the `superAdmin`
  become staff (`staffTier: "admin"` and `"owner"` respectively) with `["scholar-review"]`; the L90
  inline `getMyApplication({ id: "someone-else", roles: ["learner"] })` and the L273/L295/L297
  `grantUserRole` sites each gain `claims` — `grantUserRole`'s actor is now `isStaff`, so those two
  callers need a **staff** claim set, not a scholar's.
- `tests/unit/sessions.test.ts` L26–29 — `host`/`other` stay member scholars, `admin` becomes staff
  with `["community-manager"]`, `learner` stays a member. L251's
  `getSessionDetail({ id: "u-anon", roles: [] }, …)` gains a member claim set with `roles: []`.
- `tests/unit/video.test.ts` L18–19, `tests/unit/communications.test.ts` L18–19 — `admin` staff with
  `["media-manager"]` and `["communications"]` respectively.
- `tests/unit/tasks.test.ts` L12–13 — `admin` is untyped here, so TypeScript infers it; it must be
  annotated with `claims: staffClaims(…, ["task-manager"])` for the guard to pass.
- `tests/unit/membership-service.test.ts` L356 — `ADMIN` gains staff claims with
  `["membership-admin"]`.
- `tests/unit/settings.test.ts` L11/L17–18 — `SettingsActor` gains **no** `claims` (Step 3b), so this
  suite is listed only to confirm it must stay untouched. If it fails to compile, a predicate has
  been added to `SettingsActor` by mistake.

**The two integration suites that will break.**

- `tests/integration/admin-console-screens.test.tsx` — its "renders all 11 Admin Console screens for
  an authenticated administrator" case, and every anonymous/`scholar` `NEXT_REDIRECT` case, still
  hold; but the administrator fixture must now be **staff with the union of the scopes the twelve
  pages guard on**, or each page will `redirect("/admin-console")` instead of rendering. Provision it
  through Task 8's staff path —
  `provisionUser({ …, roles: [], accountKind: "staff", staffTier: "admin" })` followed by a scope
  grant covering `analytics-viewer`, `content-review`, `scholar-review`, `moderation`,
  `community-manager`, `media-manager`, `curriculum-editor`, `finance`, `membership-admin`,
  `communications`, `task-manager`, `settings-admin` and `audit-viewer` — and add one negative case:
  a staff member with **zero** scopes renders the console root (the overview) and is redirected away
  from `/admin-console/settings`.
- `tests/integration/admin-tasks-and-roles-routes.test.ts` — L29/L37/L83/L91/L126/L134/L142 provision
  `["learner"]`, `["admin"]` and `["admin","super_admin"]`. With `grantUserRole`/`revokeUserRole` now
  guarded by `isStaff` and the `super_admin` branch deleted by Task 8, the `["admin","super_admin"]`
  fixtures become staff actors with a `claims` set, and the L121/L172–174 assertions that expect
  `user.roles` to contain `"super_admin"` must be rewritten to the member values that survive —
  Task 8's own `### Files` already lists this file, so check whether it was updated there before
  duplicating the work.
- `tests/integration/metrics-route.test.ts` — the mock of `getSessionFromAccessToken` returns
  `{ user, sessionId }` and must now also return `claims`; `"admin-token"` becomes a staff claim set
  holding `["analytics-viewer"]`, and the member token gains a member claim set.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/scoped-staff-predicates.test.ts
npm run test -- tests/unit/community.test.ts tests/unit/community-ranking.test.ts tests/unit/thread-saves.test.ts tests/unit/curriculum.test.ts tests/unit/learning-path.test.ts tests/unit/payments.test.ts tests/unit/payouts.test.ts tests/unit/scholar-verification.test.ts tests/unit/sessions.test.ts tests/unit/video.test.ts tests/unit/communications.test.ts tests/unit/tasks.test.ts tests/unit/membership-service.test.ts tests/unit/settings.test.ts
npm run test:postgres
npm run typecheck
npm run lint
npm test
```

Expected: the new suite passes; `typecheck` names every remaining `{ id, roles }` construction site
that has not yet gained `claims` — nine actor roots, four session helpers, five API-route literals,
any console page this task's table missed, and any fixture in the seventeen suites above. Each is a
one-line edit; **a `typecheck` error naming a *page* means this task's `app/(staff)` table is
incomplete** — the complete inventory is the 99-line grep of `app/(staff)` for `.roles|isAdmin|isOwner|isStaff|canModerate|hasScope`,
and every hit is either converted here or explicitly listed as a data filter.

The decisive check is `npm test`: the public-catalogue suites (`tests/unit/learning-path.test.ts`,
`tests/unit/episode-catalog.test.ts`, the `(site)` archive tests) and the member-facing community
suites read no staff principal, so the ten predicates changing shape must leave them green except
where a fixture gained `claims`. **If `tests/unit/settings.test.ts` or a `(site)` community suite goes
red, a predicate leaked past the actor** — exactly the checkpoint Tasks 13 and 14 both set.

Then walk the **spec §8 acceptance matrix** rows this task now owns, against the local stack:

1. An admin holding **only `content-review`** opens `/admin-console/content` (renders), opens
   `/admin-console/payments` (redirects to `/admin-console`), and opens `/owner` (the edge refuses).
2. An admin with **zero** scopes signs in, lands on `/admin-console`, and sees the console root with
   an empty sidebar and **no error** — the row that the overview's conditional `Promise.all` exists
   to satisfy.
3. A scholar opening `/admin-console` is sent to `/home` by Task 12's layout.
4. A scholar visiting another scholar's community thread sees no moderator controls.

### Step 5: Commit

```powershell
git add src/modules/payments/domain/payment-authorization.ts src/modules/payments/domain/payment-types.ts src/modules/payments/application/payment-service.ts src/modules/payouts/domain/payout-authorization.ts src/modules/payouts/domain/payout-types.ts src/modules/payouts/application/payout-service.ts src/modules/verification/domain/verification-authorization.ts src/modules/verification/domain/verification-types.ts src/modules/verification/application/verification-service.ts src/modules/communications/domain/announcement-authorization.ts src/modules/communications/domain/announcement-types.ts src/modules/communications/application/announcement-service.ts src/modules/video/domain/video-authorization.ts src/modules/video/domain/video-types.ts src/modules/video/application/video-service.ts src/modules/operational-calendar/domain/calendar-authorization.ts src/modules/operational-calendar/domain/calendar-types.ts src/modules/operational-calendar/application/calendar-service.ts src/modules/audit/domain/audit-authorization.ts src/modules/audit/domain/audit-types.ts src/modules/audit/application/audit-service.ts src/modules/community/domain/community-authorization.ts src/modules/community/domain/community-types.ts src/modules/community/application/community-service.ts src/modules/curriculum/domain/curriculum-authorization.ts src/modules/curriculum/domain/curriculum-types.ts src/modules/curriculum/application/curriculum-service.ts src/modules/sessions/domain/session-authorization.ts src/modules/sessions/domain/session-types.ts src/modules/sessions/application/session-service.ts src/modules/membership/domain/membership-types.ts src/modules/membership/application/membership-service.ts src/modules/tasks/domain/task-types.ts src/modules/tasks/application/task-service.ts src/modules/identity/application/auth-service.ts "app/api/payments/payment-actor.ts" "app/api/payouts/payout-actor.ts" "app/api/verification/verification-actor.ts" "app/api/communications/communications-actor.ts" "app/api/video/video-actor.ts" "app/api/operational-calendar/calendar-actor.ts" "app/api/curriculum/curriculum-actor.ts" "app/api/sessions/session-actor.ts" app/community-session.ts app/curriculum-session.ts app/verification-session.ts app/sessions-session.ts "app/api/admin/tasks/route.ts" "app/api/admin/content-audit/route.ts" "app/api/admin/audit/route.ts" "app/api/admin/membership-payments/[id]/refund/route.ts" "app/api/admin/users/[id]/roles/route.ts" "app/api/metrics/route.ts" "app/api/verification/applications/[id]/route.ts" "app/(staff)/admin-console/page.tsx" "app/(staff)/admin-console/analytics/page.tsx" "app/(staff)/admin-console/users/page.tsx" "app/(staff)/admin-console/permissions/page.tsx" "app/(staff)/admin-console/scholars/page.tsx" "app/(staff)/admin-console/scholars/[id]/page.tsx" "app/(staff)/admin-console/community/page.tsx" "app/(staff)/admin-console/community/[id]/page.tsx" "app/(staff)/admin-console/community/reports/page.tsx" "app/(staff)/admin-console/curriculum/page.tsx" "app/(staff)/admin-console/video/page.tsx" "app/(staff)/admin-console/payments/page.tsx" "app/(staff)/admin-console/membership-payments/page.tsx" "app/(staff)/admin-console/communications/page.tsx" "app/(staff)/admin-console/tasks/page.tsx" "app/(staff)/admin-console/settings/page.tsx" "app/(staff)/scholar-os/wallet/page.tsx" "app/(staff)/scholar-os/permissions/page.tsx" "app/(site)/[locale]/community/[id]/page.tsx" tests/unit/scoped-staff-predicates.test.ts tests/unit/community.test.ts tests/unit/community-ranking.test.ts tests/unit/thread-saves.test.ts tests/unit/curriculum.test.ts tests/unit/learning-path.test.ts tests/integration/learning-page.test.tsx tests/integration/member-profile-pages.test.tsx tests/unit/payments.test.ts tests/unit/payouts.test.ts tests/unit/scholar-verification.test.ts tests/unit/sessions.test.ts tests/unit/video.test.ts tests/unit/communications.test.ts tests/unit/tasks.test.ts tests/unit/membership-service.test.ts tests/integration/metrics-route.test.ts tests/integration/admin-console-screens.test.tsx tests/integration/admin-tasks-and-roles-routes.test.ts
git commit -m "feat(console): scope the last nine modules and split community management from moderation" -m "Every remaining staff predicate becomes hasScope(claims, ...): payments and payouts -> finance, verification -> scholar-review, communications -> communications, video -> media-manager, the operational calendar -> task-manager, the audit ledger -> audit-viewer, curation -> curriculum-editor, membership operations -> membership-admin, tasks -> task-manager. canModerate splits into canManageCommunity (community-manager, reads) and canModerateCommunity (moderation, the hide/restore/lock and report actions), and the sessions module gains canManageSessions while canHostSession becomes member-scholar-only under D5. listMembers and the two role mutators become isStaff, because five console pages of five different areas share the roster read. The console root and analytics fetch a section only when its predicate holds, so a partially-scoped admin sees a partial console and a zero-scope admin sees an empty one rather than a 403 (spec §5.4, §6.1, §6.5, §8)."
```

---

## Task 16: The owner bootstrap — the script converges an account onto the owner

**Owner: backend-engineer**

Three facts.

1. **The script grants roles today; after Task 1 a role is a member concept.** `scripts/bootstrap-admin.ts`
   L42–51 promotes an existing account to `["learner", "scholar", "admin", "super_admin"]` and L70–81
   creates a fresh one with those same four roles. Both are wrong under the new model: a `staff`
   account carries **no** member role (§3.1), and the owner's powers come from `staffTier` — Task 3's
   `isOwner`, Task 8's `ownerScopeSet()` — never from a role. The repointed script therefore writes
   `roles: []` and says nothing else about identity.

2. **"Assert the owner" has three outcomes, and only the third needs code the migration cannot
   provide (§7 step 4, D6).** A deployment that already ran the old script has an account holding
   `super_admin`; Task 1's migration has already moved it to `account_kind = 'staff', staff_tier =
   'owner'` with `roles` stripped, so the bootstrap finds an owner and stops. A fresh deployment finds
   nothing and creates one. The case in between is the one that matters: an account exists at
   `BOOTSTRAP_ADMIN_EMAIL` that is **not** yet the owner — because the migration targeted
   `super_admin` holders while the operator's configured address points elsewhere, or because the
   account was created between the migration and the deploy. That account is **converged in place**:
   the promotion writes `account_kind`, `staff_tier` and `roles`, and leaves the password hash, the
   TOTP credential, the recovery codes and the audit history exactly as they were (the §7 step 2
   guarantee, restated for the script).

3. **The planner is pure and the applier takes injected seams, so the whole convergence rule is
   unit-tested without a database.** `resolveOwnerBootstrapPlan(input, existing)` validates and
   decides, returning a discriminated plan; `applyOwnerBootstrap(input, deps = {})` wires the user
   repository and the scope-grant repository and executes it. That is Task 13's
   `runContentTrashPurge(deps = {})` shape, and it is why `tests/unit/owner-bootstrap.test.ts` is a
   plain node-safe unit suite rather than a Postgres one — the Postgres driver is already covered by
   Task 7's `tests/postgres/staff-scope-repository.test.ts`. **No scope row is ever written for the
   owner**: the owner's set is derived at mint (Task 8's `scopesForStaff`), so the one scope write
   this task makes is the **clear** — `replaceScopes(userId, [], …)` — which stops a grant the
   account carried as an admin from outliving its promotion.

Two notes the implementer needs before starting. The environment variables keep their
`BOOTSTRAP_ADMIN_*` names: renaming them would ripple through `package.json`'s `db:bootstrap-admin`
and `qa:seed:admin`, `.github/workflows/ci.yml`, `.env.example`, `infrastructure/required-secrets.txt`
and the cutover runbook for no behavioural gain, so the planner's error messages name
`BOOTSTRAP_ADMIN_EMAIL` / `_PASSWORD` / `_PHONE` to match. And the QA helpers that read the same
variables — `scripts/qa/verify-flows.mjs`, `scripts/qa/credential-audit.mjs`,
`scripts/qa/reset-admin-totp.mjs` — are **not** this task's to convert: after the deploy the bootstrap
account *is* the owner, so `reset-admin-totp.mjs` resets the owner's authenticator. Convert them when
they are next exercised, not here.

### Files

- Create `src/modules/identity/application/owner-bootstrap.ts`
- Modify `scripts/bootstrap-admin.ts` — repointed at `applyOwnerBootstrap`
- Create `tests/unit/owner-bootstrap.test.ts`

### Step 1: the failing test

**File:** `tests/unit/owner-bootstrap.test.ts`

```ts
// @vitest-environment node
import { compare } from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";

import {
  applyOwnerBootstrap,
  resolveOwnerBootstrapPlan,
  type OwnerBootstrapDeps,
  type OwnerBootstrapInput,
} from "@/src/modules/identity/application/owner-bootstrap";
import type { UserRecord } from "@/src/modules/identity/domain/auth-types";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import { createMemoryStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";

/** The mixed-case address proves the planner normalizes before it decides. */
const INPUT: OwnerBootstrapInput = {
  email: "Owner@Example.com",
  password: "correct-horse-1",
  displayName: "Okkhor Owner",
};

/** A deterministic stand-in for bcrypt, so the convergence suites never pay the salt cost. */
const fastHash = async (password: string) => `hashed:${password}`;

function deps(overrides: Partial<OwnerBootstrapDeps> = {}): OwnerBootstrapDeps {
  return {
    users: getMemoryAuthRepository(),
    scopes: createMemoryStaffScopeRepository(),
    now: () => "2026-12-12T00:00:00.000Z",
    hashPassword: fastHash,
    ...overrides,
  };
}

/** A promotion replaces the stored row, so always resolve the account through the email index. */
function accountFor(email: string): UserRecord | undefined {
  const id = getAuthStore().usersByEmail.get(email.toLowerCase());

  return id ? getAuthStore().usersById.get(id) : undefined;
}

/** Seeds a member account at the configured address — the pre-migration shape the script converges. */
async function seedMember(email: string): Promise<UserRecord> {
  const record: UserRecord = {
    id: "u-existing",
    email,
    displayName: "Existing Member",
    locale: "bn-BD",
    roles: ["learner"],
    accountKind: "member",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    passwordUpdatedAt: "2026-01-01T00:00:00.000Z",
    passwordHash: "existing-hash",
    emailVerifiedAt: "2026-01-01T00:00:00.000Z",
  };

  await getMemoryAuthRepository().createUser(record);

  return record;
}

beforeEach(() => {
  resetAuthStoreForTesting();
});

describe("the owner bootstrap planner", () => {
  it("rejects a missing or malformed email before it looks at the account", () => {
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, email: "   " }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_EMAIL/,
    );
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, email: "not-an-email" }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_EMAIL/,
    );
  });

  it("plans a create with the address normalized and the display name defaulted", () => {
    expect(resolveOwnerBootstrapPlan({ ...INPUT, displayName: "   " }, undefined)).toEqual({
      action: "create",
      email: "owner@example.com",
      displayName: "Okkhor Owner",
    });
  });

  it("enforces the password policy before it plans a create", () => {
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, password: "short1" }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_PASSWORD/,
    );
    expect(resolveOwnerBootstrapPlan(INPUT, undefined)).toMatchObject({ action: "create" });
  });

  it("normalizes a supplied phone number and refuses an invalid one", () => {
    expect(
      resolveOwnerBootstrapPlan({ ...INPUT, phoneNumber: "01712345678" }, undefined),
    ).toMatchObject({ action: "create", phoneNumber: "+8801712345678" });
    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, phoneNumber: "12345" }, undefined)).toThrow(
      /BOOTSTRAP_ADMIN_PHONE/,
    );
  });

  it("plans a promote for an existing member and a noop for an existing owner", async () => {
    const member = await seedMember("owner@example.com");

    expect(resolveOwnerBootstrapPlan(INPUT, member)).toEqual({ action: "promote", user: member });

    const owner: UserRecord = { ...member, accountKind: "staff", staffTier: "owner", roles: [] };

    expect(resolveOwnerBootstrapPlan(INPUT, owner)).toEqual({ action: "noop", user: owner });
  });

  it("does not demand the environment password when the account already exists", async () => {
    const member = await seedMember("owner@example.com");

    expect(() => resolveOwnerBootstrapPlan({ ...INPUT, password: "" }, member)).not.toThrow();
  });
});

describe("the owner bootstrap applier", () => {
  it("creates the owner — staff, tier owner, no member role — on a fresh deployment", async () => {
    const outcome = await applyOwnerBootstrap(INPUT, deps());

    expect(outcome.action).toBe("created");

    const account = accountFor("owner@example.com");

    expect(account?.id).toBe(outcome.userId);
    expect(account).toMatchObject({
      accountKind: "staff",
      staffTier: "owner",
      roles: [],
      passwordHash: "hashed:correct-horse-1",
      emailVerifiedAt: "2026-12-12T00:00:00.000Z",
    });
  });

  it("hashes with bcrypt by default, so a real owner sign-in can verify the password", async () => {
    await applyOwnerBootstrap(INPUT, deps({ hashPassword: undefined }));

    const account = accountFor("owner@example.com");

    expect(await compare("correct-horse-1", account?.passwordHash ?? "")).toBe(true);
  });

  it("converges an existing account in place — same id, same credential, roles cleared", async () => {
    const seeded = await seedMember("owner@example.com");

    const outcome = await applyOwnerBootstrap(INPUT, deps());

    expect(outcome).toEqual({ action: "promoted", userId: seeded.id });

    expect(accountFor("owner@example.com")).toMatchObject({
      id: seeded.id,
      accountKind: "staff",
      staffTier: "owner",
      roles: [],
      passwordHash: "existing-hash",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-12-12T00:00:00.000Z",
    });
  });

  it("clears a scope grant the account carried as an admin, because the owner holds no rows", async () => {
    const seeded = await seedMember("owner@example.com");
    const scopes = createMemoryStaffScopeRepository();
    await scopes.grantScope({ userId: seeded.id, scope: "finance", grantedBy: seeded.id });

    await applyOwnerBootstrap(INPUT, deps({ scopes }));

    expect(await scopes.listScopesByUserId(seeded.id)).toEqual([]);
  });

  it("is idempotent — a second run neither duplicates the account nor rewrites it", async () => {
    const first = await applyOwnerBootstrap(INPUT, deps());
    const second = await applyOwnerBootstrap(INPUT, deps());

    expect(first.action).toBe("created");
    expect(second).toEqual({ action: "unchanged", userId: first.userId });
    expect(Array.from(getAuthStore().usersById.values())).toHaveLength(1);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/owner-bootstrap.test.ts
```

Expected: the suite fails to load — `src/modules/identity/application/owner-bootstrap.ts` does not
exist, so all four imports are unresolved. That is the expected red.

### Step 3a: the planner and the applier

The create path writes the user row through the repository directly rather than calling
`provisionUser`: `provisionUser` → `createUserWithRoles` → `birthSessionFamily` **mints a session
family**, so a bootstrap run would leave a live refresh-token hash that no client holds. The script is
asserting an account, not signing one in.

**File (1 of 2):** `src/modules/identity/application/owner-bootstrap.ts` — the whole file

```ts
import { randomUUID } from "node:crypto";

import { hash } from "bcryptjs";

import type { AuthRepository, UserRecord } from "@/src/modules/identity/domain/auth-types";
import {
  isValidBangladeshPhone,
  normalizeBangladeshPhone,
} from "@/src/modules/identity/domain/phone-auth";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import {
  getStaffScopeRepository,
  type StaffScopeRepository,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

/** The bcrypt cost the bootstrap hashes at; vitest pays 4 so the suite stays fast (`auth-service` L104). */
const PASSWORD_SALT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 12;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;
const DEFAULT_OWNER_DISPLAY_NAME = "Okkhor Owner";
const DEFAULT_OWNER_LOCALE = "bn-BD";

/**
 * The bootstrap inputs, read verbatim from the environment by `scripts/bootstrap-admin.ts`
 * (`BOOTSTRAP_ADMIN_EMAIL` / `_PASSWORD` / `_NAME` / `_PHONE`). `phoneNumber` arrives raw: the
 * planner normalizes and validates it, so the script carries no validation of its own.
 */
export type OwnerBootstrapInput = {
  email: string;
  password: string;
  displayName: string;
  phoneNumber?: string;
};

/**
 * The three outcomes of spec §7 step 4. `create` carries the normalized values the writer needs;
 * `promote` and `noop` carry the account the planner already read, so the writer never re-queries it.
 */
export type OwnerBootstrapPlan =
  | { action: "create"; email: string; displayName: string; phoneNumber?: string }
  | { action: "promote"; user: UserRecord }
  | { action: "noop"; user: UserRecord };

/** What `applyOwnerBootstrap` reports, which is the script's log line. */
export type OwnerBootstrapOutcome = {
  action: "created" | "promoted" | "unchanged";
  userId: string;
};

/**
 * The seams the script and the unit suite inject (the `runContentTrashPurge(deps = {})` shape). Under
 * vitest the defaults already select the memory drivers; the suite injects them anyway so the time
 * stamp and the hasher are deterministic and free.
 */
export type OwnerBootstrapDeps = {
  users?: Pick<AuthRepository, "getUserByEmail" | "createUser" | "updateUser">;
  scopes?: Pick<StaffScopeRepository, "replaceScopes">;
  now?: () => string;
  hashPassword?: (password: string) => Promise<string>;
};

/** Whether a row already *is* the owner — the state Task 1's migration leaves a `super_admin` in. */
function isOwnerRecord(user: UserRecord): boolean {
  return user.accountKind === "staff" && user.staffTier === "owner";
}

/**
 * Decides what the bootstrap must do, and validates the inputs it needs in order to do it (§7
 * step 4).
 *
 * The password policy is enforced **only** on the create path: a converged account keeps its existing
 * password hash, so demanding the environment password would force an operator to re-supply a secret
 * this script is explicitly forbidden to overwrite (D6).
 */
export function resolveOwnerBootstrapPlan(
  input: OwnerBootstrapInput,
  existing: UserRecord | undefined,
): OwnerBootstrapPlan {
  const email = input.email.trim().toLowerCase();

  if (email === "" || !EMAIL_PATTERN.test(email)) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL is required (e.g. owner@example.com).");
  }

  const rawPhone = input.phoneNumber?.trim() ?? "";
  const phoneNumber = rawPhone === "" ? undefined : normalizeBangladeshPhone(rawPhone);

  if (phoneNumber !== undefined && !isValidBangladeshPhone(phoneNumber)) {
    throw new Error("BOOTSTRAP_ADMIN_PHONE must be a valid Bangladesh mobile number when set.");
  }

  const displayName = (input.displayName.trim() || DEFAULT_OWNER_DISPLAY_NAME).slice(0, 80);

  if (existing) {
    return isOwnerRecord(existing)
      ? { action: "noop", user: existing }
      : { action: "promote", user: existing };
  }

  if (!PASSWORD_POLICY.test(input.password)) {
    throw new Error(
      "BOOTSTRAP_ADMIN_PASSWORD must be 8–128 characters and include at least one letter and one number.",
    );
  }

  return { action: "create", email, displayName, ...(phoneNumber ? { phoneNumber } : {}) };
}

/**
 * Asserts the owner: creates the account on a fresh deployment, converges an existing account onto
 * the owner in place, and reports `unchanged` when it already is one. The convergence writes exactly
 * three columns — `account_kind`, `staff_tier` and `roles` (cleared, D6) — so the password hash, the
 * TOTP credential, the recovery codes and the audit history all survive untouched.
 *
 * No scope row is written: the owner's scope set is `ownerScopeSet()`, derived at mint (Task 8's
 * `scopesForStaff`). The one scope write is the **clear**, so a grant the account carried as an admin
 * cannot outlive its promotion.
 */
export async function applyOwnerBootstrap(
  input: OwnerBootstrapInput,
  deps: OwnerBootstrapDeps = {},
): Promise<OwnerBootstrapOutcome> {
  const users = deps.users ?? getAuthRepository();
  const scopes = deps.scopes ?? getStaffScopeRepository();
  const now = deps.now ?? (() => new Date().toISOString());
  const hashPassword =
    deps.hashPassword ?? ((password: string) => hash(password, PASSWORD_SALT_ROUNDS));

  const plan = resolveOwnerBootstrapPlan(input, await users.getUserByEmail(input.email));

  if (plan.action === "noop") {
    return { action: "unchanged", userId: plan.user.id };
  }

  if (plan.action === "promote") {
    await users.updateUser({
      ...plan.user,
      accountKind: "staff",
      staffTier: "owner",
      roles: [],
      updatedAt: now(),
    });
    // The clear writes no row, so `grantedBy` is unused on this path; passing the account's own id
    // keeps the argument a real `uuid` for the `auth_staff_scope_grants.granted_by` foreign key.
    await scopes.replaceScopes(plan.user.id, [], plan.user.id);

    return { action: "promoted", userId: plan.user.id };
  }

  const timestamp = now();
  const record: UserRecord = {
    id: randomUUID(),
    email: plan.email,
    ...(plan.phoneNumber ? { phoneNumber: plan.phoneNumber } : {}),
    displayName: plan.displayName,
    locale: DEFAULT_OWNER_LOCALE,
    roles: [],
    accountKind: "staff",
    staffTier: "owner",
    createdAt: timestamp,
    updatedAt: timestamp,
    passwordUpdatedAt: timestamp,
    passwordHash: await hashPassword(input.password),
    emailVerifiedAt: timestamp,
  };

  await users.createUser(record);

  return { action: "created", userId: record.id };
}
```

### Step 3b: the script

The script keeps every environment concern — reading the four variables and closing the shared pool —
and gives up all of the auth logic. It passes the **Postgres** drivers explicitly rather than letting
`getAuthRepository()` choose: a bootstrap run must hit the real database, and the driver selector
falls back to the memory store under `NODE_ENV=test`.

**File (2 of 2):** `scripts/bootstrap-admin.ts` — the whole file

```ts
import { applyOwnerBootstrap } from "../src/modules/identity/application/owner-bootstrap";
import { getPostgresAuthRepository } from "../src/modules/identity/infrastructure/postgres-auth-repository";
import { createPostgresStaffScopeRepository } from "../src/modules/identity/infrastructure/staff-scope-repository";
import { closeSharedPostgresPool } from "../src/modules/platform/infrastructure/postgres-config";

/**
 * Idempotent owner bootstrap for fresh and existing PostgreSQL deployments (spec §7 step 4, D6).
 *
 * Reads `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, optional `BOOTSTRAP_ADMIN_PHONE`, and
 * optional `BOOTSTRAP_ADMIN_NAME`. It asserts the **owner** — a `staff` account with
 * `staffTier: "owner"` and no member role — creating one when the address is free and converging the
 * existing account when it is not. The convergence never rewrites the password hash, the TOTP
 * credential, the recovery codes or the audit history.
 */
async function main() {
  const outcome = await applyOwnerBootstrap(
    {
      email: process.env.BOOTSTRAP_ADMIN_EMAIL ?? "",
      password: process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "",
      displayName: process.env.BOOTSTRAP_ADMIN_NAME ?? "",
      phoneNumber: process.env.BOOTSTRAP_ADMIN_PHONE ?? "",
    },
    {
      users: getPostgresAuthRepository(),
      scopes: createPostgresStaffScopeRepository(),
    },
  );

  if (outcome.action === "created") {
    console.log(`Created the owner account (${outcome.userId}).`);
    return;
  }

  if (outcome.action === "promoted") {
    console.log(`Converged the existing account (${outcome.userId}) onto the owner.`);
    return;
  }

  console.log(`Owner account (${outcome.userId}) already configured; no changes needed.`);
}

main()
  .catch((error: unknown) => {
    console.error("Failed to bootstrap the owner account.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeSharedPostgresPool();
  });
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/owner-bootstrap.test.ts
npm run typecheck
npm run lint
npm test
```

Expected: the new suite passes — six planner cases (validation, normalization, the three outcomes) and
five applier cases (create, default hashing, converge, scope clear, idempotence). `npm test` matters
because this task adds a module under `src/**` that the coverage thresholds count
(`statements 66 / branches 53 / functions 61 / lines 66`); both files this task writes are fully
exercised by the suite above.

Then prove the script against the local stack. Run it **twice** — idempotence is the whole point of
§7 step 4:

```powershell
npm run db:bootstrap-admin
npm run db:bootstrap-admin
```

Expected: the first run prints `Created the owner account (…)` on a fresh deployment, or `Converged
the existing account (…)` when it promotes an existing non-owner account. If Task 1's migration
already converged the `super_admin` holder, the account is already a staff owner by the time the
script runs, so the first run reports `Owner account (…) already configured` — as does the second.
Confirm the row directly:

```powershell
docker exec supabase_db_okkhor psql -U postgres -d postgres -c "SELECT account_kind, staff_tier, roles FROM auth_users WHERE lower(email) = lower('$env:BOOTSTRAP_ADMIN_EMAIL');"
```

Expected: `staff | owner | []`. Then sign in at `/auth/owner` with `BOOTSTRAP_ADMIN_EMAIL` /
`BOOTSTRAP_ADMIN_PASSWORD` and finish the TOTP enrolment — the end-to-end proof that the row this
task writes is a usable owner, and the precondition for **spec §8** row 1 ("owner at `/auth/owner` →
staff session `staffTier: "owner"`"), which Task 10's screen and Task 9's routes then own.

### Step 5: Commit

```powershell
git add src/modules/identity/application/owner-bootstrap.ts scripts/bootstrap-admin.ts tests/unit/owner-bootstrap.test.ts
git commit -m "feat(auth): repoint the bootstrap script at the owner" -m "The script now asserts the owner instead of granting roles: it creates a staff-tier owner on a fresh deployment, and converges an existing account in place — account_kind, staff_tier and roles only — so the password hash, the TOTP credential, the recovery codes and the audit history all survive untouched. A grant the account carried as an admin is cleared, because the owner's scope set is derived at mint rather than stored (spec §3.1, §3.3, §7 step 2, §7 step 4, D6)."
```

---

## Task 17: The terminal narrowing — the retired role values leave the vocabulary

**Owner: backend-engineer**

Three facts.

1. **Every consumer is converted, so the wide union can finally close.** Tasks 2–16 added
   `AccountKind`, `StaffTier`, `MemberRole`, the `AccessClaims` union, `isStaff`/`isOwner`/`hasScope`,
   the scope-grant store, the owner portal and the scoped console. `UserRole` kept
   `"admin" | "super_admin"` through all sixteen **only** so the ~60 fixtures that still write
   `roles: ["admin"]` kept typechecking — §7's graceful deploy window, applied to the codebase rather
   than to a live deploy. This task pays that debt: the two values leave the type, the three zod enums
   lose them, the last `roles.includes("admin")` reads go, and `provisionUserSchema` can no longer mint
   an `admin` at any boundary.

2. **The narrowing is a compiler event, and the compiler is only half the inventory.** Three families
   of site are *typed*, so `npm run typecheck` names every one of them: the `UserRole` union itself,
   the zod enums, and the `roles.includes("admin")` reads whose receiver is `UserRole[]`
   (`permissions/page.tsx:20`, `content/[id]/page.tsx:69`, `scholar-verify/page.tsx:334`,
   `auth-service.ts`'s three roster guards — Task 15 already retyped the last of these to `claims`, so
   they are gone before this task starts). The rest are **untyped and invisible to the compiler**:
   `viewer-chrome.tsx` declares `roles: readonly string[]`, `home-screen.tsx` the same,
   `ScholarOsPermissionsScreen` the same, and `AdminUserRow.roles: string[]` likewise. In all four,
   `"admin"` is a perfectly legal string, so nothing fails and a missed branch stays dead code that
   some future reader will mistake for a live affordance. §7.1's principal risk — "a missed site either
   **over-grants** … or **under-grants**" — is closed for those four by the three greps in Step 4,
   not by `typecheck`.

3. **Two prior tasks' files are re-touched here, and both are unavoidable.** This is Execution note 1:
   `auth-types.ts` and `auth-schemas.ts` are Task 2's, and narrowing a union can only happen after
   everything that consumes the wide union has been converted. The second is recorded in this task
   because neither side names it: Task 8 rewrote `provisionUserSchema` to accept
   `accountKind`/`staffTier` (L2020) while leaving its role enum four-valued, and Task 8's `### Files`
   does not list `auth-schemas.ts`. **Task 17 is where that enum narrows, so `auth-schemas.ts` is
   named in Task 8's hand-off and here.** Nothing else below overlaps a prior task: every other site is
   one that no earlier `### Files` block claims.

One decision is recorded here so the implementer does not re-litigate it. **`UserRole` survives as an
alias of `MemberRole`.** 330 occurrences across 94 files name `UserRole`; the union is what changed,
not the name. `export type UserRole = MemberRole` keeps all of them compiling and keeps this task's
diff at the sites that carry a retired *value*. Retiring the alias is a purely mechanical rename and
deliberately not part of a narrowing step.

### Files

- Modify `src/modules/identity/domain/auth-types.ts` — `UserRole` narrows to `MemberRole`, the two doc
  comments settle, `MemberAccessClaims.roles` names `MemberRole`, the `AccessTokenClaims` alias goes
- Modify `src/modules/identity/domain/auth-schemas.ts` — the source-file role enum (L70) and Task 2's
  two (`staffAccountSchema`, `accessClaimsSchema`)
- Modify `app/api/admin/users/[id]/roles/route.ts` — the request enum and its two error strings
- Modify `src/modules/experience/ui/admin-console/admin-users-screen.tsx` — the filter options, the two
  admin buttons, the badge map, the lead copy, and the now-unconsumerable `canManageAdmins` prop
- Modify `app/(staff)/admin-console/users/page.tsx` — the dead `canManageAdmins` argument
- Modify `app/(staff)/admin-console/permissions/page.tsx` — the `admins` count
- Modify `src/modules/experience/ui/scholar-os/repository-screen.tsx` — the two now-dead props and the
  two `{isAdmin && …}` branches they gated
- Modify `app/(staff)/scholar-os/repository/page.tsx` — the two constants Task 13 passed them
- Modify `src/modules/experience/ui/scholar-os/permissions-screen.tsx` — the dead admin-console link
- Modify `app/(site)/[locale]/content/[id]/page.tsx` — `roleLabel` and the two-key `Record`
- Modify `app/(site)/[locale]/scholar-verify/page.tsx` — the dead review-queue link
- Modify `src/modules/experience/ui/consumer/viewer-chrome.tsx`, `.../home-screen.tsx` — the dead
  admin derivations
- Modify `docs/architecture/data-models.md` — the `AccessTokenClaims` sentence in §2.5
- Modify the fixture files Step 3e's census names (the `roles: ["admin…"]` *values*)
- Create `tests/unit/retired-role-values.test.ts`

### Step 1: the failing test

**File:** `tests/unit/retired-role-values.test.ts`

```ts
import { describe, expect, it } from "vitest";

import {
  accessClaimsSchema,
  provisionUserSchema,
  staffAccountSchema,
} from "@/src/modules/identity/domain/auth-schemas";

/** A valid registration body, so each case isolates the `roles` field it is testing. */
const MEMBER_BASE = {
  email: "member@example.com",
  phoneNumber: "",
  displayName: "A Member",
  password: "correct-horse-1",
  locale: "bn-BD",
};

describe("the retired role values", () => {
  it("refuses `admin` at the provisioning boundary", () => {
    expect(provisionUserSchema.safeParse({ ...MEMBER_BASE, roles: ["admin"] }).success).toBe(false);
  });

  it("refuses `super_admin` at the provisioning boundary", () => {
    expect(provisionUserSchema.safeParse({ ...MEMBER_BASE, roles: ["super_admin"] }).success).toBe(
      false,
    );
  });

  it("refuses a retired value in the account-pairing schema", () => {
    expect(
      staffAccountSchema.safeParse({
        accountKind: "member",
        staffTier: null,
        roles: ["admin"],
      }).success,
    ).toBe(false);
  });

  it("refuses a retired value on an arriving member claim", () => {
    expect(
      accessClaimsSchema.safeParse({
        sub: "u-1",
        sessionId: "s-1",
        type: "access",
        emailVerified: true,
        roles: ["admin"],
      }).success,
    ).toBe(false);
  });

  it("still accepts the two member roles", () => {
    const parsed = provisionUserSchema.parse({ ...MEMBER_BASE, roles: ["learner", "scholar"] });

    expect(parsed.roles).toEqual(["learner", "scholar"]);
  });

  it("still reads a staff claim, which carries no roles at all", () => {
    const claims = accessClaimsSchema.parse({
      sub: "u-2",
      sessionId: "s-2",
      type: "access",
      emailVerified: true,
      aud: "staff",
      staffTier: "admin",
      scopes: ["content-review"],
    });

    expect(claims).toMatchObject({ aud: "staff", staffTier: "admin", scopes: ["content-review"] });
  });
});
```

The last two cases are the regression pair: they pass before this task and must pass after it, so a
narrowing that went too far — deleting `learner`/`scholar`, or breaking the staff branch — fails here
rather than three suites later.

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/retired-role-values.test.ts
```

Expected: the four refusal cases fail. Both enums still accept `"admin"` and `"super_admin"`
(`auth-schemas.ts:70`, and Task 2's `staffAccountSchema`/`accessClaimsSchema`), so `safeParse` returns
`success: true` where the test asserts `false`. The two regression cases pass already.

### Step 3a: the vocabulary

**File (1 of 3):** `src/modules/identity/domain/auth-types.ts`

The union closes and its comment stops describing a superset marker that no longer exists. Task 2
added `MemberRole` above `UserRole`; this replaces both the transitional comment and the union:

```ts
/**
 * The member role vocabulary (spec §3.6). A role is a **member** concept: staff-ness is the
 * `accountKind`/`staffTier` pair on the account, never a role value.
 */
export type MemberRole = "learner" | "scholar";

/**
 * @deprecated Use `MemberRole`; the two names are the same union. The alias survives this step only
 * so the call sites that already say `UserRole` keep compiling — retiring the name is a mechanical
 * follow-up, not part of the narrowing.
 */
export type UserRole = MemberRole;
```

`MemberRosterEntry.roles` (L79), `PublicProfile.roles` (L66), `UserProfile.roles` (L22) and
`AuthRepository.listUsersByRole`/`countUsersByRole` (L284, L286) all narrow with the union and need
no edit of their own.

Then name the intended type on the claim — type-identical, since `UserRole` is now `MemberRole`, but
the claims contract should say what it means:

```ts
export type MemberAccessClaims = {
  sub: string;
  sessionId: string;
  phoneNumber?: string;
  emailVerified: boolean;
  aud: "member";
  /** Member roles only. A staff principal carries none: its authority is `staffTier` + `scopes`. */
  roles: MemberRole[];
  type: "access";
};
```

and delete the transitional alias Task 2 left behind (plan L474–480), so the union is the only name:

```ts
// deleted — `AccessTokenClaims` and its `@deprecated` comment. The grep in Step 4 must return
// nothing for the name.
```

**File (2 of 3):** `src/modules/identity/domain/auth-schemas.ts`

Three enums, one edit each. The source file's L70:

```ts
export const provisionUserSchema = registrationSchema.extend({
  roles: z.array(z.enum(["learner", "scholar"])).default(["learner"]),
});
```

Task 2's `staffAccountSchema` (plan L492):

```ts
    roles: z.array(z.enum(["learner", "scholar"])),
```

and Task 2's `accessClaimsSchema` (plan L512):

```ts
    roles: z.array(z.enum(["learner", "scholar"])).optional(),
```

Nothing else in `accessClaimsSchema` moves: the `aud` default and the `.transform` that fills
`staffTier ?? "admin"` / `scopes ?? []` for staff and `roles ?? ["learner"]` for members are what the
graceful window rests on (§3.7) and they stay exactly as Task 2 wrote them.

**File (3 of 3):** `src/modules/identity/domain/auth-jwt.ts`

Task 4 already replaced the two verifiers' return annotations and the mint payload with
`AccessClaims`, so this file usually needs no edit here. Confirm rather than assume:

```powershell
rg -n "AccessTokenClaims" src/modules/identity/domain/auth-jwt.ts
```

Expected: no matches. If the command names L14's type import, drop the name from that import line and
leave the rest of the file alone — the reader at L78 needs no change, because it casts to
`UserProfile["roles"]` and that cast narrows with the union.

### Step 3b: the request boundary and the two console pages it feeds

**File (1 of 4):** `app/api/admin/users/[id]/roles/route.ts`

The enum is the API's contract for a member role grant, so it narrows with the union, and both error
strings are changed in the same breath so the message never names a value the schema refuses:

```ts
const roleMutationSchema = z.object({
  role: z.enum(["learner", "scholar"]),
});
```

Then the identical string at L49 and L87 — the `grantUserRole` and `revokeUserRole` handlers:

```ts
    throw new AuthError("A valid role (learner or scholar) is required.", "AUTH_VALIDATION_FAILED", 400);
```

**File (2 of 4):** `src/modules/experience/ui/admin-console/admin-users-screen.tsx`

Five edits. The prop goes first, because after Task 8 deleted the `admin`/`super_admin` branches from
the two role mutators there is nothing left on this screen for it to gate — and the page that passes
it is owner-only, so it was already a constant `true`:

```tsx
export function AdminUsersConsoleScreen({ initialUsers }: { initialUsers: AdminUserRow[] }) {
```

The filter narrows to the member vocabulary:

```tsx
  const [roleFilter, setRoleFilter] = useState<"ALL" | "learner" | "scholar">("ALL");
```

with the matching cast on the `<select>`:

```tsx
          onChange={(event) => setRoleFilter(event.target.value as "ALL" | "learner" | "scholar")}
```

and its option list loses the two retired values:

```tsx
          <option value="ALL">All Roles ({users.length})</option>
          <option value="learner">Learners</option>
          <option value="scholar">Scholars</option>
```

The grant helper takes the one role that remains:

```tsx
  async function grantRole(userId: string, role: "scholar") {
```

The badge map collapses to a single class — the two ternaries that distinguished `super_admin` and
`admin` are exactly the retired values, and `learner`/`scholar` were already sharing the third
branch:

```tsx
                        <span
                          key={role}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary/15 text-primary"
                        >
                          {role}
                        </span>
```

The two admin buttons (L177–198) are deleted outright, and the lead copy stops promising a privilege
the platform no longer confers:

```tsx
        <p className="text-sm text-on-surface-variant mt-1">
          Inspect registered accounts (projected without phone/email PII) and grant scholar
          privileges.
        </p>
```

What is left is one action — `Grant Scholar`, still gated on `!user.roles.includes("scholar")` —
which is correct: Task 15 made `grantUserRole` an `isStaff` operation, so any staff principal may
grant a member role, and the owner gate that used to sit here belongs to Task 10's `/owner` console,
where staff accounts are managed.

**File (3 of 4):** `app/(staff)/admin-console/users/page.tsx`

Task 15 already converted the guard to `isOwner(viewer.claims)` and the roster read to carry `claims`.
This task removes the argument that no longer exists:

```tsx
    <AdminUsersConsoleScreen
      initialUsers={members.map((member) => ({
```

If Task 15's sweep left a `claims` out of L16's `listMembers` call, `typecheck` names it; add it here
so the file matches Step 3b's sibling below.

**File (4 of 4):** `app/(staff)/admin-console/permissions/page.tsx` — the whole file

The `admins` count cannot survive as a `roles.includes("admin")` filter: after the narrowing,
`MemberRosterEntry.roles` is `MemberRole[]`, so the expression no longer compiles — and it should not,
because a staff account carries no member role at all (§3.1). The count moves to the staff directory,
which is the page's own audience: it is `OWNER_ONLY_NAV`, so `listStaffDirectory` — owner-gated by
Task 8 — is reachable from exactly here and nowhere else on the console.

```tsx
import { redirect } from "next/navigation";
import { AdminPermissionsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import {
  listMembers,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";
import { isOwner } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export default async function AdminConsolePermissionsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !isOwner(viewer.claims)) {
    redirect("/auth");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const [members, staff] = await Promise.all([listMembers(actor), listStaffDirectory(viewer.claims)]);

  return (
    <AdminPermissionsConsoleScreen
      counts={{
        learners: members.filter((m) => m.roles.includes("learner")).length,
        scholars: members.filter((m) => m.roles.includes("scholar")).length,
        // The third card is the internal roster. The owner is not an administrator (§3.1), so only
        // `staffTier === "admin"` rows are counted — the same owner/admin distinction the console
        // nav and the owner console already draw.
        admins: staff.filter((entry) => entry.staffTier === "admin").length,
      }}
    />
  );
}
```

`AdminPermissionsConsoleScreen`'s prop shape is **not** touched: `counts.admins` stays a number, the
card keeps its "Administrators" heading, and `tests/integration/admin-console-screens.test.tsx` (which
renders this page and asserts its heading) needs no change for it. The `learners` and `scholars`
filters survive the narrowing untouched — they were always member roles.

### Step 3c: the three Scholar OS surfaces

**File (1 of 3):** `src/modules/experience/ui/scholar-os/repository-screen.tsx`

Task 13 left `isAdmin` and `mediaBatches` in the signature with `isAdmin={false}` / `mediaBatches={[]}`
passed from the page, and its note was explicit: "Task 17 drops them if nothing else uses them." Two
things confirm nothing does — the page's gate is now `canAuthor(viewer.claims)`, which is member-only,
so a staff principal never reaches this screen; and the one other reader of the batch type,
`AdminUploadConsoleScreen`, does not go through this screen. So the props go:

```tsx
/**
 * The okhor-new `ResearchAssetRepositoryScreen`, ported into Scholar OS and wired to real
 * `okkhor` content manuscripts.
 */
export function ScholarOsRepositoryScreen({
  labels,
  initialItems,
}: {
  labels: ScholarOsRepositoryLabels;
  initialItems: ScholarOsRepositoryItem[];
}) {
```

with `ScholarOsMediaBatchRow` dropped from the type import at L7–11 (leaving
`ScholarOsRepositoryItem` and `ScholarOsRepositoryLabels`), and the two branches it gated deleted:
L156–164's `{isAdmin && (…)}` bulk-upload header button and L346–383's `{isAdmin && (…)}`
media-batches section. **`ScholarOsMediaBatchRow` itself survives** — `index.ts:30` still re-exports it
and `admin-ops-screens.tsx:5` still imports it for the console's own upload screen. Its
`bulkUpload`/`mediaBatchesTitle`/`mediaBatchesEmpty` label strings stay in `ScholarOsRepositoryLabels`
too: they are properties of a copy object, they cost nothing, and removing them would ripple through
four locale tables for no behavioural gain.

**File (2 of 3):** `app/(staff)/scholar-os/repository/page.tsx`

Task 13 left the two constants in place; they go with the props:

```tsx
  return (
    <ScholarOsRepositoryScreen initialItems={scopedItems} labels={...} />
  );
```

Both `isAdmin={false}` and `mediaBatches={[]}` are removed, and no import changes with them — Task 13
already deleted the `listBatches` and `ScholarOsMediaBatchRow` imports from this page.

**File (3 of 3):** `src/modules/experience/ui/scholar-os/permissions-screen.tsx`

`roles` here is `readonly string[]`, so `roles.includes("admin")` compiles and would have survived
silently. It is dead for two reasons: the page that renders it (`app/(staff)/scholar-os/permissions/page.tsx`)
is gated on `canAuthor(viewer.claims)`, so its viewer is always a member; and after the narrowing
there is no `admin` role for a member to hold. Delete the derivation (L44) and the block it gated
(L67–75) — the `/admin-console` link:

```tsx
// deleted: `const isAdmin = roles.includes("admin");` and the `{isAdmin && (…)}` link to
// `/admin-console`. The `openAdmin` label stays in `ScholarOsPermissionsLabels` and the two locale
// tables — same reasoning as the repository screen's labels above.
```

The `admin` column of `CAPABILITY_ROWS` (L7–21) and its `labels.colAdmin` header are **left alone**.
That table is a static statement of which capability each world can reach — it describes internal
staff as a class, it is not a read of anybody's roles, and no line of it changes meaning when the
role value is retired.

### Step 3d: the four untyped member-side reads

Each of these is dead for the same reason and none of them fails `typecheck`, so each is an
inspection edit (§7.1's "missed site" class). All four are reached only by member sessions.

**File (1 of 4):** `app/(site)/[locale]/content/[id]/page.tsx`

`roles.includes("admin")` on a `UserRole[]` **does** fail the gate once the union narrows, so the
compiler names L69; the two-key record at L104–109 follows in the same file. `roleLabel` becomes a
two-way choice and the record loses the two retired keys:

```tsx
/** The author's role, shown as the expert-card subtitle. */
function roleLabel(roles: UserRole[], labels: Record<UserRole, string>) {
  if (roles.includes("scholar")) {
    return labels.scholar;
  }

  return labels.learner;
}
```

```tsx
  const roleLabels: Record<UserRole, string> = {
    learner: t(locale, "content.role.member"),
    scholar: t(locale, "content.role.scholar"),
  };
```

The `content.role.admin` and `content.role.super_admin` message keys stay in the locale tables,
unreferenced — they are copy, not a role value, and deleting them would edit four locale files for a
string nothing renders.

**File (2 of 4):** `app/(site)/[locale]/scholar-verify/page.tsx`

L334 (`const isAdmin = viewer.user.roles.includes("admin");`) is typed and fails the gate; its only
consumer is the L348–358 review-queue link. Delete both:

```tsx
// deleted: `const isAdmin = viewer.user.roles.includes("admin");` and the `{isAdmin ? (… open
// review queue …) : null}` block. `/scholar-verify` is a member path (Task 11's area map), so a
// staff principal never reaches this page and the queue link had already become unreachable.
```

`getMyApplication(viewer.actor)` at L330 is Task 15's actor work and is untouched.

**File (3 of 4):** `src/modules/experience/ui/consumer/viewer-chrome.tsx`

`ViewerSummary.roles` is `readonly string[]`, so both lines compile today. One term of `isScholar` is
dead and all of `isAdmin` is:

```tsx
  const isScholar = viewer?.roles.includes("scholar") ?? false;
```

with the `{isAdmin && (…)}` block that linked `/admin-console` (L109–117) deleted. The
`{isScholar && (…)}` block stays: a scholar is still a scholar, and `/scholar-os` is still their
surface. **The producer needs no change** — `app/api/viewer/route.ts:48` serialises
`session.user.roles` into the JSON payload, which is a serialisation boundary, not a typed read: the
field survives and only the values it can carry shrink.

**File (4 of 4):** `src/modules/experience/ui/consumer/home-screen.tsx`

The same pair on a `readonly string[]` prop:

```tsx
  const isScholar = roles.includes("scholar");
```

and the `{isAdmin && (…)}` block at L112–119 deleted. The `isScholar` block at L104–111 stays, and the
`home-page` test that renders it is the check that the link still appears for a scholar.

### Step 3e: the stale doc line, then the fixture census

**File:** `docs/architecture/data-models.md`

§2.5 "Token claim types" (L99–101) still describes the deleted type. Replace the sentence:

```markdown
`AccessClaims` (`sub`, `sessionId`, `aud`, `type: "access"`, plus member `roles` — `MemberRole[]` —
or staff `staffTier`/`scopes`) and `RefreshTokenClaims` (`sub`, `sessionId`,
`type: "refresh"`) describe the JWT payloads. `aud` is the security boundary: a member token is never
accepted at a staff route and vice versa.
```

**Then the fixtures.** Every remaining `roles: ["admin…"]` in `tests/` is a *value* problem that the
type change alone cannot fix — the narrowing makes them fail, but only this task can decide what each
one should say instead. The census is one command:

```powershell
rg -n 'roles:\s*\[[^\]]*"(admin|super_admin)"' tests
```

Three rules cover every hit, and the shape of the literal tells you which applies:

1. **A `UserProfile`/`UserRecord` fixture** — a `provisionUser({ … })` call or a literal row. Replace
   the retired values with **nothing**: `roles: []`, plus `accountKind: "staff"` and `staffTier:
   "admin"` if the fixture does not already carry them (Task 8 added them to the admin fixtures; Task
   15 added them wherever a page's actor needed `claims`).
2. **An actor literal** — `{ id, roles }`, which Tasks 13–15 already extended to
   `{ id, roles, claims }`. Only the `roles` value changes: `roles: []`. The guard reads `claims`, so an
   empty member-role list is exactly right for a staff principal.
3. **A claims literal** — `{ aud: "staff", staffTier: "admin", scopes: [...] }`. It carries no `roles`
   at all; if the fixture still has one, delete the key rather than emptying it.

The census as of this plan's writing, grouped by the rule that applies:

- **Rule 1** — `tests/unit/admin-auth-service.test.ts` (L67, 81, 99, 113, 143, 156, 170, 190, 212, 236,
  251), `tests/unit/auth-service.test.ts:721`, `tests/integration/admin-auth-routes.test.ts` (L83,
  226), `tests/integration/admin-console-community.test.tsx:40`,
  `admin-console-content-review.test.tsx:39`, `admin-console-scholars-review.test.tsx:42`,
  `admin-console-screens.test.tsx:77`, `admin-console-studio.test.tsx` (L66, 87, 105),
  `admin-episodes-page.test.tsx:40`, `admin-signin-page.test.tsx:29`,
  `admin-tasks-and-roles-routes.test.ts` (L43, 97, 140, 148), `auth-login-stepup.test.ts:152`,
  `auth-middleware.test.ts:125`, `consumer-archive-screens.test.tsx` (L69, 128),
  `episode-pages.test.tsx:45`, `home-page.test.tsx:59`, `member-profile-pages.test.tsx:349`,
  `metrics-route.test.ts:15`, `post-merge-stabilization.test.tsx` (L191, 251),
  `scholar-os-workspace-screens.test.tsx:109`, `security-hardening.test.ts:39`.
- **Rule 2** — `tests/unit/communications.test.ts:18`, `community.test.ts:43`,
  `content-access.test.ts:22`, `content-authoring.test.ts` (L190, L205),
  `content-corrections.test.ts:10`, `content-takedown.test.ts:23`, `curriculum.test.ts:18`,
  `episodes.test.ts:25`, `learning-path.test.ts:11`, `learning-page.test.tsx:31`, `media.test.ts:39`,
  `payments.test.ts:18`, `payouts.test.ts:11`, `scholar-verification.test.ts` (L25, L345, L383),
  `sessions.test.ts:28`, `transcode-runner.test.ts:16`, `video.test.ts:18`,
  `security-hardening.test.ts:123`, `membership-service.test.ts:356`, `tasks.test.ts:12`,
  `auth-service.test.ts` (L662, L691), `tests/integration/content-authoring-routes.test.ts` (L51's
  `register(roles, phoneNumber)` and L62's `accessTokenFor(roles, phoneNumber)`),
  `tests/integration/membership-refund-route.test.ts` (L34–39).
- **Rule 3** — `tests/unit/auth-staff-contract.test.ts` is the reference shape and needs no change; if
  the census names any other claims literal, apply the rule and add the file to the commit body.

`tests/unit/auth-registration.test.ts:17` passes its roles through `as never` and is deliberately left
alone — it is testing that the *registration* schema cannot be made to carry a role, and the cast is
what lets it try. Task 13 has already rewritten `tests/unit/content-authoring.test.ts`'s
`canAuthor(["admin"])` case to assert `false` (D5), so that assertion stays as it is; only the fixture
values in that file change.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/retired-role-values.test.ts
npm run typecheck
npm run lint
npm test
npm run test:postgres
```

`typecheck` is the first gate to read, and it should be clean — Tasks 13–15 converted every typed
consumer, so a `typecheck` error here named a file this task's `### Files` does not list is a site a
prior task missed, and it belongs in this task's diff with a line in the commit body saying so.

Then the three greps that close §7.1 for the sites the compiler cannot see. **All three must return
nothing:**

```powershell
rg -n "AccessTokenClaims" src app tests scripts
rg -n 'roles\.includes\("(admin|super_admin)"\)' src app tests
rg -n 'roles:\s*\[[^\]]*"(admin|super_admin)"' src app tests
```

Expected: three empty results. The first proves the alias is gone; the second proves no read of a
retired *role* survives anywhere, typed or not; the third proves no fixture or seed still writes one.
A hit in the second or third where the receiver is a `readonly string[]` is precisely the class of
miss §7.1 warns about — fix it here.

Then the **whole §8 acceptance matrix**, because this is the last task and no later task will run it:
all thirteen rows, against the local stack, in one sitting. Rows 1–11 were each walked by the task
that built them (Tasks 9–15); rows 12 and 13 are the two this task is the terminal proof of:

1. Owner at `/auth/owner` → staff session, `staffTier: "owner"`.
2. Owner at `/auth` and `/auth/admin` → generic `Invalid email or password.`
3. Admin at `/auth/owner` → rejected, same generic error.
4. Member at either staff portal → rejected.
5. Staff session on `/home`, `/library` → redirected to the staff landing.
6. Member session on `/owner`, `/admin-console` → rejected.
7. Admin with `content-review` only → content queue reachable; finance, settings and `/owner` not.
8. Admin with zero scopes → signs in, empty console, no error.
9. Scholar deleting another scholar's item → **404**, not 403.
10. Scholar deleting their own published item → trash → restore → purged after the window.
11. Scholar analytics → own items/episodes/revenue only.
12. Admin session opening `/scholar-os` → rejected.
13. Scope revocation → the target admin's next request requires a fresh sign-in.

Row 8 and row 13 are the two that also prove the narrowing was complete: a zero-scope admin still
renders the console root (nothing fell through to a permissive default), and a revoked admin still
loses access (nothing fell through to a role check that no longer matches). Then sign in as an owner
in the browser, open `/admin-console/permissions`, and confirm the "Administrators" card shows a
number rather than blanking the page — that is the one console surface whose data source this task
changes.

### Step 5: Commit

```powershell
git add src/modules/identity/domain/auth-types.ts src/modules/identity/domain/auth-schemas.ts "app/api/admin/users/[id]/roles/route.ts" src/modules/experience/ui/admin-console/admin-users-screen.tsx "app/(staff)/admin-console/users/page.tsx" "app/(staff)/admin-console/permissions/page.tsx" src/modules/experience/ui/scholar-os/repository-screen.tsx "app/(staff)/scholar-os/repository/page.tsx" src/modules/experience/ui/scholar-os/permissions-screen.tsx "app/(site)/[locale]/content/[id]/page.tsx" "app/(site)/[locale]/scholar-verify/page.tsx" src/modules/experience/ui/consumer/viewer-chrome.tsx src/modules/experience/ui/consumer/home-screen.tsx docs/architecture/data-models.md tests/unit/retired-role-values.test.ts tests/unit/admin-auth-service.test.ts tests/unit/auth-service.test.ts tests/unit/communications.test.ts tests/unit/community.test.ts tests/unit/content-access.test.ts tests/unit/content-authoring.test.ts tests/unit/content-corrections.test.ts tests/unit/content-takedown.test.ts tests/unit/curriculum.test.ts tests/unit/episodes.test.ts tests/unit/learning-path.test.ts tests/unit/media.test.ts tests/unit/membership-service.test.ts tests/unit/payments.test.ts tests/unit/payouts.test.ts tests/unit/scholar-verification.test.ts tests/unit/sessions.test.ts tests/unit/tasks.test.ts tests/unit/transcode-runner.test.ts tests/unit/video.test.ts tests/unit/security-hardening.test.ts tests/integration/admin-auth-routes.test.ts tests/integration/admin-console-community.test.tsx tests/integration/admin-console-content-review.test.tsx tests/integration/admin-console-scholars-review.test.tsx tests/integration/admin-console-screens.test.tsx tests/integration/admin-console-studio.test.tsx tests/integration/admin-episodes-page.test.tsx tests/integration/admin-signin-page.test.tsx tests/integration/admin-tasks-and-roles-routes.test.ts tests/integration/auth-login-stepup.test.ts tests/integration/auth-middleware.test.ts tests/integration/content-authoring-routes.test.ts tests/integration/consumer-archive-screens.test.tsx tests/integration/episode-pages.test.tsx tests/integration/home-page.test.tsx tests/integration/learning-page.test.tsx tests/integration/member-profile-pages.test.tsx tests/integration/membership-refund-route.test.ts tests/integration/metrics-route.test.ts tests/integration/post-merge-stabilization.test.tsx tests/integration/scholar-os-workspace-screens.test.tsx
git commit -m "refactor(auth): retire the admin and super_admin role values" -m "The two retired values leave UserRole, the three zod role enums, the admin role-grant request schema and every remaining roles.includes(\"admin\") read, plus the ~60 fixtures that still wrote them. UserRole survives as an alias of MemberRole so the existing signatures do not churn in a narrowing step. The permissions console's Administrators card now counts the staff directory rather than a member role, because a staff account carries no member role under the new model (spec §3.1, §3.6, §7.1, D5, D6)."
```

---

## Task dependency graph

`Task 1` is the only hard prerequisite for everything. After it, four tasks are file-disjoint and
start together; every later edge below is a real contract dependency (a type, a constant, a function),
not a file conflict.

| Wave | Tasks that can run together | Depends on |
|---|---|---|
| 1 | Task 1 | — |
| 2 | Tasks 2, 3, 4, 7 | Task 1 |
| 3 | Tasks 5, 6, 11, 16 | 5→4; 6→2; 11→2, 4; 16→2, 7 |
| 4 | Task 8 | 2, 3, 4, 6, 7 |
| 5 | Task 9 | 5, 8 |
| 6 | Tasks 10, 12 | 10→3, 9; 12→2, 3, 11 |
| 7 | Tasks 13, 14, 15 (**numeric order**, see Execution note 2) | 2, 3, 8, 12 |
| 8 | Task 17 | **every task above** |

Per task, for a reader who wants the short form:

| Task | Depends on | Why the edge exists |
|---|---|---|
| 1 | — | the migration is the schema of record for everything after it |
| 2 | 1 | `AccountKind`/`StaffTier` mirror Task 1's columns |
| 3 | 1 | the predicates read the claims union (Task 2 arrives in the same wave) |
| 4 | 1 | the audience column and the owner TTLs need the migration |
| 5 | 4 | the owner cookie names are Task 4's constants |
| 6 | 2 | the repository mappers widen with `AccountKind` |
| 7 | 1 (and Task 3's `staff-scopes.ts`, same wave) | the table is Task 1's; `isStaffScope` is Task 3's |
| 8 | 2, 3, 4, 6, 7 | it composes the claims, the predicates, the mint, the session row and the scope store |
| 9 | 5, 8 | the HTTP surface wraps Task 8's use cases and Task 5's cookie class |
| 10 | 3, 9 | the owner console calls Task 9's routes and reads `isOwner` |
| 11 | 2, 4 | the edge gate decides the audience the token carries |
| 12 | 2, 3, 11 | the shells and the scoped nav sit on the gate and the predicates |
| 13 | 2, 3, 8, 12 | the content predicates, the creator trash and the session's claims |
| 14 | 2, 3, 8, 12 (+13 by ordering) | the episode/media predicates share Task 13's actor threads |
| 15 | 2, 3, 8, 12 (+13, 14 by ordering) | the last nine modules, and the console pages Tasks 13/14 left partly converted |
| 16 | 2, 7 | the planner writes the account fields and the one scope clear |
| 17 | every other task | narrowing is terminal: the wide union must have no consumer left |

**Critical path:** Task 1 → 2 → 6 → 8 → 9 → 12 → 13 → 14 → 15 → 17. It is the longest chain, and it is
the one to watch when re-sequencing: every edge on it is a contract, not a convenience.

**The three disclosed overlaps** (Execution notes, plus Task 8's `provisionUserSchema`):
`auth-types.ts` and `auth-schemas.ts` are touched by Tasks 2 and 17; `provisionUserSchema` specifically
is touched by Tasks 8 and 17; and the seven `app/(staff)/scholar-os/**` pages are touched by Tasks 13,
14 and 15 in that order. No other file in the plan appears in two tasks.

---

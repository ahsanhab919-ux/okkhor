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

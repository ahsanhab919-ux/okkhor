-- Reconcile databases whose baseline was recorded before the baseline SQL was rewritten.
--
-- `20261207100122_okkhor_baseline` is already in the ledger on databases that were created from
-- an earlier copy of that file. The Supabase CLI does not re-run a recorded version, so those
-- databases kept the older columns even after the baseline text gained the current shape.
-- Fresh databases created from the current baseline already have this shape, and this migration
-- is a no-op there.
--
-- The statements are additive and idempotent. They add only columns and type changes that the
-- current baseline already declares, so a database that matches the baseline is unchanged.
-- Development-only tables from later migrations are not created here.

DO $$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT *
    FROM (
      VALUES
        ('auth_users', 'email_verified_at'),
        ('auth_users', 'phone_verified_at'),
        ('auth_sessions', 'rotated_at'),
        ('auth_sessions', 'last_seen_at'),
        ('auth_devices', 'created_at'),
        ('auth_devices', 'last_seen_at'),
        ('auth_verification_codes', 'created_at'),
        ('auth_verification_codes', 'expires_at'),
        ('auth_verification_codes', 'used_at')
    ) AS cols(table_name, column_name)
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = target.table_name
        AND column_name = target.column_name
        AND data_type = 'text'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN %I TYPE timestamp with time zone USING NULLIF(btrim(%I), '''')::timestamp with time zone',
        target.table_name,
        target.column_name,
        target.column_name
      );
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.auth_users
  ADD COLUMN IF NOT EXISTS bio text;

ALTER TABLE public.auth_devices
  ADD COLUMN IF NOT EXISTS device_type text NOT NULL DEFAULT 'other'::text,
  ADD COLUMN IF NOT EXISTS device_name text,
  ADD COLUMN IF NOT EXISTS user_agent text,
  ADD COLUMN IF NOT EXISTS first_seen_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS last_ip text;

ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS tier text,
  ADD COLUMN IF NOT EXISTS plan_code text;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS category text;

ALTER TABLE public.member_preferences
  ADD COLUMN IF NOT EXISTS notify_security boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_membership boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_content boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_community boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_sessions boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS brand_sound boolean NOT NULL DEFAULT true;

-- postgres owns application migrations and cannot change supabase_admin defaults.
-- Keep the revoke in the migration so an owner that can run it closes the Data API grant
-- on future objects created by supabase_admin.
-- CI and other vanilla Postgres databases have no supabase_admin role. ALTER DEFAULT
-- PRIVILEGES then raises undefined_object (SQLSTATE 42704), which is not a privilege error.
-- Skip the revoke when the role is absent, and continue if the role exists but the
-- migration owner is not allowed to change its defaults.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin') THEN
    RAISE NOTICE 'supabase_admin is absent; default privileges were left unchanged';
    RETURN;
  END IF;

  ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
    REVOKE ALL ON TABLES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
    REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public
    REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
EXCEPTION
  WHEN insufficient_privilege OR undefined_object THEN
    RAISE NOTICE 'supabase_admin default privileges were left unchanged: %', SQLERRM;
END $$;

-- Retire the legacy node-pg-migrate ledger.
--
-- The schema used to be versioned with node-pg-migrate, which tracked applied migrations in
-- `public.schema_migrations`. Migrations are now owned by the Supabase CLI, whose history lives in
-- `supabase_migrations.schema_migrations`, so the old table and its sequence are dropped. `IF EXISTS`
-- keeps this a no-op on a fresh database (CI, the self-hosted stack, or `supabase db reset`), where
-- the baseline never created them.
DROP TABLE IF EXISTS public.schema_migrations;
DROP SEQUENCE IF EXISTS public.schema_migrations_id_seq;

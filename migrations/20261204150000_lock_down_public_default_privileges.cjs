/* eslint-disable camelcase */

// Defensive follow-up to 20261204140000. That migration repaired the two tables that slipped past
// the 20261203160000 lockdown, but the underlying trap remained: Supabase's default privileges for
// the `postgres` role grant ALL on new `public` tables, sequences and functions to
// `anon`/`authenticated`, so any future migration that adds a table and forgets to REVOKE re-exposes
// it to the PostgREST API surface.
//
// This removes `anon`/`authenticated` from the owner's `public` default privileges, so a table a
// migration creates starts with no API-role grants at all. `service_role` is deliberately left in
// place, matching 20261203160000 — it is a trusted, RLS-bypassing server role. The per-migration
// checklist (docs/runbooks/database-roles-and-rls.md) still stands for `okkhor_app`, which keeps its
// explicit per-table GRANTs.

exports.shorthands = undefined;

exports.up = (pgm) => {
  // Guarded because the vanilla `postgres:17-alpine` used by CI has neither Supabase-managed role.
  pgm.sql(`
    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', browser_role);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', browser_role);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
};

exports.down = (pgm) => {
  // Restore Supabase's stock default so a rollback returns `public` to its out-of-the-box posture.
  pgm.sql(`
    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO %I', browser_role);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO %I', browser_role);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
};

/* eslint-disable camelcase */

// Corrective RLS checklist for the two tables added after the original lockdown. The P1 migrations
// (20261203140000, 20261203160000) applied the full "add a new table" checklist; the two later
// migrations added tables but missed parts of it:
//
//  - `auth_devices` (20261204130000) created its policy without a role clause, so it applied `TO
//    public`. With the grants below, that let Supabase's `anon`/`authenticated` roles read and write
//    the table directly. Re-scope it `TO okkhor_app`, like every other business table.
//  - `auth_devices` and `auth_verification_codes` (20261204120000) were created under Supabase's
//    default privileges, which grant `ALL` to `anon`/`authenticated`; neither migration revoked them
//    (the 20261203160000 lockdown predates both tables). Revoke them so the API roles hold no
//    grants, matching the runbook (`docs/runbooks/database-roles-and-rls.md`).

exports.shorthands = undefined;

const REVOKE_TABLES = ["auth_devices", "auth_verification_codes"];

exports.up = (pgm) => {
  pgm.sql(`DROP POLICY IF EXISTS "auth_devices_app_all" ON public."auth_devices";`);
  pgm.sql(`
    CREATE POLICY "auth_devices_app_all"
      ON public."auth_devices"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);

  // Guarded because the vanilla `postgres:17-alpine` used by CI has no `anon`/`authenticated` roles
  // (they are Supabase-managed), so the loop is a no-op there while still enforcing the lockdown on
  // the Supabase-based local/QA/prod stacks. Mirrors 20261203160000.
  for (const table of REVOKE_TABLES) {
    pgm.sql(`
      DO $do$
      DECLARE browser_role text;
      BEGIN
        FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
          EXECUTE format('REVOKE ALL ON public."${table}" FROM %I', browser_role);
        END LOOP;
      END
      $do$;
    `);
  }
};

exports.down = (pgm) => {
  // Matches 20261203160000's `down`: the `anon`/`authenticated` grants are not restored (undoing the
  // lockdown is deliberately manual). Only the policy scoping is reverted.
  pgm.sql(`DROP POLICY IF EXISTS "auth_devices_app_all" ON public."auth_devices";`);
  pgm.sql(
    'CREATE POLICY "auth_devices_app_all" ON public."auth_devices" FOR ALL USING (true) WITH CHECK (true);',
  );
};

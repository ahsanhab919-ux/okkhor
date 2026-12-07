/* eslint-disable camelcase */

// WP-C — admin sign-in hardening (audit A5). Adds the three tables the admin second factor needs:
//   - `auth_totp_credentials`  the encrypted authenticator secret + the replay guard (one row/account)
//   - `auth_recovery_codes`    single-use, hash-only recovery codes
//   - `auth_admin_audit`       the queryable admin authn trail
// All `*_at` columns are `timestamptz`, matching the normalized convention (20261205120000). Every
// table follows the runbook checklist with the corrected `TO okkhor_app` policy scoping
// (20261204140000): grant, enable RLS, revoke PUBLIC/anon/authenticated, and a single app policy.

exports.shorthands = undefined;

const TABLES = ["auth_totp_credentials", "auth_recovery_codes", "auth_admin_audit"];

/** The runbook checklist applied to one new table (mirrors 20261205160000_account_identity_hub). */
function secureTable(pgm, table) {
  pgm.sql(
    `DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'okkhor_app') THEN GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${table} TO okkhor_app; END IF; END $$;`,
  );
  pgm.sql(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
  pgm.sql(`REVOKE ALL ON public.${table} FROM PUBLIC`);
  pgm.sql(`
    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.${table} FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
  pgm.sql(`
    CREATE POLICY "${table}_app_all"
      ON public."${table}"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);
}

exports.up = (pgm) => {
  // One authenticator credential per account. `confirmed_at` is NULL while enrolment is pending, so
  // a first-time admin can be handed a secret before any code is proven (C4). `last_used_step` is
  // the replay guard: a TOTP is single-use per 30 s step (C11).
  pgm.createTable("auth_totp_credentials", {
    user_id: {
      type: "text",
      primaryKey: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    secret_ciphertext: { type: "text", notNull: true },
    confirmed_at: { type: "timestamptz" },
    last_used_step: { type: "bigint" },
    created_at: { type: "timestamptz", notNull: true },
    updated_at: { type: "timestamptz", notNull: true },
  });

  // Recovery codes: hash-only at rest, single-use (`used_at`), no expiry (C6).
  pgm.createTable("auth_recovery_codes", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    code_hash: { type: "text", notNull: true },
    used_at: { type: "timestamptz" },
    created_at: { type: "timestamptz", notNull: true },
  });
  pgm.createIndex("auth_recovery_codes", ["user_id"], {
    name: "auth_recovery_codes_user_id_idx",
  });

  // The admin authn trail. `user_id` is SET NULL so the trail survives an account deletion (C7).
  pgm.createTable("auth_admin_audit", {
    id: { type: "text", primaryKey: true },
    user_id: { type: "text", references: "auth_users(id)", onDelete: "SET NULL" },
    event: { type: "text", notNull: true },
    ip: { type: "text" },
    user_agent: { type: "text" },
    metadata: { type: "jsonb", notNull: true, default: "{}" },
    created_at: { type: "timestamptz", notNull: true },
  });
  pgm.createIndex("auth_admin_audit", ["user_id", "created_at"], {
    name: "auth_admin_audit_user_created_idx",
  });

  for (const table of TABLES) {
    secureTable(pgm, table);
  }
};

exports.down = (pgm) => {
  for (const table of TABLES) {
    pgm.sql(`DROP POLICY IF EXISTS "${table}_app_all" ON public."${table}";`);
  }

  pgm.dropTable("auth_admin_audit");
  pgm.dropTable("auth_recovery_codes");
  pgm.dropTable("auth_totp_credentials");
};

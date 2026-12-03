/* eslint-disable camelcase */

// node-pg-migrate resolves its connection from the env var named by the
// `database-url-var` option (default: DATABASE_URL). We override that option so:
//   1. DDL runs as the owner/migration role (`MIGRATION_DATABASE_URL`), while the
//      application connects with its least-privilege role (`DATABASE_URL`).
//   2. Managed Postgres (Supabase) receives the SSL settings it requires — a bare
//      connection string alone does not enable TLS, which surfaces as ESSLREQUIRED.
// `DB_SSL` / `DB_SSL_REJECT_UNAUTHORIZED` come from Doppler (stg/prd) or .env.local.
//
// NOTE: the nested `db:` section and the hyphenated option keys below are required —
// node-pg-migrate only recognises hyphenated keys inside the `db` config section. A
// flat camelCase config would silently fall back to the default `pgmigrations` table
// (re-running every migration into a brand-new table).
const connectionString =
  process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

const connection =
  process.env.DB_SSL === "require"
    ? {
        connectionString,
        ssl: {
          rejectUnauthorized:
            process.env.DB_SSL_REJECT_UNAUTHORIZED === "true",
        },
      }
    : connectionString;

module.exports = {
  db: {
    // Supplies the resolved connection value in place of the env-var *name* the CLI
    // would otherwise read from `database-url-var`. Accepts a string or a pg ClientConfig.
    "database-url-var": connection,
    "migrations-table": "schema_migrations",
    "migrations-dir": "migrations",
    schema: "public",
    "create-schema": false,
    "create-migrations-schema": false,
    "check-order": true,
    verbose: true,
    "single-transaction": true,
    "advisory-lock-mode": "fail",
  },
};

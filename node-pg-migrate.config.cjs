// Two-role database model (docs/runbooks/database-roles-and-rls.md):
//   - the application runtime connects as the least-privilege `okkhor_app` role via `DATABASE_URL`;
//   - schema migrations (DDL) must run as the schema owner via `MIGRATION_DATABASE_URL`.
// node-pg-migrate reads `DATABASE_URL` by default and only uses an explicit `url` as a fallback, so
// the migrate scripts also pass `--database-url-var MIGRATION_DATABASE_URL`. This `url` covers the
// environments that only set `DATABASE_URL` (CI, local development), where it is the owner anyway.
module.exports = {
  db: {
    url: process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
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

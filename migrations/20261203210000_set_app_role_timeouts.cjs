/* eslint-disable camelcase */

exports.shorthands = undefined;

// P4 Task 6 — bound runaway work on the least-privilege application role. The GUCs are set on the
// role (not the pool) so every session that authenticates as `okkhor_app` inherits them regardless
// of the Supabase pooler mode, while the owner role (`postgres`, used by migrations, pg_dump and
// the pg_cron maintenance jobs) keeps its defaults and may legitimately run long.
const STATEMENT_TIMEOUT = "15s";
const IDLE_IN_TRANSACTION_TIMEOUT = "15s";
const APP_ROLE = "okkhor_app";

exports.up = (pgm) => {
  pgm.sql(`ALTER ROLE ${APP_ROLE} SET statement_timeout = '${STATEMENT_TIMEOUT}';`);
  pgm.sql(
    `ALTER ROLE ${APP_ROLE} SET idle_in_transaction_session_timeout = '${IDLE_IN_TRANSACTION_TIMEOUT}';`
  );
};

exports.down = (pgm) => {
  pgm.sql(`ALTER ROLE ${APP_ROLE} RESET statement_timeout;`);
  pgm.sql(`ALTER ROLE ${APP_ROLE} RESET idle_in_transaction_session_timeout;`);
};

/* eslint-disable camelcase */

// P2: `auth_password_resets.user_id` is the only foreign key in `public` without a supporting
// index. Indexing it keeps password-reset lookups and FK cascade checks efficient.

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(
    `CREATE INDEX "auth_password_resets_user_id_idx"
       ON public."auth_password_resets" ("user_id");`,
  );
};

exports.down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS public."auth_password_resets_user_id_idx";`);
};

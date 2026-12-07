/* eslint-disable camelcase */

// WP4 — Profile (§6). Adds the member-authored public `bio` so the profile hero can show a short
// self-description. Additive and nullable: existing rows stay valid and no value is rewritten.
// `locale` already exists on `auth_users` (20260718222000) and WP4 renders it owner-only from the
// row, so no locale column is added here. The table keeps its existing `auth_users_app_all` policy;
// a new column inherits it (runbook: 20261204140000).

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("auth_users", {
    bio: { type: "text" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("auth_users", ["bio"]);
};

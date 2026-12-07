/* eslint-disable camelcase */

// Adds the editorial metadata an episode carries beyond its title: a public `description` (a short
// lede shown above the notes on the Watch title page) and `tags` (the browse keywords the catalog
// can surface). Both are additive: `description` is nullable, `tags` defaults to an empty array, so
// existing rows stay valid and no value is rewritten. The columns inherit the table's existing
// `episodes_app_all` policy (runbook: docs/runbooks/database-roles-and-rls.md).

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("episodes", {
    description: { type: "text" },
    tags: { type: "text[]", notNull: true, default: pgm.func("'{}'::text[]") },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("episodes", ["description", "tags"]);
};

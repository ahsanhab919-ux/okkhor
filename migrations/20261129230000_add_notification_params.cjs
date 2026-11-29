/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // The interpolation values a system-authored notification carries so its copy can be resolved to
  // the active locale at render time (`bangla-localization-slice.md` §5, §8, §9, §13.3(3)).
  // Nullable: copy that does not interpolate (and every existing row) backfills to NULL, and the
  // stored English `title`/`body` are left intact — the row is never rewritten.
  pgm.addColumn("notifications", {
    params: { type: "jsonb" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn("notifications", "params", { ifExists: true });
};

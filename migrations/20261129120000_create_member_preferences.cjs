/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("member_preferences", {
    user_id: { type: "text", primaryKey: true },
    theme: { type: "text", notNull: true },
    font_scale: { type: "integer", notNull: true },
    email_dispatch: { type: "boolean", notNull: true },
    system_push: { type: "boolean", notNull: true },
    weekly_roundups: { type: "boolean", notNull: true },
    screen_reader_optimized: { type: "boolean", notNull: true },
    updated_at: { type: "text", notNull: true },
  });
};

exports.down = (pgm) => {
  pgm.dropTable("member_preferences");
};

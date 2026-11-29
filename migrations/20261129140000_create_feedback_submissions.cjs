/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("feedback_submissions", {
    id: { type: "text", primaryKey: true },
    author_id: { type: "text", notNull: true },
    category: { type: "text", notNull: true },
    message: { type: "text", notNull: true },
    contact_email: { type: "text" },
    created_at: { type: "text", notNull: true },
  });
};

exports.down = (pgm) => {
  pgm.dropTable("feedback_submissions");
};

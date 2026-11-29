/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("curriculum_units", {
    id: { type: "text", primaryKey: true },
    title: { type: "text", notNull: true },
    class_level: { type: "text", notNull: true },
    subject: { type: "text", notNull: true },
    summary: { type: "text" },
    status: { type: "text", notNull: true },
    created_by: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });
};

exports.down = (pgm) => {
  pgm.dropTable("curriculum_units");
};
